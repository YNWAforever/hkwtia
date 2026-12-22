"use client";

import {useRouter} from "next/navigation";
import {useId, useRef, useState, type FormEvent} from "react";

import {saveMemberOutcome, setMemberOutcomeActionStatus} from "@/app/actions/member-outcomes";
import type {MemberOutcomeLabels} from "@/lib/member-outcomes/labels";
import {MAX_OUTCOME_ACTIONS, outcomeDraftSchema, outcomeStatus, type MemberOutcome, type OutcomeActionStatus} from "@/lib/member-outcomes/types";

function interpolate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

type DraftAction = {key: number; title: string; doneWhen: string};

/**
 * Writes one personal plan. requestId comes from the server render, so a
 * double submit or a retry after a lost response saves the plan once; the
 * refresh after a save renders a fresh id for the next plan.
 */
export function OutcomeCreateForm({requestId, labels}: Readonly<{requestId: string; labels: MemberOutcomeLabels}>) {
  const router = useRouter();
  const id = useId();
  const nextKey = useRef(1);
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [actions, setActions] = useState<DraftAction[]>([{key: 0, title: "", doneWhen: ""}]);
  const [phase, setPhase] = useState<"idle" | "saving" | "saved" | "invalid" | "failed">("idle");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === "saving") return;
    const draft = outcomeDraftSchema.safeParse({
      title,
      brief,
      actions: actions.map(({title: actionTitle, doneWhen}) => ({title: actionTitle, doneWhen})),
      assumptions: [],
    });
    if (!draft.success) {
      setPhase("invalid");
      return;
    }
    setPhase("saving");
    try {
      const result = await saveMemberOutcome({draft: draft.data, requestId});
      if (result.status !== "saved") {
        setPhase(result.status === "rejected" && result.code === "invalid_input" ? "invalid" : "failed");
        return;
      }
      setTitle("");
      setBrief("");
      setActions([{key: nextKey.current++, title: "", doneWhen: ""}]);
      setPhase("saved");
      router.refresh();
    } catch {
      setPhase("failed");
    }
  }

  const update = (key: number, field: "title" | "doneWhen", value: string) =>
    setActions((current) => current.map((action) => action.key === key ? {...action, [field]: value} : action));

  return (
    <form className="portal-form portal-outcome-form" noValidate aria-busy={phase === "saving"} aria-labelledby={`${id}-heading`} onSubmit={submit}>
      <h2 id={`${id}-heading`}>{labels.form.heading}</h2>
      {phase === "saved" ? <p className="portal-form-message" role="status">{labels.form.saved}</p> : null}
      {phase === "invalid" ? <p className="portal-form-alert" role="alert">{labels.form.invalid}</p> : null}
      {phase === "failed" ? <p className="portal-form-alert" role="alert">{labels.form.failed}</p> : null}
      <label htmlFor={`${id}-title`}>{labels.form.title}</label>
      <input id={`${id}-title`} maxLength={120} required value={title} onChange={(event) => setTitle(event.target.value)} />
      <label htmlFor={`${id}-brief`}>{labels.form.brief}</label>
      <textarea id={`${id}-brief`} maxLength={1000} rows={3} value={brief} onChange={(event) => setBrief(event.target.value)} />
      {actions.map((action, index) => (
        <fieldset key={action.key}>
          <legend>{interpolate(labels.form.actionLegend, {n: String(index + 1)})}</legend>
          <label htmlFor={`${id}-a${action.key}-title`}>{labels.form.actionTitle}</label>
          <input id={`${id}-a${action.key}-title`} maxLength={120} required value={action.title} onChange={(event) => update(action.key, "title", event.target.value)} />
          <label htmlFor={`${id}-a${action.key}-done`}>{labels.form.actionDoneWhen}</label>
          <input id={`${id}-a${action.key}-done`} maxLength={300} required value={action.doneWhen} onChange={(event) => update(action.key, "doneWhen", event.target.value)} />
          {actions.length > 1 ? (
            <button className="text-link" type="button" onClick={() => setActions((current) => current.filter((item) => item.key !== action.key))}>
              {labels.form.removeAction}
            </button>
          ) : null}
        </fieldset>
      ))}
      {actions.length < MAX_OUTCOME_ACTIONS ? (
        <button className="portal-button-outline" type="button" onClick={() => setActions((current) => [...current, {key: nextKey.current++, title: "", doneWhen: ""}])}>
          {labels.form.addAction}
        </button>
      ) : null}
      <button className="button" disabled={phase === "saving"} type="submit">{phase === "saving" ? labels.form.saving : labels.form.save}</button>
    </form>
  );
}

/**
 * One saved plan with its action checkboxes. Each tick sends the version it was
 * rendered from; if another window moved the plan on, the server refuses and
 * the page reloads the latest version instead of overwriting it.
 */
export function OutcomeCard({outcome, labels}: Readonly<{outcome: MemberOutcome; labels: MemberOutcomeLabels}>) {
  const router = useRouter();
  const id = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<Readonly<{id: string; status: OutcomeActionStatus; fromVersion: number}> | null>(null);
  const [confirmed, setConfirmed] = useState<MemberOutcome | null>(null);
  const [notice, setNotice] = useState<"stale" | "failed" | null>(null);
  const current = confirmed?.id === outcome.id && confirmed.version >= outcome.version ? confirmed : outcome;
  const optimistic = pendingAction?.fromVersion === current.version ? pendingAction : null;
  const actions = current.actions.map((action) =>
    optimistic?.id === action.id ? {...action, status: optimistic.status} : action,
  );
  const status = optimistic ? outcomeStatus(actions) : current.status;

  async function toggle(actionId: string, status: OutcomeActionStatus) {
    if (busy) return;
    setBusy(actionId);
    setPendingAction({id: actionId, status, fromVersion: current.version});
    setNotice(null);
    try {
      const result = await setMemberOutcomeActionStatus({outcomeId: current.id, actionId, status, expectedVersion: current.version});
      if (result.status === "rejected" && result.code === "stale_version") {
        setPendingAction(null);
        setNotice("stale");
      } else if (result.status !== "updated") {
        setPendingAction(null);
        setNotice("failed");
      } else {
        // The server's version is authoritative until refreshed props catch up.
        setConfirmed(result.outcome);
        setPendingAction(null);
      }
      router.refresh();
    } catch {
      setPendingAction(null);
      setNotice("failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="portal-card portal-outcome-card" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{current.title}</h3>
      <p className="portal-status-note">{labels.status[status]}</p>
      {current.brief ? <p>{current.brief}</p> : null}
      <fieldset aria-busy={busy !== null}>
        <legend>{labels.actionsLegend}</legend>
        <ul>
          {actions.map((action) => (
            <li key={action.id}>
              <input
                aria-describedby={`${id}-${action.id}-done`}
                checked={action.status === "done"}
                disabled={busy !== null}
                id={`${id}-${action.id}`}
                type="checkbox"
                onChange={(event) => void toggle(action.id, event.target.checked ? "done" : "todo")}
              />
              <label htmlFor={`${id}-${action.id}`}>{action.title}</label>
              <p className="portal-field-help" id={`${id}-${action.id}-done`}>
                {interpolate(labels.doneWhen, {text: action.doneWhen})}
                {action.owner ? interpolate(labels.owner, {name: action.owner}) : null}
                {action.dueOn ? interpolate(labels.dueOn, {date: action.dueOn}) : null}
              </p>
            </li>
          ))}
        </ul>
      </fieldset>
      {current.assumptions.length ? (
        <>
          <h4>{labels.assumptions}</h4>
          <ul>{current.assumptions.map((assumption, index) => <li key={index}>{assumption}</li>)}</ul>
        </>
      ) : null}
      {busy ? <p className="portal-status-note" role="status">{labels.updating}</p> : null}
      {notice === "stale" ? <p className="portal-form-alert" role="alert">{labels.staleVersion}</p> : null}
      {notice === "failed" ? <p className="portal-form-alert" role="alert">{labels.updateFailed}</p> : null}
    </li>
  );
}
