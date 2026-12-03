import type {Metadata} from "next";
import {NextIntlClientProvider} from "next-intl";
import {getMessages, getTranslations, setRequestLocale} from "next-intl/server";
import {headers} from "next/headers";
import {redirect} from "next/navigation";
import type {ReactNode} from "react";

import {ConciergeWidget} from "@/components/ai/concierge-widget";
import {InternalAppShell} from "@/components/internal-shell/app-shell";
import {PortalNav} from "@/components/portal/portal-nav";
import type {AppLocale} from "@/i18n/routing";
import {requireActor} from "@/lib/auth/actor";
import {isAdminActor} from "@/lib/auth/authorize";
import {localizeConcierge} from "@/lib/ai/concierge-labels";
import {publicEnv} from "@/lib/config/env";
import {parsePortalContinuation, PORTAL_CONTINUATION_HEADER} from "@/lib/portal/continuation";
import {localizedPath} from "@/lib/urls";

export const dynamic = "force-dynamic";

// Authenticated surface: never indexed (master plan WP-7 SEO row). Layout metadata merges into
// every page below it, so no page needs its own robots block.
export const metadata: Metadata = {robots: {index: false, follow: false}};

type Props = Readonly<{children: ReactNode; params: Promise<{locale: string}>}>;

/** Build the dedicated member sign-in redirect for an unauthenticated Portal visitor. */
function memberLoginPath(locale: AppLocale, continuation: string): string {
  const query = new URLSearchParams({next: continuation});
  return `${localizedPath(locale, "/member-login")}?${query.toString()}`;
}

export default async function PortalLayout({children, params}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);

  let actor;
  try {
    actor = await requireActor();
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      const requestHeaders = await headers();
      const continuation = parsePortalContinuation(requestHeaders.get(PORTAL_CONTINUATION_HEADER));
      redirect(memberLoginPath(locale, continuation));
    }
    throw error;
  }
  // Without this, an admin actor would still pay for the member shell's build --
  // two getTranslations calls, localizeConcierge, and constructing
  // InternalAppShell/PortalNav/ConciergeWidget -- before page.tsx's own guard
  // ever ran. It also means this layout doesn't rely solely on that sibling
  // file to keep an admin from flashing member-portal chrome.
  if (isAdminActor(actor)) redirect(localizedPath(locale, "/admin"));

  const [concierge, commonT, messages] = await Promise.all([
    getTranslations({locale, namespace: "Concierge"}),
    getTranslations({locale, namespace: "Common"}),
    getMessages(),
  ]);
  const conciergeLabels = localizeConcierge((key) => concierge.raw(key));
  const {turnstileSiteKey} = publicEnv();

  return (
    <NextIntlClientProvider messages={messages}>
      <InternalAppShell navigation={<PortalNav locale={locale} />} skipLabel={commonT("skipToContent")}>
        {children}
      </InternalAppShell>
      <ConciergeWidget
        locale={locale}
        labels={conciergeLabels}
        {...(turnstileSiteKey === undefined ? {} : {turnstileSiteKey})}
      />
    </NextIntlClientProvider>
  );
}
