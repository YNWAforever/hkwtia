import {describe, expect, it, vi} from "vitest";

import {deliverTicketEmailsForOrder, drainTicketEmailOutbox, TICKET_EMAIL_BATCH_LIMIT, TICKET_EMAIL_RATE_LIMIT_BACKOFF_MS, TICKET_EMAIL_SEND_CONCURRENCY, TICKET_EMAIL_START_INTERVAL_MS, type TicketEmailRunnerDependencies} from "@/lib/billing/ticket-email-runner";
import {DeliveryFailure} from "@/lib/email/transport";
import type {OrderRecord} from "@/lib/db/repos/event-orders";
import type {TicketEmailClaim} from "@/lib/db/repos/ticket-email-outbox";
import {createTestTransport} from "@/lib/email/transport";

const orderId = "33333333-3333-4333-8333-333333333333";
const noticeId = "44444444-4444-4444-8444-444444444444";
const now = new Date("2026-09-26T04:00:00Z");
const order: OrderRecord = {
  id: orderId, eventId: "55555555-5555-4555-8555-555555555555",
  buyerProfileId: null, buyerName: "Ada", buyerEmail: "ada@example.test",
  buyerLocale: "en", amountHkdCents: 25_000, currency: "hkd", status: "paid",
  stripeCheckoutSessionId: "cs_test", stripeCheckoutUrl: null, idempotencyKey: "checkout-1",
  expiresAt: new Date("2026-09-26T03:00:00Z"), paidAt: now,
  refundedAt: null, refundReason: null,
};

function fixture(claimOverrides: Partial<TicketEmailClaim> = {}, orderOverrides: Partial<OrderRecord> = {}) {
  const claim: TicketEmailClaim = {
    id: noticeId, orderId, seatId: null, kind: "confirmation",
    eventKey: "ticket-confirmation:" + orderId, attemptCount: 1, payload: null,
    ...claimOverrides,
  };
  const transport = createTestTransport();
  const outbox = {
    claimForOrder: vi.fn(async () => [claim]),
    claimDue: vi.fn(async () => [claim]),
    freezePayload: vi.fn(async () => true),
    markSent: vi.fn(async () => true),
    markRetryable: vi.fn(async () => true),
    markBlocked: vi.fn(async () => true),
    markSuppressed: vi.fn(async () => true),
  };
  const orders = {
    orderById: vi.fn(async () => ({...order, ...orderOverrides})),
    eventSummary: vi.fn(async () => ({
      title: "Edge AI for Builders", startsAt: new Date("2026-10-01T10:00:00Z"),
      slug: "edge-ai", venue: "WTIA", visibility: "public", memberOnly: false,
    })),
    orderSeats: vi.fn(async () => [{seatId: "66666666-6666-4666-8666-666666666666", position: 1, attendeeName: "Ada"}]),
    seatsOfOrder: vi.fn(async () => 1),
    seatForPass: vi.fn(async () => null),
    resendEligible: vi.fn(async () => true),
  };
  const renderEmail = vi.fn(async () => ({
    subject: "Ticket receipt", html: "<p>Ticket receipt</p>", text: "Ticket receipt", headers: {},
  }));
  const refundVerified = vi.fn(async () => true);
  const dependencies: TicketEmailRunnerDependencies = {
    outbox, orders: orders as unknown as TicketEmailRunnerDependencies["orders"],
    renderEmail, transport, refundVerified, emailFrom: "tickets@wtia.test",
    appUrl: "https://wtia.test", passSecret: "fixture-pass-secret",
  };
  return {claim, dependencies, outbox, orders, renderEmail, transport, refundVerified};
}

describe("ticket email outbox runner", () => {
  it("freezes the rendered receipt before sending and settles the claimed notice", async () => {
    const {dependencies, outbox, renderEmail, transport} = fixture();
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(TICKET_EMAIL_BATCH_LIMIT).toBe(16);
    expect(TICKET_EMAIL_BATCH_LIMIT).toBeLessThanOrEqual(25);
    expect(TICKET_EMAIL_SEND_CONCURRENCY).toBeLessThanOrEqual(4);
    expect(outbox.claimForOrder).toHaveBeenCalledWith(orderId, now, TICKET_EMAIL_BATCH_LIMIT);
    expect(renderEmail).toHaveBeenCalledWith(expect.objectContaining({
      template: "event_ticket_confirmation", locale: "en", recipientName: "Ada",
    }));
    expect(outbox.freezePayload).toHaveBeenCalledWith(noticeId, 1,
      expect.objectContaining({to: "ada@example.test", idempotencyKey: "ticket-confirmation:" + orderId}), now);
    expect(transport.sends).toHaveLength(1);
    expect(outbox.markSent).toHaveBeenCalledWith(noticeId, 1, "test-email-1");
  });

  it("links a private event receipt to the authenticated localized ticket page", async () => {
    const {dependencies, orders, renderEmail} = fixture({}, {buyerLocale: "zh-HK"});
    orders.eventSummary.mockResolvedValue({...await orders.eventSummary(), memberOnly: true});
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(renderEmail).toHaveBeenCalledWith(expect.objectContaining({variables: expect.objectContaining({ctaUrl: `https://wtia.test/zh/portal/events/${order.eventId}`})}));
  });
  it("records provider latency and aggregate queue health without recipient details", async () => {
    const {dependencies, outbox} = fixture();
    const queueHealth = vi.fn(async () => ({backlog: 499, oldestPendingAgeSeconds: 601}));
    Object.assign(outbox, {queueHealth});
    const recorded: unknown[] = [];
    Object.assign(dependencies, {recordMetric: (metric: unknown) => recorded.push(metric)});

    await drainTicketEmailOutbox(now, dependencies);
    expect(queueHealth).toHaveBeenCalledWith(expect.anything(), expect.any(Date));
    expect(recorded).toEqual([
      expect.objectContaining({kind: "provider_send", outcome: "accepted", durationMs: expect.any(Number)}),
      {kind: "queue_health", claimed: 1, backlog: 499, oldestPendingAgeSeconds: 601},
    ]);
    const serialized = JSON.stringify(recorded);
    expect(serialized).not.toContain("ada@example.test");
    expect(serialized).not.toContain("ticket-confirmation");
  });

  it("reports a queue probe failure and recovers on the next drain", async () => {
    const {dependencies, outbox} = fixture();
    outbox.claimDue.mockResolvedValue([]);
    let unavailable = true;
    Object.assign(outbox, {queueHealth: vi.fn(async () => {
      if (unavailable) throw new Error("database temporarily unavailable");
      return {backlog: 0, oldestPendingAgeSeconds: null};
    })});
    const recorded: unknown[] = [];
    Object.assign(dependencies, {recordMetric: (metric: unknown) => recorded.push(metric)});

    await drainTicketEmailOutbox(now, dependencies);
    unavailable = false;
    await drainTicketEmailOutbox(now, dependencies);
    expect(recorded).toEqual([
      {kind: "queue_health_unavailable"},
      {kind: "queue_health", claimed: 0, backlog: 0, oldestPendingAgeSeconds: null},
    ]);
  });

  it("does not retry an accepted provider send when telemetry fails", async () => {
    const {dependencies, outbox, transport} = fixture();
    Object.assign(dependencies, {recordMetric: () => { throw new Error("metric sink unavailable"); }});
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(transport.sends).toHaveLength(1);
    expect(outbox.markSent).toHaveBeenCalledOnce();
    expect(outbox.markRetryable).not.toHaveBeenCalled();
  });

  it("holds a refund notice until the provider confirms the full refund", async () => {
    const {dependencies, outbox, transport, refundVerified} = fixture(
      {kind: "refund", eventKey: "ticket-refund:" + orderId + ":2026-09-26T04:00:00.000Z"},
      {status: "refunded", refundedAt: now},
    );
    refundVerified.mockResolvedValue(false);
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(refundVerified).toHaveBeenCalledWith(expect.objectContaining({id: orderId}));
    expect(outbox.markRetryable).toHaveBeenCalledWith(noticeId, 1, now, "refund_pending");
    expect(transport.sends).toEqual([]);
  });
  it("suppresses an unsent receipt after its order was refunded", async () => {
    const {dependencies, outbox, transport} = fixture({}, {status: "refunded"});
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(outbox.markSuppressed).toHaveBeenCalledWith(noticeId, 1, now);
    expect(transport.sends).toEqual([]);
  });
  it("routes each pass to its attendee with a signed pass link", async () => {
    const seatId = "66666666-6666-4666-8666-666666666666";
    const {dependencies, orders, renderEmail, outbox, transport} = fixture({
      kind: "pass", seatId, eventKey: "ticket-pass:" + seatId + ":2026-09-26T04:00:00.000Z",
    });
    orders.seatForPass.mockResolvedValue({
      seatId, attendeeName: "Bea", attendeeEmail: "bea@example.test",
      eventId: order.eventId, buyerLocale: "en", order,
    } as never);
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(renderEmail).toHaveBeenCalledWith(expect.objectContaining({
      template: "event_ticket_pass", recipientName: "Bea",
      variables: expect.objectContaining({attendeeName: "Bea", ctaUrl: expect.stringContaining("/pass/")}),
    }));
    expect(outbox.freezePayload).toHaveBeenCalledWith(noticeId, 1,
      expect.objectContaining({to: "bea@example.test", idempotencyKey: "ticket-pass:" + seatId + ":2026-09-26T04:00:00.000Z"}), now);
    expect(transport.sends).toHaveLength(1);
  });

  it("suppresses a queued resend when its seat or event is no longer valid", async () => {
    vi.stubEnv("TICKET_RESEND_BATCH_ENABLED", "true");
    const seatId = "66666666-6666-4666-8666-666666666666";
    const {dependencies, orders, outbox, transport} = fixture({
      kind: "pass", seatId, eventKey: "ticket-resend:batch-item-1",
    });
    orders.resendEligible = vi.fn(async () => false);
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(orders.resendEligible).toHaveBeenCalledWith(seatId, now);
    expect(outbox.markSuppressed).toHaveBeenCalledWith(noticeId, 1, now);
    expect(transport.sends).toEqual([]);
    vi.unstubAllEnvs();
  });

  it("preserves queued resends when the separate resend delivery flag is off", async () => {
    const seatId = "66666666-6666-4666-8666-666666666666";
    const {dependencies, orders, outbox, transport} = fixture({
      kind: "pass", seatId, eventKey: "ticket-resend:batch-item-2",
    });
    orders.seatForPass.mockResolvedValue({
      seatId, attendeeName: "Bea", attendeeEmail: "bea@example.test",
      eventId: order.eventId, buyerLocale: "en", order,
    } as never);
    vi.stubEnv("TICKET_RESEND_BATCH_ENABLED", "");
    try {
      await deliverTicketEmailsForOrder(orderId, dependencies, now);
      expect(outbox.markRetryable).toHaveBeenCalledWith(noticeId, 1, now, "ticket_resend_paused");
    expect(outbox.markSuppressed).not.toHaveBeenCalled();
      expect(transport.sends).toEqual([]);
    } finally {vi.unstubAllEnvs();}
  });

  it("sends a refund failure notice with the contact link", async () => {
    const {dependencies, renderEmail, outbox, transport} = fixture(
      {kind: "refund_failed", eventKey: "ticket-refund-failed:" + orderId + ":evt_1"},
      {status: "refund_failed"},
    );
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(renderEmail).toHaveBeenCalledWith(expect.objectContaining({
      template: "event_ticket_refund_failed",
      variables: expect.objectContaining({ctaUrl: "https://wtia.test/contact"}),
    }));
    expect(outbox.freezePayload).toHaveBeenCalledWith(noticeId, 1,
      expect.objectContaining({to: "ada@example.test", idempotencyKey: "ticket-refund-failed:" + orderId + ":evt_1"}), now);
    expect(transport.sends).toHaveLength(1);
  });

  it("retries frozen content without reading a changed order or rendering again", async () => {
    const payload = {to: "ada@example.test", from: "tickets@wtia.test", subject: "Original",
      html: "<p>Original</p>", text: "Original", headers: {},
      idempotencyKey: "ticket-confirmation:" + orderId};
    const {dependencies, renderEmail, orders, outbox, transport} = fixture({payload});
    orders.eventSummary.mockRejectedValue(new Error("event temporarily unavailable"));
    await deliverTicketEmailsForOrder(orderId, dependencies, now);
    expect(renderEmail).not.toHaveBeenCalled();
    expect(outbox.freezePayload).not.toHaveBeenCalled();
    expect(transport.sends).toEqual([expect.objectContaining(payload)]);
  });

  it("spaces starts, backs off after a rate limit, and keeps the idempotency key", async () => {
    const {claim, dependencies, outbox} = fixture();
    const secondId = "44444444-4444-4444-8444-444444444442";
    outbox.claimForOrder.mockResolvedValue([
      claim,
      {...claim, id: secondId, eventKey: "ticket-confirmation:second"},
    ]);
    const sleeps: number[] = [];
    const paced = {
      ...dependencies,
      sleep: async (milliseconds: number) => {
        sleeps.push(milliseconds);
        await new Promise((resolve) => { setTimeout(resolve, 0); });
      },
      transport: {send: async () => { throw new DeliveryFailure("retryable_rate_limit"); }},
    };
    await deliverTicketEmailsForOrder(orderId, paced, now);
    expect(sleeps).toEqual([TICKET_EMAIL_START_INTERVAL_MS, TICKET_EMAIL_RATE_LIMIT_BACKOFF_MS]);
    expect(outbox.markRetryable).toHaveBeenCalledWith(noticeId, 1, now, "retryable_rate_limit");
    expect(outbox.markRetryable).toHaveBeenCalledWith(secondId, 1, now, "retryable_rate_limit");
    expect(outbox.freezePayload).toHaveBeenCalledWith(noticeId, 1, expect.objectContaining({
      idempotencyKey: "ticket-confirmation:" + orderId,
    }), now);
  });

  it("does not run more than four provider sends at once", async () => {
    const {claim, dependencies, outbox} = fixture();
    const claims = [0, 1, 2, 3, 4].map((index) => ({
      ...claim,
      id: `44444444-4444-4444-8444-44444444444${index}`,
      eventKey: `ticket-confirmation:${index}`,
    }));
    outbox.claimForOrder.mockResolvedValue(claims);
    let inFlight = 0;
    let maxInFlight = 0;
    let started = 0;
    const waiting: Array<() => void> = [];
    const paced = {
      ...dependencies,
      sleep: async () => {},
      transport: {send: () => new Promise<{status: "sent"; providerId: string}>((resolve) => {
        started += 1;
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        waiting.push(() => { inFlight -= 1; resolve({status: "sent", providerId: "paced"}); });
        if (waiting.length === TICKET_EMAIL_SEND_CONCURRENCY || started === claims.length) {
          for (const finish of waiting.splice(0)) finish();
        }
      })},
    };
    await deliverTicketEmailsForOrder(orderId, paced, now);
    expect(maxInFlight).toBeLessThanOrEqual(TICKET_EMAIL_SEND_CONCURRENCY);
    expect(outbox.markSent).toHaveBeenCalledTimes(claims.length);
  });
});
