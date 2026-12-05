import {describe, expect, it, vi} from "vitest";

import {ANONYMOUS_ACTOR} from "@/lib/membership/lifecycle";

import {createTicketCheckout, retryUnattachedCheckout, type TicketCheckoutDependencies} from "@/lib/tickets/checkout-core";

const now = new Date("2026-09-14T04:00:00Z");
const seats = [{name: "Ada", email: "ada@example.test"}];

const pendingOrder = {
  id: "order-1", eventId: "ev-1", amountHkdCents: 25_000, status: "pending" as const,
  stripeCheckoutSessionId: null, stripeCheckoutUrl: null, buyerProfileId: null,
  buyerName: "Ada", buyerEmail: "ada@example.test", buyerLocale: "en" as const,
  currency: "hkd", idempotencyKey: "idem-1", expiresAt: new Date(now.getTime() + 1_800_000), paidAt: null,
  refundedAt: null, refundReason: null,
};

function dependencies(overrides: Partial<TicketCheckoutDependencies> = {}): TicketCheckoutDependencies {
  return {
    now: () => now,
    appUrl: "https://w.test",
    orders: {
      createOrder: vi.fn(async () => ({ok: true, reused: false, order: pendingOrder})),
      attachSession: vi.fn(async () => true),
    } as never,
    stripe: {createEventTicketSession: vi.fn(async () => ({id: "cs_1", url: "https://checkout.stripe.test/1"})), ticketSessionStatus: vi.fn(async () => "open")} as never,
    eventForTicket: vi.fn(async () => ({id: "ev-1", slug: "edge-ai", titleEn: "Edge AI", titleZh: "邊緣 AI", startsAt: new Date("2026-10-01T10:00:00Z"), published: true, visibility: "public", memberOnly: false, registrationMode: "ticketed", ticketPriceHkdCents: 25_000})),
    ...overrides,
  };
}

describe("ticket purchase eligibility", () => {
  it.each([["en", ""], ["zh-HK", "/zh"]] as const)("passes private order return URLs to the actual session adapter in %s", async (locale, prefix) => {
    const deps = dependencies({eventForTicket: vi.fn(async () => ({id: "ev-1", slug: "private", titleEn: "Private", titleZh: "Private", startsAt: new Date("2026-10-01T10:00:00Z"), published: true, visibility: "members_only", memberOnly: true, registrationMode: "ticketed", ticketPriceHkdCents: 25_000}))});
    await createTicketCheckout({actor: {kind: "member", userId: "auth", profileId: "profile"}, eventId: "ev-1", buyer: {profileId: "profile", name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale}, deps);
    expect(deps.stripe.createEventTicketSession).toHaveBeenCalledWith(expect.objectContaining({successUrl: `https://w.test${prefix}/portal/orders/order-1?ticket=received`, cancelUrl: `https://w.test${prefix}/portal/orders/order-1?ticket=cancelled`}));
  });
  it("refuses an anonymous buyer before order creation or Stripe for a members-only event", async () => {
    const deps = dependencies({eventForTicket: vi.fn(async () => ({id: "ev-1", slug: "private", titleEn: "Private", titleZh: "Private", startsAt: new Date("2026-10-01T10:00:00Z"), published: true, visibility: "members_only", memberOnly: true, registrationMode: "ticketed", ticketPriceHkdCents: 25_000}))});
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code: "NOT_ELIGIBLE"});
    expect(deps.orders.createOrder).not.toHaveBeenCalled();
    expect(deps.stripe.createEventTicketSession).not.toHaveBeenCalled();
  });

  it("passes a verified member actor into the order transaction", async () => {
    const actor = {kind: "member", userId: "auth-1", profileId: "profile-1"} as const;
    const deps = dependencies({eventForTicket: vi.fn(async () => ({id: "ev-1", slug: "private", titleEn: "Private", titleZh: "Private", startsAt: new Date("2026-10-01T10:00:00Z"), published: true, visibility: "members_only", memberOnly: true, registrationMode: "ticketed", ticketPriceHkdCents: 25_000}))});
    await expect(createTicketCheckout({actor, eventId: "ev-1", buyer: {profileId: actor.profileId, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "redirect", url: "https://checkout.stripe.test/1"});
    expect(deps.orders.createOrder).toHaveBeenCalledWith(expect.objectContaining({actor, buyerProfileId: actor.profileId}));
    expect(deps.stripe.createEventTicketSession).toHaveBeenCalledWith(expect.objectContaining({
      successUrl: "https://w.test/portal/orders/order-1?ticket=received", cancelUrl: "https://w.test/portal/orders/order-1?ticket=cancelled",
    }));
  });

  it("refuses an invite-only event until invitation authority exists", async () => {
    const deps = dependencies({eventForTicket: vi.fn(async () => ({id: "ev-1", slug: "invite", titleEn: "Invite", titleZh: "Invite", startsAt: new Date("2026-10-01T10:00:00Z"), published: true, visibility: "invite_only", memberOnly: true, registrationMode: "ticketed", ticketPriceHkdCents: 25_000}))});
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code: "NOT_ELIGIBLE"});
    expect(deps.orders.createOrder).not.toHaveBeenCalled();
    expect(deps.stripe.createEventTicketSession).not.toHaveBeenCalled();
  });
});
describe("retrying the stored order", () => {
  const storedBuyer = {profileId: null, name: "Ada", email: "ada@example.test"};
  const member = {kind: "member", userId: "auth-1", profileId: "profile-1"} as const;
  const storedSeats = seats.map((seat, i) => ({seatId: `seat-${i}`, position: i + 1, attendeeName: seat.name, attendeeEmail: seat.email}));
  it("replays the original Stripe request after an outage, even if a guest has since signed in", async () => {
    const base = dependencies();
    const deps = {...base, orders: {...base.orders, orderById: vi.fn().mockResolvedValue(pendingOrder), orderSeats: vi.fn().mockResolvedValue(storedSeats)}};
    vi.mocked(deps.stripe.createEventTicketSession).mockRejectedValueOnce(new Error("temporary outage"));
    const first = await createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: pendingOrder.eventId, buyer: storedBuyer,
      seats, idempotencyKey: pendingOrder.idempotencyKey, locale: pendingOrder.buyerLocale}, deps);
    expect(first).toEqual({status: "error", code: "UNAVAILABLE", orderAccepted: true});
    const next = await retryUnattachedCheckout(pendingOrder.id, member, {...deps, now: () => new Date(now.getTime() + 60_000)});
    expect(next).toEqual({status: "redirect", url: "https://checkout.stripe.test/1"});
    const requests = vi.mocked(deps.stripe.createEventTicketSession).mock.calls;
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual(requests[0]);
    expect(vi.mocked(deps.orders.createOrder).mock.calls[1]?.[0]).toMatchObject({actor: ANONYMOUS_ACTOR, buyerProfileId: null, seats, idempotencyKey: pendingOrder.idempotencyKey});
  });
  it.each(["refund_pending", "expired"])("retains recovery when a concurrent %s transition has no provider confirmation", async (status) => {
    const base = dependencies();
    const deps = {...base, orders: {...base.orders, orderById: vi.fn().mockResolvedValueOnce(pendingOrder).mockResolvedValue({...pendingOrder, status}),
      orderSeats: vi.fn().mockResolvedValue(storedSeats), createOrder: vi.fn().mockResolvedValue({ok: false, reason: "ATTEMPT_EXPIRED"})}};
    expect(await retryUnattachedCheckout(pendingOrder.id, member, deps)).toEqual({status: "error", code: "UNAVAILABLE"});
    expect(deps.stripe.createEventTicketSession).not.toHaveBeenCalled();
  });
});

describe("createTicketCheckout", () => {
  it("computes the amount from the event price and redirects to Stripe", async () => {
    const deps = dependencies();
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "redirect", url: "https://checkout.stripe.test/1"});
    expect((deps.orders.createOrder as unknown as {mock: {calls: unknown[][]}}).mock.calls[0]![0]).toMatchObject({amountHkdCents: 25_000});
    expect(deps.stripe.createEventTicketSession).toHaveBeenCalledWith(expect.objectContaining({unitAmountHkdCents: 25_000, seats: 1, orderId: "order-1"}));
  });

  it.each([
    ["a non-ticketed event", {registrationMode: "rsvp"}, "EVENT_NOT_TICKETED"],
    ["an event with no price", {ticketPriceHkdCents: null}, "EVENT_NOT_TICKETED"],
    ["an unpublished event", {published: false}, "EVENT_CLOSED"],
    ["a started event", {startsAt: new Date("2026-09-01T00:00:00Z")}, "EVENT_CLOSED"],
  ])("refuses %s", async (_case, overrides, code) => {
    const deps = dependencies({eventForTicket: vi.fn(async () => ({id: "ev-1", slug: "s", titleEn: "t", titleZh: "t", startsAt: new Date("2026-10-01T10:00:00Z"), published: true, visibility: "public", memberOnly: false, registrationMode: "ticketed", ticketPriceHkdCents: 25_000, ...overrides}))});
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code});
  });

  it.each([
    ["a sold-out order", "SOLD_OUT", "SOLD_OUT"],
    ["an amount that does not derive from the price", "AMOUNT_MISMATCH", "UNAVAILABLE"],
    ["a reused key with changed purchase details", "ATTEMPT_CHANGED", "RETRY_CHANGED"],
    ["an expired purchase attempt", "ATTEMPT_EXPIRED", "RETRY_EXPIRED"],
    ["an already paid purchase", "ATTEMPT_COMPLETED", "ALREADY_COMPLETED"],
    ["an event deleted between the read and the order", "EVENT_NOT_FOUND", "EVENT_NOT_FOUND"],
  ] as const)("maps %s to an error", async (_case, reason, code) => {
    const deps = dependencies({orders: {createOrder: vi.fn(async () => ({ok: false, reason}))} as never});
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code});
  });

  it("returns an unavailable error when the event is not found", async () => {
    const deps = dependencies({eventForTicket: vi.fn(async () => null)});
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code: "EVENT_NOT_FOUND"});
  });

  it("refuses more seats than the policy cap", async () => {
    const many = Array.from({length: 11}, (_, index) => ({name: `A${index}`, email: `a${index}@example.test`}));
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats: many, idempotencyKey: "idem-1", locale: "en"}, dependencies()))
      .resolves.toEqual({status: "error", code: "INVALID_SEATS"});
  });

  it("returns the stored url for a reused order without minting a second session", async () => {
    const deps = dependencies({orders: {createOrder: vi.fn(async () => ({ok: true, reused: true, order: {...pendingOrder, stripeCheckoutSessionId: "cs_existing", stripeCheckoutUrl: "https://checkout.stripe.test/existing"}}))} as never});
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "redirect", url: "https://checkout.stripe.test/existing"});
    expect(deps.stripe.createEventTicketSession).not.toHaveBeenCalled();
    expect(deps.stripe.ticketSessionStatus).toHaveBeenCalledWith("cs_existing");
  });

  it.each([
    ["expired", "RETRY_EXPIRED"],
    ["complete", "ALREADY_COMPLETED"],
  ] as const)("does not redirect to a %s Stripe session", async (providerStatus, code) => {
    const ticketSessionStatus = vi.fn(async () => providerStatus);
    const deps = dependencies({
      orders: {createOrder: vi.fn(async () => ({ok: true, reused: true, order: {...pendingOrder,
        stripeCheckoutSessionId: "cs_existing", stripeCheckoutUrl: "https://checkout.stripe.test/existing"}})),
        expireBySession: vi.fn(async () => true)} as never,
      stripe: {createEventTicketSession: vi.fn(), ticketSessionStatus} as never,
    });
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code, ...(providerStatus === "expired" ? {orderReleased: true} : {})});
    expect(ticketSessionStatus).toHaveBeenCalledWith("cs_existing");
    if (providerStatus === "expired") expect(deps.orders.expireBySession).toHaveBeenCalledWith("cs_existing", pendingOrder.id);
    expect(deps.stripe.createEventTicketSession).not.toHaveBeenCalled();
  });

  it("keeps the key when payment wins the provider-expiry race", async () => {
    const deps = dependencies({
      orders: {createOrder: vi.fn(async () => ({ok: true, reused: true, order: {...pendingOrder,
        stripeCheckoutSessionId: "cs_existing", stripeCheckoutUrl: "https://checkout.stripe.test/existing"}})),
        expireBySession: vi.fn(async () => false)} as never,
      stripe: {createEventTicketSession: vi.fn(), ticketSessionStatus: vi.fn(async () => "expired")} as never,
    });
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"},
      seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code: "UNAVAILABLE", orderAccepted: true});
  });
  it("keeps the key on a Stripe session read failure", async () => {
    const deps = dependencies({
      orders: {createOrder: vi.fn(async () => ({ok: true, reused: true, order: {...pendingOrder,
        stripeCheckoutSessionId: "cs_existing", stripeCheckoutUrl: "https://checkout.stripe.test/existing"}}))} as never,
      stripe: {createEventTicketSession: vi.fn(), ticketSessionStatus: vi.fn(async () => { throw new Error("provider_down"); })} as never,
    });
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code: "UNAVAILABLE", orderAccepted: true});
    expect(deps.stripe.createEventTicketSession).not.toHaveBeenCalled();
  });
  it("sends the event's Chinese title and localized return urls for a zh-HK buyer", async () => {
    const deps = dependencies();
    await createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "陳", email: "chan@example.test"}, seats, idempotencyKey: "idem-1", locale: "zh-HK"}, deps);
    expect(deps.stripe.createEventTicketSession).toHaveBeenCalledWith(expect.objectContaining({
      eventTitle: "邊緣 AI",
      successUrl: "https://w.test/zh/events/edge-ai?ticket=received",
      cancelUrl: "https://w.test/zh/events/edge-ai?ticket=cancelled",
    }));
  });

  it("refuses an app url that carries userinfo", async () => {
    const deps = dependencies({appUrl: "https://wtia.org.hk@evil.example"});
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .rejects.toThrow("INVALID_APP_URL");
    // The write-then-throw defect: a bad APP_URL must be rejected before the
    // pending order exists, or it strands seats for the whole hold window and
    // still errors.
    expect(deps.orders.createOrder).not.toHaveBeenCalled();
  });

  // The fixed order-derived expiry must still clear Stripe's 30-minute minimum at call time.
  it("uses the same Stripe expiry for repeated calls with one purchase key", async () => {
    const orderTime = new Date("2026-09-14T04:00:00Z");
    const readings = [orderTime, new Date(orderTime.getTime() + 5_000),
      new Date(orderTime.getTime() + 30_000), new Date(orderTime.getTime() + 35_000)];
    let index = 0;
    const deps = dependencies({
      now: () => readings[index++]!,
      orders: {createOrder: vi.fn(async () => ({ok: true, reused: true, order: {...pendingOrder,
        expiresAt: new Date(orderTime.getTime() + 1_800_000)}})),
        attachSession: vi.fn(async () => true)} as never,
    });
    const input = {actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"},
      seats, idempotencyKey: "idem-1", locale: "en" as const};
    await createTicketCheckout(input, deps);
    await createTicketCheckout(input, deps);
    const adapter = deps.stripe.createEventTicketSession as unknown as {mock: {calls: Array<[{expiresAt: Date}]>}};
    expect(adapter.mock.calls).toHaveLength(2);
    expect(adapter.mock.calls[1]![0].expiresAt).toEqual(adapter.mock.calls[0]![0].expiresAt);
  });

  it("retires an unattached key after the original Stripe creation window", async () => {
    const orderTime = new Date("2026-09-14T04:00:00Z");
    const deps = dependencies({
      now: () => new Date(orderTime.getTime() + 6 * 60_000),
      orders: {createOrder: vi.fn(async () => ({ok: true, reused: true, order: {...pendingOrder,
        expiresAt: new Date(orderTime.getTime() + 1_800_000)}})),
        expireUnattachedOrder: vi.fn(async () => true)} as never,
    });
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"},
      seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code: "RETRY_EXPIRED", orderReleased: true});
    expect(deps.stripe.createEventTicketSession).not.toHaveBeenCalled();
    expect(deps.orders.expireUnattachedOrder).toHaveBeenCalledWith("order-1");
  });
  it("keeps the old key when an attached session wins the release race", async () => {
    const orderTime = new Date("2026-09-14T04:00:00Z");
    const deps = dependencies({
      now: () => new Date(orderTime.getTime() + 6 * 60_000),
      orders: {createOrder: vi.fn(async () => ({ok: true, reused: true, order: {...pendingOrder,
        expiresAt: new Date(orderTime.getTime() + 1_800_000)}})),
        expireUnattachedOrder: vi.fn(async () => false)} as never,
    });
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"},
      seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code: "UNAVAILABLE", orderAccepted: true});
    expect(deps.stripe.createEventTicketSession).not.toHaveBeenCalled();
  });

  it("does not redirect when a concurrent release wins before session attachment", async () => {
    const deps = dependencies({orders: {createOrder: vi.fn(async () => ({ok: true, reused: false, order: pendingOrder})),
      attachSession: vi.fn(async () => false)} as never});
    await expect(createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"},
      seats, idempotencyKey: "idem-1", locale: "en"}, deps))
      .resolves.toEqual({status: "error", code: "UNAVAILABLE", orderAccepted: true});
    expect(deps.orders.attachSession).toHaveBeenCalledWith("order-1", "cs_1", "https://checkout.stripe.test/1");
  });
  it("expires the Stripe session at least 30 minutes after the reading taken at the call", async () => {
    const orderTime = new Date("2026-09-14T04:00:00Z");
    const callTime = new Date(orderTime.getTime() + 60_000);
    const readings = [orderTime, callTime];
    let index = 0;
    const deps = dependencies({
      now: () => readings[Math.min(index++, readings.length - 1)]!,
      orders: {
        createOrder: vi.fn(async () => ({ok: true, reused: false, order: {...pendingOrder, expiresAt: new Date(orderTime.getTime() + 1_800_000)}})),
        attachSession: vi.fn(async () => true),
      } as never,
    });

    await createTicketCheckout({actor: ANONYMOUS_ACTOR, eventId: "ev-1", buyer: {profileId: null, name: "Ada", email: "ada@example.test"}, seats, idempotencyKey: "idem-1", locale: "en"}, deps);

    const adapter = deps.stripe.createEventTicketSession as unknown as {mock: {calls: Array<[{expiresAt: Date}]>}};
    const expiresAt = adapter.mock.calls[0]![0].expiresAt;
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(callTime.getTime() + 1_800_000);
  });
});
