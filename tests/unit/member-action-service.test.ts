import {describe, expect, it, vi} from "vitest";

import {
  createMemberActionService,
  type MemberActionAudit,
  type MemberActionHandler,
  type MemberActionStore,
  type StoredIntent,
} from "@/lib/member-actions/service";

const OWNER = {kind: "member" as const, userId: "user-a", profileId: "profile-a"};
const OTHER = {kind: "member" as const, userId: "user-b", profileId: "profile-b"};
const COMPANY = "00000000-0000-4000-8000-0000000000c1";
const REQUEST = "00000000-0000-4000-8000-0000000000a1";
const REQUEST_2 = "00000000-0000-4000-8000-0000000000a2";

function memoryStore(manageable: ReadonlySet<string> = new Set()) {
  const rows = new Map<string, StoredIntent>();
  const audits: MemberActionAudit[] = [];
  const mine = (profileId: string, intentId: string) => {
    const row = rows.get(intentId);
    return row && row.profileId === profileId ? row : null;
  };
  const store: MemberActionStore = {
    async insert(intent, audit) { rows.set(intent.id, structuredClone(intent)); audits.push(audit); },
    async find(profileId, intentId) { const row = mine(profileId, intentId); return row ? structuredClone(row) : null; },
    async countSince(profileId, since) {
      return [...rows.values()].filter((row) => row.profileId === profileId && row.createdAt >= since).length;
    },
    async claim(profileId, intentId, requestId) {
      const row = mine(profileId, intentId);
      if (!row) return null;
      if (row.status === "prepared") { row.status = "committing"; row.commitRequestId = requestId; }
      return structuredClone(row);
    },
    async complete(profileId, intentId, requestId, receipt, audit) {
      const row = mine(profileId, intentId);
      if (!row) return null;
      if (row.status === "committing" && row.commitRequestId === requestId) {
        row.status = "committed"; row.receipt = structuredClone(receipt); audits.push(audit);
      }
      return structuredClone(row);
    },
    async fail(profileId, intentId, requestId, failureCode, audit) {
      const row = mine(profileId, intentId);
      if (row?.status === "committing" && row.commitRequestId === requestId) {
        row.status = "failed"; row.failureCode = failureCode; audits.push(audit);
      }
    },
    async cancel(profileId, intentId, audit) {
      const row = mine(profileId, intentId);
      if (row?.status !== "prepared") return false;
      row.status = "cancelled"; audits.push(audit);
      return true;
    },
    async canManageCompany(_profileId, companyId) { return manageable.has(companyId); },
  };
  return {store, rows, audits};
}

function supportHandler(overrides: Partial<MemberActionHandler> = {}) {
  const writes: string[] = [];
  const handler: MemberActionHandler = {
    kind: "support_request",
    scopes: ["personal"],
    available: () => true,
    prepare: async (_preparer, _scope, payload) => ({
      ok: true,
      target: {
        targetId: null,
        sourceVersion: null,
        payload,
        preview: {kind: "support_request", topic: "billing", message: "Help"},
      },
    }),
    // Idempotent on the intent, like the SQL handler's dedupe key.
    execute: async (_actor, intent) => {
      if (!writes.includes(intent.id)) writes.push(intent.id);
      return {ok: true, reference: {type: "support_request", id: `task-${intent.id}`}};
    },
    ...overrides,
  };
  return {handler, writes};
}

let counter = 0;
const ids = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;
const payload = {topic: "billing", message: "Help"};

async function prepared(service: ReturnType<typeof createMemberActionService>, preparer = {profileId: OWNER.profileId, origin: "concierge" as const, conversationId: "conv-1"}) {
  const result = await service.prepare(preparer, {kind: "support_request", payload});
  if (result.status !== "prepared") throw new Error(`expected prepared, got ${JSON.stringify(result)}`);
  return result.card;
}

describe("member action service", () => {
  it("prepare stores only the intent and makes no business write", async () => {
    const {store, rows, audits} = memoryStore();
    const {handler, writes} = supportHandler();
    const service = createMemberActionService({store, handlers: [handler], id: ids});
    const card = await prepared(service);
    expect(writes).toEqual([]);
    expect(rows.get(card.intentId)?.status).toBe("prepared");
    expect(card.payloadHash).toMatch(/^[0-9a-f]{64}$/);
    expect(audits.map((audit) => audit.action)).toEqual(["member_action.prepared"]);
  });

  it("refuses unregistered and forbidden kinds with zero writes", async () => {
    const {store, rows} = memoryStore();
    const service = createMemberActionService({store, handlers: [supportHandler().handler], id: ids});
    for (const kind of ["save_outcome", "application_draft", "charge", "refund", "activate", "role_change", "send"]) {
      await expect(service.prepare({profileId: OWNER.profileId, origin: "concierge"}, {kind, payload: {}}))
        .resolves.toEqual({status: "rejected", code: "unsupported_kind"});
    }
    expect(rows.size).toBe(0);
  });

  it("cancel writes nothing to the business side and blocks a later confirm", async () => {
    const {store} = memoryStore();
    const {handler, writes} = supportHandler();
    const service = createMemberActionService({store, handlers: [handler], id: ids});
    const card = await prepared(service);
    await expect(service.cancel(OWNER, {intentId: card.intentId})).resolves.toEqual({status: "cancelled"});
    await expect(service.commit(OWNER, {intentId: card.intentId, expectedPayloadHash: card.payloadHash, requestId: REQUEST}))
      .resolves.toEqual({status: "rejected", code: "already_closed"});
    expect(writes).toEqual([]);
  });

  it("confirm writes once, and every later confirm returns the same receipt", async () => {
    const {store, audits} = memoryStore();
    const execute = vi.fn(supportHandler().handler.execute);
    const service = createMemberActionService({store, handlers: [supportHandler({execute}).handler], id: ids});
    const card = await prepared(service);
    const first = await service.commit(OWNER, {intentId: card.intentId, expectedPayloadHash: card.payloadHash, requestId: REQUEST});
    const again = await service.commit(OWNER, {intentId: card.intentId, expectedPayloadHash: card.payloadHash, requestId: REQUEST});
    const otherClick = await service.commit(OWNER, {intentId: card.intentId, expectedPayloadHash: card.payloadHash, requestId: REQUEST_2});
    expect(first.status).toBe("committed");
    expect(again).toEqual(first);
    expect(otherClick).toEqual(first);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(audits.filter((audit) => audit.action === "member_action.committed")).toHaveLength(1);
  });

  it("only the owning member session can confirm; the concierge never can", async () => {
    const {store} = memoryStore();
    const {handler, writes} = supportHandler();
    const service = createMemberActionService({store, handlers: [handler], id: ids});
    const card = await prepared(service);
    const input = {intentId: card.intentId, expectedPayloadHash: card.payloadHash, requestId: REQUEST};
    await expect(service.commit(OTHER, input)).resolves.toEqual({status: "rejected", code: "not_found"});
    const agent = {kind: "agent", agent: "concierge", runId: "r", conversationId: "c", profileId: OWNER.profileId, trigger: "web"};
    await expect(service.commit(agent as never, input)).resolves.toEqual({status: "rejected", code: "forbidden"});
    const staff = {kind: "staff", userId: "u", profileId: OWNER.profileId};
    await expect(service.commit(staff as never, input)).resolves.toEqual({status: "rejected", code: "forbidden"});
    expect(writes).toEqual([]);
  });

  it("rejects a changed payload hash and an expired preview", async () => {
    let clock = new Date("2026-12-07T10:00:00Z");
    const {store} = memoryStore();
    const {handler, writes} = supportHandler();
    const service = createMemberActionService({store, handlers: [handler], id: ids, now: () => clock});
    const card = await prepared(service);
    await expect(service.commit(OWNER, {intentId: card.intentId, expectedPayloadHash: "0".repeat(64), requestId: REQUEST}))
      .resolves.toEqual({status: "rejected", code: "payload_changed"});
    clock = new Date(clock.getTime() + 10 * 60 * 1000);
    await expect(service.commit(OWNER, {intentId: card.intentId, expectedPayloadHash: card.payloadHash, requestId: REQUEST}))
      .resolves.toEqual({status: "rejected", code: "expired"});
    expect(writes).toEqual([]);
  });

  it("a stale target version marks the intent failed without a second attempt", async () => {
    const {store, rows} = memoryStore();
    const execute = vi.fn(async () => ({ok: false as const, code: "stale_version" as const}));
    const service = createMemberActionService({store, handlers: [supportHandler({execute}).handler], id: ids});
    const card = await prepared(service);
    const input = {intentId: card.intentId, expectedPayloadHash: card.payloadHash, requestId: REQUEST};
    await expect(service.commit(OWNER, input)).resolves.toEqual({status: "rejected", code: "stale_version"});
    await expect(service.commit(OWNER, input)).resolves.toEqual({status: "rejected", code: "stale_version"});
    expect(execute).toHaveBeenCalledTimes(1);
    expect(rows.get(card.intentId)?.status).toBe("failed");
  });

  it("a lost response is unknown, not a rollback; the same request retries and the receipt recovers", async () => {
    const {store} = memoryStore();
    let landed = false;
    const execute = vi.fn(async () => {
      landed = true;
      throw new Error("socket hang up");
    });
    const recover = vi.fn(async () => (landed ? {type: "support_request" as const, id: "task-1"} : null));
    const service = createMemberActionService({store, handlers: [supportHandler({execute, recover}).handler], id: ids});
    const card = await prepared(service);
    const input = {intentId: card.intentId, expectedPayloadHash: card.payloadHash, requestId: REQUEST};
    await expect(service.commit(OWNER, input)).resolves.toEqual({status: "unknown", intentId: card.intentId});
    // A different click while the first is unresolved does not start a second write.
    await expect(service.commit(OWNER, {...input, requestId: REQUEST_2})).resolves.toEqual({status: "in_progress"});
    const read = await service.readReceipt(OWNER, {intentId: card.intentId});
    expect(read).toMatchObject({status: "committed", receipt: {operationId: REQUEST, reference: {id: "task-1"}}});
    expect(execute).toHaveBeenCalledTimes(1);
    await expect(service.readReceipt(OTHER, {intentId: card.intentId})).resolves.toEqual({status: "not_found"});
  });

  it("company scope needs manage rights at prepare and again at confirm", async () => {
    const manageable = new Set([COMPANY]);
    const {store} = memoryStore(manageable);
    const {handler, writes} = supportHandler({scopes: ["personal", "company"]});
    const service = createMemberActionService({store, handlers: [handler], id: ids});
    const preparer = {profileId: OWNER.profileId, origin: "portal" as const};
    await expect(service.prepare(preparer, {kind: "support_request", scope: {kind: "company", companyId: "00000000-0000-4000-8000-0000000000c2"}, payload}))
      .resolves.toEqual({status: "rejected", code: "forbidden"});
    const result = await service.prepare(preparer, {kind: "support_request", scope: {kind: "company", companyId: COMPANY}, payload});
    if (result.status !== "prepared") throw new Error("expected prepared");
    manageable.delete(COMPANY);
    await expect(service.commit(OWNER, {intentId: result.card.intentId, expectedPayloadHash: result.card.payloadHash, requestId: REQUEST}))
      .resolves.toEqual({status: "rejected", code: "scope_changed"});
    expect(writes).toEqual([]);
  });

  it("refuses a scope the kind does not declare, and a disabled kind", async () => {
    const {store} = memoryStore(new Set([COMPANY]));
    const personalOnly = createMemberActionService({store, handlers: [supportHandler().handler], id: ids});
    await expect(personalOnly.prepare({profileId: OWNER.profileId, origin: "portal"}, {kind: "support_request", scope: {kind: "company", companyId: COMPANY}, payload}))
      .resolves.toEqual({status: "rejected", code: "unsupported_scope"});
    const disabled = createMemberActionService({store, handlers: [supportHandler({available: () => false}).handler], id: ids});
    await expect(disabled.prepare({profileId: OWNER.profileId, origin: "portal"}, {kind: "support_request", payload}))
      .resolves.toEqual({status: "rejected", code: "kind_unavailable"});
    expect(disabled.registeredKinds()).toEqual([]);
  });

  it("caps prepared intents per profile so a looping model cannot fill the table", async () => {
    const {store} = memoryStore();
    const service = createMemberActionService({store, handlers: [supportHandler().handler], id: ids, prepareLimit: 2});
    await prepared(service);
    await prepared(service);
    await expect(service.prepare({profileId: OWNER.profileId, origin: "concierge"}, {kind: "support_request", payload}))
      .resolves.toEqual({status: "rejected", code: "rate_limited"});
  });
});
