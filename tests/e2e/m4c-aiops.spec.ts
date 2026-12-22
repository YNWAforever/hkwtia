import {readFileSync} from "node:fs";

import {expect, test, type Page} from "@playwright/test";

type AiOpsMessages = Readonly<{title: string; currentMonth: string}>;

const target = process.env.PLAYWRIGHT_BASE_URL?.trim() || null;
const localePaths = {
  en: {prefix: "", path: "/ai-ops"},
  "zh-HK": {prefix: "/zh", path: "/zh/ai-ops"},
} as const;
const messages = Object.fromEntries(
  (["en", "zh-HK"] as const).map((locale) => [
    locale,
    (JSON.parse(readFileSync(
      new URL(`../../messages/${locale}.json`, import.meta.url),
      "utf8",
    )) as {AiOps: AiOpsMessages}).AiOps,
  ]),
) as Record<keyof typeof localePaths, AiOpsMessages>;

async function enterProtectedPreview(page: Page): Promise<void> {
  const shareToken = process.env.VERCEL_SHARE_TOKEN?.trim();
  if (!shareToken || !target) return;
  const url = new URL(target);
  if (url.hostname === "localhost") return;
  url.searchParams.set("_vercel_share", shareToken);
  await page.goto(url.href);
}

/**
 * The public AI-Ops dashboard was retired on 2026-11-03 (A8): its KPIs stay off
 * the public site. The acceptance surface here is therefore retirement: both
 * locales 404 with noindex metadata, no dashboard region renders, no public
 * navigation links to it, and the sitemap omits both localized URLs.
 */
test.describe("M4C retired public AI-Ops route", () => {
  test.skip(
    !target,
    "Requires PLAYWRIGHT_BASE_URL for the isolated protected target.",
  );

  test.beforeEach(async ({page}) => {
    await enterProtectedPreview(page);
    await page.setViewportSize({width: 390, height: 844});
  });

  for (const locale of ["en", "zh-HK"] as const) {
    test(`${locale} keeps the retired public dashboard hidden`, async ({page}) => {
      const response = await page.goto(localePaths[locale].path);
      expect(response?.status()).toBe(404);
      const robots = page.locator('meta[name="robots"]');
      expect(await robots.count()).toBeGreaterThan(0);
      for (const meta of await robots.all()) await expect(meta).toHaveAttribute("content", "noindex");
      await expect(page.getByRole("heading", {level: 1, name: messages[locale].title, exact: true})).toHaveCount(0);
      await expect(page.getByRole("region", {name: messages[locale].currentMonth, exact: true})).toHaveCount(0);
    });
  }

  test("public navigation and sitemap omit the retired route", async ({page}) => {
    for (const locale of ["en", "zh-HK"] as const) {
      const {prefix} = localePaths[locale];
      await page.goto(prefix || "/");
      await expect(page.locator('a[href="/ai-ops"], a[href="/zh/ai-ops"]')).toHaveCount(0);
    }
    const response = await page.request.get("/sitemap.xml");
    expect(response.status()).toBe(200);
    const sitemap = await response.text();
    const paths = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)]
      .map(([, location]) => new URL(location).pathname);
    expect(paths).not.toContain("/ai-ops");
    expect(paths).not.toContain("/zh/ai-ops");
  });
});
