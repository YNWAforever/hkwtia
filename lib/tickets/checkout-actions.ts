"use server";

import {cookies, headers} from "next/headers";
import {redirect} from "next/navigation";
import {z} from "zod";
import type {AppLocale} from "@/i18n/routing";
import {getActor} from "@/lib/auth/actor";
import {ANONYMOUS_ACTOR} from "@/lib/membership/lifecycle";
import {createSharedRateLimiter} from "@/lib/security/shared-rate-limit";
import {clientIpFromHeaders} from "@/lib/security/request-origin";
import {createTicketCheckout, retryUnattachedCheckout} from "@/lib/tickets/checkout-core";
import {eventCheckoutRecoveriesRepository} from "@/lib/db/repos/event-checkout-recoveries";
import {eventOrdersRepository} from "@/lib/db/repos/event-orders";
import {stripeBillingAdapter} from "@/lib/billing/stripe";
import {newRecoveryToken, readTicketRecovery, recoveryDigest, resumeTicketRecovery, type TicketRecoverySummary} from "@/lib/tickets/checkout-recovery";
import {parseTicketRecoveryCookie, ticketRecoveryCookieOptions, ticketRecoveryCookieValue, TICKET_RECOVERY_COOKIE} from "@/lib/tickets/recovery-cookie";
import {parseTicketCheckoutForm, type TicketCheckoutFormResult} from "@/lib/tickets/checkout-input";

export type TicketCheckoutState =
  | Readonly<{status: "idle"}>
  | Readonly<{status: "redirect"; url: string}>
  | Readonly<{status: "ignored"}>
  | Readonly<{status: "pending"; summary: TicketRecoverySummary}>
  | Readonly<{status: "error"; code: string; fieldErrors?: Extract<TicketCheckoutFormResult, {ok: false}>["fieldErrors"]}>;

/**
 * The public buyer boundary. Only this wrapper is exported; it resolves its own
 * actor, so a signed-in member is linked to the order and an anonymous visitor
 * buys as a guest.
 *
 * `useActionState` passes the previous state first, so the signature is
 * `(previous, formData)` even though the previous value is unused.
 */
export async function submitTicketCheckoutAction(_previous: TicketCheckoutState, formData: FormData): Promise<TicketCheckoutState> {
  if (String(formData.get("website") ?? "").length > 0) return {status: "ignored"};
  // `clientIpFromHeaders` returns null when no trusted proxy header is present;
  // the limiter refuses an empty key, which is the fail-closed direction for a
  // payment boundary and matches the limiter's own `!key` guard.
  const clientIp = clientIpFromHeaders(await headers());
  if (!clientIp) return {status: "error", code: "RATE_LIMITED"};
  try {
    const limiter = createSharedRateLimiter("ticket-checkout", process.env.RATE_LIMIT_KEY_SECRET ?? "");
    if (!(await limiter.check("ip:" + clientIp)).allowed) return {status: "error", code: "RATE_LIMITED"};
  } catch {
    // A missing digest secret or shared-store outage cannot allow an unbounded payable attempt.
    return {status: "error", code: "UNAVAILABLE"};
  }

  const parsed = parseTicketCheckoutForm(formData);
  if (!parsed.ok) return {status: "error", code: "INVALID", fieldErrors: parsed.fieldErrors};

  // A failed session read can still use the public guest path. The locked
  // repository rejects private events unless a member actor is verified.
  const actor = await getActor().catch(() => null);
  const resolvedActor = actor ?? ANONYMOUS_ACTOR;
  const jar = await cookies();
  const cookie = jar.get(TICKET_RECOVERY_COOKIE);
  const prior = parseTicketRecoveryCookie(cookie?.value);
  if (cookie && !prior) return {status: "error", code: "UNAVAILABLE"};
  let reusable = prior;
  let attemptKey = parsed.data.idempotencyKey;
  if (prior) {
    let summary: TicketRecoverySummary | null;
    try {
      summary = await readTicketRecovery({token: prior.token, eventId: prior.eventId, actor: resolvedActor},
        {store: eventCheckoutRecoveriesRepository, now: () => new Date()});
    } catch { return {status: "error", code: "UNAVAILABLE"}; }
    if (summary) {
      if (summary.status === "pending") return {status: "pending", summary};
      if (summary.status !== "paid" && summary.status !== "refunded") return {status: "error", code: "RETRY_EXPIRED"};
      if (summary.eventId === parsed.data.eventId) return {status: "error", code: "ALREADY_COMPLETED"};
      // Replace the capability only after the new attempt succeeds.
      reusable = null;
    } else {
      try {
        if (await eventCheckoutRecoveriesRepository.read(recoveryDigest(prior.token), new Date())) {
          return {status: "error", code: "UNAVAILABLE"};
        }
        const changed = prior.eventId !== parsed.data.eventId || prior.idempotencyKey !== attemptKey;
        if (changed && await eventCheckoutRecoveriesRepository.hasOrderForAttempt(prior.idempotencyKey)) {
          return {status: "error", code: "UNAVAILABLE"};
        }
        // A reload mints a new client key. Retain the original unique order key
        // even after an empty lookup, so two simultaneous retries cannot both pay.
        attemptKey = prior.idempotencyKey;
        if (prior.eventId !== parsed.data.eventId) reusable = null;
      } catch { return {status: "error", code: "UNAVAILABLE"}; }
    }
  }
  const result = await createTicketCheckout({
    actor: resolvedActor,
    eventId: parsed.data.eventId,
    buyer: {
      profileId: actor?.kind === "member" ? actor.profileId : null,
      name: parsed.data.buyerName,
      email: parsed.data.buyerEmail,
    },
    seats: parsed.data.seats,
    idempotencyKey: attemptKey,
    locale: parsed.data.locale as AppLocale,
  }).catch(() => null);
  if (result?.status === "error" && result.code !== "UNAVAILABLE") return {status: "error", code: result.code};

  // A refused attempt leaves the previous cookie and its original expiry intact.
  // Even an uncertain provider result needs a recovery token before we respond.
  const capability = reusable ?? {eventId: parsed.data.eventId, idempotencyKey: attemptKey, token: newRecoveryToken()};
  if (!reusable) jar.set(TICKET_RECOVERY_COOKIE, ticketRecoveryCookieValue(capability), ticketRecoveryCookieOptions());
  // The provisional cookie can preserve the key for retries. Its token only gains
  // access after the order repository verifies the buyer, attendees and amount.
  if (!result || (result.status === "error" && !result.orderAccepted)) return {status: "error", code: "UNAVAILABLE"};
  try {
    const issued = await eventCheckoutRecoveriesRepository.issueForAttempt({
      digest: recoveryDigest(capability.token), eventId: parsed.data.eventId,
      idempotencyKey: attemptKey,
      buyerProfileId: actor?.kind === "member" ? actor.profileId : null, now: new Date(),
    });
    if (!issued) return {status: "error", code: "UNAVAILABLE"};
  } catch { return {status: "error", code: "UNAVAILABLE"}; }
  if (result.status === "redirect") redirect(result.url);
  return {status: "error", code: result.code};
}

export async function resumeTicketCheckoutAction(_previous: TicketCheckoutState, formData: FormData): Promise<TicketCheckoutState> {
  const eventId = z.string().uuid().safeParse(formData.get("eventId"));
  if (!eventId.success) return {status: "error", code: "INVALID"};
  const orderId = formData.has("orderId") ? z.string().uuid().safeParse(formData.get("orderId")) : null;
  if (orderId && !orderId.success) return {status: "error", code: "INVALID"};
  const jar = await cookies();
  const capability = parseTicketRecoveryCookie(jar.get(TICKET_RECOVERY_COOKIE)?.value);
  if (!capability || capability.eventId !== eventId.data) return {status: "error", code: "UNAVAILABLE"};
  const actor = await getActor().catch(() => null);
  try {
    const result = await resumeTicketRecovery({token: capability.token, eventId: eventId.data, ...(orderId?.success ? {orderId: orderId.data} : {}),
      actor: actor ?? ANONYMOUS_ACTOR}, {
      store: eventCheckoutRecoveriesRepository, stripe: stripeBillingAdapter(), orders: eventOrdersRepository,
      retryUnattached: retryUnattachedCheckout,
      now: () => new Date(),
    });
    if (result.status === "error" && result.code === "RETRY_EXPIRED") jar.delete(TICKET_RECOVERY_COOKIE);
    if (result.status === "redirect") return result;
    return {status: "error", code: result.code === "NOT_FOUND" ? "UNAVAILABLE" : result.code};
  } catch { return {status: "error", code: "UNAVAILABLE"}; }
}
