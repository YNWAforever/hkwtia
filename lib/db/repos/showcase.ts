import "server-only";

import {and, asc, desc, eq, getTableColumns, gt, ilike, inArray, isNull, lt, or, sql} from "drizzle-orm";
import {z} from "zod";

import {requireAdmin} from "@/lib/auth/authorize";
import {decodeScopedCursor, encodeScopedCursor, type CursorPage} from "@/lib/admin/pagination";
import {getDb, type Database} from "@/lib/db/repos/common";
import {requireContactWriterSource, type ContactWriterActor} from "@/lib/db/repos/contacts";
import {portalContentRepository} from "@/lib/db/repos/portal-content";
import {
  companyMembers,
  contacts,
  leads,
  media,
  memberships,
  showcaseLeadEmailOutbox,
  showcaseListings,
  type Lead,
  type NewLead,
  type ShowcaseListing,
} from "@/lib/db/server-schema";
import {requireMember, type Actor, type AdminActor, type CompanyRole} from "@/lib/membership/lifecycle";
import {
  listingDraftSchema, listingInputSchema,
  type ListingInput,
  parseShowcaseFilters,
  transitionListingStatus,
  type PublicLogoJoin,
  type ShowcaseFilters,
} from "@/lib/showcase/contracts";

/**
 * A published listing with its curated logo resolved. The registry columns are
 * optional so every existing in-memory test double stays valid.
 */
export type PublicShowcaseRow = ShowcaseListing & PublicLogoJoin;
// PostgreSQL xmin changes on every UPDATE, including same-status resubmissions.
// The staff form carries this snapshot token into the guarded review write.
export type ReviewShowcaseRow = PublicShowcaseRow & Readonly<{reviewVersion: string}>;
export type PublicReadOptions = Readonly<{limit?: number}>;

const publicLogoColumns = {
  logoMediaUrl: media.url,
  logoMediaAltEn: media.altEn,
  logoMediaAltZh: media.altZh,
} as const;

const listingIdSchema = z.string().uuid().or(z.string().min(1));
const slugSchema = z.string().min(2).max(96).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const publicReadLimitSchema = z.number().int().min(1).max(12);
const readLimit = (options: PublicReadOptions = {}) =>
  options.limit === undefined ? undefined : publicReadLimitSchema.parse(options.limit);
// An empty select clears the logo; anything else must be a real registry id.
const reviewVersionSchema = z.string().regex(/^\d{1,10}$/);
const mediaIdSchema = z.union([z.literal(""), z.null()]).transform(() => null)
  .or(z.string().uuid());

export type ShowcaseStore = Readonly<{
  getByCompany: (companyId: string) => Promise<ShowcaseListing | null>;
  getById: (id: string) => Promise<ShowcaseListing | null>;
  upsert: (companyId: string, input: ListingInput, status: "draft" | "pending_review", managerProfileId: string) => Promise<ShowcaseListing>;
  listForReview: (status?: "pending_review", cursor?: string) => Promise<CursorPage<ReviewShowcaseRow>>;
  setStatus: (id: string, status: "published" | "rejected" | "pending_review", reviewerId: string, reviewVersion: string, rejectionReason?: string | null) => Promise<ShowcaseListing | null>;
  setPremium: (id: string, premium: boolean) => Promise<ShowcaseListing | null>;
  setLogoMedia: (id: string, mediaId: string | null) => Promise<ShowcaseListing | null>;
  listPublished: (filters: ShowcaseFilters, options?: PublicReadOptions) => Promise<readonly PublicShowcaseRow[]>;
  getPublishedBySlug: (slug: string) => Promise<PublicShowcaseRow | null>;
  listPublishedSlugs: () => Promise<readonly string[]>;
  incrementViews: (slug: string) => Promise<void>;
  insertLead: (input: NewLead) => Promise<Lead | null>;
}>;

export type ShowcaseRepositoryDependencies = Readonly<{
  store?: ShowcaseStore;
  getCompanyRole?: (actor: Extract<Actor, {kind: "member"}>, companyId: string) => Promise<CompanyRole | null>;
}>;

export type ShowcaseRepository = Readonly<{
  getByCompany: (actor: Actor, companyId: string) => Promise<ShowcaseListing | null>;
  upsertDraft: (actor: Actor, companyId: string, input: unknown, status?: "draft" | "pending_review") => Promise<ShowcaseListing>;
  submitForReview: (actor: Actor, companyId: string, input: unknown) => Promise<ShowcaseListing>;
  listForReview: (actor: AdminActor, status?: "pending_review", cursor?: string) => Promise<CursorPage<ReviewShowcaseRow>>;
  publish: (actor: AdminActor, id: string, reviewVersion: string) => Promise<ShowcaseListing | null>;
  reject: (actor: AdminActor, id: string, reason: string, reviewVersion: string) => Promise<ShowcaseListing | null>;
  setPremium: (actor: AdminActor, id: string, premium: boolean) => Promise<ShowcaseListing | null>;
  setLogoMedia: (actor: AdminActor, id: string, mediaId: unknown) => Promise<ShowcaseListing | null>;
  listPublished: (filters: ShowcaseFilters | Readonly<Record<string, unknown>>, options?: PublicReadOptions) => Promise<readonly PublicShowcaseRow[]>;
  getPublishedBySlug: (slug: string) => Promise<PublicShowcaseRow | null>;
  listPublishedSlugs: () => Promise<readonly string[]>;
  recordView: (slug: string) => Promise<void>;
  createLead: (actor: ContactWriterActor, input: NewLead) => Promise<Lead | null>;
}>;

function publicSort<T extends ShowcaseListing>(rows: readonly T[]): T[] {
  return rows
    .filter((row) => row.status === "published")
    .slice()
    .sort((left, right) => Number(right.premium) - Number(left.premium)
      || left.category.localeCompare(right.category)
      || left.nameEn.localeCompare(right.nameEn)
      || left.slug.localeCompare(right.slug));
}

export function orderShowcaseListings(rows: readonly ShowcaseListing[]): ShowcaseListing[] {
  return publicSort(rows);
}

function arrayContains(column: unknown, value: string) {
  return sql`${column} @> ARRAY[${value}]::text[]`;
}

export function databaseStore(loadDatabase: () => Promise<Database> = getDb): ShowcaseStore {
  return {
    async getByCompany(companyId) {
      const database = await loadDatabase();
      return (await database.select().from(showcaseListings).where(eq(showcaseListings.companyId, companyId)).limit(1))[0] ?? null;
    },
    async getById(id) {
      const database = await loadDatabase();
      return (await database.select().from(showcaseListings).where(eq(showcaseListings.id, id)).limit(1))[0] ?? null;
    },
    async upsert(companyId, input, status, managerProfileId) {
      const database = await loadDatabase();
      return database.transaction(async (transaction) => {
        // Seat revocation locks membership before company_members. Recheck the
        // manager role under those locks before inserting or replacing copy.
        await transaction.select({companyId: memberships.companyId}).from(memberships)
          .where(eq(memberships.companyId, companyId)).limit(1).for("update");
        const manager = (await transaction.select({role: companyMembers.role}).from(companyMembers)
          .where(and(
            eq(companyMembers.companyId, companyId),
            eq(companyMembers.userId, managerProfileId),
            isNull(companyMembers.revokedAt),
            inArray(companyMembers.role, ["owner", "admin"]),
          )).limit(1).for("update"))[0];
        if (manager?.role !== "owner" && manager?.role !== "admin") throw new Error("FORBIDDEN");
        const current = (await transaction.select({memberSince: showcaseListings.memberSince}).from(showcaseListings).where(eq(showcaseListings.companyId, companyId)).limit(1))[0];
        const [row] = await transaction.insert(showcaseListings).values({
          companyId,
          slug: input.slug,
          status,
          premium: false,
          views: 0,
          memberSince: current?.memberSince ?? new Date().toISOString().slice(0, 10),
          nameEn: input.nameEn,
          nameZhHk: input.nameZhHk,
          taglineEn: input.taglineEn,
          taglineZhHk: input.taglineZhHk,
          descriptionEn: input.descriptionEn,
          descriptionZhHk: input.descriptionZhHk,
          category: input.category,
          useCases: input.useCases,
          deploymentOptions: input.deploymentOptions,
          supportedLanguages: input.supportedLanguages,
          worksWith: input.worksWith,
          videoUrl: input.videoUrl,
          caseStudyUrl: input.caseStudyUrl,
          caseStudySummaryEn: input.caseStudySummaryEn,
          caseStudySummaryZhHk: input.caseStudySummaryZhHk,
          logoReference: input.logoReference,
          reviewedAt: null,
          reviewedByProfileId: null,
          rejectionReason: null,
        }).onConflictDoUpdate({
          target: [showcaseListings.companyId],
          set: {
            slug: input.slug,
            status,
            nameEn: input.nameEn,
            nameZhHk: input.nameZhHk,
            taglineEn: input.taglineEn,
            taglineZhHk: input.taglineZhHk,
            descriptionEn: input.descriptionEn,
            descriptionZhHk: input.descriptionZhHk,
            category: input.category,
            useCases: input.useCases,
            deploymentOptions: input.deploymentOptions,
            supportedLanguages: input.supportedLanguages,
            worksWith: input.worksWith,
            videoUrl: input.videoUrl,
            caseStudyUrl: input.caseStudyUrl,
            caseStudySummaryEn: input.caseStudySummaryEn,
            caseStudySummaryZhHk: input.caseStudySummaryZhHk,
            logoReference: input.logoReference,
            reviewedAt: null,
            reviewedByProfileId: null,
            rejectionReason: null,
            updatedAt: new Date(),
          },
        }).returning();
        if (!row) throw new Error("SHOWCASE_LISTING_WRITE_FAILED");
        return row;
      });
    },
    async listForReview(status, cursor) {
      const database = await loadDatabase();
      const scope = `showcase-review:${status ?? "all"}`;
      const key = cursor ? decodeScopedCursor(scope, cursor) : null;
      if (key && (!z.string().datetime({offset: true}).safeParse(key[0]).success || !z.string().min(1).max(100).safeParse(key[1]).success || !z.string().uuid().safeParse(key[2]).success)) throw new Error("INVALID_CURSOR");
      const cursorAt = key ? new Date(key[0]) : null;
      const after = key && cursorAt ? or(
        lt(showcaseListings.updatedAt, cursorAt),
        and(eq(showcaseListings.updatedAt, cursorAt), gt(showcaseListings.slug, key[1])),
        and(eq(showcaseListings.updatedAt, cursorAt), eq(showcaseListings.slug, key[1]), gt(showcaseListings.id, key[2])),
      ) : undefined;
      // Joined so staff can see the picture they are publishing, not just its
      // slug — the logo goes out under the association's brand.
      const data = await database
        .select({...getTableColumns(showcaseListings), ...publicLogoColumns, reviewVersion: sql<string>`${showcaseListings}.xmin::text`})
        .from(showcaseListings)
        .leftJoin(media, eq(showcaseListings.logoMediaId, media.id))
        .where(and(status ? eq(showcaseListings.status, status) : undefined, after))
        .orderBy(desc(showcaseListings.updatedAt), asc(showcaseListings.slug), asc(showcaseListings.id))
        .limit(51);
      const items = data.slice(0, 50);
      const last = items.at(-1);
      return {items, nextCursor: data.length > 50 && last ? encodeScopedCursor(scope, [last.updatedAt.toISOString(), last.slug, last.id]) : null};
    },
    async setStatus(id, status, reviewerId, reviewVersion, rejectionReason = null) {
      const database = await loadDatabase();
      return (await database.update(showcaseListings).set({
        status,
        reviewedAt: new Date(),
        reviewedByProfileId: reviewerId,
        rejectionReason,
        updatedAt: new Date(),
      }).where(and(eq(showcaseListings.id, id), eq(showcaseListings.status, "pending_review"), sql`${showcaseListings}.xmin::text = ${reviewVersion}`)).returning())[0] ?? null;
    },
    async setPremium(id, premium) {
      const database = await loadDatabase();
      return (await database.update(showcaseListings).set({premium, updatedAt: new Date()}).where(eq(showcaseListings.id, id)).returning())[0] ?? null;
    },
    async setLogoMedia(id, mediaId) {
      const database = await loadDatabase();
      return database.transaction(async (tx) => {
        if (mediaId) {
          const selected = (await tx.select({id: media.id, archivedAt: media.archivedAt})
            .from(media).where(eq(media.id, mediaId)).for("update"))[0] ?? null;
          if (!selected || selected.archivedAt) throw new Error("MEDIA_NOT_AVAILABLE");
        }
        return (await tx.update(showcaseListings)
          .set({logoMediaId: mediaId, updatedAt: new Date()})
          .where(eq(showcaseListings.id, id)).returning())[0] ?? null;
      });
    },
    async listPublished(filters, options = {}) {
      const limit = readLimit(options);
      const database = await loadDatabase();
      const conditions = [eq(showcaseListings.status, "published" as const)];
      if (filters.category) conditions.push(eq(showcaseListings.category, filters.category));
      if (filters.useCase) conditions.push(arrayContains(showcaseListings.useCases, filters.useCase));
      if (filters.deployment) conditions.push(arrayContains(showcaseListings.deploymentOptions, filters.deployment));
      if (filters.language) conditions.push(arrayContains(showcaseListings.supportedLanguages, filters.language));
      if (filters.worksWith) conditions.push(arrayContains(showcaseListings.worksWith, filters.worksWith));
      if (filters.q) {
        conditions.push(or(
          ilike(showcaseListings.nameEn, `%${filters.q}%`),
          ilike(showcaseListings.nameZhHk, `%${filters.q}%`),
          ilike(showcaseListings.taglineEn, `%${filters.q}%`),
          ilike(showcaseListings.taglineZhHk, `%${filters.q}%`),
          ilike(showcaseListings.descriptionEn, `%${filters.q}%`),
          ilike(showcaseListings.descriptionZhHk, `%${filters.q}%`),
        )!);
      }
      const query = database
        .select({...getTableColumns(showcaseListings), ...publicLogoColumns})
        .from(showcaseListings)
        .leftJoin(media, eq(showcaseListings.logoMediaId, media.id))
        .where(and(...conditions))
        .orderBy(desc(showcaseListings.premium), asc(showcaseListings.category), asc(showcaseListings.nameEn), asc(showcaseListings.slug));
      return limit === undefined ? query : query.limit(limit);
    },
    async getPublishedBySlug(slug) {
      const database = await loadDatabase();
      return (await database
        .select({...getTableColumns(showcaseListings), ...publicLogoColumns})
        .from(showcaseListings)
        .leftJoin(media, eq(showcaseListings.logoMediaId, media.id))
        .where(and(eq(showcaseListings.slug, slug), eq(showcaseListings.status, "published")))
        .limit(1))[0] ?? null;
    },
    async listPublishedSlugs() {
      const database = await loadDatabase();
      const rows = await database.select({slug: showcaseListings.slug}).from(showcaseListings).where(eq(showcaseListings.status, "published")).orderBy(asc(showcaseListings.slug));
      return rows.map((row) => row.slug);
    },
    async incrementViews(slug) {
      const database = await loadDatabase();
      await database.update(showcaseListings)
        .set({views: sql`${showcaseListings.views} + 1`, updatedAt: new Date()})
        .where(and(eq(showcaseListings.slug, slug), eq(showcaseListings.status, "published")));
    },
    async insertLead(input) {
      const database = await loadDatabase();
      return database.transaction(async (transaction) => {
        // Insert first: an idempotent replay must not create an orphan contact.
        // The lead and prospect are committed together, so staff never see one
        // without the other when contact capture fails.
        const lead = (await transaction.insert(leads)
          .values({...input, contactId: null})
          .onConflictDoNothing({target: leads.idempotencyKey})
          .returning())[0] ?? null;
        if (!lead) return null;
        const contact = (await transaction.insert(contacts).values({
          displayName: lead.contactName,
          email: lead.email,
          locale: lead.locale,
          source: "showcase_intro",
        }).returning({id: contacts.id}))[0];
        if (!contact) throw new Error("SHOWCASE_LEAD_CONTACT_CAPTURE_FAILED");
        const linked = (await transaction.update(leads)
          .set({contactId: contact.id, updatedAt: new Date()})
          .where(eq(leads.id, lead.id))
          .returning())[0];
        if (!linked) throw new Error("SHOWCASE_LEAD_CONTACT_LINK_FAILED");
        // Both notices are recoverable even if the request process or provider
        // dies immediately after this transaction commits.
        const queued = await transaction.insert(showcaseLeadEmailOutbox).values([
          {
            leadId: linked.id,
            kind: "ack",
            idempotencyKey: `showcase-lead:${linked.idempotencyKey}:ack`,
          },
          {
            leadId: linked.id,
            kind: "staff",
            idempotencyKey: `showcase-lead:${linked.idempotencyKey}:staff`,
          },
        ]).returning({id: showcaseLeadEmailOutbox.id});
        if (queued.length !== 2) throw new Error("SHOWCASE_LEAD_EMAIL_ENQUEUE_FAILED");
        return linked;
      });
    },
  };
}

async function ensureCompanyRole(
  actor: Actor,
  companyId: string,
  getCompanyRole: ShowcaseRepositoryDependencies["getCompanyRole"],
): Promise<Extract<Actor, {kind: "member"}> | never> {
  requireMember(actor);
  const role = await (getCompanyRole ?? portalContentRepository.getCompanyRole)(actor, companyId);
  if (!role) throw new Error("FORBIDDEN");
  return actor;
}

async function ensureCompanyManager(
  actor: Actor,
  companyId: string,
  getCompanyRole: ShowcaseRepositoryDependencies["getCompanyRole"],
): Promise<Extract<Actor, {kind: "member"}> | never> {
  const member = await ensureCompanyRole(actor, companyId, getCompanyRole);
  const role = await (getCompanyRole ?? portalContentRepository.getCompanyRole)(member, companyId);
  if (role !== "owner" && role !== "admin") throw new Error("FORBIDDEN");
  return member;
}

export function createShowcaseRepository(
  dependencies: ShowcaseRepositoryDependencies = {},
): ShowcaseRepository {
  const store = dependencies.store ?? databaseStore();
  return {
    async getByCompany(actor, companyId) {
      await ensureCompanyRole(actor, companyId, dependencies.getCompanyRole);
      return store.getByCompany(companyId);
    },
    async upsertDraft(actor, companyId, input, status = "draft") {
      const manager = await ensureCompanyManager(actor, companyId, dependencies.getCompanyRole);
      const parsed = (status === "draft" ? listingDraftSchema : listingInputSchema).parse(input);
      const current = await store.getByCompany(companyId);
      if (current && !transitionListingStatus(current.status, status)) throw new Error("INVALID_SHOWCASE_TRANSITION");
      // The unique slug column needs a value even before a company chooses its public URL.
      // A colon reserves this internal value exclusively for drafts.
      const stored = parsed.slug ? parsed : {...parsed, slug: `draft:${companyId}`};
      return store.upsert(companyId, stored, status, manager.profileId);
    },
    async submitForReview(actor, companyId, input) {
      return this.upsertDraft(actor, companyId, input, "pending_review");
    },
    async listForReview(actor, status, cursor) {
      requireAdmin(actor);
      return store.listForReview(status, cursor);
    },
    async publish(actor, id, reviewVersion) {
      requireAdmin(actor);
      const parsedId = listingIdSchema.parse(id);
      const parsedVersion = reviewVersionSchema.parse(reviewVersion);
      const current = await store.getById(parsedId);
      if (!current) return null;
      if (!transitionListingStatus(current.status, "published")) throw new Error("INVALID_SHOWCASE_TRANSITION");
      const published = await store.setStatus(parsedId, "published", actor.profileId, parsedVersion, null);
      if (!published) throw new Error("INVALID_SHOWCASE_TRANSITION");
      return published;
    },
    async reject(actor, id, reason, reviewVersion) {
      requireAdmin(actor);
      const parsedId = listingIdSchema.parse(id);
      const parsedVersion = reviewVersionSchema.parse(reviewVersion);
      const parsedReason = z.string().trim().min(1).max(1_000).parse(reason);
      const current = await store.getById(parsedId);
      if (!current) return null;
      if (!transitionListingStatus(current.status, "rejected")) throw new Error("INVALID_SHOWCASE_TRANSITION");
      const rejected = await store.setStatus(parsedId, "rejected", actor.profileId, parsedVersion, parsedReason);
      if (!rejected) throw new Error("INVALID_SHOWCASE_TRANSITION");
      return rejected;
    },
    async setPremium(actor, id, premium) {
      requireAdmin(actor);
      return store.setPremium(listingIdSchema.parse(id), Boolean(premium));
    },
    /**
     * Only staff may choose what a listing displays. The member-supplied
     * `logoReference` stays free text feeding the JSON-LD sink; the rendered
     * picture always comes from a curated registry row.
     */
    async setLogoMedia(actor, id, mediaId) {
      requireAdmin(actor);
      const parsed = mediaIdSchema.parse(mediaId);
      return store.setLogoMedia(listingIdSchema.parse(id), parsed);
    },
    async listPublished(filters, options = {}) {
      const limit = readLimit(options);
      const parsed = parseShowcaseFilters(filters);
      const rows = publicSort(await store.listPublished(parsed, options));
      return limit === undefined ? rows : rows.slice(0, limit);
    },
    async getPublishedBySlug(slug) {
      return store.getPublishedBySlug(slugSchema.parse(slug));
    },
    async listPublishedSlugs() {
      return store.listPublishedSlugs();
    },
    async recordView(slug) {
      await store.incrementViews(slugSchema.parse(slug));
    },
    async createLead(actor, input) {
      requireContactWriterSource(actor, "showcase_intro");
      return store.insertLead(input);
    },
  };
}

export const showcaseRepository = createShowcaseRepository();
