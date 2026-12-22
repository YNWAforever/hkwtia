import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";

import {expect, test} from "@playwright/test";

import {missingM2IdentityEnvironment, signInForM2} from "../fixtures/m2-auth";

const messages = (locale: "en" | "zh-HK") =>
  JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8")) as {
    MemberOutcomes: {
      title: string;
      status: {saved: string; in_progress: string; completed: string};
      form: {
        heading: string;
        title: string;
        brief: string;
        actionTitle: string;
        actionDoneWhen: string;
        addAction: string;
        save: string;
        saved: string;
        invalid: string;
      };
    };
  };

const missing = missingM2IdentityEnvironment();

test.describe("member portal personal plans", () => {
  test.skip(
    missing.length > 0 || process.env.HKWTIA_MEMBER_ACTIONS_ENABLED !== "true",
    "Requires synthetic member identity and the member-actions pilot flag",
  );

  for (const [locale, prefix] of [["en", ""], ["zh-HK", "/zh"]] as const) {
    test(`${locale}: validates, saves, completes and reloads a personal plan`, async ({page}) => {
      const labels = messages(locale).MemberOutcomes;
      const title = `QA plan ${randomUUID().slice(0, 8)}`;
      const form = page.locator("form.portal-outcome-form");
      await signInForM2(page, "company-admin");
      await page.goto(`${prefix}/portal/outcomes`);
      await expect(page.getByRole("heading", {level: 1, name: labels.title, exact: true})).toBeVisible();

      await form.getByRole("button", {name: labels.form.save, exact: true}).click();
      await expect(form.getByRole("alert")).toHaveText(labels.form.invalid);

      await form.getByLabel(labels.form.title, {exact: true}).fill(title);
      await form.getByLabel(labels.form.brief, {exact: true}).fill("Synthetic browser audit plan");
      await form.getByLabel(labels.form.actionTitle, {exact: true}).first().fill("Confirm the first step");
      await form.getByLabel(labels.form.actionDoneWhen, {exact: true}).first().fill("The first step appears on the record");
      await form.getByRole("button", {name: labels.form.addAction, exact: true}).click();
      await form.getByLabel(labels.form.actionTitle, {exact: true}).nth(1).fill("Confirm the follow-up");
      await form.getByLabel(labels.form.actionDoneWhen, {exact: true}).nth(1).fill("The follow-up is recorded");
      await form.getByRole("button", {name: labels.form.save, exact: true}).click();
      await expect(form.getByRole("status")).toHaveText(labels.form.saved);

      const card = page.locator(".portal-outcome-card").filter({hasText: title});
      await expect(card.getByRole("heading", {level: 3, name: title, exact: true})).toBeVisible();
      const actions = card.getByRole("checkbox");
      await expect(actions).toHaveCount(2);
      await expect(card).toContainText(labels.status.saved);
      await actions.first().check();
      await expect(card).toContainText(labels.status.in_progress);
      await expect(card.locator("fieldset")).toHaveAttribute("aria-busy", "false");
      await actions.nth(1).check();
      await expect(card).toContainText(labels.status.completed);
      await expect(card.locator("fieldset")).toHaveAttribute("aria-busy", "false");

      await page.reload();
      const reloaded = page.locator(".portal-outcome-card").filter({hasText: title});
      await expect(reloaded.getByRole("checkbox")).toHaveCount(2);
      await expect(reloaded.getByRole("checkbox").nth(0)).toBeChecked();
      await expect(reloaded.getByRole("checkbox").nth(1)).toBeChecked();
      await expect(reloaded).toContainText(labels.status.completed);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});
