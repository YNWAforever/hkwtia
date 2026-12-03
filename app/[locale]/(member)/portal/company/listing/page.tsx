import {inactiveMembership, MembershipRequired} from "@/components/portal/membership-required";
import {CompanyNavigation} from "@/components/portal/company-navigation";
import {transitionListingStatus} from "@/lib/showcase/contracts";
import {selectCompany} from "@/lib/portal/company-selection";
import {getTranslations, setRequestLocale} from "next-intl/server";

import {ShowcaseListingForm} from "@/components/portal/showcase-listing-form";
import type {AppLocale} from "@/i18n/routing";
import {requireActor} from "@/lib/auth/actor";
import {showcaseRepository} from "@/lib/db/repos/showcase";
import {getDashboard} from "@/lib/portal/queries";
import {saveShowcaseDraftAction, submitShowcaseListingAction} from "@/lib/showcase/member-actions";

type Props = Readonly<{params: Promise<{locale: string}>; searchParams: Promise<Record<string, string | string[] | undefined>>}>;

export default async function CompanyShowcaseListingPage({params, searchParams}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  const query = await searchParams;
  const actor = await requireActor();
  const dashboard = await getDashboard(actor).catch(inactiveMembership);
  const t = await getTranslations({locale, namespace: "Portal"});
  if (!dashboard) return <MembershipRequired locale={locale} title={t("showcaseListing.title")} description={t("activeMembershipRequired")} statusLabel={t("membershipStatus")} />;
  const company = selectCompany(dashboard.companies, query.companyId);
  const navigation = <CompanyNavigation companies={dashboard.companies} selected={company?.id} path="/portal/company/listing" locale={locale} labels={{company: t("company"), overview: t("companyTitle"), listing: t("showcaseListing.nav"), seats: t("seats.title")}} />;
  if (!company) {
    return <section className="glass-card space-y-3 p-6"><p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("showcaseListing.eyebrow")}</p><h1 className="font-serif text-4xl font-semibold">{t("showcaseListing.title")}</h1><p className="text-muted-foreground">{t(query.companyId === undefined ? "companyEmpty" : "companyUnavailable")}</p>{navigation}</section>;
  }
  const listing = await showcaseRepository.getByCompany(actor, company.id);
  const labels = {
    feedback: {saved: t("showcaseListing.saved"), submitted: t("showcaseListing.submitted"), invalid: t("showcaseListing.invalid"),
      unavailable: t("showcaseListing.unavailable"), required: t("showcaseListing.required"), invalidField: t("showcaseListing.invalidField"), taken: t("showcaseListing.taken")},
    title: t("showcaseListing.formTitle"), slug: t("showcaseListing.fields.slug"), nameEn: t("showcaseListing.fields.nameEn"), nameZhHk: t("showcaseListing.fields.nameZhHk"), taglineEn: t("showcaseListing.fields.taglineEn"), taglineZhHk: t("showcaseListing.fields.taglineZhHk"), descriptionEn: t("showcaseListing.fields.descriptionEn"), descriptionZhHk: t("showcaseListing.fields.descriptionZhHk"), category: t("showcaseListing.fields.category"), useCases: t("showcaseListing.fields.useCases"), deploymentOptions: t("showcaseListing.fields.deploymentOptions"), supportedLanguages: t("showcaseListing.fields.supportedLanguages"), worksWith: t("showcaseListing.fields.worksWith"), videoUrl: t("showcaseListing.fields.videoUrl"), caseStudyUrl: t("showcaseListing.fields.caseStudyUrl"), caseStudySummaryEn: t("showcaseListing.fields.caseStudySummaryEn"), caseStudySummaryZhHk: t("showcaseListing.fields.caseStudySummaryZhHk"), logoReference: t("showcaseListing.fields.logoReference"), saveDraft: t("showcaseListing.saveDraft"), submit: t("showcaseListing.submit"),
  } as const;
  const value = listing ? {
    slug: listing.slug === `draft:${company.id}` ? "" : listing.slug, nameEn: listing.nameEn, nameZhHk: listing.nameZhHk, taglineEn: listing.taglineEn, taglineZhHk: listing.taglineZhHk, descriptionEn: listing.descriptionEn, descriptionZhHk: listing.descriptionZhHk, category: listing.category, useCases: listing.useCases, deploymentOptions: listing.deploymentOptions, supportedLanguages: listing.supportedLanguages, worksWith: listing.worksWith, videoUrl: listing.videoUrl, caseStudyUrl: listing.caseStudyUrl, caseStudySummaryEn: listing.caseStudySummaryEn, caseStudySummaryZhHk: listing.caseStudySummaryZhHk, logoReference: listing.logoReference,
  } : {};
  return <div className="mx-auto max-w-4xl space-y-8"><header className="space-y-3"><p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("showcaseListing.eyebrow")}</p><h1 className="font-serif text-4xl font-semibold tracking-tight">{t("showcaseListing.title")}</h1><p className="text-muted-foreground">{t("showcaseListing.description")}</p></header>{navigation}<p className="text-sm text-muted-foreground">{listing ? t(`showcaseListing.status.${listing.status}`) : t("showcaseListing.status.draft")}</p>
    {listing?.status === "rejected" && listing.rejectionReason ? <section className="space-y-2"><h2 className="font-semibold">{t("showcaseListing.feedbackTitle")}</h2><p className="whitespace-pre-wrap">{listing.rejectionReason}</p></section> : null}
    <ShowcaseListingForm key={company.id} companyId={company.id} value={value} labels={labels} saveAction={company.canManage && transitionListingStatus(listing?.status ?? "draft", "draft") ? saveShowcaseDraftAction : undefined} submitAction={company.canManage ? submitShowcaseListingAction : undefined} readOnly={!company.canManage} /></div>;
}
