import type {AppLocale} from "@/i18n/routing";
import {localizedPath} from "@/lib/urls";

// Public listing category. posts has kind and author, and no category column.
// An essay shows up here only when a dated-archive article lists this exact
// token. No shipped article does, so the category renders empty without a
// migration. A CMS column would be a later migration and is not required to
// show the empty choice.
export const CHAIRMAN_NOTES_CATEGORY = "chairman-notes" as const;

export type NewsListingCategory = "all" | typeof CHAIRMAN_NOTES_CATEGORY;
export type NewsItemCategory = typeof CHAIRMAN_NOTES_CATEGORY | null;

export function newsListingCategory(value: string | string[] | undefined): NewsListingCategory {
  const raw = Array.isArray(value) ? value[0] ?? "" : value ?? "";
  return raw === CHAIRMAN_NOTES_CATEGORY ? CHAIRMAN_NOTES_CATEGORY : "all";
}

export function listingCategoryFromSources(categories: readonly string[]): NewsItemCategory {
  return categories.includes(CHAIRMAN_NOTES_CATEGORY) ? CHAIRMAN_NOTES_CATEGORY : null;
}

export function newsListHref(locale: AppLocale, page: number, search: string, category: NewsListingCategory): string {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (category === CHAIRMAN_NOTES_CATEGORY) params.set("category", CHAIRMAN_NOTES_CATEGORY);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `${localizedPath(locale, "/news")}${query ? `?${query}` : ""}`;
}

export function filterNewsListing<T extends {readonly searchText: string; readonly listingCategory: NewsItemCategory}>(
  items: readonly T[],
  category: NewsListingCategory,
  search: string,
  locale: AppLocale,
): readonly T[] {
  const categorized = category === "all" ? items : items.filter((item) => item.listingCategory === category);
  if (!search) return categorized;
  const needle = search.toLocaleLowerCase(locale);
  return categorized.filter((item) => item.searchText.toLocaleLowerCase(locale).includes(needle));
}
