import {createHash, randomUUID} from "node:crypto";

import {
  MEMBER_ACTION_TTL_MS,
  commitMemberActionSchema,
  intentRefSchema,
  prepareMemberActionSchema,
  type CancelMemberActionResult,
  type CommitMemberActionResult,
  type MemberActionKind,
  type MemberActionOrigin,
  type MemberActionPreview,
  type MemberActionReceipt,
  type MemberActionRejection,
  type MemberActionScope,
  type MemberActionStatus,
  type PrepareMemberActionResult,
  type ReadMemberActionReceiptResult,
} from "@/lib/member-actions/types";

/**
 * The prepare → confirm → receipt contract (product plan 3.3).
 *
 * Two rules carry the safety of the whole feature:
 *
 * 1. Preparing writes nothing but the intent. The concierge may prepare; it
 *    can never confirm, because `commit` only accepts a signed-in member actor
 *    whose profile owns the intent.
 * 2. A handler runs at most once per intent in effect. `commit` claims the
 *    intent for one `requestId` before it runs the handler, and handlers are
 *    idempotent on the intent, so a retry after a lost response lands on the
 *    same business row instead of creating a second one.
 *
 * Pure: storage, handlers and the clock are injected. The SQL store lives in
 * `lib/db/repos/member-action-intents.ts`.
 */

export type StoredIntent = {
  id: string;
  profileId: string;
  companyId: string | null;
  kind: MemberActionKind;
  targetId: string | null;
  payload: unknown;
  payloadHash: string;
  sourceVersion: number | null;
  origin: MemberActionOrigin;
  conversationId: string | null;
  status: MemberActionStatus;
  failureCode: string | null;
  expiresAt: Date;
  commitRequestId: string | null;
  receipt: MemberActionReceipt | null;
  createdAt: Date;
};

export type MemberActionAudit = Readonly<{
  action: "member_action.prepared" | "member_action.committed" | "member_action.failed" | "member_action.cancelled";
  kind: MemberActionKind;
  origin: MemberActionOrigin;
  operationId?: string;
  failureCode?: string;
}>;

export interface MemberActionStore {
  insert(intent: StoredIntent, audit: MemberActionAudit): Promise<void>;
  /** Owner-scoped: another profile's intent reads as null. */
  find(profileId: string, intentId: string): Promise<StoredIntent | null>;
  countSince(profileId: string, since: Date): Promise<number>;
  /** prepared → committing for `requestId`, atomically. Returns the row as it
   * stands afterwards, which may be another request's claim. */
  claim(profileId: string, intentId: string, requestId: string): Promise<StoredIntent | null>;
  /** committing(requestId) → committed, with the receipt and audit row in one
   * transaction. Returns the row as it stands afterwards. */
  complete(profileId: string, intentId: string, requestId: string, receipt: MemberActionReceipt, audit: MemberActionAudit): Promise<StoredIntent | null>;
  fail(profileId: string, intentId: string, requestId: string, failureCode: MemberActionRejection, audit: MemberActionAudit): Promise<void>;
  /** prepared → cancelled; false when it was no longer prepared. */
  cancel(profileId: string, intentId: string, audit: MemberActionAudit): Promise<boolean>;
  canManageCompany(profileId: string, companyId: string): Promise<boolean>;
}

/** Who is preparing. A member session prepares for itself; the concierge
 * prepares for the signed-in profile its route resolved, never for a
 * profile named by the model. */
export type MemberActionPreparer = Readonly<{
  profileId: string;
  origin: MemberActionOrigin;
  conversationId?: string;
}>;

export type MemberCommitActor = Readonly<{kind: "member"; userId: string; profileId: string}>;

export type PreparedTarget = Readonly<{
  targetId: string | null;
  sourceVersion: number | null;
  payload: unknown;
  preview: MemberActionPreview;
}>;

export type HandlerReference = MemberActionReceipt["reference"];

export type MemberActionHandler = Readonly<{
  kind: MemberActionKind;
  scopes: readonly MemberActionScope["kind"][];
  /** Server composition gate; checked at prepare. */
  available: () => boolean;
  prepare: (
    preparer: MemberActionPreparer,
    scope: MemberActionScope,
    payload: unknown,
  ) => Promise<{ok: true; target: PreparedTarget} | {ok: false; code: MemberActionRejection}>;
  /** Must be idempotent on `intent.id` and `requestId`: a repeat call returns
   * the same reference rather than writing again. */
  execute: (
    actor: MemberCommitActor,
    intent: StoredIntent,
    requestId: string,
  ) => Promise<{ok: true; reference: HandlerReference} | {ok: false; code: MemberActionRejection} | {ok: "unknown"}>;
  /** Looks for a write that may have landed before a lost response. */
  recover?: (actor: MemberCommitActor, intent: StoredIntent, requestId: string) => Promise<HandlerReference | null>;
}>;

export type MemberActionServiceDependencies = Readonly<{
  store: MemberActionStore;
  handlers: readonly MemberActionHandler[];
  now?: () => Date;
  id?: () => string;
  /** Prepared intents per profile per TTL window; a looping model cannot fill the table. */
  prepareLimit?: number;
}>;

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function memberActionPayloadHash(input: Readonly<{
  kind: MemberActionKind;
  scope: MemberActionScope;
  targetId: string | null;
  sourceVersion: number | null;
  payload: unknown;
}>): string {
  return createHash("sha256").update(canonical(input)).digest("hex");
}

function scopeOf(intent: StoredIntent): MemberActionScope {
  return intent.companyId === null ? {kind: "personal"} : {kind: "company", companyId: intent.companyId};
}

function isRejection(code: string | null): code is MemberActionRejection {
  return code !== null && /^[a-z_]+$/.test(code);
}

export function createMemberActionService(dependencies: MemberActionServiceDependencies) {
  const {store} = dependencies;
  const now = dependencies.now ?? (() => new Date());
  const id = dependencies.id ?? randomUUID;
  const prepareLimit = dependencies.prepareLimit ?? 20;
  const handlers = new Map<MemberActionKind, MemberActionHandler>();
  for (const handler of dependencies.handlers) {
    if (handlers.has(handler.kind)) throw new Error("MEMBER_ACTION_HANDLER_DUPLICATE");
    handlers.set(handler.kind, handler);
  }

  async function scopeAllowed(profileId: string, scope: MemberActionScope): Promise<boolean> {
    return scope.kind === "personal" || store.canManageCompany(profileId, scope.companyId);
  }

  async function runHandler(
    actor: MemberCommitActor,
    handler: MemberActionHandler,
    intent: StoredIntent,
    requestId: string,
  ): Promise<CommitMemberActionResult> {
    let outcome: Awaited<ReturnType<MemberActionHandler["execute"]>>;
    try {
      outcome = await handler.execute(actor, intent, requestId);
    } catch {
      // The write may or may not have landed. Leave the claim in place so the
      // same requestId can retry and readReceipt can recover; never guess.
      return {status: "unknown", intentId: intent.id};
    }
    if (outcome.ok === "unknown") return {status: "unknown", intentId: intent.id};
    if (outcome.ok === false) {
      try {
        await store.fail(actor.profileId, intent.id, requestId, outcome.code, {
          action: "member_action.failed", kind: intent.kind, origin: intent.origin,
          operationId: requestId, failureCode: outcome.code,
        });
      } catch {
        return {status: "unknown", intentId: intent.id};
      }
      return {status: "rejected", code: outcome.code};
    }
    const receipt: MemberActionReceipt = {
      intentId: intent.id,
      operationId: requestId,
      kind: intent.kind,
      committedAt: now().toISOString(),
      reference: outcome.reference,
    };
    let stored: StoredIntent | null;
    try {
      stored = await store.complete(actor.profileId, intent.id, requestId, receipt, {
        action: "member_action.committed", kind: intent.kind, origin: intent.origin, operationId: requestId,
      });
    } catch {
      return {status: "unknown", intentId: intent.id};
    }
    if (stored?.status === "committed" && stored.receipt) return {status: "committed", receipt: stored.receipt};
    return {status: "unknown", intentId: intent.id};
  }

  return {
    registeredKinds(): readonly MemberActionKind[] {
      return [...handlers.values()].filter((handler) => handler.available()).map((handler) => handler.kind);
    },

    async prepare(preparer: MemberActionPreparer, raw: unknown): Promise<PrepareMemberActionResult> {
      const parsed = prepareMemberActionSchema.safeParse(raw);
      if (!parsed.success) return {status: "rejected", code: "invalid_input"};
      const handler = handlers.get(parsed.data.kind as MemberActionKind);
      if (!handler) return {status: "rejected", code: "unsupported_kind"};
      if (!handler.available()) return {status: "rejected", code: "kind_unavailable"};
      const scope = parsed.data.scope;
      if (!handler.scopes.includes(scope.kind)) return {status: "rejected", code: "unsupported_scope"};
      if (!await scopeAllowed(preparer.profileId, scope)) return {status: "rejected", code: "forbidden"};
      const at = now();
      if (await store.countSince(preparer.profileId, new Date(at.getTime() - MEMBER_ACTION_TTL_MS)) >= prepareLimit) {
        return {status: "rejected", code: "rate_limited"};
      }
      const prepared = await handler.prepare(preparer, scope, parsed.data.payload);
      if (!prepared.ok) return {status: "rejected", code: prepared.code};
      const {target} = prepared;
      const payloadHash = memberActionPayloadHash({
        kind: handler.kind, scope, targetId: target.targetId, sourceVersion: target.sourceVersion, payload: target.payload,
      });
      const intent: StoredIntent = {
        id: id(),
        profileId: preparer.profileId,
        companyId: scope.kind === "company" ? scope.companyId : null,
        kind: handler.kind,
        targetId: target.targetId,
        payload: target.payload,
        payloadHash,
        sourceVersion: target.sourceVersion,
        origin: preparer.origin,
        conversationId: preparer.conversationId ?? null,
        status: "prepared",
        failureCode: null,
        expiresAt: new Date(at.getTime() + MEMBER_ACTION_TTL_MS),
        commitRequestId: null,
        receipt: null,
        createdAt: at,
      };
      await store.insert(intent, {action: "member_action.prepared", kind: intent.kind, origin: intent.origin});
      return {
        status: "prepared",
        card: {
          intentId: intent.id,
          kind: intent.kind,
          scope,
          payloadHash,
          expiresAt: intent.expiresAt.toISOString(),
          preview: target.preview,
        },
      };
    },

    async commit(actor: MemberCommitActor, raw: unknown): Promise<CommitMemberActionResult> {
      if (actor.kind !== "member" || !actor.profileId) return {status: "rejected", code: "forbidden"};
      const parsed = commitMemberActionSchema.safeParse(raw);
      if (!parsed.success) return {status: "rejected", code: "invalid_input"};
      const {intentId, expectedPayloadHash, requestId} = parsed.data;
      const intent = await store.find(actor.profileId, intentId);
      if (!intent) return {status: "rejected", code: "not_found"};
      // Confirm-once: whichever click committed it, every later confirm gets the
      // same receipt rather than a second write or a confusing error.
      if (intent.status === "committed" && intent.receipt) return {status: "committed", receipt: intent.receipt};
      if (intent.status === "cancelled") return {status: "rejected", code: "already_closed"};
      if (intent.status === "failed") {
        return {status: "rejected", code: isRejection(intent.failureCode) ? intent.failureCode : "invalid_state"};
      }
      const handler = handlers.get(intent.kind);
      if (!handler) return {status: "rejected", code: "unsupported_kind"};
      if (intent.payloadHash !== expectedPayloadHash) return {status: "rejected", code: "payload_changed"};
      if (intent.status === "committing") {
        if (intent.commitRequestId !== requestId) return {status: "in_progress"};
        return runHandler(actor, handler, intent, requestId);
      }
      if (now().getTime() >= intent.expiresAt.getTime()) return {status: "rejected", code: "expired"};
      if (!handler.available()) return {status: "rejected", code: "kind_unavailable"};
      if (!await scopeAllowed(actor.profileId, scopeOf(intent))) return {status: "rejected", code: "scope_changed"};
      const claimed = await store.claim(actor.profileId, intentId, requestId);
      if (!claimed) return {status: "rejected", code: "not_found"};
      if (claimed.status === "committed" && claimed.receipt) return {status: "committed", receipt: claimed.receipt};
      if (claimed.status !== "committing" || claimed.commitRequestId !== requestId) {
        return claimed.status === "committing" ? {status: "in_progress"} : {status: "rejected", code: "invalid_state"};
      }
      return runHandler(actor, handler, claimed, requestId);
    },

    async cancel(actor: MemberCommitActor, raw: unknown): Promise<CancelMemberActionResult> {
      if (actor.kind !== "member" || !actor.profileId) return {status: "rejected", code: "forbidden"};
      const parsed = intentRefSchema.safeParse(raw);
      if (!parsed.success) return {status: "rejected", code: "invalid_input"};
      const intent = await store.find(actor.profileId, parsed.data.intentId);
      if (!intent) return {status: "rejected", code: "not_found"};
      if (intent.status === "cancelled") return {status: "cancelled"};
      if (intent.status !== "prepared") return {status: "rejected", code: "invalid_state"};
      const cancelled = await store.cancel(actor.profileId, intent.id, {
        action: "member_action.cancelled", kind: intent.kind, origin: intent.origin,
      });
      return cancelled ? {status: "cancelled"} : {status: "rejected", code: "invalid_state"};
    },

    async readReceipt(actor: MemberCommitActor, raw: unknown): Promise<ReadMemberActionReceiptResult> {
      if (actor.kind !== "member" || !actor.profileId) return {status: "not_found"};
      const parsed = intentRefSchema.safeParse(raw);
      if (!parsed.success) return {status: "not_found"};
      const intent = await store.find(actor.profileId, parsed.data.intentId);
      if (!intent) return {status: "not_found"};
      if (intent.status === "committed" && intent.receipt) return {status: "committed", receipt: intent.receipt};
      if (intent.status !== "committing" || !intent.commitRequestId) {
        return {
          status: "pending",
          intentStatus: intent.status === "committed" ? "committing" : intent.status,
          ...(intent.failureCode ? {failureCode: intent.failureCode} : {}),
        };
      }
      const handler = handlers.get(intent.kind);
      let reference: HandlerReference | null = null;
      try {
        reference = handler?.recover ? await handler.recover(actor, intent, intent.commitRequestId) : null;
      } catch {
        reference = null;
      }
      if (!reference) return {status: "unknown"};
      const receipt: MemberActionReceipt = {
        intentId: intent.id,
        operationId: intent.commitRequestId,
        kind: intent.kind,
        committedAt: now().toISOString(),
        reference,
      };
      try {
        const stored = await store.complete(actor.profileId, intent.id, intent.commitRequestId, receipt, {
          action: "member_action.committed", kind: intent.kind, origin: intent.origin, operationId: intent.commitRequestId,
        });
        return stored?.status === "committed" && stored.receipt ? {status: "committed", receipt: stored.receipt} : {status: "unknown"};
      } catch {
        return {status: "unknown"};
      }
    },
  };
}

export type MemberActionService = ReturnType<typeof createMemberActionService>;
