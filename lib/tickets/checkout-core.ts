import "server-only";

import {MAX_TICKET_SEATS, TICKET_HOLD_MS, ticketSessionDeadline} from "@/config/tickets";
import type {AppLocale} from "@/i18n/routing";
import {appEnv} from "@/lib/config/env";
import {ANONYMOUS_ACTOR, type Actor} from "@/lib/membership/lifecycle";
import {ticketPurchaseAudience} from "@/lib/tickets/eligibility";
import {stripeBillingAdapter, type StripeBillingAdapter} from "@/lib/billing/stripe";
import {eventOrdersRepository, ticketEventFor, ticketSeatsSchema, type EventOrdersRepository, type SeatInput, type TicketEvent} from "@/lib/db/repos/event-orders";
import type {TicketRecoveryResumeResult} from "@/lib/tickets/checkout-recovery";
import {ticketReturnPaths} from "@/lib/tickets/return-paths";

export type {TicketEvent};

export type TicketCheckoutInput = Readonly<{
  actor: Actor;
  eventId: string;
  buyer: Readonly<{profileId: string | null; name: string; email: string}>;
  seats: readonly SeatInput[];
  idempotencyKey: string;
  locale: AppLocale;
}>;

export type TicketCheckoutErrorCode =
  | "EVENT_NOT_FOUND" | "EVENT_NOT_TICKETED" | "EVENT_CLOSED" | "NOT_ELIGIBLE" | "SOLD_OUT" | "INVALID_SEATS" | "UNAVAILABLE" | "RETRY_CHANGED" | "RETRY_EXPIRED" | "ALREADY_COMPLETED";

export type TicketCheckoutResult =
  | Readonly<{status: "redirect"; url: string}>
  | Readonly<{status: "error"; code: TicketCheckoutErrorCode; orderAccepted?: true; orderReleased?: true}>;

export type TicketCheckoutDependencies = Readonly<{
  orders: EventOrdersRepository;
  stripe: Pick<StripeBillingAdapter, "createEventTicketSession" | "ticketSessionStatus">;
  eventForTicket: (eventId: string) => Promise<TicketEvent | null>;
  appUrl: string;
  now: () => Date;
}>;

function defaultDependencies(): TicketCheckoutDependencies {
  return {
    orders: eventOrdersRepository,
    stripe: stripeBillingAdapter(),
    eventForTicket: ticketEventFor,
    appUrl: appEnv().appUrl,
    now: () => new Date(),
  };
}

function appOrigin(appUrl: string): string {
  try {
    const parsed = new URL(appUrl);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
    return parsed.origin;
  } catch {
    throw new Error("INVALID_APP_URL");
  }
}

/**
 * Buy seats for a ticketed event. The amount is computed here, from the event's
 * own price -- a request never carries a number that becomes money.
 */
export async function createTicketCheckout(
  input: TicketCheckoutInput,
  dependencies: TicketCheckoutDependencies = defaultDependencies(),
): Promise<TicketCheckoutResult> {
  const parsedSeats = ticketSeatsSchema.safeParse(input.seats);
  if (!parsedSeats.success || parsedSeats.data.length > MAX_TICKET_SEATS) {
    return {status: "error", code: "INVALID_SEATS"};
  }

  const event = await dependencies.eventForTicket(input.eventId);
  if (!event) return {status: "error", code: "EVENT_NOT_FOUND"};
  if (event.registrationMode !== "ticketed" || event.ticketPriceHkdCents === null) {
    return {status: "error", code: "EVENT_NOT_TICKETED"};
  }
  const now = dependencies.now();
  if (!event.published || event.startsAt <= now) return {status: "error", code: "EVENT_CLOSED"};
  const buyerProfileId = input.actor?.kind === "member" ? input.actor.profileId : null;
  if (!input.actor || input.buyer.profileId !== buyerProfileId) return {status: "error", code: "NOT_ELIGIBLE"};
  const audience = ticketPurchaseAudience(event);
  if (audience === "invite_only" || (audience === "members_only" && input.actor.kind !== "member")) {
    return {status: "error", code: "NOT_ELIGIBLE"};
  }

  const amountHkdCents = event.ticketPriceHkdCents * parsedSeats.data.length;
  // Validated BEFORE the order row is written: a bad `APP_URL` must fail with no
  // side effect, not strand a pending order holding the buyer's seats for the
  // whole hold window and then error. Nothing between the row write and the
  // session call reads configuration, so this is the only place that can.
  const origin = appOrigin(dependencies.appUrl);
  const created = await dependencies.orders.createOrder({
    actor: input.actor,
    eventId: event.id,
    buyerProfileId,
    buyerName: input.buyer.name,
    buyerEmail: input.buyer.email,
    buyerLocale: input.locale,
    idempotencyKey: input.idempotencyKey,
    seats: parsedSeats.data,
    amountHkdCents,
    now,
  });
  if (!created.ok) {
    const code: TicketCheckoutErrorCode = created.reason === "EVENT_CLOSED"
      ? "EVENT_CLOSED"
      : created.reason === "NOT_ELIGIBLE"
        ? "NOT_ELIGIBLE"
      : created.reason === "ATTEMPT_CHANGED"
        ? "RETRY_CHANGED"
        : created.reason === "ATTEMPT_EXPIRED"
          ? "RETRY_EXPIRED"
          : created.reason === "ATTEMPT_COMPLETED"
            ? "ALREADY_COMPLETED"
            : created.reason === "SOLD_OUT"
              ? "SOLD_OUT"
              : created.reason === "EVENT_NOT_TICKETED"
                ? "EVENT_NOT_TICKETED"
                // A mismatch means this service computed the amount wrongly; it is our
                // bug, not the buyer's, so it is reported as unavailable.
                : created.reason === "AMOUNT_MISMATCH"
                  ? "UNAVAILABLE"
                  : "EVENT_NOT_FOUND";
    return {status: "error", code};
  }
  // Only createOrder can confirm that a retry matches the immutable order details.
  const unavailableAfterOrder = {status: "error", code: "UNAVAILABLE", orderAccepted: true} as const;
  // Reuse an attached session until the provider confirms that it has expired.
  if (created.order.stripeCheckoutSessionId || created.order.stripeCheckoutUrl) {
    if (!created.order.stripeCheckoutSessionId || !created.order.stripeCheckoutUrl) {
      return unavailableAfterOrder;
    }
    let status: "open" | "complete" | "expired";
    try {
      status = await dependencies.stripe.ticketSessionStatus(created.order.stripeCheckoutSessionId);
    } catch {
      return unavailableAfterOrder;
    }
    if (status === "complete") return {status: "error", code: "ALREADY_COMPLETED"};
    if (status === "expired") {
      try {
        const released = await dependencies.orders.expireBySession(created.order.stripeCheckoutSessionId, created.order.id);
        return released ? {status: "error", code: "RETRY_EXPIRED", orderReleased: true} : unavailableAfterOrder;
      } catch {
        return unavailableAfterOrder;
      }
    }
    return {status: "redirect", url: created.order.stripeCheckoutUrl};
  }

  // Stripe compares the full request for a reused idempotency key. Derive the
  // provider expiry from the order's immutable hold instead of a fresh clock read.
  // Stop retries once the fixed expiry approaches Stripe's 30-minute minimum;
  // an unattached session has never supplied a payable URL to this buyer.
  const sessionExpiresAt = ticketSessionDeadline(created.order.expiresAt);
  if (sessionExpiresAt.getTime() - dependencies.now().getTime() < TICKET_HOLD_MS + 60_000) {
    try {
      const released = await dependencies.orders.expireUnattachedOrder(created.order.id);
      return released ? {status: "error", code: "RETRY_EXPIRED", orderReleased: true} : unavailableAfterOrder;
    } catch {
      return unavailableAfterOrder;
    }
  }

  try {
    const returnPaths = ticketReturnPaths(event, created.order.id, input.locale);
    const session = await dependencies.stripe.createEventTicketSession({
      eventTitle: input.locale === "zh-HK" ? event.titleZh : event.titleEn,
      // The PER-SEAT price: Stripe multiplies it by `seats`. The order's own
      // `amountHkdCents` is the total, and it is what the receipt reports -- so
      // the two are the same number only when one seat is bought.
      unitAmountHkdCents: event.ticketPriceHkdCents,
      seats: parsedSeats.data.length,
      orderId: created.order.id,
      successUrl: `${origin}${returnPaths.successPath}`,
      cancelUrl: `${origin}${returnPaths.cancelPath}`,
      idempotencyKey: created.order.idempotencyKey,
      expiresAt: sessionExpiresAt,
    });
    const attached = await dependencies.orders.attachSession(created.order.id, session.id, session.url);
    if (!attached) return unavailableAfterOrder;
    return {status: "redirect", url: session.url};
  } catch {
    // A lost response can hide a created session. Recovery replays the original key.
    return unavailableAfterOrder;
  }
}

/** Called after capability verification. Rebuild the purchase from its stored buyer and ordered seats. */
export async function retryUnattachedCheckout(orderId: string, actor: Actor, deps = defaultDependencies()): Promise<TicketRecoveryResumeResult> {
  const order = await deps.orders.orderById(orderId);
  if (!order || (order.buyerProfileId !== null && (actor.kind !== "member" || order.buyerProfileId !== actor.profileId))) {
    return {status: "error", code: "NOT_FOUND"};
  }
  if (order.status === "paid") return {status: "error", code: "ALREADY_COMPLETED"};
  if (order.status !== "pending") return {status: "error", code: "UNAVAILABLE"};
  const seats = await deps.orders.orderSeats(orderId);
  const result = await createTicketCheckout({
    actor: order.buyerProfileId === null ? ANONYMOUS_ACTOR : actor,
    eventId: order.eventId, idempotencyKey: order.idempotencyKey, locale: order.buyerLocale,
    buyer: {profileId: order.buyerProfileId, name: order.buyerName, email: order.buyerEmail},
    seats: seats.map(seat => ({name: seat.attendeeName, email: seat.attendeeEmail})),
  }, deps);
  if (result.status === "redirect") return result;
  if (result.code === "ALREADY_COMPLETED") return {status: "error", code: result.code};
  if (result.code === "RETRY_EXPIRED") {
    if (result.orderReleased) return {status: "error", code: "RETRY_EXPIRED"};
    // An expiry refusal can also represent a concurrent refund. Only release a stale,
    // unattached order if the guarded update proves it is still pending.
    if (order.expiresAt <= deps.now() && !order.stripeCheckoutSessionId && !order.stripeCheckoutUrl &&
        await deps.orders.expireUnattachedOrder(orderId)) return {status: "error", code: "RETRY_EXPIRED"};
  }
  return {status: "error", code: "UNAVAILABLE"};
}
