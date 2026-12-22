import {readFileSync} from "node:fs";

import {expect, test} from "@playwright/test";

import {MEMBER_TOOLS} from "@/config/member-tools";
import {missingM2LiveEnvironment, signInForM2} from "../fixtures/m2-auth";

type Bundle = Readonly<{
  Portal: Readonly<{tools: Readonly<{title: string}>}>;
  NotFound: Readonly<{title: string}>;
}>;

const bundle = (locale: "en" | "zh-HK") =>
  JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8")) as Bundle;

const locales = [
  {locale: "en" as const, prefix: ""},
  {locale: "zh-HK" as const, prefix: "/zh"},
];

const missing = missingM2LiveEnvironment();

/**
 * Phase D-2 exit. The internal content-calendar tool was removed in P7 (2026-11-03), so the
 * registry is empty and its retired URL must stay unreachable. Asserting against the registry
 * keeps this walk honest if a future tool is approved: the list count follows config while the
 * retired route remains a 404.
 */
for (const {locale, prefix} of locales) {
  const copy = bundle(locale);

  test(`${locale}: the member tools list renders`, async ({page}) => {
    test.skip(missing.length > 0, `Requires ${missing.join(", ")}`);
    await signInForM2(page, "member");
    await page.goto(`${prefix}/portal/tools`);
    await expect(page.getByRole("heading", {level: 1, name: copy.Portal.tools.title})).toBeVisible();
    await expect(page.locator(".portal-tool-card")).toHaveCount(MEMBER_TOOLS.length);
    await expect(page.locator('a[href*="/portal/tools/content-calendar"]')).toHaveCount(0);
  });

  test(`${locale}: the retired content-calendar tool route is not found`, async ({page}) => {
    test.skip(missing.length > 0, `Requires ${missing.join(", ")}`);
    await signInForM2(page, "member");
    const response = await page.goto(`${prefix}/portal/tools/content-calendar`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", {level: 1, name: copy.NotFound.title})).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
  });
}
