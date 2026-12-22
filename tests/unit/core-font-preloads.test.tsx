import {render} from "@testing-library/react";
import {describe, expect, it} from "vitest";

import {CoreFontPreloads} from "@/app/[locale]/fonts/core-font-preloads";
import {CORE_SHARDS, PRIMARY_ZH_ROUTES} from "@/app/[locale]/fonts/font-manifest";

describe("CoreFontPreloads", () => {
  it("renders nothing outside zh-HK", () => {
    render(<CoreFontPreloads locale="en" route="zh" />);
    expect(document.head.querySelectorAll('link[rel="preload"][as="font"]')).toHaveLength(0);
  });

  it.each([...PRIMARY_ZH_ROUTES])("preloads the %s route's own core shards at low priority", (route) => {
    const expected = CORE_SHARDS.filter((shard) => shard.id !== "shared" && shard.routes.includes(route));
    expect(expected.length).toBeGreaterThan(0);
    render(<CoreFontPreloads locale="zh-HK" route={route} />);
    const links = [...document.head.querySelectorAll('link[rel="preload"][as="font"]')];
    expect(links.map((link) => link.getAttribute("href"))).toEqual(expected.map((shard) => shard.url));
    for (const link of links) {
      expect(link).toHaveAttribute("type", "font/woff2");
      expect(link).toHaveAttribute("crossorigin", "anonymous");
      expect(link).toHaveAttribute("fetchpriority", "low");
    }
  });
});
