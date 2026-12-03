"use client";

import {PrivateLink as Link} from "@/components/internal-shell/private-link";
import {usePathname, useSearchParams} from "next/navigation";
import {companyPageHref, companyPages} from "@/lib/portal/company-selection";
import {useTranslations} from "next-intl";

import {portalNavigationGroups} from "@/config/internal-navigation";
import {InternalNavigation, type InternalNavGroup} from "@/components/internal-shell/navigation";
import {PortalSignOutButton} from "@/components/portal/portal-sign-out-button";
import type {AppLocale} from "@/i18n/routing";
import {localizedPath} from "@/lib/urls";

/** The real link ids configured for the portal nav — kept in sync with linkLabelKeys via `satisfies`. */
type PortalNavLinkId = (typeof portalNavigationGroups)[number]["links"][number]["id"];

/** Maps each config link id to the Portal message key that resolves its nav label. */
const linkLabelKeys = {
  dashboard: "dashboard",
  profile: "profile",
  company: "company",
  "showcase-listing": "showcaseListing.nav",
  directory: "directory.title",
  events: "events.title",
  documents: "documents.title",
  tools: "tools.title",
  billing: "billing.title",
} satisfies Record<PortalNavLinkId, string>;

export function PortalNav({locale}: Readonly<{locale: AppLocale}>) {
  const pathname = usePathname();
  const companyId = useSearchParams().get("companyId");
  const t = useTranslations("Portal");
  const tCommon = useTranslations("Common");

  const groups: readonly InternalNavGroup[] = portalNavigationGroups.map((group) => ({
    id: group.id,
    label: t("navigation"),
    links: group.links.map((link) => {
      const companyPath = companyPages.find(path => path === link.href);
      return {
        id: link.id,
        href: companyPath && companyId ? companyPageHref(locale, companyPath, companyId) : localizedPath(locale, link.href),
        label: t(linkLabelKeys[link.id]),
      };
    }),
  }));

  return (
    <div>
      <header className="mx-auto flex max-w-6xl items-center px-4 pt-4 sm:px-6">
        <Link className="font-serif text-xl font-semibold text-foreground" href={localizedPath(locale, "/portal")}>
          WTIA
        </Link>
      </header>
      <InternalNavigation
        groups={groups}
        labels={{navigationLabel: t("navigation"), openMenu: tCommon("openMenu"), closeMenu: tCommon("closeMenu")}}
        currentPath={pathname}
      >
        <PortalSignOutButton label={t("signOut")} errorLabel={t("signOutError")} />
      </InternalNavigation>
    </div>
  );
}
