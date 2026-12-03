import {notFound, redirect} from "next/navigation";
import {getTranslations, setRequestLocale} from "next-intl/server";

import {TicketCheckoutForm} from "@/components/marketing/ticket-checkout-form";
import {inactiveMembership, MembershipRequired} from "@/components/portal/membership-required";
import type {AppLocale} from "@/i18n/routing";
import {getActor} from "@/lib/auth/actor";
import {getMemberTicketEvent} from "@/lib/db/repos/events";
import {profilesRepository} from "@/lib/db/repos/profiles";
import {ticketCheckoutLabels} from "@/lib/tickets/checkout-labels";
import {formatTicketPrice} from "@/lib/tickets/format";
import {localizedPath} from "@/lib/urls";

export const dynamic = "force-dynamic";

type Props = Readonly<{params: Promise<{locale: AppLocale; id: string}>}>;

export default async function MemberTicketPage({params}: Props) {
  const {locale, id} = await params;
  setRequestLocale(locale);
  const actor = await getActor();
  if (!actor) redirect(`${localizedPath(locale, "/member-login")}?next=${encodeURIComponent(`/portal/events/${id}/tickets`)}`);
  if (actor.kind !== "member") notFound();
  const [event, t] = await Promise.all([
    getMemberTicketEvent(actor, id, locale).catch(error => {
      inactiveMembership(error);
      return "inactive" as const;
    }),
    getTranslations({locale, namespace: "Ticket"}),
  ]);
  if (event === "inactive") {
    const portal = await getTranslations({locale, namespace: "Portal"});
    return <MembershipRequired locale={locale} title={portal("events.title")} description={portal("activeMembershipRequired")} statusLabel={portal("membershipStatus")} />;
  }
  if (!event) notFound();
  const salesClosed = event.cancelled || Date.parse(event.startsAt) <= new Date().getTime();
  const profile = salesClosed ? null : await profilesRepository.getById(actor, actor.profileId).catch(() => null);
  return <section className="mx-auto max-w-2xl space-y-6 p-5">
    <h1 className="font-serif text-3xl font-semibold">{event.title}</h1>
    <TicketCheckoutForm cancelled={event.cancelled} salesClosed={salesClosed} key={event.id} eventId={event.id} eventStartsAt={event.startsAt} locale={locale}
        labels={ticketCheckoutLabels(t)} defaultBuyerName={profile?.displayName ?? undefined} defaultBuyerEmail={profile?.email ?? undefined}
        unitAmountHkdCents={event.ticketPriceHkdCents} pricePerSeat={t("price", {price: formatTicketPrice(event.ticketPriceHkdCents, locale)})}
        refundPolicyHref={localizedPath(locale, "/refund-policy")} />
  </section>;
}
