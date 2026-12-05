import type {TicketCheckoutLabels} from "@/components/marketing/ticket-checkout-form";

export function ticketCheckoutLabels(tTicket: (key: string) => string): TicketCheckoutLabels {
  return {
    heading: tTicket("heading"), buyerName: tTicket("buyerName"), buyerEmail: tTicket("buyerEmail"),
    seatCount: tTicket("seatCount"), attendeeName: tTicket("attendeeName"), attendeeEmail: tTicket("attendeeEmail"),
    website: tTicket("website"), submit: tTicket("submit"), submitting: tTicket("submitting"), refundPolicy: tTicket("refundPolicy"),
    fillBuyer: tTicket("fillBuyer"), removeSeat: tTicket("removeSeat"), total: tTicket("total"), paymentNature: tTicket("paymentNature"), eventDate: tTicket("eventDate"), fieldErrors: {required: tTicket("fieldErrors.required"), invalid: tTicket("fieldErrors.invalid"), extra: tTicket("fieldErrors.extra")},
    recoveryRefunded: tTicket("recoveryRefunded"), recoveryRefundPending: tTicket("recoveryRefundPending"), recoveryRefundFailed: tTicket("recoveryRefundFailed"),
    recoveryFailed: tTicket("recoveryFailed"), recoveryExpired: tTicket("recoveryExpired"), recoveryOtherEvent: tTicket("recoveryOtherEvent"),
    recoveryPaid: tTicket("recoveryPaid"), recoveryRetry: tTicket("recoveryRetry"),
    recoveryLoading: tTicket("recoveryLoading"), recoveryTitle: tTicket("recoveryTitle"), recoverySummary: tTicket("recoverySummary"), recoveryResume: tTicket("recoveryResume"), recoveryChecking: tTicket("recoveryChecking"), recoveryUnavailable: tTicket("recoveryUnavailable"),
    errors: {INVALID: tTicket("errors.INVALID"), SOLD_OUT: tTicket("errors.SOLD_OUT"), NOT_ELIGIBLE: tTicket("errors.NOT_ELIGIBLE"), EVENT_CLOSED: tTicket("errors.EVENT_CLOSED"), UNAVAILABLE: tTicket("errors.UNAVAILABLE"), RETRY_CHANGED: tTicket("errors.RETRY_CHANGED"), RETRY_EXPIRED: tTicket("errors.RETRY_EXPIRED"), ALREADY_COMPLETED: tTicket("errors.ALREADY_COMPLETED"), RATE_LIMITED: tTicket("errors.RATE_LIMITED")},
  };
}
