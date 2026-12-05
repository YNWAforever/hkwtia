import type {BreadcrumbList, ContactPage, Event, EventAttendanceModeEnumeration, EventSeries, EventStatusType, FAQPage, NewsArticle, Organization, Person, WebSite, WithContext} from 'schema-dts';

import {siteConfig, siteSocialProfiles} from '@/config/site';
import type {EventRecord} from '@/content/schemas';
import type {AppLocale} from '@/i18n/routing';
import type {PublicEventFormat} from '@/lib/events/public';
import {absoluteUrl, localizedPath} from '@/lib/urls';

export type FaqItem = Readonly<{
  question: string;
  answer: string;
}>;

// One WTIA entity for the whole site. Every other builder points at it by `@id` instead of
// re-serialising an anonymous Organization, so a crawler (or an answer engine assembling a
// knowledge panel) sees one association that publishes articles, runs series and has members --
// not N unrelated organisations that happen to share a name.
// Functions, not constants: absoluteUrl reads NEXT_PUBLIC_SITE_URL, and evaluating it at module
// load took `next build` down ("Failed to collect page data", ERR_INVALID_URL) when the variable
// was present but empty. Every other absoluteUrl call here already runs per request.
export function organizationId(): string {
  return `${absoluteUrl('/')}#organization`;
}
export function websiteId(): string {
  return `${absoluteUrl('/')}#website`;
}
function organizationRef() {
  return {'@id': organizationId()} as const;
}

// The registered name, as llms.txt (Willy Approve t341s1501) already publishes it.
export const ORGANIZATION_LEGAL_NAME = 'HONG KONG WIRELESS TECHNOLOGY INDUSTRY ASSOCIATION LIMITED';

// E-68: reads siteConfig.contact -- the English machine-readable record -- never
// Footer.addressLines, which is the per-locale printed authority for what a reader sees.
export function buildOrganizationData(): WithContext<Organization> {
  const {contact} = siteConfig;
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': organizationId(),
    name: siteConfig.name,
    legalName: ORGANIZATION_LEGAL_NAME,
    // Willy Approve t341s1501: drop WiseTech, correct HKWTA → HKWTIA, this order only.
    alternateName: ['WTIA', '香港無線科技商會', 'HKWTIA'],
    description: siteConfig.defaultDescription,
    url: absoluteUrl('/'),
    logo: absoluteUrl(siteConfig.defaultImage),
    email: contact.email,
    // The same four profiles the footer links on every page; nothing new is asserted here.
    sameAs: siteSocialProfiles.map(({href}) => href),
    contactPoint: [{
      '@type': 'ContactPoint',
      contactType: 'general enquiries',
      email: contact.email,
      availableLanguage: ['en', 'zh-Hant'],
    }],
    ...(contact.phone ? {telephone: contact.phone} : {}),
    // Address stays out of JSON-LD while Q11 is unconfirmed. An empty list must not
    // emit a postal address built from nothing.
    ...(contact.addressLines.length > 0 ? {address: {
      '@type': 'PostalAddress' as const,
      streetAddress: contact.addressLines.slice(0, -1).join(', '),
      addressLocality: contact.addressLines.at(-1),
      addressCountry: 'HK',
    }} : {}),
  };
}

// t578s2629: the visible chairman sentence. schema-dts types Occupation, not a
// Role with startDate, so the approved date stays in the same sentence the
// page shows. No end day — the term is 2026–2028, not a calendar end — and
// no founding date.
export function buildChairmanData(): WithContext<Person> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: 'Willy Lai',
    alternateName: '賴志偉',
    jobTitle: 'Chairman',
    description: 'Willy Lai (賴志偉) has served as WTIA Chairman since 7 October 2026. His term is 2026–2028.',
    // The one WTIA entity, by @id, rather than a second anonymous Organization.
    worksFor: organizationRef(),
  };
}

export function buildWebSiteData(): WithContext<WebSite> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': websiteId(),
    name: siteConfig.name,
    alternateName: siteConfig.publicBrand,
    url: absoluteUrl('/'),
    inLanguage: ['en-HK', 'zh-Hant-HK'],
    publisher: organizationRef(),
  };
}

// The contact page is about the association; its only published channel is the confirmed
// email, which the Organization's contactPoint already carries.
export function buildContactPageData(record: Readonly<{name: string; url: string}>): WithContext<ContactPage> {
  return {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    name: record.name,
    url: record.url,
    about: organizationRef(),
  };
}

export function buildFaqData(items: readonly FaqItem[]): WithContext<FAQPage> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question' as const,
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer' as const,
        text: item.answer,
      },
    })),
  };
}

// Programme B-6: a member-organised event names its company as the organizer, with a URL
// only once Phase B2 gives the company a public page; an admin-authored event (no
// organiser) keeps WTIA. `format` is optional because the static content records that
// also feed this builder carry none.
export type EventDataRecord = Pick<EventRecord, 'slug' | 'startsAt' | 'endsAt'> & Readonly<{
  venue: string | null;
  image?: string;
  format?: PublicEventFormat;
  organiser?: Readonly<{name: string; url: string | null}> | null;
  /**
   * schema.org's `eventStatus`, typed to the schema's own union so a caller
   * cannot pass a raw status string that the builder would have to assert.
   * Omitted for a normal event rather than emitted as `EventScheduled`, because
   * this builder spreads every optional field and a present-but-default value is
   * a claim we do not need to make.
   */
  eventStatus?: EventStatusType;
  /** The record's own summary, when it has one. Never synthesised. */
  description?: string | null;
}>;

const ATTENDANCE_MODE: Readonly<Record<PublicEventFormat, EventAttendanceModeEnumeration>> = {
  in_person: 'https://schema.org/OfflineEventAttendanceMode',
  online: 'https://schema.org/OnlineEventAttendanceMode',
  hybrid: 'https://schema.org/MixedEventAttendanceMode',
};

export function buildEventData(record: EventDataRecord, title: string, locale?: AppLocale): WithContext<Event> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: title,
    startDate: record.startsAt,
    ...(record.endsAt ? {endDate: record.endsAt} : {}),
    ...(record.eventStatus ? {eventStatus: record.eventStatus} : {}),
    ...(record.format ? {eventAttendanceMode: ATTENDANCE_MODE[record.format]} : {}),
    ...(record.description ? {description: record.description} : {}),
    // No photo, no image claim: the WTIA wordmark is not a picture of the event.
    ...(record.image ? {image: absoluteUrl(record.image)} : {}),
    url: absoluteUrl(locale ? localizedPath(locale, `/events/${record.slug}`) : `/events/${record.slug}`),
    ...(record.venue ? {location: {
      '@type': 'Place' as const,
      name: record.venue,
    }} : {}),
    organizer: record.organiser ? {
      '@type': 'Organization',
      name: record.organiser.name,
      ...(record.organiser.url ? {url: record.organiser.url} : {}),
    } : {
      '@type': 'Organization',
      ...organizationRef(),
      name: siteConfig.name,
      url: absoluteUrl('/'),
    },
  };
}

// Programme D-11: a reviewed member page describes the organisation it is about, not WTIA.
// `url` is the member page itself (the canonical place to read about them on this site) and the
// member's own site is `sameAs`, never `url`: a crawler that treated the member's domain as the
// subject url would attribute this page's content to a site we do not control. Every optional
// field is omitted rather than emitted null, because a null in JSON-LD is a claim of absence.
export type MemberOrganizationRecord = Readonly<{
  name: string;
  slug: string;
  website: string | null;
  logoUrl: string | null;
  description: string | null;
}>;

export function buildMemberOrganizationData(
  member: MemberOrganizationRecord,
  locale: AppLocale,
): WithContext<Organization> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: member.name,
    url: absoluteUrl(localizedPath(locale, `/members/${member.slug}`)),
    ...(member.logoUrl ? {logo: absoluteUrl(member.logoUrl)} : {}),
    ...(member.website ? {sameAs: [member.website]} : {}),
    ...(member.description ? {description: member.description} : {}),
    memberOf: {
      '@type': 'Organization',
      ...organizationRef(),
      name: siteConfig.name,
      url: absoluteUrl('/'),
    },
  };
}

export type ArticleRecord = Readonly<{
  slug: string;
  title: string;
  description: string;
  publishedAt: Date;
  updatedAt: Date | null;
  author: string | null;
  /** The page's generated share card; posts have no stored image column. */
  image?: string;
  /** Set when the article body is not in the page locale, so the page is not labelled as a translation. */
  inLanguage?: string;
}>;

// Programme D (Phase D public surface): a news post states what it is and when it moved.
// `posts` has no image column. The caller may pass the page's own generated share card (the
// same og:image the page already serves); nothing else stands in for a missing photo.
export function buildArticleData(record: ArticleRecord, locale: AppLocale): WithContext<NewsArticle> {
  const url = absoluteUrl(localizedPath(locale, `/news/${record.slug}`));
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: record.title,
    description: record.description,
    datePublished: record.publishedAt.toISOString(),
    // A post that was never edited is unmodified, not undated.
    dateModified: (record.updatedAt ?? record.publishedAt).toISOString(),
    mainEntityOfPage: url,
    url,
    // BCP 47 content language, matching WebSite.inLanguage; hreflang keeps the routing tag zh-HK.
    inLanguage: record.inLanguage ?? (locale === 'en' ? 'en-HK' : 'zh-Hant-HK'),
    ...(record.image ? {image: absoluteUrl(record.image)} : {}),
    ...(record.author ? {author: {'@type': 'Person' as const, name: record.author}} : {}),
    publisher: organizationRef(),
  };
}

export type EventSeriesRecord = Readonly<{
  key: 'cpai' | 'hkict' | 'tct' | 'asa';
  name: string;
  description: string;
}>;

// Programme D: EventSeries, not Event. These are recurring award and event programmes, and
// Event would assert a single dated occurrence the page does not describe. Individual
// editions remain Event, built by buildEventData.
export function buildEventSeriesData(
  record: EventSeriesRecord,
  locale: AppLocale,
): WithContext<EventSeries> {
  return {
    '@context': 'https://schema.org',
    '@type': 'EventSeries',
    name: record.name,
    description: record.description,
    url: absoluteUrl(localizedPath(locale, `/programs/${record.key}`)),
    organizer: organizationRef(),
  };
}

export type BreadcrumbItem = Readonly<{name: string; url: string}>;

// The caller supplies absolute, already-localized urls: this builder must not decide the locale
// of a trail it is only positioning, and `localizedPath` is the one authority for that (CLAUDE.md
// hard boundary 5 -- a hand-built `/zh-HK/...` here would be invisible until a crawler read it).
export function buildBreadcrumbData(items: readonly BreadcrumbItem[]): WithContext<BreadcrumbList> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem' as const,
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
