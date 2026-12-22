"use client";

import {useTranslations} from "next-intl";
import {PortalSignOutButton} from "@/components/portal/portal-sign-out-button";
import {useAdminUnsavedChanges} from "@/components/admin/unsaved-changes-guard";

type Role = "staff" | "exco" | "superadmin";
export function AdminAccountMenu({identity, role}: Readonly<{identity: string; role: Role}>) {
  const t = useTranslations("Admin");
  const {confirmLeave} = useAdminUnsavedChanges();
  return <details className="relative">
    <summary title={`${identity} — ${t(`shell.roles.${role}`)}`} className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-md border px-2 text-sm focus-visible:outline-2 focus-visible:outline-primary sm:gap-2 sm:px-3 [&::-webkit-details-marker]:hidden">
      <span className="max-w-20 truncate font-medium sm:max-w-32">{identity}</span>
      <span className="hidden text-muted-foreground sm:inline">{t(`shell.roles.${role}`)}</span>
    </summary>
    <div className="absolute right-0 z-50 mt-1 min-w-48 rounded-md border bg-background p-2 shadow-lg">
      <p className="px-3 py-2 text-xs text-muted-foreground">{t("shell.account")}</p>
      <PortalSignOutButton beforeSignOut={confirmLeave} destination="/admin-login" errorLabel={t("shell.signOutError")} label={t("shell.signOut")}/>
      <PortalSignOutButton beforeSignOut={confirmLeave} destination="/admin-login" errorLabel={t("shell.signOutError")} label={t("shell.switchAccount")}/>
    </div>
  </details>;
}
