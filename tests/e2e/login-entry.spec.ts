import {expect, test} from "@playwright/test";

for (const locale of [
  {path: "/", login: "/member-login", label: "Member sign in"},
  {path: "/zh", login: "/zh/member-login", label: "會員登入"},
] as const) {
  for (const width of [390, 768, 1024, 1280, 1366, 1440, 1920]) {
    test(`${locale.path} login visible and keyboard reachable at ${width}px`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.goto(locale.path);
      const login = page.getByRole("banner").getByRole("link", {name: locale.label, exact: true});
      await expect(login).toHaveCount(1);
      await expect(login).toHaveAttribute("href", locale.login);
      await expect(login).toBeVisible();
      await expect.poll(async () => (await login.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await login.focus();
      await expect(login).toBeFocused();
      await login.press("Enter");
      await expect(page).toHaveURL(new RegExp(`${locale.login}$`));
      await expect(page.getByRole("heading", {level: 1, name: locale.label})).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}

test("anonymous admin deep link opens staff login and preserves the allowed filter", async ({page}) => {
  await page.goto("/zh/admin/members?q=Acme&status=active");
  await expect(page).toHaveURL(/\/zh\/admin-login\?next=/);
  await expect(page.getByRole("heading", {level: 1, name: /Staff sign in|職員登入/i})).toBeVisible();
  expect(new URL(page.url()).searchParams.get("next")).toBe("/admin/members?q=Acme&status=active");
});

for (const {start, destination, language, switchLabel, heading} of [
  {start: "", destination: "/zh", language: "zh-HK", switchLabel: /Switch to Chinese/, heading: "職員登入"},
  {start: "/zh", destination: "", language: "en", switchLabel: /Switch to English/, heading: "Staff sign in"},
] as const) {
  test(`mobile staff sign-in keeps the member search when switching to ${language}`, async ({page}) => {
    await page.setViewportSize({width: 375, height: 812});
    await page.goto(`${start}/admin/members?q=Acme%20Labs&status=active`);
    const languageButton = page.getByRole("button", {name: switchLabel});
    await expect(languageButton).toBeEnabled();
    await languageButton.press("Enter");
    await expect(page.getByRole("heading", {level: 1, name: heading, exact: true})).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    const login = new URL(page.url());
    expect(login.pathname).toBe(`${destination}/admin-login`);
    const next = new URL(login.searchParams.get("next") ?? "", login.origin);
    expect(next.pathname).toBe("/admin/members");
    expect(next.searchParams.get("q")).toBe("Acme Labs");
    expect(next.searchParams.get("status")).toBe("active");

    const email = page.getByRole("textbox");
    await email.fill("invalid-address");
    await email.press("Enter");
    await expect(email).toBeFocused();
    await expect(email).toHaveJSProperty("willValidate", true);
    expect(await email.evaluate((field: HTMLInputElement) => field.validity.typeMismatch)).toBe(true);
    await expect(page).toHaveURL(login.href);
  });
}
