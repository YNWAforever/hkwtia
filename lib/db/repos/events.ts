import {partialUpdate} from "@/lib/validation/partial-update";
import "server-only";
import {memberUpcomingPredicate} from "@/lib/db/repos/portal-paging";

import {and, asc, count, desc, eq, gte, inArray, isNull, lt, notInArray, or, sql, type SQL} from "drizzle-orm";
import {z} from "zod";

import {requireAdmin} from "@/lib/auth/authorize";
import {decodeScopedCursor, encodeScopedCursor, parsePageQuery, type CursorPage} from "@/lib/admin/pagination";
import {AUDIT_DEMO_EVENT_SLUGS, isAuditDemoEventSlug} from "@/config/demo-events";
import {getDb, type Database} from "@/lib/db/repos/common";
import type {AutomationDatabase, AutomationDatabaseLoader} from "@/lib/db/repos/journeys";
import {membershipsRepository} from "@/lib/db/repos/memberships";
import {membershipGrantValiditySql} from "@/lib/db/repos/membership-grant-sql";
import {memberBenefitScopeSql} from "@/lib/db/repos/member-benefit-sql";
import {portalContentRepository} from "@/lib/db/repos/portal-content";
import {auditEvents, companies, companyMembers, eventCancellationIntents, eventCancellationNotifications, eventGuestRegistrations, eventOrderSeats, eventOrders, eventRegistrations, events, media, memberships, profiles, type Event, type EventStatus, type EventVisibility, type PublicProfileStatus} from "@/lib/db/server-schema";
import {assertCanSubmitEvent} from "@/lib/events/entitlement-core";
import {EMPTY_EVENT_FILTERS, hongKongMonthBounds, normaliseEventTag, type EventFilters} from "@/lib/events/filters";
import {eventBoundary, PUBLIC_EVENT_PAGE_SIZE, type PublicEventProjection, type PublicEventStatus} from "@/lib/events/public";
import {deliverMemberRsvpNotice, type MemberRsvpNoticeKind} from "@/lib/events/member-rsvp-mail";
import {enrollEventReminder, type EventReminderEnrollmentInput} from "@/lib/events/reminder-enrollment";
import {canTransitionEvent, derivedEventFlags, hongKongQuarterBounds} from "@/lib/events/status";
import {isPrivateMediaDeliveryUrl, isRegistrableMediaUrl} from "@/lib/media/url";
import {publicMemberPageSlug} from "@/lib/members/public";
import {MEMBERSHIP_PLAN_CODES, type MembershipPlanCode} from "@/lib/membership/constants";
import {requireMember, type Actor, type AdminActor, type CompanyRole} from "@/lib/membership/lifecycle";

const eventIdSchema = z.string().uuid();
const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const publicReadLimitSchema = z.number().int().min(1).max(PUBLIC_EVENT_PAGE_SIZE);
// Rendered as anchors on the public page: `z.url()` alone admits javascript: and data: schemes.
const httpUrlSchema = z.string().trim().url().max(500).refine((value) => /^https?:\/\//i.test(value), {message: "must be an http(s) URL"});
const eventTagsSchema = z.array(z.string().max(200)).max(10)
  .transform((tags) => [...new Set(tags.map(normaliseEventTag).filter((tag): tag is string => tag !== null))]);
const eventInputObjectSchema = z.object({
  slug: slugSchema,
  titleEn: z.string().trim().min(1).max(200),
  titleZh: z.string().trim().min(1).max(200).nullable().optional().default(null),
  descriptionEn: z.string().trim().min(1).max(10_000),
  descriptionZh: z.string().trim().min(1).max(10_000).nullable().optional().default(null),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional().default(null),
  venue: z.string().trim().min(1).max(500).nullable().optional().default(null),
  capacity: z.number().int().positive().nullable().optional().default(null),
  memberOnly: z.boolean().optional().default(false),
  published: z.boolean().optional().default(false),
  heroMediaId: z.string().uuid().nullable().optional().default(null),
  // Phase B1 (D-12). All optional so the admin form keeps sending only the
  // booleans; `reconciledEventFlags` writes both pairs whichever arrives.
  status: z.enum(["draft", "pending_review", "published", "rejected", "cancelled"]).optional(),
  visibility: z.enum(["public", "members_only", "invite_only"]).optional(),
  format: z.enum(["in_person", "online", "hybrid"]).default("in_person"),
  onlineUrl: httpUrlSchema.nullable().optional(),
  registrationMode: z.enum(["rsvp", "external", "ticketed"]).default("rsvp"),
  externalRegistrationUrl: httpUrlSchema.nullable().optional(),
  ticketPriceHkdCents: z.number().int().positive().nullable().optional().default(null),
  // Normalised at the write boundary (programme B-6 review): the public `?tag=` predicate
  // is `tags @> ARRAY['ai']`, so a row tagged "AI" or "Machine Learning" was unreachable.
  // Admin-authored and member-authored tags alike land as `ai` / `machine-learning`;
  // anything that normalises to nothing (punctuation only, over 40 chars) is dropped.
  tags: eventTagsSchema.default([]),
}).strict();
// Mirrors the `events_online_url_check` and `events_external_registration_check`
// constraints so a bad form fails validation instead of a transaction.
function addEventShapeIssues(
  input: Readonly<{startsAt?: Date; endsAt?: Date | null; format?: string; onlineUrl?: string | null; registrationMode?: string; externalRegistrationUrl?: string | null; ticketPriceHkdCents?: number | null}>,
  context: z.RefinementCtx,
): void {
  if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) context.addIssue({code: z.ZodIssueCode.custom, path: ["endsAt"], message: "endsAt must be after startsAt"});
  if (input.format !== undefined && input.format !== "in_person" && !input.onlineUrl) context.addIssue({code: z.ZodIssueCode.custom, path: ["onlineUrl"], message: "onlineUrl is required for online and hybrid events"});
  if (input.registrationMode === "external" && !input.externalRegistrationUrl) context.addIssue({code: z.ZodIssueCode.custom, path: ["externalRegistrationUrl"], message: "externalRegistrationUrl is required for external registration"});
  const ticketed = input.registrationMode === "ticketed";
  if (ticketed && !(typeof input.ticketPriceHkdCents === "number" && input.ticketPriceHkdCents > 0)) {
    context.addIssue({code: z.ZodIssueCode.custom, path: ["ticketPriceHkdCents"], message: "ticketPriceHkdCents is required for ticketed events"});
  }
  // Guarded on the mode being *present*, because a partial update that changes
  // only the price of an already-ticketed event sends no mode. The update path
  // therefore re-applies this rule against the row's OWN mode (see updateEvent);
  // the schema check alone cannot catch a price-only update on a non-ticketed
  // row, because `registration_mode <> 'ticketed' OR price IS NOT NULL AND > 0`
  // is satisfied by exactly that row.
  if (input.registrationMode !== undefined && !ticketed && input.ticketPriceHkdCents != null) {
    context.addIssue({code: z.ZodIssueCode.custom, path: ["ticketPriceHkdCents"], message: "ticketPriceHkdCents is only valid for ticketed events"});
  }
}
// A price-only partial update never names the mode, so the shape rule above
// cannot see the conflict and the table check is satisfied by a non-ticketed row
// carrying a price. The row's own mode decides on update; on create the parsed
// mode is the row's mode by definition.
function assertPriceOnlyOnTicketed(mode: string, price: number | null | undefined): void {
  if (mode !== "ticketed" && price != null) {
    throw new z.ZodError([{code: z.ZodIssueCode.custom, path: ["ticketPriceHkdCents"], message: "ticketPriceHkdCents is only valid for ticketed events"}]);
  }
}
function assertSupportedTicketVisibility(mode: string, visibility: EventVisibility): void {
  if (mode === "ticketed" && visibility === "invite_only") {
    throw new z.ZodError([{code: z.ZodIssueCode.custom, path: ["visibility"], message: "invite-only ticketing is unsupported"}]);
  }
}
const eventInputSchema = eventInputObjectSchema.superRefine(addEventShapeIssues);
// Zod 4 applies defaults inside optional fields. `partialUpdate` drops omitted
// create-time defaults so a patch cannot rewrite columns the caller left out.
const eventUpdateSchema = partialUpdate(eventInputObjectSchema).superRefine((input, context) => {
  if (Object.keys(input).length === 0) context.addIssue({code: z.ZodIssueCode.custom, message: "event update is empty"});
  addEventShapeIssues(input, context);
});
const eventPeriodSchema = z.object({startsAt: z.coerce.date(), endsAt: z.coerce.date().nullable()}).superRefine((input, context) => {
  if (input.endsAt && input.endsAt <= input.startsAt) context.addIssue({code: z.ZodIssueCode.custom, path: ["endsAt"], message: "endsAt must be after startsAt"});
});
const registrationInputSchema = z.object({eventId: eventIdSchema}).strict();

type ReconciledEventFlags = Readonly<{status: EventStatus; visibility: EventVisibility; published: boolean; memberOnly: boolean}>;
type StoredEventInput = z.output<typeof eventInputSchema> & ReconciledEventFlags & Readonly<{publishedAt: Date | null}>;
type StoredEventUpdate = z.output<typeof eventUpdateSchema> & ReconciledEventFlags & Readonly<{publishedAt: Date | null}>;
type EventAudit = Readonly<{
  actorUserId: string;
  actorType: AdminActor["kind"] | "member";
  action: "event.created" | "event.updated" | "event.registration.created";
  targetType: "event";
  targetId: string;
  metadata: Record<string, unknown>;
}>;

export type EventRows = readonly Event[] | Readonly<{list: () => Promise<readonly Event[]>}>;
export type FeaturedPublicEventOptions = Readonly<{asOf: Date; limit: number; locale?: string}>;
type PublicEventHeroSource = Readonly<{url: string; altEn: string; altZh: string; archivedAt: Date | null}>;
type PublicEventOrganiserSource = Readonly<{name: string; slug: string | null; publicProfileStatus: PublicProfileStatus | null}>;
type PublicEventMemoryRow = Readonly<{event: Event; hero: PublicEventHeroSource | null; organiser?: PublicEventOrganiserSource | null}>;
// The shared select for every public projection read: the hero join, plus the
// organiser company's display name and the two columns that decide whether it
// also has a public page (Phase B1 B-4/B-6, completed by Phase B2 D-11).
// Selected as a nested object so drizzle nulls it as a whole when the left join
// misses. The raw `slug` rides along because `?organiser=` matches on it for
// every company; only `publicMemberPageSlug` decides what may become a link.
const publicProjectionSelection = {
  event: events,
  hero: {url: media.url, altEn: media.altEn, altZh: media.altZh, archivedAt: media.archivedAt},
  organiser: {name: companies.displayName, slug: companies.slug, publicProfileStatus: companies.publicProfileStatus},
} as const;
type PublicProjectionRow = Readonly<{event: Event; hero: Readonly<{url: string | null; altEn: string | null; altZh: string | null; archivedAt: Date | null}> | null; organiser: Readonly<{name: string | null; slug: string | null; publicProfileStatus: PublicProfileStatus | null}> | null}>;
function publicMemoryRow(row: PublicProjectionRow): PublicEventMemoryRow {
  return {
    event: row.event,
    hero: row.hero === null || row.hero.url === null ? null : row.hero as PublicEventHeroSource,
    organiser: row.organiser === null || row.organiser.name === null
      ? null
      : {name: row.organiser.name, slug: row.organiser.slug, publicProfileStatus: row.organiser.publicProfileStatus},
  };
}
export type PublicEventSource = readonly (Event | PublicEventMemoryRow)[] | Readonly<{list: () => Promise<readonly (Event | PublicEventMemoryRow)[]>}>;
export type PublicEventReadOptions = Readonly<{status: PublicEventStatus; asOf: Date; locale?: string; limit?: number; offset?: number; orderBy?: "start"; filters?: EventFilters; source?: PublicEventSource}>;
export type PublicEventSlugOptions = Readonly<{asOf: Date; source?: PublicEventSource}>;
export type MemberEventEligibility = Readonly<{hasEligibleMembership: (actor: Extract<Actor, {kind: "member"}>) => Promise<boolean>}>;
export type EventMutationDependencies = Readonly<{transaction: <T>(work: (transaction: Readonly<{
  insertEvent: (input: StoredEventInput) => Promise<Event>;
  lockEvent: (id: string) => Promise<Event | null>;
  updateEvent: (id: string, input: StoredEventUpdate, updatedAt: Date) => Promise<Event | null>;
  lockActiveMedia: (id: string) => Promise<Readonly<{id: string; archivedAt: Date | null}> | null>;
  insertAudit: (input: EventAudit) => Promise<void>;
}>) => Promise<T>) => Promise<T>}>;
export type RegistrationStatus = "registered" | "waitlist" | "cancelled" | "attended" | "no_show";
export type EventRegistrationDependencies = Readonly<{transaction: <T>(work: (transaction: Readonly<{
  lockEvent: (eventId: string) => Promise<Readonly<{id: string; slug?: string; titleEn?: string; titleZh?: string | null; capacity: number | null; published: boolean; registrationMode: Event["registrationMode"]; visibility: Event["visibility"]; startsAt: Date; endsAt: Date | null}> | null>;
  hasEligibleMembership: (profileId: string) => Promise<boolean>;
  getRegistration: (eventId: string, profileId: string) => Promise<Readonly<{status: RegistrationStatus}> | null>;
  countRegistered: (eventId: string) => Promise<number>;
  upsertRegistration: (eventId: string, profileId: string, status: "registered" | "waitlist") => Promise<void>;
  insertAudit: (input: EventAudit) => Promise<void>;
}>) => Promise<T>) => Promise<T>; now?: () => Date; enrollReminder?: (input: EventReminderEnrollmentInput) => Promise<void>}>;

export type LocalizedEvent = Readonly<{
  id: string; slug: string; title: string; description: string; startsAt: string; endsAt: string | null;
  // The meeting link travels to the server-rendered portal list, which shows it only to a registered member.
  format: Event["format"] | null; onlineUrl: string | null;
  venue: string | null; capacity: number | null; memberOnly: boolean; published: boolean; registrationMode: Event["registrationMode"]; visibility: Event["visibility"]; externalRegistrationUrl: string | null;
}>;

async function rowsFrom(source?: EventRows): Promise<readonly Event[]> {
  if (source && "list" in source) return source.list();
  if (source) return source;
  const db = await getDb();
  return db.select().from(events).orderBy(asc(events.startsAt), asc(events.slug));
}

function sorted(rows: readonly Event[]): Event[] {
  return [...rows].sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime() || left.slug.localeCompare(right.slug));
}

function isPublicMemoryRow(row: Event | PublicEventMemoryRow): row is PublicEventMemoryRow {
  return "event" in row;
}

async function publicRowsFrom(source?: PublicEventSource): Promise<readonly PublicEventMemoryRow[]> {
  if (source) {
    const rows = "list" in source ? await source.list() : source;
    return rows.map((row) => isPublicMemoryRow(row) ? row : {event: row, hero: null});
  }
  const database = await getDb();
  const rows = await database.select(publicProjectionSelection).from(events)
    .leftJoin(media, eq(events.heroMediaId, media.id))
    .leftJoin(companies, eq(events.organiserCompanyId, companies.id));
  return rows.map(publicMemoryRow);
}

function projectPublicEvent(row: PublicEventMemoryRow, locale: string): PublicEventProjection {
  const {event, hero, organiser} = row;
  const useChinese = locale === "zh-HK";
  return {
    id: event.id,
    slug: event.slug,
    title: useChinese && event.titleZh ? event.titleZh : event.titleEn,
    description: useChinese && event.descriptionZh ? event.descriptionZh : event.descriptionEn,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    venue: event.venue,
    capacity: event.capacity,
    hero: hero && hero.archivedAt === null && (isPrivateMediaDeliveryUrl(hero.url) || isRegistrableMediaUrl(hero.url)) ? {url: hero.url, alt: useChinese ? hero.altZh : hero.altEn} : null,
    format: event.format,
    onlineUrl: event.onlineUrl,
    tags: [...event.tags],
    registrationMode: event.registrationMode,
    externalRegistrationUrl: event.externalRegistrationUrl,
    ticketPriceHkdCents: event.ticketPriceHkdCents,
    cancelled: event.status === "cancelled",
    // The name is always projected; the slug only where the company really has
    // a published page, so the detail view can never link to a 404 (D-11).
    organiser: organiser ? {name: organiser.name, slug: publicMemberPageSlug(organiser)} : null,
  };
}

// S-1: public reads decide on the enums, never the legacy booleans.
function isPubliclyVisible(event: Pick<Event, "status" | "visibility" | "slug">): boolean {
  return event.status === "published" && event.visibility === "public" && !isAuditDemoEventSlug(event.slug);
}

// Programme D-4d: the detail page is reachable for a cancelled event so a buyer's
// receipt link resolves, while the listing stays opportunities-to-attend only. Two
// predicates rather than one, because the two readers genuinely differ -- a single
// widened rule would put cancelled events back in the listing.
function isPubliclyReachable(event: Pick<Event, "status" | "visibility" | "slug">): boolean {
  return (event.status === "published" || event.status === "cancelled") && event.visibility === "public" && !isAuditDemoEventSlug(event.slug);
}

// Programme B-6: the /events filter axes as SQL, and below as the in-memory twin the
// unit tests run against. Every axis is independent; an unset axis adds no predicate.
function publicFilterPredicates(filters: EventFilters) {
  const predicates: SQL[] = [];
  if (filters.format) predicates.push(eq(events.format, filters.format));
  if (filters.month) {
    const {start, end} = hongKongMonthBounds(filters.month);
    predicates.push(gte(events.startsAt, start), lt(events.startsAt, end));
  }
  // Tags are normalised on every write (eventInputObjectSchema), so the stored spelling
  // is exactly what parseEventFilters produces and plain containment is enough.
  if (filters.tag) predicates.push(sql`${events.tags} @> ARRAY[${filters.tag}]::text[]`);
  // Phase B2 Task 1 landed `companies.slug` (partial unique index + shape check), so the
  // organiser axis is now an equality on the real column rather than a slug derived from
  // the display name in SQL. It matches on the slug of *any* company, published or not:
  // the slug is the organiser's identity, and hiding a member's public page must not also
  // hide the public events they run. `?organiser=` still accepts a typed name, which
  // parseEventFilters normalises to this shape before it reaches here.
  if (filters.organiser) predicates.push(eq(companies.slug, filters.organiser));
  return predicates;
}

function matchesPublicFilters({event, organiser}: PublicEventMemoryRow, filters: EventFilters): boolean {
  if (filters.format && event.format !== filters.format) return false;
  if (filters.month) {
    const {start, end} = hongKongMonthBounds(filters.month);
    if (event.startsAt < start || event.startsAt >= end) return false;
  }
  if (filters.tag && !event.tags.includes(filters.tag)) return false;
  // The twin of `eq(companies.slug, filters.organiser)` above: the stored slug, not the
  // linkable one — an organiser whose page is unpublished is still filterable by slug.
  if (filters.organiser && organiser?.slug !== filters.organiser) return false;
  return true;
}

function publicRowsByStatus(rows: readonly PublicEventMemoryRow[], status: PublicEventStatus, asOf: Date, filters: EventFilters = EMPTY_EVENT_FILTERS, orderBy?: "start"): PublicEventMemoryRow[] {
  return rows
    .filter(({event}) => isPubliclyVisible(event))
    .filter(({event}) => status === "open" ? eventBoundary(event) >= asOf : eventBoundary(event) < asOf)
    .filter((row) => matchesPublicFilters(row, filters))
    .toSorted((left, right) => {
      const boundaryOrder = eventBoundary(left.event).getTime() - eventBoundary(right.event).getTime();
      const timeOrder = orderBy === "start" ? left.event.startsAt.getTime() - right.event.startsAt.getTime() : status === "open" ? boundaryOrder : -boundaryOrder;
      return timeOrder || left.event.slug.localeCompare(right.event.slug) || left.event.id.localeCompare(right.event.id);
    });
}

export async function listPublicEvents(_actor: Actor, options: PublicEventReadOptions): Promise<PublicEventProjection[]> {
  const limit = options.limit === undefined ? undefined : publicReadLimitSchema.parse(options.limit);
  const offset = z.number().int().min(0).max(2147483647).parse(options.offset ?? 0);
  if (offset > 0 && limit === undefined) throw new Error("PUBLIC_EVENT_PAGINATION_REQUIRES_LIMIT");
  const asOf = z.coerce.date().parse(options.asOf);
  const locale = options.locale ?? "en";
  const filters = options.filters ?? EMPTY_EVENT_FILTERS;
  if (options.source) {
    const rows = publicRowsByStatus(await publicRowsFrom(options.source), options.status, asOf, filters, options.orderBy);
    return (limit === undefined ? rows : rows.slice(offset, offset + limit)).map((row) => projectPublicEvent(row, locale));
  }
  const boundary = sql<Date>`coalesce(${events.endsAt}, ${events.startsAt})`;
  const predicate = options.status === "open" ? gte(boundary, asOf) : lt(boundary, asOf);
  const firstOrder = options.orderBy === "start" ? asc(events.startsAt) : options.status === "open" ? asc(boundary) : desc(boundary);
  const order = [firstOrder, asc(events.slug), asc(events.id)];
  const database = await getDb();
  const query = database.select(publicProjectionSelection).from(events)
    .leftJoin(media, eq(events.heroMediaId, media.id))
    .leftJoin(companies, eq(events.organiserCompanyId, companies.id))
    .where(and(eq(events.status, "published"), eq(events.visibility, "public"), notInArray(events.slug, [...AUDIT_DEMO_EVENT_SLUGS]), predicate, ...publicFilterPredicates(filters))).orderBy(...order);
  const rows = await (limit === undefined ? query : query.limit(limit).offset(offset));
  return rows.map((row) => projectPublicEvent(publicMemoryRow(row), locale));
}

/** Anonymous sitemap read: every listed event, including past editions, without full projections. */
export async function listPublicEventSlugs(source?: PublicEventSource): Promise<string[]> {
  if (source) {
    return (await publicRowsFrom(source))
      .filter(({event}) => isPubliclyVisible(event))
      .map(({event}) => event.slug)
      .sort();
  }
  const database = await getDb();
  const rows = await database.select({slug: events.slug}).from(events)
    .where(and(eq(events.status, "published"), eq(events.visibility, "public"), notInArray(events.slug, [...AUDIT_DEMO_EVENT_SLUGS])))
    .orderBy(asc(events.slug));
  return rows.map(({slug}) => slug);
}

export type PublicEventCountOptions = Readonly<{status: PublicEventStatus; asOf: Date; filters?: EventFilters; source?: PublicEventSource}>;

// Aggregate count, not a capped list read: this backs figures like the homepage's
// "past events" tile, which must reflect the true historical total rather than the
// 12-row cap listPublicEvents enforces for paginated public list pages.
export async function countPublicEvents(_actor: Actor, options: PublicEventCountOptions): Promise<number> {
  const asOf = z.coerce.date().parse(options.asOf);
  const filters = options.filters ?? EMPTY_EVENT_FILTERS;
  if (options.source) {
    return publicRowsByStatus(await publicRowsFrom(options.source), options.status, asOf, filters).length;
  }
  const boundary = sql<Date>`coalesce(${events.endsAt}, ${events.startsAt})`;
  const predicate = options.status === "open" ? gte(boundary, asOf) : lt(boundary, asOf);
  const database = await getDb();
  // The organiser predicate reads companies, so the count joins it the way the list does.
  const [row] = await database.select({value: count()}).from(events)
    .leftJoin(companies, eq(events.organiserCompanyId, companies.id))
    .where(and(eq(events.status, "published"), eq(events.visibility, "public"), notInArray(events.slug, [...AUDIT_DEMO_EVENT_SLUGS]), predicate, ...publicFilterPredicates(filters)));
  return Number(row?.value ?? 0);
}

export async function getPublicEventBySlug(slug: unknown, locale: string, options: PublicEventSlugOptions): Promise<PublicEventProjection | null> {
  const parsedSlug = slugSchema.safeParse(slug);
  if (!parsedSlug.success || isAuditDemoEventSlug(parsedSlug.data)) return null;
  if (options.source) {
    const row = (await publicRowsFrom(options.source)).find(({event}) => event.slug === parsedSlug.data && isPubliclyReachable(event));
    return row ? projectPublicEvent(row, locale) : null;
  }
  const database = await getDb();
  const [row] = await database.select(publicProjectionSelection).from(events)
    .leftJoin(media, eq(events.heroMediaId, media.id))
    .leftJoin(companies, eq(events.organiserCompanyId, companies.id))
    .where(and(eq(events.slug, parsedSlug.data), inArray(events.status, ["published", "cancelled"]), eq(events.visibility, "public"))).limit(1);
  if (!row) return null;
  return projectPublicEvent(publicMemoryRow(row), locale);
}

export async function listFeaturedPublicEvents(
  actor: Actor,
  options: FeaturedPublicEventOptions,
  source?: PublicEventSource,
): Promise<PublicEventProjection[]> {
  return listPublicEvents(actor, {
    status: "open",
    asOf: options.asOf,
    locale: options.locale,
    limit: options.limit,
    source,
  });
}

const eligibleStatuses = ["active", "past_due", "cancel_at_period_end"] as const;
const defaultMemberEligibility: MemberEventEligibility = {hasEligibleMembership: async (actor) => (await membershipsRepository.list(actor)).some((membership) => (eligibleStatuses as readonly string[]).includes(membership.status))};

export async function listMemberEvents(actor: Actor, source?: EventRows, eligibility: MemberEventEligibility = defaultMemberEligibility): Promise<Event[]> {
  requireMember(actor);
  if (!await eligibility.hasEligibleMembership(actor)) throw new Error("MEMBERSHIP_INACTIVE");
  if (source) return sorted((await rowsFrom(source)).filter(isMemberVisible));
  const db = await getDb();
  return (await db.select().from(events).where(memberUpcomingPredicate(actor.profileId))
    .orderBy(asc(events.startsAt), asc(events.id)).limit(21)).slice(0, 20);
}

/** A protected detail read: current entitlement and event visibility are both SQL predicates. */
export async function getMemberEventById(actor: Actor, eventId: string): Promise<Event | null> {
  requireMember(actor);
  if (!eventIdSchema.safeParse(eventId).success) return null;
  const db = await getDb();
  const rows = await db.select().from(events).where(and(
    eq(events.id, eventId), eq(events.status, "published"), eq(events.published, true),
    inArray(events.visibility, ["public", "members_only"]),
    notInArray(events.slug, [...AUDIT_DEMO_EVENT_SLUGS]), memberBenefitScopeSql(actor.profileId),
  )).limit(1);
  return rows[0] ?? null;
}

// Members see every published event that is not invite-only. The default
// compatibility source is test-only; runtime upcoming reads are SQL-bounded.
function isMemberVisible(event: Pick<Event, "status" | "visibility" | "slug">): boolean {
  return event.status === "published" && event.visibility !== "invite_only" && !isAuditDemoEventSlug(event.slug);
}

export function localizeEvent(event: Pick<Event, "id" | "slug" | "titleEn" | "titleZh" | "descriptionEn" | "descriptionZh" | "startsAt" | "endsAt" | "venue" | "capacity" | "memberOnly" | "published" | "registrationMode" | "visibility" | "externalRegistrationUrl"> & Readonly<{format?: Event["format"] | null; onlineUrl?: string | null}>, locale: string): LocalizedEvent {
  const useChinese = locale === "zh-HK";
  return {
    id: event.id,
    slug: event.slug,
    title: useChinese && event.titleZh ? event.titleZh : event.titleEn,
    description: useChinese && event.descriptionZh ? event.descriptionZh : event.descriptionEn,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    venue: event.venue,
    capacity: event.capacity,
    format: event.format ?? null,
    onlineUrl: event.onlineUrl ?? null,
    memberOnly: event.memberOnly,
    published: event.published,
    registrationMode: event.registrationMode,
    visibility: event.visibility,
    externalRegistrationUrl: event.externalRegistrationUrl,
  };
}

/**
 * Admin forms still send `published`/`memberOnly`; member forms send
 * `status`/`visibility`. Whichever arrives, both pairs are written (D-12).
 * A boolean update never invents a review state: un-publishing a published
 * row returns it to `draft`, and `published: true` on a row still under
 * review is the staff shortcut that publishes it.
 */
export function reconciledEventFlags(
  input: Readonly<{published?: boolean; memberOnly?: boolean; status?: EventStatus; visibility?: EventVisibility}>,
  current?: Readonly<{status: EventStatus; visibility: EventVisibility}>,
): ReconciledEventFlags {
  const status = statusFrom(input, current?.status ?? "draft");
  const visibility = visibilityFrom(input, current?.visibility ?? "public");
  return {status, visibility, ...derivedEventFlags({status, visibility})};
}

function statusFrom(input: Readonly<{published?: boolean; status?: EventStatus}>, fallback: EventStatus): EventStatus {
  if (input.status) return input.status;
  if (input.published === undefined) return fallback;
  if (input.published) return "published";
  return fallback === "published" ? "draft" : fallback;
}

function visibilityFrom(input: Readonly<{memberOnly?: boolean; visibility?: EventVisibility}>, fallback: EventVisibility): EventVisibility {
  if (input.visibility) return input.visibility;
  if (input.memberOnly === undefined) return fallback;
  return input.memberOnly ? "members_only" : "public";
}

async function defaultMutationDependencies(): Promise<EventMutationDependencies> {
  const db = await getDb();
  return {transaction: (work) => db.transaction(async (tx) => work({
    insertEvent: async (input) => {
      const [row] = await tx.insert(events).values(input).returning();
      if (!row) throw new Error("EVENT_INSERT_FAILED");
      return row;
    },
    lockEvent: async (id) => (await tx.select().from(events).where(eq(events.id, id)).for("update"))[0] ?? null,
    updateEvent: async (id, input, updatedAt) => (await tx.update(events).set({...input, updatedAt}).where(eq(events.id, id)).returning())[0] ?? null,
    lockActiveMedia: async (id) => (await tx.select({id: media.id, archivedAt: media.archivedAt}).from(media).where(eq(media.id, id)).for("update"))[0] ?? null,
    insertAudit: async (input) => { await tx.insert(auditEvents).values(input); },
  }))};
}

export async function createEvent(actor: Actor, input: unknown, dependencies?: EventMutationDependencies): Promise<Event> {
  requireAdmin(actor);
  const parsed = eventInputSchema.parse(input);
  // The create arm has the whole story — the parsed mode is the row's mode.
  assertPriceOnlyOnTicketed(parsed.registrationMode, parsed.ticketPriceHkdCents);
  assertSupportedTicketVisibility(parsed.registrationMode, parsed.visibility ?? (parsed.memberOnly ? "members_only" : "public"));
  if (isAuditDemoEventSlug(parsed.slug) && reconciledEventFlags(parsed).status === "published") throw new Error("DEMO_EVENT_PUBLICATION_BLOCKED");
  return (dependencies ?? await defaultMutationDependencies()).transaction(async (transaction) => {
    if (parsed.heroMediaId !== null) {
      const mediaRow = await transaction.lockActiveMedia(parsed.heroMediaId);
      if (!mediaRow || mediaRow.archivedAt !== null) throw new z.ZodError([{code: z.ZodIssueCode.custom, path: ["heroMediaId"], message: "EVENT_HERO_MEDIA_INVALID"}]);
    }
    const flags = reconciledEventFlags(parsed);
    const event = await transaction.insertEvent({...parsed, ...flags, publishedAt: flags.status === "published" ? new Date() : null});
    await transaction.insertAudit({actorUserId: actor.profileId, actorType: actor.kind, action: "event.created", targetType: "event", targetId: event.id, metadata: {slug: event.slug}});
    return event;
  });
}

export async function updateEvent(actor: Actor, id: unknown, input: unknown, dependencies?: EventMutationDependencies, expectedUpdatedAt?: Date): Promise<Event | null> {
  requireAdmin(actor);
  const eventId = eventIdSchema.parse(id);
  const parsed = eventUpdateSchema.parse(input);
  if (!(expectedUpdatedAt instanceof Date) || !Number.isFinite(expectedUpdatedAt.getTime())) throw new Error("EVENT_EDIT_REVISION_REQUIRED");
  return (dependencies ?? await defaultMutationDependencies()).transaction(async (transaction) => {
    const current = await transaction.lockEvent(eventId);
    if (!current) return null;
    if (current.status === "cancelled") throw new Error("EVENT_CANCELLED_TERMINAL");
    if (current.updatedAt.getTime() !== expectedUpdatedAt.getTime()) throw new Error("EVENT_EDIT_CONFLICT");
    assertPriceOnlyOnTicketed(parsed.registrationMode ?? current.registrationMode, parsed.ticketPriceHkdCents);
    assertSupportedTicketVisibility(parsed.registrationMode ?? current.registrationMode, visibilityFrom(parsed, current.visibility));
    const flags = reconciledEventFlags(parsed, {status: current.status, visibility: current.visibility});
    if (isAuditDemoEventSlug(current.slug) && flags.status === "published") throw new Error("DEMO_EVENT_PUBLICATION_BLOCKED");
    eventPeriodSchema.parse({startsAt: parsed.startsAt ?? current.startsAt, endsAt: parsed.endsAt === undefined ? current.endsAt : parsed.endsAt});
    if (parsed.heroMediaId !== undefined && parsed.heroMediaId !== null) {
      const mediaRow = await transaction.lockActiveMedia(parsed.heroMediaId);
      if (!mediaRow || mediaRow.archivedAt !== null) throw new z.ZodError([{code: z.ZodIssueCode.custom, path: ["heroMediaId"], message: "EVENT_HERO_MEDIA_INVALID"}]);
    }
    const nextUpdatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
    const event = await transaction.updateEvent(eventId, {...parsed, ...flags, publishedAt: flags.status === "published" ? (current.publishedAt ?? new Date()) : null}, nextUpdatedAt);
    if (!event) return null;
    await transaction.insertAudit({actorUserId: actor.profileId, actorType: actor.kind, action: "event.updated", targetType: "event", targetId: event.id, metadata: {fields: Object.keys(parsed).sort()}});
    return event;
  });
}

async function readEventRegistration(db: Pick<Database, "select">, eventId: string, profileId: string) {
  const [row] = await db.select({status: eventRegistrations.status}).from(eventRegistrations)
    .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.profileId, profileId))).limit(1);
  return row ?? null;
}

async function defaultRegistrationDependencies(): Promise<EventRegistrationDependencies> {
  const db = await getDb();
  return {transaction: (work) => db.transaction(async (tx) => work({
    lockEvent: async (eventId) => (await tx.select({id: events.id, slug: events.slug, titleEn: events.titleEn, titleZh: events.titleZh, capacity: events.capacity, published: events.published, registrationMode: events.registrationMode, visibility: events.visibility, startsAt: events.startsAt, endsAt: events.endsAt}).from(events).where(eq(events.id, eventId)).for("update"))[0] ?? null,
    hasEligibleMembership: async (profileId) => Boolean((await tx.select({id: memberships.id}).from(memberships)
      .leftJoin(companyMembers, and(eq(companyMembers.companyId, memberships.companyId), eq(companyMembers.userId, profileId), isNull(companyMembers.revokedAt)))
      .where(and(or(eq(memberships.ownerUserId, profileId), eq(companyMembers.userId, profileId)), inArray(memberships.status, eligibleStatuses), membershipGrantValiditySql())).limit(1))[0]),
    getRegistration: (eventId, profileId) => readEventRegistration(tx, eventId, profileId),
    countRegistered: async (eventId) => {
      // The event row is locked by registerForEvent. Guest RSVP takes the same
      // lock, so both populations contribute to one serialized capacity check.
      const memberRows = await tx.select({value: count()}).from(eventRegistrations)
        .where(and(eq(eventRegistrations.eventId, eventId), inArray(eventRegistrations.status, ["registered", "attended"])));
      const guestRows = await tx.select({value: count()}).from(eventGuestRegistrations)
        .where(and(eq(eventGuestRegistrations.eventId, eventId), inArray(eventGuestRegistrations.status, ["registered", "attended"])));
      return Number(memberRows[0]?.value ?? 0) + Number(guestRows[0]?.value ?? 0);
    },
    upsertRegistration: async (eventId, profileId, status) => { await tx.insert(eventRegistrations).values({eventId, profileId, status, checkedInAt: null}).onConflictDoUpdate({target: [eventRegistrations.eventId, eventRegistrations.profileId], set: {status, checkedInAt: null}}); },
    insertAudit: async (input) => { await tx.insert(auditEvents).values(input); },
  })), enrollReminder: enrollEventReminder};
}

export async function registerForEvent(actor: Actor, input: unknown, dependencies?: EventRegistrationDependencies): Promise<Readonly<{disposition: "registered" | "waitlist" | "already_registered" | "already_waitlisted"}>> {
  requireMember(actor);
  const {eventId} = registrationInputSchema.parse(input);
  const resolved = dependencies ?? await defaultRegistrationDependencies();
  const outcome = await resolved.transaction<Readonly<{disposition: "registered" | "waitlist" | "already_registered" | "already_waitlisted"; startsAt?: Date; slug?: string; titleEn?: string; titleZh?: string | null}>>(async (transaction) => {
    const event = await transaction.lockEvent(eventId);
    if (!event || !event.published || event.visibility === "invite_only" || isAuditDemoEventSlug(event.slug)) throw new Error("EVENT_NOT_FOUND");
    if (event.registrationMode !== "rsvp") throw new Error("EVENT_REGISTRATION_NOT_RSVP");
    if (eventBoundary(event) < (resolved.now?.() ?? new Date())) throw new Error("EVENT_REGISTRATION_CLOSED");
    if (!await transaction.hasEligibleMembership(actor.profileId)) throw new Error("MEMBERSHIP_INACTIVE");
    const existing = await transaction.getRegistration(eventId, actor.profileId);
    if (existing?.status === "registered" || existing?.status === "attended") return {disposition: "already_registered"};
    if (existing?.status === "waitlist") return {disposition: "already_waitlisted"};
    const disposition = event.capacity !== null && await transaction.countRegistered(eventId) >= event.capacity ? "waitlist" : "registered";
    await transaction.upsertRegistration(eventId, actor.profileId, disposition);
    await transaction.insertAudit({actorUserId: actor.profileId, actorType: "member", action: "event.registration.created", targetType: "event", targetId: eventId, metadata: {disposition}});
    return {disposition, startsAt: event.startsAt, slug: event.slug, titleEn: event.titleEn, titleZh: event.titleZh ?? null};
  });
  if (outcome.disposition === "registered" && outcome.startsAt) {
    // Programme B-5 (S-2): the 24-hour reminder is enrolled after the seat has
    // committed, and only for a confirmed seat — a waitlisted member has
    // nothing to attend yet. It runs outside the transaction and swallows its
    // own failure on purpose: the seat is the member's contract, the reminder
    // is a courtesy, and a journey_state outage must never turn a successful
    // registration into an error the member retries into a duplicate.
    await (resolved.enrollReminder ?? enrollEventReminder)({profileId: actor.profileId, eventId, startsAt: outcome.startsAt})
      .catch((error: unknown) => { console.error("event-reminder-enrolment", {profileId: actor.profileId, eventId, error}); });
  }
  if (!dependencies && (outcome.disposition === "registered" || outcome.disposition === "waitlist") && outcome.slug && outcome.titleEn) {
    await notifyMemberRsvp({
      profileId: actor.profileId, eventId, kind: outcome.disposition, slug: outcome.slug,
      titleEn: outcome.titleEn, titleZh: outcome.titleZh ?? null,
    }).catch((error: unknown) => { console.error("member-rsvp-confirmation", {profileId: actor.profileId, eventId, error}); });
  }
  return {disposition: outcome.disposition};
}

export type MemberCancelDisposition = "cancelled" | "already_cancelled" | "not_registered" | "not_cancellable";

type MemberCancelDependencies = Readonly<{
  transaction: <T>(work: (transaction: Readonly<{
    lockEvent: (eventId: string) => Promise<Readonly<{slug: string; titleEn: string; titleZh: string | null}> | null>;
    lockRegistration: (eventId: string, profileId: string) => Promise<Readonly<{status: string}> | null>;
    markCancelled: (eventId: string, profileId: string) => Promise<void>;
    insertAudit: (input: Readonly<{actorUserId: string; actorType: "member"; action: "event.registration.cancelled"; targetType: "event"; targetId: string; metadata: Record<string, unknown>}>) => Promise<void>;
  }>) => Promise<T>) => Promise<T>;
}>;

async function defaultCancelDependencies(): Promise<MemberCancelDependencies> {
  const db = await getDb();
  return {transaction: (work) => db.transaction(async (tx) => work({
    lockEvent: async (eventId) => (await tx.select({slug: events.slug, titleEn: events.titleEn, titleZh: events.titleZh}).from(events).where(eq(events.id, eventId)).for("update"))[0] ?? null,
    lockRegistration: async (eventId, profileId) => (await tx.select({status: eventRegistrations.status}).from(eventRegistrations).where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.profileId, profileId))).for("update"))[0] ?? null,
    markCancelled: async (eventId, profileId) => { await tx.update(eventRegistrations).set({status: "cancelled", checkedInAt: null}).where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.profileId, profileId))); },
    insertAudit: async (input) => { await tx.insert(auditEvents).values(input); },
  }))};
}

async function notifyMemberRsvp(input: Readonly<{profileId: string; eventId: string; kind: MemberRsvpNoticeKind; slug: string; titleEn: string; titleZh: string | null}>): Promise<void> {
  const db = await getDb();
  const [profile] = await db.select({email: profiles.email, displayName: profiles.displayName, locale: profiles.locale}).from(profiles).where(eq(profiles.id, input.profileId)).limit(1);
  if (!profile?.email) return;
  const locale = profile.locale === "zh-HK" ? "zh-HK" : "en";
  const eventTitle = locale === "zh-HK" && input.titleZh ? input.titleZh : input.titleEn;
  await deliverMemberRsvpNotice({
    to: profile.email, recipientName: profile.displayName, locale, kind: input.kind,
    eventId: input.eventId, profileId: input.profileId, eventTitle, slug: input.slug,
  });
}

/**
 * A signed-in member releases their own seat. Waitlisted members are not promoted:
 * that would admit someone who has not confirmed they can still attend.
 */
export async function cancelOwnEventRegistration(actor: Actor, input: unknown, dependencies?: MemberCancelDependencies): Promise<Readonly<{disposition: MemberCancelDisposition}>> {
  requireMember(actor);
  const {eventId} = registrationInputSchema.parse(input);
  const resolved = dependencies ?? await defaultCancelDependencies();
  const outcome = await resolved.transaction(async (transaction) => {
    const event = await transaction.lockEvent(eventId);
    const registration = await transaction.lockRegistration(eventId, actor.profileId);
    if (!event || !registration) return {disposition: "not_registered" as const};
    if (registration.status === "cancelled") return {disposition: "already_cancelled" as const};
    if (registration.status !== "registered" && registration.status !== "waitlist") return {disposition: "not_cancellable" as const};
    await transaction.markCancelled(eventId, actor.profileId);
    await transaction.insertAudit({
      actorUserId: actor.profileId, actorType: "member", action: "event.registration.cancelled",
      targetType: "event", targetId: eventId, metadata: {previousStatus: registration.status},
    });
    return {disposition: "cancelled" as const, slug: event.slug, titleEn: event.titleEn, titleZh: event.titleZh};
  });
  if (!dependencies && outcome.disposition === "cancelled" && outcome.slug && outcome.titleEn) {
    await notifyMemberRsvp({
      profileId: actor.profileId, eventId, kind: "withdrawn", slug: outcome.slug,
      titleEn: outcome.titleEn, titleZh: outcome.titleZh ?? null,
    }).catch((error: unknown) => { console.error("member-rsvp-withdrawn", {profileId: actor.profileId, eventId, error}); });
  }
  return {disposition: outcome.disposition};
}

export async function getEventBySlug(actor: Actor, slug: unknown, source?: EventRows): Promise<Event | null> {
  const parsedSlug = slugSchema.safeParse(slug);
  if (!parsedSlug.success || (actor.kind !== "staff" && actor.kind !== "exco" && actor.kind !== "superadmin" && isAuditDemoEventSlug(parsedSlug.data))) return null;
  const row = (await rowsFrom(source)).find((event) => event.slug === parsedSlug.data) ?? null;
  if (!row) return null;
  if (actor.kind === "anonymous") return isPubliclyVisible(row) ? row : null;
  if (actor.kind === "member") return isMemberVisible(row) ? row : null;
  if (actor.kind === "system") return null;
  return row;
}

export async function listAdminEvents(actor: Actor, source?: EventRows): Promise<Event[]> {
  requireAdmin(actor);
  return sorted(await rowsFrom(source));
}

export async function getAdminEventById(actor: Actor, eventIdInput: unknown): Promise<Event | null> {
  requireAdmin(actor);
  const eventId = eventIdSchema.parse(eventIdInput);
  const database = await getDb();
  const rows = await database.select().from(events).where(eq(events.id, eventId)).limit(1);
  return rows[0] ?? null;
}

/**
 * One row per person on the door list, whether they came through the member
 * registration (profile-keyed) or the public guest form (B-4). `status` is the
 * text of whichever enum the row came from; the two share `registered`,
 * `waitlist`, `cancelled` and `attended`, and only members can be `no_show`.
 */
export type EventAttendee = Readonly<{
  kind: "member" | "guest" | "ticket";
  profileId: string | null;
  guestId: string | null;
  /** Set only for `kind: "ticket"`: the seat the check-in write addresses. */
  seatId: string | null;
  /** Set only for `kind: "ticket"`. */
  orderId: string | null;
  displayName: string;
  email: string | null;
  organisation: string | null;
  status: string;
  checkedInAt: Date | null;
}>;

// Validates the member/guest UNION rows from `listEventAttendees` the same
// way `memberEventRowSchema` validates `events` rows: a renamed or
// differently-typed column fails loudly here instead of silently coercing
// (the old `String()`/`typeof` mapping let a missing column through as `""`
// or `null` without complaint).
const attendeeRowSchema = z.object({
  kind: z.enum(["member", "guest", "ticket"]),
  profile_id: z.string().nullable(),
  guest_id: z.string().nullable(),
  seat_id: z.string().nullable(),
  order_id: z.string().nullable(),
  display_name: z.string(),
  email: z.string().nullable(),
  organisation: z.string().nullable(),
  status: z.string(),
  checked_in_at: z.coerce.date().nullable(),
});
const attendeeSearchSchema = z.string().trim().max(120).default("");

/** The page and both CSV paths must use one literal, case-insensitive filter. */
function attendeeSearchPredicate(raw: string): SQL {
  const search = raw.toLocaleLowerCase("en");
  return search
    ? sql`(position(${search} in lower(display_name)) > 0 OR position(${search} in lower(coalesce(email, ''))) > 0 OR position(${search} in lower(coalesce(organisation, ''))) > 0 OR position(${search} in coalesce(order_id::text, '')) > 0 OR position(${search} in coalesce(seat_id::text, '')) > 0)`
    : sql`TRUE`;
}

function attendeeRowsCte(eventId: string): SQL {
  return sql`
    WITH attendee_rows AS (
      SELECT 'member'::text AS kind, ${eventRegistrations.profileId} AS profile_id,
        NULL::uuid AS guest_id, NULL::uuid AS seat_id, NULL::uuid AS order_id,
        ${profiles.displayName} AS display_name, ${profiles.email} AS email,
        NULL::text AS organisation, ${eventRegistrations.status}::text AS status,
        ${eventRegistrations.checkedInAt} AS checked_in_at,
        ${eventRegistrations.profileId}::text AS item_id
      FROM ${eventRegistrations}
      JOIN ${profiles} ON ${profiles.id} = ${eventRegistrations.profileId}
      WHERE ${eventRegistrations.eventId} = ${eventId}
      UNION ALL
      SELECT 'guest'::text, NULL::text, ${eventGuestRegistrations.id}, NULL::uuid,
        NULL::uuid, ${eventGuestRegistrations.name}, ${eventGuestRegistrations.email},
        ${eventGuestRegistrations.organisation}, ${eventGuestRegistrations.status}::text,
        ${eventGuestRegistrations.checkedInAt}, ${eventGuestRegistrations.id}::text
      FROM ${eventGuestRegistrations}
      WHERE ${eventGuestRegistrations.eventId} = ${eventId}
      UNION ALL
      SELECT 'ticket'::text, NULL::text, NULL::uuid, ${eventOrderSeats.id},
        ${eventOrders.id}, ${eventOrderSeats.attendeeName},
        ${eventOrderSeats.attendeeEmail}, NULL::text, ${eventOrders.status}::text,
        ${eventOrderSeats.checkedInAt}, ${eventOrderSeats.id}::text
      FROM ${eventOrderSeats}
      JOIN ${eventOrders} ON ${eventOrders.id} = ${eventOrderSeats.orderId}
      WHERE ${eventOrders.eventId} = ${eventId} AND ${eventOrders.status} = 'paid'
    )
  `;
}

function toEventAttendee(row: unknown): EventAttendee {
  const parsed = attendeeRowSchema.parse(row);
  return {
    kind: parsed.kind,
    profileId: parsed.profile_id,
    guestId: parsed.guest_id,
    seatId: parsed.seat_id,
    orderId: parsed.order_id,
    displayName: parsed.display_name,
    email: parsed.email,
    organisation: parsed.organisation,
    status: parsed.status,
    checkedInAt: parsed.checked_in_at,
  };
}

/**
 * `null` means the event id doesn't exist, so the CSV export
 * (lib/admin/event-attendees.ts) can 404 instead of auditing an export of a
 * nonexistent target.
 */
export async function listEventAttendees(actor: Actor, eventIdInput: unknown, deps: MemberEventDependencies = {}): Promise<EventAttendee[] | null> {
  return listEventAttendeesMatching(actor, eventIdInput, "", deps);
}

/** CSV export uses the same filter as the visible door list. */
export async function listEventAttendeesForExport(actor: Actor, eventIdInput: unknown, searchInput: unknown, deps: MemberEventDependencies = {}): Promise<EventAttendee[] | null> {
  return listEventAttendeesMatching(actor, eventIdInput, searchInput, deps);
}

async function listEventAttendeesMatching(actor: Actor, eventIdInput: unknown, searchInput: unknown, deps: MemberEventDependencies): Promise<EventAttendee[] | null> {
  requireAdmin(actor);
  const eventId = eventIdSchema.parse(eventIdInput);
  const search = attendeeSearchSchema.parse(searchInput);
  const database = await memberDatabase(deps);
  const existing = executedRows(await database.execute(sql`SELECT ${events.id} AS id FROM ${events} WHERE ${events.id} = ${eventId}`));
  if (existing.length === 0) return null;
  const rows = executedRows(await database.execute(sql`
    ${attendeeRowsCte(eventId)}
    SELECT * FROM attendee_rows
    WHERE ${attendeeSearchPredicate(search)}
    ORDER BY lower(display_name) ASC, kind ASC, item_id ASC
  `));
  return rows.map(toEventAttendee);
}

export type EventAttendeePage = CursorPage<EventAttendee> & Readonly<{
  totalMatching: number;
}>;

/** Bounded door list with a total computed from the same search predicate. */
export async function listEventAttendeePage(actor: Actor, eventIdInput: unknown, queryInput: unknown, deps: MemberEventDependencies = {}): Promise<EventAttendeePage | null> {
  requireAdmin(actor);
  const eventId = eventIdSchema.parse(eventIdInput);
  const query = parsePageQuery(queryInput);
  const search = query.search.toLocaleLowerCase("en");
  const scope = `event:${eventId}:attendees:${search}`;
  const cursor = query.cursor ? decodeScopedCursor(scope, query.cursor) : null;
  const database = await memberDatabase(deps);
  const existing = executedRows(await database.execute(sql`SELECT ${events.id} AS id FROM ${events} WHERE ${events.id} = ${eventId}`));
  if (existing.length === 0) return null;
  const totalMatching = z.coerce.number().int().nonnegative().parse(
    executedRows(await database.execute(sql`
      ${attendeeRowsCte(eventId)}
      SELECT count(*)::int AS total_matching
      FROM attendee_rows
      WHERE ${attendeeSearchPredicate(query.search)}
    `))[0]?.total_matching,
  );
  const rows = executedRows(await database.execute(sql`
    ${attendeeRowsCte(eventId)},
    filtered_attendees AS (
      SELECT attendee_rows.*, lower(display_name) AS sort_name
      FROM attendee_rows
      WHERE ${attendeeSearchPredicate(query.search)}
    )
    SELECT * FROM filtered_attendees
    WHERE TRUE
      AND ${cursor ? sql`(lower(display_name), kind, item_id) > (${cursor[0]}, ${cursor[1]}, ${cursor[2]})` : sql`TRUE`}
    ORDER BY lower(display_name) ASC, kind ASC, item_id ASC
    LIMIT ${query.limit + 1}
  `));
  const hasNext = rows.length > query.limit;
  const pageRows = rows.slice(0, query.limit);
  const items = pageRows.map(toEventAttendee);
  const last = pageRows.at(-1);
  const nextCursor = hasNext && last ? encodeScopedCursor(scope, [String(last.sort_name), String(last.kind), String(last.item_id)]) : null;
  return {items, nextCursor, totalMatching};
}

// ---------------------------------------------------------------------------
// Phase B1 (B-1): member-authored events. These go through raw SQL on the same
// `AutomationDatabase` seam the journeys repository uses, so a unit test can
// script the rows each statement returns without a database. Rows from
// `execute` arrive snake_case (`organiser_company_id`, `submitted_at`, …);
// callers map the fields they render explicitly and never hand a raw row to
// `localizeEvent`.
// ---------------------------------------------------------------------------

export type MemberEventDependencies = Readonly<{
  loadDatabase?: AutomationDatabaseLoader;
  getCompanyRole?: (actor: Actor, companyId: string) => Promise<CompanyRole | null>;
  now?: () => Date;
  /**
   * Left out of this quarter's count. A `pending_review` row already counts, so
   * re-submitting an edited one would otherwise count it against itself and
   * refuse a company sitting exactly at its limit.
   */
  excludeEventId?: string;
}>;

// A member never sets `published`/`memberOnly` or `status` directly: the
// status comes from which method they call and the booleans from the enums.
// `invite_only` is a staff-only visibility until the invitation flow exists.
const memberEventInputSchema = eventInputObjectSchema
  .omit({published: true, memberOnly: true, status: true, ticketPriceHkdCents: true})
  .extend({visibility: z.enum(["public", "members_only"]), heroMediaId: z.string().uuid().nullable()})
  .strict()
  .superRefine(addEventShapeIssues);

export type MemberEventInput = z.input<typeof memberEventInputSchema>;

// The snake_case shape `SELECT * FROM events` returns through the raw-SQL seam.
// Parsing at the read boundary (rather than trusting `Record<string, unknown>`)
// means a renamed column fails loudly here instead of rendering as "undefined"
// in a member's dashboard. `passthrough` keeps columns nobody renders yet.
const memberEventRowSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  title_en: z.string(),
  title_zh: z.string().nullable(),
  description_en: z.string(),
  description_zh: z.string().nullable(),
  starts_at: z.coerce.date(),
  ends_at: z.coerce.date().nullable(),
  venue: z.string().nullable(),
  capacity: z.number().int().nullable(),
  status: z.enum(["draft", "pending_review", "published", "rejected", "cancelled"]),
  visibility: z.enum(["public", "members_only", "invite_only"]),
  format: z.enum(["in_person", "online", "hybrid"]),
  online_url: z.string().nullable(),
  registration_mode: z.enum(["rsvp", "external", "ticketed"]),
  external_registration_url: z.string().nullable(),
  tags: z.array(z.string()),
  hero_media_id: z.string().nullable(),
  organiser_company_id: z.string().nullable(),
  submitted_by_profile_id: z.string().nullable(),
  submitted_at: z.coerce.date().nullable(),
  published_at: z.coerce.date().nullable(),
  reviewed_at: z.coerce.date().nullable(),
  rejection_reason: z.string().nullable(),
  // Only `listEventsForReview` joins companies; every other read omits it.
  organiser_name: z.string().nullable().optional(),
}).passthrough();

export type MemberEventRow = z.infer<typeof memberEventRowSchema>;
const memberEventReviewRowSchema = memberEventRowSchema.extend({review_version: z.string().regex(/^\d{1,10}$/)});
export type MemberEventReviewRow = z.infer<typeof memberEventReviewRowSchema>;

/** Neon returns `{rows}`; the in-memory executor in tests returns the array itself. */
function executedRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && typeof result === "object" && "rows" in result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

function memberEventRows(result: unknown): MemberEventRow[] {
  return executedRows(result).map((row) => memberEventRowSchema.parse(row));
}

async function memberDatabase(deps: MemberEventDependencies): Promise<AutomationDatabase> {
  return deps.loadDatabase ? deps.loadDatabase() : (await getDb() as unknown as AutomationDatabase);
}

function textArray(values: readonly string[]) {
  // drizzle expands a JS array inside `sql` into a `(a, b)` list, which is
  // not a Postgres array and is a syntax error when empty; build ARRAY[] instead.
  return sql`ARRAY[${sql.join(values.map((value) => sql`${value}`), sql`, `)}]::text[]`;
}

// Duplicates `requireCompanyManager` in `lib/db/repos/cohorts.ts`, which takes
// the role resolver directly rather than a deps bag; unify when a third caller
// appears rather than reshape either signature for two.
async function requireCompanyManager(actor: Actor, companyId: string, deps: MemberEventDependencies): Promise<Extract<Actor, {kind: "member"}>> {
  requireMember(actor);
  const role = await (deps.getCompanyRole ?? portalContentRepository.getCompanyRole)(actor, companyId);
  if (role !== "owner" && role !== "admin") throw new Error("FORBIDDEN");
  return actor;
}

// Drizzle wraps driver errors, so the Postgres code may sit on `cause`.
function isSlugUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {code?: unknown; constraint?: unknown; cause?: unknown};
  if (candidate.code === "23505" && (candidate.constraint === undefined || candidate.constraint === "events_slug_unique")) return true;
  return isSlugUniqueViolation(candidate.cause);
}

type MemberEventWrite = Readonly<{
  parsed: z.output<typeof memberEventInputSchema>;
  status: "draft" | "pending_review";
  company: string;
  profileId: string;
  now: Date;
}>;

function insertMemberEventStatement({parsed, status, company, profileId, now}: MemberEventWrite) {
  const flags = derivedEventFlags({status, visibility: parsed.visibility});
  return sql`
    INSERT INTO ${events}
      (slug, title_en, title_zh, description_en, description_zh, starts_at, ends_at, venue, capacity,
       member_only, published, hero_media_id, organiser_company_id, submitted_by_profile_id, submitted_at,
       status, visibility, format, online_url, registration_mode, external_registration_url, tags)
    VALUES
      (${parsed.slug}, ${parsed.titleEn}, ${parsed.titleZh ?? null}, ${parsed.descriptionEn}, ${parsed.descriptionZh ?? null},
       ${parsed.startsAt}, ${parsed.endsAt ?? null}, ${parsed.venue ?? null}, ${parsed.capacity ?? null},
       ${flags.memberOnly}, ${flags.published}, ${parsed.heroMediaId}, ${company}, ${profileId},
       ${status === "pending_review" ? now : null}, ${status}, ${parsed.visibility}, ${parsed.format}, ${parsed.onlineUrl ?? null},
       ${parsed.registrationMode}, ${parsed.externalRegistrationUrl ?? null}, ${textArray(parsed.tags)})
    RETURNING *
  `;
}

// Only a row this company organises that may still move to `status` is
// updated; the caller distinguishes "not yours" from "no longer editable".
function updateMemberEventStatement(id: string, {parsed, status, company, profileId, now}: MemberEventWrite) {
  const flags = derivedEventFlags({status, visibility: parsed.visibility});
  // Submitting stamps `submitted_at` once; a later draft save keeps it.
  const submittedAt = status === "pending_review" ? sql`COALESCE(${events.submittedAt}, ${now})` : events.submittedAt;
  // The reviewer columns reset on every member write: a revised submission re-enters the queue clean.
  return sql`
    UPDATE ${events} SET
      slug = ${parsed.slug}, title_en = ${parsed.titleEn}, title_zh = ${parsed.titleZh ?? null},
      description_en = ${parsed.descriptionEn}, description_zh = ${parsed.descriptionZh ?? null},
      starts_at = ${parsed.startsAt}, ends_at = ${parsed.endsAt ?? null}, venue = ${parsed.venue ?? null}, capacity = ${parsed.capacity ?? null},
      member_only = ${flags.memberOnly}, published = ${flags.published}, hero_media_id = ${parsed.heroMediaId},
      submitted_by_profile_id = ${profileId}, submitted_at = ${submittedAt},
      status = ${status}, visibility = ${parsed.visibility}, format = ${parsed.format}, online_url = ${parsed.onlineUrl ?? null},
      registration_mode = ${parsed.registrationMode}, external_registration_url = ${parsed.externalRegistrationUrl ?? null}, tags = ${textArray(parsed.tags)},
      reviewed_at = NULL, reviewed_by_profile_id = NULL, rejection_reason = NULL, updated_at = now()
    WHERE ${events.id} = ${id} AND ${events.organiserCompanyId} = ${company} AND ${events.status} IN ('draft', 'rejected', 'pending_review')
    RETURNING *
  `;
}

async function writeMemberEvent(
  actor: Extract<Actor, {kind: "member"}>, companyId: string, input: unknown, status: "draft" | "pending_review",
  deps: MemberEventDependencies, eventId?: string,
): Promise<MemberEventRow> {
  const parsed = memberEventInputSchema.parse(input);
  const id = eventId === undefined ? null : eventIdSchema.parse(eventId);
  const company = eventIdSchema.parse(companyId);
  const database = await memberDatabase(deps);
  return database.transaction(async (transaction) => {
    // Seat revocation and role changes take this membership lock first. A role
    // resolved before this transaction can be revoked while the write waits.
    const membership = executedRows(await transaction.execute(sql`
      SELECT ${memberships.planCode} AS plan_code FROM ${memberships}
      WHERE ${memberships.companyId} = ${company}
        AND ${memberships.status} IN ('active', 'past_due', 'cancel_at_period_end')
      FOR UPDATE
    `))[0];
    if (!membership) throw new Error("NO_MEMBERSHIP_FOR_COMPANY");
    const manager = executedRows(await transaction.execute(sql`
      SELECT ${companyMembers.role} AS role FROM ${companyMembers}
      WHERE ${companyMembers.companyId} = ${company}
        AND ${companyMembers.userId} = ${actor.profileId}
        AND ${companyMembers.revokedAt} IS NULL
        AND ${companyMembers.role} IN ('owner', 'admin')
      FOR UPDATE
    `))[0];
    if (manager?.role !== "owner" && manager?.role !== "admin") throw new Error("FORBIDDEN");
    const plan: MembershipPlanCode | null = status === "pending_review"
      ? z.enum(MEMBERSHIP_PLAN_CODES).parse(membership.plan_code) : null;
    // Read after the lock: a wait may cross a Hong Kong quarter boundary.
    // The same instant determines both the quota window and submitted_at.
    const now = (deps.now ?? (() => new Date()))();
    if (plan !== null) {
      const {start, end} = hongKongQuarterBounds(now);
      const excluded = id === null ? sql`` : sql` AND ${events.id} <> ${id}`;
      const count = executedRows(await transaction.execute(sql`
        SELECT count(*)::int AS count FROM ${events}
        WHERE ${events.organiserCompanyId} = ${company}
          AND ${events.submittedAt} >= ${start} AND ${events.submittedAt} < ${end}
          AND ${events.status} IN ('pending_review', 'published', 'cancelled')${excluded}
      `))[0];
      assertCanSubmitEvent(plan, Number(count?.count ?? 0));
    }
    const write: MemberEventWrite = {parsed, status, company, profileId: actor.profileId, now};
    if (parsed.heroMediaId !== null) {
      // Same rule as the admin path: an archived asset is never re-attached.
      // S-3 adds ownership: a member may only attach media they uploaded
      // themselves through /api/portal/media/upload, so a guessed or shared id
      // (staff-registered rows included) fails with the same field error and
      // reveals nothing about the row. One locked read decides both.
      const hero = executedRows(await transaction.execute(sql`SELECT ${media.id} AS id, ${media.archivedAt} AS archived_at, ${media.registeredByProfileId} AS registered_by_profile_id FROM ${media} WHERE ${media.id} = ${parsed.heroMediaId} FOR UPDATE`))[0];
      const archived = hero !== undefined && hero.archived_at !== null && hero.archived_at !== undefined;
      if (!hero || archived || hero.registered_by_profile_id !== actor.profileId) throw new z.ZodError([{code: z.ZodIssueCode.custom, path: ["heroMediaId"], message: "EVENT_HERO_MEDIA_INVALID"}]);
    }
    let result: unknown;
    try {
      result = await transaction.execute(id === null ? insertMemberEventStatement(write) : updateMemberEventStatement(id, write));
    } catch (error) {
      if (isSlugUniqueViolation(error)) throw new Error("EVENT_SLUG_TAKEN");
      throw error;
    }
    const row = memberEventRows(result)[0];
    if (row) return row;
    if (id === null) throw new Error("EVENT_INSERT_FAILED");
    const owned = executedRows(await transaction.execute(sql`SELECT ${events.status} AS status FROM ${events} WHERE ${events.id} = ${id} AND ${events.organiserCompanyId} = ${write.company}`))[0];
    throw new Error(owned ? "EVENT_NOT_EDITABLE" : "FORBIDDEN");
  });
}

export async function saveMemberEventDraft(actor: Actor, companyId: string, input: unknown, deps: MemberEventDependencies = {}, eventId?: string): Promise<MemberEventRow> {
  const member = await requireCompanyManager(actor, companyId, deps);
  return writeMemberEvent(member, companyId, input, "draft", deps, eventId);
}

/** The locked write reads the current company plan and quota. */
export async function submitMemberEvent(
  actor: Actor, companyId: string, input: unknown,
  deps: MemberEventDependencies = {},
  eventId?: string,
): Promise<MemberEventRow> {
  const member = await requireCompanyManager(actor, companyId, deps);
  return writeMemberEvent(member, companyId, input, "pending_review", deps, eventId);
}

export async function listCompanyEvents(actor: Actor, companyId: string, deps: MemberEventDependencies = {}): Promise<MemberEventRow[]> {
  await requireCompanyManager(actor, companyId, deps);
  const database = await memberDatabase(deps);
  return memberEventRows(await database.execute(sql`
    SELECT * FROM ${events} WHERE ${events.organiserCompanyId} = ${eventIdSchema.parse(companyId)}
    ORDER BY ${events.startsAt} DESC, ${events.slug} ASC
  `));
}

export async function getEventForMemberEdit(actor: Actor, eventId: string, deps: MemberEventDependencies = {}): Promise<MemberEventRow | null> {
  requireMember(actor);
  const id = eventIdSchema.parse(eventId);
  const database = await memberDatabase(deps);
  const row = memberEventRows(await database.execute(sql`SELECT * FROM ${events} WHERE ${events.id} = ${id}`))[0];
  if (!row) return null;
  // An admin-authored event has no organiser, so no member may edit it.
  if (row.organiser_company_id === null) throw new Error("FORBIDDEN");
  await requireCompanyManager(actor, row.organiser_company_id, deps);
  return row;
}

/** S-4: submissions this Hong Kong calendar quarter that went past draft and were not rejected. */
export async function countCompanySubmissionsThisQuarter(actor: Actor, companyId: string, deps: MemberEventDependencies = {}): Promise<number> {
  await requireCompanyManager(actor, companyId, deps);
  const {start, end} = hongKongQuarterBounds((deps.now ?? (() => new Date()))());
  const database = await memberDatabase(deps);
  const excluded = deps.excludeEventId === undefined ? sql`` : sql` AND ${events.id} <> ${eventIdSchema.parse(deps.excludeEventId)}`;
  const row = executedRows(await database.execute(sql`
    SELECT count(*)::int AS count FROM ${events}
    WHERE ${events.organiserCompanyId} = ${eventIdSchema.parse(companyId)}
      AND ${events.submittedAt} >= ${start} AND ${events.submittedAt} < ${end}
      AND ${events.status} IN ('pending_review', 'published', 'cancelled')${excluded}
  `))[0];
  return Number(row?.count ?? 0);
}

const reviewDecisionSchema = z.discriminatedUnion("decision", [
  z.object({decision: z.literal("approve"), reviewVersion: z.string().regex(/^\d{1,10}$/)}).strict(),
  z.object({decision: z.literal("reject"), reason: z.string().trim().min(1).max(1_000), reviewVersion: z.string().regex(/^\d{1,10}$/)}).strict(),
]);

export type EventReviewDecision = z.input<typeof reviewDecisionSchema>;

export async function reviewEvent(actor: Actor, eventId: string, decision: unknown, deps: MemberEventDependencies = {}): Promise<MemberEventRow> {
  requireAdmin(actor);
  const id = eventIdSchema.parse(eventId);
  const parsed = reviewDecisionSchema.parse(decision);
  const database = await memberDatabase(deps);
  return database.transaction(async (transaction) => {
    // FOR UPDATE: a concurrent approve/reject on the same row must serialise so
    // the transition check below sees the other reviewer's outcome, not stale state.
    const current = memberEventRows(await transaction.execute(sql`SELECT * FROM ${events} WHERE ${events.id} = ${id} FOR UPDATE`))[0];
    if (!current) throw new Error("EVENT_NOT_FOUND");
    const next: EventStatus = parsed.decision === "approve" ? "published" : "rejected";
    if (!canTransitionEvent(current.status, next)) throw new Error("INVALID_EVENT_TRANSITION");
    const flags = derivedEventFlags({status: next, visibility: current.visibility});
    const reason = parsed.decision === "reject" ? parsed.reason : null;
    // First publication stamps `published_at`; a rejection leaves it as is.
    const publishedAt = flags.published ? sql`COALESCE(${events.publishedAt}, now())` : events.publishedAt;
    const updated = memberEventRows(await transaction.execute(sql`
      UPDATE ${events}
      SET status = ${next}, published = ${flags.published}, member_only = ${flags.memberOnly}, published_at = ${publishedAt},
          reviewed_at = now(), reviewed_by_profile_id = ${actor.profileId}, rejection_reason = ${reason}, updated_at = now()
      WHERE ${events.id} = ${id} AND ${events.status} = 'pending_review'
        AND ${events}.xmin::text = ${parsed.reviewVersion}
      RETURNING *
    `))[0];
    if (!updated) throw new Error("INVALID_EVENT_TRANSITION");
    await transaction.execute(sql`
      INSERT INTO ${auditEvents} (actor_user_id, actor_type, action, target_type, target_id, metadata)
      VALUES (${actor.profileId}, ${actor.kind}, ${parsed.decision === "approve" ? "event.review.approved" : "event.review.rejected"}, 'event', ${id},
              ${JSON.stringify({slug: current.slug, organiserCompanyId: current.organiser_company_id, reason})}::jsonb)
    `);
    return updated;
  });
}

/**
 * D-4d: the irreversible transition. `cancelled` is terminal, and the write that
 * reaches it commits the status, its derived flags and its audit row together.
 *
 * The explicit `cancelled` refusal is load-bearing. `canTransitionEvent("cancelled",
 * "cancelled")` is TRUE because the table maps `cancelled` to `["cancelled"]`, so a
 * guard that consulted only the table would run a second UPDATE and mint a second
 * `event.cancelled` audit row for one cancellation. `draft` and `rejected`, by
 * contrast, *are* the table's job: it forbids them from reaching `cancelled`.
 */
export type CancelEventOutcome =
  | Readonly<{status: "cancelled"; event: MemberEventRow}>
  | Readonly<{status: "already_cancelled"}>
  | Readonly<{status: "invalid_transition"; from: EventStatus}>
  | Readonly<{status: "not_found"}>;

export async function cancelEvent(actor: Actor, eventId: unknown, deps: MemberEventDependencies = {}): Promise<CancelEventOutcome> {
  requireAdmin(actor);
  const id = eventIdSchema.parse(eventId);
  const database = await memberDatabase(deps);
  return database.transaction(async (transaction) => {
    // FOR UPDATE: a concurrent cancel or review on the same row must serialise so
    // the checks below see the other writer's outcome, not stale state.
    const current = memberEventRows(await transaction.execute(sql`SELECT * FROM ${events} WHERE ${events.id} = ${id} FOR UPDATE`))[0];
    if (!current) return {status: "not_found" as const};
    if (current.status === "cancelled") return {status: "already_cancelled" as const};
    if (!canTransitionEvent(current.status, "cancelled")) return {status: "invalid_transition" as const, from: current.status};
    const flags = derivedEventFlags({status: "cancelled", visibility: current.visibility});
    // `published_at` is left as it stood: it records when the event *was*
    // published, and the derived `published` flag is what unpublishes it now.
    const updated = memberEventRows(await transaction.execute(sql`
      UPDATE ${events}
      SET status = 'cancelled', published = ${flags.published}, member_only = ${flags.memberOnly}, updated_at = now()
      WHERE ${events.id} = ${id}
      RETURNING *
    `))[0];
    if (!updated) return {status: "not_found" as const};
    await transaction.execute(sql`
      INSERT INTO ${auditEvents} (actor_user_id, actor_type, action, target_type, target_id, metadata)
      VALUES (${actor.profileId}, ${actor.kind}, 'event.cancelled', 'event', ${id},
              ${JSON.stringify({slug: current.slug, from: current.status})}::jsonb)
    `);
    // Snapshot identities and contact fields while the event lock prevents new RSVPs.
    // One set-based write, no synchronous email. The worker pages durable rows.
    await transaction.execute(sql`
      INSERT INTO ${eventCancellationIntents} (event_id, revision, cancelled_at, actor_profile_id)
      VALUES (${id}, 1, now(), ${actor.profileId}) ON CONFLICT (event_id) DO NOTHING
    `);
    await transaction.execute(sql`
      INSERT INTO ${eventCancellationNotifications}
        (event_id, revision, registration_kind, registration_id, channel,
         recipient_name, recipient_email, recipient_locale, status, idempotency_key)
      SELECT ${id}::uuid, 1, 'member', r.profile_id, 'email', p.display_name, p.email, p.locale,
             'pending', 'event-cancel:' || ${id}::text || ':1:member:' || r.profile_id || ':email'
      FROM ${eventRegistrations} AS r JOIN ${profiles} AS p ON p.id = r.profile_id
      WHERE r.event_id = ${id} AND r.status IN ('registered', 'waitlist', 'attended')
      UNION ALL
      SELECT ${id}::uuid, 1, 'guest', g.id::text, 'email', g.name, g.email, g.locale,
             'pending', 'event-cancel:' || ${id}::text || ':1:guest:' || g.id::text || ':email'
      FROM ${eventGuestRegistrations} AS g
      WHERE g.event_id = ${id} AND g.status IN ('registered', 'waitlist', 'attended')
      ON CONFLICT (event_id, revision, registration_kind, registration_id, channel) DO NOTHING
    `);
    return {status: "cancelled" as const, event: updated};
  });
}

/** The numbers the cancellation confirmation shows before an irreversible act. */
export type CancellationPreview = Readonly<{
  paidOrders: number;
  refundTotalHkdCents: number;
  attendees: number;
  /**
   * Member and guest RSVP registrations that are still standing. Separate from
   * `attendees` because the two answer different questions: `attendees` is who
   * a refund covers (paid seats), this is who the cancellation affects. On a
   * free event `attendees` is legitimately zero and this is the only figure that
   * tells staff anyone is affected at all.
   */
  rsvpRegistrants: number;
}>;

const cancellationPreviewRowSchema = z.object({
  paid_orders: z.coerce.number().int().min(0),
  refund_total_hkd_cents: z.coerce.number().int().min(0),
  attendees: z.coerce.number().int().min(0),
  rsvp_registrants: z.coerce.number().int().min(0),
});

/**
 * The costed preview: how many orders the sweep will refund, the total in HKD
 * cents, how many seats those orders cover, and how many RSVP registrants
 * cancellation will leave un-notified. `null` means the event does not exist --
 * a free event is zeroes, not `null`, because "nothing was sold" and "there is
 * no such event" are different answers.
 *
 * The aggregates are separate scalar subqueries on purpose: a single
 * `SELECT sum(amount) … FROM orders JOIN seats` multiplies each order amount by
 * its seat count, so the refund total would overstate what is paid back. The
 * registrant figure reads the door list's two tables (member registrations and
 * guest registrations); a row that cancelled its own place is not a registrant.
 */
export async function cancellationPreview(actor: Actor, eventId: unknown, deps: MemberEventDependencies = {}): Promise<CancellationPreview | null> {
  requireAdmin(actor);
  const id = eventIdSchema.parse(eventId);
  const database = await memberDatabase(deps);
  const row = executedRows(await database.execute(sql`
    SELECT
      (SELECT count(*)::int FROM ${eventOrders} WHERE ${eventOrders.eventId} = ${events.id} AND ${eventOrders.status} = 'paid') AS paid_orders,
      (SELECT COALESCE(sum(${eventOrders.amountHkdCents}), 0)::int FROM ${eventOrders} WHERE ${eventOrders.eventId} = ${events.id} AND ${eventOrders.status} = 'paid') AS refund_total_hkd_cents,
      (SELECT count(*)::int FROM ${eventOrderSeats} JOIN ${eventOrders} ON ${eventOrders.id} = ${eventOrderSeats.orderId} WHERE ${eventOrders.eventId} = ${events.id} AND ${eventOrders.status} = 'paid') AS attendees,
      (SELECT count(*)::int FROM ${eventRegistrations} WHERE ${eventRegistrations.eventId} = ${events.id} AND ${eventRegistrations.status} <> 'cancelled')
        + (SELECT count(*)::int FROM ${eventGuestRegistrations} WHERE ${eventGuestRegistrations.eventId} = ${events.id} AND ${eventGuestRegistrations.status} <> 'cancelled') AS rsvp_registrants
    FROM ${events} WHERE ${events.id} = ${id}
  `))[0];
  if (!row) return null;
  const parsed = cancellationPreviewRowSchema.parse(row);
  return {paidOrders: parsed.paid_orders, refundTotalHkdCents: parsed.refund_total_hkd_cents, attendees: parsed.attendees, rsvpRegistrants: parsed.rsvp_registrants};
}

export async function listEventsForReview(actor: Actor, deps: MemberEventDependencies = {}): Promise<MemberEventReviewRow[]> {
  requireAdmin(actor);
  const database = await memberDatabase(deps);
  // The organiser's display name rides along for the review queue: the
  // companies repository is member-scoped, so staff cannot look it up per row.
  // An admin-authored event has no organiser, hence the LEFT JOIN.
  return executedRows(await database.execute(sql`
    SELECT ${events}.*, ${events}.xmin::text AS review_version, ${companies.displayName} AS organiser_name
    FROM ${events}
    LEFT JOIN ${companies} ON ${companies.id} = ${events.organiserCompanyId}
    WHERE ${events.status} = 'pending_review'
    ORDER BY ${events.submittedAt} ASC NULLS LAST, ${events.slug} ASC
  `)).map((row) => memberEventReviewRowSchema.parse(row));
}

export const eventsRepository = {
  listPublic: listPublicEvents,
  listPublicSlugs: listPublicEventSlugs,
  countPublic: countPublicEvents,
  getPublicBySlug: getPublicEventBySlug,
  listFeaturedPublic: listFeaturedPublicEvents,
  listForMember: listMemberEvents,
  getBySlug: getEventBySlug,
  listForAdmin: listAdminEvents,
  getForAdmin: getAdminEventById,
  create: createEvent,
  update: updateEvent,
  register: registerForEvent,
  listAttendees: listEventAttendees,
  listAttendeesForExport: listEventAttendeesForExport,
  listAttendeePage: listEventAttendeePage,
  saveMemberDraft: saveMemberEventDraft,
  submitMember: submitMemberEvent,
  listForCompany: listCompanyEvents,
  getForMemberEdit: getEventForMemberEdit,
  countCompanySubmissionsThisQuarter,
  review: reviewEvent,
  listForReview: listEventsForReview,
  cancel: cancelEvent,
  cancellationPreview,
};
