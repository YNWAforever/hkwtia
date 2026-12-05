import {expect, test} from "@playwright/test";
import {readFileSync} from "node:fs";

const bundle = (locale: string) => JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")) as {NotFound: {title: string; homeAction: string; eventsAction: string}};
const en = bundle("en");
const zh = bundle("zh-HK");

for (const [prefix, lang, copy] of [["", "en", en.NotFound], ["/zh", "zh-HK", zh.NotFound]] as const) {
  test(`unmatched ${lang} pages offer localized ways back`, async ({page}) => {
    const response = await page.goto(`${prefix}/not-on-this-site`);
    expect(response?.status()).toBe(404);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.getByRole("heading", {level: 1})).toHaveText(copy.title);
    await expect(page.getByRole("link", {name: copy.homeAction, exact: true})).toHaveAttribute("href", prefix || "/");
    await expect(page.getByRole("link", {name: copy.eventsAction, exact: true})).toHaveAttribute("href", `${prefix}/events`);
  });
}
