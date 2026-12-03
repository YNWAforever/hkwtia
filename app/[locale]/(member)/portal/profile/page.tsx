import {inactiveMembership, MembershipRequired} from "@/components/portal/membership-required";
import {getTranslations, setRequestLocale} from "next-intl/server";

import type {AppLocale} from "@/i18n/routing";
import {requireActor} from "@/lib/auth/actor";
import {getDashboard} from "@/lib/portal/queries";
import {PersonalProfileForm} from "@/components/portal/personal-profile-form";

export const dynamic = "force-dynamic";

type Props = Readonly<{params: Promise<{locale: string}>}>;

export default async function ProfilePage({params}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  const actor = await requireActor();
  const dashboard = await getDashboard(actor).catch(inactiveMembership);
  const t = await getTranslations({locale, namespace: "Portal"});
  if (!dashboard) return <MembershipRequired locale={locale} title={t("profileTitle")} description={t("activeMembershipRequired")} statusLabel={t("membershipStatus")} />;
  const profile = dashboard.profile;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-3">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("profile")}</p>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">{t("profileTitle")}</h1>
        <p className="text-muted-foreground">{t("profileDescription")}</p>
      </header>
      <PersonalProfileForm locale={locale} profile={profile} />
    </div>
  );
}
