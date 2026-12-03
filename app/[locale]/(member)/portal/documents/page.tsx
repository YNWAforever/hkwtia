import {inactiveMembership, MembershipRequired} from "@/components/portal/membership-required";
import {getTranslations, setRequestLocale} from "next-intl/server";

import {DocumentList} from "@/components/portal/document-list";
import type {AppLocale} from "@/i18n/routing";
import {requireActor} from "@/lib/auth/actor";
import {PrivateLink as Link} from "@/components/internal-shell/private-link";
import {localizedPath} from "@/lib/urls";
import {getDocumentPage} from "@/lib/portal/content";

export const dynamic = "force-dynamic";

type Props = Readonly<{params: Promise<{locale: string}>; searchParams?: Promise<{membership?: string | string[]; after?: string | string[]}>}>;

export default async function DocumentsPage({params, searchParams}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  const actor = await requireActor();
  const t = await getTranslations({locale, namespace: "Portal"});
  const query = await searchParams;
  const selection = typeof query?.membership === "string" && typeof query.after === "string" && /^in_[a-zA-Z0-9_]{1,250}$/.test(query.after)
    ? {membershipId: query.membership, cursor: query.after} : undefined;
  const href = localizedPath(locale, "/portal/documents");
  const documents = await getDocumentPage(actor, selection).catch(inactiveMembership);
  if (documents === null) return <MembershipRequired locale={locale} title={t("documents.title")} description={t("activeMembershipRequired")} statusLabel={t("membershipStatus")} />;

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{t("documents.title")}</p>
        <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">{t("documents.title")}</h1>
        <p className="text-lg text-muted-foreground">{t("documents.description")}</p>
      </header>
      <DocumentList locale={locale} items={documents.items} empty={t("documents.empty")} labels={{receipt: t("documents.receipt"), resource: t("documents.resource"), open: t("documents.open")}} />
      {selection ? <Link className="underline" href={href}>{t("documents.latest")}</Link> : null}
      {documents.next.map(next => <Link key={next.membershipId} className="block underline" href={`${href}?${new URLSearchParams({membership: next.membershipId, after: next.cursor})}`}>
        {t("documents.older", {plan: t(`plans.${next.plan}`)})}
      </Link>)}
    </div>
  );
}