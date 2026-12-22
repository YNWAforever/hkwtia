"use client";

import type {ReactNode} from "react";
import {usePathname} from "next/navigation";
import {useTranslations} from "next-intl";

import {Search} from "lucide-react";
import {AdminAccountMenu} from "@/components/admin/admin-account-menu";
import {GuardedAdminLink, useAdminUnsavedChanges} from "@/components/admin/unsaved-changes-guard";
import {LocaleSwitcher} from "@/components/layout/locale-switcher";
import {linkLabelKeys} from "@/components/admin/admin-nav";
import {adminNavigationGroups} from "@/config/internal-navigation";
import type {AppLocale} from "@/i18n/routing";
import {localizedPath} from "@/lib/urls";

type Role = "staff" | "exco" | "superadmin";
export function AdminTopbar({locale, identity, role, mobileTrigger}: Readonly<{locale: AppLocale; identity: string; role: Role; mobileTrigger: ReactNode}>) {
  const pathname = usePathname();
  const t = useTranslations("Admin");
  const tNav = useTranslations("Navigation");
  const {confirmLeave} = useAdminUnsavedChanges();
  const links = adminNavigationGroups.reduce<Array<{id: keyof typeof linkLabelKeys; href: string}>>((items, group) => {
    for (const link of group.links) items.push(link);
    return items;
  }, []);
  const current = links.filter(link => {
    const href = localizedPath(locale, link.href);
    return href === pathname || pathname.startsWith(`${href}/`);
  }).sort((a, b) => b.href.length - a.href.length)[0];
  return <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur sm:gap-3 sm:px-6 sm:py-0">
    <div className="lg:hidden">{mobileTrigger}</div>
    <nav aria-label={t("shell.breadcrumbs")} className="min-w-0 flex-1 text-sm leading-tight">
      {current && current.href !== "/admin" ? <>
        <GuardedAdminLink className="hidden text-muted-foreground underline underline-offset-4 sm:inline" href={localizedPath(locale, "/admin")}>{t("navigation.dashboard")}</GuardedAdminLink>
        <span aria-hidden="true" className="mx-2 hidden sm:inline">/</span>
        <span aria-current="page" className="break-words">{t(linkLabelKeys[current.id])}</span>
      </> : <GuardedAdminLink className="text-muted-foreground underline underline-offset-4" href={localizedPath(locale, "/admin")}>{t("navigation.dashboard")}</GuardedAdminLink>}
    </nav>
    <GuardedAdminLink className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary" aria-label={t("shell.searchWorkspace")} href={localizedPath(locale, "/admin/search")}><Search className="size-4 shrink-0" aria-hidden="true"/><span className="hidden xl:inline">{t("shell.searchWorkspace")}</span></GuardedAdminLink>
    <GuardedAdminLink className="hidden min-h-11 items-center text-sm underline sm:inline-flex" href={localizedPath(locale, "/admin/members")}>{t("shell.searchMembers")}</GuardedAdminLink>
    <GuardedAdminLink className="hidden min-h-11 items-center text-sm underline sm:inline-flex" href={localizedPath(locale, "/")}>{t("shell.viewSite")}</GuardedAdminLink>
    <LocaleSwitcher beforeSwitch={confirmLeave} locale={locale} englishLabel={tNav("english")} chineseLabel={tNav("chinese")} switchToEnglishLabel={tNav("switchToEnglish")} switchToChineseLabel={tNav("switchToChinese")}/>
    <AdminAccountMenu identity={identity} role={role}/>
  </header>;
}
