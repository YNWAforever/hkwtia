import {z} from "zod";

import type {AppLocale} from "@/i18n/routing";
import type {ShowcaseListing, ShowcaseListingStatus} from "@/lib/db/server-schema";
import {hasUrlObfuscation} from "@/lib/media/url";

const optionalHttpsUrl = z.string().trim().url().refine(
  (value) => URL.canParse(value) && new URL(value).protocol === "https:",
  {message: "HTTPS_URL_REQUIRED"},
).nullable().optional().transform((value) => value || null);

/**
 * Logo references are resolved with `absoluteUrl`, which accepts any absolute
 * scheme. Allow only a site-relative path or an explicit HTTPS URL so a stored
 * reference can never resolve to `javascript:` or a protocol-relative host.
 *
 * This value reaches only the schema.org `image` field, which a crawler
 * fetches and we never do, so a remote HTTPS host stays legitimate here — a
 * registry entry meant for rendering is held to the stricter own-origin rule
 * in `lib/media/url.ts` instead.
 *
 * The obfuscation check is load-bearing rather than defensive: without it
 * `"/\\evil.example.com/x.png"` and a tab-separated `"/<TAB>/evil.example.com/x.png"`
 * both pass the `/` prefix test and then resolve to a foreign host.
 */
function isSafeLogoReference(value: string): boolean {
  if (hasUrlObfuscation(value)) return false;
  if (value.startsWith("/")) return !value.startsWith("//");
  try {
    const url = new URL(value);
    // Userinfo is rejected so a stored value cannot read as our own domain
    // (`https://hkwtia.org@evil.example.com/logo.png`) while resolving elsewhere.
    if (url.username || url.password) return false;
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

const optionalLogoReference = z.string().trim().max(500).nullable().optional()
  .transform((value) => value?.trim() || null)
  .refine(
    (value) => value === null || isSafeLogoReference(value),
    {message: "LOGO_REFERENCE_INVALID"},
  );

const facet = z.string().trim().min(1).max(64);
const facetList = z.array(facet).max(20);

export const showcaseFilterLimits = {category: 64, useCase: 64, deployment: 64, language: 32, worksWith: 64, q: 120} as const;

export const showcaseFilterSchema = z.object({
  category: z.string().trim().max(showcaseFilterLimits.category).optional(),
  useCase: z.string().trim().max(showcaseFilterLimits.useCase).optional(),
  deployment: z.string().trim().max(showcaseFilterLimits.deployment).optional(),
  language: z.string().trim().max(showcaseFilterLimits.language).optional(),
  worksWith: z.string().trim().max(showcaseFilterLimits.worksWith).optional(),
  q: z.string().trim().max(showcaseFilterLimits.q).optional(),
}).transform((value) => Object.fromEntries(
  Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== ""),
) as ShowcaseFilters);

export type ShowcaseFilters = Readonly<{
  category?: string;
  useCase?: string;
  deployment?: string;
  language?: string;
  worksWith?: string;
  q?: string;
}>;

function firstValue(value: unknown): string | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === "string" ? candidate : undefined;
}

export function readShowcaseSearch(input: Readonly<Record<string, unknown>>) {
  const values: Partial<Record<keyof ShowcaseFilters, string>> = {};
  let shortened = false;
  for (const field of Object.keys(showcaseFilterLimits) as (keyof ShowcaseFilters)[]) {
    const text = firstValue(input[field])?.trim();
    if (!text) continue;
    const limit = showcaseFilterLimits[field];
    if (text.length > limit) shortened = true;
    values[field] = text.slice(0, limit);
  }
  return {filters: showcaseFilterSchema.parse(values), shortened};
}

export function parseShowcaseFilters(input: Readonly<Record<string, unknown>>): ShowcaseFilters {
  return readShowcaseSearch(input).filters;
}

export const listingInputSchema = z.object({
  slug: z.string().trim().min(2).max(96).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  nameEn: z.string().trim().min(1).max(160),
  nameZhHk: z.string().trim().min(1).max(160),
  taglineEn: z.string().trim().min(1).max(240),
  taglineZhHk: z.string().trim().min(1).max(240),
  descriptionEn: z.string().trim().min(1).max(2_000),
  descriptionZhHk: z.string().trim().min(1).max(2_000),
  category: facet,
  useCases: facetList,
  deploymentOptions: facetList,
  supportedLanguages: facetList,
  worksWith: facetList,
  videoUrl: optionalHttpsUrl,
  caseStudyUrl: optionalHttpsUrl,
  caseStudySummaryEn: z.string().trim().max(2_000).nullable().optional().transform((value) => value?.trim() || null),
  caseStudySummaryZhHk: z.string().trim().max(2_000).nullable().optional().transform((value) => value?.trim() || null),
  logoReference: optionalLogoReference,
});

export const listingDraftSchema = listingInputSchema.extend({
  slug: z.union([z.literal(""), listingInputSchema.shape.slug]), category: z.string().trim().max(64),
  nameEn: z.string().trim().max(160), nameZhHk: z.string().trim().max(160),
  taglineEn: z.string().trim().max(240), taglineZhHk: z.string().trim().max(240),
  descriptionEn: z.string().trim().max(2000), descriptionZhHk: z.string().trim().max(2000),
});

export type ListingInput = z.infer<typeof listingInputSchema>;

const transitions: Record<ShowcaseListingStatus, readonly ShowcaseListingStatus[]> = {
  draft: ["draft", "pending_review"],
  pending_review: ["pending_review", "published", "rejected"],
  published: ["published", "pending_review"],
  rejected: ["rejected", "pending_review", "draft"],
};

export function transitionListingStatus(
  current: ShowcaseListingStatus,
  next: ShowcaseListingStatus,
): boolean {
  return transitions[current].includes(next);
}

type PublicSource = Pick<
  ShowcaseListing,
  | "slug" | "status" | "premium" | "goneGlobal" | "views" | "memberSince"
  | "nameEn" | "nameZhHk" | "taglineEn" | "taglineZhHk"
  | "descriptionEn" | "descriptionZhHk" | "category" | "useCases"
  | "deploymentOptions" | "supportedLanguages" | "worksWith" | "videoUrl"
  | "caseStudyUrl" | "caseStudySummaryEn" | "caseStudySummaryZhHk" | "logoReference"
> & PublicLogoJoin & Record<string, unknown>;

/**
 * Columns a public read joins in from the media registry. Optional so a test
 * double or a listing with no registered logo needs no extra shape.
 */
export type PublicLogoJoin = Readonly<{
  logoMediaUrl?: string | null;
  logoMediaAltEn?: string | null;
  logoMediaAltZh?: string | null;
}>;

export type PublicListing = Readonly<{
  slug: string;
  premium: boolean;
  goneGlobal: boolean;
  views: number;
  memberSince: string;
  name: string;
  tagline: string;
  description: string;
  category: string;
  useCases: readonly string[];
  deploymentOptions: readonly string[];
  supportedLanguages: readonly string[];
  worksWith: readonly string[];
  videoUrl: string | null;
  caseStudyUrl: string | null;
  caseStudySummary: string | null;
  /**
   * The free-text member-supplied reference. It reaches the schema.org `image`
   * field and nothing else — `logo` is what the site renders.
   */
  logoReference: string | null;
  /** Resolved from the curated registry, so this is always an own-origin path. */
  logo: Readonly<{url: string; alt: string}> | null;
}>;

export function toPublicListing(row: PublicSource, locale: AppLocale): PublicListing {
  const chinese = locale === "zh-HK";
  return {
    slug: row.slug,
    premium: row.premium,
    goneGlobal: row.goneGlobal,
    views: row.views,
    memberSince: row.createdAt instanceof Date ? row.createdAt.toISOString().slice(0, 10) : String(row.memberSince),
    name: chinese ? row.nameZhHk : row.nameEn,
    tagline: chinese ? row.taglineZhHk : row.taglineEn,
    description: chinese ? row.descriptionZhHk : row.descriptionEn,
    category: row.category,
    useCases: row.useCases,
    deploymentOptions: row.deploymentOptions,
    supportedLanguages: row.supportedLanguages,
    worksWith: row.worksWith,
    videoUrl: row.videoUrl,
    caseStudyUrl: row.caseStudyUrl,
    caseStudySummary: chinese ? row.caseStudySummaryZhHk : row.caseStudySummaryEn,
    logoReference: row.logoReference,
    logo: row.logoMediaUrl
      ? {
        url: row.logoMediaUrl,
        // Both alt columns are NOT NULL, so the company name only covers a
        // partial test double rather than any real row.
        alt: (chinese ? row.logoMediaAltZh : row.logoMediaAltEn)
          ?? (chinese ? row.nameZhHk : row.nameEn),
      }
      : null,
  };
}
