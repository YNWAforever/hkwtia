import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {act, fireEvent, render, screen} from "@testing-library/react";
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
  getTranslations: vi.fn(async ({locale, namespace}: {locale: "en" | "zh-HK"; namespace: string}) => {
    const translate = (key: string) => String(messageAt(locale, namespace, key));
    translate.raw = translate;
    return translate;
  }),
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

const SLIDES = [
  {
    src: "/images/history/2026-hong-kong-ict-awards-09-startup-group-038.jpg",
    sha256: "92a556b7f414baf9cc1537f87154cc9a7f4fd2406bed65157b8a923cd2f6d4e4",
    widths: ["480w", "768w", "960w", "1600w"],
  },
  {
    src: "/images/history/2026-tech-to-connect-forum-ict-moderator-640.jpg",
    sha256: "ff4a77eccbedba5fc77fee29dc65fb27b64df16bbd8fdf031533eab4715bcaea",
    widths: ["480w", "768w", "960w", "1400w"],
  },
] as const;

const DERIVATIVE_SHA256: Readonly<Record<string, string>> = {
  "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-480.webp": "ae283d8e8c0db0b0925fbc5984f9b1e86584d54e96921c2c1a80f4914ddea621",
  "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-768.webp": "acc3cde0e4a8a0ff7bac6eb4d3ff75d9664ef04caa7d452680d696d3a9d11f4e",
  "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-960.webp": "2bcb440be458c3a24a87366c1d26655ca67f649fea03ebeaec62db7a5384b5bd",
  "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-1600.webp": "9fdc1e34aa91e800d583382eb22454de23637d87fe7c7287e9abd6edbd89cffc",
  "/images/history/2026-tech-to-connect-forum-ict-moderator-640-480.webp": "0d32dd30ae659fc45855687967da43d688793705d3bd31ac345b82a32a531e50",
  "/images/history/2026-tech-to-connect-forum-ict-moderator-640-768.webp": "ce0e7c0a8be2441eba35911b8b914ff938c0aa52ab4bdf84bbb967ce330df797",
  "/images/history/2026-tech-to-connect-forum-ict-moderator-640-960.webp": "6f7c2f065a3005b83c8bfa936180b3e27d7bbd207aa1a63d97861e650f3209df",
  "/images/history/2026-tech-to-connect-forum-ict-moderator-640-1400.webp": "7d4126ea1457737126156dc1796303e9b72642dcc7f30da4c8269c11f6f51708",
  "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-480.avif": "f1cd5f3c3bd05da95eb04d5b48b33e2df71722e5ed2ce5b957c83365ad8e9bf9",
  "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-768.avif": "dd155f2a7f5d3de4334396bdbe0c23b48fedac93caa244e802142e089a7ab1a5",
  "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-960.avif": "cc5cfa601dc1ba2e55159e01d88813ad5dc2917abb847b50b38af2d94c51949f",
  "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-1600.avif": "687353c38dbffb1063491bb1e778964d290f26bd52542cfdac1543ee52c8251d",
  "/images/history/2026-tech-to-connect-forum-ict-moderator-640-480.avif": "f32c8cfe9c6a2a62740ace7bee9e50c08c317df45a85d057902b00c4c0caf289",
  "/images/history/2026-tech-to-connect-forum-ict-moderator-640-768.avif": "d7c32cb81eabfe0bf3850e453c01de80f94ea04b9d6a9db5850ee0790bb56692",
  "/images/history/2026-tech-to-connect-forum-ict-moderator-640-960.avif": "0f6245aafef204d7b8441f14fda365ae75000928a45e8aaa7a93ab6fff513fa5",
  "/images/history/2026-tech-to-connect-forum-ict-moderator-640-1400.avif": "8412557ae9791772ebfce93f33898acc3f643aa8e2d21237420c81cc26153ad6",
};

function sha256(path: string) {
  return createHash("sha256").update(readFileSync(resolve(process.cwd(), path))).digest("hex");
}

describe("Hero", () => {
  it.each(["en", "zh-HK"] as const)("renders the two-slide hero over the approved photographs in %s", async (locale) => {
    const {Hero} = await import("@/components/home/hero");
    render(await Hero({locale}));

    const heading = screen.getByRole("heading", {level: 1, name: bundles[locale].Home.hero.title});
    expect(screen.getAllByRole("heading", {level: 1})).toHaveLength(1);
    expect(heading).toHaveAttribute("id", "hero-title");
    const section = heading.closest("section")!;
    expect(section).toHaveAttribute("aria-labelledby", "hero-title");
    expect(section).toHaveClass("hero");
    expect(section.querySelector(".hero-scrim")).not.toBeNull();
    expect(section.querySelector(".network-field")).not.toBeNull();
    expect(section.querySelector("figcaption")).toBeNull();
    expect(section.querySelector("video")).toBeNull();
    expect(section.innerHTML).not.toContain("welcome-wide-122");
    expect(section.innerHTML).not.toContain("kickoff-184");
    expect(section.innerHTML).not.toContain("ict-674");

    const alts = [
      bundles[locale].Home.hero.slides.startupGroup,
      bundles[locale].Home.hero.slides.moderator,
    ];
    const photos = section.querySelectorAll("img.hero-slide-photo");
    expect(photos).toHaveLength(1);
    const firstSlide = SLIDES[0];
    expect(photos[0]).toHaveAttribute("src", firstSlide.src);
    expect(photos[0]).toHaveAttribute("alt", alts[0]);
    expect(sha256("public" + firstSlide.src)).toBe(firstSlide.sha256);
    const firstSources = [...(photos[0]!.closest("picture")?.querySelectorAll("source") ?? [])];
    expect(firstSources, "Each slide uses precomputed responsive files").toHaveLength(2);
    expect(firstSources.map((source) => source.getAttribute("type"))).toEqual(["image/avif", "image/webp"]);
    const approved = readFileSync(resolve(process.cwd(), "public" + firstSlide.src));
    for (const source of firstSources) {
      expect(source).toHaveAttribute("sizes", "100vw");
      const extension = source.getAttribute("type") === "image/avif" ? "avif" : "webp";
      const entries = source.getAttribute("srcset")!.split(",").map(entry => entry.trim().split(" "));
      expect(entries.map(entry => entry[1])).toEqual([...firstSlide.widths]);
      for (const [path, width] of entries) {
        expect(path).toBe(firstSlide.src.replace(/\.jpg$/, `-${width.slice(0, -1)}.${extension}`));
        const derivative = readFileSync(resolve(process.cwd(), "public" + path));
        expect(derivative.byteLength).toBeLessThan(approved.byteLength);
        expect(createHash("sha256").update(derivative).digest("hex")).toBe(DERIVATIVE_SHA256[path]);
      }
    }
    const image = screen.getByRole("img", {name: alts[0]});
    expect(image).toHaveClass("hero-image");
    expect(image).toHaveAttribute("fetchpriority", "high");
    expect(image).toHaveAttribute("loading", "eager");
    expect(image).toHaveAttribute("sizes", "100vw");
    expect(screen.queryByRole("img", {name: alts[1]})).toBeNull();
    const responsiveSource = image.closest("picture")?.querySelector("source") ?? null;
    const preload = document.head.querySelector('link[rel="preload"][as="image"]');
    expect(preload, "Discover the first slide before the streamed hero body").not.toBeNull();
    expect(document.head.querySelectorAll('link[rel="preload"][as="image"]')).toHaveLength(1);
    expect(preload).toHaveAttribute("imagesrcset", responsiveSource!.getAttribute("srcset"));
    expect(preload).toHaveAttribute("imagesizes", "100vw");
    expect(preload).toHaveAttribute("fetchpriority", "high");
    expect(preload).toHaveAttribute("type", "image/avif");
    expect(preload).toHaveAttribute("href", "/images/history/2026-hong-kong-ict-awards-09-startup-group-038-768.avif");
    expect(preload!.getAttribute("imagesrcset")).not.toContain("ict-moderator");

    expect(screen.getByRole("button", {name: bundles[locale].Home.hero.slideshow.previous})).toBeInTheDocument();
    expect(screen.getByRole("button", {name: bundles[locale].Home.hero.slideshow.next})).toBeInTheDocument();
    expect(screen.getByRole("button", {name: bundles[locale].Home.hero.slideshow.pause})).toBeInTheDocument();
    expect(section.querySelector(".hero-slideshow-controls")).not.toHaveTextContent(alts[0]!);
    expect(section.querySelector(".hero-slideshow-status")).toHaveClass("sr-only");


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

  it("moves to the moderator photograph with the next control and back again", async () => {
    const {Hero} = await import("@/components/home/hero");
    render(await Hero({locale: "en"}));
    const next = bundles.en.Home.hero.slideshow.next;
    const previous = bundles.en.Home.hero.slideshow.previous;
    fireEvent.click(screen.getByRole("button", {name: next}));
    const moderator = screen.getByRole("img", {name: bundles.en.Home.hero.slides.moderator});
    expect(moderator).toHaveAttribute("src", SLIDES[1].src);
    const sources = [...(moderator.closest("picture")?.querySelectorAll("source") ?? [])];
    expect(sources.map((source) => source.getAttribute("type"))).toEqual(["image/avif", "image/webp"]);
    for (const source of sources) {
      const entries = source.getAttribute("srcset")!.split(",").map(entry => entry.trim().split(" "));
      expect(entries.map(entry => entry[1])).toEqual([...SLIDES[1].widths]);
      for (const [path] of entries) {
        expect(createHash("sha256").update(readFileSync(resolve(process.cwd(), "public" + path))).digest("hex")).toBe(DERIVATIVE_SHA256[path]);
      }
    }
    expect(screen.queryByRole("img", {name: bundles.en.Home.hero.slides.startupGroup})).toBeNull();
    expect(screen.getByRole("heading", {level: 1, name: bundles.en.Home.hero.title})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name: previous}));
    expect(screen.getByRole("img", {name: bundles.en.Home.hero.slides.startupGroup})).toHaveAttribute("src", SLIDES[0].src);
  });

  it("defers mounting the second hero photograph until the preload window", async () => {
    vi.useFakeTimers();
    try {
      const {Hero} = await import("@/components/home/hero");
      const {container} = render(await Hero({locale: "en"}));
      expect(container.querySelectorAll("img.hero-slide-photo")).toHaveLength(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5999);
      });
      expect(container.querySelectorAll("img.hero-slide-photo")).toHaveLength(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(container.querySelectorAll("img.hero-slide-photo")).toHaveLength(2);
      expect(screen.queryByRole("img", {name: bundles.en.Home.hero.slides.moderator})).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("auto-advances after 8 seconds and holds still when paused", async () => {
    vi.useFakeTimers();
    try {
      const {Hero} = await import("@/components/home/hero");
      render(await Hero({locale: "en"}));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(7999);
      });
      expect(screen.getByRole("img", {name: bundles.en.Home.hero.slides.startupGroup})).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(screen.getByRole("img", {name: bundles.en.Home.hero.slides.moderator})).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", {name: bundles.en.Home.hero.slideshow.pause}));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(16000);
      });
      expect(screen.getByRole("img", {name: bundles.en.Home.hero.slides.moderator})).toBeInTheDocument();
      expect(screen.getByRole("button", {name: bundles.en.Home.hero.slideshow.play})).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not auto-advance when the visitor prefers reduced motion", async () => {
    const matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("reduce"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal("matchMedia", matchMedia);
    vi.useFakeTimers();
    try {
      const {Hero} = await import("@/components/home/hero");
      render(await Hero({locale: "zh-HK"}));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(16000);
      });
      expect(screen.getByRole("img", {name: bundles["zh-HK"].Home.hero.slides.startupGroup})).toBeInTheDocument();
      expect(screen.queryByRole("button", {name: bundles["zh-HK"].Home.hero.slideshow.pause})).toBeNull();
      expect(screen.queryByRole("button", {name: bundles["zh-HK"].Home.hero.slideshow.play})).toBeNull();
      fireEvent.click(screen.getByRole("button", {name: bundles["zh-HK"].Home.hero.slideshow.next}));
      expect(screen.getByRole("img", {name: bundles["zh-HK"].Home.hero.slides.moderator})).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("names the play and pause actions without a contradictory pressed state", async () => {
    const {Hero} = await import("@/components/home/hero");
    render(await Hero({locale: "en"}));

    const pause = screen.getByRole("button", {name: bundles.en.Home.hero.slideshow.pause});
    expect(pause).not.toHaveAttribute("aria-pressed");
    fireEvent.click(pause);
    const play = screen.getByRole("button", {name: bundles.en.Home.hero.slideshow.play});
    expect(play).not.toHaveAttribute("aria-pressed");
  });

  it("keeps automatic rotation silent while announcing manual slide changes", async () => {
    vi.useFakeTimers();
    try {
      const {Hero} = await import("@/components/home/hero");
      render(await Hero({locale: "en"}));
      const slideshow = bundles.en.Home.hero.slideshow;
      const status = (current: number) => slideshow.status.replaceAll("{current}", String(current)).replaceAll("{total}", "2");
      const visibleStatus = document.querySelector(".hero-slideshow-status");
      expect(visibleStatus).toHaveAttribute("aria-live", "off");
      expect(screen.getByRole("status")).toHaveTextContent("");

      fireEvent.click(screen.getByRole("button", {name: slideshow.next}));
      expect(screen.getByRole("img", {name: bundles.en.Home.hero.slides.moderator})).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(status(2));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      expect(screen.getByRole("img", {name: bundles.en.Home.hero.slides.startupGroup})).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("");
      expect(visibleStatus).toHaveAttribute("aria-live", "off");
    } finally {
      vi.useRealTimers();
    }
  });
});
