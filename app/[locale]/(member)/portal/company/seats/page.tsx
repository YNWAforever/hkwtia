import {inactiveMembership, MembershipRequired} from "@/components/portal/membership-required";
import {CompanyNavigation} from "@/components/portal/company-navigation";
import {companyPageHref, selectCompany} from "@/lib/portal/company-selection";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {auth} from "@/lib/auth/server";
import {redirect} from "next/navigation";

import {SeatInviteForm} from "@/components/portal/seat-invite-form";
import {SeatTable} from "@/components/portal/seat-table";
import type {AppLocale} from "@/i18n/routing";
import {requireActor} from "@/lib/auth/actor";
import {changeSeatRole, inviteSeat, revokeInvitation, revokeSeat, type SeatRole} from "@/lib/db/repos/seats";
import {isBenefitEligibleMembershipStatus} from "@/lib/membership/entitlements";
import {getSeatOverview} from "@/lib/portal/seats";
import {localizedPath} from "@/lib/urls";
import {appEnv} from "@/lib/config/env";

export const dynamic = "force-dynamic";

type Props = Readonly<{params: Promise<{locale: string}>; searchParams: Promise<Record<string, string | string[] | undefined>>}>;

function invitationCallbackUrl(locale: AppLocale, token: string): string {
  const url = new URL(localizedPath(locale, "/portal/company/seats/accept"), appEnv().appUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

async function inviteSeatAction(formData: FormData) {
  "use server";
  const actor = await requireActor();
  const locale = formData.get("locale") === "zh-HK" ? "zh-HK" : "en";
  const companyId = String(formData.get("companyId") ?? "");
  const returnPath = companyPageHref(locale, "/portal/company/seats", companyId);
  let createdInvitation: Awaited<ReturnType<typeof inviteSeat>> | null = null;
  try {
    const invitation = await inviteSeat(actor, companyId, {email: String(formData.get("email") ?? ""), role: String(formData.get("role") ?? "member") as SeatRole});
    createdInvitation = invitation;
    if (invitation.token) {
      const result = await auth.signIn.magicLink({email: invitation.invitedEmail, callbackURL: invitationCallbackUrl(locale, invitation.token)});
      if (result.error) throw new Error("INVITATION_DELIVERY_FAILED");
    }
    redirect(returnPath);
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") throw error;
    if (createdInvitation?.token) await revokeInvitation(actor, createdInvitation.id).catch(() => undefined);
    redirect(`${returnPath}&error=1`);
  }
}

async function revokeSeatAction(formData: FormData) {
  "use server";
  const actor = await requireActor();
  const locale = formData.get("locale") === "zh-HK" ? "zh-HK" : "en";
  const companyId = String(formData.get("companyId") ?? "");
  const returnPath = companyPageHref(locale, "/portal/company/seats", companyId);
  try {
    await revokeSeat(actor, String(formData.get("memberId") ?? ""), companyId);
    redirect(returnPath);
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") throw error;
    redirect(`${returnPath}&error=1`);
  }
}

async function revokeInvitationAction(formData: FormData) {
  "use server";
  const actor = await requireActor();
  const locale = formData.get("locale") === "zh-HK" ? "zh-HK" : "en";
  const companyId = String(formData.get("companyId") ?? "");
  const returnPath = companyPageHref(locale, "/portal/company/seats", companyId);
  try {
    await revokeInvitation(actor, String(formData.get("invitationId") ?? ""), companyId);
    redirect(returnPath);
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") throw error;
    redirect(`${returnPath}&error=1`);
  }
}

async function changeSeatRoleAction(formData: FormData) {
  "use server";
  const actor = await requireActor();
  const locale = formData.get("locale") === "zh-HK" ? "zh-HK" : "en";
  const companyId = String(formData.get("companyId") ?? "");
  const returnPath = companyPageHref(locale, "/portal/company/seats", companyId);
  try {
    await changeSeatRole(actor, String(formData.get("memberId") ?? ""), String(formData.get("role") ?? "member") as SeatRole, companyId);
    redirect(returnPath);
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") throw error;
    redirect(`${returnPath}&error=1`);
  }
}
export default async function CompanySeatsPage({params, searchParams}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  const query = await searchParams;
  const hasError = query.error === "1";
  setRequestLocale(locale);
  const actor = await requireActor();
  const t = await getTranslations({locale, namespace: "Portal"});
  const dashboard = await import("@/lib/portal/queries").then(({getDashboard}) => getDashboard(actor).catch(inactiveMembership));
  if (!dashboard) return <MembershipRequired locale={locale} title={t("seats.title")} description={t("activeMembershipRequired")} statusLabel={t("membershipStatus")} />;
  const company = selectCompany(dashboard.companies, query.companyId);
  const navigation = <CompanyNavigation companies={dashboard.companies} selected={company?.id} path="/portal/company/seats" locale={locale} labels={{company: t("company"), overview: t("companyTitle"), listing: t("showcaseListing.nav"), seats: t("seats.title")}} />;
  if (!company) return <section className="glass-card space-y-3 p-6 sm:p-10"><h1 className="font-serif text-4xl font-semibold">{t("seats.title")}</h1><p className="text-muted-foreground">{t(query.companyId === undefined ? "seats.empty" : "companyUnavailable")}</p>{navigation}</section>;
  const canUseSeats = dashboard.memberships.some(membership => membership.companyId === company.id && isBenefitEligibleMembershipStatus(membership.status));
  if (!canUseSeats) return <section className="glass-card space-y-3 p-6 sm:p-10"><h1 className="font-serif text-4xl font-semibold">{t("seats.title")}</h1><p>{t("seats.pendingMembership")}</p>{navigation}</section>;
  const overview = await getSeatOverview(actor, company.id);
  if (!overview) return <section className="glass-card space-y-3 p-6 sm:p-10"><h1 className="font-serif text-4xl font-semibold">{t("seats.title")}</h1><p className="text-muted-foreground">{t("seats.empty")}</p>{navigation}</section>;
  const labels = {members: t("seats.members"), pending: t("seats.pending"), email: t("seats.email"), role: t("seats.role"), revoke: t("seats.revoke"), inviteRevoke: t("seats.inviteRevoke"), changeRole: t("seats.changeRole"), owner: t("seats.owner"), admin: t("seats.admin"), member: t("seats.member"), noPending: t("seats.noPending")};
  return <div className="mx-auto max-w-4xl space-y-8"><header className="space-y-3"><p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("company")}</p><h1 className="font-serif text-4xl font-semibold tracking-tight">{t("seats.title")}</h1><p className="text-muted-foreground">{t("seats.description")}</p>{hasError ? <p className="text-sm text-destructive" role="alert">{t("seats.errors.generic")}</p> : null}<p className="text-sm text-muted-foreground">{t("seats.capacity", {used: overview.members.length + new Set(overview.invitations.map(invitation => invitation.invitedEmail.trim().toLowerCase())).size, limit: overview.seatLimit})}</p></header>{navigation}{overview.canManage ? <SeatInviteForm key={company.id} action={inviteSeatAction} canGrantOwner={overview.canGrantOwner} companyId={overview.companyId} labels={{email: t("seats.email"), invite: t("seats.invite"), inviting: t("seats.inviting"), role: t("seats.role"), member: t("seats.member"), admin: t("seats.admin"), owner: t("seats.owner")}} locale={locale} /> : null}<SeatTable canGrantOwner={overview.canGrantOwner} canManage={overview.canManage} changeRoleAction={overview.canManage ? changeSeatRoleAction : undefined} invitations={overview.invitations} labels={labels} locale={locale} members={overview.members} revokeAction={overview.canManage ? revokeSeatAction : undefined} revokeInvitationAction={overview.canManage ? revokeInvitationAction : undefined} /></div>;
}
