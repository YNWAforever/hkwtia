import {render, screen, within} from "@testing-library/react";
import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";

import en from "@/messages/en.json";
import zh from "@/messages/zh-HK.json";
import {archiveCards, loadArchiveArticles} from "@/lib/news/archive-catalog";
import {
  filterNewsListing,
  newsListHref,
  newsListingCategory,
} from "@/lib/news/listing-category";

const bundles = {en, "zh-HK": zh} as const;

function messageAt(locale: "en" | "zh-HK", namespace: string | undefined, key: string): unknown {
  const root = namespace === undefined
    ? bundles[locale]
    : namespace.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], bundles[locale]);
  return key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], root);
}

const listPublishedNews = vi.hoisted(() => vi.fn());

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
vi.mock("@/lib/db/repos/public-posts", () => ({listPublishedNews}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
  usePathname: () => "/news",
  useRouter: () => ({replace: vi.fn()}),
}));

const newsRow = {slug: "n1", title: "News item", publishedAt: new Date("2026-08-01T00:00:00.000Z"), author: "WTIA"};

type Search = Record<string, string | string[] | undefined>;

async function renderNews(locale: "en" | "zh-HK", search?: Search) {
  const {default: NewsPage} = await import("@/app/[locale]/(public)/news/page");
  return render(await NewsPage({
    params: Promise.resolve({locale}),
    ...(search ? {searchParams: Promise.resolve(search)} : {}),
  }));
}

describe("news listing category", () => {
  it("keeps the approved empty-state wording, including the curly apostrophe", () => {
    expect(en.News.categoryAll).toBe("All");
    expect(zh.News.categoryAll).toBe("全部");
    expect(en.News.categoryChairmanNotes).toBe("Chairman\u2019s notes");
    expect(zh.News.categoryChairmanNotes).toBe("主席隨筆");
    expect(en.News.categoryChairmanNotesEmpty).toBe("No Chairman\u2019s notes are published yet.");
    expect(zh.News.categoryChairmanNotesEmpty).toBe("目前尚未刊登主席隨筆。");
    expect(en.News.categoryChairmanNotes).not.toContain("'");
    expect(en.News.categoryChairmanNotesEmpty).not.toContain("'");
    expect(en.Chairman.title).toBe("Chairman's message");
    expect(zh.Chairman.title).toBe("主席的話");
  });

  it("accepts only the chairman-notes token and leaves every other value on the full list", () => {
    expect(newsListingCategory(undefined)).toBe("all");
    expect(newsListingCategory("")).toBe("all");
    expect(newsListingCategory("all")).toBe("all");
    expect(newsListingCategory("News")).toBe("all");
    expect(newsListingCategory(" chairman-notes ")).toBe("all");
    expect(newsListingCategory(["all", "chairman-notes"])).toBe("all");
    expect(newsListingCategory("chairman-notes")).toBe("chairman-notes");
    expect(newsListingCategory(["chairman-notes"])).toBe("chairman-notes");
  });

  it("builds links that keep search, category, and page together", () => {
    expect(newsListHref("en", 1, "", "all")).toBe("/news");
    expect(newsListHref("zh-HK", 1, "", "chairman-notes")).toBe("/zh/news?category=chairman-notes");
    expect(newsListHref("en", 1, "trade", "all")).toBe("/news?q=trade");
    expect(newsListHref("en", 1, "trade", "chairman-notes")).toBe("/news?q=trade&category=chairman-notes");
    expect(newsListHref("zh-HK", 2, "trade", "chairman-notes")).toBe("/zh/news?q=trade&category=chairman-notes&page=2");
    expect(newsListHref("en", 3, "", "all")).toBe("/news?page=3");
  });

  it("filters chairman notes without removing them from All, and does not treat archive source labels as that category", () => {
    const items = [
      {slug: "archive", searchText: "Archive post", listingCategory: null},
      {slug: "members", searchText: "Meet our Members", listingCategory: null},
      {slug: "note", searchText: "A chairman note about wireless", listingCategory: "chairman-notes" as const},
    ];
    expect(filterNewsListing(items, "all", "", "en").map((item) => item.slug)).toEqual(["archive", "members", "note"]);
    expect(filterNewsListing(items, "chairman-notes", "", "en").map((item) => item.slug)).toEqual(["note"]);
    expect(filterNewsListing(items, "chairman-notes", "wireless", "en").map((item) => item.slug)).toEqual(["note"]);
    expect(filterNewsListing(items, "chairman-notes", "archive", "en")).toEqual([]);
    expect(filterNewsListing(items, "all", "archive", "en").map((item) => item.slug)).toEqual(["archive"]);
  });

  it("does not classify any shipped archive article as a chairman note", () => {
    const articles = loadArchiveArticles();
    expect(articles.length).toBeGreaterThan(0);
    expect(articles.some((article) => article.categories.includes("chairman-notes"))).toBe(false);
    const cards = archiveCards("en");
    expect(cards.length).toBeGreaterThan(0);
    expect(new Set(cards.map((card) => card.listingCategory))).toEqual(new Set([null]));
  });
});

describe("public news category choice", () => {
  beforeEach(() => {
    listPublishedNews.mockReset().mockResolvedValue([newsRow]);
  });

  it("shows All and Chairman's notes beside search, and leaves the full list unchanged", async () => {
    await renderNews("en");
    const choice = screen.getByRole("navigation", {name: en.News.categoryLabel});
    expect(within(choice).getByRole("link", {name: en.News.categoryAll})).toHaveAttribute("href", "/news");
    expect(within(choice).getByRole("link", {name: en.News.categoryAll})).toHaveAttribute("aria-current", "page");
    expect(within(choice).getByRole("link", {name: en.News.categoryChairmanNotes})).toHaveAttribute("href", "/news?category=chairman-notes");
    expect(within(choice).getByRole("link", {name: en.News.categoryChairmanNotes})).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", {name: "News item"})).toBeInTheDocument();
    expect(screen.queryByRole("heading", {name: en.News.categoryChairmanNotesEmpty})).not.toBeInTheDocument();
    expect(screen.getByRole("link", {name: en.News.next})).toHaveAttribute("href", "/news?page=2");
    expect(document.querySelector("form.news-search input[name='category']")).toBeNull();
  });

  it("keeps the current page on All and drops it when switching category", async () => {
    await renderNews("en", {page: "2"});
    const choice = screen.getByRole("navigation", {name: en.News.categoryLabel});
    expect(within(choice).getByRole("link", {name: en.News.categoryAll})).toHaveAttribute("href", "/news?page=2");
    expect(within(choice).getByRole("link", {name: en.News.categoryChairmanNotes})).toHaveAttribute("href", "/news?category=chairman-notes");
    expect(screen.getByRole("link", {name: en.News.previous})).toHaveAttribute("href", "/news");
    expect(screen.getByRole("link", {name: en.News.next})).toHaveAttribute("href", "/news?page=3");
  });

  it("shows the English empty state for chairman notes and hides every existing item", async () => {
    const archiveTitle = archiveCards("en")[0]?.title;
    expect(archiveTitle).toBeTruthy();
    await renderNews("en", {category: "chairman-notes"});
    expect(screen.getByRole("heading", {name: en.News.categoryChairmanNotesEmpty})).toBeInTheDocument();
    expect(screen.queryByRole("heading", {name: en.News.noMatches})).not.toBeInTheDocument();
    expect(screen.queryByRole("link", {name: "News item"})).not.toBeInTheDocument();
    expect(screen.queryByRole("link", {name: archiveTitle!})).not.toBeInTheDocument();
    expect(screen.queryByRole("link", {name: en.News.next})).not.toBeInTheDocument();
    const choice = screen.getByRole("navigation", {name: en.News.categoryLabel});
    expect(within(choice).getByRole("link", {name: en.News.categoryChairmanNotes})).toHaveAttribute("aria-current", "page");
    expect(within(choice).getByRole("link", {name: en.News.categoryAll})).toHaveAttribute("href", "/news");
  });

  it("shows the Chinese empty state at /zh/news", async () => {
    await renderNews("zh-HK", {category: "chairman-notes"});
    expect(screen.getByRole("heading", {name: zh.News.categoryChairmanNotesEmpty})).toBeInTheDocument();
    const choice = screen.getByRole("navigation", {name: zh.News.categoryLabel});
    expect(within(choice).getByRole("link", {name: zh.News.categoryAll})).toHaveAttribute("href", "/zh/news");
    expect(within(choice).getByRole("link", {name: zh.News.categoryChairmanNotes})).toHaveAttribute("href", "/zh/news?category=chairman-notes");
    expect(screen.queryByText("主席的話")).not.toBeInTheDocument();
  });

  it("keeps search with the empty category and does not call a search miss a missing category", async () => {
    await renderNews("en", {category: "chairman-notes", q: "trade"});
    expect(screen.getByRole("searchbox", {name: en.News.searchLabel})).toHaveValue("trade");
    expect(document.querySelector("form.news-search input[name='category']")).toHaveValue("chairman-notes");
    expect(screen.getByRole("heading", {name: en.News.categoryChairmanNotesEmpty})).toBeInTheDocument();
    expect(screen.queryByRole("heading", {name: en.News.noMatches})).not.toBeInTheDocument();
    const choice = screen.getByRole("navigation", {name: en.News.categoryLabel});
    expect(within(choice).getByRole("link", {name: en.News.categoryAll})).toHaveAttribute("href", "/news?q=trade");
    expect(within(choice).getByRole("link", {name: en.News.categoryChairmanNotes})).toHaveAttribute("href", "/news?q=trade&category=chairman-notes");
  });

  it("still uses the search empty state on the full list", async () => {
    await renderNews("en", {q: "zzzz-no-news-match"});
    expect(screen.getByRole("heading", {name: en.News.noMatches})).toBeInTheDocument();
    expect(screen.queryByRole("heading", {name: en.News.categoryChairmanNotesEmpty})).not.toBeInTheDocument();
  });

  it("ignores an unknown category and keeps the full list", async () => {
    await renderNews("en", {category: "News"});
    expect(screen.getByRole("link", {name: "News item"})).toBeInTheDocument();
    expect(screen.queryByRole("heading", {name: en.News.categoryChairmanNotesEmpty})).not.toBeInTheDocument();
    const choice = screen.getByRole("navigation", {name: en.News.categoryLabel});
    expect(within(choice).getByRole("link", {name: en.News.categoryAll})).toHaveAttribute("aria-current", "page");
  });
});
