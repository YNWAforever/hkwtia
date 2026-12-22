import {readFileSync} from "node:fs";
import {render, screen} from "@testing-library/react";
import {NextIntlClientProvider} from "next-intl";
import {Children, type ReactElement, type ReactNode} from "react";
import {beforeEach, describe, expect, it, vi} from "vitest";

import {FONT_FILES, PRIMARY_ZH_ROUTES} from "@/app/[locale]/fonts/font-manifest";

const state = vi.hoisted(() => ({locale: "en", unauthorized: false, getMessages: vi.fn()}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => {state.locale = locale;},
  getMessages: state.getMessages,
  getTranslations: async () => Object.assign((key: string) => key, {raw: (key: string) => key}),
}));
vi.mock("@/lib/admin/page-auth", () => ({requireAdminPageActor: async () => {
  if(state.unauthorized) throw Error("UNAUTHORIZED");
  return {kind: "staff", userId: "synthetic-auth", profileId: "synthetic-profile"};
}}));
vi.mock("@/lib/auth/actor", () => ({requireActor: async () => {
  if(state.unauthorized) throw Error("PROVIDER_UNAVAILABLE");
  return {kind: "member", userId: "synthetic-auth", profileId: "synthetic-profile"};
}}));
vi.mock("@/lib/db/repos/profile-identities", () => ({profileIdentityRepository: {getDisplayName: async () => ({name: "Synthetic staff"})}}));
vi.mock("@/lib/config/env", () => ({publicEnv: () => ({})}));
vi.mock("@/components/admin/admin-app-shell", () => ({AdminAppShell: ({children}: {children: ReactNode}) => <main>{children}</main>}));
vi.mock("@/components/portal/portal-shell", () => ({PortalShell: ({children}: {children: ReactNode}) => <main>{children}</main>}));
vi.mock("@/components/portal/portal-navigation", () => ({PortalNavigation: () => null}));
vi.mock("@/components/ai/deferred-concierge-widget", () => ({DeferredConciergeWidget: () => null}));

import LocaleLayout from "@/app/[locale]/layout";
import AdminLayout from "@/app/[locale]/(admin)/admin/layout";
vi.mock("@/lib/portal/navigation-access", () => ({getPortalNavigationAccess: async () => ({status: "ready"})}));
import PortalLayout from "@/app/[locale]/(member)/portal/layout";
import ErrorPage from "@/app/[locale]/error";

type Messages = Record<string, Record<string, unknown>>;
type ProviderTree = ReactElement<{messages: Messages; children: ReactNode}>;
function catalog(locale: string): Messages {
  return JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
}

describe("client translation payload boundaries", () => {
  beforeEach(() => {
    state.unauthorized = false;
    state.getMessages.mockReset().mockImplementation(async () => catalog(state.locale));
  });

  it.each(["en", "zh-HK"])("keeps only usable recovery messages in the %s public root payload", async (locale) => {
    const tree = await LocaleLayout({children: <p>Public content</p>, params: Promise.resolve({locale})});
    const body = tree.props.children as ReactElement<{children: ReactNode}>;
    const provider = Children.toArray(body.props.children).find(
      (child): child is ProviderTree =>
        typeof child === "object" && child !== null && "props" in child
        && typeof (child as ReactElement<{messages?: unknown}>).props.messages === "object",
    )!;
    expect(provider.props.messages).toEqual({Error: catalog(locale).Error});
    expect(new TextEncoder().encode(JSON.stringify(provider.props.messages)).length).toBeLessThan(1000);
    // Use the real client i18n consumer: recovery must work without other namespaces.
    render(<NextIntlClientProvider locale={locale} messages={provider.props.messages} timeZone="Asia/Hong_Kong">
      <ErrorPage error={Error("synthetic")} reset={() => undefined} />
    </NextIntlClientProvider>);
    expect(screen.getByRole("heading", {level: 1})).toHaveTextContent(String(catalog(locale).Error.title));
    expect(screen.getByRole("button")).toHaveTextContent(String(catalog(locale).Error.retry));
  });

  it.each([
    ["en", [FONT_FILES.latin]],
    ["zh-HK", [FONT_FILES.latin]],
  ] as const)("preloads the needed %s font subsets at low priority", async (locale, expected) => {
    const tree = await LocaleLayout({children: <p>Public content</p>, params: Promise.resolve({locale})});
    const body = tree.props.children as ReactElement<{children: ReactNode}>;
    const children = Children.toArray(body.props.children);
    const links = children.filter(
      (child): child is ReactElement<{rel: string; as: string; type: string; href: string; crossOrigin: string; fetchPriority: string}> =>
        typeof child === "object" && child !== null && "type" in child && (child as ReactElement).type === "link",
    );
    expect(links.map((link) => link.props.href)).toEqual(expected);
    for (const link of links) {
      expect(link.props.rel).toBe("preload");
      expect(link.props.as).toBe("font");
      expect(link.props.type).toBe("font/woff2");
      expect(link.props.crossOrigin).toBe("anonymous");
      expect(link.props.fetchPriority).toBe("low");
    }
    const scripts = children.filter(
      (child): child is ReactElement<{dangerouslySetInnerHTML: {__html: string}}> =>
        typeof child === "object" && child !== null && "type" in child && (child as ReactElement).type === "script",
    );
    if (locale === "zh-HK") {
      expect(scripts).toHaveLength(1);
      const html = scripts[0]!.props.dangerouslySetInnerHTML.__html;
      expect(html).toContain("data-core-font");
      for (const route of PRIMARY_ZH_ROUTES) expect(html).toContain(`"/${route}":"${route}"`);
    } else {
      expect(scripts).toHaveLength(0);
    }
  });

  it.each(["en", "zh-HK"])("keeps only each authorized layout’s needed %s client catalog", async (locale) => {
    for (const Layout of [AdminLayout, PortalLayout]) {
      const tree = await Layout({children: <p>Private content</p>, params: Promise.resolve({locale})});
      expect(tree.type).toBe(NextIntlClientProvider);
      expect((tree as ProviderTree).props.messages).toEqual(Layout === PortalLayout ? {Error: catalog(locale).Error} : catalog(locale));
    }
  });

  it("does not load a private client catalog before the actor boundary succeeds", async () => {
    state.unauthorized = true;
    await expect(AdminLayout({children: null, params: Promise.resolve({locale: "en"})})).rejects.toThrow("UNAUTHORIZED");
    await expect(PortalLayout({children: null, params: Promise.resolve({locale: "en"})})).rejects.toThrow("PROVIDER_UNAVAILABLE");
    expect(state.getMessages).not.toHaveBeenCalled();
  });
});
