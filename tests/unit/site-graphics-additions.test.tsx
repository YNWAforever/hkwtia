import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {render, screen} from "@testing-library/react";
import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";

import {CoreAnswer} from "@/components/seo/core-answer";

const bundles = {
  en: JSON.parse(readFileSync(resolve(process.cwd(), "messages/en.json"), "utf8")),
  "zh-HK": JSON.parse(readFileSync(resolve(process.cwd(), "messages/zh-HK.json"), "utf8")),
} as const;

function messageAt(locale: "en" | "zh-HK", namespace: string | undefined, key: string): unknown {
  const root = namespace === undefined
    ? bundles[locale]
    : namespace.split(".").reduce<unknown>((v, p) => (v as Record<string, unknown> | undefined)?.[p], bundles[locale]);
  return key.split(".").reduce<unknown>(
    (v, p) => (v as Record<string, unknown> | undefined)?.[p],
    root,
  );
}

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async ({locale, namespace}: {locale: "en" | "zh-HK"; namespace?: string}) =>
    Object.assign(
      (key: string) => String(messageAt(locale, namespace, key)),
      {raw: (key: string) => messageAt(locale, namespace, key)},
    )),
  setRequestLocale: vi.fn(),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
}));

const homepageIconOrder = ["cpai", "hkict", "tct", "asa", "insidw"] as const;
const catalogueIconOrder = ["cpai", "hkict", "tct", "asa"] as const;

describe("approved site graphics", () => {
  it.each(["en", "zh-HK"] as const)("places one decorative outline icon above each homepage flagship title in %s", async (locale) => {
    const {ProgrammeShowcase} = await import("@/components/home/programme-showcase");
    render(await ProgrammeShowcase({locale}));

    const cards = [...document.querySelectorAll(".programme-card")];
    expect(cards).toHaveLength(5);
    expect(cards.map((card) => card.querySelector(".programme-outline-icon")?.getAttribute("data-graphic"))).toEqual([...homepageIconOrder]);

    for (const card of cards) {
      const heading = card.querySelector("h3");
      const icon = heading?.querySelector(":scope > .programme-outline-icon");
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute("aria-hidden", "true");
      expect(heading?.firstElementChild).toBe(icon);
      expect(icon?.querySelector("svg title")).toBeNull();
      expect(card.querySelector("img")).toBeNull();
      expect(icon?.closest("a")).toBeNull();
    }

    const labels = homepageIconOrder.map((id) => String(messageAt(locale, "Home.flagships", `items.${id}.label`)));
    expect(cards.map((card) => card.querySelector("h3")?.textContent)).toEqual(labels);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it.each(["en", "zh-HK"] as const)("places catalogue icons with the titles and leaves InsidW and the labels off the catalogue in %s", async (locale) => {
    const {default: ProgrammesPage} = await import("@/app/[locale]/(public)/programmes/page");
    render(await ProgrammesPage({params: Promise.resolve({locale})}));

    const cards = [...document.querySelectorAll(".programme-card")];
    expect(cards).toHaveLength(4);
    expect(cards.map((card) => card.querySelector(".programme-outline-icon")?.getAttribute("data-graphic"))).toEqual([...catalogueIconOrder]);
    expect(document.querySelector('[data-graphic="insidw"]')).toBeNull();
    expect(document.body.innerHTML).not.toContain("icon-insidw");

    const feature = cards[0];
    expect(feature).toHaveClass("feature");
    expect(feature?.querySelector("h3")?.firstElementChild).toHaveAttribute("data-graphic", "cpai");
    expect(feature?.querySelector("h3")?.textContent).toBe("CPAI");

    for (const card of cards.slice(1)) {
      const heading = card.querySelector("h3");
      const icon = heading?.querySelector(":scope > .programme-outline-icon");
      expect(heading?.firstElementChild).toBe(icon);
      expect(icon).toHaveAttribute("aria-hidden", "true");
    }

    const showcase = bundles[locale].Home.programmeShowcase;
    expect(document.body.textContent).toContain(showcase.eventSeriesLabel);
    expect(document.body.textContent).toContain(showcase.credentialLabel);
    if (locale === "zh-HK") {
      expect(document.body.textContent).toContain("活動系列");
      expect(document.body.textContent).not.toContain("EVENT SERIES");
    }
  });

  it("keeps the concentric mark off every core answer except the homepage identity band", () => {
    const {unmount} = render(<CoreAnswer id="about-identity" question="What is WTIA?" answer="WTIA is the Hong Kong Wireless Technology Industry Association." />);
    expect(document.querySelector(".home-identity-mark")).toBeNull();
    unmount();

    render(
      <CoreAnswer
        id="home-identity"
        question={bundles.en.Home.identityQuestion}
        answer={bundles.en.Home.identity}
        decorativeMark
      />,
    );
    const mark = document.querySelector(".home-identity-mark");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark?.querySelector("svg")).not.toBeNull();
    expect(mark?.querySelector("svg title")).toBeNull();
    expect(document.getElementById("home-identity")?.textContent).toBe("What is WTIA?");
    expect(screen.getByText(bundles.en.Home.identity)).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("anchors icon placement on the title, not on a separate pull toward the series label", () => {
    const css = readFileSync(resolve(process.cwd(), "app/styles/wisetech-experience.css"), "utf8");
    expect(css).toContain(".flagship-grid > .programme-card h3");
    expect(css).toMatch(/\.programme-grid > \.programme-card:not\(\.feature\) h3[\s\S]*flex-direction:\s*column/);
    expect(css).toMatch(/\.programme-card\.feature h3[\s\S]*flex-direction:\s*row/);
    const additions = css.slice(css.indexOf("site-graphics-additions"));
    expect(additions.length).toBeGreaterThan(0);
    expect(additions).toContain(".home-identity-mark");
    expect(additions).toMatch(/\.home-identity-mark[\s\S]*width:\s*90px/);
    expect(additions).not.toMatch(/data-graphic/);
    expect(additions).not.toContain("::before");
    expect(additions).not.toContain("radial-gradient");
  });
});
