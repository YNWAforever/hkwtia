import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {render, screen, within} from "@testing-library/react";
import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";

import {milestones} from "@/content/milestones";
import en from "@/messages/en.json";
import zh from "@/messages/zh-HK.json";

const ICT_SLUG = "2026-hong-kong-ict-awards-presentation";
const TTC_SLUG = "2026-tech-to-connect-robotics-automation-leadership-forum";
const ICT_PHOTO = "/images/history/2026-hong-kong-ict-awards-01-podium-close-004.jpg";
const TTC_PHOTO = "/images/history/2026-tech-to-connect-forum-group-195.jpg";
const ICT_SHA256 = "523907e4e33a24dcc2bd95b20933bc556062a6c0a087fe162d83403bdf0f843e";
const TTC_SHA256 = "ab3cde5769a942b041108615ecdad4cccbc60c1985ba1d36270a7ebb9df6a748";

const bundles = {en, "zh-HK": zh} as const;

function milestone(slug: string) {
  const found = milestones.find((item) => item.slug === slug);
  if (!found) throw new Error(`missing milestone ${slug}`);
  return found;
}

const ict = milestone(ICT_SLUG);
const forum = milestone(TTC_SLUG);

function messageAt(locale: "en" | "zh-HK", namespace: string | undefined, key: string): unknown {
  const root = namespace === undefined
    ? bundles[locale]
    : namespace.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], bundles[locale]);
  return key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], root);
}

const listPublishedNews = vi.hoisted(() => vi.fn());
const getPublishedNewsBySlug = vi.hoisted(() => vi.fn());

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async ({locale, namespace}: {locale: "en" | "zh-HK"; namespace?: string}) =>
    Object.assign(
      (key: string, values?: Record<string, unknown>) => {
        const template = String(messageAt(locale, namespace, key));
        if (!values) return template;
        return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
      },
      {raw: (key: string) => messageAt(locale, namespace, key)},
    )),
  setRequestLocale: vi.fn(),
}));
vi.mock("@/lib/db/repos/public-posts", () => ({
  listPublishedNews,
  getPublishedNewsBySlug,
  parsePublishedBuildLogSlug: (slug: string) => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`bad slug ${slug}`);
    return slug;
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
  usePathname: () => "/news",
  useRouter: () => ({replace: vi.fn()}),
}));

function listDate(locale: "en" | "zh-HK", iso: string): string {
  return new Intl.DateTimeFormat(locale, {dateStyle: "long", timeZone: "Asia/Hong_Kong"}).format(new Date(iso));
}

function renderedImageSrc(root: ParentNode): string {
  return decodeURIComponent(root.querySelector("img")?.getAttribute("src") ?? "");
}

function cardArticles(): HTMLElement[] {
  const grid = document.querySelector(".archive-grid");
  if (!(grid instanceof HTMLElement)) throw new Error("missing news grid");
  return [...grid.querySelectorAll(":scope > article")].filter((node): node is HTMLElement => node instanceof HTMLElement);
}

describe("2026 news stories on the ordinary list", () => {
  beforeEach(() => {
    listPublishedNews.mockReset().mockResolvedValue([]);
    getPublishedNewsBySlug.mockReset().mockResolvedValue(null);
  });

  it("keeps News.emptyDescription deleted", () => {
    expect("emptyDescription" in en.News).toBe(false);
    expect("emptyDescription" in zh.News).toBe(false);
  });

  it("leads All with the forum, then the ICT ceremony, and keeps the 2025 story", async () => {
    const {default: NewsPage} = await import("@/app/[locale]/(public)/news/page");
    render(await NewsPage({params: Promise.resolve({locale: "en"})}));

    const articles = cardArticles();
    const forumCard = articles[0]!;
    const ictCard = articles[1]!;
    expect(within(forumCard).getByRole("link", {name: forum.titleEn})).toHaveAttribute("href", `/news/${TTC_SLUG}`);
    expect(within(ictCard).getByRole("link", {name: ict.titleEn})).toHaveAttribute("href", `/news/${ICT_SLUG}`);
    expect(forumCard.textContent).toContain(listDate("en", "2026-12-08T00:00:00+08:00"));
    expect(ictCard.textContent).toContain(listDate("en", "2026-11-19T00:00:00+08:00"));
    expect(forumCard.textContent).toContain(forum.bodyEn);
    expect(ictCard.textContent).toContain(ict.bodyEn);
    expect(renderedImageSrc(forumCard)).toContain(TTC_PHOTO);
    expect(renderedImageSrc(ictCard)).toContain(ICT_PHOTO);
    expect(forumCard.innerHTML).not.toContain("welcome-wide-122");
    expect(ictCard.innerHTML).not.toContain("welcome-wide-122");
    expect(screen.getByRole("link", {name: "2025 亞洲智慧創新大獎 Asia Smart Innovation Awards 2025"})).toHaveAttribute(
      "href",
      "/news/2025-asia-smart-innovation-awards-2025",
    );
    expect(document.body.textContent).not.toContain("會長");
  });

  it("renders the same two stories in Traditional Chinese under 全部", async () => {
    const {default: NewsPage} = await import("@/app/[locale]/(public)/news/page");
    render(await NewsPage({params: Promise.resolve({locale: "zh-HK"})}));

    const articles = cardArticles();
    expect(within(articles[0]!).getByRole("link", {name: forum.titleZh})).toHaveAttribute("href", `/zh/news/${TTC_SLUG}`);
    expect(within(articles[1]!).getByRole("link", {name: ict.titleZh})).toHaveAttribute("href", `/zh/news/${ICT_SLUG}`);
    expect(articles[0]!.textContent).toContain(listDate("zh-HK", "2026-12-08T00:00:00+08:00"));
    expect(articles[1]!.textContent).toContain(listDate("zh-HK", "2026-11-19T00:00:00+08:00"));
    expect(articles[0]!.textContent).toContain(forum.bodyZh);
    expect(articles[1]!.textContent).toContain(ict.bodyZh);
    expect(renderedImageSrc(articles[0]!)).toContain(TTC_PHOTO);
    expect(renderedImageSrc(articles[1]!)).toContain(ICT_PHOTO);
    expect(document.body.textContent).toContain("主席");
    expect(document.body.textContent).not.toContain("會長");
    expect(screen.queryByText("主席的話")).not.toBeInTheDocument();
  });

  it("leaves Chairman's notes empty and does not file these stories there", async () => {
    const {default: NewsPage} = await import("@/app/[locale]/(public)/news/page");
    render(await NewsPage({
      params: Promise.resolve({locale: "zh-HK"}),
      searchParams: Promise.resolve({category: "chairman-notes"}),
    }));

    expect(screen.getByRole("heading", {name: zh.News.categoryChairmanNotesEmpty})).toBeInTheDocument();
    expect(screen.queryByRole("link", {name: forum.titleZh})).not.toBeInTheDocument();
    expect(screen.queryByRole("link", {name: ict.titleZh})).not.toBeInTheDocument();
    expect(document.querySelector(".archive-grid")).toBeNull();
  });

  it("opens each story with the milestone sentence and the card photograph, and no album link", async () => {
    const {default: NewsPostPage} = await import("@/app/[locale]/(public)/news/[slug]/page");
    const {unmount} = render(await NewsPostPage({
      params: Promise.resolve({locale: "en", slug: ICT_SLUG}),
    }));

    expect(screen.getByRole("heading", {level: 1, name: ict.titleEn})).toBeInTheDocument();
    expect(screen.getByText(ict.bodyEn)).toBeInTheDocument();
    expect(renderedImageSrc(document)).toContain(ICT_PHOTO);
    expect(document.body.innerHTML).not.toContain("drive.google");
    expect(document.body.innerHTML).not.toContain("photo-gallery");
    expect(document.body.innerHTML).not.toContain("welcome-wide-122");
    unmount();

    render(await NewsPostPage({
      params: Promise.resolve({locale: "zh-HK", slug: TTC_SLUG}),
    }));
    expect(screen.getByRole("heading", {level: 1, name: forum.titleZh})).toBeInTheDocument();
    expect(screen.getByText(forum.bodyZh)).toBeInTheDocument();
    expect(renderedImageSrc(document.querySelector(".news-archive") ?? document)).toContain(TTC_PHOTO);
    expect(document.body.textContent).not.toContain("會長");
  });

  it("reuses the history files whose bytes match the approved photographs", () => {
    for (const [path, sha256] of [[ICT_PHOTO, ICT_SHA256], [TTC_PHOTO, TTC_SHA256]] as const) {
      const bytes = readFileSync(resolve(process.cwd(), "public", path.slice(1)));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha256);
    }
    const forumCover = forum.images[0]?.src ?? "";
    expect(forumCover).toContain("welcome-wide-122");
    expect(TTC_PHOTO).not.toContain("welcome-wide-122");
  });
});
