import "server-only";
import {getTranslations} from "next-intl/server";
import type {TicketCheckoutLabels} from "@/components/marketing/ticket-checkout-form";
import type {AppLocale} from "@/i18n/routing";
import {ticketCheckoutLabels} from "@/lib/tickets/checkout-labels";

// One label map for the public event page and the member event page, so recovery states match.
export async function getTicketCheckoutLabels(locale: AppLocale): Promise<TicketCheckoutLabels> {
  return ticketCheckoutLabels(await getTranslations({locale, namespace: "Ticket"}));
}
