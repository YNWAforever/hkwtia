import {inactiveMembership, MembershipRequired} from "@/components/portal/membership-required";
import {CompanyNavigation} from "@/components/portal/company-navigation";
import {companyPageHref, selectCompany} from "@/lib/portal/company-selection";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {redirect} from "next/navigation";

import {CompanyProfileForm} from "@/components/portal/company-profile-form";
import type {AppLocale} from "@/i18n/routing";
import {getActor} from "@/lib/auth/actor";
import {saveCompanyProfileAction} from "@/lib/portal/company-profile-actions";
import {updateCompanyAction} from "@/lib/portal/commands";
import {getDashboard} from "@/lib/portal/queries";
import {localizedPath} from "@/lib/urls";

export const dynamic = "force-dynamic";

type Props = Readonly<{params: Promise<{locale: string}>; searchParams: Promise<Record<string, string | string[] | undefined>>}>;

export default async function CompanyPage({params, searchParams}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  const query = await searchParams;
  // The layout redirects anonymous visitors too, but Next renders layout and
  // page in parallel, so a page-level requireActor() would throw UNAUTHORIZED
  // into the runtime log on every anonymous hit (audit F21). `/portal/company`
  // is already in the continuation allowlist, so sign-in returns here.
  const actor = await getActor();
  if (!actor) {
    const destination = typeof query.companyId === "string" ? companyPageHref("en", "/portal/company", query.companyId) : "/portal/company";
    redirect(`${localizedPath(locale, "/member-login")}?next=${encodeURIComponent(destination)}`);
  }
  const dashboard = await getDashboard(actor).catch(inactiveMembership);
  const t = await getTranslations({locale, namespace: "Portal"});
  if (!dashboard) return <MembershipRequired locale={locale} title={t("companyTitle")} description={t("activeMembershipRequired")} statusLabel={t("membershipStatus")} />;
  const tProfile = await getTranslations({locale, namespace: "Portal.companyProfile"});
  const company = selectCompany(dashboard.companies, query.companyId);

  const navigation = <CompanyNavigation companies={dashboard.companies} selected={company?.id} path="/portal/company" locale={locale} labels={{company: t("company"), overview: t("companyTitle"), listing: t("showcaseListing.nav"), seats: t("seats.title")}} />;
  if (!company) {
    return (
      <section className="glass-card space-y-3 p-6 sm:p-10">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("company")}</p>
        <h1 className="font-serif text-4xl font-semibold">{t("companyTitle")}</h1>
        <p className="text-muted-foreground">{t(query.companyId === undefined ? "companyEmpty" : "companyUnavailable")}</p>
        {navigation}
      </section>
    );
  }

  const canManage = company.canManage;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-3">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("company")}</p>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">{t("companyTitle")}</h1>
        <p className="text-muted-foreground">{t("companyDescription")}</p>
      </header>
      {navigation}
      <form key={company.id} action={canManage ? updateCompanyAction : undefined} className="glass-card grid gap-5 p-5 sm:grid-cols-2 sm:p-8">
        <input name="companyId" type="hidden" value={company.id} />
        <label className="space-y-2 text-sm font-medium sm:col-span-2">
          <span>{t("fields.legalName")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60" defaultValue={company.legalName} disabled={!canManage} name="legalName" required />
        </label>
        <label className="space-y-2 text-sm font-medium sm:col-span-2">
          <span>{t("fields.displayName")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60" defaultValue={company.displayName} disabled={!canManage} name="displayName" required />
        </label>
        <label className="space-y-2 text-sm font-medium">
          <span>{t("fields.website")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60" defaultValue={company.website ?? ""} disabled={!canManage} name="website" type="url" />
        </label>
        <label className="space-y-2 text-sm font-medium">
          <span>{t("fields.industry")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60" defaultValue={company.industry ?? ""} disabled={!canManage} name="industry" />
        </label>
        <label className="space-y-2 text-sm font-medium">
          <span>{t("fields.sizeBand")}</span>
          <input className="min-h-11 w-full rounded-md border border-input bg-background px-3 disabled:opacity-60" defaultValue={company.sizeBand ?? ""} disabled={!canManage} name="sizeBand" />
        </label>
        <label className="space-y-2 text-sm font-medium sm:col-span-2">
          <span>{t("fields.description")}</span>
          <textarea className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 disabled:opacity-60" defaultValue={company.description ?? ""} disabled={!canManage} name="description" />
        </label>
        {canManage ? <button className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 sm:col-span-2 sm:justify-self-start" type="submit">{t("save")}</button> : <p className="text-sm text-muted-foreground sm:col-span-2">{t("readOnly")}</p>}
      </form>
      <section className="space-y-3">
        <h2 className="font-serif text-3xl font-semibold tracking-tight">{tProfile("title")}</h2>
        <p className="text-muted-foreground">{tProfile("description")}</p>
        <CompanyProfileForm
          key={company.id}
          action={saveCompanyProfileAction.bind(null, locale, company.id)}
          labels={{
            fields: {
              slug: tProfile("fields.slug"), taglineEn: tProfile("fields.taglineEn"), taglineZhHk: tProfile("fields.taglineZhHk"),
              descriptionZhHk: tProfile("fields.descriptionZhHk"), website: tProfile("fields.website"), tags: tProfile("fields.tags"),
              logoMediaId: tProfile("fields.logoMediaId"),
            },
            logo: {
              choose: tProfile("logo.choose"), alt: tProfile("logo.alt"), upload: tProfile("logo.upload"),
              uploading: tProfile("logo.uploading"), done: tProfile("logo.done"), failed: tProfile("logo.failed"),
            },
            status: {
              hidden: tProfile("status.hidden"), pending_review: tProfile("status.pending_review"),
              published: tProfile("status.published"), rejected: tProfile("status.rejected"),
            },
            statusLabel: tProfile("statusLabel"),
            reviewNotice: tProfile("reviewNotice"),
            // Interpolated here: the reason is data, and the client component
            // never carries a message formatter of its own.
            rejected: company.publicProfileStatus === "rejected" && company.profileRejectionReason
              ? tProfile("rejectedWith", {reason: company.profileRejectionReason})
              : null,
            save: tProfile("save"), publish: tProfile("publish"), saved: tProfile("saved"), submitted: tProfile("submitted"),
            readOnly: t("readOnly"), viewPublic: tProfile("viewPublic"),
            errors: {
              INVALID: tProfile("errors.INVALID"), FORBIDDEN: tProfile("errors.FORBIDDEN"),
              NO_MANAGED_COMPANY: tProfile("errors.NO_MANAGED_COMPANY"),
              INVALID_PROFILE_TRANSITION: tProfile("errors.INVALID_PROFILE_TRANSITION"),
              COMPANY_SLUG_TAKEN: tProfile("errors.COMPANY_SLUG_TAKEN"),
              COMPANY_LOGO_INVALID: tProfile("errors.COMPANY_LOGO_INVALID"),
            },
          }}
          locale={locale}
          publicHref={company.publicProfileStatus === "published" && company.slug ? localizedPath(locale, `/members/${company.slug}`) : null}
          readOnly={!company.canManage}
          values={{
            slug: company.slug ?? "", taglineEn: company.taglineEn ?? "", taglineZhHk: company.taglineZhHk ?? "",
            descriptionZhHk: company.descriptionZhHk ?? "", website: company.website ?? "", logoMediaId: company.logoMediaId ?? "",
            tags: company.tags, status: company.publicProfileStatus, rejectionReason: company.profileRejectionReason,
          }}
        />
      </section>
    </div>
  );
}
