import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {render, screen} from "@testing-library/react";
import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";

const bundles = {
  en: JSON.parse(readFileSync(resolve(process.cwd(), "messages/en.json"), "utf8")),
  "zh-HK": JSON.parse(readFileSync(resolve(process.cwd(), "messages/zh-HK.json"), "utf8")),
} as const;

function messageAt(locale: "en" | "zh-HK", namespace: string, key: string): unknown {
  const root = namespace.split(".").reduce<unknown>((v, p) => (v as Record<string, unknown> | undefined)?.[p], bundles[locale]);
  return key.split(".").reduce<unknown>(
    (v, p) => (v as Record<string, unknown> | undefined)?.[p],
    root,
  );
}

const loadImpactMetrics = vi.hoisted(() => vi.fn());

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async ({locale, namespace}: {locale: "en" | "zh-HK"; namespace: string}) =>
    Object.assign(
      (key: string, values?: Record<string, string | number>) => {
        const raw = String(messageAt(locale, namespace, key));
        return Object.entries(values ?? {}).reduce((text, [name, replacement]) => text.replace(`{${name}}`, String(replacement)), raw);
      },
      {raw: (key: string) => messageAt(locale, namespace, key)},
    )),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
}));
vi.mock("@/lib/home/impact-metrics", () => ({loadImpactMetrics}));

const removedLeadIn = [
  "Published evidence",
  "Clear facts, with their context attached.",
  "These figures describe available WTIA programme, event and network records. They are not presented as current Association-wide totals.",
  "Source note",
  "Source: hkwtia.org published records.",
  "Definition: published partner records across supporting, regional and media categories",
  "Definition: regions represented in the most recent Asia Smart Innovation Awards edition with a recorded count",
  "Definition: completed WTIA events published on this site",
] as const;

describe("ImpactEvidence", () => {
  it("keeps numbers, labels and dates, and drops the staff lead-in", async () => {
    loadImpactMetrics.mockResolvedValueOnce({
      pastEvents: {value: 3, asOf: new Date("2026-09-01T00:00:00.000Z")},
      publishedPartners: {value: 79, asOf: new Date("2026-12-10T00:00:00.000Z")},
      asaRegions: {value: 16, year: 2024},
    });
    const {ImpactEvidence} = await import("@/components/home/impact-evidence");
    render(await ImpactEvidence({locale: "en"}));

    expect(screen.getByText("79")).toBeInTheDocument();
    expect(screen.getByText(bundles.en.Home.impact.publishedPartners.label)).toBeInTheDocument();
    expect(screen.getByText("As of December 10, 2026")).toBeInTheDocument();
    expect(screen.getByText("16")).toBeInTheDocument();
    expect(screen.getByText(bundles.en.Home.impact.asaRegions.label)).toBeInTheDocument();
    expect(screen.getByText("2024 edition")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText(bundles.en.Home.impact.pastEvents.label)).toBeInTheDocument();
    const pastPeriod = screen.getByText("As of September 1, 2026");
    expect(pastPeriod.closest("small")?.textContent).toBe("As of September 1, 2026");
    expect(screen.getByText(bundles.en.Home.impact.sourceLink)).toBeInTheDocument();
    expect(bundles.en.Home.impact.pastEvents).not.toHaveProperty("definition");
    expect(bundles["zh-HK"].Home.impact.pastEvents).not.toHaveProperty("definition");
    for (const line of removedLeadIn) expect(screen.queryByText(line)).not.toBeInTheDocument();
  });

  it("keeps the Chinese past-events number, label and date without the definition", async () => {
    loadImpactMetrics.mockResolvedValueOnce({
      pastEvents: {value: 3, asOf: new Date("2026-09-01T00:00:00.000Z")},
      publishedPartners: null,
      asaRegions: null,
    });
    const {ImpactEvidence} = await import("@/components/home/impact-evidence");
    render(await ImpactEvidence({locale: "zh-HK"}));

    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText(bundles["zh-HK"].Home.impact.pastEvents.label)).toBeInTheDocument();
    const period = screen.getByText("截至 2026年9月1日");
    expect(period.closest("small")?.textContent).toBe("截至 2026年9月1日");
    expect(screen.queryByText("定義：本網站已發布的已完成 WTIA 活動")).not.toBeInTheDocument();
  });

  it("embedded, sits in the archive strip without its own heading", async () => {
    loadImpactMetrics.mockResolvedValueOnce({
      pastEvents: {value: 3, asOf: new Date("2026-09-01T00:00:00.000Z")},
      publishedPartners: null,
      asaRegions: null,
    });
    const {ImpactEvidence} = await import("@/components/home/impact-evidence");
    const {container} = render(await ImpactEvidence({locale: "en", embedded: true}));

    expect(container.querySelector("section")).toBeNull();
    expect(container.querySelector(".evidence-strip")).not.toBeNull();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText(bundles.en.Home.impact.pastEvents.label)).toBeInTheDocument();
    expect(screen.getByText("As of September 1, 2026").closest("small")?.textContent).toBe("As of September 1, 2026");
    expect(screen.queryByText("Definition: completed WTIA events published on this site")).not.toBeInTheDocument();
    expect(screen.queryByText("Published evidence")).not.toBeInTheDocument();
  });

  it("renders nothing when every tile is omitted", async () => {
    loadImpactMetrics.mockResolvedValueOnce({pastEvents: null, publishedPartners: null, asaRegions: null});
    const {ImpactEvidence} = await import("@/components/home/impact-evidence");
    const {container} = render(await ImpactEvidence({locale: "en"}) ?? <></>);

    expect(container).toBeEmptyDOMElement();
  });
});
