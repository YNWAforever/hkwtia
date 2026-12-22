import {existsSync, readFileSync, statSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";

import {describe, expect, it} from "vitest";

import {CORE_UNICODE_RANGE, EXTENDED_UNICODE_RANGE, FONT_FILES, LATIN_UNICODE_RANGE} from "@/app/[locale]/fonts/font-manifest";
import nextConfig from "@/next.config";

const globals = readFileSync(resolve(process.cwd(), "app/globals.css"), "utf8");
const tailwind = readFileSync(resolve(process.cwd(), "tailwind.config.ts"), "utf8");
const rootLayout = readFileSync(resolve(process.cwd(), "app/[locale]/layout.tsx"), "utf8");
const publicLayout = readFileSync(resolve(process.cwd(), "app/[locale]/(public)/layout.tsx"), "utf8");
const require = createRequire(import.meta.url);
const loadFont = require("next/dist/compiled/@next/font/dist/fontkit").default as (buffer: Buffer) => {
  hasGlyphForCodePoint(codePoint: number): boolean;
  variationAxes: Record<string, {min: number; max: number; default: number}>;
};

function parseUnicodeRange(value: string): Set<number> {
  const codePoints = new Set<number>();
  for (const token of value.split(",")) {
    const [start, end] = token.replace(/^U\+/i, "").split("-").map((part) => Number.parseInt(part, 16));
    for (let codePoint = start; codePoint <= (end ?? start); codePoint += 1) codePoints.add(codePoint);
  }
  return codePoints;
}

// Donor app/globals.css :root blocks at f91ecc5, values verbatim (spec §4.1 plus the
// readability and revision passes that later rules depend on; errata E-10).
const donorTokens = {
  "--wt-ink": "#0f4c81",
  "--wt-ink-soft": "#1a4f82",
  "--wt-paper": "#f6f6f6",
  "--wt-paper-bright": "#ffffff",
  "--wt-stone": "#e0dede",
  "--wt-steel": "#646464",
  "--wt-cyan": "#1a80b6",
  "--wt-jade": "#5188bf",
  "--wt-amber": "#f2d58f",
  "--wt-blue": "#729bb5",
  "--wt-violet": "#457495",
  "--wt-line": "rgba(51, 51, 51, 0.16)",
  "--wt-line-light": "rgba(255, 255, 255, 0.2)",
  "--wt-shadow": "0 32px 90px rgba(15, 76, 129, 0.14)",
  "--wt-focus": "#ff5c4d",
  "--wt-accent-text": "#315f82",
  "--wt-reading-width": "68ch",
  "--wt-heading-display": "clamp(54px, 6.5vw, 104px)",
  "--wt-heading-section": "clamp(44px, 5.2vw, 78px)",
  "--wt-heading-card": "clamp(29px, 3vw, 44px)",
};

// Integer-rounded HSL conversions of the donor hex values (spec §4.1, errata E-12).
// --secondary and --shell-blue are darkened to 37% lightness for AA contrast (axe finding),
// not exact conversions; --wt-cyan is unaffected.
const retunedTriplets = {
  "--background": "0 0% 96%",
  "--foreground": "208 79% 28%",
  "--card": "0 0% 100%",
  "--popover": "0 0% 100%",
  "--primary": "209 67% 31%",
  "--secondary": "201 75% 37%",
  "--muted-foreground": "0 0% 39%",
  "--accent": "42 79% 75%",
  "--accent-foreground": "208 79% 28%",
  "--border": "0 3% 87%",
  "--input": "0 3% 87%",
  "--ring": "209 67% 31%",
  "--shell-canvas": "0 0% 96%",
  "--shell-raised": "0 0% 100%",
  "--shell-ink": "208 79% 28%",
  "--shell-muted": "0 0% 39%",
  "--shell-navy": "208 79% 28%",
  "--shell-blue": "201 75% 37%",
  "--shell-accent": "42 79% 75%",
  "--shell-border": "0 3% 87%",
  "--shell-shadow-lg": "0 32px 90px rgba(15, 76, 129, 0.14)",
  "--shell-focus": "209 67% 31%",
  "--shell-content": "1440px",
};

function declaration(name: string) {
  const match = globals.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, "m"));
  return match?.[1].trim();
}

describe("WiseTech design tokens", () => {
  it.each(Object.entries(donorTokens))("defines %s with the donor value", (name, value) => {
    expect(declaration(name)).toBe(value);
  });

  it.each(Object.entries(retunedTriplets))("retunes %s to the donor palette", (name, value) => {
    expect(declaration(name)).toBe(value);
  });

  it("adopts the donor type stacks with the Chinese fallbacks appended", () => {
    expect(declaration("--font-serif")).toBe('"Avenir", "Avenir Next", "Noto Sans TC", "Noto Sans", sans-serif');
    expect(declaration("--font-sans")).toBe(
      '"Avenir Next", Avenir, "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif',
    );
    expect(globals).toContain("h1, h2 { font-family: var(--font-serif); font-weight: 500; letter-spacing: -0.045em; }");
    expect(globals).toContain("h3 { letter-spacing: -0.025em; }");
    expect(globals).not.toContain("h1, h2, h3 { font-family");
  });

  it("does not depend on remote fonts at build time or embed Avenir", () => {
    expect(rootLayout).not.toContain("next/font/google");
    expect(rootLayout).not.toContain("next/font/local");
    expect(rootLayout).not.toContain("Noto_Sans_TC");
    expect(rootLayout).not.toContain("Playfair");
    expect(rootLayout).not.toMatch(/Avenir.*\.woff/i);
    expect(rootLayout).toContain('import "../fonts.css"');
    expect(rootLayout).toContain('fetchPriority="low"');
    expect(rootLayout).toContain('crossOrigin="anonymous"');
  });

  it("self-hosts size-budgeted Latin, core and extended subset faces with disjoint unicode ranges", () => {
    const fontsCss = readFileSync(resolve(process.cwd(), "app/fonts.css"), "utf8");
    const latinFontPath = resolve(process.cwd(), `public${FONT_FILES.latin}`);
    const coreFontPath = resolve(process.cwd(), `public${FONT_FILES.core}`);
    const extendedFontPath = resolve(process.cwd(), `public${FONT_FILES.extended}`);
    const licensePath = resolve(process.cwd(), "public/fonts/OFL-NotoSansTC.txt");
    expect(fontsCss.match(/@font-face\s*\{/g)).toHaveLength(3);
    expect(fontsCss).toContain("font-family: \"Noto Sans TC\";");
    expect(fontsCss).toContain("font-weight: 100 900;");
    expect(fontsCss).toContain("font-display: swap;");
    expect(fontsCss).toContain(`src: url("${FONT_FILES.latin}") format("woff2");`);
    expect(fontsCss).toContain(`src: url("${FONT_FILES.core}") format("woff2");`);
    expect(fontsCss).toContain(`src: url("${FONT_FILES.extended}") format("woff2");`);
    expect(fontsCss).toContain(`unicode-range: ${LATIN_UNICODE_RANGE};`);
    expect(fontsCss).toContain(`unicode-range: ${CORE_UNICODE_RANGE};`);
    expect(fontsCss).toContain(`unicode-range: ${EXTENDED_UNICODE_RANGE};`);
    expect(rootLayout).toContain("FONT_FILES");
    expect(rootLayout).not.toContain("Noto_Sans_TC");
    expect(existsSync(latinFontPath)).toBe(true);
    expect(existsSync(coreFontPath)).toBe(true);
    expect(existsSync(extendedFontPath)).toBe(true);
    expect(existsSync(licensePath)).toBe(true);
    expect(statSync(latinFontPath).size).toBeGreaterThan(10 * 1024);
    expect(statSync(coreFontPath).size).toBeGreaterThan(140 * 1024);
    expect(statSync(extendedFontPath).size).toBeGreaterThan(250 * 1024);
    expect(statSync(latinFontPath).size + statSync(coreFontPath).size + statSync(extendedFontPath).size).toBeLessThan(512 * 1024);
    expect(readFileSync(licensePath, "utf8")).toContain("SIL OPEN FONT LICENSE");

    const latinFont = loadFont(readFileSync(latinFontPath));
    const coreFont = loadFont(readFileSync(coreFontPath));
    const extendedFont = loadFont(readFileSync(extendedFontPath));
    expect(latinFont.variationAxes.wght).toMatchObject({min: 100, max: 900});
    expect(coreFont.variationAxes.wght).toMatchObject({min: 100, max: 900});
    expect(extendedFont.variationAxes.wght).toMatchObject({min: 100, max: 900});
    expect(latinFont.hasGlyphForCodePoint("A".codePointAt(0)!)).toBe(true);
    expect(latinFont.hasGlyphForCodePoint("中".codePointAt(0)!)).toBe(true);
    expect(latinFont.hasGlyphForCodePoint("大".codePointAt(0)!)).toBe(false);
    expect(coreFont.hasGlyphForCodePoint("A".codePointAt(0)!)).toBe(false);
    expect(coreFont.hasGlyphForCodePoint("大".codePointAt(0)!)).toBe(true);
    expect(extendedFont.hasGlyphForCodePoint("A".codePointAt(0)!)).toBe(false);
    expect(extendedFont.hasGlyphForCodePoint("好".codePointAt(0)!)).toBe(true);

    const faces = [
      {font: latinFont, range: parseUnicodeRange(LATIN_UNICODE_RANGE)},
      {font: coreFont, range: parseUnicodeRange(CORE_UNICODE_RANGE)},
      {font: extendedFont, range: parseUnicodeRange(EXTENDED_UNICODE_RANGE)},
    ];
    const union = new Set<number>();
    let total = 0;
    for (const face of faces) {
      total += face.range.size;
      for (const codePoint of face.range) {
        expect(union.has(codePoint)).toBe(false);
        union.add(codePoint);
      }
    }
    expect(union.size).toBe(total);

    for (const messageFile of ["messages/en.json", "messages/zh-HK.json"]) {
      const messages = readFileSync(resolve(process.cwd(), messageFile), "utf8");
      const missing = [...new Set([...messages].filter((character) => {
        const codePoint = character.codePointAt(0)!;
        if (codePoint < 0x20) return false;
        return !faces.some((face) => face.range.has(codePoint) && face.font.hasGlyphForCodePoint(codePoint));
      }))];
      expect(missing, `${messageFile} contains glyphs missing from the local fonts`).toEqual([]);
    }
  });

  it("caches content-hashed font files immutably", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const fontRule = rules.find((rule) => rule.source === "/fonts/:path*");
    expect(fontRule?.headers).toContainEqual({
      key: "Cache-Control",
      value: "public, max-age=31536000, immutable",
    });
  });

  it("exposes the tokens, breakpoints and families through Tailwind", () => {
    expect(tailwind).toContain('ink: "var(--wt-ink)"');
    expect(tailwind).toContain('inkSoft: "var(--wt-ink-soft)"');
    expect(tailwind).toContain('violet: "var(--wt-violet)"');
    expect(tailwind).toContain('"wt-xl": {max: "1320px"}');
    expect(tailwind).toContain('"wt-md": {max: "820px"}');
    expect(tailwind).toContain('serif: ["var(--font-serif)"]');
    expect(tailwind).toContain('sans: ["var(--font-sans)"]');
  });

  it("puts Noto Sans TC first under zh-HK and leaves the English Avenir stack", () => {
    const zh = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
    expect(globals).toContain(`html[lang="zh-HK"]`);
    expect(globals).toContain(`--font-sans: ${zh}`);
    expect(globals).toContain(`--font-serif: ${zh}`);
    expect(declaration("--font-sans")).toContain('"Avenir Next", Avenir');
    expect(rootLayout).not.toMatch(/Avenir.*\.woff/i);
    const experience = readFileSync(resolve(process.cwd(), "app/styles/wisetech-experience.css"), "utf8");
    const chrome = readFileSync(resolve(process.cwd(), "app/styles/wisetech-chrome.css"), "utf8");
    expect(experience).toContain(`--font-display-zh: ${zh}`);
    expect(chrome).toContain(`.site-root[lang^="zh"] {\n  font-family: ${zh};`);
  });

  it("marks the public wrapper with the design's Traditional Chinese language tag", () => {
    expect(publicLayout).toContain('className="site-root"');
    expect(publicLayout).toContain('"zh-Hant-HK"');
  });
});
