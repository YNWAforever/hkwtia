/** The most seats one order may buy; a policy cap, not a technical limit. */
export const MAX_TICKET_SEATS = 10;
/** Base interval stored in event_orders.expires_at, including historical orders. */
export const TICKET_HOLD_MS = 30 * 60_000;
/**
 * The expiry handed to Stripe, which must be at least 30 minutes after the
 * session is CREATED. The hold is computed before the order write and the
 * network call, so passing `TICKET_HOLD_MS` verbatim is a rejection by a few
 * seconds of latency. Stripe's lower bound plus slack.
 */
export const TICKET_SESSION_MIN_MS = TICKET_HOLD_MS + 5 * 60_000;

/** Stripe and capacity use the same deadline for all orders written with the base interval. */
export function ticketSessionDeadline(storedExpiry: Date): Date {
  return new Date(storedExpiry.getTime() + TICKET_SESSION_MIN_MS - TICKET_HOLD_MS);
}

/** Compare the indexed stored expiry against this cutoff to include the provider grace period. */
export function ticketHoldCutoff(now: Date): Date {
  return new Date(now.getTime() - (TICKET_SESSION_MIN_MS - TICKET_HOLD_MS));
}

/** Same-browser capability lifetime; longer than the provider session minimum. */
export const TICKET_RECOVERY_MS = 45 * 60_000;
