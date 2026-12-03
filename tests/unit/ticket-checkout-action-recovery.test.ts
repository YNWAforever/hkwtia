import {beforeEach, describe, expect, it, vi} from "vitest";

const state = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  cookieSet: vi.fn(),
  cookieDelete: vi.fn(),
  redirect: vi.fn(),
  issue: vi.fn(),
  hasOrderForAttempt: vi.fn(),
  read: vi.fn(),
  core: vi.fn(),
  retryUnattached: vi.fn(),
  providerStatus: vi.fn(),
  expireBySession: vi.fn(),
  invalidate: vi.fn(),
  actor: {kind: "member", userId: "user-1", profileId: "profile-1"} as unknown,
}));
vi.mock("next/navigation", () => ({redirect: (url: string) => {state.redirect(url); throw new Error("NEXT_REDIRECT");}}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({"x-vercel-forwarded-for": "203.0.113.21"}),
  cookies: async () => ({
    get: () => state.cookie ? {value: state.cookie} : undefined,
    set: state.cookieSet,
    delete: state.cookieDelete,
  }),
}));
vi.mock("@/lib/auth/actor", () => ({getActor: async () => state.actor}));
vi.mock("@/lib/tickets/checkout-core", () => ({createTicketCheckout: state.core, retryUnattachedCheckout: state.retryUnattached}));
vi.mock("@/lib/db/repos/event-checkout-recoveries", () => ({eventCheckoutRecoveriesRepository: {issueForAttempt: state.issue, hasOrderForAttempt: state.hasOrderForAttempt, read: state.read, invalidate: state.invalidate}}));
vi.mock("@/lib/security/shared-rate-limit", () => ({createSharedRateLimiter: () => ({check: async () => ({allowed: true, retryAfterSeconds: 0})})}));
vi.mock("@/lib/billing/stripe", () => ({stripeBillingAdapter: () => ({ticketSessionStatus: state.providerStatus})}));
vi.mock("@/lib/db/repos/event-orders", () => ({eventOrdersRepository: {expireBySession: state.expireBySession, expireUnattachedOrder: vi.fn()}}));

const EVENT_ID = "10000000-0000-4000-8000-000000000001";
const ORDER_ID = "30000000-0000-4000-8000-000000000003";
const KEY = "20000000-0000-4000-8000-000000000002";
function form(): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries({eventId: EVENT_ID, idempotencyKey: KEY, buyerName: "Ada", buyerEmail: "ada@example.test", locale: "en", quantity: "1", "seatName-0": "Ada", "seatEmail-0": "ada@example.test"})) data.set(name, value);
  return data;
}
async function action() {
  vi.resetModules();
  return (await import("@/lib/tickets/checkout-actions")).submitTicketCheckoutAction;
}

describe("ticket checkout action recovery capability", () => {
  beforeEach(() => {
    state.cookie = undefined;
    state.cookieSet.mockReset(); state.cookieDelete.mockReset(); state.redirect.mockReset(); state.issue.mockReset(); state.read.mockReset(); state.core.mockReset();
    state.retryUnattached.mockReset();
    state.providerStatus.mockReset(); state.providerStatus.mockResolvedValue("open");
    state.expireBySession.mockReset(); state.expireBySession.mockResolvedValue(true); state.invalidate.mockReset();
    state.issue.mockResolvedValue(true);
    state.read.mockResolvedValue(null);
    state.core.mockResolvedValue({status: "redirect", url: "https://checkout.stripe.com/c/pay/test"});
    state.actor = {kind: "member", userId: "user-1", profileId: "profile-1"};
  });
  it("sets an HttpOnly capability and persists only its digest for the accepted attempt", async () => {
    await expect((await action())({status: "idle"}, form())).rejects.toThrow("NEXT_REDIRECT");
    expect(state.redirect).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/test");
    expect(state.cookieSet).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.objectContaining({httpOnly: true, sameSite: "lax"}));
    const raw = state.cookieSet.mock.calls[0][1] as string;
    expect(state.issue).toHaveBeenCalledWith(expect.objectContaining({eventId: EVENT_ID, idempotencyKey: KEY, buyerProfileId: "profile-1", digest: expect.stringMatching(/^[a-f0-9]{64}$/)}));
    expect(JSON.stringify(state.issue.mock.calls)).not.toContain(raw);
  });
  it("redirects from the action only after persisting the capability", async () => {
    await expect((await action())({status: "idle"}, form())).rejects.toThrow("NEXT_REDIRECT");
    expect(state.issue).toHaveBeenCalledOnce();
    expect(state.redirect).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/test");
    expect(state.issue.mock.invocationCallOrder[0]).toBeLessThan(state.redirect.mock.invocationCallOrder[0]);
  });
  it("shows an existing pending attempt without creating a second payable session", async () => {
    state.cookie = `v1.${EVENT_ID}.${KEY}.${"a".repeat(43)}`;
    state.read.mockResolvedValue({orderId: ORDER_ID, eventId: EVENT_ID, buyerProfileId: "profile-1", status: "pending", seatCount: 1, amountHkdCents: 25000, expiresAt: new Date("2030-01-01T00:00:00Z"), recoveryExpiresAt: new Date("2030-01-01T01:00:00Z")});
    const result = await (await action())({status: "idle"}, form());
    expect(result).toEqual(expect.objectContaining({status: "pending"}));
    expect(state.core).not.toHaveBeenCalled();
  });
  it.each(["member", "guest"])("lets a %s start a different event after payment, with a fresh recovery token", async (kind) => {
    const eventB = "40000000-0000-4000-8000-000000000004";
    const keyB = "50000000-0000-4000-8000-000000000005";
    if (kind === "guest") state.actor = null;
    state.cookie = `v1.${EVENT_ID}.${KEY}.${"a".repeat(43)}`;
    const record = {orderId: ORDER_ID, eventId: EVENT_ID, buyerProfileId: kind === "guest" ? null : "profile-1", status: "paid", seatCount: 1, amountHkdCents: 25000, expiresAt: new Date("2030-01-01"), recoveryExpiresAt: new Date("2030-01-02")};
    state.read.mockResolvedValue(record);
    const submit = await action();
    await expect(submit({status: "idle"}, form())).resolves.toMatchObject({code: "ALREADY_COMPLETED"});
    const next = form();
    next.set("eventId", eventB);
    next.set("idempotencyKey", keyB);
    state.read.mockResolvedValue({...record, status: "pending"});
    await expect(submit({status: "idle"}, next)).resolves.toMatchObject({status: "pending", summary: {eventId: EVENT_ID}});
    expect(state.core).not.toHaveBeenCalled();
    state.read.mockResolvedValue(record);
    await expect(submit({status: "idle"}, next)).rejects.toThrow("NEXT_REDIRECT");
    expect(state.core).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({eventId: eventB, idempotencyKey: keyB}));
    const {parseTicketRecoveryCookie} = await import("@/lib/tickets/recovery-cookie");
    const replacement = parseTicketRecoveryCookie(state.cookieSet.mock.calls[0][1]);
    expect(replacement).toMatchObject({eventId: eventB, idempotencyKey: keyB});
    expect(replacement!.token).not.toBe("a".repeat(43));
    expect(state.issue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({eventId: eventB, idempotencyKey: keyB}));
  });
  it("starts another event after a confirmed refund", async () => {
    state.cookie = `v1.${EVENT_ID}.${KEY}.${"a".repeat(43)}`;
    state.read.mockResolvedValue({eventId: EVENT_ID, buyerProfileId: "profile-1", status: "refunded", expiresAt: new Date("2099-01-01"), recoveryExpiresAt: new Date("2099-01-02")});
    const next = form();
    next.set("eventId", "40000000-0000-4000-8000-000000000004");
    await expect((await action())({status: "idle"}, next)).rejects.toThrow("NEXT_REDIRECT");
    expect(state.core).toHaveBeenCalledOnce();
  });
  it("leaves the paid event's original cookie and expiry intact when the next event is sold out", async () => {
    state.cookie = `v1.${EVENT_ID}.${KEY}.${"a".repeat(43)}`;
    state.read.mockResolvedValue({orderId: ORDER_ID, eventId: EVENT_ID, buyerProfileId: "profile-1", status: "paid", seatCount: 1, amountHkdCents: 25000, expiresAt: new Date("2030-01-01"), recoveryExpiresAt: new Date("2030-01-02")});
    state.core.mockResolvedValue({status: "error", code: "SOLD_OUT"});
    const next = form();
    next.set("eventId", "40000000-0000-4000-8000-000000000004");
    next.set("idempotencyKey", "50000000-0000-4000-8000-000000000005");
    expect(await (await action())({status: "idle"}, next)).toEqual({status: "error", code: "SOLD_OUT"});
    expect(state.cookieSet).not.toHaveBeenCalled();
    expect(state.cookieDelete).not.toHaveBeenCalled();
  });

  it.each([EVENT_ID, "40000000-0000-4000-8000-000000000004"])("allows a fresh attempt for %s when the provisional order never existed", async (eventId) => {
    const hasOrderForAttempt = state.hasOrderForAttempt.mockReset().mockResolvedValue(false);
    state.cookie = `v1.${EVENT_ID}.${KEY}.${"a".repeat(43)}`;
    const next = form();
    next.set("eventId", eventId);
    next.set("idempotencyKey", "50000000-0000-4000-8000-000000000005");
    const submit = await action();
    hasOrderForAttempt.mockResolvedValueOnce(true);
    await expect(submit({status: "idle"}, next)).resolves.toMatchObject({code: "UNAVAILABLE"});
    expect(state.core).not.toHaveBeenCalled();
    await expect(submit({status: "idle"}, next)).rejects.toThrow("NEXT_REDIRECT");
    expect(hasOrderForAttempt).toHaveBeenCalledWith(KEY);
    expect(state.core).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({eventId, idempotencyKey: KEY}));
    expect(state.issue).toHaveBeenCalledWith(expect.objectContaining({eventId, idempotencyKey: KEY}));
  });

  it("keeps a provisional capability when checkout throws before its outcome is known", async () => {
    state.core.mockRejectedValue(new Error("checkout interrupted"));
    expect(await (await action())({status: "idle"}, form())).toEqual({status: "error", code: "UNAVAILABLE"});
    expect(state.cookieSet).toHaveBeenCalledOnce();
    expect(state.issue).not.toHaveBeenCalled();
    expect(state.redirect).not.toHaveBeenCalled();
  });

  it.each([false, true])("issues recovery on an unavailable result only when the order was accepted (%s)", async (accepted) => {
    state.core.mockResolvedValue({status: "error", code: "UNAVAILABLE", ...(accepted ? {orderAccepted: true} : {})});
    expect(await (await action())({status: "idle"}, form())).toEqual({status: "error", code: "UNAVAILABLE"});
    expect(state.cookieSet).toHaveBeenCalledOnce();
    expect(state.issue).toHaveBeenCalledTimes(accepted ? 1 : 0);
  });

  it("denies a cookie belonging to another member without creating checkout", async () => {
    state.cookie = `v1.${EVENT_ID}.${KEY}.${"a".repeat(43)}`;
    state.read.mockResolvedValue({orderId: ORDER_ID, eventId: EVENT_ID, buyerProfileId: "another-profile", status: "pending", recoveryExpiresAt: new Date("2030-01-01T01:00:00Z")});
    const result = await (await action())({status: "idle"}, form());
    expect(result).toEqual({status: "error", code: "UNAVAILABLE"});
    expect(state.core).not.toHaveBeenCalled();
  });
  it("replays the stored order when an authorized recovery has no attached session", async () => {
    state.cookie = `v1.${EVENT_ID}.${KEY}.${"a".repeat(43)}`;
    state.read.mockResolvedValue({orderId: ORDER_ID, eventId: EVENT_ID, buyerProfileId: "profile-1", status: "pending",
      expiresAt: new Date("2099-01-01T00:00:00Z"), recoveryExpiresAt: new Date("2099-01-01T01:00:00Z"),
      stripeCheckoutSessionId: null, stripeCheckoutUrl: null});
    const redirect = {status: "redirect", url: "https://checkout.stripe.test/original"};
    state.retryUnattached.mockResolvedValue(redirect);
    const {resumeTicketCheckoutAction} = await import("@/lib/tickets/checkout-actions");
    expect(await resumeTicketCheckoutAction({status: "idle"}, form())).toEqual(redirect);
    expect(state.retryUnattached).toHaveBeenCalledExactlyOnceWith(ORDER_ID, state.actor);
    expect(state.cookieDelete).not.toHaveBeenCalled();
  });
  it("resumes only the original provider session and clears a provider-expired attempt", async () => {
    state.cookie = `v1.${EVENT_ID}.${KEY}.${"a".repeat(43)}`;
    state.read.mockResolvedValue({orderId: ORDER_ID, eventId: EVENT_ID, buyerProfileId: "profile-1", status: "pending", seatCount: 1, amountHkdCents: 25000,
      expiresAt: new Date("2030-01-01T00:00:00Z"), recoveryExpiresAt: new Date("2030-01-01T01:00:00Z"),
      stripeCheckoutSessionId: "cs_test_1", stripeCheckoutUrl: "https://checkout.stripe.com/c/pay/test"});
    const {resumeTicketCheckoutAction} = await import("@/lib/tickets/checkout-actions");
    expect(await resumeTicketCheckoutAction({status: "idle"}, form())).toEqual({status: "redirect", url: "https://checkout.stripe.com/c/pay/test"});
    expect(state.core).not.toHaveBeenCalled();
    state.providerStatus.mockResolvedValue("expired");
    expect(await resumeTicketCheckoutAction({status: "idle"}, form())).toEqual({status: "error", code: "RETRY_EXPIRED"});
    expect(state.expireBySession).toHaveBeenCalledWith("cs_test_1", ORDER_ID);
    expect(state.cookieDelete).toHaveBeenCalled();
  });

  it("does not send a buyer to an open Stripe URL when capability persistence fails", async () => {
    state.issue.mockRejectedValue(new Error("database unavailable"));
    expect(await (await action())({status: "idle"}, form())).toEqual({status: "error", code: "UNAVAILABLE"});
    expect(state.cookieSet).toHaveBeenCalled();
  });
});
