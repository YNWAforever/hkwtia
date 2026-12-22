import {render} from "@testing-library/react";
import {describe, expect, it} from "vitest";

import {CoreFontPreloads} from "@/app/[locale]/fonts/core-font-preloads";
import {PRIMARY_ZH_ROUTES, ROUTE_FONTS} from "@/app/[locale]/fonts/font-manifest";

describe("CoreFontPreloads", () => {
  it("renders nothing outside zh-HK", () => {
    const {container} = render(<CoreFontPreloads locale="en" route="zh" />);
    expect(document.head.querySelectorAll('link[rel="preload"][as="font"]')).toHaveLength(0);
    expect(container.querySelector("[data-core-font]")).toBeNull();
  });

  it.each([...PRIMARY_ZH_ROUTES])("preloads the %s route's single font file at low priority and marks the route family", (route) => {
    const font = ROUTE_FONTS.find((candidate) => candidate.route === route);
    expect(font).toBeDefined();
    expect(font!.family).toContain("Noto Sans TC");
    const {container} = render(<CoreFontPreloads locale="zh-HK" route={route} />);
    const links = [...document.head.querySelectorAll('link[rel="preload"][as="font"]')];
    expect(links.map((link) => link.getAttribute("href"))).toEqual([font!.url]);
    for (const link of links) {
      expect(link).toHaveAttribute("type", "font/woff2");
      expect(link).toHaveAttribute("crossorigin", "anonymous");
      expect(link).toHaveAttribute("fetchpriority", "low");
    }
    const marker = container.querySelector("[data-core-font]");
    expect(marker).not.toBeNull();
    expect(marker).toHaveAttribute("data-core-font", route);
    expect(marker).toHaveAttribute("hidden");
  });
});
