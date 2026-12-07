import {randomUUID} from "node:crypto";

import {getMessages, setRequestLocale} from "next-intl/server";
import {notFound} from "next/navigation";

import {PrivateLink as Link} from "@/components/internal-shell/private-link";
import {PortalPageHeader} from "@/components/portal/page-header";
import {OutcomeCard, OutcomeCreateForm} from "@/components/portal/member-outcomes";
import type {AppLocale} from "@/i18n/routing";
import {memberActionsEnabled} from "@/lib/member-actions/flag";
import {createMemberOutcomeBinding} from "@/lib/member-outcomes/binding";
import type {MemberOutcomeLabels} from "@/lib/member-outcomes/labels";
import {portalPageActor} from "@/lib/portal/page-actor";
import {localizedPath} from "@/lib/urls";

export const dynamic = "force-dynamic";

type Props = Readonly<{
  params: Promise<{locale: string}>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}>;

export default async function PortalOutcomesPage({params, searchParams}: Props) {
  const {locale: localeValue} = await params;
  const locale = localeValue as AppLocale;
  setRequestLocale(locale);
  // R3 pilot: the page does not exist while the switch is off.
  if (!memberActionsEnabled()) notFound();
  const actor = await portalPageActor(locale, "/portal/outcomes");
  if (actor.kind !== "member") notFound();
  const cursorParam = (await searchParams)?.cursor;
  const cursor = typeof cursorParam === "string" ? cursorParam : undefined;
  const [page, messages] = await Promise.all([
    // A failed read renders an honest error state, never a 500.
    createMemberOutcomeBinding()
      .list({kind: "member", profileId: actor.profileId}, {scope: {kind: "personal"}, ...(cursor ? {cursor} : {})})
      .catch(() => null),
    getMessages(),
  ]);
  const labels = (messages as unknown as {MemberOutcomes: MemberOutcomeLabels}).MemberOutcomes;

  return (
    <div className="portal-outcomes">
      <PortalPageHeader eyebrow={labels.eyebrow} lead={labels.lead} title={labels.title} />
      {page === null ? (
        <p className="portal-form-alert" role="alert">{labels.loadError}</p>
      ) : page.items.length === 0 ? (
        <p className="portal-status-note">{labels.empty}</p>
      ) : (
        <ul className="portal-card-grid">
          {page.items.map((outcome) => <OutcomeCard key={outcome.id} labels={labels} outcome={outcome} />)}
        </ul>
      )}
      {page?.nextCursor ? (
        <Link className="portal-button-outline" href={`${localizedPath(locale, "/portal/outcomes")}?${new URLSearchParams({cursor: page.nextCursor}).toString()}`}>
          {labels.older}
        </Link>
      ) : null}
      <OutcomeCreateForm labels={labels} requestId={randomUUID()} />
    </div>
  );
}
