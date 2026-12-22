import {readFileSync} from "node:fs";

import {expect, test} from "@playwright/test";

type HeroCopy = Readonly<{
  slides: Readonly<{startupGroup: string; moderator: string}>;
  slideshow: Readonly<{previous: string; next: string; pause: string; play: string; status: string}>;
}>;

function heroCopy(locale: "en" | "zh-HK"): HeroCopy {
  return (JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8")) as {Home: {hero: HeroCopy}}).Home.hero;
}

test("homepage slideshow rotates silently, announces manual steps, and pauses on request", async ({page}) => {
  const copy = heroCopy("en");
  const status = (current: number) => copy.slideshow.status.replaceAll("{current}", String(current)).replaceAll("{total}", "2");
  await page.goto("/");
  const hero = page.locator("section.hero");
  await expect(hero.getByRole("img", {name: copy.slides.startupGroup})).toBeVisible();
  const live = hero.getByRole("status");
  await expect(live).toHaveText("");
  const pause = hero.getByRole("button", {name: copy.slideshow.pause});
  await expect(pause).not.toHaveAttribute("aria-pressed");

  await expect(hero.getByRole("img", {name: copy.slides.moderator})).toBeVisible({timeout: 12_000});
  await expect(live).toHaveText("");

  await hero.getByRole("button", {name: copy.slideshow.next}).click();
  await expect(live).toHaveText(status(1));
  await pause.click();
  await expect(hero.getByRole("button", {name: copy.slideshow.play})).toBeVisible();
  await page.waitForTimeout(8_500);
  await expect(hero.getByRole("img", {name: copy.slides.startupGroup})).toBeVisible();
  await expect(hero.getByRole("img", {name: copy.slides.moderator})).toHaveCount(0);
});

test.describe("homepage slideshow with reduced motion", () => {
  test("keeps the first photo still while previous and next still work in zh-HK", async ({page}) => {
    const copy = heroCopy("zh-HK");
    await page.emulateMedia({reducedMotion: "reduce"});
    await page.goto("/zh");
    const hero = page.locator("section.hero");
    await expect(hero.getByRole("img", {name: copy.slides.startupGroup})).toBeVisible();
    await expect(hero.getByRole("button", {name: copy.slideshow.pause})).toHaveCount(0);
    await expect(hero.getByRole("button", {name: copy.slideshow.play})).toHaveCount(0);
    await page.waitForTimeout(8_500);
    await expect(hero.getByRole("img", {name: copy.slides.startupGroup})).toBeVisible();

    await hero.getByRole("button", {name: copy.slideshow.next}).click();
    await expect(hero.getByRole("img", {name: copy.slides.moderator})).toBeVisible();
    await expect(hero.locator(".hero-slideshow-status")).toHaveText(
      copy.slideshow.status.replaceAll("{current}", "2").replaceAll("{total}", "2"),
    );
  });
});
