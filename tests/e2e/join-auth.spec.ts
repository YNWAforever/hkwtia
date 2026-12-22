import {readFileSync} from "node:fs";

import {expect, test} from "@playwright/test";

// Strings only the signed-in dashboard renders, read from the bundle so a copy change cannot leave
// this guard asserting the absence of text that no longer exists anywhere (it once checked the
// retired "Membership status", which made the assertion pass vacuously).
const en = JSON.parse(readFileSync(new URL("../../messages/en.json", import.meta.url), "utf8")) as typeof import("../../messages/en.json");
const privateDashboardText = [en.Portal.nextStep.label, en.Portal.glance.title];

const locales = [
  {
    path: "/join?plan=startup",
    lang: "en",
    heading: "Join WTIA",
    steps: ["Choose plan", "Sign in", "Your profile"],
  },
  {
    path: "/zh/join?plan=startup",
    lang: "zh-HK",
    heading: "加入 WTIA",
    steps: ["選擇計劃", "登入", "個人資料"],
  },
] as const;

for (const locale of locales) {
  test(`${locale.lang} join shows localized progress and a single heading`, async ({page}) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });

    await page.goto(locale.path);

    await expect(page.locator("html")).toHaveAttribute("lang", locale.lang);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("heading", {level: 1, name: locale.heading})).toBeVisible();
    for (const step of locale.steps) await expect(page.getByText(step, {exact: true})).toBeVisible();
    const appErrors = consoleErrors.filter(message =>
      !/^Framing 'https:\/\/vercel\.live\/' violates the following Content Security Policy directive: "frame-src /.test(message));
    expect(appErrors).toEqual([]);
  });
}

for (const {path, lang, heading, companyStep} of [
  {path: "/join?plan=corporate", lang: "en", heading: "Join WTIA", companyStep: "Company details"},
  {path: "/zh/join?plan=corporate", lang: "zh-HK", heading: "加入 WTIA", companyStep: "公司資料"},
] as const) {
  test(`${lang} company plan includes the company details step`, async ({page}) => {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.getByRole("heading", {level: 1, name: heading})).toBeVisible();
    await expect(page.getByText(companyStep, {exact: true})).toBeVisible();
  });
}

test("a forged completion status still renders anonymous authentication", async ({page}) => {
  await page.goto("/join?plan=community&status=complete&application=foreign-application");

  await expect(page.getByRole("heading", {level: 1, name: "Join WTIA"})).toBeVisible();
  await expect(page.getByRole("heading", {level: 1, name: "Welcome to WTIA"})).toHaveCount(0);
});

test("a Startup join link never exposes a payment or portal state before authentication", async ({page}) => {
  await page.goto("/join?plan=startup");

  await expect(page.getByText("Sign in", {exact: true})).toBeVisible();
  for (const text of privateDashboardText) await expect(page.getByText(text, {exact: true})).toHaveCount(0);
  await expect(page.getByRole("link", {name: /billing portal/i})).toHaveCount(0);
});
