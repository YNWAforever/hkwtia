import type {Metadata} from "next";
import {hasLocale, NextIntlClientProvider} from "next-intl";
import {getMessages, getTranslations, setRequestLocale} from "next-intl/server";
import {notFound} from "next/navigation";
import type {ReactNode} from "react";

import {routing} from "@/i18n/routing";

import "../globals.css";
import "../fonts.css";
import {FONT_FILES, ROUTE_FONTS} from "./fonts/font-manifest";

const routeByPath = Object.fromEntries(ROUTE_FONTS.map((font) => [`/${font.route}`, font.route]));
// Runs before the header markup is parsed so the route font family is selected from the
// first layout; otherwise streamed header text briefly falls back to the sharded base family.
const coreFontRouteScript = `(function(){var r=${JSON.stringify(routeByPath)}[location.pathname.replace(/\\/+$/,"")];if(r)document.documentElement.setAttribute("data-core-font",r)})()`;

type LocaleParams = {params: Promise<{locale: string}>};
type LocaleLayoutProps = LocaleParams & {children: ReactNode};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({locale}));
}

export async function generateMetadata({params}: LocaleParams): Promise<Metadata> {
  const {locale} = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({locale, namespace: "Metadata"});

  return {
    metadataBase: new URL(
      process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    ),
    title: t("title"),
    description: t("description"),
    icons: {
      icon: [
        {url: "/favicon.ico"},
        {url: "/favicon.svg", type: "image/svg+xml"},
        {url: "/favicon-32x32.png", sizes: "32x32", type: "image/png"},
        {url: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png"},
      ],
      apple: [{url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png"}],
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: LocaleLayoutProps) {
  const {locale} = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);
  const messages = await getMessages();
  const preloadedFonts = [FONT_FILES.latin];

  return (
    <html lang={locale}>
      <body>
        {locale === "zh-HK" ? <script dangerouslySetInnerHTML={{__html: coreFontRouteScript}} /> : null}
        {preloadedFonts.map((href) => (
          <link
            key={href}
            rel="preload"
            as="font"
            type="font/woff2"
            href={href}
            crossOrigin="anonymous"
            fetchPriority="low"
          />
        ))}
        <NextIntlClientProvider messages={{Error: messages.Error}}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
