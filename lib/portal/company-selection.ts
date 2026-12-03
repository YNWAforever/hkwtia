import type {AppLocale} from "@/i18n/routing";
import {localizedPath} from "@/lib/urls";

export const companyPages = ["/portal/company", "/portal/company/listing", "/portal/company/seats"] as const;
export type CompanyPagePath = (typeof companyPages)[number];

export function selectCompany<T extends {id: string}>(companies: readonly T[], requested: string | string[] | undefined) {
  return requested === undefined ? companies[0] : companies.find(company => company.id === requested);
}

export function companyPageHref(locale: AppLocale, path: CompanyPagePath, companyId: string) {
  return `${localizedPath(locale, path)}?${new URLSearchParams({companyId})}`;
}
