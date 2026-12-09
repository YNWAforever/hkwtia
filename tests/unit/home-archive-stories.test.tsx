import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {render, screen} from "@testing-library/react";
import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";

const homepageHighlightOrder = [
  "2026-hong-kong-ict-awards-presentation",
  "2026-tech-to-connect-robotics-automation-leadership-forum",
  "2023-asia-smart-app-awards-2022-23",
  "asia-smart-innovation-awards-2025",
] as const;

const bundles = {
  en: JSON.parse(readFileSync(resolve(process.cwd(), "messages/en.json"), "utf8")),
  "zh-HK": JSON.parse(readFileSync(resolve(process.cwd(), "messages/zh-HK.json"), "utf8")),
} as const;

function messageAt(locale: "en" | "zh-HK", namespace: string, key: string): unknown {
  const root = namespace.split(".").reduce<unknown>((v, p) => (v as Record<string, unknown> | undefined)?.[p], bundles[locale]);
  return key.split(".").reduce<unknown>((v, p) => (v as Record<string, unknown> | undefined)?.[p], root);
}

// Real milestone titles (e.g. `WTIA "20+1st" Anniversary celebration...`) contain
// regex metacharacters, so a literal RegExp built from the title needs escaping to
// match the text rather than misinterpreting it as a pattern.
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async ({locale, namespace}: {locale: "en" | "zh-HK"; namespace: string}) =>
    (key: string) => String(messageAt(locale, namespace, key))),
}));
vi.mock("next/image", () => ({
  default: ({alt, src, ...props}: {alt: string; src: string}) => <img alt={alt} src={src} {...props} />,
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
}));

describe("ArchiveStories", () => {
  it("leads with the two recent events, then the older highlights that still fit the four cards", async () => {
    const {ArchiveStories, homeArchiveStories} = await import("@/components/home/archive-stories");
    render(await ArchiveStories({locale: "en"}));

    const shown = homeArchiveStories();
    expect(shown.map(({slug}) => slug)).toEqual([...homepageHighlightOrder]);
    const cards = document.querySelectorAll(".archive-photo-card");
    expect(cards).toHaveLength(4);

    const headings = screen.getAllByRole("heading", {level: 3}).map((heading) => heading.textContent);
    expect(headings).toEqual(shown.map(({titleEn}) => titleEn));
    expect(headings[0]).toBe("Hong Kong ICT Awards 2026 Awards Presentation Ceremony");
    expect(headings[1]).toBe("Tech To Connect: Robotics & Automation Leadership Forum 2026");
    expect(screen.queryByRole("heading", {level: 3, name: "Tech to Connect 2026 Kick-off and Robotics & Automation Seminar"})).not.toBeInTheDocument();

    const cover = cards[0]?.querySelector("img");
    expect(cover).toHaveAttribute("src", shown[0]?.images[0]?.src);
    expect(cover?.getAttribute("src")).toMatch(/01-podium-close-004\.jpg$/);
    expect(cards[1]?.querySelector("img")?.getAttribute("src")).toMatch(/welcome-wide-122\.jpg$/);
    expect(screen.getByRole("link", {name: new RegExp(escapeRegExp(shown[0]!.titleEn))})).toHaveAttribute("href", `/about/history/${shown[0]!.slug}`);
    expect(screen.getByRole("link", {name: bundles.en.Home.archiveStories.galleryAction})).toHaveAttribute("href", "https://hkwtia.org/photo-gallery/");
  });

  it("renders the same two leads in Traditional Chinese", async () => {
    const {ArchiveStories} = await import("@/components/home/archive-stories");
    render(await ArchiveStories({locale: "zh-HK"}));

    const headings = screen.getAllByRole("heading", {level: 3}).map((heading) => heading.textContent);
    expect(headings[0]).toBe("2026 香港資訊及通訊科技獎頒獎典禮");
    expect(headings[1]).toBe("智創互聯 2026：機械人與自動化領袖峰會");
    expect(headings).toHaveLength(4);
    expect(document.body.textContent).not.toContain("會長");
    expect(document.body.textContent).not.toContain("WiseTech");
  });

  // The card used to drop the whole body into one <p>. Bodies are multi-paragraph
  // records separated by "\n\n", and inside a <p> those breaks collapse to spaces, so
  // the card rendered as one run-on block. It now shows the lead paragraph only, which
  // is what app/[locale]/(public)/about/history/[slug] already uses as its hero lead.
  // With four cards the lead spans the row and the rest pair up 2 + 1: the fourth sat alone at
  // half width beside an empty column. It now closes the grid as a mirrored, full-width feature.
  it("closes an even-count grid with a full-width mirrored card instead of an orphan", async () => {
    const {ArchiveStories} = await import("@/components/home/archive-stories");
    render(await ArchiveStories({locale: "en"}));

    const cards = [...document.querySelectorAll(".archive-photo-card")];
    expect(cards[0]).toHaveClass("archive-photo-feature");
    expect(cards[0]).not.toHaveClass("archive-photo-feature-reverse");
    for (const card of cards.slice(1, -1)) expect(card).not.toHaveClass("archive-photo-feature");
    const last = cards.at(-1)!;
    if (cards.length % 2 === 0) {
      expect(last).toHaveClass("archive-photo-feature", "archive-photo-feature-reverse");
      expect(last.querySelector("img")).toHaveAttribute("sizes", "(min-width: 1121px) 71vw, 100vw");
    } else {
      expect(last).not.toHaveClass("archive-photo-feature-reverse");
    }
  });

  it("renders only the lead paragraph of a multi-paragraph body", async () => {
    const {ArchiveStories, homeArchiveStories} = await import("@/components/home/archive-stories");
    render(await ArchiveStories({locale: "en"}));

    const shown = homeArchiveStories();
    const multiParagraph = shown.filter((milestone) => milestone.bodyEn.includes("\n\n"));
    // The homepage highlights are single paragraphs. The lead-only split is still
    // the card's rule whenever a featured body has a break; with none, each card
    // shows that single paragraph and nothing is left to spill.
    if (multiParagraph.length === 0) {
      expect(shown.length).toBeGreaterThan(0);
      for (const milestone of shown) {
        expect(screen.getByText(milestone.bodyEn), milestone.slug).toBeInTheDocument();
      }
      return;
    }

    for (const milestone of multiParagraph) {
      const [lead, ...rest] = milestone.bodyEn.split("\n\n");
      expect(screen.getByText(lead!), milestone.slug).toBeInTheDocument();
      for (const paragraph of rest) {
        expect(screen.queryByText(paragraph), `${milestone.slug} continuation`).not.toBeInTheDocument();
      }
    }
  });

  it("renders nothing when no featured milestone has an image", async () => {
    vi.doMock("@/content/milestones", () => ({milestones: []}));
    vi.resetModules();
    const {ArchiveStories} = await import("@/components/home/archive-stories");
    const element = await ArchiveStories({locale: "en"});

    expect(element).toBeNull();
    vi.doUnmock("@/content/milestones");
  });
});
