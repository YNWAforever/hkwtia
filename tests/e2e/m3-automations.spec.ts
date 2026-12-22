import {readFileSync} from "node:fs";

import {expect, test, type Page} from "@playwright/test";

import {
  enterProtectedM3Preview,
  requireM3E2ETarget,
} from "@/tests/fixtures/m3-acceptance-safety";

type M3Messages = Readonly<{
  AdminLogin: {accessDenied: string};
  Unsubscribe: {
    confirmTitle: string;
    confirmAction: string;
    successTitle: string;
  };
  Admin: {
    automations: {title: string};
    member360: {
      journeys: string;
      whatsapp: string;
      suppressions: string;
    };
  };
}>;

function messages(locale: "en" | "zh-HK"): M3Messages {
  return JSON.parse(
    readFileSync(
      new URL(`../../messages/${locale}.json`, import.meta.url),
      "utf8",
    ),
  ) as M3Messages;
}

const en = messages("en");
const zh = messages("zh-HK");
const configuredPreviewUrl = process.env.PLAYWRIGHT_BASE_URL?.trim();
const previewTarget = configuredPreviewUrl
  ? requireM3E2ETarget(process.env)
  : null;
const previewUrl = previewTarget?.baseUrl;
const previewSkipReason =
  "M3 browser acceptance requires PLAYWRIGHT_BASE_URL for an isolated Preview.";

function missing(names: readonly string[]): readonly string[] {
  return names.filter((name) => !process.env[name]?.trim());
}

async function enterProtectedPreview(page: Page): Promise<void> {
  await enterProtectedM3Preview(page, process.env);
}

async function signIn(
  page: Page,
  role: "staff" | "member",
): Promise<void> {
  const prefix = role === "staff" ? "M3_TEST_STAFF" : "M3_TEST_MEMBER";
  const email = process.env[`${prefix}_EMAIL`]?.trim();
  const password = process.env[`${prefix}_PASSWORD`]?.trim();
  if (!email || !password) {
    throw new Error(`${prefix}_EMAIL and ${prefix}_PASSWORD are required`);
  }

  await page.goto("/");
  const response = await page.request.post("/api/auth/sign-in/email", {
    data: {
      email,
      password,
      callbackURL: role === "staff" ? "/admin/automations" : "/portal",
    },
    headers: {Origin: new URL(page.url()).origin},
  });
  expect(response.ok()).toBe(true);
}

test.beforeEach(async ({page}) => enterProtectedPreview(page));

test.describe("M3 authenticated automation Preview", () => {
  const required = [
    "M3_TEST_STAFF_EMAIL",
    "M3_TEST_STAFF_PASSWORD",
    "M3_TEST_MEMBER_EMAIL",
    "M3_TEST_MEMBER_PASSWORD",
  ] as const;
  const absent = missing(required);
  test.skip(!previewUrl, previewSkipReason);
  test.skip(
    absent.length > 0,
    `M3 authenticated Preview credentials are missing: ${absent.join(", ")}`,
  );

  test("staff sees the English and Traditional Chinese automation consoles", async ({
    page,
  }) => {
    await signIn(page, "staff");

    const english = await page.goto("/admin/automations");
    expect(english?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("heading", {level: 1, name: en.Admin.automations.title}),
    ).toBeVisible();

    const chinese = await page.goto("/zh/admin/automations");
    expect(chinese?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-HK");
    await expect(
      page.getByRole("heading", {level: 1, name: zh.Admin.automations.title}),
    ).toBeVisible();
  });

  test("staff sees seeded automation history in Member 360", async ({page}) => {
    await signIn(page, "staff");
    for (const [member, section, heading] of [
      ["m3-marketing-unsubscribed", "journeys", en.Admin.member360.journeys],
      ["m3-marketing-unsubscribed", "suppressions", en.Admin.member360.suppressions],
      ["m3-renewal-whatsapp-opted-in", "whatsapp", en.Admin.member360.whatsapp],
    ] as const) {
      const response = await page.goto(`/admin/members/${member}?section=${section}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", {level: 2, name: heading, exact: true})).toBeVisible();
    }
  });

  test("a member is denied both automation console locales", async ({
    page,
  }) => {
    await signIn(page, "member");
    for (const route of [
      {path: "/admin/automations", locale: "en", loginPath: "/admin-login", message: en.AdminLogin.accessDenied},
      {path: "/zh/admin/automations", locale: "zh-HK", loginPath: "/zh/admin-login", message: zh.AdminLogin.accessDenied},
    ]) {
      const response = await page.goto(route.path);
      expect(response?.status(), route.path).toBe(200);
      expect(new URL(page.url()).pathname).toBe(route.loginPath);
      await expect(page.locator("html")).toHaveAttribute("lang", route.locale);
      await expect(page.getByRole("heading", {level: 1, name: route.message})).toBeVisible();
      await expect(page.getByRole("alert").filter({hasText: route.message})).toBeVisible();
    }
  });
});

test.describe("M3 unsubscribe confirmation Preview", () => {
  const tokenCases = [
    {
      locale: "en",
      path: "/unsubscribe",
      tokenName: "M3_TEST_UNSUBSCRIBE_TOKEN_EN",
      copy: en.Unsubscribe,
    },
    {
      locale: "zh-HK",
      path: "/zh/unsubscribe",
      tokenName: "M3_TEST_UNSUBSCRIBE_TOKEN_ZH_HK",
      copy: zh.Unsubscribe,
    },
  ] as const;

  test.skip(!previewUrl, previewSkipReason);

  for (const tokenCase of tokenCases) {
    test(`confirms marketing unsubscribe in ${tokenCase.locale}`, async ({
      page,
    }) => {
      const token = process.env[tokenCase.tokenName]?.trim();
      test.skip(
        !token,
        `${tokenCase.tokenName} is required for unsubscribe confirmation.`,
      );
      await page.goto(
        `${tokenCase.path}?token=${encodeURIComponent(token!)}`,
      );
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: tokenCase.copy.confirmTitle,
        }),
      ).toBeVisible();
      await page.getByRole(
        "button",
        {name: tokenCase.copy.confirmAction},
      ).click();
      await expect(page).toHaveURL(
        new RegExp(`${tokenCase.path.replace("/", "\\/")}\\?status=success(?:&.*)?$`),
      );
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: tokenCase.copy.successTitle,
        }),
      ).toBeVisible();
    });
  }
});
