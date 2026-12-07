import {randomUUID} from "node:crypto";

import {z} from "zod";

import {
  OUTCOME_ACTION_STATUSES,
  outcomeDraftSchema,
  outcomeStatus,
  type MemberOutcome,
  type OutcomeAction,
  type OutcomeScope,
  type SaveOutcomeResult,
  type SetOutcomeActionResult,
} from "@/lib/member-outcomes/types";

/**
 * Outcomes are private by default. A personal outcome is its creator's alone.
 * A company outcome is readable and editable by whoever currently manages the
 * company (owner or admin), so a plain seat sees none of them and a manager who
 * loses the role loses access on the next request. Pure: storage is injected.
 */

export type OutcomeActor = Readonly<{kind: "member"; profileId: string}>;

export type StoredOutcome = MemberOutcome & Readonly<{requestId: string}>;

export interface MemberOutcomeStore {
  /** Inserts once per (creator, requestId); returns the stored row either way. */
  insertOnce(outcome: StoredOutcome): Promise<StoredOutcome>;
  findByRequest(profileId: string, requestId: string): Promise<StoredOutcome | null>;
  find(outcomeId: string): Promise<StoredOutcome | null>;
  /** unfinishedOnly drops completed plans in the query itself, before the limit,
   * so recently finished plans cannot push older open ones past the page. */
  list(input: Readonly<{profileId: string; scope: OutcomeScope; before?: Readonly<{updatedAt: string; id: string}>; limit: number; unfinishedOnly?: boolean}>): Promise<readonly StoredOutcome[]>;
  /** Writes the new actions only if the version still matches; null when it did not.
   * actorProfileId is who ticked it, for the audit row: on a company outcome
   * that may be a different manager from the creator. */
  updateActions(input: Readonly<{outcomeId: string; expectedVersion: number; actions: readonly OutcomeAction[]; status: MemberOutcome["status"]; updatedAt: string; actorProfileId: string}>): Promise<StoredOutcome | null>;
  canManageCompany(profileId: string, companyId: string): Promise<boolean>;
}

const uuid = z.string().uuid();
const scopeSchema = z.discriminatedUnion("kind", [
  z.object({kind: z.literal("personal")}).strict(),
  z.object({kind: z.literal("company"), companyId: uuid}).strict(),
]);
const saveSchema = z.object({scope: scopeSchema, draft: outcomeDraftSchema, requestId: uuid}).strict();
const listSchema = z.object({
  scope: scopeSchema,
  cursor: z.string().max(200).optional(),
  limit: z.number().int().min(1).max(50).default(20),
  unfinishedOnly: z.boolean().optional(),
}).strict();
const setActionSchema = z.object({
  outcomeId: uuid,
  actionId: z.string().min(1).max(64),
  status: z.enum(OUTCOME_ACTION_STATUSES),
  expectedVersion: z.number().int().positive(),
}).strict();

function publicView(outcome: StoredOutcome): MemberOutcome {
  // The idempotency key is ours, not the member's.
  const {requestId, ...view} = outcome;
  void requestId;
  return view;
}

function encodeCursor(outcome: StoredOutcome): string {
  return `${outcome.updatedAt}|${outcome.id}`;
}

function decodeCursor(cursor: string | undefined): {updatedAt: string; id: string} | undefined {
  if (!cursor) return undefined;
  const [updatedAt, id] = cursor.split("|");
  if (!updatedAt || !id || Number.isNaN(Date.parse(updatedAt)) || !uuid.safeParse(id).success) return undefined;
  return {updatedAt, id};
}

export function createMemberOutcomeService(dependencies: Readonly<{
  store: MemberOutcomeStore;
  now?: () => Date;
  id?: () => string;
}>) {
  const {store} = dependencies;
  const now = dependencies.now ?? (() => new Date());
  const id = dependencies.id ?? randomUUID;

  async function canUse(actor: OutcomeActor, scope: OutcomeScope): Promise<boolean> {
    return scope.kind === "personal" || store.canManageCompany(actor.profileId, scope.companyId);
  }

  async function visible(actor: OutcomeActor, outcome: StoredOutcome | null): Promise<StoredOutcome | null> {
    if (!outcome) return null;
    if (outcome.scope.kind === "personal") return outcome.createdBy === actor.profileId ? outcome : null;
    return await store.canManageCompany(actor.profileId, outcome.scope.companyId) ? outcome : null;
  }

  return {
    async save(actor: OutcomeActor, raw: unknown): Promise<SaveOutcomeResult> {
      if (actor.kind !== "member" || !actor.profileId) return {status: "rejected", code: "forbidden"};
      const parsed = saveSchema.safeParse(raw);
      if (!parsed.success) return {status: "rejected", code: "invalid_input"};
      const {scope, draft, requestId} = parsed.data;
      if (!await canUse(actor, scope)) return {status: "rejected", code: "forbidden"};
      // A retried submit returns the first save rather than a second plan.
      const prior = await store.findByRequest(actor.profileId, requestId);
      if (prior) return {status: "saved", outcome: publicView(prior)};
      const at = now().toISOString();
      const actions: OutcomeAction[] = draft.actions.map((action) => ({
        id: id(),
        title: action.title,
        doneWhen: action.doneWhen,
        ...(action.owner ? {owner: action.owner} : {}),
        ...(action.dueOn ? {dueOn: action.dueOn} : {}),
        status: "todo",
      }));
      const stored = await store.insertOnce({
        id: id(),
        requestId,
        scope,
        createdBy: actor.profileId,
        title: draft.title,
        brief: draft.brief,
        actions,
        assumptions: draft.assumptions,
        status: outcomeStatus(actions),
        version: 1,
        createdAt: at,
        updatedAt: at,
      });
      return {status: "saved", outcome: publicView(stored)};
    },

    async findByRequest(actor: OutcomeActor, requestId: string): Promise<MemberOutcome | null> {
      if (actor.kind !== "member" || !uuid.safeParse(requestId).success) return null;
      const found = await visible(actor, await store.findByRequest(actor.profileId, requestId));
      return found ? publicView(found) : null;
    },

    async list(actor: OutcomeActor, raw: unknown): Promise<Readonly<{items: readonly MemberOutcome[]; nextCursor: string | null}> | null> {
      if (actor.kind !== "member" || !actor.profileId) return null;
      const parsed = listSchema.safeParse(raw);
      if (!parsed.success) return null;
      const {scope, limit} = parsed.data;
      if (!await canUse(actor, scope)) return null;
      const before = decodeCursor(parsed.data.cursor);
      const rows = await store.list({
        profileId: actor.profileId,
        scope,
        ...(before ? {before} : {}),
        ...(parsed.data.unfinishedOnly ? {unfinishedOnly: true} : {}),
        limit: limit + 1,
      });
      const page = rows.slice(0, limit);
      return {
        items: page.map(publicView),
        nextCursor: rows.length > limit && page.length > 0 ? encodeCursor(page[page.length - 1]!) : null,
      };
    },

    async setActionStatus(actor: OutcomeActor, raw: unknown): Promise<SetOutcomeActionResult> {
      if (actor.kind !== "member" || !actor.profileId) return {status: "rejected", code: "forbidden"};
      const parsed = setActionSchema.safeParse(raw);
      if (!parsed.success) return {status: "rejected", code: "invalid_input"};
      const input = parsed.data;
      const outcome = await visible(actor, await store.find(input.outcomeId));
      // Someone else's outcome reads exactly like a missing one.
      if (!outcome) return {status: "rejected", code: "not_found"};
      const target = outcome.actions.find((action) => action.id === input.actionId);
      if (!target) return {status: "rejected", code: "not_found"};
      if (outcome.version !== input.expectedVersion) {
        // A retried click that already landed is success, not a conflict.
        return target.status === input.status
          ? {status: "updated", outcome: publicView(outcome)}
          : {status: "rejected", code: "stale_version"};
      }
      if (target.status === input.status) return {status: "updated", outcome: publicView(outcome)};
      const actions = outcome.actions.map((action) => action.id === input.actionId ? {...action, status: input.status} : action);
      const updated = await store.updateActions({
        outcomeId: outcome.id,
        expectedVersion: outcome.version,
        actions,
        status: outcomeStatus(actions),
        updatedAt: now().toISOString(),
        actorProfileId: actor.profileId,
      });
      if (!updated) return {status: "rejected", code: "stale_version"};
      return {status: "updated", outcome: publicView(updated)};
    },
  };
}

export type MemberOutcomeService = ReturnType<typeof createMemberOutcomeService>;
