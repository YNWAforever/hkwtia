import type {Metadata} from "next";
import Image from "next/image";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {notFound} from "next/navigation";

import {NewsArchiveBody} from "@/components/marketing/news-archive-body";
import {NewsDetail} from "@/components/marketing/news-detail";
import {StructuredData} from "@/components/seo/structured-data";
import {PageHero} from "@/components/wt/page-hero";
import type {AppLocale} from "@/i18n/routing";
import {
  getPublishedNewsBySlug,
  parsePublishedBuildLogSlug,
  type PublishedNewsDetail,
} from "@/lib/db/repos/public-posts";
import {archiveBySlug} from "@/lib/news/archive-catalog";
import {archiveNotice, titleLangForLocale, type ArchiveArticle} from "@/lib/news/archive-document";
import {editorialNewsBySlug, type EditorialNewsStory} from "@/lib/news/editorial-stories";
import {localizedPath} from "@/lib/urls";
import {brandedTitle, buildPageMetadata} from "@/lib/metadata";
import {ogImagePath} from "@/lib/og/resolve-renderer";
import {detailBreadcrumbItems} from "@/lib/seo/route-breadcrumbs";
import {buildArticleData, buildBreadcrumbData} from "@/lib/structured-data";

export const dynamic = "force-dynamic";

const EXCERPT_MAX = 160;

// `posts` has no summary column, so Article.description is derived from the post's own
// opening prose rather than invented. Headings are skipped because a news body opens with
// an "## ..." section heading, and inline markdown is stripped so the description reads as
// plain text to a crawler.
function articleExcerpt(body: string): string {
  const firstLine = body
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith("#")) ?? "";
  const plain = firstLine
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .trim();
  return plain.length > EXCERPT_MAX ? `${plain.slice(0, EXCERPT_MAX - 1).trimEnd()}…` : plain;
}


type Props = {params: Promise<{locale: string; slug: string}>};
function postSlugOrNotFound(slug: string): string {
  try {
    return parsePublishedBuildLogSlug(slug);
  } catch {
    notFound();
  }
}

async function publishedNews(locale: AppLocale, slug: string): Promise<{cms: PublishedNewsDetail} | {editorial: EditorialNewsStory} | {archive: ArchiveArticle}> {
  const parsed = postSlugOrNotFound(slug);
  let news: PublishedNewsDetail | null = null;
  let databaseError: unknown = null;
  try {
    news = await getPublishedNewsBySlug(locale, parsed);
  } catch (error) {
    databaseError = error;
  }
  if (news) return {cms: news};
  // Static 2026 stories stay available when the CMS read fails, the same way
  // the dated archive does. A CMS row with this slug still wins when the read succeeds.
  const editorial = editorialNewsBySlug(locale, parsed);
  if (editorial) return {editorial};
  const archive = archiveBySlug(parsed);
  if (archive && archive.extractionStatus !== "failed") return {archive};
  // A database outage must not become a 404, and it must not be renamed into a generic error.
  if (databaseError) throw databaseError;
  notFound();
}

/**
 * Which locales serve this post. English is every post's base language (the repository
 * requires no extra English fields), so a Chinese page always has an English twin; an
 * English page has a Chinese twin only when the zh-HK title and body were written. A failed
 * twin lookup advertises no twin rather than a link that may 404.
 */
async function availableLocalesFor(locale: AppLocale, slug: string): Promise<readonly AppLocale[]> {
  if (locale === "zh-HK") return ["en", "zh-HK"];
  const twin = await getPublishedNewsBySlug("zh-HK", slug).catch(() => null);
  return twin ? ["en", "zh-HK"] : ["en"];
}

function shareCard(locale: AppLocale, title: string, eyebrow: string): string {
  // Build logs share this route and are editorial too, so both post kinds get the
  // editorial card (neither carries an image column).
  return ogImagePath({kind: "news", title, eyebrow, imageUrl: null, locale});
}

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const {locale, slug} = await params;
  const appLocale = locale as AppLocale;
  const loaded = await publishedNews(appLocale, slug);
  const post = "cms" in loaded ? loaded.cms : "editorial" in loaded ? loaded.editorial : loaded.archive;
  const title = post.title;
  const publishedAt = post.publishedAt instanceof Date ? post.publishedAt : new Date(post.publishedAt);
  const t = await getTranslations({locale, namespace: "News"});
  return buildPageMetadata({
    locale: appLocale,
    pathname: `/news/${post.slug}`,
    title: brandedTitle(appLocale, title),
    // The post's own opening prose, the same excerpt the NewsArticle JSON-LD carries. The
    // byline-and-date line it replaces told a search result nothing about the story.
    description: articleExcerpt("cms" in loaded ? loaded.cms.body : "editorial" in loaded ? loaded.editorial.body : loaded.archive.plainText) || `${"author" in post ? post.author : ""} · ${new Intl.DateTimeFormat(locale, {
      dateStyle: "long",
      timeZone: "Asia/Hong_Kong",
    }).format(publishedAt)}`,
    image: "editorial" in loaded ? loaded.editorial.image.src : shareCard(appLocale, title, t("eyebrow")),
    // Archive and editorial stories are served under both locales. CMS posts advertise a
    // Chinese twin only when one was written.
    availableLocales: "cms" in loaded ? await availableLocalesFor(appLocale, post.slug) : ["en", "zh-HK"],
  });
}

export default async function NewsPostPage({params}: Props) {
  const {locale, slug} = await params;
  const appLocale = locale as AppLocale;
  const loaded = await publishedNews(appLocale, slug);
  setRequestLocale(locale);
  const [t, tRoot] = await Promise.all([
    getTranslations({locale, namespace: "News"}),
    getTranslations({locale}),
  ]);
  if ("cms" in loaded) {
    const post = loaded.cms;
    return (
      <>
        <NewsDetail locale={appLocale} post={post}/>
        <StructuredData data={buildArticleData({
          slug: post.slug,
          title: post.title,
          description: articleExcerpt(post.body),
          publishedAt: post.publishedAt,
          // The repository does not select posts.updated_at; a post that was never edited is
          // unmodified rather than undated, which buildArticleData already handles.
          updatedAt: null,
          author: post.author,
          image: shareCard(appLocale, post.title, t("eyebrow")),
        }, appLocale)} />
        <StructuredData data={buildBreadcrumbData(detailBreadcrumbItems(appLocale, "/news", {title: post.title, pathname: `/news/${post.slug}`}, tRoot))} />
      </>
    );
  }
  if ("editorial" in loaded) {
    const story = loaded.editorial;
    const publishedAt = story.publishedAt;
    const paragraphs = story.body.split("\n\n").map((paragraph) => paragraph.trim()).filter((paragraph) => paragraph.length > 0);
    return (
      <>
        <PageHero
          lead={new Intl.DateTimeFormat(locale, {dateStyle: "long", timeZone: "Asia/Hong_Kong"}).format(publishedAt)}
          title={story.title}
          titleLang={story.titleLang}
        />
        <section className="section">
          <div className="shell news-archive">
            <p><a href={localizedPath(appLocale, "/news")}>{t("backToList")}</a></p>
            <div className="news-archive-body">
              <figure>
                <Image alt={story.image.alt} height={story.image.height} sizes="(min-width: 768px) 72ch, 100vw" src={story.image.src} width={story.image.width} />
              </figure>
              {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
          </div>
        </section>
        <StructuredData data={buildArticleData({
          slug: story.slug,
          title: story.title,
          description: articleExcerpt(story.body),
          publishedAt,
          updatedAt: null,
          author: null,
          image: story.image.src,
        }, appLocale)} />
        <StructuredData data={buildBreadcrumbData(detailBreadcrumbItems(appLocale, "/news", {title: story.title, pathname: `/news/${story.slug}`}, tRoot))} />
      </>
    );
  }
  const article = loaded.archive;
  const publishedAt = new Date(article.publishedAt);
  const notice = archiveNotice(appLocale, article.sourceLanguages);
  const noticeKey = notice === "fallback-zh" ? "archiveFallbackZh" : notice === "fallback-en" ? "archiveFallbackEn" : null;
  // BCP 47 content language of the archived body, matching buildArticleData's own tags.
  const inLanguage = article.sourceLanguages.length === 1
    ? (article.sourceLanguages[0] === "zh-Hant" ? "zh-Hant-HK" : "en-HK")
    : undefined;
  return (
    <>
      <PageHero
        eyebrow={article.author}
        lead={new Intl.DateTimeFormat(locale, {dateStyle: "long", timeStyle: "short", timeZone: "Asia/Hong_Kong"}).format(publishedAt)}
        title={article.title}
        titleLang={titleLangForLocale(article.title, appLocale)}
      />
      <section className="section">
        <div className="shell news-archive">
          {noticeKey ? <p className="news-archive-notice" role="note">{t(noticeKey)}</p> : null}
          {article.collection === "review-candidate" ? <p>{article.categories.join(", ")}</p> : null}
          <p><a href={localizedPath(appLocale, "/news")}>{t("backToList")}</a></p>
          <NewsArchiveBody
            blocks={article.blocks}
            labels={{
              externalHint: t("externalHint"),
              missingFile: t("missingFile"),
              missingPhoto: t("missingPhoto"),
              openPhoto: t("openPhoto"),
              consentOpen: t("consentOpen"),
              unprovenPhoto: t("unprovenPhoto"),
            }}
          />
        </div>
      </section>
      <StructuredData data={buildArticleData({
        slug: article.slug,
        title: article.title,
        description: articleExcerpt(article.plainText),
        publishedAt,
        updatedAt: article.modifiedAt ? new Date(article.modifiedAt) : null,
        author: article.author,
        inLanguage,
        image: shareCard(appLocale, article.title, t("eyebrow")),
      }, appLocale)} />
      <StructuredData data={buildBreadcrumbData(detailBreadcrumbItems(appLocale, "/news", {title: article.title, pathname: `/news/${article.slug}`}, tRoot))} />
    </>
  );
}
