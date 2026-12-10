import en from "@/messages/en.json";
import zh from "@/messages/zh-HK.json";
import {render} from "@testing-library/react";
import type {ReactNode} from "react";
import {describe, expect, it, vi} from "vitest";

vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href}: {children: ReactNode; href: string}) => <a href={href}>{children}</a>,
}));

import {localizeNavigation, navigationGroups} from "@/config/navigation";
import {publicRoutes} from "@/config/public-routes";
import {wisetechIntegrationManifest} from "@/config/wisetech-integration-manifest";

const retained = new Set(
  wisetechIntegrationManifest
    .filter(({kind, disposition}) => kind === "route" && disposition === "retain")
    .map(({canonicalPath}) => canonicalPath),
);

function messageAt(bundle: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>(
    (current, segment) =>
      current === null || typeof current !== "object" ? undefined : (current as Record<string, unknown>)[segment],
    bundle,
  );
}

describe("navigation feature aside", () => {
  it("gives every canonical group one feature whose href is a retained public route", () => {
    expect(navigationGroups).toHaveLength(4);
    for (const group of navigationGroups) {
      expect(publicRoutes, group.id).toContain(group.feature.href);
      expect(retained.has(group.feature.href), group.id).toBe(true);
    }
    expect(navigationGroups.map((group) => group.feature.href)).toEqual([
      "/events", "/contact", "/ai-transparency", "/about/history",
    ]);
  });

  it("resolves every feature key in both bundles to a non-empty string", () => {
    for (const group of navigationGroups) {
      const keys: string[] = [group.feature.labelKey, group.feature.copyKey, group.feature.ctaKey];
      if ("titleKey" in group.feature) keys.push(group.feature.titleKey);
      for (const key of keys) {
        for (const [name, bundle] of [["en", en], ["zh-HK", zh]] as const) {
          const value = messageAt(bundle, `Navigation.${key}`);
          expect(typeof value, `${name}:${key}`).toBe("string");
          expect((value as string).trim().length, `${name}:${key}`).toBeGreaterThan(0);
        }
      }
    }
    expect(en.Navigation.feature.aboutWtia).not.toHaveProperty("title");
    expect(zh.Navigation.feature.aboutWtia).not.toHaveProperty("title");
    const aboutFeature = navigationGroups.find((group) => group.id === "about-wtia")?.feature;
    expect(aboutFeature !== undefined && "titleKey" in aboutFeature).toBe(false);
  });

  it("omits the About feature title element and keeps the other feature titles", async () => {
    const {MegaMenuPanel} = await import("@/components/layout/mega-menu-panel");
    const view = localizeNavigation((key) => {
      const value = messageAt(en, `Navigation.${key}`);
      if (typeof value !== "string") throw new Error(`Missing navigation key ${key}`);
      return value;
    });
    const about = view.groups.find((group) => group.id === "about-wtia");
    const events = view.groups.find((group) => group.id === "events-programmes");
    if (!about || !events) throw new Error("EXPECTED_NAVIGATION_GROUPS");
    const aboutPanel = render(
      <MegaMenuPanel group={about} exploreLabel="Explore" viewOverviewLabel="View overview" pathname="/about" onNavigate={() => undefined} />,
    );
    expect(aboutPanel.container.querySelector(".mega-feature-title")).toBeNull();
    expect(aboutPanel.container.textContent).toContain("The association");
    expect(aboutPanel.container.textContent).toContain("Read the history");
    expect(aboutPanel.container.textContent).not.toContain("Read the association's own record.");
    aboutPanel.unmount();
    const eventsPanel = render(
      <MegaMenuPanel group={events} exploreLabel="Explore" viewOverviewLabel="View overview" pathname="/events" onNavigate={() => undefined} />,
    );
    expect(eventsPanel.container.querySelector(".mega-feature-title")?.textContent).toBe("See what is open before you plan.");
  });

  it("resolves every group, column, and link labelKey in both bundles to a string", () => {
    // NavigationMessageKey is a hand-maintained union (config/navigation.ts) — a typo in it is a
    // valid TypeScript string literal, so nothing here catches it except walking every labelKey
    // the config actually carries against the real message bundles.
    const keys = new Set<string>();
    for (const group of navigationGroups) {
      keys.add(group.labelKey);
      for (const column of group.columns) {
        keys.add(column.labelKey);
        for (const link of column.links) keys.add(link.labelKey);
      }
    }
    for (const key of keys) {
      for (const [name, bundle] of [["en", en], ["zh-HK", zh]] as const) {
        expect(messageAt(bundle, `Navigation.${key}`), `${name}:${key}`).toBeTypeOf("string");
      }
    }
  });

  it("carries the feature into the localized view model", () => {
    const view = localizeNavigation((key) => `translated:${key}`);
    expect(view.groups[0]?.feature).toEqual({
      label: "translated:feature.eventsProgrammes.label",
      title: "translated:feature.eventsProgrammes.title",
      copy: "translated:feature.eventsProgrammes.copy",
      cta: "translated:feature.eventsProgrammes.cta",
      href: "/events",
    });
    expect(JSON.parse(JSON.stringify(view))).toEqual(view);
  });

  it("adds the shell chrome keys the donor grammar needs, in both bundles", () => {
    for (const key of [
      "Navigation.explore", "Navigation.viewOverview", "Navigation.search",
      "Navigation.brand.descriptor",
      "Navigation.mobile.priority", "Navigation.mobile.utilities", "Navigation.mobile.exploreEcosystem",
      "MarketingExtras.footerTagline", "Footer.legalLine", "Footer.brand.descriptor",
      "Footer.columns.explore", "Footer.columns.membership", "Footer.columns.about", "Footer.columns.contact",
      "Footer.newsletter.title",
      "Concierge.transparency",
    ]) {
      for (const [name, bundle] of [["en", en], ["zh-HK", zh]] as const) {
        expect(typeof messageAt(bundle, key), `${name}:${key}`).toBe("string");
      }
    }
    expect(messageAt(en, "MarketingExtras.footerTagline")).toBe("Technology + Wisdom. Hong\u00a0Kong + The World.");
    expect(messageAt(zh, "MarketingExtras.footerTagline")).toBe("科技 + 智慧。香港 + 世界。");
    expect(messageAt(en, "Navigation.links.media")).toBe("Media & Press");
    expect(messageAt(zh, "Navigation.links.media")).toBe("傳媒報道");
    expect(messageAt(en, "Concierge.launcher")).toBe("Ask WTIA");
    expect(messageAt(zh, "Concierge.launcher")).toBe("問 WTIA");
    expect(messageAt(en, "Footer.newsletter.title")).toBe("Questions? contact@hkwtia.org");
    expect(messageAt(zh, "Footer.newsletter.title")).toBe("查詢：contact@hkwtia.org");
    // The operator line is replaced by the D-10 descriptor; leaving it behind would let a
    // component keep rendering "Operated by WTIA" and pass parity.
    expect(messageAt(en, "Navigation.brand.operator")).toBeUndefined();
    expect(messageAt(en, "Footer.brand.operator")).toBeUndefined();
  });
});
