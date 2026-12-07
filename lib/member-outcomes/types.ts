import {z} from "zod";

/**
 * Saved merchant outcomes (product plan 2.4 and 3.4): one brief and at most
 * three concrete actions, kept so a member can come back to them. No server-only
 * imports: the portal form and the action card share these shapes.
 */

export const OUTCOME_ACTION_STATUSES = ["todo", "done"] as const;
export type OutcomeActionStatus = (typeof OUTCOME_ACTION_STATUSES)[number];
export const OUTCOME_STATUSES = ["saved", "in_progress", "completed"] as const;
export type OutcomeStatus = (typeof OUTCOME_STATUSES)[number];
export const MAX_OUTCOME_ACTIONS = 3;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)));

export const outcomeActionDraftSchema = z.object({
  title: z.string().trim().min(1).max(120),
  doneWhen: z.string().trim().min(1).max(300),
  owner: z.string().trim().min(1).max(80).optional(),
  dueOn: day.optional(),
}).strict();

export const outcomeDraftSchema = z.object({
  title: z.string().trim().min(1).max(120),
  brief: z.string().trim().max(1000).default(""),
  actions: z.array(outcomeActionDraftSchema).min(1).max(MAX_OUTCOME_ACTIONS),
  // Where the plan rests on something unchecked, it says so instead of
  // dressing an assumption up as a fact.
  assumptions: z.array(z.string().trim().min(1).max(300)).max(5).default([]),
}).strict();
export type OutcomeDraft = z.infer<typeof outcomeDraftSchema>;

export type OutcomeAction = Readonly<{
  id: string;
  title: string;
  doneWhen: string;
  owner?: string;
  dueOn?: string;
  status: OutcomeActionStatus;
}>;

export type OutcomeScope = Readonly<{kind: "personal"}> | Readonly<{kind: "company"; companyId: string}>;

export type MemberOutcome = Readonly<{
  id: string;
  scope: OutcomeScope;
  createdBy: string;
  title: string;
  brief: string;
  actions: readonly OutcomeAction[];
  assumptions: readonly string[];
  status: OutcomeStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
}>;

/** Status follows the actions; nothing, including a model, sets it directly. */
export function outcomeStatus(actions: readonly Pick<OutcomeAction, "status">[]): OutcomeStatus {
  const done = actions.filter((action) => action.status === "done").length;
  return done === 0 ? "saved" : done === actions.length ? "completed" : "in_progress";
}

export type OutcomeRejection = "forbidden" | "invalid_input" | "not_found" | "stale_version";

export type SaveOutcomeResult =
  | Readonly<{status: "saved"; outcome: MemberOutcome}>
  | Readonly<{status: "rejected"; code: OutcomeRejection}>;

export type SetOutcomeActionResult =
  | Readonly<{status: "updated"; outcome: MemberOutcome}>
  | Readonly<{status: "rejected"; code: OutcomeRejection}>;
