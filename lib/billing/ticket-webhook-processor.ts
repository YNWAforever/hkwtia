import "server-only";

import type {Actor} from "@/lib/membership/lifecycle";
import {RefundPendingError, stripeBillingAdapter} from "@/lib/billing/stripe";
import type {EventOrdersRepository, OrderRecord} from "@/lib/db/repos/event-orders";
import {eventOrdersRepository} from "@/lib/db/repos/event-orders";
import {appEnv, emailEnv, ticketPassEnv} from "@/lib/config/env";
import {renderEmail} from "@/lib/email/render";
import type {EmailVariables} from "@/lib/email/catalog";
import {createConfiguredEmailTransport} from "@/lib/email/transport";
import type {TicketProcessor, TicketWebhookCommand} from "@/lib/billing/webhook-service";
import {ticketEventPath} from "@/lib/tickets/eligibility";
import {localizedPath} from "@/lib/urls";
import {signPassToken} from "@/lib/tickets/pass-token";
import {deliverTicketEmailsForOrder, productionTicketEmailDependencies} from "@/lib/billing/ticket-email-runner";

type TicketEmailDependencies = Readonly<{
  renderEmail: typeof renderEmail;
  transport: ReturnType<typeof createConfiguredEmailTransport>;
  emailFrom: string;
}>;

export type TicketProcessorDependencies = Readonly<{
  orders: Pick<EventOrdersRepository, "settlePaid" | "expireBySession" | "eventSummary" | "seatsOfOrder" | "orderSeats" | "seatForPass" | "reconcileRefundedOrder">;
  /** Reconcile a committed refund before a redelivered checkout can reissue it. */
  fullyRefundedPaymentIntent: (paymentIntentId: string, expectedAmountHkdCents: number) => Promise<boolean>;
  /** The deterministic key makes a still-due refund safe to re-issue. */
  refundPaymentIntent: (paymentIntentId: string, idempotencyKey: string, orderId: string) => Promise<void>;
  email: TicketEmailDependencies;
  /** For the receipt's "view the event" link, built from the order's own locale. */
  appUrl: string;
  /** Signs each attendee's pass URL; the pass page verifies with the same key. */
  passSecret: string;
  now: () => Date;
  /** Production delivery uses the committed outbox intents. */
  deliverQueuedOrderNotices?: (orderId: string) => Promise<void>;
  /** Best-effort: a mail failure must not fail the webhook, which Stripe retries. */
  onEmailError?: (error: unknown, context: Readonly<{orderId: string; template: string}>) => void;
}>;

/**
 * Grouped to two decimals in the buyer's locale, because the copy reads
 * `HK${amount}` and a bare `toFixed(2)` renders 100000 as `HK$1000.00`.
 */
function formatHkd(cents: number, locale: "en" | "zh-HK"): string {
  return new Intl.NumberFormat(locale === "zh-HK" ? "zh-HK" : "en-HK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function formatEventDate(value: Date, locale: "en" | "zh-HK"): string {
  return new Intl.DateTimeFormat(locale === "zh-HK" ? "zh-HK" : "en-HK", {
    dateStyle: "long",
    timeZone: "Asia/Hong_Kong",
  }).format(value);
}

type EventSummary = NonNullable<Awaited<ReturnType<EventOrdersRepository["eventSummary"]>>>;

type TicketEmailTemplate = "event_ticket_confirmation" | "event_ticket_refunded" | "event_ticket_refund_failed" | "event_ticket_pass";

/**
 * Overrides for the per-attendee pass: the receipt is the buyer's, so its
 * recipient and link come from the order, while each pass goes to one seat with
 * that seat's own link and its own idempotency key.
 */
type TicketEmailOverrides = Readonly<{attendeeName?: string; to?: string; ctaUrl?: string; idempotencyKey?: string}>;

async function sendTicketEmail(
  dependencies: TicketProcessorDependencies,
  template: TicketEmailTemplate,
  order: OrderRecord,
  event: EventSummary | null,
  overrides: TicketEmailOverrides = {},
  options: Readonly<{throwOnError?: boolean}> = {},
): Promise<void> {
  const eventTitle = event?.title ?? "";
  const ctaUrl = overrides.ctaUrl ?? (event
    ? `${dependencies.appUrl}${ticketEventPath(order.buyerLocale, order.eventId, event)}`
    : dependencies.appUrl);
  try {
    // Every placeholder the copy uses must be supplied here: the renderer throws
    // `EMAIL_VARIABLE_MISSING` / `EMAIL_CTA_URL_REQUIRED`, and because the failure
    // is caught below it would otherwise send nothing and look like success.
    const variables: EmailVariables = template === "event_ticket_confirmation"
      ? {
        eventTitle,
        eventDate: event ? formatEventDate(event.startsAt, order.buyerLocale) : "",
        seatCount: String(await dependencies.orders.seatsOfOrder(order.id)),
        attendees: (await dependencies.orders.orderSeats(order.id)).map((seat) => seat.attendeeName).join(", "),
        amount: formatHkd(order.amountHkdCents, order.buyerLocale),
        orderId: order.id,
        ctaUrl,
        refundPolicyUrl: `${dependencies.appUrl}${localizedPath(order.buyerLocale, "/refund-policy")}`,
      }
      : template === "event_ticket_pass"
        ? {
          eventTitle,
          attendeeName: overrides.attendeeName ?? "",
          eventDate: event ? formatEventDate(event.startsAt, order.buyerLocale) : "",
          venue: event?.venue ?? "",
          ctaUrl,
        }
        : {
          eventTitle,
          amount: formatHkd(order.amountHkdCents, order.buyerLocale),
          orderId: order.id,
          ctaUrl,
        };
    const rendered = await dependencies.email.renderEmail({
      template,
      locale: order.buyerLocale,
      recipientName: order.buyerName,
      classification: "transactional",
      variables,
    });
    await dependencies.email.transport.send({
      to: overrides.to ?? order.buyerEmail,
      from: dependencies.email.emailFrom,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      headers: rendered.headers,
      // Keyed on the order and the outcome: a redelivered webhook re-renders the
      // same message and is a no-op at the transport, while a later refund of the
      // same order is a different key and still sends.
      idempotencyKey: overrides.idempotencyKey ?? `${template === "event_ticket_confirmation" ? "ticket-confirmation" : "ticket-refund"}:${order.id}`,
    });
  } catch (error) {
    // The direct-send fallback must not fail a committed settlement. Production
    // records the notice before this point and retries it from the outbox.
    if (options.throwOnError) throw error;
    dependencies.onEmailError?.(error, {orderId: order.id, template});
  }
}

/**
 * What a pass send actually did. The webhook ignores this (a settled order is
 * never failed over mail), but a staff resend must not report a send that never
 * left: `undeliverable` and `not_admissible` both resolve to the failure message.
 */
export type SeatPassOutcome = "sent" | "undeliverable" | "not_admissible";

/**
 * One seat's pass for a staff resend or injected direct-send fallback. The
 * staff resend passes a fresh attempt so a deliberate resend is not suppressed.
 *
 * The seat id is the only input: the order and the event are resolved here, so
 * a caller cannot pair a seat with the wrong order.
 */
export async function sendSeatPass(
  dependencies: TicketProcessorDependencies,
  input: Readonly<{seatId: string; attemptKey: string}>,
): Promise<SeatPassOutcome> {
  const seat = await dependencies.orders.seatForPass(input.seatId);
  // `seatForPass` returns null for a seat whose order is not `paid`, the same
  // refusal the pass page makes; nothing is sent for a refunded seat.
  if (!seat) return "not_admissible";
  const event = await dependencies.orders.eventSummary(seat.eventId, seat.buyerLocale);
  const passUrl = `${dependencies.appUrl}${localizedPath(seat.buyerLocale, `/pass/${signPassToken({seatId: seat.seatId, eventId: seat.eventId}, dependencies.passSecret)}`)}`;
  try {
    await sendTicketEmail(dependencies, "event_ticket_pass", seat.order, event, {
      attendeeName: seat.attendeeName,
      to: seat.attendeeEmail,
      ctaUrl: passUrl,
      idempotencyKey: `ticket-pass:${seat.seatId}:${input.attemptKey}`,
    }, {throwOnError: true});
    return "sent";
  } catch (error) {
    // Still logged here, once: the webhook's own guard only sees reads that
    // threw before this point, so an email failure must not go unrecorded.
    dependencies.onEmailError?.(error, {orderId: seat.order.id, template: "event_ticket_pass"});
    return "undeliverable";
  }
}

/**
 * Try immediate delivery after a committed refund. Production reads the durable
 * notice written in the refund transaction; injected test dependencies retain
 * the direct-send fallback. Email failure never undoes a refund.
 */
export async function sendOrderRefundEmail(
  order: OrderRecord,
  dependencies: TicketProcessorDependencies = ticketProcessorDependencies(),
  idempotencyKey?: string,
): Promise<void> {
  if (dependencies.deliverQueuedOrderNotices) {
    try { await dependencies.deliverQueuedOrderNotices(order.id); }
    catch (error) { dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_refunded"}); }
    return;
  }
  try {
    // `eventSummary` throws *before* `sendTicketEmail`'s own catch, and a refund
    // email with no event is still better than none, so the read is inside this
    // guard rather than left to escape.
    const event = await dependencies.orders.eventSummary(order.eventId, order.buyerLocale);
    await sendTicketEmail(dependencies, "event_ticket_refunded", order, event, {idempotencyKey});
  } catch (error) {
    dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_refunded"});
  }
}

/** Notify the buyer after a failed refund attempt, whether or not a success notice preceded it. */
export async function sendOrderRefundFailureEmail(order: OrderRecord, eventId: string, dependencies: TicketProcessorDependencies = ticketProcessorDependencies()): Promise<void> {
  if (dependencies.deliverQueuedOrderNotices) {
    try { await dependencies.deliverQueuedOrderNotices(order.id); }
    catch (error) { dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_refund_failed"}); }
    return;
  }
  try {
    const event = await dependencies.orders.eventSummary(order.eventId, order.buyerLocale);
    await sendTicketEmail(dependencies, "event_ticket_refund_failed", order, event, {
      ctaUrl: `${dependencies.appUrl}${localizedPath(order.buyerLocale, "/contact")}`,
      idempotencyKey: `ticket-refund-failed:${order.id}:${eventId}`,
    });
  } catch (error) {
    dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_refund_failed"});
  }
}

let defaultDependencies: TicketProcessorDependencies | undefined;

/**
 * The production dependency bag, built on first use so no env is read at import.
 *
 * The first receipt and pass flow drains the durable outbox. Staff resends use
 * `sendSeatPass` with a fresh attempt key.
 */
export function ticketProcessorDependencies(): TicketProcessorDependencies {
  defaultDependencies ??= {
    orders: eventOrdersRepository,
    fullyRefundedPaymentIntent: (paymentIntentId, amountHkdCents) => stripeBillingAdapter().fullyRefundedPaymentIntent(paymentIntentId, amountHkdCents),
    refundPaymentIntent: (paymentIntentId, idempotencyKey, orderId) => stripeBillingAdapter().refundPaymentIntent(paymentIntentId, idempotencyKey, {orderId, requireSucceeded: true}),
    email: {renderEmail, transport: createConfiguredEmailTransport(), emailFrom: emailEnv().emailFrom},
    appUrl: appEnv().appUrl,
    passSecret: ticketPassEnv().ticketPassTokenSecret,
    now: () => new Date(),
    deliverQueuedOrderNotices: (orderId) => deliverTicketEmailsForOrder(orderId, productionTicketEmailDependencies()),
    onEmailError(error, context) { console.error("ticket email failed", context, error); },
  };
  return defaultDependencies;
}

export function createTicketProcessor(dependencies: TicketProcessorDependencies): TicketProcessor {
  /** One pass per seat. The key carries the settlement instant: identical on a
   *  redelivery (so nothing is re-sent) and different on a deliberate resend. */
  async function sendPassEmails(order: OrderRecord): Promise<void> {
    const seats = await dependencies.orders.orderSeats(order.id);
    const settlement = order.paidAt?.getTime() ?? 0;
    for (const seat of seats) {
      // Direct-send fallback: keep one seat's failure from dropping later seats.
      try {
        await sendSeatPass(dependencies, {seatId: seat.seatId, attemptKey: String(settlement)});
      } catch (error) {
        dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_pass"});
      }
    }
  }

  return {
    async process(_actor: Actor, command: TicketWebhookCommand): Promise<"processed" | "duplicate"> {
      if (command.eventType === "checkout.session.expired") {
        await dependencies.orders.expireBySession(command.checkoutSessionId, command.orderId);
        return "processed";
      }

      const settlement = await dependencies.orders.settlePaid(command.checkoutSessionId, dependencies.now(), command.receipt);
      const order = settlement.order;
      if (!order) return "duplicate";

      if (settlement.status === "oversold" || settlement.status === "refund_due") {
        // `oversold`: the seats were sold between checkout and payment.
        // `refund_due`: the session was paid in the moment our hold lapsed, or a
        // refund we committed but whose provider call failed.
        // Either way the whole charge is returned, never a partial credit.
        // A committed refund-due state with no provider intent is unfinished
        // work. Make Stripe retry instead of permanently acknowledging it.
        if (!command.paymentIntentId) throw new Error("TICKET_PAYMENT_INTENT_MISSING");
        // A checkout event can be redelivered after the provider's
        // idempotency window. The local `refunded` state also covers refunds
        // already settled by cancellation. Verify the full charge before
        // reissuing a `refund_due` request, and avoid repeating its buyer
        // notice after the mail provider's deduplication window too.
        let verified = await dependencies.fullyRefundedPaymentIntent(command.paymentIntentId, order.amountHkdCents);
        if (verified && order.status === "refunded") {
          if (dependencies.deliverQueuedOrderNotices) {
            try { await dependencies.deliverQueuedOrderNotices(order.id); }
            catch (error) { dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_refunded"}); }
          }
          return "processed";
        }
        if (!verified) {
          try { await dependencies.refundPaymentIntent(command.paymentIntentId, `ticket-refund:${order.id}`, order.id); }
          catch (error) { if (error instanceof RefundPendingError) return "processed"; throw error; }
          verified = await dependencies.fullyRefundedPaymentIntent(command.paymentIntentId, order.amountHkdCents);
        }
        // A pending/unknown provider result cannot turn a refund intent into
        // success or send its success notice. The durable intent waits for the
        // succeeded callback or verified outbox reconciliation.
        if (!verified) return "processed";
        if (order.status === "refund_pending" || order.status === "refund_failed") {
          await dependencies.orders.reconcileRefundedOrder(order.id, {
            refundedAt: dependencies.now(), expectedAmountHkdCents: order.amountHkdCents,
            actorUserId: null, actorType: "system", refundReason: order.refundReason ?? "cancelled",
            reason: "provider_reconciled", note: null, stripeEventId: command.eventId,
          });
        }
        if (dependencies.deliverQueuedOrderNotices) {
          try { await dependencies.deliverQueuedOrderNotices(order.id); }
          catch (error) { dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_refunded"}); }
        } else {
          const event = await dependencies.orders.eventSummary(order.eventId, order.buyerLocale);
          await sendTicketEmail(dependencies, "event_ticket_refunded", order, event);
        }
        return "processed";
      }
      if (settlement.status === "paid") {
        if (dependencies.deliverQueuedOrderNotices) {
          try { await dependencies.deliverQueuedOrderNotices(order.id); }
          catch (error) { dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_confirmation"}); }
          return "processed";
        }
        // Only a paid settlement admits anyone, so only it earns a pass. An
        // oversold or late-paid order has already taken the refund branch above.
        //
        // Direct-send fallback still guards failures after settlement. Production
        // retries the committed notices through the scheduled outbox worker.
        try {
          const event = await dependencies.orders.eventSummary(order.eventId, order.buyerLocale);
          await sendTicketEmail(dependencies, "event_ticket_confirmation", order, event);
        } catch (error) {
          dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_confirmation"});
        }
        try {
          await sendPassEmails(order);
        } catch (error) {
          dependencies.onEmailError?.(error, {orderId: order.id, template: "event_ticket_pass"});
        }
      }
      return "processed";
    },
  };
}
