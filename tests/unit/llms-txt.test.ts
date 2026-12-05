import {describe, expect, it} from "vitest";

import {publicRoutes} from "@/config/public-routes";
import {LLMS_TXT} from "@/lib/seo/llms-txt";

// llmstxt.org shape: exactly one H1, a blockquote summary, then H2 sections of
// `- [Title](url): note` links. Answer engines read this file as the site's own summary.
describe("llms.txt", () => {
  const lines = LLMS_TXT.split("\n");

  it("has one H1 and a blockquote summary straight after it", () => {
    expect(lines.filter((line) => /^# /.test(line))).toHaveLength(1);
    const firstContent = lines.slice(1).find((line) => line.trim() !== "");
    expect(firstContent).toMatch(/^> /);
  });

  it("links every indexable public page in both locales, as markdown links", () => {
    const linked = new Set([...LLMS_TXT.matchAll(/\]\((https:\/\/hkwtia\.org[^)]*)\)/g)].map((m) => m[1]));
    const indexable = publicRoutes.filter((route) => route !== "/ai-ops" && route !== "/launchpad" && route !== "/join");
    for (const route of indexable) {
      expect(linked, route).toContain(`https://hkwtia.org${route === "/" ? "/" : route}`);
      expect(linked, `/zh${route}`).toContain(`https://hkwtia.org${route === "/" ? "/zh" : `/zh${route}`}`);
    }
  });

  it("carries no internal working notes", () => {
    expect(LLMS_TXT).not.toMatch(/go-live|Willy Approve|Claire|\bt\d{3}[a-z]\d{3,4}\b|\bQ11\b|\bdraft\b|TODO|TBC/i);
  });
});
