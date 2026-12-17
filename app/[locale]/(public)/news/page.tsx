import type {Metadata} from "next";
import {getTranslations, setRequestLocale} from "next-intl/server";

import {NewsCard} from "@/components/marketing/news-card";
import {NewsQualityPanel} from "@/components/marketing/news-quality-panel";
import {StructuredData} from "@/components/seo/structured-data";
import {HonestDirectoryEmpty} from "@/components/wt/honest-directory-empty";
import {HonestEmpty} from "@/components/wt/honest-empty";
import {PageHero} from "@/components/wt/page-hero";
import {Section} from "@/components/wt/section";
import type {AppLocale} from "@/i18n/routing";
import {listPublishedNews} from "@/lib/db/repos/public-posts";
import {archiveCards, newsPageNumber, newsQuery, paginateNews} from "@/lib/news/archive-catalog";
import {editorialNewsStories} from "@/lib/news/editorial-stories";
import {CHAIRMAN_NOTES_CATEGORY, filterNewsListing, newsListHref, newsListingCategory} from "@/lib/news/listing-category";
import {buildPageMetadata} from "@/lib/metadata";
import {routeBreadcrumbItems} from "@/lib/seo/route-breadcrumbs";
import {buildBreadcrumbData} from "@/lib/structured-data";
import {localizedPath} from "@/lib/urls";

export const dynamic = "force-dynamic";

type Props = {params: Promise<{locale: string}>; searchParams?: Promise<Record<string, string | string[] | undefined>>};

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const {locale} = await params;
  const t = await getTranslations({locale, namespace: "News"});
  return buildPageMetadata({
    locale: locale as AppLocale,
    pathname: "/news",
    title: t("metaTitle"),
    description: t("metaDescription"),
  });
}

export default async function NewsPage({params, searchParams}: Props) {
  const {locale} = await params;
  const query = await searchParams;
  setRequestLocale(locale);
  const [t, common, tRoot] = await Promise.all([
    getTranslations({locale, namespace: "News"}),
    getTranslations({locale, namespace: "Common"}),
    // Unscoped: the breadcrumb label keys are fully qualified (`Navigation.links.*`).
    getTranslations({locale}),
  ]);
  const appLocale = locale as AppLocale;
  const search = newsQuery(query?.q);
  const requestedPage = newsPageNumber(query?.page);
  const category = newsListingCategory(query?.category);
  // Each feed can fail independently. The dated archive still renders if the database read fails.
  const news = await listPublishedNews(appLocale).catch(() => null);
  const unavailable = news === null;
  const cmsSlugs = new Set((news ?? []).map((post) => post.slug));
  // Dated 2026 stories live beside the archive, not inside it. A CMS post with
  // the same slug wins. Neither feed is a chairman's note: that category stays
  // empty until an article carries the exact token.
  const editorial = editorialNewsStories(appLocale).filter((post) => !cmsSlugs.has(post.slug));
  const editorialSlugs = new Set(editorial.map((post) => post.slug));
  const merged = [
    ...(news ?? []).map((post) => ({slug: post.slug, title: post.title, titleLang: undefined, publishedAt: post.publishedAt, author: post.author, searchText: post.title, sourceCategory: null as string | null, listingCategory: null, image: undefined, summary: undefined})),
    ...editorial.map((post) => ({slug: post.slug, title: post.title, titleLang: post.titleLang, publishedAt: post.publishedAt, author: undefined, searchText: post.searchText, sourceCategory: post.sourceCategory, listingCategory: post.listingCategory, image: post.image, summary: post.body})),
    ...archiveCards(appLocale).filter((post) => !cmsSlugs.has(post.slug) && !editorialSlugs.has(post.slug)).map((post) => ({...post, image: undefined, summary: undefined})),
  ].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime() || a.slug.localeCompare(b.slug));
  const categorized = filterNewsListing(merged, category, "", appLocale);
  const filtered = filterNewsListing(categorized, "all", search, appLocale);
  const page = paginateNews(filtered, requestedPage);
  const categoryEmpty = category === CHAIRMAN_NOTES_CATEGORY && categorized.length === 0;
  const allHref = newsListHref(appLocale, category === "all" ? page.page : 1, search, "all");
  const notesHref = newsListHref(appLocale, category === CHAIRMAN_NOTES_CATEGORY ? page.page : 1, search, CHAIRMAN_NOTES_CATEGORY);

  return (
    <>
      <PageHero
        eyebrow={t("eyebrow")}
        title={t("title")}
        lead={t("description")}
        breadcrumb={{homeHref: "/", homeLabel: common("breadcrumbHome"), current: t("breadcrumbCurrent")}}
        breadcrumbLabel={common("breadcrumbLabel")}
      />
      <Section tone="paper">
        {/* Without it the outline jumped h1 -> h3 (the card or empty-state title). */}
        <h2 className="sr-only">{t("resultsHeading")}</h2>
        {unavailable ? <HonestEmpty variant="inner" title={t("unavailableTitle")} copy={t("unavailableDescription")} /> : null}
        <div className="news-toolbar">
          <form action={localizedPath(appLocale, "/news")} className="news-search" method="get">
            {category === CHAIRMAN_NOTES_CATEGORY ? <input name="category" type="hidden" value={CHAIRMAN_NOTES_CATEGORY} /> : null}
            <label htmlFor="news-q">{t("searchLabel")}</label>
            <input defaultValue={search} id="news-q" name="q" type="search" />
            <button type="submit">{t("searchSubmit")}</button>
          </form>
          <nav aria-label={t("categoryLabel")} className="news-categories">
            <a aria-current={category === "all" ? "page" : undefined} href={allHref}>{t("categoryAll")}</a>
            <a aria-current={category === CHAIRMAN_NOTES_CATEGORY ? "page" : undefined} href={notesHref}>{t("categoryChairmanNotes")}</a>
          </nav>
        </div>
        {page.items.length > 0 ? (
          <div className="archive-grid">
            {page.items.map((post) => (
              <NewsCard
                author={post.author}
                image={post.image}
                key={post.slug}
                locale={appLocale}
                publishedAt={post.publishedAt}
                slug={post.slug}
                statusLabel={post.sourceCategory ?? t("statusNews")}
                summary={post.summary}
                title={post.title}
                titleLang={post.titleLang}
              />
            ))}
          </div>
        ) : unavailable && !categoryEmpty ? null : categoryEmpty ? (
          <HonestEmpty variant="inner" title={t("categoryChairmanNotesEmpty")} />
        ) : search ? (
          <HonestEmpty variant="inner" title={t("noMatches")} />
        ) : (
          <HonestDirectoryEmpty
            primary={{href: "/", label: t("emptyPrimary")}}
            secondary={{href: "/contact", label: t("emptySecondary")}}
            status={t("emptyTitle")}
          />
        )}
        {page.pages > 1 ? (
          <nav aria-label={t("resultsHeading")} className="news-pagination">
            {page.page > 1 ? <a href={newsListHref(appLocale, page.page - 1, search, category)}>{t("previous")}</a> : null}
            <span>{t("pageStatus", {page: page.page, pages: page.pages})}</span>
            {page.page < page.pages ? <a href={newsListHref(appLocale, page.page + 1, search, category)}>{t("next")}</a> : null}
          </nav>
        ) : null}
        <NewsQualityPanel labels={{eyebrow: t("quality.eyebrow"), title: t("quality.title")}} />
      </Section>
      <StructuredData data={buildBreadcrumbData(routeBreadcrumbItems(appLocale, "/news", tRoot))} />
    </>
  );
}
