import type { Metadata } from "next";
import { Suspense } from "react";
import { AwaitReadModel } from "@/components/server/await-read-model";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { EventCalendarView } from "@/components/marketing/event-calendar-view";
import { EventCard } from "@/components/marketing/event-card";
import { EventFilterPanel } from "@/components/marketing/event-filter-panel";
import { EventViewSwitch } from "@/components/marketing/event-view-switch";
import { InterestForm } from "@/components/marketing/interest-form";
import { WhatsAppLink } from "@/components/marketing/whatsapp-link";
import { StructuredData } from "@/components/seo/structured-data";
import { Arrow } from "@/components/wt/arrow";
import { ClosingBand } from "@/components/wt/closing-band";
import { HonestEmpty } from "@/components/wt/honest-empty";
import { InterestBand } from "@/components/wt/interest-band";
import { PageHero } from "@/components/wt/page-hero";
import { Section } from "@/components/wt/section";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { eventsRepository } from "@/lib/db/repos/events";
import { parseEventFilters } from "@/lib/events/filters";
import {
  parsePublicEventPage,
  parsePublicEventStatus,
  PUBLIC_EVENT_PAGE_SIZE,
} from "@/lib/events/public";
import { submitInterestAction } from "@/lib/growth/interest-action";
import { buildPageMetadata } from "@/lib/metadata";
import { routeBreadcrumbItems } from "@/lib/seo/route-breadcrumbs";
import { CoreFontPreloads } from "@/app/[locale]/fonts/core-font-preloads";
import { buildBreadcrumbData } from "@/lib/structured-data";
import { localizedPath } from "@/lib/urls";

export const dynamic = "force-dynamic";
type Props = Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;
const anonymous = { kind: "anonymous", userId: null } as const;
// Group A / Decision (design spec §2): 3 static links, not the donor's unported `/activities/*`.
const RECOMMENDATIONS = [
  { key: "contact", href: "/contact" },
  { key: "showcase", href: "/showcase" },
  { key: "membership", href: "/membership" },
] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Events" });
  return buildPageMetadata({
    locale: locale as AppLocale,
    pathname: "/events",
    title: t("metaTitle"),
    description: t("metaDescription"),
  });
}

export default async function EventsPage({ params, searchParams }: Props) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const [t, common, tInterest, tWhatsApp, tRoot] = await Promise.all([
    getTranslations({ locale, namespace: "Events" }),
    getTranslations({ locale, namespace: "Common" }),
    getTranslations({ locale, namespace: "Interest" }),
    getTranslations({ locale, namespace: "WhatsApp" }),
    // Unscoped: the breadcrumb label keys are fully qualified (`Navigation.links.*`).
    getTranslations({ locale }),
  ]);
  const appLocale = locale as AppLocale;
  const interestLabels = {
    email: tInterest("email"),
    displayName: tInterest("displayName"),
    whatsappNumber: tInterest("whatsappNumber"),
    whatsappOptIn: tInterest("whatsappOptIn"),
    consent: tInterest("consent"),
    website: tInterest("website"),
    submit: tInterest("submit"),
    submitting: tInterest("submitting"),
    success: tInterest("success"),
    invalid: tInterest("invalid"),
    rateLimited: tInterest("rateLimited"),
  };
  const status = parsePublicEventStatus(query.status);
  // Programme B-6: the URL is the whole filter state; each axis validates on its own.
  const filters = parseEventFilters(query);
  const carriedFilters = Object.entries(filters).filter(
    (entry): entry is [string, string] => entry[1] !== null,
  );
  const view = query.view === "calendar" ? "calendar" : "cards";
  // Landing state from /api/events/guest/cancel (B-4). Anything else in ?guest is ignored,
  // so the redirect target can never make this page echo a value it did not write.
  const guestNotice =
    query.guest === "cancelled"
      ? t("guest.cancelled")
      : query.guest === "unknown" || query.guest === "invalid"
        ? t("guest.cancelInvalid")
        : null;
  const asOf = new Date();
  const page = parsePublicEventPage(query.page);
  const recordsPromise = Promise.all([
    eventsRepository.listPublic(anonymous, {
      status,
      asOf,
      locale,
      filters,
      limit: PUBLIC_EVENT_PAGE_SIZE,
      offset: (page - 1) * PUBLIC_EVENT_PAGE_SIZE,
      ...(view === "calendar" ? {orderBy: "start" as const} : {}),
    }),
    eventsRepository.countPublic(anonymous, { status, asOf, filters }),
  ])
    .then(([records, total]) => ({ records, total }))
    .catch(() => null);
  const pageHref = (target: number) => {
    const params = new URLSearchParams({
      status,
      ...Object.fromEntries(carriedFilters),
    });
    if (view === "calendar") params.set("view", view);
    params.set("page", String(target));
    return `/events?${params.toString()}`;
  };
  const filterLabels = {
    legend: t("filters.legend"),
    format: t("filters.format"),
    formats: {
      any: t("filters.formats.any"),
      in_person: t("filters.formats.in_person"),
      online: t("filters.formats.online"),
      hybrid: t("filters.formats.hybrid"),
    },
    month: t("filters.month"),
    organiser: t("filters.organiser"),
    tag: t("filters.tag"),
    apply: t("filters.apply"),
    clear: t("filters.clear"),
  };
  const cardLabels = {
    status: { open: t("status.open"), past: t("status.past") },
    lifecycle: {
      upcoming: t("lifecycle.upcoming"),
      ongoing: t("lifecycle.ongoing"),
      ended: t("lifecycle.ended"),
      cancelled: t("lifecycle.cancelled"),
    },
    venueLabel: t("card.venueLabel"),
    capacityLabel: t("card.capacityLabel"),
    cta: t("card.cta"),
  };

  return (
    <>
      <CoreFontPreloads locale={locale} route="zh/events" />
      <PageHero
        className="defer-following-sections"
        breadcrumb={{
          homeHref: "/",
          homeLabel: common("breadcrumbHome"),
          current: t("breadcrumbCurrent"),
        }}
        breadcrumbLabel={common("breadcrumbLabel")}
        eyebrow={t("eyebrow")}
        image={{
          src: "/archive/tech-connect-community.webp",
          alt: t("heroImageAlt"),
        }}
        lead={t("description")}
        title={t("title")}
        variant="inner"
      />
      {/* One confirmation line. The circular question used to be an h2 via CoreAnswer. */}
      <div className="section">
        <div className="shell">
          <p className="max-w-3xl text-lg leading-relaxed">{t("checkAnswer")}</p>
        </div>
      </div>
      <Section id="events-results" labelledBy="events-results-title">
        <h2 className="sr-only" id="events-results-title">
          {t("resultsHeading")}
        </h2>
        {guestNotice ? (
          <p className="interest-form-status" role="status">
            {guestNotice}
          </p>
        ) : null}
        {/* Real <button> elements (not styled anchors): app/styles/wisetech.css:815 targets
            `.event-quick-tabs button`, not `a`. Plain GET navigation, same idiom as
            components/marketing/showcase-filters.tsx -- no client state. */}
        <form
          action={localizedPath(appLocale, "/events")}
          aria-label={t("quickTabs.label")}
          className="event-quick-tabs"
          method="get"
        >
          {view === "calendar" && <input name="view" type="hidden" value={view} />}
          {carriedFilters.map(([name, value]) => (
            <input key={name} name={name} type="hidden" value={value} />
          ))}
          <button
            aria-pressed={status === "open"}
            className={status === "open" ? "active" : undefined}
            name="status"
            type="submit"
            value="open"
          >
            {t("quickTabs.open")}
          </button>
          <button
            aria-pressed={status === "past"}
            className={status === "past" ? "active" : undefined}
            name="status"
            type="submit"
            value="past"
          >
            {t("quickTabs.past")}
          </button>
        </form>
        <nav
          aria-label={t("activityStrip.label")}
          className="activity-type-strip"
        >
          <Link href="/events?status=open" prefetch={false}>{t("activityStrip.openLabel")}</Link>
          <Link href="/showcase" prefetch={false}>{t("activityStrip.showcaseLabel")}</Link>
        </nav>
        <EventFilterPanel
          filters={filters}
          labels={filterLabels}
          locale={appLocale}
          status={status}
          view={view}
        />
        <Suspense fallback={<p role="status">{common("eventsListLoading")}</p>}>
          <AwaitReadModel pending={recordsPromise}>
            {(result) =>
              result === null ? (
                <HonestEmpty
                  copy={t("unavailableDescription")}
                  title={t("unavailableTitle")}
                  variant="light"
                />
              ) : (
                <>
                  {result.total > PUBLIC_EVENT_PAGE_SIZE || page > 1 ? (
                    <nav
                      aria-label={common("eventsPaginationLabel")}
                      className="directory-actions"
                    >
                      {page > 1 ? (
                        <Link
                          className="button button-quiet"
                          prefetch={false}
                          href={pageHref(
                            Math.min(
                              page - 1,
                              Math.max(
                                1,
                                Math.ceil(
                                  result.total / PUBLIC_EVENT_PAGE_SIZE,
                                ),
                              ),
                            ),
                          )}
                        >
                          {common("previousPage")}
                        </Link>
                      ) : null}
                      <span>
                        {common("eventsPageSummary", {
                          page,
                          count: result.total,
                        })}
                      </span>
                      {page * PUBLIC_EVENT_PAGE_SIZE < result.total ? (
                        <Link
                          className="button"
                          prefetch={false}
                          href={pageHref(page + 1)}
                        >
                          {common("nextPage")}
                        </Link>
                      ) : null}
                    </nav>
                  ) : null}
                  <div className="event-results-head" role="status">
                    <p>
                      <strong>{result.records.length}</strong>
                      {t("resultsHead.label", { count: result.records.length })}
                    </p>
                    {result.records.length > 0 ? (
                      <EventViewSwitch
                        labels={{
                          label: t("viewSwitch.label"),
                          cards: t("viewSwitch.cards"),
                          calendar: t("viewSwitch.calendar"),
                        }}
                      />
                    ) : null}
                  </div>
                  {result.records.length > 0 ? (
                    view === "calendar" ? (
                      <EventCalendarView
                        events={result.records}
                        locale={appLocale}
                      />
                    ) : (
                      <div className="event-library">
                        {result.records.map((event) => (
                          <EventCard
                            event={event}
                            key={event.id}
                            labels={cardLabels}
                            locale={appLocale}
                            status={status}
                            asOf={asOf}
                          />
                        ))}
                      </div>
                    )
                  ) : (
                    <HonestEmpty
                      actions={[{ label: t("empty.action"), href: "/contact" }]}
                      copy={t(`empty.${status}.description`)}
                      title={t(`empty.${status}.title`)}
                      variant="light"
                    />
                  )}
                </>
              )
            }
          </AwaitReadModel>
        </Suspense>
        <div className="inner-card-grid">
          {RECOMMENDATIONS.map((item, index) => (
            <Link className="inner-card" href={item.href} key={item.key} prefetch={false}>
              <span className="inner-card-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>{t(`recommendations.items.${item.key}.title`)}</h3>
              <p>{t(`recommendations.items.${item.key}.copy`)}</p>
              <b>
                {t(`recommendations.items.${item.key}.cta`)} <Arrow />
              </b>
            </Link>
          ))}
        </div>
      </Section>
      <InterestBand
        action={
          <InterestForm
            action={submitInterestAction}
            id="events-interest-form"
            labels={interestLabels}
            locale={appLocale}
          />
        }
        copy={t("interest.copy")}
        eyebrow={t("interest.eyebrow")}
        id="events-interest"
        title={t("interest.title")}
      />
      <ClosingBand
        actions={[
          { label: t("closing.actions.primary"), href: "/contact" },
          { label: t("closing.actions.secondary"), href: "/membership" },
        ]}
        copy={t("closing.copy")}
        extra={
          <WhatsAppLink
            className="text-link light-link"
            label={tWhatsApp("chat")}
            locale={appLocale}
            prefill={tWhatsApp("prefill.events")}
            source="events"
          />
        }
        eyebrow={t("closing.eyebrow")}
        id="events-closing"
        title={t("closing.title")}
      />
      <StructuredData
        data={buildBreadcrumbData(
          routeBreadcrumbItems(appLocale, "/events", tRoot),
        )}
      />
    </>
  );
}
