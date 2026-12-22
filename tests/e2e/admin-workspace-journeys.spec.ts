import {expect, test} from "@playwright/test";

import {signInForM2} from "../fixtures/m2-auth";

test.describe("bilingual workspace usability", () => {
  test("staff can read and operate the mobile application form", async ({page}) => {
    await signInForM2(page, "staff");
    await page.setViewportSize({width: 375, height: 812});
    for (const path of ["/admin/members/queue/22000000-0000-4000-8000-000000000010", "/zh/admin/members/queue/22000000-0000-4000-8000-000000000010"]) {
      await page.goto(path);
      await expect(page.locator("main h1")).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, "form controls fit a 375px viewport").toBeLessThanOrEqual(0);
      const nextAction = page.getByRole("combobox").last();
      await nextAction.focus();
      await nextAction.selectOption({index: 1});
      await expect(nextAction).toBeInViewport();
    }
  });

  test("staff can scroll the template registry without widening the page", async ({page}) => {
    await signInForM2(page, "staff");
    await page.setViewportSize({width: 375, height: 812});
    for (const {path, label} of [
      {path: "/admin/templates", label: "WhatsApp templates"},
      {path: "/zh/admin/templates", label: "WhatsApp 範本"},
    ]) {
      await page.goto(path);
      const table = page.locator("main table");
      await expect(table).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "the document fits the viewport").toBeLessThanOrEqual(0);
      const scroller = table.locator("xpath=..");
      await expect(scroller).toHaveAttribute("role", "region");
      await expect(scroller).toHaveAttribute("aria-label", label);
      await expect(scroller).toHaveAttribute("tabindex", "0");
      const sizes = await scroller.evaluate((element) => ({scrollWidth: element.scrollWidth, clientWidth: element.clientWidth}));
      expect(sizes.scrollWidth).toBeGreaterThan(sizes.clientWidth);
      await scroller.focus();
      await expect(scroller).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
      await scroller.evaluate((element) => element.scrollTo({left: element.scrollWidth}));
      const approve = table.getByRole("button").first();
      await expect(approve).toBeVisible();
      const reachable = await approve.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= window.innerWidth;
      });
      expect(reachable, "users can scroll to the first action without moving the page").toBe(true);
    }
  });

  test("the mobile staff header shows its current page without truncation", async ({page}) => {
    await signInForM2(page, "staff");
    await page.setViewportSize({width: 375, height: 812});
    for (const {path, breadcrumb, title} of [
      {path: "/admin/templates", breadcrumb: "Workspace location", title: "WhatsApp templates"},
      {path: "/zh/admin/templates", breadcrumb: "工作平台位置", title: "WhatsApp 範本"},
    ]) {
      await page.goto(path);
      const location = page.getByRole("navigation", {name: breadcrumb, exact: true});
      const current = location.getByText(title, {exact: true});
      await expect(current).toBeVisible();
      const fits = await location.evaluate((element) => element.scrollWidth <= element.clientWidth);
      expect(fits, "the current page label fits instead of showing an ellipsis").toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });

  test("the mobile staff drawer returns to the localized public site", async ({page}) => {
    await signInForM2(page, "staff");
    await page.setViewportSize({width: 390, height: 844});
    await page.goto("/zh/admin");
    await page.getByRole("button", {name: "開啟工作平台選單"}).click();
    const drawer = page.getByRole("dialog");
    const publicSite = drawer.getByRole("link", {name: "瀏覽網站", exact: true});
    await expect(publicSite).toBeVisible();
    await expect(publicSite).toHaveAttribute("href", "/zh");
    await expect(publicSite).toBeInViewport();
    await publicSite.click();
    await expect(page).toHaveURL(/\/zh$/);
    await expect(page.getByRole("heading", {level: 1})).toBeVisible();
  });

  test("populated contact and inbox tables scroll inside their own containers", async ({page}) => {
    await signInForM2(page, "staff");
    await page.setViewportSize({width: 375, height: 812});
    let tested = 0;
    for (const path of ["/admin/contacts", "/admin/inbox"]) {
      await page.goto(path);
      const table = page.locator("main table").first();
      if ((await table.count()) === 0) continue;
      tested += 1;
      const scroller = table.locator("xpath=..");
      await expect(scroller).toHaveAttribute("role", "region");
      await expect(scroller).toHaveAttribute("tabindex", "0");
      expect((await scroller.getAttribute("aria-label"))?.trim().length).toBeGreaterThan(0);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await scroller.focus();
      await expect(scroller).toBeFocused();
      await page.evaluate(() => window.scrollTo(500, 0));
      expect(await page.evaluate(() => window.scrollX), "the page itself must not scroll sideways").toBe(0);
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    test.skip(tested === 0, "Requires at least one populated contact or inbox row on this target");
  });

  test("listing review actions meet minimum touch target sizes", async ({page}) => {
    await signInForM2(page, "staff");
    await page.setViewportSize({width: 375, height: 812});
    await page.goto("/zh/admin/listings-review");
    const controls = page.locator("main table input[type=checkbox], main table td form button");
    if ((await controls.count()) === 0) {
      test.skip(true, "Requires at least one pending showcase listing on this target");
      return;
    }
    for (let index = 0; index < await controls.count(); index += 1) {
      const box = await controls.nth(index).boundingBox();
      expect(box, `control ${index} has layout`).not.toBeNull();
      expect(box!.width, `control ${index} width`).toBeGreaterThanOrEqual(24);
      expect(box!.height, `control ${index} height`).toBeGreaterThanOrEqual(24);
    }
  });
});
