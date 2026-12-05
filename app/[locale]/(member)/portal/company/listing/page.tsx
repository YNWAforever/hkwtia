import {localizedPath} from "@/lib/urls";
import {CompanyFormScope, CompanySelector} from "@/components/portal/company-selector";
import {companySelectionNotice} from "@/components/portal/company-selection-notice";
import {selectPortalCompany} from "@/lib/portal/company-context";
import {portalAccessNotice} from "@/components/portal/access-notice";
import {readPortalPage} from "@/lib/portal/access-state";
import {transitionListingStatus} from "@/lib/showcase/contracts";
import {getTranslations, setRequestLocale} from "next-intl/server";

import {ShowcaseListingForm} from "@/components/portal/showcase-listing-form";
import {StatusLabel} from "@/components/wt/status-label";
import type {AppLocale} from "@/i18n/routing";
import {portalPageActor} from "@/lib/portal/page-actor";
import {companyContinuation} from "@/lib/portal/continuation";
import {showcaseRepository} from "@/lib/db/repos/showcase";
import {getDashboard} from "@/lib/portal/queries";
import {saveShowcaseDraftAction, submitShowcaseListingAction} from "@/lib/showcase/member-actions";

type Props = Readonly<{params: Promise<{locale: string}>; searchParams?: Promise<Record<string, string | string[] | undefined>>}>;

export default async function CompanyShowcaseListingPage({params, searchParams}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  const actor = await portalPageActor(locale, companyContinuation("/portal/company/listing", (await searchParams)?.companyId));
  const result = await readPortalPage(() => getDashboard(actor));
  if (!result.ok) return portalAccessNotice(locale, result.access);
  const dashboard = result.value;
  const selection = selectPortalCompany(dashboard.companies, (await searchParams)?.companyId);
  if (!selection.ok) return companySelectionNotice(locale, dashboard.companies, "/portal/company/listing");
  const company = selection.company;
  const t = await getTranslations({locale, namespace: "Portal"});
  const tListing = await getTranslations({locale, namespace: "Portal.showcaseListing"});
  const tForms = await getTranslations({locale, namespace: "Portal.forms"});
  const tProfile = await getTranslations({locale, namespace: "Portal.companyProfile"});
  if (!company) {
    return (
      <div>
        <header className="portal-welcome">
          <StatusLabel as="p">{tListing("eyebrow")}</StatusLabel>
          <h1>{tListing("title")}</h1>
          <p className="portal-welcome-lead">{t("companyEmpty")}</p>
        </header>
      </div>
    );
  }
  const listing = await showcaseRepository.getByCompany(actor, company.id);
  const field = (name: string) => tListing(`fields.${name}`);
  const labels = {
    title: tListing("formTitle"),
    feedback: {
      saved: tListing("saved"), submitted: tListing("submitted"), invalid: tListing("invalid"), unavailable: tListing("unavailable"),
      required: tListing("required"), invalidField: tListing("invalidField"), taken: tListing("taken"),
    },
    groups: {
      basics: tListing("groups.basics"), nameTagline: tListing("groups.nameTagline"), descriptions: tListing("groups.descriptions"),
      details: tListing("groups.details"), links: tListing("groups.links"),
    },
    fields: {
      slug: field("slug"), nameEn: field("nameEn"), nameZhHk: field("nameZhHk"), taglineEn: field("taglineEn"), taglineZhHk: field("taglineZhHk"),
      descriptionEn: field("descriptionEn"), descriptionZhHk: field("descriptionZhHk"), category: field("category"), useCases: field("useCases"),
      deploymentOptions: field("deploymentOptions"), supportedLanguages: field("supportedLanguages"), worksWith: field("worksWith"),
      videoUrl: field("videoUrl"), caseStudyUrl: field("caseStudyUrl"), caseStudySummaryEn: field("caseStudySummaryEn"),
      caseStudySummaryZhHk: field("caseStudySummaryZhHk"),
    },
    logo: {
      label: tProfile("fields.logo"), help: tListing("logoHelp"), empty: tForms("image.empty"), previewAlt: tForms("image.previewAlt"),
      external: tForms("image.external"), remove: tForms("image.remove"),
      upload: {
        choose: tProfile("logo.choose"), alt: tProfile("logo.alt"), upload: tProfile("logo.upload"),
        uploading: tProfile("logo.uploading"), done: tProfile("logo.done"), failed: tProfile("logo.failed"),
      },
    },
    commaHelp: tForms("commaHelp"),
    readOnly: tForms("readOnlyNote"),
    saveDraft: tListing("saveDraft"),
    submit: tListing("submit"),
  } as const;
  const value = listing ? {
    slug: listing.slug, nameEn: listing.nameEn, nameZhHk: listing.nameZhHk, taglineEn: listing.taglineEn, taglineZhHk: listing.taglineZhHk, descriptionEn: listing.descriptionEn, descriptionZhHk: listing.descriptionZhHk, category: listing.category, useCases: listing.useCases, deploymentOptions: listing.deploymentOptions, supportedLanguages: listing.supportedLanguages, worksWith: listing.worksWith, videoUrl: listing.videoUrl, caseStudyUrl: listing.caseStudyUrl, caseStudySummaryEn: listing.caseStudySummaryEn, caseStudySummaryZhHk: listing.caseStudySummaryZhHk, logoReference: listing.logoReference,
  } : {};
  return (
    <CompanyFormScope key={company.id}>
      {dashboard.companies.length > 1 ? <CompanySelector action={localizedPath(locale, "/portal/company/listing")} companyId={company.id} choices={dashboard.companies} labels={{choose: t("companySelection.choose"), use: t("companySelection.use"), changeWarning: t("companySelection.changeWarning")}} /> : null}
      <p className="portal-status-note">{t("companySelection.selected", {company: company.displayName})}</p>
      <header className="portal-welcome">
        <StatusLabel as="p">{tListing("eyebrow")}</StatusLabel>
        <h1>{tListing("title")}</h1>
        <p className="portal-welcome-lead">{tListing("description")}</p>
      </header>
      {/* The status word stays the eyebrow; the sentence after it is body text the member reads
        * (final review, same defect as Important 2: whole sentences in the 11px uppercase label). */}
      <div className="portal-form-status portal-listing-status" role="status">
        <p className="portal-form-message"><StatusLabel>{tListing(`statusLabel.${listing?.status ?? "draft"}`)}</StatusLabel></p>
        <p className="portal-status-note">{tListing(`statusNote.${listing?.status ?? "draft"}`)}</p>
      </div>
      {listing?.status === "rejected" && listing.rejectionReason ? (
        <section className="portal-form-section">
          <h2 className="portal-section-title">{tListing("feedbackTitle")}</h2>
          <p className="whitespace-pre-wrap">{listing.rejectionReason}</p>
        </section>
      ) : null}
      {/* A listing under review or published cannot drop back to a draft, so only submit is offered. */}
      <ShowcaseListingForm companyId={company.id} labels={labels} readOnly={!company.canManage} saveAction={company.canManage && transitionListingStatus(listing?.status ?? "draft", "draft") ? saveShowcaseDraftAction : undefined} submitAction={company.canManage ? submitShowcaseListingAction : undefined} value={value} />
    </CompanyFormScope>
  );
}
