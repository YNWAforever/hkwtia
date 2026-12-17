import {milestones} from "@/content/milestones";
import type {AppLocale} from "@/i18n/routing";
import {titleLangForLocale} from "@/lib/news/archive-document";
import type {NewsItemCategory} from "@/lib/news/listing-category";

/**
 * Two 2026 events, approved for the ordinary news list (card t823s3683, 15 Dec 2026).
 *
 * They are not WordPress archive rows. content/news-archive is the reconciled
 * 49-post official export, and adding dated files there would renumber that
 * evidence. The words are the homepage highlight sentences already stored on
 * the matching milestone. This module does not rewrite them.
 *
 * The calendar day is the day named in that sentence. The milestone record
 * itself only has a year and a month. Midnight in Hong Kong keeps the rendered
 * list date on that day. The forum is the later date, so the ordinary
 * newest-first list places it above the ceremony.
 *
 * Card photographs are the history files whose bytes already match the
 * approved checksums. The forum card is group-195, not the homepage highlight
 * cover welcome-wide-122.jpg.
 */
const STORIES = [
  {
    slug: "2026-tech-to-connect-robotics-automation-leadership-forum",
    publishedAt: "2026-12-08T00:00:00+08:00",
    imageSrc: "/images/history/2026-tech-to-connect-forum-group-195.jpg",
    width: 1400,
    height: 933,
  },
  {
    slug: "2026-hong-kong-ict-awards-presentation",
    publishedAt: "2026-11-19T00:00:00+08:00",
    imageSrc: "/images/history/2026-hong-kong-ict-awards-01-podium-close-004.jpg",
    width: 1600,
    height: 1067,
  },
] as const;

export type EditorialNewsStory = Readonly<{
  slug: string;
  title: string;
  titleLang?: "en" | "zh-Hant";
  publishedAt: Date;
  searchText: string;
  sourceCategory: null;
  listingCategory: NewsItemCategory;
  image: Readonly<{src: string; alt: string; width: number; height: number}>;
  body: string;
}>;

function sourceMilestone(slug: string) {
  const found = milestones.find((item) => item.slug === slug && item.kind === "milestone");
  if (!found) throw new Error(`News story has no milestone source: ${slug}`);
  return found;
}

export function editorialNewsStories(locale: AppLocale): readonly EditorialNewsStory[] {
  return STORIES.map((story) => {
    const source = sourceMilestone(story.slug);
    if (story.imageSrc.includes("welcome-wide-122")) {
      throw new Error(`News card must not use the forum highlight cover: ${story.slug}`);
    }
    const image = source.images.find((item) => item.src === story.imageSrc);
    if (!image) throw new Error(`News card photo is not on ${story.slug}: ${story.imageSrc}`);
    const title = locale === "zh-HK" ? source.titleZh : source.titleEn;
    const body = locale === "zh-HK" ? source.bodyZh : source.bodyEn;
    const alt = locale === "zh-HK" ? image.altZh : image.altEn;
    if (!title.trim() || !body.trim() || !alt.trim()) throw new Error(`News copy missing on ${story.slug}`);
    return {
      slug: story.slug,
      title,
      titleLang: titleLangForLocale(title, locale),
      publishedAt: new Date(story.publishedAt),
      searchText: `${source.titleEn}\n${source.titleZh}\n${source.bodyEn}\n${source.bodyZh}`,
      sourceCategory: null,
      listingCategory: null,
      image: {src: image.src, alt, width: story.width, height: story.height},
      body,
    };
  }).sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime() || a.slug.localeCompare(b.slug));
}

export function editorialNewsBySlug(locale: AppLocale, slug: string): EditorialNewsStory | null {
  return editorialNewsStories(locale).find((story) => story.slug === slug) ?? null;
}
