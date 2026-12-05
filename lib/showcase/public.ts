import type {SoftwareApplication, WithContext} from "schema-dts";

import type {AppLocale} from "@/i18n/routing";
import type {PublicListing, ShowcaseFilters} from "@/lib/showcase/contracts";
import {absoluteUrl, localizedPath} from "@/lib/urls";
import {organizationId} from "@/lib/structured-data";

export function buildShowcaseQuery(filters: ShowcaseFilters): URLSearchParams {
  const query = new URLSearchParams();
  for (const key of ["category", "useCase", "deployment", "language", "worksWith", "q"] as const) {
    const value = filters[key];
    if (value) query.set(key, value);
  }
  return query;
}

/**
 * Typed so the projection can only be rendered through `StructuredData`, which
 * escapes `<` before the JSON reaches `dangerouslySetInnerHTML`.
 */
export function softwareApplicationJsonLd(
  listing: PublicListing,
  locale: AppLocale,
): WithContext<SoftwareApplication> {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: listing.name,
    description: listing.description,
    applicationCategory: listing.category,
    // No `operatingSystem` (deployment options such as "cloud" are not operating systems) and
    // no `softwareAddOn` (a product this listing works with is not its add-on): structured
    // data must not assert relationships the member never stated.
    inLanguage: listing.supportedLanguages,
    featureList: listing.useCases,
    // Listed by WTIA: the showcase page is the association's, the product is the member's.
    publisher: {"@id": organizationId()},
    url: absoluteUrl(localizedPath(locale, `/showcase/${listing.slug}`)),
    ...(listing.logoReference ? {image: absoluteUrl(listing.logoReference)} : {}),
  };
}
