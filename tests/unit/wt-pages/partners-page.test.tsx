import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {render, screen, within} from "@testing-library/react";
import type {ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";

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

// Same targeted resolver as programmes-page.test.tsx: the `sourceNote.count` and
// `group.count` keys use `{count, plural, one {...} other {...}}`, and without resolving
// it the mock would print the literal `#` instead of a digit.
function resolveIcuPlural(raw: string, values: Record<string, string | number>): string {
  return raw.replace(/\{(\w+),\s*plural,\s*one\s*\{([^}]*)\}\s*other\s*\{([^}]*)\}\}/, (_match, varName: string, onePattern: string, otherPattern: string) => {
    const count = Number(values[varName]);
    const chosen = count === 1 ? onePattern : otherPattern;
    return chosen.replace('#', String(count));
  });
}

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async ({locale, namespace}: {locale: "en" | "zh-HK"; namespace?: string}) =>
    Object.assign(
      (key: string, values?: Record<string, string | number>) => {
        const raw = resolveIcuPlural(String(messageAt(locale, namespace, key)), values ?? {});
        return Object.entries(values ?? {}).reduce((text, [name, replacement]) => text.replace(`{${name}}`, String(replacement)), raw);
      },
      {raw: (key: string) => messageAt(locale, namespace, key)},
    )),
  setRequestLocale: vi.fn(),
}));

const listPublished = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/repos/partners", () => ({partnersRepository: {listPublished}}));
vi.mock("@/lib/media/url", () => ({isPrivateMediaDeliveryUrl: () => false, mediaDeliverySrc: (url: string) => url}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
}));

type Category = "supporting" | "regional" | "media" | "programme" | "sponsor";
const row = (id: string, category: Category, extra: Partial<{websiteUrl: string | null; relationshipStartsOn: string | null; relationshipEndsOn: string | null}> = {}) => ({
  id, name: `Partner ${id}`, category, websiteUrl: null, logoUrl: "/media/logo.png", logoAlt: `Partner ${id} logo`, displayOrder: 1, featured: false,
  relationshipStartsOn: null, relationshipEndsOn: null, ...extra,
});

describe("PartnersPage", () => {
  // Braces matter: `mockReset()` returns the mock, and a function returned from `beforeEach`
  // is a teardown Vitest calls after the test -- which would invoke `listPublished()` and
  // leak the rejected promise from the "read fails" case as an unhandled error.
  beforeEach(() => {
    listPublished.mockReset();
  });

  it("groups published records by category with live counts and prints each record's status", async () => {
    listPublished.mockResolvedValue([
      row("1", "supporting", {websiteUrl: "https://example.org", relationshipStartsOn: "2019-03-01"}),
      row("2", "supporting"),
      row("3", "media", {relationshipStartsOn: "2021-01-01", relationshipEndsOn: "2027-12-31"}),
    ]);
    const {default: PartnersPage} = await import("@/app/[locale]/(public)/partners/page");
    render(await PartnersPage({params: Promise.resolve({locale: "en"})}));

    const nav = screen.getByRole("navigation", {name: bundles.en.Partners.categories.label});
    expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["#partners-supporting", "#partners-media"]);
    expect(within(nav).getByText("2")).toBeInTheDocument();
    expect(document.querySelectorAll(".partner-record-card")).toHaveLength(3);

    const first = screen.getByRole("heading", {name: "Partner 1"}).closest("article")!;
    expect(within(first).getByRole("link", {name: /example\.org/})).toHaveAttribute("href", "https://example.org");
    expect(first.textContent).toContain("2019");
    expect(first.textContent).not.toMatch(/unconfirmed/i);

    // Round 18: what every record in a group shares is said once, under the group heading, and
    // each tile carries only what is its own (logo, name, years, website). On phones the page was
    // 30,016px tall because 79 cards each repeated badge, relationship and status.
    const second = screen.getByRole("heading", {name: "Partner 2"}).closest("article")!;
    expect(second.textContent).not.toContain("Published record");
    expect(second.textContent).not.toContain("Confirmed by WTIA.");
    expect(second.textContent).not.toContain("Listed by WTIA as a supporting organisation.");
    expect(document.querySelectorAll(".partner-tile")).toHaveLength(3);
    const supporting = document.getElementById("partners-supporting")!;
    const summary = supporting.querySelector(".partner-record-summary");
    expect(summary?.querySelectorAll("p")).toHaveLength(1);
    expect(summary?.textContent).not.toContain("Listed by WTIA as a supporting organisation.");
    expect(summary?.textContent).not.toContain("Confirmed by WTIA.");
    expect(document.querySelector(".partner-confirmation .eyebrow")).toBeNull();

    const third = screen.getByRole("heading", {name: "Partner 3"}).closest("article")!;
    expect(third.textContent).toContain("2021");
    expect(third.textContent).toContain("2027");
    expect(within(third).queryByRole("link", {name: /http/})).toBeNull();

    expect(screen.getByRole("link", {name: new RegExp(bundles.en.Partners.update.action)})).toHaveAttribute("href", "/contact");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps the category count and does not add a relationship or confirmation line", async () => {
    listPublished.mockResolvedValue([row("1", "supporting")]);
    const {default: PartnersPage} = await import("@/app/[locale]/(public)/partners/page");
    render(await PartnersPage({params: Promise.resolve({locale: "zh-HK"})}));
    const paragraphs = document.querySelectorAll("#partners-supporting .partner-record-summary p");
    expect(paragraphs).toHaveLength(1);
    expect(paragraphs[0]?.textContent).not.toContain("由 WTIA 列為");
    expect(document.body.textContent).not.toContain("已由 WTIA 確認。");
    expect(document.querySelector(".partner-confirmation .eyebrow")).toBeNull();
    expect(screen.getByRole("heading", {name: "你是否代表以上機構？"})).toBeVisible();
  });

  it("renders the honest empty state, and no category nav, when nothing is published", async () => {
    listPublished.mockResolvedValue([]);
    const {default: PartnersPage} = await import("@/app/[locale]/(public)/partners/page");
    render(await PartnersPage({params: Promise.resolve({locale: "en"})}));
    expect(screen.queryByRole("navigation", {name: bundles.en.Partners.categories.label})).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(bundles.en.Partners.empty.title);
    expect(document.querySelectorAll(".partner-record-card")).toHaveLength(0);
  });

  it("says the list is unavailable, not empty, when the read fails", async () => {
    // A failed read is not "0 published partner records": that would state as fact
    // something the page could not check.
    listPublished.mockRejectedValue(new Error("TRANSIENT_DATABASE_READ"));
    const {default: PartnersPage} = await import("@/app/[locale]/(public)/partners/page");
    render(await PartnersPage({params: Promise.resolve({locale: "en"})}));
    expect(screen.getByRole("status")).toHaveTextContent(bundles.en.Partners.unavailable.title);
    expect(document.body.textContent).not.toContain(bundles.en.Partners.empty.title);
    expect(document.body.textContent).not.toMatch(/0 published partner records/i);
  });

  it.each([["en","Meet our partners"],["zh-HK","認識合作夥伴"]] as const)("uses public-facing %s partner introduction without internal audit language",async(locale,title)=>{
    listPublished.mockResolvedValue([row("synthetic","supporting")]);
    const {default:PartnersPage}=await import("@/app/[locale]/(public)/partners/page");
    render(await PartnersPage({params:Promise.resolve({locale})}));
    expect(screen.getByRole("heading",{name:title})).toBeVisible();
    const hero = document.querySelector(".page-hero");
    expect(hero?.querySelector("h1")).not.toBeNull();
    expect([...(hero?.querySelectorAll("p") ?? [])].map((paragraph) => paragraph.textContent?.trim())).toEqual([
      locale === "en" ? "Partner ecosystem" : "夥伴生態系統",
    ]);
    expect(document.querySelector(".partner-source-note .eyebrow")).toBeNull();
    expect(document.body.textContent).not.toContain(locale === "en"
      ? "Logos are not shown until written consent is confirmed for each organisation."
      : "在逐一取得書面同意前，不會展示標誌。");
    expect(document.body.textContent).not.toContain(locale === "en"
      ? "Logos stay off this page until written consent is confirmed for that organisation."
      : "在取得該機構書面同意前，本頁不展示標誌。");
    expect(document.querySelector("main")?.textContent??document.body.textContent).not.toMatch(/scraped logo wall|抓取而來的標誌牆|VERIFIED WTIA ARCHIVE|price_[a-z0-9]+/i);
  });

  it("builds indexable bilingual metadata", async () => {
    const {generateMetadata} = await import("@/app/[locale]/(public)/partners/page");
    const metadata = await generateMetadata({params: Promise.resolve({locale: "zh-HK"})});
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    expect(metadata.title).toBe(bundles["zh-HK"].Partners.metaTitle);
    expect(metadata.alternates?.canonical).toBe(new URL("/zh/partners", siteUrl).toString());
    expect(metadata.robots).toBeUndefined();
  });
});
