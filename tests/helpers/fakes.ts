import type {Actor} from "@/lib/membership/lifecycle";
import type {
  CheckoutSessionInput,
  CurrentSubscriptionState,
  EventTicketSessionInput,
  InvoiceRecord,
  PortalSessionInput,
  StripeBillingAdapter,
} from "@/lib/billing/stripe";
import {createFakeRepositories as makeRepositories} from "@/tests/helpers/repository-fakes";

export const actorFor = (userId: string, companyRoles?: Readonly<Record<string, "owner" | "admin" | "member">>): Actor => ({
  kind: "member",
  userId,

  profileId: userId,
  companyRoles,
});

export const anonymousActor = (): Actor => ({kind: "anonymous", userId: null});

export const systemActor = (): Actor => ({kind: "system", userId: null, source: "stripe-webhook"});

export const membershipOwnedBy = (companyId: string, id = "membership-company-b") => ({
  id,
  ownerUserId: null,
  companyId,
  planCode: "corporate" as const,
  status: "active" as const,
  seatLimit: 10,
});

export function createFakeRepositories() {
  return makeRepositories({
    memberships: [
      membershipOwnedBy("company-a", "membership-company-a"),
      membershipOwnedBy("company-b", "membership-company-b"),
    ],
    companyMembers: [
      {id: "member-a", companyId: "company-a", userId: "user-a", role: "member", revokedAt: null},
    ],
  });
}

export class FakeStripeBillingAdapter implements StripeBillingAdapter {
  readonly checkoutRequests: CheckoutSessionInput[] = [];
  readonly ticketRequests: EventTicketSessionInput[] = [];
  readonly portalRequests: PortalSessionInput[] = [];
  readonly refundedPaymentIntents: string[] = [];
  readonly refundStateQueries: Array<{paymentIntentId: string; expectedAmountHkdCents: number}> = [];
  paymentIntentId: string | null = "pi_test_intent";
  invoices: InvoiceRecord[] = [];
  checkoutSessionId = "cs_test_session";
  checkoutUrl = "https://checkout.stripe.test/session";
  ticketSessionId = "cs_test_ticket";
  ticketUrl = "https://checkout.stripe.test/ticket";
  ticketStatus: "open" | "complete" | "expired" = "open";
  portalUrl = "https://billing.stripe.test/session";

  async createCheckoutSession(input: CheckoutSessionInput): Promise<{id: string; url: string}> {
    this.checkoutRequests.push(structuredClone(input));
    return {id: this.checkoutSessionId, url: this.checkoutUrl};
  }

  async currentSubscription(subscriptionId: string): Promise<CurrentSubscriptionState> {
    return {stripeSubscriptionId: subscriptionId, stripeCustomerId: "cus_test", nextStatus: "active",
      cancelAtPeriodEnd: false, billingPeriodStart: null, billingPeriodEnd: null};
  }
  async createEventTicketSession(input: EventTicketSessionInput): Promise<{id: string; url: string}> {
    this.ticketRequests.push(structuredClone(input));
    return {id: this.ticketSessionId, url: this.ticketUrl};
  }

  async ticketSessionStatus(sessionId: string): Promise<"open" | "complete" | "expired"> {
    void sessionId;
    return this.ticketStatus;
  }

  async paymentIntentForSession(_sessionId: string): Promise<string | null> {
    return this.paymentIntentId;
  }

  async ticketOrderIdForPaymentIntent(paymentIntentId: string): Promise<string | null> { void paymentIntentId; return null; }

  async refundPaymentIntent(paymentIntentId: string, _idempotencyKey: string): Promise<void> {
    this.refundedPaymentIntents.push(paymentIntentId);
  }

  async fullyRefundedPaymentIntent(paymentIntentId: string, expectedAmountHkdCents: number): Promise<boolean> {
    this.refundStateQueries.push({paymentIntentId, expectedAmountHkdCents});
    return false;
  }

  async createBillingPortalSession(input: PortalSessionInput): Promise<{url: string}> {
    this.portalRequests.push(structuredClone(input));
    return {url: this.portalUrl};
  }

  async listInvoicePage(_customerId: string, cursor?: string) {
    const start = cursor ? this.invoices.findIndex(invoice => invoice.id === cursor) + 1 : 0;
    const items = structuredClone(this.invoices.slice(start, start + 100));
    return {items, nextCursor: start + items.length < this.invoices.length ? items.at(-1)!.id : null};
  }

  async listInvoices(): Promise<InvoiceRecord[]> {
    return structuredClone(this.invoices);
  }
}
