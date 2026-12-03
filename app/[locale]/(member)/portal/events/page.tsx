import {inactiveMembership, MembershipRequired} from "@/components/portal/membership-required";
import {revalidatePath} from "next/cache";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {PrivateLink as Link} from "@/components/internal-shell/private-link";

import {EventRegistrationForm} from "@/components/portal/event-registration-form";
import type {AppLocale} from "@/i18n/routing";
import {requireActor} from "@/lib/auth/actor";
import {registerForEvent} from "@/lib/db/repos/events";
import {memberEventViewFromRow} from "@/lib/events/member-contract";
import {listMyCompanyEvents} from "@/lib/events/member-core";
import type {RegistrationActionState} from "@/lib/events/registration-state";
import {runEventRegistrationAction} from "@/lib/portal/event-action-core";
import {getMemberEvents} from "@/lib/portal/content";
import {localizedPath} from "@/lib/urls";

export const dynamic = "force-dynamic";
type Props = Readonly<{params: Promise<{locale: string}>}>;

export default async function MemberEventsPage({params}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  const actor = await requireActor();
  const t = await getTranslations({locale, namespace: "Portal"});
  const events = await getMemberEvents(actor, undefined, locale).catch(inactiveMembership);
  if (events === null) return <MembershipRequired locale={locale} title={t("events.title")} description={t("activeMembershipRequired")} statusLabel={t("membershipStatus")} />;
  // Null when the member manages no company (or the membership is inactive):
  // the publishing section is then simply absent rather than an error.
  const mine = await listMyCompanyEvents(actor).catch(() => null);
  const formatter = new Intl.DateTimeFormat(locale, {dateStyle: "long", timeStyle: "short", timeZone: "Asia/Hong_Kong"});
  const rows = await Promise.all(events.map(async (event) => {
    if ("title" in event) return event;
    const eventT = await getTranslations({locale, namespace: event.namespace});
    return {...event, id: event.slug, title: eventT("title"), description: ""};
  }));
  const messages = {
    registered: t("events.registered"), waitlist: t("events.waitlist"), alreadyRegistered: t("events.alreadyRegistered"), alreadyWaitlisted: t("events.alreadyWaitlisted"),
    unauthenticated: t("events.unauthenticated"), ineligible: t("events.ineligible"), closed: t("events.closed"), error: t("events.registerError"),
  };
  function registrationControl(event: (typeof rows)[number]) {
    if (!("registrationMode" in event)) return <p className="text-sm text-muted-foreground">{t("events.registrationUnavailable")}</p>;
    if (event.registrationMode === "rsvp") {
      const status = event.ownRegistrationStatus;
      if (status && status !== "cancelled") {
        const message = {registered: "alreadyRegistered", attended: "attended", waitlist: "alreadyWaitlisted", no_show: "noShow"} as const;
        const showMeeting = (status === "registered" || status === "attended") && (event.format === "online" || event.format === "hybrid");
        return <div className="space-y-2"><p role="status">{t(`events.${message[status]}`)}</p>
          {showMeeting && event.onlineUrl ? <a className="text-primary underline" href={event.onlineUrl} rel="noopener noreferrer" target="_blank">{t("events.joinOnline")}</a> : null}
        </div>;
      }
      return <EventRegistrationForm action={registerAction} eventId={event.id} links={{ineligible: localizedPath(locale, "/membership"), unauthenticated: localizedPath(locale, "/join")}} messages={messages} pendingLabel={t("events.registering")} registerLabel={t("events.register")}/>;
    }
    if (event.registrationMode === "external" && event.externalRegistrationUrl) {
      return <a className="text-sm font-medium text-primary underline underline-offset-4" href={event.externalRegistrationUrl} rel="noopener noreferrer" target="_blank">{t("events.externalRegister")}</a>;
    }
    if (event.registrationMode === "ticketed" && event.visibility !== "invite_only") {
      const path = event.visibility === "members_only" || event.memberOnly ? `/portal/events/${event.id}/tickets` : `/events/${event.slug}`;
      return <Link className="text-sm font-medium text-primary underline underline-offset-4" href={localizedPath(locale, path)}>{t("events.viewTickets")}</Link>;
    }
    return <p className="text-sm text-muted-foreground">{t("events.registrationUnavailable")}</p>;
  }
  async function registerAction(state: RegistrationActionState, formData: FormData): Promise<RegistrationActionState> {
    "use server";
    return runEventRegistrationAction(state, formData, {
      messages,
      mutate: async (data) => {
        const actionActor = await requireActor();
        const result = await registerForEvent(actionActor, {eventId: data.get("eventId")});
        revalidatePath(`/${locale}/portal/events`);
        return result;
      },
    });
  }
  return <div className="space-y-8"><header className="space-y-3"><p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("events.title")}</p><h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">{t("events.title")}</h1><p className="text-lg text-muted-foreground">{t("events.description")}</p></header>{rows.length === 0 ? <section className="glass-card p-6"><p className="text-muted-foreground">{t("events.empty")}</p></section> : <div className="grid gap-4 md:grid-cols-2">{rows.map((event) => <article className="glass-card space-y-3 p-5" key={event.slug}><h2 className="font-serif text-2xl font-semibold">{event.title}</h2><p className="text-sm"><span className="font-medium">{t("events.date")}:</span> {formatter.format(new Date(event.startsAt))}</p><p className="text-sm"><span className="font-medium">{t("events.venue")}:</span> {event.venue}</p>{registrationControl(event)}</article>)}</div>}{mine ? <section className="space-y-4"><div className="flex flex-wrap items-end justify-between gap-3"><div className="space-y-1"><p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("memberEvents.eyebrow")}</p><h2 className="font-serif text-3xl font-semibold tracking-tight">{t("memberEvents.listTitle")}</h2></div><Link className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={localizedPath(locale, "/portal/events/new")}>{t("memberEvents.newAction")}</Link></div>{mine.events.length === 0 ? <p className="text-muted-foreground">{t("memberEvents.listEmpty")}</p> : <ul className="grid gap-4 md:grid-cols-2">{mine.events.map((row) => ({event: memberEventViewFromRow(row), startsAt: row.starts_at})).map(({event, startsAt}) => <li className="glass-card space-y-2 p-5" key={event.id}><p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">{t(`memberEvents.status.${event.status}`)}</p><h3 className="font-serif text-2xl font-semibold">{event.titleEn}</h3><p className="text-sm"><span className="font-medium">{t("events.date")}:</span> {formatter.format(new Date(startsAt))}</p><Link className="text-sm font-medium underline underline-offset-4" href={localizedPath(locale, `/portal/events/${event.id}/edit`)}>{t("memberEvents.edit")}</Link></li>)}</ul>}</section> : null}</div>;
}
