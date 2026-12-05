import type {Metadata} from "next";
import {getTranslations, setRequestLocale} from "next-intl/server";

import {DirectoryPrompts} from "@/components/marketing/directory-prompts";
import {ShowcaseCard} from "@/components/marketing/showcase-card";
import {ShowcaseFilters} from "@/components/marketing/showcase-filters";
import {SolutionNeeds} from "@/components/marketing/solution-needs";
import {SolutionPathways} from "@/components/marketing/solution-pathways";
import {StructuredData} from "@/components/seo/structured-data";
import {HonestEmpty} from "@/components/wt/honest-empty";
import {PageHero} from "@/components/wt/page-hero";
import {Section} from "@/components/wt/section";
import type {AppLocale} from "@/i18n/routing";
import {showcaseRepository} from "@/lib/db/repos/showcase";
import {buildPageMetadata} from "@/lib/metadata";
import {routeBreadcrumbItems} from "@/lib/seo/route-breadcrumbs";
import {readShowcaseSearch, toPublicListing} from "@/lib/showcase/contracts";
import {buildBreadcrumbData} from "@/lib/structured-data";
import {localizedPath} from "@/lib/urls";

export const dynamic = "force-dynamic";
type Props = Readonly<{params: Promise<{locale: string}>; searchParams: Promise<Record<string, string | string[] | undefined>>}>;

const PROMPTS = [
  {key: "aiConcierge", query: "AI concierge"},
  {key: "cybersecurity", query: "Cybersecurity"},
  {key: "crossBorderTrade", query: "Cross-border trade"},
  {key: "cloudMigration", query: "Cloud migration"},
  {key: "generativeAi", query: "Generative AI"},
  {key: "fintech", query: "Fintech"},
] as const;

const USE_CASES = [
  "customerService", "cybersecurity", "tradeCompliance", "supplyChain", "fintechPayments", "dataAnalytics",
  "hrTalent", "marketingAutomation", "legalCompliance", "smartManufacturing", "sustainabilityEsg", "crossBorderTrade",
] as const;
const USE_CASE_SLUGS: Record<(typeof USE_CASES)[number], string> = {
  customerService: "customer-service", cybersecurity: "cybersecurity", tradeCompliance: "trade-compliance",
  supplyChain: "supply-chain", fintechPayments: "fintech-payments", dataAnalytics: "data-analytics",
  hrTalent: "hr-talent", marketingAutomation: "marketing-automation", legalCompliance: "legal-compliance",
  smartManufacturing: "smart-manufacturing", sustainabilityEsg: "sustainability-esg", crossBorderTrade: "cross-border-trade",
};
export async function generateMetadata({params}: Props): Promise<Metadata> {
  const {locale} = await params;
  const t = await getTranslations({locale, namespace: "Showcase"});
  return buildPageMetadata({locale: locale as AppLocale, pathname: "/showcase", title: t("metaTitle"), description: t("metaDescription")});
}

export default async function ShowcasePage({params, searchParams}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  const [t, tCommon, tRoot, pathways, query] = await Promise.all([
    getTranslations({locale, namespace: "Showcase"}),
    getTranslations({locale, namespace: "Common"}),
    // Unscoped: the breadcrumb label keys are fully qualified (`Navigation.links.*`).
    getTranslations({locale}),
    getTranslations({locale, namespace: "Home.pathways"}),
    searchParams,
  ]);
  const {filters, shortened} = readShowcaseSearch(query);
  const hasFilters = Object.values(filters).some(Boolean);
  // A failed read is unknown availability, not zero published listings.
  const rows = await showcaseRepository.listPublished(filters).catch(() => null);
  const listings = rows?.map((row) => toPublicListing(row, locale)) ?? [];
  const cardLabels = {premium: t("premium"), goneGlobal: t("goneGlobal"), memberSince: t("memberSince"), category: t("filters.category"), view: t("view")};
  const filterLabels = {search: t("filters.search"), category: t("filters.category"), useCase: t("filters.useCase"), deployment: t("filters.deployment"), language: t("filters.language"), worksWith: t("filters.worksWith"), submit: t("filters.submit"), clear: t("filters.clear")};
  const prompts = PROMPTS.map((prompt) => ({query: prompt.query, label: t(`prompts.${prompt.key}`)}));
  const chips = USE_CASES.map((key) => ({slug: USE_CASE_SLUGS[key], label: t(`needs.${key}`)}));
  // Same holding rule as /members: no prompt, filter, need, or pathway chrome
  // until a listing is actually published. Consent workflow code is untouched.
  const holding = rows !== null && listings.length === 0 && !hasFilters;
  const hero = (
    <PageHero
      breadcrumb={{homeHref: "/", homeLabel: tCommon("breadcrumbHome"), current: t("title")}}
      breadcrumbLabel={tCommon("breadcrumbLabel")}
      className={holding ? "directory-holding" : undefined}
      eyebrow={t("eyebrow")}
      lead={holding ? t("noPublishedDescription") : t("description")}
      title={holding ? t("noPublishedTitle") : t("title")}
      actions={holding ? [{href: localizedPath(locale, "/programmes"), label: pathways("items.startups.cta"), plain: true}] : undefined}
    />
  );

  return <>
    {holding ? <div role="status" aria-live="polite">{hero}</div> : hero}
    {holding ? null : <Section id="results" labelledBy="showcase-results-title">
      <h2 className="sr-only" id="showcase-results-title">{t("resultsTitle")}</h2>
      <DirectoryPrompts locale={locale} prompts={prompts} />
      {shortened ? <p role="status">{t("filtersShortened")}</p> : null}
      <ShowcaseFilters filters={filters} labels={filterLabels} locale={locale} />
      <SolutionNeeds chips={chips} filters={filters} locale={locale} />
      {rows === null
        ? <HonestEmpty copy={t("unavailableDescription")} title={t("unavailableTitle")} variant="inner" />
        : listings.length > 0
        ? <div className="partner-record-grid">{listings.map((listing) => <ShowcaseCard key={listing.slug} labels={cardLabels} listing={listing} locale={locale} />)}</div>
        : <HonestEmpty actions={[{label: t("filters.clear"), href: "/showcase"}]} copy={t("emptyDescription")} title={t("emptyTitle")} variant="inner" />}
    </Section>}
    {holding ? null : <Section labelledBy="showcase-pathways-title">
      <h2 className="sr-only" id="showcase-pathways-title">{t("pathways.heading")}</h2>
      <SolutionPathways
        buyer={{label: t("pathways.buyer.label"), title: t("pathways.buyer.title"), copy: t("pathways.buyer.copy"), action: t("pathways.buyer.action"), href: "/contact"}}
        provider={{label: t("pathways.provider.label"), title: t("pathways.provider.title"), copy: t("pathways.provider.copy"), action: t("ownerCta"), href: "/portal/company/listing"}}
      />
    </Section>}
    <StructuredData data={buildBreadcrumbData(routeBreadcrumbItems(locale, "/showcase", tRoot))} />
  </>;
}
