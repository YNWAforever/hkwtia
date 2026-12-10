import {createHash} from "node:crypto";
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
  const root = namespace.split(".").reduce<unknown>(
    (value, part) => (value as Record<string, unknown> | undefined)?.[part],
    bundles[locale],
  );
  return key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], root);
}

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async ({locale, namespace}: {locale: "en" | "zh-HK"; namespace: string}) =>
    (key: string) => String(messageAt(locale, namespace, key))),
}));
vi.mock("next/image", () => ({
  default: ({alt, src, priority, fill, unoptimized, ...props}: {
    alt: string;
    src: string;
    priority?: boolean;
    fill?: boolean;
    unoptimized?: boolean;
  }) => {
    void fill;
    void unoptimized;
    return <img alt={alt} data-priority={priority ? "true" : undefined} src={src} {...props} />;
  },
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({children, href, ...props}: {children: ReactNode; href: string}) => <a href={href} {...props}>{children}</a>,
}));

const HERO_PHOTO = "/images/history/2026-hong-kong-ict-awards-09-startup-group-038.jpg";
// Willy [t808u], 11 Dec 2026 03:13 HKT, approved this exact file as the homepage hero.
const HERO_PHOTO_SHA256 = "92a556b7f414baf9cc1537f87154cc9a7f4fd2406bed65157b8a923cd2f6d4e4";
const HERO_DERIVATIVE_SHA256 = {
  "480w": "ae283d8e8c0db0b0925fbc5984f9b1e86584d54e96921c2c1a80f4914ddea621",
  "960w": "2bcb440be458c3a24a87366c1d26655ca67f649fea03ebeaec62db7a5384b5bd",
  "1600w": "9fdc1e34aa91e800d583382eb22454de23637d87fe7c7287e9abd6edbd89cffc",
} as const;

describe("Hero", () => {
  it.each(["en", "zh-HK"] as const)("renders the donor top-scrim hero over the ICT Startup Award group photograph in %s", async (locale) => {
    const {Hero} = await import("@/components/home/hero");
    render(await Hero({locale}));

    const heading = screen.getByRole("heading", {level: 1, name: bundles[locale].Home.hero.title});
    expect(heading).toHaveAttribute("id", "hero-title");
    const section = heading.closest("section")!;
    expect(section).toHaveAttribute("aria-labelledby", "hero-title");
    expect(section).toHaveClass("hero");
    expect(section.querySelector(".hero-scrim")).not.toBeNull();
    expect(section.querySelector(".network-field")).not.toBeNull();

    const image = screen.getByRole("img", {name: bundles[locale].Home.hero.imageAlt});
    expect(image).toHaveAttribute("src", HERO_PHOTO);
    expect(image).toHaveClass("hero-image");
    expect(image).toHaveAttribute("fetchpriority", "high");
    expect(image).toHaveAttribute("loading", "eager");
    expect(image).toHaveAttribute("sizes", "100vw");
    const responsiveSource = image.closest("picture")?.querySelector("source") ?? null;
    expect(responsiveSource, "The hero should use precomputed responsive files without a cold optimizer request").not.toBeNull();
    expect(responsiveSource).toHaveAttribute("type", "image/webp");
    expect(responsiveSource).toHaveAttribute("sizes", "100vw");
    const preload = document.head.querySelector('link[rel="preload"][as="image"]');
    expect(preload, "Discover the responsive LCP image before the streamed hero body").not.toBeNull();
    expect(preload).toHaveAttribute("imagesrcset", responsiveSource!.getAttribute("srcset"));
    expect(preload).toHaveAttribute("imagesizes", "100vw");
    expect(preload).toHaveAttribute("fetchpriority", "high");
    expect(preload).toHaveAttribute("type", "image/webp");
    const entries = responsiveSource!.getAttribute("srcset")!.split(",").map(entry => entry.trim().split(" "));
    expect(entries.map(entry => entry[1])).toEqual(["480w", "960w", "1600w"]);
    const approved = readFileSync(resolve(process.cwd(), "public" + HERO_PHOTO));
    expect(createHash("sha256").update(approved).digest("hex")).toBe(HERO_PHOTO_SHA256);
    for (const [path, width] of entries) {
      expect(path).toBe(`/images/history/2026-hong-kong-ict-awards-09-startup-group-038-${width.slice(0, -1)}.webp`);
      const derivative = readFileSync(resolve(process.cwd(), "public" + path));
      expect(derivative.byteLength).toBeLessThan(approved.byteLength);
      expect(createHash("sha256").update(derivative).digest("hex")).toBe(HERO_DERIVATIVE_SHA256[width as keyof typeof HERO_DERIVATIVE_SHA256]);
    }


    const actions = section.querySelectorAll(".hero-actions a");
    // The primary action used to open /events?status=open, which is an empty list whenever no
    // event is accepting registrations -- the state production was in on 2026-10-05. A first
    // click must never land on an empty state, so the primary action now opens the route
    // finder on this page, and events stay one click away on their full listing.
    expect(actions).toHaveLength(3);
    expect(actions[0]).toHaveAttribute("href", "#pathways");
    expect(actions[0]).toHaveTextContent(bundles[locale].Home.hero.actions.findRoute);
    expect(actions[1]).toHaveAttribute("href", "/join");
    expect(actions[2]).toHaveAttribute("href", "/events");
    expect(actions[2]).toHaveTextContent(bundles[locale].Home.hero.actions.findEvent);

    const discover = screen.getByRole("link", {name: new RegExp(bundles[locale].Home.hero.discover)});
    expect(discover).toHaveAttribute("href", "#home-discover");
    expect(discover).toHaveClass("hero-scroll");
  });
});
