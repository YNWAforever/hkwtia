import {PrivateLink as Link} from "@/components/internal-shell/private-link";
import type {AppLocale} from "@/i18n/routing";
import {companyPageHref, companyPages, type CompanyPagePath} from "@/lib/portal/company-selection";

export function CompanyNavigation({companies, selected, path, locale, labels}: Readonly<{
  companies: readonly {id: string; displayName: string}[];
  selected?: string;
  path: CompanyPagePath;
  locale: AppLocale;
  labels: {company: string; overview: string; listing: string; seats: string};
}>) {
  const sections = [labels.overview, labels.listing, labels.seats];
  return <div className="space-y-3">
    <nav className="flex flex-wrap items-center gap-3" aria-label={labels.company}>
      {companies.map(company => <Link key={company.id} className="inline-flex min-h-11 items-center rounded-md border px-3 underline aria-current:font-semibold" href={companyPageHref(locale, path, company.id)} aria-current={company.id === selected ? "true" : undefined}>{company.displayName}</Link>)}
    </nav>
    {selected ? <nav className="flex flex-wrap gap-4 text-sm" aria-label={companies.find(company => company.id === selected)?.displayName}>
      {companyPages.map((href, index) => <Link key={href} href={companyPageHref(locale, href, selected)} className="inline-flex min-h-11 items-center underline aria-current:font-semibold" aria-current={href === path ? "page" : undefined}>{sections[index]}</Link>)}
    </nav> : null}
  </div>;
}
