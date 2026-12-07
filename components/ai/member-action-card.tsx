"use client";

import {useRef, useState} from "react";

import {cancelMemberAction, confirmMemberAction, readMemberActionReceipt} from "@/app/actions/member-actions";
import {Button} from "@/components/ui/button";
import type {MemberActionCardLabels} from "@/lib/member-actions/labels";
import {
  MEMBER_ACTION_KINDS,
  SUPPORT_TOPICS,
  type MemberActionCard,
  type MemberActionReceipt,
  type MemberActionRejection,
} from "@/lib/member-actions/types";
import {localizedPath} from "@/lib/urls";

type Phase =
  | Readonly<{kind: "ready"}>
  | Readonly<{kind: "working"}>
  | Readonly<{kind: "committed"; receipt: MemberActionReceipt}>
  | Readonly<{kind: "cancelled"}>
  | Readonly<{kind: "rejected"; code: MemberActionRejection | "generic"}>
  | Readonly<{kind: "unknown"}>
  | Readonly<{kind: "in_progress"}>
  | Readonly<{kind: "disabled"}>
  | Readonly<{kind: "context_changed"}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}

/**
 * Parses cards from the concierge `done` event. The stream is our own server,
 * but a card is a button that writes on the member's behalf, so anything that
 * does not match the contract exactly is dropped rather than rendered.
 */
export function parseMemberActionCards(value: unknown): readonly MemberActionCard[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 3).flatMap((raw): MemberActionCard[] => {
    if (typeof raw !== "object" || raw === null) return [];
    const card = raw as Record<string, unknown>;
    const preview = card.preview as Record<string, unknown> | null | undefined;
    const scope = card.scope as Record<string, unknown> | null | undefined;
    if (
      !text(card.intentId, 64) || !UUID.test(card.intentId)
      || !MEMBER_ACTION_KINDS.includes(card.kind as never)
      || !text(card.payloadHash, 64) || !/^[0-9a-f]{64}$/.test(card.payloadHash)
      || !text(card.expiresAt, 40) || Number.isNaN(Date.parse(card.expiresAt))
      || typeof preview !== "object" || preview === null || preview.kind !== card.kind
      || typeof scope !== "object" || scope === null
      || !(scope.kind === "personal" || (scope.kind === "company" && text(scope.companyId, 64) && UUID.test(scope.companyId)))
    ) return [];
    if (preview.kind === "support_request") {
      if (!SUPPORT_TOPICS.includes(preview.topic as never) || !text(preview.message, 1000)) return [];
    } else if (preview.kind === "supplement_response") {
      if (!text(preview.applicationId, 64) || !UUID.test(preview.applicationId) || !Array.isArray(preview.answers)) return [];
      if (preview.answers.some((answer: unknown) => {
        const item = answer as Record<string, unknown> | null;
        return !item || !text(item.label, 500) || !text(item.text, 2000) || (item.url !== undefined && !text(item.url, 2048));
      })) return [];
    } else if (preview.kind === "save_outcome") {
      if (!text(preview.title, 200) || !text(preview.brief, 1000) || !Array.isArray(preview.actions) || preview.actions.length < 1 || preview.actions.length > 3) return [];
      if (!Array.isArray(preview.assumptions) || preview.assumptions.length > 5 || preview.assumptions.some((item: unknown) => !text(item, 300))) return [];
      if (preview.actions.some((action: unknown) => {
        const item = action as Record<string, unknown> | null;
        return !item || !text(item.title, 200) || !text(item.doneWhen, 500)
          || (item.owner !== undefined && !text(item.owner, 80))
          || (item.dueOn !== undefined && !(text(item.dueOn, 10) && /^\d{4}-\d{2}-\d{2}$/.test(item.dueOn)));
      })) return [];
    } else {
      return [];
    }
    return [card as unknown as MemberActionCard];
  });
}

function interpolate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

function shortReference(id: string): string {
  return id.replace(/-/g, "").slice(0, 8).toUpperCase();
}

export type MemberActionCardViewProps = Readonly<{
  card: MemberActionCard;
  labels: MemberActionCardLabels;
  locale: "en" | "zh-HK";
  /** The portal company context the card was prepared under; a confirm from a
   * different context is refused here, and on the server by its own check. */
  contextCompanyId: string;
  currentCompanyId: () => string;
}>;

export function MemberActionCardView({card, labels, locale, contextCompanyId, currentCompanyId}: MemberActionCardViewProps) {
  // One request id per card: a retried click after a lost response reuses it,
  // which is what lets the server return the first result instead of a second write.
  const requestIdRef = useRef<string>(crypto.randomUUID());
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [phase, setPhase] = useState<Phase>({kind: "ready"});
  const busy = phase.kind === "working";
  const formatter = new Intl.DateTimeFormat(locale, {hour: "2-digit", minute: "2-digit"});

  function settle(next: Phase) {
    setPhase(next);
    requestAnimationFrame(() => statusRef.current?.focus());
  }

  async function confirm() {
    if (busy) return;
    if (currentCompanyId() !== contextCompanyId) {
      settle({kind: "context_changed"});
      return;
    }
    setPhase({kind: "working"});
    try {
      const result = await confirmMemberAction({
        intentId: card.intentId,
        expectedPayloadHash: card.payloadHash,
        requestId: requestIdRef.current,
      });
      if (result.status === "committed") settle({kind: "committed", receipt: result.receipt});
      else if (result.status === "rejected") settle({kind: "rejected", code: result.code});
      else if (result.status === "in_progress") settle({kind: "in_progress"});
      else if (result.status === "disabled") settle({kind: "disabled"});
      else settle({kind: "unknown"});
    } catch {
      // The request may have reached the server. Never present this as failed.
      settle({kind: "unknown"});
    }
  }

  async function checkStatus() {
    if (busy) return;
    setPhase({kind: "working"});
    try {
      const result = await readMemberActionReceipt({intentId: card.intentId});
      if (result.status === "committed") settle({kind: "committed", receipt: result.receipt});
      else if (result.status === "pending" && result.intentStatus === "prepared") settle({kind: "ready"});
      else if (result.status === "pending" && result.intentStatus === "cancelled") settle({kind: "cancelled"});
      else if (result.status === "pending" && result.intentStatus === "failed") {
        const code = result.failureCode as MemberActionRejection | undefined;
        settle({kind: "rejected", code: code && code in labels.errors ? code : "generic"});
      } else settle({kind: "unknown"});
    } catch {
      settle({kind: "unknown"});
    }
  }

  async function cancel() {
    if (busy) return;
    setPhase({kind: "working"});
    try {
      const result = await cancelMemberAction({intentId: card.intentId});
      if (result.status === "cancelled") settle({kind: "cancelled"});
      else if (result.status === "disabled") settle({kind: "disabled"});
      else settle({kind: "rejected", code: result.code});
    } catch {
      settle({kind: "rejected", code: "generic"});
    }
  }

  const preview = card.preview;
  const status: string | null = phase.kind === "committed"
    ? interpolate(labels.committed, {reference: shortReference(phase.receipt.reference.id)})
    : phase.kind === "cancelled" ? labels.cancelled
      : phase.kind === "rejected" ? (labels.errors[phase.code] ?? labels.errors.generic)
        : phase.kind === "unknown" ? labels.unknown
          : phase.kind === "in_progress" ? labels.inProgress
            : phase.kind === "disabled" ? labels.disabled
              : phase.kind === "context_changed" ? labels.contextChanged
                : null;
  const actionable = phase.kind === "ready" || phase.kind === "working";

  return (
    <section
      aria-labelledby={`member-action-${card.intentId}`}
      className="mt-3 rounded-md border border-primary/30 bg-background p-3"
      data-member-action-kind={card.kind}
    >
      <h3 id={`member-action-${card.intentId}`} className="text-sm font-semibold">
        {labels.previewTitle[card.kind]}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {card.scope.kind === "company" ? labels.scopeCompany : labels.scopePersonal}
      </p>
      <dl className="mt-2 space-y-2 text-sm">
        {preview.kind === "support_request" ? (
          <>
            <div>
              <dt className="text-xs font-semibold">{labels.topic}</dt>
              <dd>{labels.topics[preview.topic]}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold">{labels.message}</dt>
              <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{preview.message}</dd>
            </div>
          </>
        ) : null}
        {preview.kind === "supplement_response" ? preview.answers.map((answer) => (
          <div key={answer.itemId}>
            <dt className="text-xs font-semibold [overflow-wrap:anywhere]">{answer.label}</dt>
            {answer.text ? <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{answer.text}</dd> : null}
            {/* Shown as text, never as a link: the member checks what will be sent. */}
            {answer.url ? <dd className="text-xs [overflow-wrap:anywhere]">{interpolate(labels.link, {url: answer.url})}</dd> : null}
          </div>
        )) : null}
        {preview.kind === "save_outcome" ? (
          <>
            <div>
              <dd className="font-medium [overflow-wrap:anywhere]">{preview.title}</dd>
            </div>
            {preview.brief ? (
              <div>
                <dt className="text-xs font-semibold">{labels.outcomeBrief}</dt>
                <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{preview.brief}</dd>
              </div>
            ) : null}
            {preview.actions.map((action, index) => (
              <div key={`${card.intentId}-${index}`}>
                <dt className="[overflow-wrap:anywhere]">{action.title}</dt>
                <dd className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{interpolate(labels.actionDoneWhen, {text: action.doneWhen})}</dd>
                {action.owner ? <dd className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{interpolate(labels.actionOwner, {name: action.owner})}</dd> : null}
                {action.dueOn ? <dd className="text-xs text-muted-foreground">{interpolate(labels.actionDueOn, {date: action.dueOn})}</dd> : null}
              </div>
            ))}
            {preview.assumptions.length ? (
              <div>
                <dt className="text-xs font-semibold">{labels.outcomeAssumptions}</dt>
                {preview.assumptions.map((assumption, index) => (
                  <dd key={`${card.intentId}-assumption-${index}`} className="[overflow-wrap:anywhere]">{assumption}</dd>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </dl>
      {actionable ? (
        <>
          <p className="mt-2 text-xs">{labels.notSentYet}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {interpolate(labels.validUntil, {time: formatter.format(new Date(card.expiresAt))})}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" className="min-h-11" disabled={busy} onClick={confirm}>
              {busy ? labels.confirming : labels.confirm}
            </Button>
            <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={busy} onClick={cancel}>
              {labels.cancel}
            </Button>
          </div>
        </>
      ) : null}
      <p ref={statusRef} tabIndex={-1} role="status" aria-live="polite" className="mt-2 text-sm font-medium focus:outline-none">
        {status}
      </p>
      {phase.kind === "unknown" || phase.kind === "in_progress" ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {phase.kind === "unknown" ? (
            // Same request id as the first click: if the write landed, the server
            // returns its receipt; if a transient failure stopped it before the
            // write, this runs it again. It can never send twice.
            <Button type="button" size="sm" className="min-h-11" onClick={confirm}>
              {labels.retry}
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={checkStatus}>
            {labels.checkStatus}
          </Button>
        </div>
      ) : null}
      {phase.kind === "committed" && preview.kind === "supplement_response" ? (
        <a className="mt-2 inline-flex min-h-11 items-center text-sm text-primary underline" href={localizedPath(locale, `/portal/applications/${preview.applicationId}`)}>
          {labels.viewApplication}
        </a>
      ) : null}
      {phase.kind === "committed" && preview.kind === "save_outcome" ? (
        <a className="mt-2 inline-flex min-h-11 items-center text-sm text-primary underline" href={localizedPath(locale, "/portal/outcomes")}>
          {labels.viewOutcomes}
        </a>
      ) : null}
    </section>
  );
}
