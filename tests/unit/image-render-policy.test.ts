import {readdirSync, readFileSync} from "node:fs";
import {join, relative, resolve} from "node:path";
import {describe, expect, it} from "vitest";

function componentFiles(directory: string): string[] {
  return readdirSync(directory, {withFileTypes: true}).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return componentFiles(path);
    return entry.isFile() && path.endsWith(".tsx") ? [path] : [];
  });
}

const sources = ["app", "components"]
  .flatMap((root) => componentFiles(resolve(process.cwd(), root)))
  .map((path) => relative(process.cwd(), path).replaceAll("\\", "/"))
  .sort();

const revocationAwareConsumers = new Set([
  "app/[locale]/(admin)/admin/media/page.tsx",
  // Phase B2 (D-11): the public member page and its directory card render the logo the member
  // uploaded, which is the same private-delivery reference — the optimizer cannot fetch a signed,
  // short-lived asset, and going through it would also outlive an archived row.
  "app/[locale]/(public)/members/[slug]/page.tsx",
  "components/admin/media-form.tsx",
  // The searchable event picker retains the same exact private-delivery guard.
  "components/admin/media-picker.tsx",
  // Phase B2 (B-7): the member-page queue previews the logo a member attached,
  // which is the same private-delivery reference the showcase queue renders.
  "components/admin/profile-review-table.tsx",
  "components/admin/showcase-review-table.tsx",
  // The portal logo field previews the member's own upload from the same private-delivery route.
  "components/portal/forms/image-field.tsx",
  "components/marketing/event-card.tsx",
  "components/marketing/event-detail.tsx",
  "components/marketing/home-highlight-card.tsx",
  "components/marketing/member-card.tsx",
  "components/marketing/showcase-card.tsx",
  "components/marketing/showcase-detail.tsx",
]);

describe("image render policy", () => {
  it("discovers the component tree", () => {
    expect(sources.length).toBeGreaterThan(50);
    expect(sources).toContain("components/marketing/showcase-card.tsx");
    expect(sources).toContain("components/admin/media-form.tsx");
  });

  // Private images retain conditional revocation-aware delivery. The one static
  // editorial exception is validated by home-hero behaviour/native tests and
  // precompute-home-hero's pinned input/derivative hashes; no private URLs enter it.
  it.each(sources)("%s uses no raw img and only the authorized optimizer bypass", (path) => {
    const source = readFileSync(resolve(process.cwd(), path), "utf8");

    if (path === "components/marketing/news-archive-body.tsx") {
      // Archive photos have no recorded frame. A guessed next/image ratio would crop them.
      // The file is a local public derivative, not a private upload, and it is not unoptimized.
      expect(source).toContain("Archival photographs have no fixed frame");
      expect(source).toContain("src={block.localPath}");
      expect(source).not.toContain("unoptimized");
      expect(source).not.toMatch(/src=["']https?:/);
    } else {
      expect(source).not.toMatch(/<img[\s/>]/);
    }
    if (revocationAwareConsumers.has(path)) {
      expect(source).toMatch(/from ['"]@\/lib\/media\/url['"]/);
      expect(source).toContain("unoptimized={isPrivateMediaDeliveryUrl(");
    } else if (path === "components/home/hero.tsx") {
      // The two hero photographs are fixed public files. Paths are checked here
      // before they are handed to the slideshow. Do not extend this to uploads.
      expect(source).toContain("assertOwnOriginEditorialImage(");
      expect(source).not.toContain("unoptimized");
    } else if (path === "components/home/hero-slideshow.tsx") {
      // Same exception as the hero: precomputed public files, one unoptimized
      // marker inside the slide map. Do not extend this to uploaded media.
      expect(source).toContain("assertOwnOriginEditorialImage(");
      expect((source.match(/\bunoptimized\b/g) ?? []).length).toBe(1);
    } else if (path === "components/layout/dual-brand-lockup.tsx") {
      // The navy footer lockup is an SVG. next.config.ts forbids dangerouslyAllowSVG,
      // so the optimizer cannot serve it. Only that surface opts out.
      expect(source).toContain('unoptimized={surface === "navy"}');
      expect((source.match(/\bunoptimized\b/g) ?? []).length).toBe(1);
    } else {
      expect(source).not.toContain("unoptimized");
    }
  });
});

/**
 * The config documents why each of these is absent, so matching raw file text
 * would match the explanation rather than the code. Strip comments first.
 */
function withoutComments(source: string): string {
  return source.replaceAll(/\/\*[\s\S]*?\*\//g, "").replaceAll(/\/\/[^\n]*/g, "");
}

describe("next.config.ts image posture", () => {
  const config = withoutComments(
    readFileSync(resolve(process.cwd(), "next.config.ts"), "utf8"),
  );

  it.each([
    ["a remote image host allowlist", "remotePatterns"],
    ["a domains allowlist", "images: {"],
    ["SVG rendering through the optimizer", "dangerouslyAllowSVG"],
    ["a loosened content disposition", "contentDispositionType"],
  ])("configures no %s", (_case, forbidden) => {
    expect(config).not.toContain(forbidden);
  });

  it.each([
    ["images to this origin", "img-src 'self' data:"],
    ["framing, which is what makes admin clickjacking possible", "frame-ancestors 'none'"],
    ["base-tag injection repointing relative script URLs", "base-uri 'self'"],
    ["plugin content", "object-src 'none'"],
    ["cross-origin form posts", "form-action 'self'"],
  ])("restricts %s at the browser", (_case, directive) => {
    expect(config).toContain("Content-Security-Policy");
    expect(config).toContain(directive);
  });

  it.each([
    ["X-Frame-Options", "DENY"],
    ["Referrer-Policy", "strict-origin-when-cross-origin"],
    ["X-Content-Type-Options", "nosniff"],
    ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
  ])("sends %s", (header, value) => {
    expect(config).toContain(header);
    expect(config).toContain(value);
  });

  // The negative half is what stops a well-meaning contributor adding a
  // directive that white-screens the site, or an HSTS preload that browsers
  // cache for two years and a redeploy cannot undo.
  it.each([
    ["default-src", "would make every unnamed directive restrictive at once"],
    ["script-src", "needs a per-request nonce; staged separately, report-only first"],
    ["Strict-Transport-Security", "Vercel already sends it, and preload outlives a mistake"],
  ])("still declares no %s — %s", (forbidden) => {
    expect(config).not.toContain(forbidden);
  });
});
