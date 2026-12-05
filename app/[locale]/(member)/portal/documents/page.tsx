import {portalAccessNotice} from "@/components/portal/access-notice";
import {readPortalPage} from "@/lib/portal/access-state";
import {getTranslations, setRequestLocale} from "next-intl/server";

import {DocumentList} from "@/components/portal/document-list";
import {PortalPageHeader} from "@/components/portal/page-header";
import type {AppLocale} from "@/i18n/routing";
import {portalPageActor} from "@/lib/portal/page-actor";
import {PrivateLink as Link} from "@/components/internal-shell/private-link";
import {getDocumentPage} from "@/lib/portal/content";
import {localizedPath} from "@/lib/urls";

export const dynamic = "force-dynamic";

type Props = Readonly<{params: Promise<{locale: string}>; searchParams?: Promise<{membership?: string | string[]; after?: string | string[]}>}>;

export default async function DocumentsPage({params, searchParams}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  const query = await searchParams;
  // Only a Stripe invoice id is a valid continuation; anything else falls back to the latest page.
  const selection = typeof query?.membership === "string" && typeof query.after === "string" && /^in_[a-zA-Z0-9_]{1,250}$/.test(query.after)
    ? {membershipId: query.membership, cursor: query.after} : undefined;
  const href = localizedPath(locale, "/portal/documents");
  const actor = await portalPageActor(locale, selection ? `/portal/documents?${new URLSearchParams({membership: selection.membershipId, after: selection.cursor})}` : "/portal/documents");
  const result = await readPortalPage(() => getDocumentPage(actor, selection));
  if (!result.ok) return portalAccessNotice(locale, result.access);
  const documents = result.value;
  const t = await getTranslations({locale, namespace: "Portal"});

  return (
    <div>
      <PortalPageHeader eyebrow={t("navGroups.benefits")} lead={t("documents.description")} title={t("documents.title")} />
      <DocumentList
        items={documents.items}
        labels={{
          receiptsHeading: t("documents.receiptsHeading"),
          receiptTitle: (amount) => (amount ? t("documents.receiptTitle", {amount}) : t("documents.receiptTitleNoAmount")),
          resourcesHeading: t("documents.resourcesHeading"),
          openReceipt: t("documents.openReceipt"),
          openDocument: t("documents.openDocument"),
          newTab: t("common.newTab"),
          empty: t("documents.empty"),
          emptyLine: t("documents.emptyLine"),
          emptyAction: t("documents.emptyAction"),
        }}
        locale={locale}
      />
      {selection || documents.next.length ? (
        <nav aria-label={t("documents.receiptsHeading")} className="portal-paging">
          {selection ? <Link className="text-link" href={href}>{t("documents.latest")}</Link> : <span />}
          {documents.next.map((next) => (
            <Link className="text-link" href={`${href}?${new URLSearchParams({membership: next.membershipId, after: next.cursor})}`} key={next.membershipId}>
              {t("documents.older", {plan: t(`plans.${next.plan}`)})}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
