import type {OutcomeStatus} from "@/lib/member-outcomes/types";

/** The MemberOutcomes message namespace, passed whole to the client components. */
export type MemberOutcomeLabels = Readonly<{
  eyebrow: string;
  title: string;
  lead: string;
  empty: string;
  loadError: string;
  older: string;
  status: Readonly<Record<OutcomeStatus, string>>;
  doneWhen: string;
  owner: string;
  dueOn: string;
  assumptions: string;
  actionsLegend: string;
  updating: string;
  staleVersion: string;
  updateFailed: string;
  form: Readonly<{
    heading: string;
    title: string;
    brief: string;
    actionLegend: string;
    actionTitle: string;
    actionDoneWhen: string;
    addAction: string;
    removeAction: string;
    save: string;
    saving: string;
    saved: string;
    invalid: string;
    failed: string;
  }>;
  dashboard: Readonly<{
    heading: string;
    viewAll: string;
    start: string;
  }>;
}>;
