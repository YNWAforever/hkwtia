import {
  type AnyPgColumn,
  boolean,
  bigint,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgMaterializedView,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {sql} from "drizzle-orm";

import {publicRoutes} from "@/config/public-routes";
import {HEALTH_JOB_KEYS} from "@/lib/jobs/health-registry";
import {M3_AUTOMATION_JOB_KIND_SQL_LIST} from "@/lib/jobs/kinds";
import {MEMBERSHIP_PLAN_CODES, MEMBERSHIP_STATUSES} from "@/lib/membership/constants";

const createdAt = (name: string) => timestamp(name, {withTimezone: true}).defaultNow().notNull();
const updatedAt = (name: string) => timestamp(name, {withTimezone: true}).defaultNow().notNull();
const canonicalPublicRouteSql = sql.raw(
  publicRoutes.map((route) => `\'${route.replaceAll("\'", "\'\'")}\'`).join(", "),
);
const ecmaScriptTrimCharactersSql = sql.raw(
  "U&'\\0009\\000A\\000B\\000C\\000D\\0020\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF'",
);

export const membershipStatusEnum = pgEnum("membership_status", MEMBERSHIP_STATUSES);
export const membershipPlanCodeEnum = pgEnum("membership_plan_code", MEMBERSHIP_PLAN_CODES);
export const membershipApplicationStatusEnum = pgEnum("membership_application_status", [
  "draft",
  "pending_payment",
  "pending_review",
  "completed",
  "abandoned",
]);
export const membershipApplicationStepEnum = pgEnum("membership_application_step", [
  "profile",
  "company",
  "checkout",
  "complete",
  "review",
]);
export const companyMemberRoleEnum = pgEnum("company_member_role", ["owner", "admin", "member"]);
export const jobStateEnum = pgEnum("job_state", ["processing", "completed", "failed"]);
export const billingAttemptStateEnum = pgEnum("billing_attempt_state", ["active", "completed", "abandoned", "expired"]);
export const userRoleEnum = pgEnum("user_role", ["member", "staff", "exco", "superadmin"]);
export const billingIntervalEnum = pgEnum("billing_interval", ["annual", "monthly", "none"]);
export const registrationStatusEnum = pgEnum("registration_status", ["registered", "waitlist", "cancelled", "attended", "no_show"]);
// Programme C-5. The five Phase C states are APPENDED, never interleaved, so
// drizzle-kit emits plain `ALTER TYPE … ADD VALUE` rather than the `… BEFORE …`
// form. Nothing in migrations 0031-0034 may USE one of them — no DEFAULT, no
// CHECK, no backfill — because `db:migrate` applies every pending file in one
// transaction and Postgres refuses a value added by ALTER TYPE inside it (S-2,
// pinned by tests/unit/phase-c-schema-contract.test.ts). `sending` is added for
// spec parity and deliberately never written: the in-flight campaign state is
// spelled `processing` by three statements in campaign-recipient-delivery.ts.
export const campaignStatusEnum = pgEnum("campaign_status", [
  "queued",
  "processing",
  "completed",
  "cancelled",
  "draft",
  "review",
  "scheduled",
  "sending",
  "failed",
]);
export const recipientStatusEnum = pgEnum("campaign_recipient_status", ["queued", "processing", "sent", "failed", "suppressed"]);
export const approvalStatusEnum = pgEnum("approval_status", ["pending", "approved", "rejected", "expired"]);
export const journeyStatusEnum = pgEnum("journey_status", ["scheduled", "processing", "sent", "skipped", "failed"]);
export const staffTaskStatusEnum = pgEnum("staff_task_status", ["open", "resolved"]);
export const conversationStatusEnum = pgEnum("conversation_status", ["active", "closed", "deleted"]);
// Programme C-2: 'staff' is appended at the END so drizzle-kit emits a plain
// `ALTER TYPE … ADD VALUE 'staff'` rather than 0008's `… BEFORE …` form.
// `npm run db:migrate` runs EVERY pending migration inside ONE transaction
// (drizzle-orm/pg-core/dialect.cjs:62), and PostgreSQL forbids using a value
// added by ALTER TYPE in the transaction that added it. So no migration in this
// release may name 'staff' — not in a DEFAULT, a CHECK or a backfill. Runtime
// inserts commit in a later transaction and are unaffected.
export const messageRoleEnum = pgEnum("message_role", ["user", "assistant", "tool", "staff"]);
export const messageChannelEnum = pgEnum("message_channel", ["web", "whatsapp"]);
// These three are CREATE TYPE, not ADD VALUE, so 0031 may use them freely.
export const messageDirectionEnum = pgEnum("message_direction", ["inbound", "outbound"]);
export const messageDeliveryStatusEnum = pgEnum("message_delivery_status", ["queued", "sent", "delivered", "read", "failed"]);
export const conversationHandlingEnum = pgEnum("conversation_handling", ["bot", "human", "closed"]);
export const agentRunStatusEnum = pgEnum("agent_run_status", ["running", "disabled", "completed", "failed", "escalated"]);
export const agentNameEnum = pgEnum("agent_name", [
  "concierge",
  "retention_analyst",
  "board_reporter",
  "writer",
]);
export const postKindEnum = pgEnum("post_kind", ["news", "buildlog", "page"]);
export const agentTriggerEnum = pgEnum("agent_trigger", ["web", "whatsapp", "scheduled", "portal"]);
export const showcaseListingStatusEnum = pgEnum("showcase_listing_status", [
  "draft",
  "pending_review",
  "published",
  "rejected",
]);
export const leadStatusEnum = pgEnum("lead_status", ["new", "contacted", "closed"]);
export const cohortStatusEnum = pgEnum("cohort_status", [
  "planning", "open", "active", "completed", "archived",
]);
export const cohortApplicationStageEnum = pgEnum("cohort_application_stage", [
  "applied", "accepted", "ready", "match", "land", "scale", "graduated", "rejected",
]);
export const landingPartnerMouStatusEnum = pgEnum("landing_partner_mou_status", [
  "prospect", "in_discussion", "signed", "inactive",
]);
export const partnerCategoryEnum = pgEnum("partner_category", [
  "supporting", "media", "regional", "programme", "sponsor",
]);
export const contactSourceEnum = pgEnum("contact_source", [
  "whatsapp", "event_guest", "showcase_intro", "join_abandoned", "interest_form", "import",
]);
export const contactStageEnum = pgEnum("contact_stage", [
  "new", "contacted", "qualified", "applied", "member", "closed",
]);
export const contactActivityKindEnum = pgEnum("contact_activity_kind", [
  "note", "stage_change", "owner_change", "next_step", "invite_sent", "invite_opened", "applied", "became_member",
]);
export const eventStatusEnum = pgEnum("event_status", [
  "draft", "pending_review", "published", "rejected", "cancelled",
]);
export const eventVisibilityEnum = pgEnum("event_visibility", ["public", "members_only", "invite_only"]);
export const eventFormatEnum = pgEnum("event_format", ["in_person", "online", "hybrid"]);
export const registrationModeEnum = pgEnum("registration_mode", ["rsvp", "external", "ticketed"]);
export const eventOrderStatusEnum = pgEnum("event_order_status", ["pending", "paid", "expired", "failed", "refunded", "refund_failed", "refund_pending"]);
export const eventRefundReasonEnum = pgEnum("event_refund_reason", ["oversold", "staff", "cancelled"]);
export const guestRegistrationStatusEnum = pgEnum("guest_registration_status", [
  "registered", "waitlist", "cancelled", "attended",
]);
// Programme D-11: a company's public member page is opt-in and staff-reviewed,
// so the lifecycle mirrors the showcase one instead of a single boolean.
export const publicProfileStatusEnum = pgEnum("public_profile_status", [
  "hidden", "pending_review", "published", "rejected",
]);
export type ShowcaseListingStatus = (typeof showcaseListingStatusEnum.enumValues)[number];
export type ConversationHandling = (typeof conversationHandlingEnum.enumValues)[number];
export type MessageDeliveryStatus = (typeof messageDeliveryStatusEnum.enumValues)[number];

const vector = customType<{data: number[]; driverData: string}>({
  dataType() {
    return "vector(1536)";
  },
});

export const profiles = pgTable("profiles", {
  id: text("id").primaryKey(),
  authUserId: text("auth_user_id").notNull().unique(),
  email: text("email"),
  role: userRoleEnum("role").default("member").notNull(),
  lastLoginAt: timestamp("last_login_at", {withTimezone: true}),
  consentMarketing: boolean("consent_marketing").default(false).notNull(),
  interests: text("interests").array().default(sql`'{}'::text[]`).notNull(),
  displayName: text("display_name").notNull(),
  phone: text("phone"),
  jobTitle: text("job_title"),
  locale: varchar("locale", {length: 10}).default("en").notNull(),
  onboardingState: text("onboarding_state").default("profile").notNull(),
  directoryVisible: boolean("directory_visible").default(false).notNull(),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
  whatsappOptIn: boolean("whatsapp_opt_in").default(false).notNull(),
  whatsappNumber: text("whatsapp_number"),
  // Programme D-7: consent is only useful if it can be shown. Source values:
  // join | portal | rsvp | interest_form | whatsapp_inbound. Text version pins
  // the wording the person agreed to (lib/whatsapp/consent.ts).
  whatsappConsentAt: timestamp("whatsapp_consent_at", {withTimezone: true}),
  whatsappConsentSource: text("whatsapp_consent_source"),
  whatsappConsentTextVersion: text("whatsapp_consent_text_version"),
  marketingConsentAt: timestamp("marketing_consent_at", {withTimezone: true}),
});

export const companies = pgTable("companies", {
  id: uuid("id").defaultRandom().primaryKey(),
  legalName: text("legal_name").notNull(),
  displayName: text("display_name").notNull(),
  website: text("website"),
  industry: text("industry"),
  sizeBand: text("size_band"),
  description: text("description"),
  logoReference: text("logo_reference"),
  directoryVisible: boolean("directory_visible").default(false).notNull(),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
  // Programme D-11: the public member page. Opt-in, reviewed, hidden by default.
  // 0029 derives the first slug from `display_name`; owners edit it afterwards.
  slug: text("slug"),
  // `media` is declared after `companies`, so the reference has to be a typed
  // lazy callback or TypeScript infers a circular type.
  logoMediaId: uuid("logo_media_id").references((): AnyPgColumn => media.id, {onDelete: "set null"}),
  tags: text("tags").array().default(sql`'{}'::text[]`).notNull(),
  taglineEn: text("tagline_en"),
  taglineZhHk: text("tagline_zh_hk"),
  descriptionZhHk: text("description_zh_hk"),
  publicProfileStatus: publicProfileStatusEnum("public_profile_status").default("hidden").notNull(),
  publicProfilePublishedAt: timestamp("public_profile_published_at", {withTimezone: true}),
  profileReviewedAt: timestamp("profile_reviewed_at", {withTimezone: true}),
  profileReviewedByProfileId: text("profile_reviewed_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  profileRejectionReason: text("profile_rejection_reason"),
}, (table) => [
  // Partial so the legacy rows that never get a slug cannot collide on NULL.
  uniqueIndex("companies_slug_unique").on(table.slug).where(sql`${table.slug} IS NOT NULL`),
  index("companies_public_profile_idx").on(table.publicProfileStatus, table.displayName),
  // `published` means an addressable /members/[slug] exists, so the slug is
  // part of the status, not repository etiquette: the submit path checks it,
  // but the reviewer's `pending_review -> published` transition does not, and
  // this is the last moment the constraint is free to add. Same class as
  // `events_online_url_check` and `leads_identity_check` below.
  check(
    "companies_public_profile_slug_check",
    sql`${table.publicProfileStatus} <> 'published' OR ${table.slug} IS NOT NULL`,
  ),
]);

export const companyMembers = pgTable(
  "company_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, {onDelete: "cascade"}),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, {onDelete: "cascade"}),
    role: companyMemberRoleEnum("role").default("member").notNull(),
    joinedAt: timestamp("joined_at", {withTimezone: true}).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", {withTimezone: true}),
  },
  (table) => [
    uniqueIndex("company_members_active_company_user_unique")
      .on(table.companyId, table.userId)
      .where(sql`${table.revokedAt} IS NULL`),
    index("company_members_user_idx").on(table.userId),
  ],
);

export const seatInvitations = pgTable(
  "seat_invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, {onDelete: "cascade"}),
    inviterUserId: text("inviter_user_id")
      .notNull()
      .references(() => profiles.id, {onDelete: "restrict"}),
    invitedEmail: text("invited_email").notNull(),
    role: companyMemberRoleEnum("role").default("member").notNull(),
    tokenDigest: text("token_digest").notNull(),
    expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
    acceptedAt: timestamp("accepted_at", {withTimezone: true}),
    acceptedByUserId: text("accepted_by_user_id").references(() => profiles.id, {onDelete: "set null"}),
    revokedAt: timestamp("revoked_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
  },
  (table) => [
    unique("seat_invitations_token_digest_unique").on(table.tokenDigest),
    index("seat_invitations_company_idx").on(table.companyId),
  ],
);

export const portalSeatBatches = pgTable("portal_seat_batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  companyId: uuid("company_id").notNull().references(() => companies.id, {onDelete: "cascade"}),
  actorProfileId: text("actor_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  actorAuthUserId: text("actor_auth_user_id").notNull(),
  locale: text("locale").$type<"en" | "zh-HK">().notNull(),
  state: text("state").$type<"preview" | "committed">().default("preview").notNull(),
  requestId: uuid("request_id"),
  expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
  createdAt: createdAt("created_at"),
}, (table) => [
  uniqueIndex("portal_seat_batches_request_unique").on(table.actorProfileId, table.requestId),
  index("portal_seat_batches_company_idx").on(table.companyId, table.createdAt),
  check("portal_seat_batches_state_check", sql`${table.state} IN ('preview', 'committed')`),
  check("portal_seat_batches_locale_check", sql`${table.locale} IN ('en', 'zh-HK')`),
]);

export const portalSeatBatchItems = pgTable("portal_seat_batch_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  batchId: uuid("batch_id").notNull().references(() => portalSeatBatches.id, {onDelete: "cascade"}),
  position: integer("position").notNull(),
  email: varchar("email", {length: 254}).notNull(),
  role: companyMemberRoleEnum("role").notNull(),
  state: text("state").$type<"preview" | "blocked" | "pending" | "delivery_pending" | "sending" | "succeeded" | "skipped" | "failed" | "uncertain">().notNull(),
  errorCode: text("error_code"),
  invitationId: uuid("invitation_id").references(() => seatInvitations.id, {onDelete: "set null"}),
  // Private delivery outbox payload. Never selected into a member-facing DTO or log.
  deliveryToken: text("delivery_token"),
  claimId: uuid("claim_id"),
  claimExpiresAt: timestamp("claim_expires_at", {withTimezone: true}),
  attemptCount: integer("attempt_count").default(0).notNull(),
  finishedAt: timestamp("finished_at", {withTimezone: true}),
}, (table) => [
  uniqueIndex("portal_seat_batch_items_position_unique").on(table.batchId, table.position),
  index("portal_seat_batch_items_state_idx").on(table.batchId, table.state, table.position),
  check("portal_seat_batch_items_state_check", sql`${table.state} IN ('preview', 'blocked', 'pending', 'delivery_pending', 'sending', 'succeeded', 'skipped', 'failed', 'uncertain')`),
  check("portal_seat_batch_items_position_check", sql`${table.position} BETWEEN 1 AND 50`),
  check("portal_seat_batch_items_attempt_check", sql`${table.attemptCount} BETWEEN 0 AND 5`),
]);

export const membershipPlans = pgTable("membership_plans", {
  code: membershipPlanCodeEnum("code").primaryKey(),
  audience: text("audience").notNull(),
  billingBehavior: text("billing_behavior").notNull(),
  stripePriceReference: text("stripe_price_reference"),
  annualPriceHkd: integer("annual_price_hkd"),
  monthlyPriceHkd: integer("monthly_price_hkd"),
  seatAllowance: integer("seat_allowance").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
});

export const membershipApplications = pgTable(
  "membership_applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicantUserId: text("applicant_user_id")
      .notNull()
      .references(() => profiles.id, {onDelete: "cascade"}),
    planCode: membershipPlanCodeEnum("plan_code")
      .notNull()
      .references(() => membershipPlans.code, {onDelete: "restrict"}),
    companyId: uuid("company_id").references(() => companies.id, {onDelete: "set null"}),
    currentStep: membershipApplicationStepEnum("current_step").default("profile").notNull(),
    status: membershipApplicationStatusEnum("status").default("draft").notNull(),
    // Phase E: written when the application is submitted (the invite is consumed), not at
    // draft creation. Callback form because join_invites.application_id points back here.
    inviteId: uuid("invite_id").references((): AnyPgColumn => joinInvites.id, {onDelete: "set null"}),
    // First-touch sign-up source. Nullable until migration 0070 is applied.
    // Deploy only after that migration: these columns are selected with the row.
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmTerm: text("utm_term"),
    utmContent: text("utm_content"),
    referralCode: text("referral_code"),
    referrerHost: text("referrer_host"),
    landingPath: text("landing_path"),
    heardAbout: text("heard_about"),
    attributionCapturedAt: timestamp("attribution_captured_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    index("membership_applications_applicant_idx").on(table.applicantUserId),
    index("membership_applications_owned_page_idx").on(table.applicantUserId, table.updatedAt.desc(), table.id.desc()),
    index("membership_applications_company_idx").on(table.companyId),
    check("membership_applications_utm_source_len", sql`${table.utmSource} IS NULL OR char_length(${table.utmSource}) <= 80`),
    check("membership_applications_utm_medium_len", sql`${table.utmMedium} IS NULL OR char_length(${table.utmMedium}) <= 80`),
    check("membership_applications_utm_campaign_len", sql`${table.utmCampaign} IS NULL OR char_length(${table.utmCampaign}) <= 80`),
    check("membership_applications_utm_term_len", sql`${table.utmTerm} IS NULL OR char_length(${table.utmTerm}) <= 80`),
    check("membership_applications_utm_content_len", sql`${table.utmContent} IS NULL OR char_length(${table.utmContent}) <= 80`),
    check("membership_applications_referral_code_len", sql`${table.referralCode} IS NULL OR char_length(${table.referralCode}) <= 80`),
    check("membership_applications_referrer_host_len", sql`${table.referrerHost} IS NULL OR char_length(${table.referrerHost}) <= 253`),
    check("membership_applications_landing_path_len", sql`${table.landingPath} IS NULL OR (char_length(${table.landingPath}) <= 200 AND ${table.landingPath} ~ '^/')`),
    check("membership_applications_heard_about_len", sql`${table.heardAbout} IS NULL OR char_length(${table.heardAbout}) <= 200`),
  ],
);

/**
 * Corporate / Patron apply packet: company contacts plus the Business Registration
 * file reference. The bytes live in private R2 when that provider is configured;
 * `pending_provider` means the hash was recorded and the object was not stored.
 */
export const organisationApplicationDetails = pgTable("organisation_application_details", {
  applicationId: uuid("application_id").primaryKey().references(() => membershipApplications.id, {onDelete: "cascade"}),
  tierCode: text("tier_code").notNull(),
  primaryName: text("primary_name").notNull(),
  primaryEmail: text("primary_email").notNull(),
  primaryPhone: text("primary_phone"),
  secondaryName: text("secondary_name").notNull(),
  secondaryEmail: text("secondary_email").notNull(),
  secondaryPhone: text("secondary_phone"),
  brFileName: text("br_file_name").notNull(),
  brContentType: text("br_content_type").notNull(),
  brByteSize: integer("br_byte_size").notNull(),
  brSha256: text("br_sha256").notNull(),
  brStorageKey: text("br_storage_key"),
  brStorageStatus: text("br_storage_status").notNull(),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  check("organisation_application_tier_check", sql`${table.tierCode} IN ('corporate', 'patron')`),
  check("organisation_application_br_status_check", sql`${table.brStorageStatus} IN ('stored', 'pending_provider')`),
  check("organisation_application_br_type_check", sql`${table.brContentType} IN ('application/pdf', 'image/jpeg', 'image/png')`),
  check("organisation_application_br_size_check", sql`${table.brByteSize} BETWEEN 1 AND 8388608`),
  check("organisation_application_br_sha_check", sql`${table.brSha256} ~ '^[a-f0-9]{64}$'`),
  check("organisation_application_br_key_check", sql`(${table.brStorageStatus} = 'stored' AND ${table.brStorageKey} IS NOT NULL) OR (${table.brStorageStatus} = 'pending_provider' AND ${table.brStorageKey} IS NULL)`),
]);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: text("owner_user_id").references(() => profiles.id, {onDelete: "cascade"}),
    companyId: uuid("company_id").references(() => companies.id, {onDelete: "cascade"}),
    applicationId: uuid("application_id").references(() => membershipApplications.id, {onDelete: "cascade"}),
    planCode: membershipPlanCodeEnum("plan_code")
      .notNull()
      .references(() => membershipPlans.code, {onDelete: "restrict"}),
    status: membershipStatusEnum("status").default("pending_payment").notNull(),
    billingInterval: billingIntervalEnum("billing_interval").default("annual").notNull(),
    seatLimit: integer("seat_limit").notNull(),
    stripeCustomerId: text("stripe_customer_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    billingPeriodStart: timestamp("billing_period_start", {withTimezone: true}),
    billingPeriodEnd: timestamp("billing_period_end", {withTimezone: true}),
    grantEffectiveAt: timestamp("grant_effective_at", {withTimezone: true}),
    grantExpiresAt: timestamp("grant_expires_at", {withTimezone: true}),
    grantReason: text("grant_reason"),
    grantActorProfileId: text("grant_actor_profile_id"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false).notNull(),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    check(
      "memberships_target_check",
      sql`(${table.ownerUserId} IS NOT NULL AND ${table.companyId} IS NULL) OR (${table.ownerUserId} IS NULL AND ${table.companyId} IS NOT NULL)`,
    ),
    check("memberships_seat_limit_check", sql`${table.seatLimit} >= 0`),
    check("memberships_grant_window_check", sql`(${table.grantEffectiveAt} IS NULL AND ${table.grantExpiresAt} IS NULL AND ${table.grantReason} IS NULL AND ${table.grantActorProfileId} IS NULL) OR (${table.grantEffectiveAt} IS NOT NULL AND ${table.grantExpiresAt} IS NOT NULL AND ${table.grantReason} IS NOT NULL AND length(trim(${table.grantReason})) >= 10 AND ${table.grantActorProfileId} IS NOT NULL AND ${table.grantEffectiveAt} < ${table.grantExpiresAt})`),
    uniqueIndex("memberships_stripe_subscription_unique")
      .on(table.stripeSubscriptionId)
      .where(sql`${table.stripeSubscriptionId} IS NOT NULL`),
    uniqueIndex("memberships_application_unique")
      .on(table.applicationId)
      .where(sql`${table.applicationId} IS NOT NULL`),
    // One membership in play per owner. `cancelled` and `expired` are terminal in
    // `allowedTransitions`, so rows in those states are history and may accumulate; every
    // other status can still reach `active`, and a second row alongside one of them is a
    // duplicate membership for the same person. Partial rather than plain unique so a
    // lapsed member can be given a new membership.
    uniqueIndex("memberships_owner_live_unique")
      .on(table.ownerUserId)
      .where(sql`${table.ownerUserId} IS NOT NULL AND ${table.status} NOT IN ('cancelled', 'expired')`),
    // The company twin. getSeatOverview already joins memberships on company_id, filters
    // to live statuses and takes LIMIT 1 -- so a second live row would not be rejected,
    // it would be silently picked between, and the company's seat limit would depend on
    // which row won. The invariant was already assumed; this is the first thing to
    // enforce it.
    uniqueIndex("memberships_company_live_unique")
      .on(table.companyId)
      .where(sql`${table.companyId} IS NOT NULL AND ${table.status} NOT IN ('cancelled', 'expired')`),
    index("memberships_owner_idx").on(table.ownerUserId),
    index("memberships_company_idx").on(table.companyId),
    index("memberships_billing_period_end_idx").on(table.billingPeriodEnd),
    index("memberships_renewal_window_idx").on(table.billingPeriodEnd,table.id)
      .where(sql`${table.billingPeriodEnd} IS NOT NULL AND ${table.status} IN ('active','past_due') AND ${table.cancelAtPeriodEnd}=false AND ${table.billingInterval}<>'none' AND ${table.grantEffectiveAt} IS NULL AND ${table.grantExpiresAt} IS NULL`),
    index("memberships_grant_expires_at_idx").on(table.grantExpiresAt),
  ],
);

export const billingAttempts = pgTable(
  "billing_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    membershipId: uuid("membership_id").notNull().references(() => memberships.id, {onDelete: "cascade"}),
    attemptNumber: integer("attempt_number").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    priceReference: text("price_reference").notNull(),
    state: billingAttemptStateEnum("state").default("active").notNull(),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    checkoutUrl: text("checkout_url"),
    recoveryRequestId: text("recovery_request_id"),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
    endedAt: timestamp("ended_at", {withTimezone: true}),
  },
  (table) => [
    check("billing_attempts_number_check", sql`${table.attemptNumber} > 0`),
    unique("billing_attempts_membership_number_unique").on(table.membershipId, table.attemptNumber),
    unique("billing_attempts_idempotency_key_unique").on(table.idempotencyKey),
    uniqueIndex("billing_attempts_active_membership_unique")
      .on(table.membershipId)
      .where(sql`${table.state} = 'active'`),
    uniqueIndex("billing_attempts_stripe_session_unique")
      .on(table.stripeCheckoutSessionId)
      .where(sql`${table.stripeCheckoutSessionId} IS NOT NULL`),
    uniqueIndex("billing_attempts_recovery_request_unique")
      .on(table.membershipId, table.recoveryRequestId)
      .where(sql`${table.recoveryRequestId} IS NOT NULL`),
    index("billing_attempts_membership_idx").on(table.membershipId),
  ],
);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runKey: text("run_key").notNull().unique(),
    kind: text("kind").notNull(),
    state: jobStateEnum("state").default("processing").notNull(),
    attemptCount: integer("attempt_count").default(0).notNull(),
    lastError: text("last_error"),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
    completedAt: timestamp("completed_at", {withTimezone: true}),
  },
  (table) => [
    index("jobs_state_idx").on(table.state),
    index("jobs_automation_recent_idx")
      .on(table.updatedAt.desc(), table.id.desc())
      .where(sql`${table.kind} IN (${sql.raw(M3_AUTOMATION_JOB_KIND_SQL_LIST)})`),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: text("actor_user_id").references(() => profiles.id, {onDelete: "set null"}),
    actorType: text("actor_type").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    requestId: text("request_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: createdAt("created_at"),
  },
  (table) => [index("audit_events_target_idx").on(table.targetType, table.targetId)],
);
export const engagementEvents = pgTable("engagement_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  profileId: text("profile_id").notNull().references(() => profiles.id, {onDelete: "cascade"}),
  companyId: uuid("company_id").references(() => companies.id, {onDelete: "set null"}),
  type: text("type").notNull(),
  points: integer("points").notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
  occurredAt: timestamp("occurred_at", {withTimezone: true}).defaultNow().notNull(),
}, (table) => [index("engagement_events_profile_occurred_idx").on(table.profileId, table.occurredAt)]);

export const engagementScores = pgTable("engagement_scores", {
  profileId: text("profile_id").primaryKey().references(() => profiles.id, {onDelete: "cascade"}),
  score: numeric("score", {precision: 8, scale: 2}).notNull(),
  trend: numeric("trend", {precision: 8, scale: 2}).notNull(),
  computedAt: timestamp("computed_at", {withTimezone: true}).notNull(),
});

export const memberNotes = pgTable("member_notes", {
  id: uuid("id").defaultRandom().primaryKey(),
  profileId: text("profile_id").notNull().references(() => profiles.id, {onDelete: "cascade"}),
  authorProfileId: text("author_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  body: text("body").notNull(),
  replacesNoteId: uuid("replaces_note_id").references((): AnyPgColumn => memberNotes.id, {onDelete: "set null"}),
  createdAt: createdAt("created_at"),
}, (table) => [index("member_notes_profile_created_idx").on(table.profileId, table.createdAt)]);

export const journeyState = pgTable("journey_state", {
  id: uuid("id").defaultRandom().primaryKey(),
  profileId: text("profile_id").notNull().references(() => profiles.id, {onDelete: "cascade"}),
  membershipId: uuid("membership_id").references(() => memberships.id, {onDelete: "cascade"}),
  journey: text("journey").notNull(),
  instanceKey: text("instance_key").notNull(),
  step: text("step").notNull(),
  scheduledAt: timestamp("scheduled_at", {withTimezone: true}).notNull(),
  status: journeyStatusEnum("status").default("scheduled").notNull(),
  attemptCount: integer("attempt_count").default(0).notNull(),
  claimedAt: timestamp("claimed_at", {withTimezone: true}),
  claimExpiresAt: timestamp("claim_expires_at", {withTimezone: true}),
  deliveryKey: text("delivery_key").notNull(),
  errorCode: text("error_code"),
  completedAt: timestamp("completed_at", {withTimezone: true}),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  unique("journey_state_profile_instance_step_unique").on(table.profileId, table.journey, table.instanceKey, table.step),
  unique("journey_state_delivery_key_unique").on(table.deliveryKey),
  // Normalize old/new period keys without changing retained delivery receipts or retry clocks.
  uniqueIndex("journey_state_renewal_episode_unique").on(table.membershipId,table.step,
    sql`regexp_replace(${table.instanceKey},'^period:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}:','period:')`)
    .where(sql`${table.journey}='renewal' AND ${table.membershipId} IS NOT NULL`),
  index("journey_state_due_idx").on(table.status, table.scheduledAt),
  index("journey_state_profile_idx").on(table.profileId, table.createdAt),
  index("journey_state_admin_recent_idx")
    .on(table.scheduledAt.desc(), table.id.desc()),
]);

export const emailLog = pgTable("email_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  profileId: text("profile_id").references(() => profiles.id, {onDelete: "set null"}),
  journeyStateId: uuid("journey_state_id").references(() => journeyState.id, {onDelete: "set null"}),
  template: text("template").notNull(),
  subject: text("subject").notNull(),
  status: text("status").notNull(),
  providerId: text("provider_id"),
  idempotencyKey: text("idempotency_key").default(sql`gen_random_uuid()::text`).notNull(),
  locale: varchar("locale", {length: 10}).default("en").notNull(),
  classification: text("classification").default("transactional").notNull(),
  attemptCount: integer("attempt_count").default(0).notNull(),
  errorCode: text("error_code"),
  // S-8. A dispatch to a prospect logged an anonymous row before this column:
  // both log tables keyed only on profile_id, and a contact has no profile.
  // message_suppressions is deliberately NOT widened — the prospect lane stays
  // contacts.whatsapp_opt_in / whatsapp_opted_out_at, and one repository
  // (messageEligibilityRepository) owns reading both sources.
  contactId: uuid("contact_id").references((): AnyPgColumn => contacts.id, {onDelete: "set null"}),
  createdAt: createdAt("created_at"),
}, (table) => [
  unique("email_log_idempotency_key_unique").on(table.idempotencyKey),
  index("email_log_profile_created_idx").on(table.profileId, table.createdAt),
  index("email_log_journey_state_idx").on(table.journeyStateId),
  index("email_log_contact_created_idx").on(table.contactId, table.createdAt),
]);

export const whatsappLog = pgTable("whatsapp_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  profileId: text("profile_id").references(() => profiles.id, {onDelete: "set null"}),
  journeyStateId: uuid("journey_state_id").references(() => journeyState.id, {onDelete: "set null"}),
  template: text("template").notNull(),
  status: text("status").notNull(),
  providerId: text("provider_id"),
  idempotencyKey: text("idempotency_key").notNull(),
  locale: varchar("locale", {length: 10}).default("en").notNull(),
  classification: text("classification").default("transactional").notNull(),
  attemptCount: integer("attempt_count").default(0).notNull(),
  errorCode: text("error_code"),
  // S-8, as on email_log above: a prospect has no profile, and a marketing
  // message to one has to be attributable to the row that consented.
  contactId: uuid("contact_id").references((): AnyPgColumn => contacts.id, {onDelete: "set null"}),
  createdAt: createdAt("created_at"),
}, (table) => [
  unique("whatsapp_log_idempotency_key_unique").on(table.idempotencyKey),
  index("whatsapp_log_profile_created_idx").on(table.profileId, table.createdAt),
  index("whatsapp_log_journey_state_idx").on(table.journeyStateId),
  index("whatsapp_log_contact_created_idx").on(table.contactId, table.createdAt),
]);

export const messageSuppressions = pgTable("message_suppressions", {
  id: uuid("id").defaultRandom().primaryKey(),
  profileId: text("profile_id").notNull().references(() => profiles.id, {onDelete: "cascade"}),
  channel: text("channel").notNull(),
  classification: text("classification").notNull(),
  reasonCode: text("reason_code"),
  createdAt: createdAt("created_at"),
}, (table) => [
  unique("message_suppressions_profile_channel_classification_unique").on(table.profileId, table.channel, table.classification),
  index("message_suppressions_profile_idx").on(table.profileId),
]);

export const kbDocuments = pgTable(
  "kb_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    namespace: text("namespace").notNull(),
    sourceId: uuid("source_id").defaultRandom().notNull(),
    version: integer("version").default(1).notNull(),
    approvalState: text("approval_state").default("unverified").notNull(),
    audience: text("audience").default("public").notNull(),
    ownerProfileId: text("owner_profile_id").references(() => profiles.id, {onDelete:"restrict"}),
    approvedBy: text("approved_by").references(() => profiles.id, {onDelete:"restrict"}),
    effectiveFrom: timestamp("effective_from",{withTimezone:true}),
    effectiveTo: timestamp("effective_to",{withTimezone:true}),
    reviewDue: timestamp("review_due",{withTimezone:true}),
    contentHash: text("content_hash"),
    originalContent: text("original_content"),
    chunkStart: integer("chunk_start"),
    chunkEnd: integer("chunk_end"),
    structuredFacts: jsonb("structured_facts").$type<Record<string,string|number|boolean|null>>().default({}).notNull(),
    supersedesVersion: integer("supersedes_version"),
    indexState: text("index_state").default("unindexed").notNull(),
    indexAttemptId: uuid("index_attempt_id"),
    locale: varchar("locale", {length: 10}).notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    content: text("content").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    embedding: vector("embedding").notNull(),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    index("kb_documents_namespace_locale_idx").on(table.namespace, table.locale),
    index("kb_documents_created_idx").on(table.createdAt),
    uniqueIndex("kb_documents_source_chunk_version_idx").on(table.sourceId,table.locale,table.version,table.chunkStart).where(sql`${table.chunkStart} IS NOT NULL`),
    index("kb_documents_approved_scope_idx").on(table.namespace,table.locale,table.audience,table.approvalState,table.indexState,table.effectiveFrom,table.effectiveTo,table.reviewDue),
    index("kb_documents_source_versions_idx").on(table.sourceId,table.locale,table.version),
    check("kb_documents_governance_states",sql`${table.approvalState} IN ('unverified','draft','approved','withdrawn') AND ${table.audience} IN ('public','staff') AND ${table.indexState} IN ('unindexed','indexing','ready','failed')`),
    check("kb_documents_version_valid",sql`${table.version}>0 AND (${table.supersedesVersion} IS NULL OR ${table.supersedesVersion}<${table.version})`),
    check("kb_documents_effective_range",sql`${table.effectiveTo} IS NULL OR ${table.effectiveFrom} IS NOT NULL AND ${table.effectiveTo}>${table.effectiveFrom}`),
    check("kb_documents_approved_provenance",sql`${table.approvalState}<>'approved' OR (${table.ownerProfileId} IS NOT NULL AND ${table.approvedBy} IS NOT NULL AND ${table.approvedBy}<>${table.ownerProfileId} AND ${table.effectiveFrom} IS NOT NULL AND ${table.reviewDue} IS NOT NULL AND ${table.reviewDue}>${table.effectiveFrom} AND ${table.contentHash} IS NOT NULL AND ${table.contentHash} ~ '^[a-f0-9]{64}$' AND ${table.originalContent} IS NOT NULL AND ${table.contentHash}=encode(sha256(convert_to(${table.originalContent},'UTF8')),'hex') AND ${table.chunkStart} IS NOT NULL AND ${table.chunkEnd} IS NOT NULL AND ${table.chunkStart}>=0 AND ${table.chunkEnd}>${table.chunkStart} AND substring(${table.originalContent} FROM ${table.chunkStart}+1 FOR ${table.chunkEnd}-${table.chunkStart})=${table.content})`),
    check("kb_documents_ready_approved",sql`${table.indexState}<>'ready' OR ${table.approvalState}='approved'`),
  ],
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    agentKind: varchar("agent_kind", {length: 32})
      .default("concierge")
      .notNull(),
    profileId: text("profile_id").references(() => profiles.id, {onDelete: "set null"}),
    anonymousOwnerHash: text("anonymous_owner_hash"),
    locale: varchar("locale", {length: 10}).default("en").notNull(),
    status: conversationStatusEnum("status").default("active").notNull(),
    lastMessageAt: timestamp("last_message_at", {withTimezone: true}),
    expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
    // Programme C-1/C-2. `channel` was derived from the newest message until now
    // (see lib/db/repos/inbox.ts) — a derivation that calls a WhatsApp thread
    // "web" the moment a web reply lands on it, and that the send path cannot
    // trust. `handling` is the interlock between the concierge and a person:
    // 'human' makes the webhook persist and notify without starting a bot turn.
    channel: messageChannelEnum("channel").default("web").notNull(),
    handling: conversationHandlingEnum("handling").default("bot").notNull(),
    // D-6 keeps anonymous_owner_hash as the OWNER key, so this is a link, not an
    // owner arm: conversations_owner_check stays two-armed and untouched.
    contactId: uuid("contact_id").references((): AnyPgColumn => contacts.id, {onDelete: "set null"}),
    assignedToProfileId: text("assigned_to_profile_id").references(() => profiles.id, {onDelete: "set null"}),
    whatsappMemberId: text("whatsapp_member_id"),
    // The 24-hour customer-service window is measured from here. NOT from
    // last_message_at, which every outbound reply bumps and which would restart
    // the window on every bot answer.
    lastInboundAt: timestamp("last_inbound_at", {withTimezone: true}),
    lastStaffReadAt: timestamp("last_staff_read_at", {withTimezone: true}),
    // RESERVED. §6 lists it and no task in Phase C1 or C2 writes or reads it —
    // stated here rather than discovered as a puzzling always-NULL column. The
    // obvious future writer is a thread title on the composer; until one exists,
    // do not add a read that would render an empty string as a title.
    subject: text("subject"),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    check(
      "conversations_agent_kind_check",
      sql`${table.agentKind} IN ('concierge', 'retention-analyst', 'board-reporter')`,
    ),
    check(
      "conversations_owner_check",
      sql`(${table.profileId} IS NOT NULL AND ${table.anonymousOwnerHash} IS NULL) OR (${table.profileId} IS NULL AND ${table.anonymousOwnerHash} IS NOT NULL)`,
    ),
    index("conversations_profile_idx").on(table.profileId),
    index("conversations_anonymous_owner_idx").on(table.anonymousOwnerHash),
    index("conversations_recent_idx").on(table.updatedAt.desc(), table.id.desc()),
    index("conversations_expires_at_idx").on(table.expiresAt),
    index("conversations_agent_kind_expires_idx").on(
      table.agentKind,
      table.expiresAt,
    ),
    index("conversations_handling_assigned_idx").on(table.handling, table.assignedToProfileId),
    index("conversations_contact_idx").on(table.contactId),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, {onDelete: "cascade"}),
    role: messageRoleEnum("role").notNull(),
    channel: messageChannelEnum("channel").notNull(),
    content: text("content").notNull(),
    providerMessageId: text("provider_message_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    citations: jsonb("citations").$type<Array<Record<string, unknown>>>().default([]).notNull(),
    // Programme C-1. Default 'inbound' deliberately (plan S-4): an inbound row is
    // inert — it never carries a delivery_status and never triggers a send — so a
    // writer that forgets the field cannot push a row into the send ledger.
    // conversations.last_inbound_at is written explicitly by the webhook and is
    // never derived from this column, so a mislabelled row cannot reopen the
    // 24-hour window.
    direction: messageDirectionEnum("direction").default("inbound").notNull(),
    // NULL for every web row and every inbound row: "this message has no delivery
    // state", not "unknown". Only outbound WhatsApp rows carry one.
    deliveryStatus: messageDeliveryStatusEnum("delivery_status"),
    sentByProfileId: text("sent_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
    templateKey: text("template_key"),
    errorCode: text("error_code"),
    deliveredAt: timestamp("delivered_at", {withTimezone: true}),
    readAt: timestamp("read_at", {withTimezone: true}),
    // Plan S-8. The write-ahead row has no provider id yet, so
    // messages_provider_message_id_unique cannot dedupe a retried staff send.
    // This key is deterministic in (conversation, kind, content, template) and is
    // what makes the send action idempotent.
    outboundKey: text("outbound_key"),
    // Plan S-8, second half. outbound_key dedupes the ROW; this dedupes the SEND.
    // Two concurrent submits of one draft both find (or create) the same row, and
    // without a lease the loser calls the adapter anyway: one messages row, one
    // audit row, two WhatsApp messages to the member. A caller may call the
    // adapter only if it holds a live claim. Cleared by settleStaffMessage; a
    // stale claim on a non-`queued` row is inert.
    sendClaimExpiresAt: timestamp("send_claim_expires_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
  },
  (table) => [
    uniqueIndex("messages_provider_message_id_unique")
      .on(table.providerMessageId)
      .where(sql`${table.providerMessageId} IS NOT NULL`),
    index("messages_conversation_created_idx").on(table.conversationId, table.createdAt),
    index("messages_created_at_idx").on(table.createdAt),
    uniqueIndex("messages_outbound_key_unique")
      .on(table.outboundKey)
      .where(sql`${table.outboundKey} IS NOT NULL`),
    index("messages_delivery_status_idx")
      .on(table.deliveryStatus)
      .where(sql`${table.deliveryStatus} IS NOT NULL`),
  ],
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .references(() => conversations.id, {onDelete: "set null"}),
    profileId: text("profile_id").references(() => profiles.id, {onDelete: "set null"}),
    agent: agentNameEnum("agent").default("concierge").notNull(),
    trigger: agentTriggerEnum("trigger").notNull(),
    status: agentRunStatusEnum("status").default("running").notNull(),
    provider: text("provider"),
    model: text("model"),
    inputTokens: integer("input_tokens").default(0).notNull(),
    outputTokens: integer("output_tokens").default(0).notNull(),
    costUsd: numeric("cost_usd", {precision: 12, scale: 6}).default("0"),
    costMicrousd: bigint("cost_microusd",{mode:"bigint"}),
    usageState: text("usage_state").default("legacy_unknown").notNull(),
    cacheReadTokens: bigint("cache_read_tokens",{mode:"bigint"}), cacheWriteTokens: bigint("cache_write_tokens",{mode:"bigint"}),
    reasoningTokens: bigint("reasoning_tokens",{mode:"bigint"}), pricingVersion: text("pricing_version"),
    latencyMs: integer("latency_ms"),
    summary: text("summary"),
    errorCode: text("error_code"),
    csatScore: integer("csat_score"),
    startedAt: createdAt("started_at"),
    completedAt: timestamp("completed_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    check("agent_runs_usage_state_check", sql`${table.usageState} IN ('known','unknown','not_dispatched','legacy_unknown')`),
    check("agent_runs_cost_microusd_check", sql`${table.costMicrousd} >= 0 AND ${table.costMicrousd} <= 9007199254740991`),
    check("agent_runs_csat_score_check", sql`${table.csatScore} IS NULL OR (${table.csatScore} >= 1 AND ${table.csatScore} <= 5)`),
    index("agent_runs_conversation_created_idx").on(table.conversationId, table.createdAt),
    index("agent_runs_profile_idx").on(table.profileId),
    index("agent_runs_created_at_idx").on(table.createdAt),
  ],
);
export const staffTasks = pgTable("staff_tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  profileId: text("profile_id").references(() => profiles.id, {onDelete: "cascade"}),
  journeyStateId: uuid("journey_state_id").references(() => journeyState.id, {onDelete: "set null"}),
  kind: text("kind").notNull(),
  dedupeKey: text("dedupe_key").notNull(),
  summaryCode: text("summary_code").notNull(),
  context: jsonb("context")
    .$type<{
      applicationId?: string | null;
      caseVersion?: string;
      supportVersion?: string;
      billingAttemptId?: string|null;
      supportReference?: string|null;
      handoffNote?: string;
      handling?: "bot"|"human"|"closed";
      closeReason?: "resolved"|"member_withdrew"|"duplicate"|"escalated"|null;
      ownerProfileId?: string | null;
      dueAt?: string | null;
      missingFields?: readonly string[];
      nextActionCode?: string;
      contactEmail?: string;
      orderId?: string;
      noticeKind?: "ack" | "staff" | "confirmation" | "pass" | "refund" | "refund_failed";
      conversationId?: string;
      agentRunId?: string;
      reasonCode?: string;
      locale?: "en" | "zh-HK";
    }>()
    .notNull()
    .default({}),
  status: staffTaskStatusEnum("status").default("open").notNull(),
  resolvedAt: timestamp("resolved_at", {withTimezone: true}),
  resolvedByProfileId: text("resolved_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  unique("staff_tasks_dedupe_key_unique").on(table.dedupeKey),
  index("staff_tasks_profile_status_idx").on(table.profileId, table.status),
  index("staff_tasks_journey_state_idx").on(table.journeyStateId),
]);

export const savedSegments = pgTable("saved_segments", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerProfileId: text("owner_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  nameEn: text("name_en").notNull(),
  nameZh: text("name_zh"),
  filterVersion: integer("filter_version").default(1).notNull(),
  filters: jsonb("filters").$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
});

/** Staff member workspace views stay separate from campaign audience segments. */
export const adminMemberViews = pgTable("admin_member_views", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerProfileId: text("owner_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  name: text("name").notNull(),
  filterVersion: integer("filter_version").default(1).notNull(),
  query: jsonb("query").$type<Record<string, unknown>>().notNull(),
  shared: boolean("shared").default(false).notNull(),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  uniqueIndex("admin_member_views_owner_name_unique").on(table.ownerProfileId, table.name),
  index("admin_member_views_shared_updated_idx").on(table.shared, table.updatedAt),
]);

/** Durable, actor-owned admin batch previews and execution records. Text CHECKs avoid same-transaction enum migration traps. */
export const adminBatches = pgTable("admin_batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorProfileId: text("actor_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  operation: text("operation").notNull(),
  validatedPayload: jsonb("validated_payload").$type<Record<string, unknown>>().notNull(),
  beforeSnapshot: jsonb("before_snapshot").$type<Record<string, unknown>>().default({}).notNull(),
  selectionSnapshot: jsonb("selection_snapshot").$type<Record<string, unknown>>().notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  requestDigest: text("request_digest").notNull(),
  state: text("state").default("preparing").notNull(),
  previewDigest: text("preview_digest"),
  previewExpiresAt: timestamp("preview_expires_at", {withTimezone: true}),
  preparationLeaseOwner: text("preparation_lease_owner"),
  preparationLeaseExpiresAt: timestamp("preparation_lease_expires_at", {withTimezone: true}),
  preparationToken: integer("preparation_token").default(0).notNull(),
  counters: jsonb("counters").$type<Record<string, number>>().default(sql`'{}'::jsonb`).notNull(),
  createdAt: createdAt("created_at"),
  preparedAt: timestamp("prepared_at", {withTimezone: true}),
  committedAt: timestamp("committed_at", {withTimezone: true}),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  uniqueIndex("admin_batches_actor_key_unique").on(table.actorProfileId, table.idempotencyKey),
  index("admin_batches_preparing_idx").on(table.state, table.preparationLeaseExpiresAt, table.createdAt),
  index("admin_batches_owner_recent_idx").on(table.actorProfileId, table.createdAt),
  check("admin_batches_state_check", sql`${table.state} IN ('preparing','ready','queued','running','completed','completed_with_errors','cancelled','expired')`),
  check("admin_batches_operation_check", sql`${table.operation} IN ('profile_patch','import_commit','membership_grant','renewal_reminder','profile_update_invite','ticket_resend','export_members','export_event_attendees')`),
]);

export const adminBatchItems = pgTable("admin_batch_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  batchId: uuid("batch_id").notNull().references(() => adminBatches.id, {onDelete: "restrict"}),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  expectedVersion: text("expected_version").notNull(),
  beforeSummary: jsonb("before_summary").$type<Record<string, unknown>>().default(sql`'{}'::jsonb`).notNull(),
  afterSummary: jsonb("after_summary").$type<Record<string, unknown>>().default(sql`'{}'::jsonb`).notNull(),
  previewStatus: text("preview_status").notNull(),
  state: text("state").default("pending").notNull(),
  attemptCount: integer("attempt_count").default(0).notNull(),
  nextAttemptAt: timestamp("next_attempt_at", {withTimezone: true}),
  leaseOwner: text("lease_owner"),
  leaseExpiresAt: timestamp("lease_expires_at", {withTimezone: true}),
  leaseToken: integer("lease_token").default(0).notNull(),
  effectKey: text("effect_key").notNull().unique(),
  resultRef: text("result_ref"),
  errorCode: text("error_code"),
  reasonCode: text("reason_code"),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  uniqueIndex("admin_batch_items_target_unique").on(table.batchId, table.targetType, table.targetId),
  index("admin_batch_items_claim_idx").on(table.state, table.nextAttemptAt, table.leaseExpiresAt),
  index("admin_batch_items_batch_state_idx").on(table.batchId, table.state),
  check("admin_batch_items_preview_check", sql`${table.previewStatus} IN ('eligible','skipped','blocked')`),
  check("admin_batch_items_state_check", sql`${table.state} IN ('pending','running','succeeded','skipped','failed')`),
  check("admin_batch_items_attempt_check", sql`${table.attemptCount} >= 0 AND ${table.leaseToken} >= 0`),
]);

/** Private parsed upload. Original bytes are discarded immediately after bounded parsing. */
export const memberImportUploads = pgTable("member_import_uploads", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorProfileId: text("actor_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  fileDigest: text("file_digest").notNull(),
  format: text("format").notNull(),
  parsedSnapshot: jsonb("parsed_snapshot").$type<Record<string, unknown>>().notNull(),
  rowCount: integer("row_count").notNull(),
  expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
  createdAt: createdAt("created_at"),
}, (table) => [
  index("member_import_uploads_owner_created_idx").on(table.actorProfileId, table.createdAt),
  check("member_import_uploads_format_check", sql`${table.format} IN ('csv','xlsx')`),
  check("member_import_uploads_rows_check", sql`${table.rowCount} >= 0 AND ${table.rowCount} <= 5000`),
]);

export const memberImportRuns = pgTable("member_import_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  uploadId: uuid("upload_id").notNull().references(() => memberImportUploads.id, {onDelete: "restrict"}),
  actorProfileId: text("actor_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  fileDigest: text("file_digest").notNull(),
  mappingDigest: text("mapping_digest").notNull(),
  mapping: jsonb("mapping").$type<Record<string, unknown>>().notNull(),
  state: text("state").default("validated").notNull(),
  summary: jsonb("summary").$type<Record<string, number>>().notNull(),
  expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
  confirmedAt: timestamp("confirmed_at", {withTimezone: true}),
  createdAt: createdAt("created_at"),
}, (table) => [
  uniqueIndex("member_import_runs_digest_unique").on(table.actorProfileId, table.fileDigest, table.mappingDigest),
  index("member_import_runs_owner_created_idx").on(table.actorProfileId, table.createdAt),
  check("member_import_runs_state_check", sql`${table.state} IN ('validated','confirmed','committed','expired')`),
]);

export const memberImportRows = pgTable("member_import_rows", {
  id: uuid("id").defaultRandom().primaryKey(),
  runId: uuid("run_id").notNull().references(() => memberImportRuns.id, {onDelete: "restrict"}),
  rowNumber: integer("row_number").notNull(),
  validatedPayload: jsonb("validated_payload").$type<Record<string, unknown>>().notNull(),
  beforeSnapshot: jsonb("before_snapshot").$type<Record<string, unknown>>().default({}).notNull(),
  validationStatus: text("validation_status").notNull(),
  matchTargetId: text("match_target_id"),
  conflictReason: text("conflict_reason"),
  expectedVersion: text("expected_version"),
  confirmed: boolean("confirmed").default(false).notNull(),
  batchItemId: uuid("batch_item_id").references(() => adminBatchItems.id, {onDelete: "set null"}),
  createdAt: createdAt("created_at"),
}, (table) => [
  uniqueIndex("member_import_rows_number_unique").on(table.runId, table.rowNumber),
  index("member_import_rows_status_idx").on(table.runId, table.validationStatus),
  check("member_import_rows_status_check", sql`${table.validationStatus} IN ('create','update','unchanged','duplicate','conflict','invalid')`),
]);

export const memberOperationsMetadata = pgTable("member_operations_metadata", {
  profileId: text("profile_id").primaryKey().references(() => profiles.id, {onDelete: "cascade"}),
  tags: text("tags").array().default(sql`'{}'::text[]`).notNull(),
  ownerProfileId: text("owner_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  updatedAt: updatedAt("updated_at"),
});

export const campaigns = pgTable("campaigns", {
  id: uuid("id").defaultRandom().primaryKey(),
  segmentId: uuid("segment_id").notNull().references(() => savedSegments.id, {onDelete: "restrict"}),
  createdByProfileId: text("created_by_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  // S-5: two template columns with two vocabularies. `template` stays the email
  // source template (`renewal-reminder｜member-update｜membership_renewal`,
  // interpreted by campaignTemplateMap) and becomes nullable because a WhatsApp
  // campaign has none; `templateKey` names a whatsapp_templates row.
  template: text("template"),
  localeStrategy: text("locale_strategy").default("profile").notNull(),
  status: campaignStatusEnum("status").default("queued").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  name: text("name"),
  // Programme C-5. Text + CHECK rather than a pgEnum: a value added by
  // ALTER TYPE cannot be used in the transaction that adds it, and
  // `db:migrate` runs every pending file in one (S-2/S-3).
  channel: text("channel").default("email").notNull(),
  templateKey: text("template_key").references((): AnyPgColumn => whatsappTemplates.key, {onDelete: "restrict"}),
  variablesTemplate: jsonb("variables_template").$type<Record<string, string>>().default({}).notNull(),
  scheduledAt: timestamp("scheduled_at", {withTimezone: true}),
  // S-7: the reviewer triple. A campaign is reviewed by an admin who is not its
  // creator, so two-person control is a property of the row, not of a screen.
  reviewedAt: timestamp("reviewed_at", {withTimezone: true}),
  reviewedByProfileId: text("reviewed_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  rejectionReason: text("rejection_reason"),
  completedAt: timestamp("completed_at", {withTimezone: true}),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  check("campaigns_channel_check", sql`${table.channel} IN ('email', 'whatsapp')`),
  // The database enforces this and not only the repository, because a blast
  // with no template is the one mistake that reaches members (D-9: blasts
  // are template-only outside the 24-hour window).
  check("campaigns_whatsapp_template_check", sql`${table.channel} <> 'whatsapp' OR ${table.templateKey} IS NOT NULL`),
  check("campaigns_email_template_check", sql`${table.channel} <> 'email' OR ${table.template} IS NOT NULL`),
  index("campaigns_status_scheduled_idx").on(table.status, table.scheduledAt),
]);

export const campaignRecipients = pgTable("campaign_recipients", {
  id: uuid("id").defaultRandom().primaryKey(),
  campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, {onDelete: "cascade"}),
  // S-4: a recipient is a member OR a prospect, never both and never neither.
  // Both identity columns are nullable so the check below can be the single
  // statement of that rule; the two partial unique indexes are what keeps
  // de-duplication working, because Postgres treats NULLs as distinct and a
  // plain UNIQUE (campaign_id, profile_id) stops de-duplicating the moment
  // profile_id may be null.
  profileId: text("profile_id").references(() => profiles.id, {onDelete: "restrict"}),
  contactId: uuid("contact_id").references((): AnyPgColumn => contacts.id, {onDelete: "restrict"}),
  email: text("email"),
  whatsappNumber: text("whatsapp_number"),
  locale: varchar("locale", {length: 10}).notNull(),
  variables: jsonb("variables").$type<Record<string, string>>().notNull(),
  status: recipientStatusEnum("status").default("queued").notNull(),
  attemptCount: integer("attempt_count").default(0).notNull(),
  claimedAt: timestamp("claimed_at", {withTimezone: true}),
  claimExpiresAt: timestamp("claim_expires_at", {withTimezone: true}),
  errorCode: text("error_code"),
  providerMessageId: text("provider_message_id"),
  sentAt: timestamp("sent_at", {withTimezone: true}),
  deliveredAt: timestamp("delivered_at", {withTimezone: true}),
  readAt: timestamp("read_at", {withTimezone: true}),
  blockedReason: text("blocked_reason"),
  // The table has never carried a timestamp, so a stalled blast had nothing to
  // order against. Existing rows take the migration instant; that is stated,
  // not hidden (S-4).
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  // Deliberately NOT named "campaign_recipients_campaign_profile_unique".
  // Postgres backs a unique CONSTRAINT with an index carrying the
  // constraint's name, so reusing it would make the generated file's
  // DROP CONSTRAINT / CREATE UNIQUE INDEX ordering load-bearing — and if
  // drizzle-kit emitted them the wrong way round, the only repair would be
  // hand-editing the SQL, which desynchronises drizzle/meta/0033_snapshot.json
  // from what was actually applied. A new name makes the ordering irrelevant.
  uniqueIndex("campaign_recipients_campaign_profile_idx").on(table.campaignId, table.profileId).where(sql`${table.profileId} IS NOT NULL`),
  uniqueIndex("campaign_recipients_campaign_contact_idx").on(table.campaignId, table.contactId).where(sql`${table.contactId} IS NOT NULL`),
  index("campaign_recipients_due_idx").on(table.status, table.claimExpiresAt),
  index("campaign_recipients_campaign_status_idx").on(table.campaignId, table.status),
  // Phase C2 Task 10's delivery-status fall-through looks a recipient up by the
  // provider's id when the `messages` UPDATE matches nothing. Not unique: two
  // recipients in different campaigns could in principle carry one id, and a
  // unique index here would turn that into a webhook 500.
  index("campaign_recipients_provider_message_idx").on(table.providerMessageId),
  check("campaign_recipients_identity_check", sql`(${table.profileId} IS NOT NULL) <> (${table.contactId} IS NOT NULL)`),
]);

export const events = pgTable("events", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  titleEn: text("title_en").notNull(),
  titleZh: text("title_zh"),
  descriptionEn: text("description_en").notNull(),
  descriptionZh: text("description_zh"),
  startsAt: timestamp("starts_at", {withTimezone: true}).notNull(),
  endsAt: timestamp("ends_at", {withTimezone: true}),
  venue: text("venue"),
  capacity: integer("capacity"),
  memberOnly: boolean("member_only").default(false).notNull(),
  published: boolean("published").default(false).notNull(),
  heroMediaId: uuid("hero_media_id").references(() => media.id, {onDelete: "set null"}),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
  // Programme B-1 (D-12): the enums are the new truth. Task 2 of the Phase B1
  // plan (`derivedEventFlags` in lib/events/status.ts) makes every repository
  // write derive `published`/`member_only` from these enums; readers move
  // over during Phase B. Backfilled by 0027.
  organiserCompanyId: uuid("organiser_company_id").references(() => companies.id, {onDelete: "set null"}),
  submittedByProfileId: text("submitted_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  submittedAt: timestamp("submitted_at", {withTimezone: true}),
  status: eventStatusEnum("status").default("draft").notNull(),
  visibility: eventVisibilityEnum("visibility").default("public").notNull(),
  format: eventFormatEnum("format").default("in_person").notNull(),
  onlineUrl: text("online_url"),
  registrationMode: registrationModeEnum("registration_mode").default("rsvp").notNull(),
  externalRegistrationUrl: text("external_registration_url"),
  // Programme D-4a: the ticket price in HKD cents, staff-set. Integer because a
  // price must never be a float, and Stripe's `unit_amount` is the same integer.
  ticketPriceHkdCents: integer("ticket_price_hkd_cents"),
  tags: text("tags").array().default(sql`'{}'::text[]`).notNull(),
  publishedAt: timestamp("published_at", {withTimezone: true}),
  reviewedAt: timestamp("reviewed_at", {withTimezone: true}),
  reviewedByProfileId: text("reviewed_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  rejectionReason: text("rejection_reason"),
}, (table) => [
  index("events_published_starts_idx").on(table.published, table.startsAt),
  index("events_hero_media_idx").on(table.heroMediaId),
  index("events_status_visibility_starts_idx").on(table.status, table.visibility, table.startsAt),
  // Quota count (plan S-4) filters organiser_company_id = ? AND submitted_at
  // in quarter, then status; keep equality column first.
  index("events_organiser_idx").on(table.organiserCompanyId, table.submittedAt),
  check("events_online_url_check", sql`${table.format} = 'in_person' OR ${table.onlineUrl} IS NOT NULL`),
  check("events_external_registration_check", sql`${table.registrationMode} <> 'external' OR ${table.externalRegistrationUrl} IS NOT NULL`),
  check("events_ticketed_price_check", sql`${table.registrationMode} <> 'ticketed' OR (${table.ticketPriceHkdCents} IS NOT NULL AND ${table.ticketPriceHkdCents} > 0)`),
]);

export const eventRegistrations = pgTable("event_registrations", {
  eventId: uuid("event_id").notNull().references(() => events.id, {onDelete: "cascade"}),
  profileId: text("profile_id").notNull().references(() => profiles.id, {onDelete: "cascade"}),
  status: registrationStatusEnum("status").default("registered").notNull(),
  checkedInAt: timestamp("checked_in_at", {withTimezone: true}),
}, (table) => [
  primaryKey({columns: [table.eventId, table.profileId]}),
  index("event_registrations_profile_idx").on(table.profileId),
]);

export const eventOrders = pgTable("event_orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id").notNull().references(() => events.id, {onDelete: "cascade"}),
  buyerProfileId: text("buyer_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  buyerName: text("buyer_name").notNull(),
  buyerEmail: text("buyer_email").notNull(),
  // The webhook has no request context to read a locale from, so the buyer's
  // chosen language is persisted at checkout and read back when the receipt is
  // sent. Without it every receipt would go out in whatever the webhook defaults to.
  buyerLocale: text("buyer_locale").notNull(),
  amountHkdCents: integer("amount_hkd_cents").notNull(),
  currency: text("currency").default("hkd").notNull(),
  status: eventOrderStatusEnum("status").default("pending").notNull(),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  // Stored, not derived: a repeated idempotency key must return the exact url
  // this order's session minted, and a session id alone cannot reconstruct it.
  stripeCheckoutUrl: text("stripe_checkout_url"),
  idempotencyKey: text("idempotency_key").notNull(),
  expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
  paidAt: timestamp("paid_at", {withTimezone: true}),
  refundedAt: timestamp("refunded_at", {withTimezone: true}),
  refundReason: eventRefundReasonEnum("refund_reason"),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  uniqueIndex("event_orders_session_unique").on(table.stripeCheckoutSessionId).where(sql`${table.stripeCheckoutSessionId} IS NOT NULL`),
  uniqueIndex("event_orders_idempotency_unique").on(table.idempotencyKey),
  index("event_orders_event_status_idx").on(table.eventId, table.status),
  check("event_orders_amount_check", sql`${table.amountHkdCents} > 0`),
]);

export const eventCheckoutRecoveries = pgTable("event_checkout_recoveries", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => eventOrders.id, {onDelete: "cascade"}),
  recoveryDigest: text("recovery_digest").notNull(),
  expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
  invalidatedAt: timestamp("invalidated_at", {withTimezone: true}),
  createdAt: createdAt("created_at"),
}, (table) => [
  unique("event_checkout_recoveries_order_unique").on(table.orderId),
  unique("event_checkout_recoveries_digest_unique").on(table.recoveryDigest),
  index("event_checkout_recoveries_expiry_idx").on(table.expiresAt),
  check("event_checkout_recoveries_digest_check", sql`${table.recoveryDigest} ~ '^[a-f0-9]{64}$'`),
]);

export const eventOrderSeats = pgTable("event_order_seats", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => eventOrders.id, {onDelete: "cascade"}),
  position: integer("position").notNull(),
  attendeeName: text("attendee_name").notNull(),
  attendeeEmail: text("attendee_email").notNull(),
  // D-4b's check-in writes this; D-4a leaves it null.
  checkedInAt: timestamp("checked_in_at", {withTimezone: true}),
  createdAt: createdAt("created_at"),
}, (table) => [
  uniqueIndex("event_order_seats_position_unique").on(table.orderId, table.position),
]);

export type TicketEmailPayload = Readonly<{
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  headers: Readonly<Record<string, string>>;
  idempotencyKey: string;
}>;

export const ticketEmailOutbox = pgTable("ticket_email_outbox", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => eventOrders.id, {onDelete: "cascade"}),
  seatId: uuid("seat_id").references(() => eventOrderSeats.id, {onDelete: "cascade"}),
  kind: text("kind").notNull(),
  status: text("status").default("queued").notNull(),
  payload: jsonb("payload").$type<TicketEmailPayload>(),
  eventKey: text("event_key").notNull(),
  attemptCount: integer("attempt_count").default(0).notNull(),
  nextAttemptAt: timestamp("next_attempt_at", {withTimezone: true}).defaultNow().notNull(),
  claimExpiresAt: timestamp("claim_expires_at", {withTimezone: true}),
  firstAttemptAt: timestamp("first_attempt_at", {withTimezone: true}),
  providerId: text("provider_id"),
  errorCode: text("error_code"),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  unique("ticket_email_outbox_event_key_unique").on(table.eventKey),
  check("ticket_email_outbox_kind_check", sql`${table.kind} IN ('confirmation', 'pass', 'refund', 'refund_failed')`),
  check("ticket_email_outbox_status_check", sql`${table.status} IN ('queued', 'sending', 'sent', 'blocked', 'uncertain', 'suppressed')`),
  check("ticket_email_outbox_attempt_check", sql`${table.attemptCount} >= 0`),
  check("ticket_email_outbox_seat_check", sql`(${table.kind} = 'pass') = (${table.seatId} IS NOT NULL)`),
  index("ticket_email_outbox_due_idx").on(table.status, table.nextAttemptAt, table.claimExpiresAt),
]);
export const eventCancellationIntents = pgTable("event_cancellation_intents", {
  eventId: uuid("event_id").primaryKey().references(() => events.id, {onDelete: "restrict"}),
  revision: integer("revision").default(1).notNull(),
  cancelledAt: timestamp("cancelled_at", {withTimezone: true}).defaultNow().notNull(),
  actorProfileId: text("actor_profile_id").notNull(),
}, (table) => [check("event_cancellation_intents_revision_check", sql`${table.revision} = 1`)]);

export const eventCancellationNotifications = pgTable("event_cancellation_notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id").notNull().references(() => eventCancellationIntents.eventId, {onDelete: "restrict"}),
  revision: integer("revision").default(1).notNull(),
  registrationKind: text("registration_kind").notNull(),
  registrationId: text("registration_id").notNull(),
  channel: text("channel").default("email").notNull(),
  recipientName: text("recipient_name").notNull(),
  recipientEmail: text("recipient_email"),
  recipientLocale: text("recipient_locale").notNull(),
  status: text("status").default("pending").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>(),
  idempotencyKey: text("idempotency_key").notNull(),
  attemptCount: integer("attempt_count").default(0).notNull(),
  nextAttemptAt: timestamp("next_attempt_at", {withTimezone: true}).defaultNow().notNull(),
  claimExpiresAt: timestamp("claim_expires_at", {withTimezone: true}),
  firstAttemptAt: timestamp("first_attempt_at", {withTimezone: true}),
  providerId: text("provider_id"),
  errorCode: text("error_code"),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  check("event_cancellation_notifications_kind_check", sql`${table.registrationKind} IN ('member', 'guest')`),
  check("event_cancellation_notifications_channel_check", sql`${table.channel} = 'email'`),
  check("event_cancellation_notifications_status_check", sql`${table.status} IN ('pending', 'queued', 'sending', 'accepted', 'blocked', 'failed', 'uncertain')`),
  check("event_cancellation_notifications_attempt_check", sql`${table.attemptCount} >= 0`),
  unique("event_cancellation_notifications_scope_unique").on(table.eventId, table.revision, table.registrationKind, table.registrationId, table.channel),
  unique("event_cancellation_notifications_key_unique").on(table.idempotencyKey),
  index("event_cancellation_notifications_due_idx").on(table.status, table.nextAttemptAt, table.claimExpiresAt),
]);

export const emailAddressBlocks = pgTable("email_address_blocks", {
  email: text("email").primaryKey(),
  reasonCode: text("reason_code").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: createdAt("created_at"),
}, (table) => [
  check("email_address_blocks_reason_check", sql`${table.reasonCode} IN ('hard_bounce', 'invalid_address', 'manual')`),
  check("email_address_blocks_lowercase_check", sql`${table.email} = lower(${table.email})`),
]);

export const approvals = pgTable("approvals", {
  id: uuid("id").defaultRandom().primaryKey(),
  actionType: text("action_type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  requestKey: text("request_key"),
  status: approvalStatusEnum("status").default("pending").notNull(),
  requestedByProfileId: text("requested_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  requestedAt: createdAt("requested_at"),
  decidedByProfileId: text("decided_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  decidedAt: timestamp("decided_at", {withTimezone: true}),
}, (table) => [
  uniqueIndex("approvals_request_key_unique")
    .on(table.requestKey)
    .where(sql`${table.requestKey} IS NOT NULL`),
  index("approvals_status_requested_idx").on(table.status, table.requestedAt),
  index("approvals_pending_retention_profile").on(sql`(${table.payload}->>'profileId')`).where(sql`${table.actionType}='agent.retention_outreach' AND ${table.status}='pending'`),
]);

export const posts = pgTable(
  "posts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    kind: postKindEnum("kind").notNull(),
    titleEn: text("title_en").notNull(),
    titleZh: text("title_zh").notNull(),
    bodyMdx: text("body_mdx").notNull(),
    bodyMdxZhHk: text("body_mdx_zh_hk"),
    publishedAt: timestamp("published_at", {withTimezone: true}),
    // Distinct from publishedAt: unpublishing returns a post to draft and keeps
    // it in the authoring list, archiving retires it from that list entirely.
    // Both hide it from the public site; only one is a working state.
    archivedAt: timestamp("archived_at", {withTimezone: true}),
    author: text("author").notNull(),
    sourceKey: text("source_key"),
    agentRunId: uuid("agent_run_id")
      .references(() => agentRuns.id, {onDelete: "set null"}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    uniqueIndex("posts_slug_unique").on(table.slug),
    uniqueIndex("posts_source_key_unique")
      .on(table.sourceKey)
      .where(sql`${table.sourceKey} IS NOT NULL`),
  ],
);


/**
 * Scheduled bilingual notices for the public shell. PR4 deliberately leaves
 * the public layout disconnected; this table and its repository establish the
 * reviewed authoring and selection boundary for the later cutover.
 */
export const siteAnnouncements = pgTable(
  "site_announcements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    titleEn: text("title_en").notNull(),
    titleZhHk: text("title_zh_hk").notNull(),
    ctaLabelEn: text("cta_label_en").notNull(),
    ctaLabelZhHk: text("cta_label_zh_hk").notNull(),
    href: text("href").notNull(),
    startsAt: timestamp("starts_at", {withTimezone: true}).notNull(),
    endsAt: timestamp("ends_at", {withTimezone: true}).notNull(),
    priority: integer("priority").default(0).notNull(),
    publishedAt: timestamp("published_at", {withTimezone: true}),
    archivedAt: timestamp("archived_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    check("site_announcements_window_check", sql`${table.endsAt} > ${table.startsAt}`),
    check(
      "site_announcements_priority_check",
      sql`${table.priority} >= 0 AND ${table.priority} <= 1000`,
    ),
    check(
      "site_announcements_title_en_check",
      sql`char_length(btrim(${table.titleEn}, ${ecmaScriptTrimCharactersSql})) BETWEEN 1 AND 180`,
    ),
    check(
      "site_announcements_title_zh_hk_check",
      sql`char_length(btrim(${table.titleZhHk}, ${ecmaScriptTrimCharactersSql})) BETWEEN 1 AND 180`,
    ),
    check(
      "site_announcements_cta_label_en_check",
      sql`char_length(btrim(${table.ctaLabelEn}, ${ecmaScriptTrimCharactersSql})) BETWEEN 1 AND 60`,
    ),
    check(
      "site_announcements_cta_label_zh_hk_check",
      sql`char_length(btrim(${table.ctaLabelZhHk}, ${ecmaScriptTrimCharactersSql})) BETWEEN 1 AND 60`,
    ),
    check(
      "site_announcements_href_check",
      sql`${table.href} IN (${canonicalPublicRouteSql})`,
    ),
    index("site_announcements_active_idx").on(
      table.archivedAt,
      table.publishedAt,
      table.startsAt,
      table.endsAt,
      table.priority,
      table.id,
    ),
  ],
);

/**
 * Images staff have curated for use on the site.
 *
 * Manual registry rows keep the upload metadata group entirely null and retain
 * an own-origin `url`. Private-R2 upload rows require the complete verified
 * metadata group and use only `/api/media/<id>`, so archive revocation and
 * integrity checks remain on the application origin.
 */
export const media = pgTable(
  "media",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    url: text("url").notNull(),
    altEn: text("alt_en").notNull(),
    altZh: text("alt_zh").notNull(),
    storageKey: text("storage_key"),
    storageEtag: text("storage_etag"),
    originalFilename: text("original_filename"),
    contentType: text("content_type"),
    byteSize: integer("byte_size"),
    width: integer("width"),
    height: integer("height"),
    focalX: integer("focal_x"),
    focalY: integer("focal_y"),
    checksumSha256: text("checksum_sha256"),
    registeredByProfileId: text("registered_by_profile_id").references(
      () => profiles.id,
      { onDelete: "set null" },
    ),
    // Archive rather than delete: a registry entry may already be referenced by
    // a published listing, and the row is the record of what was shown.
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    uniqueIndex("media_url_unique").on(table.url),
    uniqueIndex("media_storage_key_unique").on(table.storageKey),
    check(
      "media_upload_metadata_all_or_none_check",
      sql`num_nonnulls(${table.storageKey}, ${table.storageEtag}, ${table.originalFilename}, ${table.contentType}, ${table.byteSize}, ${table.width}, ${table.height}, ${table.focalX}, ${table.focalY}, ${table.checksumSha256}) IN (0, 10)`,
    ),
    check(
      "media_upload_byte_size_check",
      sql`${table.byteSize} IS NULL OR ${table.byteSize} BETWEEN 1 AND 4194304`,
    ),
    check(
      "media_upload_dimensions_check",
      sql`${table.width} IS NULL OR (${table.width} BETWEEN 1 AND 10000 AND ${table.height} BETWEEN 1 AND 10000 AND ${table.width}::bigint * ${table.height}::bigint <= 40000000)`,
    ),
    check(
      "media_upload_focal_check",
      sql`${table.focalX} IS NULL OR (${table.focalX} BETWEEN 0 AND 100 AND ${table.focalY} BETWEEN 0 AND 100)`,
    ),
    check(
      "media_upload_checksum_check",
      sql`${table.checksumSha256} IS NULL OR ${table.checksumSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "media_upload_etag_check",
      sql`${table.storageEtag} IS NULL OR char_length(btrim(${table.storageEtag}, ${ecmaScriptTrimCharactersSql})) > 0`,
    ),
    check(
      "media_upload_content_type_check",
      sql`${table.contentType} IS NULL OR ${table.contentType} IN ('image/png', 'image/jpeg', 'image/webp')`,
    ),
  ],
);

/** General partner authority with separate relationship, rights and publication gates. */
export const partners = pgTable(
  "partners",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    nameEn: text("name_en").notNull(),
    nameZhHk: text("name_zh_hk").notNull(),
    category: partnerCategoryEnum("category").notNull(),
    websiteUrl: text("website_url"),
    logoMediaId: uuid("logo_media_id").references(() => media.id, {onDelete: "set null"}),
    displayOrder: integer("display_order").default(0).notNull(),
    featured: boolean("featured").default(false).notNull(),
    relationshipStartsOn: date("relationship_starts_on"),
    relationshipEndsOn: date("relationship_ends_on"),
    relationshipConfirmedAt: timestamp("relationship_confirmed_at", {withTimezone: true}),
    logoRightsConfirmedAt: timestamp("logo_rights_confirmed_at", {withTimezone: true}),
    publishedAt: timestamp("published_at", {withTimezone: true}),
    archivedAt: timestamp("archived_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    check("partners_name_en_check", sql`char_length(btrim(${table.nameEn}, ${ecmaScriptTrimCharactersSql})) BETWEEN 1 AND 160`),
    check("partners_name_zh_hk_check", sql`char_length(btrim(${table.nameZhHk}, ${ecmaScriptTrimCharactersSql})) BETWEEN 1 AND 160`),
    check("partners_display_order_check", sql`${table.displayOrder} >= 0 AND ${table.displayOrder} <= 10000`),
    check("partners_relationship_window_check", sql`${table.relationshipEndsOn} IS NULL OR ${table.relationshipStartsOn} IS NULL OR ${table.relationshipEndsOn} >= ${table.relationshipStartsOn}`),
    index("partners_public_state_idx").on(table.archivedAt, table.publishedAt, table.featured, table.displayOrder, table.id),
    index("partners_logo_media_idx").on(table.logoMediaId),
  ],
);

/**
 * Staff overrides for individual marketing copy strings. The message bundles
 * stay the structural source of truth and the fallback: a row here only ever
 * replaces one existing leaf string, so it can never add a key or change a
 * page's shape. Rows are per locale, so English may be overridden while
 * Chinese still falls back to its bundle value.
 */
export const pageCopy = pgTable(
  "page_copy",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    locale: varchar("locale", {length: 10}).notNull(),
    namespace: text("namespace").notNull(),
    keyPath: text("key_path").notNull(),
    value: text("value").notNull(),
    updatedByProfileId: text("updated_by_profile_id")
      .references(() => profiles.id, {onDelete: "set null"}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    uniqueIndex("page_copy_locale_namespace_key_path_unique")
      .on(table.locale, table.namespace, table.keyPath),
    index("page_copy_locale_idx").on(table.locale),
  ],
);

/** Private editor snapshots; only published page_copy feeds public messages. */
export const pageCopyDrafts = pgTable("page_copy_drafts", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerProfileId: text("owner_profile_id").notNull().references(() => profiles.id, {onDelete: "restrict"}),
  namespace: text("namespace").notNull(),
  baseRevision: varchar("base_revision", {length: 64}).notNull(),
  revision: varchar("revision", {length: 64}).notNull(),
  entries: jsonb("entries").$type<readonly {locale: "en" | "zh-HK"; keyPath: string; value: string}[]>().notNull(),
  baseEntries: jsonb("base_entries").$type<readonly {locale: "en" | "zh-HK"; keyPath: string; value: string}[]>().notNull(),
  previousEntries: jsonb("previous_entries").$type<readonly {locale: "en" | "zh-HK"; keyPath: string; value: string}[]>(),
  publishedAt: timestamp("published_at", {withTimezone: true}),
  publicationSequence: bigint("publication_sequence", {mode: "number"}),
  createdAt: createdAt("created_at"), updatedAt: updatedAt("updated_at"),
}, table => [
  uniqueIndex("page_copy_one_open_draft").on(table.ownerProfileId, table.namespace).where(sql`${table.publishedAt} IS NULL`),
  index("page_copy_publication_history").on(table.namespace, table.publicationSequence).where(sql`${table.publishedAt} IS NOT NULL`),
  check("page_copy_draft_publication_pair", sql`(${table.publishedAt} IS NULL) = (${table.publicationSequence} IS NULL)`),
]);

export const showcaseListings = pgTable(
  "showcase_listings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, {onDelete: "cascade"}),
    slug: text("slug").notNull(),
    status: showcaseListingStatusEnum("status").default("draft").notNull(),
    premium: boolean("premium").default(false).notNull(),
    goneGlobal: boolean("gone_global").default(false).notNull(),
    views: integer("views").default(0).notNull(),
    memberSince: date("member_since").notNull(),
    nameEn: text("name_en").notNull(),
    nameZhHk: text("name_zh_hk").notNull(),
    taglineEn: text("tagline_en").notNull(),
    taglineZhHk: text("tagline_zh_hk").notNull(),
    descriptionEn: text("description_en").notNull(),
    descriptionZhHk: text("description_zh_hk").notNull(),
    category: text("category").notNull(),
    useCases: text("use_cases").array().default(sql`'{}'::text[]`).notNull(),
    deploymentOptions: text("deployment_options").array().default(sql`'{}'::text[]`).notNull(),
    supportedLanguages: text("supported_languages").array().default(sql`'{}'::text[]`).notNull(),
    worksWith: text("works_with").array().default(sql`'{}'::text[]`).notNull(),
    videoUrl: text("video_url"),
    caseStudyUrl: text("case_study_url"),
    caseStudySummaryEn: text("case_study_summary_en"),
    caseStudySummaryZhHk: text("case_study_summary_zh_hk"),
    // Free text, member-supplied, and reaching only the schema.org `image`
    // field. Kept and still validated, but never rendered — a curated registry
    // entry is what the site actually displays.
    logoReference: text("logo_reference"),
    logoMediaId: uuid("logo_media_id").references(() => media.id, {onDelete: "set null"}),
    reviewedAt: timestamp("reviewed_at", {withTimezone: true}),
    reviewedByProfileId: text("reviewed_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
    rejectionReason: text("rejection_reason"),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    uniqueIndex("showcase_listings_company_unique").on(table.companyId),
    uniqueIndex("showcase_listings_slug_unique").on(table.slug),
    check("showcase_listings_views_check", sql`${table.views} >= 0`),
    index("showcase_listings_status_premium_category_idx").on(table.status, table.premium, table.category),
    index("showcase_listings_use_cases_idx").using("gin", table.useCases),
    index("showcase_listings_deployment_options_idx").using("gin", table.deploymentOptions),
    index("showcase_listings_supported_languages_idx").using("gin", table.supportedLanguages),
    index("showcase_listings_works_with_idx").using("gin", table.worksWith),
  ],
);

export const cohorts = pgTable(
  "cohorts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    nameEn: text("name_en").notNull(),
    nameZhHk: text("name_zh_hk").notNull(),
    descriptionEn: text("description_en").notNull(),
    descriptionZhHk: text("description_zh_hk").notNull(),
    track: text("track").notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on"),
    capacity: integer("capacity").notNull(),
    feeHkd: integer("fee_hkd").notNull(),
    status: cohortStatusEnum("status").default("planning").notNull(),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    uniqueIndex("cohorts_slug_unique").on(table.slug),
    check("cohorts_capacity_check", sql`${table.capacity} > 0`),
    check("cohorts_fee_hkd_check", sql`${table.feeHkd} >= 0`),
    index("cohorts_public_status_starts_on_idx").on(table.status, table.startsOn),
  ],
);

export const cohortApplications = pgTable(
  "cohort_applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cohortId: uuid("cohort_id")
      .notNull()
      .references(() => cohorts.id, {onDelete: "cascade"}),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, {onDelete: "cascade"}),
    stage: cohortApplicationStageEnum("stage").default("applied").notNull(),
    readiness: jsonb("readiness").$type<Record<string, unknown>>().default({}).notNull(),
    notes: text("notes"),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    uniqueIndex("cohort_applications_cohort_company_unique").on(table.cohortId, table.companyId),
    index("cohort_applications_cohort_stage_idx").on(table.cohortId, table.stage),
    index("cohort_applications_company_idx").on(table.companyId),
  ],
);

export const landingPartners = pgTable(
  "landing_partners",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationEn: text("organization_en").notNull(),
    organizationZhHk: text("organization_zh_hk").notNull(),
    market: text("market").notNull(),
    region: text("region").notNull(),
    mouStatus: landingPartnerMouStatusEnum("mou_status").default("prospect").notNull(),
    contact: jsonb("contact").$type<Record<string, unknown>>().default({}).notNull(),
    notes: text("notes"),
    publishedAt: timestamp("published_at", {withTimezone: true}),
    archivedAt: timestamp("archived_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    index("landing_partners_public_market_status_idx").on(table.market, table.mouStatus),
    index("landing_partners_publication_idx").on(table.publishedAt, table.archivedAt, table.market, table.id),
  ],
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // Programme D-6/D-11: a lead may now arrive from a member page or an
    // interest form rather than a showcase listing, so the listing is
    // optional and a contact can stand in its place. The check below keeps
    // every row attached to at least one of the two.
    listingId: uuid("listing_id").references(() => showcaseListings.id, {onDelete: "cascade"}),
    contactId: uuid("contact_id").references((): AnyPgColumn => contacts.id, {onDelete: "set null"}),
    contactName: text("contact_name").notNull(),
    email: text("email").notNull(),
    organization: text("organization"),
    message: text("message"),
    locale: varchar("locale", {length: 10}).default("en").notNull(),
    status: leadStatusEnum("status").default("new").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    unique("leads_idempotency_key_unique").on(table.idempotencyKey),
    index("leads_listing_created_idx").on(table.listingId, table.createdAt),
    check("leads_identity_check", sql`${table.listingId} IS NOT NULL OR ${table.contactId} IS NOT NULL`),
  ],
);

/** The exact provider request is frozen before the first send. Resend only
 * deduplicates an idempotency key for 24 hours and only for the same payload.
 */
export type ShowcaseLeadEmailPayload = Readonly<{
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  headers: Readonly<Record<string, string>>;
  idempotencyKey: string;
}>;

export const showcaseLeadEmailOutbox = pgTable(
  "showcase_lead_email_outbox",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id").notNull().references(() => leads.id, {onDelete: "cascade"}),
    kind: text("kind").notNull(),
    status: text("status").default("queued").notNull(),
    payload: jsonb("payload").$type<ShowcaseLeadEmailPayload>(),
    idempotencyKey: text("idempotency_key").notNull(),
    attemptCount: integer("attempt_count").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at", {withTimezone: true}).defaultNow().notNull(),
    claimExpiresAt: timestamp("claim_expires_at", {withTimezone: true}),
    firstAttemptAt: timestamp("first_attempt_at", {withTimezone: true}),
    providerId: text("provider_id"),
    errorCode: text("error_code"),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    check("showcase_lead_email_outbox_kind_check", sql`${table.kind} IN ('ack', 'staff')`),
    check("showcase_lead_email_outbox_status_check",
      sql`${table.status} IN ('queued', 'sending', 'sent', 'blocked', 'uncertain')`),
    check("showcase_lead_email_outbox_attempt_check", sql`${table.attemptCount} >= 0`),
    unique("showcase_lead_email_outbox_lead_kind_unique").on(table.leadId, table.kind),
    unique("showcase_lead_email_outbox_idempotency_key_unique").on(table.idempotencyKey),
    index("showcase_lead_email_outbox_due_idx")
      .on(table.status, table.nextAttemptAt, table.claimExpiresAt),
  ],
);

/**
 * The funnel spine (programme D-6). A contact is anyone WTIA may need to
 * reach who is not, or not yet, a profile: a WhatsApp sender we do not
 * recognise, an interest-form submitter, an event guest, an abandoned join.
 * When a contact later signs in, `profile_id` links the two; nothing is
 * merged away. Numbers are stored to reply; marketing consent is separate
 * and off by default.
 */
export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    profileId: text("profile_id").references(() => profiles.id, {onDelete: "set null"}),
    companyId: uuid("company_id").references(() => companies.id, {onDelete: "set null"}),
    displayName: text("display_name"),
    email: text("email"),
    phoneE164: text("phone_e164"),
    whatsappMemberId: text("whatsapp_member_id"),
    source: contactSourceEnum("source").notNull(),
    stage: contactStageEnum("stage").default("new").notNull(),
    ownerProfileId: text("owner_profile_id").references(() => profiles.id, {onDelete: "set null"}),
    tags: text("tags").array().default(sql`'{}'::text[]`).notNull(),
    locale: varchar("locale", {length: 10}).default("en").notNull(),
    whatsappOptIn: boolean("whatsapp_opt_in").default(false).notNull(),
    whatsappConsentAt: timestamp("whatsapp_consent_at", {withTimezone: true}),
    whatsappConsentSource: text("whatsapp_consent_source"),
    whatsappConsentTextVersion: text("whatsapp_consent_text_version"),
    whatsappOptedOutAt: timestamp("whatsapp_opted_out_at", {withTimezone: true}),
    lastInboundAt: timestamp("last_inbound_at", {withTimezone: true}),
    // Phase E follow-up: one next step per lead, and the last time staff touched it.
    nextStep: text("next_step"),
    nextStepDueAt: timestamp("next_step_due_at", {withTimezone: true}),
    lastTouchAt: timestamp("last_touch_at", {withTimezone: true}),
    // Same first-touch columns as membership_applications. Filled only when a
    // contact row already exists and is linked during join. Migration 0070.
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmTerm: text("utm_term"),
    utmContent: text("utm_content"),
    referralCode: text("referral_code"),
    referrerHost: text("referrer_host"),
    landingPath: text("landing_path"),
    heardAbout: text("heard_about"),
    attributionCapturedAt: timestamp("attribution_captured_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    uniqueIndex("contacts_phone_unique").on(table.phoneE164).where(sql`${table.phoneE164} IS NOT NULL`),
    check("contacts_utm_source_len", sql`${table.utmSource} IS NULL OR char_length(${table.utmSource}) <= 80`),
    check("contacts_utm_medium_len", sql`${table.utmMedium} IS NULL OR char_length(${table.utmMedium}) <= 80`),
    check("contacts_utm_campaign_len", sql`${table.utmCampaign} IS NULL OR char_length(${table.utmCampaign}) <= 80`),
    check("contacts_utm_term_len", sql`${table.utmTerm} IS NULL OR char_length(${table.utmTerm}) <= 80`),
    check("contacts_utm_content_len", sql`${table.utmContent} IS NULL OR char_length(${table.utmContent}) <= 80`),
    check("contacts_referral_code_len", sql`${table.referralCode} IS NULL OR char_length(${table.referralCode}) <= 80`),
    check("contacts_referrer_host_len", sql`${table.referrerHost} IS NULL OR char_length(${table.referrerHost}) <= 253`),
    check("contacts_landing_path_len", sql`${table.landingPath} IS NULL OR (char_length(${table.landingPath}) <= 200 AND ${table.landingPath} ~ '^/')`),
    check("contacts_heard_about_len", sql`${table.heardAbout} IS NULL OR char_length(${table.heardAbout}) <= 200`),
    uniqueIndex("contacts_whatsapp_member_unique").on(table.whatsappMemberId).where(sql`${table.whatsappMemberId} IS NOT NULL`),
    uniqueIndex("contacts_profile_unique").on(table.profileId).where(sql`${table.profileId} IS NOT NULL`),
    index("contacts_stage_owner_idx").on(table.stage, table.ownerProfileId),
    index("contacts_email_idx").on(table.email),
    check("contacts_identity_check", sql`${table.email} IS NOT NULL OR ${table.phoneE164} IS NOT NULL OR ${table.whatsappMemberId} IS NOT NULL`),
  ],
);

/**
 * Phase E lead timeline. Append-only: the application never edits or deletes a
 * row, so the feed is a faithful history. A null actor means a system event.
 */
export const contactActivities = pgTable(
  "contact_activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contactId: uuid("contact_id").notNull().references(() => contacts.id, {onDelete: "cascade"}),
    actorProfileId: text("actor_profile_id").references(() => profiles.id, {onDelete: "set null"}),
    kind: contactActivityKindEnum("kind").notNull(),
    body: text("body"),
    meta: jsonb("meta").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: createdAt("created_at"),
  },
  (table) => [
    index("contact_activities_contact_created_idx").on(table.contactId, table.createdAt.desc()),
  ],
);

/**
 * Phase E join invites. Only the SHA-256 digest of the token is stored, so a
 * database read cannot mint a working link. `application_id` and
 * `membership_applications.invite_id` reference each other, hence the callback.
 */
export const joinInvites = pgTable(
  "join_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contactId: uuid("contact_id").notNull().references(() => contacts.id, {onDelete: "cascade"}),
    planCode: membershipPlanCodeEnum("plan_code")
      .notNull()
      .references(() => membershipPlans.code, {onDelete: "restrict"}),
    createdByProfileId: text("created_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
    tokenDigest: text("token_digest").notNull(),
    expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
    openedAt: timestamp("opened_at", {withTimezone: true}),
    consumedAt: timestamp("consumed_at", {withTimezone: true}),
    supersededAt: timestamp("superseded_at", {withTimezone: true}),
    applicationId: uuid("application_id").references((): AnyPgColumn => membershipApplications.id, {onDelete: "set null"}),
    createdAt: createdAt("created_at"),
  },
  (table) => [
    unique("join_invites_token_digest_unique").on(table.tokenDigest),
    index("join_invites_contact_idx").on(table.contactId),
  ],
);

/**
 * Guest RSVPs (programme B-4). A guest is a contact, not a profile; the row
 * carries what the check-in desk needs, a cancel token digest for the
 * one-click cancel link, and an idempotency key so a double submit is one
 * row. One registration per event and email.
 */
export const eventGuestRegistrations = pgTable(
  "event_guest_registrations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id").notNull().references(() => events.id, {onDelete: "cascade"}),
    contactId: uuid("contact_id").references(() => contacts.id, {onDelete: "set null"}),
    name: text("name").notNull(),
    email: text("email").notNull(),
    whatsappNumber: text("whatsapp_number"),
    organisation: text("organisation"),
    locale: varchar("locale", {length: 10}).default("en").notNull(),
    status: guestRegistrationStatusEnum("status").default("registered").notNull(),
    marketingConsentAt: timestamp("marketing_consent_at", {withTimezone: true}),
    cancelTokenDigest: text("cancel_token_digest").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    checkedInAt: timestamp("checked_in_at", {withTimezone: true}),
    cancelledAt: timestamp("cancelled_at", {withTimezone: true}),
    createdAt: createdAt("created_at"),
    updatedAt: updatedAt("updated_at"),
  },
  (table) => [
    uniqueIndex("event_guest_registrations_event_email_unique").on(table.eventId, table.email),
    uniqueIndex("event_guest_registrations_idempotency_unique").on(table.idempotencyKey),
    index("event_guest_registrations_event_status_idx").on(table.eventId, table.status),
  ],
);

/**
 * Programme C-7. "Approved" stops being an environment variable and becomes
 * a row a named admin approved on a date. `status` defaults to 'pending', so
 * an unseeded or half-migrated registry can send nothing (S-14).
 *
 * Declared here, after eventGuestRegistrations, and never between
 * campaignRecipients and `export const events`: the slice
 * tests/unit/campaign-recipient-lease-schema.test.ts reads is delimited by
 * exactly those two markers, so a table declared inside it would silently
 * widen what that test believes it is asserting.
 */
export const whatsappTemplates = pgTable("whatsapp_templates", {
  key: text("key").primaryKey(),
  elementName: text("element_name").notNull(),
  languageCode: text("language_code").notNull(),
  category: text("category").default("utility").notNull(),
  variables: text("variables").array().default(sql`'{}'::text[]`).notNull(),
  previews: jsonb("previews").$type<Record<string, string>>().default({}).notNull(),
  status: text("status").default("pending").notNull(),
  approvedAt: timestamp("approved_at", {withTimezone: true}),
  reviewedByProfileId: text("reviewed_by_profile_id").references(() => profiles.id, {onDelete: "set null"}),
  rejectionReason: text("rejection_reason"),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, (table) => [
  uniqueIndex("whatsapp_templates_element_language_unique").on(table.elementName, table.languageCode),
  check("whatsapp_templates_status_check", sql`${table.status} IN ('pending', 'approved', 'rejected', 'disabled')`),
  check("whatsapp_templates_category_check", sql`${table.category} IN ('marketing', 'utility', 'authentication')`),
  // An approval with no date is an approval nobody can audit, and the audit is
  // the whole point of moving the allowlist out of an environment variable.
  check("whatsapp_templates_approved_at_check", sql`${table.status} <> 'approved' OR ${table.approvedAt} IS NOT NULL`),
]);
export type WhatsAppTemplateStatus = "pending" | "approved" | "rejected" | "disabled";
export type WhatsAppTemplateCategory = "marketing" | "utility" | "authentication";

/**
 * The marker that makes "this database is disposable" checkable rather than
 * asserted. Planted once at provisioning time; read by assertSeedSentinel
 * (see scripts/lib/acceptance-guard.ts) before any fixture seed is allowed to
 * run. Production never receives one, because nobody would plant it there.
 *
 * The boolean primary key plus the check constraint below permits exactly one
 * row: a second insert collides on the key rather than relying on convention.
 */
export const acceptanceSentinel = pgTable(
  "acceptance_sentinel",
  {
    id: boolean("id").primaryKey().default(true),
    designatedAt: createdAt("designated_at"),
    designatedBy: text("designated_by").notNull(),
    note: text("note"),
  },
  (table) => [
    check("acceptance_sentinel_single_row_check", sql`${table.id}`),
  ],
);

export const aiopsMonthlyMetrics = pgMaterializedView(
  "aiops_monthly_metrics",
  {
    monthStart: date("month_start").notNull(),
    isPartialMonth: boolean("is_partial_month").notNull(),
    conversationCount: integer("conversation_count").notNull(),
    terminalConversationCount: integer("terminal_conversation_count").notNull(),
    resolvedConversationCount: integer("resolved_conversation_count").notNull(),
    escalatedConversationCount: integer("escalated_conversation_count").notNull(),
    failedConversationCount: integer("failed_conversation_count").notNull(),
    agentResolvedRate: numeric("agent_resolved_rate", {precision: 7, scale: 6}),
    escalationRate: numeric("escalation_rate", {precision: 7, scale: 6}),
    failureRate: numeric("failure_rate", {precision: 7, scale: 6}),
    medianFirstResponseMs: integer("median_first_response_ms"),
    firstResponseSampleCount: integer("first_response_sample_count").notNull(),
    csatAverage: numeric("csat_average", {precision: 4, scale: 2}),
    csatResponseCount: integer("csat_response_count").notNull(),
    staffHoursSaved: numeric("staff_hours_saved", {precision: 12, scale: 2}).notNull(),
    llmCostUsd: numeric("llm_cost_usd", {precision: 12, scale: 6}).notNull(),
    renewalDueCount: integer("renewal_due_count").notNull(),
    renewalPaidCount: integer("renewal_paid_count").notNull(),
    renewalRate: numeric("renewal_rate", {precision: 7, scale: 6}),
    firstYearRenewalDueCount: integer("first_year_renewal_due_count").notNull(),
    firstYearRenewalPaidCount: integer("first_year_renewal_paid_count").notNull(),
    firstYearRenewalRate: numeric("first_year_renewal_rate", {precision: 7, scale: 6}),
    refreshedAt: timestamp("refreshed_at", {withTimezone: true}).notNull(),
  },
).as(sql`
  WITH settings AS (
    SELECT
      date_trunc('month', timezone('Asia/Hong_Kong', now()))::date
        AS current_month,
      now() AS refreshed_at
  ),
  months AS (
    SELECT
      generated.month_start::date AS month_start,
      generated.month_start::date = settings.current_month AS is_partial_month,
      generated.month_start::timestamp AT TIME ZONE 'Asia/Hong_Kong' AS month_from,
      (generated.month_start + interval '1 month')::timestamp
        AT TIME ZONE 'Asia/Hong_Kong' AS month_to,
      settings.refreshed_at
    FROM settings
    CROSS JOIN LATERAL generate_series(
      settings.current_month - interval '11 months',
      settings.current_month,
      interval '1 month'
    ) AS generated(month_start)
  ),
  month_conversations AS (
    SELECT months.month_start, months.month_to, conversations.id
    FROM months
    INNER JOIN conversations
      ON conversations.agent_kind = 'concierge'
     AND conversations.handling = 'bot'
     AND conversations.created_at >= months.month_from
     AND conversations.created_at < months.month_to
  ),
  latest_terminal AS (
    SELECT DISTINCT ON (month_conversations.month_start, agent_runs.conversation_id)
      month_conversations.month_start,
      agent_runs.conversation_id,
      agent_runs.status
    FROM month_conversations
    INNER JOIN agent_runs
      ON agent_runs.conversation_id = month_conversations.id
     AND agent_runs.agent = 'concierge'
     AND agent_runs.status IN ('completed', 'escalated', 'failed')
     AND agent_runs.completed_at IS NOT NULL
     AND agent_runs.completed_at < month_conversations.month_to
    ORDER BY month_conversations.month_start, agent_runs.conversation_id,
      agent_runs.completed_at DESC, agent_runs.created_at DESC,
      agent_runs.id DESC
  ),
  first_user AS (
    SELECT DISTINCT ON (month_conversations.month_start, messages.conversation_id)
      month_conversations.month_start,
      messages.conversation_id,
      messages.created_at,
      messages.id
    FROM month_conversations
    INNER JOIN messages ON messages.conversation_id = month_conversations.id
    WHERE messages.role = 'user'
    ORDER BY month_conversations.month_start, messages.conversation_id,
      messages.created_at, messages.id
  ),
  first_response AS (
    SELECT
      first_user.month_start,
      first_user.conversation_id,
      floor(extract(epoch FROM (
        min(messages.created_at) - first_user.created_at
      )) * 1000)::integer AS latency_ms
    FROM first_user
    INNER JOIN messages
      ON messages.conversation_id = first_user.conversation_id
     AND messages.role = 'assistant'
     AND messages.created_at >= first_user.created_at
    GROUP BY first_user.month_start, first_user.conversation_id,
      first_user.created_at
    HAVING min(messages.created_at) >= first_user.created_at
  ),
  conversation_aggregates AS (
    SELECT
      months.month_start,
      count(DISTINCT month_conversations.id)::integer AS conversation_count,
      count(DISTINCT latest_terminal.conversation_id)::integer
        AS terminal_conversation_count,
      count(DISTINCT latest_terminal.conversation_id)
        FILTER (WHERE latest_terminal.status = 'completed')::integer
        AS resolved_conversation_count,
      count(DISTINCT latest_terminal.conversation_id)
        FILTER (WHERE latest_terminal.status = 'escalated')::integer
        AS escalated_conversation_count,
      count(DISTINCT latest_terminal.conversation_id)
        FILTER (WHERE latest_terminal.status = 'failed')::integer
        AS failed_conversation_count
    FROM months
    LEFT JOIN month_conversations
      ON month_conversations.month_start = months.month_start
    LEFT JOIN latest_terminal
      ON latest_terminal.month_start = months.month_start
     AND latest_terminal.conversation_id = month_conversations.id
    GROUP BY months.month_start
  ),
  response_aggregates AS (
    SELECT
      months.month_start,
      percentile_disc(0.5) WITHIN GROUP (ORDER BY first_response.latency_ms)
        FILTER (WHERE first_response.latency_ms >= 0)::integer
        AS median_first_response_ms,
      count(first_response.latency_ms)
        FILTER (WHERE first_response.latency_ms >= 0)::integer
        AS first_response_sample_count
    FROM months
    LEFT JOIN first_response ON first_response.month_start = months.month_start
    GROUP BY months.month_start
  ),
  cost_aggregates AS (
    SELECT
      months.month_start,
      coalesce(sum(agent_runs.cost_usd), 0)::numeric(12, 6) AS llm_cost_usd
    FROM months
    LEFT JOIN agent_runs
      ON agent_runs.started_at >= months.month_from
     AND agent_runs.started_at < months.month_to
    GROUP BY months.month_start
  ),
  csat_aggregates AS (
    SELECT
      months.month_start,
      avg(agent_runs.csat_score)::numeric(4, 2) AS csat_average,
      count(agent_runs.csat_score)::integer AS csat_response_count
    FROM months
    LEFT JOIN agent_runs
      ON agent_runs.agent = 'concierge'
     AND agent_runs.status IN ('completed', 'escalated', 'failed')
     AND agent_runs.csat_score IS NOT NULL
     AND agent_runs.completed_at >= months.month_from
     AND agent_runs.completed_at < months.month_to
    GROUP BY months.month_start
  ),
  renewal_per_membership AS (
    SELECT
      months.month_start,
      engagement_events.metadata ->> 'membershipId' AS membership_id,
      bool_or(engagement_events.type = 'renewal_paid') AS paid,
      bool_or(
        jsonb_typeof(engagement_events.metadata -> 'renewalOrdinal') = 'number'
        AND engagement_events.metadata -> 'renewalOrdinal' = '1'::jsonb
      ) AS first_year_due,
      bool_or(
        engagement_events.type = 'renewal_paid'
        AND jsonb_typeof(engagement_events.metadata -> 'renewalOrdinal') = 'number'
        AND engagement_events.metadata -> 'renewalOrdinal' = '1'::jsonb
      ) AS first_year_paid
    FROM months
    INNER JOIN engagement_events
      ON engagement_events.occurred_at >= months.month_from
     AND engagement_events.occurred_at < months.month_to
     AND engagement_events.type IN ('renewal_paid', 'renewal_failed')
    INNER JOIN memberships
      ON memberships.id::text =
        engagement_events.metadata ->> 'membershipId'
    GROUP BY months.month_start,
      engagement_events.metadata ->> 'membershipId'
  ),
  renewal_aggregates AS (
    SELECT
      months.month_start,
      count(renewal_per_membership.membership_id)::integer
        AS renewal_due_count,
      count(renewal_per_membership.membership_id)
        FILTER (WHERE renewal_per_membership.paid)::integer
        AS renewal_paid_count,
      count(renewal_per_membership.membership_id)
        FILTER (WHERE renewal_per_membership.first_year_due)::integer
        AS first_year_renewal_due_count,
      count(renewal_per_membership.membership_id)
        FILTER (WHERE renewal_per_membership.first_year_paid)::integer
        AS first_year_renewal_paid_count
    FROM months
    LEFT JOIN renewal_per_membership
      ON renewal_per_membership.month_start = months.month_start
    GROUP BY months.month_start
  )
  SELECT
    months.month_start,
    months.is_partial_month,
    conversation_aggregates.conversation_count,
    conversation_aggregates.terminal_conversation_count,
    conversation_aggregates.resolved_conversation_count,
    conversation_aggregates.escalated_conversation_count,
    conversation_aggregates.failed_conversation_count,
    CASE WHEN conversation_aggregates.terminal_conversation_count = 0
      THEN NULL ELSE
      conversation_aggregates.resolved_conversation_count::numeric
        / conversation_aggregates.terminal_conversation_count END
      ::numeric(7, 6) AS agent_resolved_rate,
    CASE WHEN conversation_aggregates.terminal_conversation_count = 0
      THEN NULL ELSE
      conversation_aggregates.escalated_conversation_count::numeric
        / conversation_aggregates.terminal_conversation_count END
      ::numeric(7, 6) AS escalation_rate,
    CASE WHEN conversation_aggregates.terminal_conversation_count = 0
      THEN NULL ELSE
      conversation_aggregates.failed_conversation_count::numeric
        / conversation_aggregates.terminal_conversation_count END
      ::numeric(7, 6) AS failure_rate,
    response_aggregates.median_first_response_ms,
    response_aggregates.first_response_sample_count,
    csat_aggregates.csat_average,
    csat_aggregates.csat_response_count,
    (conversation_aggregates.resolved_conversation_count::numeric / 10)
      ::numeric(12, 2) AS staff_hours_saved,
    cost_aggregates.llm_cost_usd,
    renewal_aggregates.renewal_due_count,
    renewal_aggregates.renewal_paid_count,
    CASE WHEN renewal_aggregates.renewal_due_count = 0
      THEN NULL ELSE
      renewal_aggregates.renewal_paid_count::numeric
        / renewal_aggregates.renewal_due_count END
      ::numeric(7, 6) AS renewal_rate,
    renewal_aggregates.first_year_renewal_due_count,
    renewal_aggregates.first_year_renewal_paid_count,
    CASE WHEN renewal_aggregates.first_year_renewal_due_count = 0
      THEN NULL ELSE
      renewal_aggregates.first_year_renewal_paid_count::numeric
        / renewal_aggregates.first_year_renewal_due_count END
      ::numeric(7, 6) AS first_year_renewal_rate,
    months.refreshed_at
  FROM months
  INNER JOIN conversation_aggregates USING (month_start)
  INNER JOIN response_aggregates USING (month_start)
  INNER JOIN cost_aggregates USING (month_start)
  INNER JOIN csat_aggregates USING (month_start)
  INNER JOIN renewal_aggregates USING (month_start)
  ORDER BY months.month_start
`);

export type Profile = typeof profiles.$inferSelect;
export type Company = typeof companies.$inferSelect;
export type CompanyMember = typeof companyMembers.$inferSelect;
export type SeatInvitation = typeof seatInvitations.$inferSelect;
export type MembershipPlan = typeof membershipPlans.$inferSelect;
export type MembershipApplication = typeof membershipApplications.$inferSelect;
export type Membership = typeof memberships.$inferSelect;
export type BillingAttempt = typeof billingAttempts.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type AuditEvent = typeof auditEvents.$inferSelect;
export type EngagementEvent = typeof engagementEvents.$inferSelect;
export type EngagementScore = typeof engagementScores.$inferSelect;
export type MemberNote = typeof memberNotes.$inferSelect;
export type JourneyState = typeof journeyState.$inferSelect;
export type EmailLog = typeof emailLog.$inferSelect;
export type WhatsappLog = typeof whatsappLog.$inferSelect;
export type MessageSuppression = typeof messageSuppressions.$inferSelect;
export type KnowledgeDocument = typeof kbDocuments.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type AgentRun = typeof agentRuns.$inferSelect;
export type StaffTask = typeof staffTasks.$inferSelect;
export type SavedSegment = typeof savedSegments.$inferSelect;
export type Campaign = typeof campaigns.$inferSelect;
export type CampaignRecipient = typeof campaignRecipients.$inferSelect;
export type Event = typeof events.$inferSelect;
export type EventRegistration = typeof eventRegistrations.$inferSelect;
export type Approval = typeof approvals.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type SiteAnnouncement = typeof siteAnnouncements.$inferSelect;
export type PageCopyRow = typeof pageCopy.$inferSelect;
export type MediaRow = typeof media.$inferSelect;
export type Partner = typeof partners.$inferSelect;
export type NewPartner = typeof partners.$inferInsert;
export type ShowcaseListing = typeof showcaseListings.$inferSelect;
export type NewShowcaseListing = typeof showcaseListings.$inferInsert;
export type Cohort = typeof cohorts.$inferSelect;
export type NewCohort = typeof cohorts.$inferInsert;
export type CohortApplication = typeof cohortApplications.$inferSelect;
export type NewCohortApplication = typeof cohortApplications.$inferInsert;
export type LandingPartner = typeof landingPartners.$inferSelect;
export type NewLandingPartner = typeof landingPartners.$inferInsert;
export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type Contact = typeof contacts.$inferSelect;
export type NewContact = typeof contacts.$inferInsert;
export type AcceptanceSentinel = typeof acceptanceSentinel.$inferSelect;
export type EventGuestRegistration = typeof eventGuestRegistrations.$inferSelect;
export type NewEventGuestRegistration = typeof eventGuestRegistrations.$inferInsert;
export type EventStatus = (typeof eventStatusEnum.enumValues)[number];
export type EventVisibility = (typeof eventVisibilityEnum.enumValues)[number];
export type EventFormat = (typeof eventFormatEnum.enumValues)[number];
export type RegistrationMode = (typeof registrationModeEnum.enumValues)[number];
export type GuestRegistrationStatus = (typeof guestRegistrationStatusEnum.enumValues)[number];
export type PublicProfileStatus = (typeof publicProfileStatusEnum.enumValues)[number];


/** T17: one atomic 5/15-minute bucket per server-keyed digest and public operation. */
export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  scope: text("scope").notNull(),
  keyHash: text("key_hash").notNull(),
  windowStartedAt: timestamp("window_started_at", {withTimezone: true}).notNull(),
  expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
  count: integer("count").notNull(),
}, (table) => [
  primaryKey({columns: [table.scope, table.keyHash]}),
  index("rate_limit_buckets_expiry_idx").on(table.expiresAt),
  check("rate_limit_buckets_scope_check", sql`${table.scope} IN ('guest-rsvp','ticket-checkout','auth-send-ip','auth-send-email','auth-credential-ip')`),
  check("rate_limit_buckets_hash_check", sql`${table.keyHash} ~ '^[a-f0-9]{64}$'`),
  check("rate_limit_buckets_window_check", sql`${table.expiresAt} > ${table.windowStartedAt}`),
  check("rate_limit_buckets_count_check", sql`${table.count} BETWEEN 1 AND 20`),
]);

/** Private materialized export; download authorization/expiry is checked before returning bytes. */
export const adminBatchExportArtifacts = pgTable("admin_batch_export_artifacts", {
  batchId: uuid("batch_id").primaryKey().references(() => adminBatches.id, {onDelete: "restrict"}),
  csv: text("csv").notNull(),
  rowCount: integer("row_count").notNull(),
  createdAt: createdAt("created_at"),
  expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
}, table => [index("admin_batch_export_artifacts_expiry_idx").on(table.expiresAt), check("admin_batch_export_artifacts_bounds", sql`${table.rowCount} BETWEEN 1 AND 5000 AND octet_length(${table.csv}) <= 10485760`)]);

/** Current verified worker poll observation. Job ownership/idempotency stays in jobs. */
export const jobHealth = pgTable("job_health", {
 jobKey:text("job_key").primaryKey(),workerRevision:text("worker_revision").notNull(),webRevision:text("web_revision"),pollId:uuid("poll_id").notNull(),
 lastStartedAt:timestamp("last_started_at",{withTimezone:true}).notNull(),lastFinishedAt:timestamp("last_finished_at",{withTimezone:true}),lastSucceededAt:timestamp("last_succeeded_at",{withTimezone:true}),
 outcome:text("outcome").$type<"processing"|"completed"|"disabled"|"failed"|"uncertain">().notNull(),elapsedMs:integer("elapsed_ms"),errorCode:text("error_code"),counts:jsonb("counts").$type<Record<string,number>>().default({}).notNull(),
},table=>[
 check("job_health_registered_key",sql`${table.jobKey} IN (${sql.raw(HEALTH_JOB_KEYS.map(key=>"'"+key+"'").join(","))})`),
 check("job_health_revision",sql`${table.workerRevision} ~ '^[a-f0-9]{40}$' AND (${table.webRevision} IS NULL OR ${table.webRevision} ~ '^[a-f0-9]{40}$')`),
 check("job_health_outcome",sql`${table.outcome} IN ('processing','completed','disabled','failed','uncertain')`),
 check("job_health_elapsed",sql`${table.elapsedMs} IS NULL OR ${table.elapsedMs}>=0`),
 check("job_health_counts",sql`jsonb_typeof(${table.counts})='object' AND octet_length(${table.counts}::text)<=2048`),
]);

/** Shared admission lock and conservative liability ledger; retained on application rollback. */
export const aiBudgetControl = pgTable("ai_budget_control", {
 id: boolean("id").default(true).primaryKey(), halted: boolean("halted").default(false).notNull(),
 reasonCode: text("reason_code"), updatedAt: updatedAt("updated_at"),
}, t => [check("ai_budget_control_id_check", sql`${t.id}`)]);
export const aiBudgetReservations = pgTable("ai_budget_reservations", {
 id: uuid("id").defaultRandom().primaryKey(), runKey: uuid("run_key").notNull().unique(), scope: text("scope").notNull(),
 maxMicrousd: bigint("max_microusd", {mode:"bigint"}).notNull(), chargedMicrousd: bigint("charged_microusd", {mode:"bigint"}).notNull(),
 actualMicrousd: bigint("actual_microusd", {mode:"bigint"}), usageState: text("usage_state").default("held").notNull(),
 pricingVersion: text("pricing_version").notNull(), expiresAt: timestamp("expires_at",{withTimezone:true}).notNull(),
 acceptedAt: timestamp("accepted_at",{withTimezone:true}), dispatchedAt: timestamp("dispatched_at",{withTimezone:true}), providerRequestId: text("provider_request_id"),
 createdAt: createdAt("created_at"), updatedAt: updatedAt("updated_at"),
}, t => [
 index("ai_budget_created_idx").on(t.createdAt),
 index("ai_budget_unresolved_idx").on(t.usageState).where(sql`${t.usageState} IN ('held','unknown')`),
 check("ai_budget_reservations_scope_check", sql`${t.scope} IN ('concierge','writer','application','support','renewal','board','content','evaluation','embedding','judge')`),
 check("ai_budget_reservations_max_microusd_check", sql`${t.maxMicrousd} >= 0 AND ${t.maxMicrousd} <= 9007199254740991`),
 check("ai_budget_reservations_charged_microusd_check", sql`${t.chargedMicrousd} >= 0 AND ${t.chargedMicrousd} <= 9007199254740991`),
 check("ai_budget_reservations_actual_microusd_check", sql`${t.actualMicrousd} >= 0 AND ${t.actualMicrousd} <= 9007199254740991`),
 check("ai_budget_reservations_usage_state_check", sql`${t.usageState} IN ('held','unknown','known','released')`),
 check("ai_budget_reservations_provider_request_id_check", sql`${t.providerRequestId} IS NULL OR ${t.providerRequestId} ~ '^[A-Za-z0-9_.:-]{1,200}$'`),
 check("ai_budget_reservations_check", sql`${t.expiresAt} > ${t.createdAt}`),
 check("ai_budget_reservations_check1", sql`(${t.usageState} = 'known' AND ${t.actualMicrousd} IS NOT NULL AND ${t.chargedMicrousd} = ${t.actualMicrousd}) OR (${t.usageState} IN ('held','unknown') AND ${t.actualMicrousd} IS NULL AND ${t.chargedMicrousd} = ${t.maxMicrousd}) OR (${t.usageState} = 'released' AND ${t.actualMicrousd} IS NULL AND ${t.chargedMicrousd} = 0 AND ${t.dispatchedAt} IS NULL)`),
]);

export const aiBudgetProviderReceipts = pgTable("ai_budget_provider_receipts", {
 reservationId: uuid("reservation_id").notNull().references(()=>aiBudgetReservations.id),
 providerRequestId: text("provider_request_id").notNull(), observedAt: timestamp("observed_at",{withTimezone:true}).notNull(),
},t=>[
 primaryKey({columns:[t.reservationId,t.providerRequestId]}),
 check("ai_budget_provider_receipts_provider_request_id_check", sql`${t.providerRequestId} ~ '^[A-Za-z0-9_.:-]{1,200}$'`),
]);

// T08: durable review evidence, independent of approval/send business effects.
export const aiReviewDrafts = pgTable("ai_review_drafts", {
 id: uuid("id").defaultRandom().primaryKey(), version: integer("version").notNull().default(1),
 kind: text("kind").notNull(), caseId: text("case_id").notNull(), locale: text("locale").notNull(), factsHash: text("facts_hash").notNull(),
 ownerProfileId: text("owner_profile_id").references(() => profiles.id,{onDelete:"restrict"}), dueAt: timestamp("due_at",{withTimezone:true}),
 sourceRefs: jsonb("source_refs").notNull(), claims: jsonb("claims").notNull(), body: text("body").notNull(), renderedBody: text("rendered_body").notNull(),
 state: text("state").notNull(), violations: jsonb("violations").notNull(), modelRoute: text("model_route").notNull(), promptVersion: text("prompt_version").notNull(),
 runId: uuid("run_id").notNull().references(() => agentRuns.id,{onDelete:"restrict"}),
 approvedBy: text("approved_by").references(() => profiles.id,{onDelete:"restrict"}), approvedAt: timestamp("approved_at",{withTimezone:true}), approvedVersion: integer("approved_version"),
 createdAt: createdAt("created_at"), updatedAt: updatedAt("updated_at"),
}, table => [index("ai_review_drafts_queue").on(table.state,table.updatedAt.desc(),table.id),index("ai_review_drafts_case").on(table.kind,table.caseId,table.createdAt.desc()),index("ai_review_drafts_owner_queue").on(table.ownerProfileId,table.state,table.updatedAt.desc(),table.id),
 check("ai_review_drafts_version_check", sql`${table.version}>0`),
 check("ai_review_drafts_kind_check", sql`${table.kind} IN ('application','support','renewal','board','content')`),
 check("ai_review_drafts_case_id_check", sql`length(${table.caseId}) BETWEEN 1 AND 255`),
 check("ai_review_drafts_locale_check", sql`${table.locale} IN ('en','zh-HK')`),
 check("ai_review_drafts_facts_hash_check", sql`${table.factsHash} ~ '^[a-f0-9]{64}$'`),
 check("ai_review_drafts_source_refs_check", sql`jsonb_typeof(${table.sourceRefs})='array'`),
 check("ai_review_drafts_claims_check", sql`jsonb_typeof(${table.claims})='array'`),
 check("ai_review_drafts_body_check", sql`length(${table.body}) BETWEEN 1 AND 20000`),
 check("ai_review_drafts_state_check", sql`${table.state} IN ('proposed','needs_review','approved','rejected','stale')`),
 check("ai_review_drafts_violations_check", sql`jsonb_typeof(${table.violations})='array'`),
 check("ai_review_drafts_model_route_check", sql`length(${table.modelRoute}) BETWEEN 1 AND 120`),
 check("ai_review_drafts_prompt_version_check", sql`length(${table.promptVersion}) BETWEEN 1 AND 80`),
 check("ai_review_drafts_approved", sql`${table.state}<>'approved' OR (${table.approvedBy} IS NOT NULL AND ${table.approvedAt} IS NOT NULL AND ${table.approvedVersion} IS NOT NULL AND ${table.approvedVersion}=${table.version} AND jsonb_array_length(${table.violations})=0)`),
 check("ai_review_drafts_unapproved", sql`${table.state}='approved' OR (${table.approvedBy} IS NULL AND ${table.approvedAt} IS NULL AND ${table.approvedVersion} IS NULL)`),
]);
export const aiDraftRevisions = pgTable("ai_draft_revisions", {
 draftId: uuid("draft_id").notNull().references(() => aiReviewDrafts.id,{onDelete:"restrict"}), version: integer("version").notNull(), snapshot: jsonb("snapshot").notNull(),
 actorProfileId: text("actor_profile_id").notNull().references(() => profiles.id,{onDelete:"restrict"}), createdAt: createdAt("created_at"),
}, table => [primaryKey({columns:[table.draftId,table.version]}),
 check("ai_draft_revisions_version_check", sql`${table.version}>0`),
 check("ai_draft_revisions_snapshot_check", sql`jsonb_typeof(${table.snapshot})='object'`),
]);
export const aiDraftReviews = pgTable("ai_draft_reviews", {
 id: uuid("id").defaultRandom().primaryKey(), draftId: uuid("draft_id").notNull().references(() => aiReviewDrafts.id,{onDelete:"restrict"}),
 expectedVersion: integer("expected_version").notNull(), resultingVersion: integer("resulting_version").notNull(), decision: text("decision").notNull(),
 reviewerProfileId: text("reviewer_profile_id").notNull().references(() => profiles.id,{onDelete:"restrict"}), reason: text("reason"), factsHash: text("facts_hash").notNull(), createdAt: createdAt("created_at"),
}, table => [unique("ai_draft_reviews_draft_id_expected_version_key").on(table.draftId,table.expectedVersion),
 check("ai_draft_reviews_expected_version_check", sql`${table.expectedVersion}>0`),
 check("ai_draft_reviews_resulting_version_check", sql`${table.resultingVersion}=${table.expectedVersion}+1`),
 check("ai_draft_reviews_decision_check", sql`${table.decision} IN ('approve','reject')`),
 check("ai_draft_reviews_reason_check", sql`length(${table.reason})<=1000`),
 check("ai_draft_reviews_facts_hash_check", sql`${table.factsHash} ~ '^[a-f0-9]{64}$'`),
]);
export const aiDraftWork = pgTable("ai_draft_work", {
 runId: uuid("run_id").defaultRandom().primaryKey(), kind: text("kind").notNull(), caseId: text("case_id").notNull(), factsHash: text("facts_hash").notNull(),
 agentVersion: text("agent_version").notNull(), idempotencyKey: text("idempotency_key").notNull(), state: text("state").notNull(), claimToken: uuid("claim_token").notNull(),
 leaseUntil: timestamp("lease_until",{withTimezone:true}).notNull(), requestStartedAt: timestamp("request_started_at",{withTimezone:true}),
 draftId: uuid("draft_id").references(() => aiReviewDrafts.id,{onDelete:"restrict"}), approvalId: uuid("approval_id").references(() => approvals.id,{onDelete:"restrict"}), postId: uuid("post_id").references(() => posts.id,{onDelete:"restrict"}), providerRequestId: text("provider_request_id"), createdAt: createdAt("created_at"), updatedAt: updatedAt("updated_at"),
}, table => [unique("ai_draft_work_scope_key").on(table.kind,table.caseId,table.factsHash,table.agentVersion,table.idempotencyKey),index("ai_draft_work_pending").on(table.state,table.leaseUntil),
 check("ai_draft_work_kind_check", sql`${table.kind} IN ('application','support','renewal','board','content')`),
 check("ai_draft_work_case_id_check", sql`length(${table.caseId}) BETWEEN 1 AND 255`),
 check("ai_draft_work_facts_hash_check", sql`${table.factsHash} ~ '^[a-f0-9]{64}$'`),
 check("ai_draft_work_agent_version_check", sql`length(${table.agentVersion}) BETWEEN 1 AND 120`),
 check("ai_draft_work_idempotency_key_check", sql`length(${table.idempotencyKey}) BETWEEN 1 AND 255`),
 check("ai_draft_work_state_check", sql`${table.state} IN ('claimed','requesting','succeeded','unknown','failed_before_request')`),
 check("ai_draft_work_provider_request_id_check", sql`length(${table.providerRequestId}) BETWEEN 1 AND 255`),
 check("ai_draft_work_effect_state", sql`(${table.state} IN ('claimed','failed_before_request') AND ${table.requestStartedAt} IS NULL AND ${table.draftId} IS NULL AND ${table.approvalId} IS NULL AND ${table.postId} IS NULL) OR (${table.state} IN ('requesting','unknown') AND ${table.requestStartedAt} IS NOT NULL AND ${table.draftId} IS NULL AND ${table.approvalId} IS NULL AND ${table.postId} IS NULL) OR (${table.state}='succeeded' AND ${table.requestStartedAt} IS NOT NULL AND ((${table.draftId} IS NOT NULL AND ${table.approvalId} IS NULL AND ${table.postId} IS NULL) OR (${table.kind}='renewal' AND ${table.draftId} IS NULL AND ${table.approvalId} IS NOT NULL AND ${table.postId} IS NULL) OR (${table.kind}='board' AND ${table.draftId} IS NULL AND ${table.approvalId} IS NULL AND ${table.postId} IS NOT NULL)))`),
]);

// T22-04A: private persistence contracts; member reads use explicit service projection.
export const applicationSupplementRequests = pgTable("application_supplement_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: uuid("application_id").notNull().references(() => membershipApplications.id, {onDelete: "cascade"}),
  version: integer("version").notNull(),
  status: text("status").$type<import("@/lib/membership/supplement-service").StoredSupplement["status"]>().notNull(),
  items: jsonb("items").$type<import("@/lib/membership/supplement-service").StoredSupplement["items"]>().notNull(),
  dueAt: text("due_at"),
  createdBy: text("created_by").notNull(),
  publishedAt: text("published_at"),
  closedAt: text("closed_at"),
  staffContext: text("staff_context"),
  replacesRequestId: uuid("replaces_request_id").references((): AnyPgColumn => applicationSupplementRequests.id),
  cancellationReason: text("cancellation_reason"),
}, t => [
  uniqueIndex("application_supplement_one_open").on(t.applicationId).where(sql`${t.status} IN ('published', 'responded')`),
  check("application_supplement_status", sql`${t.status} IN ('draft','published','responded','closed','cancelled')`),
  check("application_supplement_version", sql`${t.version} > 0`),
  check("application_supplement_items", sql`jsonb_typeof(${t.items}) = 'array' AND jsonb_array_length(${t.items}) BETWEEN 1 AND 10`),
  check("application_supplement_publication", sql`${t.status} NOT IN ('published','responded','closed') OR ${t.publishedAt} IS NOT NULL`),
]);
export const applicationSupplementResponses = pgTable("application_supplement_responses", {
  id: uuid("id").defaultRandom().primaryKey(),
  requestId: uuid("request_id").notNull().references(() => applicationSupplementRequests.id, {onDelete: "cascade"}),
  requestVersion: integer("request_version").notNull(),
  applicantUserId: text("applicant_user_id").notNull().references(() => profiles.id, {onDelete: "cascade"}),
  answers: jsonb("answers").$type<import("@/lib/membership/supplement-service").SupplementState["responses"][number]["answers"]>().notNull(),
  submittedAt: text("submitted_at").notNull(),
  operationId: uuid("operation_id").notNull(),
}, t => [
  uniqueIndex("application_supplement_response_operation").on(t.applicantUserId,t.operationId),
  uniqueIndex("application_supplement_response_version").on(t.requestId,t.requestVersion),
  check("application_supplement_response_version_positive", sql`${t.requestVersion} > 0`),
  check("application_supplement_answers", sql`jsonb_typeof(${t.answers}) = 'array' AND jsonb_array_length(${t.answers}) <= 10`),
]);
export const applicationSupplementReceipts = pgTable("application_supplement_receipts", {
  actor: text("actor").notNull(),
  operationRequestId: uuid("operation_request_id").notNull(),
  applicationId: uuid("application_id").notNull().references(() => membershipApplications.id, {onDelete: "cascade"}),
  requestId: uuid("request_id").notNull().references(() => applicationSupplementRequests.id, {onDelete: "cascade"}),
  kind: text("kind").$type<import("@/lib/membership/supplement-service").SupplementState["receipts"][number]["kind"]>().notNull(),
  payloadHash: text("payload_hash").notNull(),
  result: jsonb("result").$type<import("@/lib/membership/supplement-service").SupplementState["receipts"][number]["result"]>().notNull(),
}, t => [
  primaryKey({columns: [t.actor,t.operationRequestId]}),
  check("application_supplement_receipt_kind", sql`${t.kind} IN ('create','publish','respond','close','cancel')`),
]);

/**
 * R3 member actions (docs/superpowers/plans/2026-12-07-r3-member-actions-and-outcomes.md).
 * One row per prepared action. Only the member's own session moves it past
 * `prepared`; the receipt is what a lost response recovers from.
 */
export const memberActionIntents = pgTable("member_action_intents", {
  id: uuid("id").primaryKey(),
  profileId: text("profile_id").notNull().references(() => profiles.id, {onDelete: "cascade"}),
  companyId: uuid("company_id").references(() => companies.id, {onDelete: "cascade"}),
  kind: text("kind").$type<import("@/lib/member-actions/types").MemberActionKind>().notNull(),
  targetId: text("target_id"),
  payload: jsonb("payload").$type<unknown>().notNull(),
  payloadHash: text("payload_hash").notNull(),
  sourceVersion: integer("source_version"),
  origin: text("origin").$type<import("@/lib/member-actions/types").MemberActionOrigin>().notNull(),
  conversationId: uuid("conversation_id"),
  status: text("status").$type<import("@/lib/member-actions/types").MemberActionStatus>().notNull(),
  failureCode: text("failure_code"),
  expiresAt: timestamp("expires_at", {withTimezone: true}).notNull(),
  commitRequestId: uuid("commit_request_id"),
  receipt: jsonb("receipt").$type<import("@/lib/member-actions/types").MemberActionReceipt>(),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, t => [
  uniqueIndex("member_action_intents_commit_request").on(t.profileId, t.commitRequestId),
  index("member_action_intents_profile_created_idx").on(t.profileId, t.createdAt),
  check("member_action_intents_kind", sql`${t.kind} IN ('supplement_response','support_request','save_outcome')`),
  check("member_action_intents_origin", sql`${t.origin} IN ('portal','concierge')`),
  check("member_action_intents_status", sql`${t.status} IN ('prepared','committing','committed','cancelled','failed')`),
  check("member_action_intents_claim", sql`${t.status} IN ('prepared','cancelled') OR ${t.commitRequestId} IS NOT NULL`),
  check("member_action_intents_receipt", sql`${t.status} <> 'committed' OR ${t.receipt} IS NOT NULL`),
]);

// Saved merchant outcomes (R3, T22-12A). A personal row has no company_id and
// belongs to its creator alone; a company row is shared with whoever currently
// manages that company. Status is derived from the actions by the service.
export const memberOutcomes = pgTable("member_outcomes", {
  id: uuid("id").primaryKey(),
  createdBy: text("created_by").notNull().references(() => profiles.id, {onDelete: "cascade"}),
  companyId: uuid("company_id").references(() => companies.id, {onDelete: "cascade"}),
  requestId: uuid("request_id").notNull(),
  title: text("title").notNull(),
  brief: text("brief").notNull().default(""),
  actions: jsonb("actions").$type<readonly import("@/lib/member-outcomes/types").OutcomeAction[]>().notNull(),
  assumptions: jsonb("assumptions").$type<readonly string[]>().notNull().default([]),
  status: text("status").$type<import("@/lib/member-outcomes/types").OutcomeStatus>().notNull(),
  version: integer("version").notNull().default(1),
  createdAt: createdAt("created_at"),
  updatedAt: updatedAt("updated_at"),
}, t => [
  // A retried save lands on this index instead of creating a second plan.
  uniqueIndex("member_outcomes_creator_request").on(t.createdBy, t.requestId),
  index("member_outcomes_creator_updated_idx").on(t.createdBy, t.updatedAt),
  index("member_outcomes_company_updated_idx").on(t.companyId, t.updatedAt),
  check("member_outcomes_status", sql`${t.status} IN ('saved','in_progress','completed')`),
  check("member_outcomes_version", sql`${t.version} >= 1`),
  check("member_outcomes_actions", sql`jsonb_typeof(${t.actions}) = 'array' AND jsonb_array_length(${t.actions}) BETWEEN 1 AND 3`),
]);
