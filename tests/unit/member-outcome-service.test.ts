import {describe, expect, it} from "vitest";

import {createMemberOutcomeService, type MemberOutcomeStore, type StoredOutcome} from "@/lib/member-outcomes/service";
import {outcomeStatus} from "@/lib/member-outcomes/types";

const A = {kind: "member" as const, profileId: "profile-a"};
const B = {kind: "member" as const, profileId: "profile-b"};
const SEAT = {kind: "member" as const, profileId: "profile-seat"};
const COMPANY = "00000000-0000-4000-8000-0000000000c1";
const REQUEST = "00000000-0000-4000-8000-0000000000a1";
const REQUEST_2 = "00000000-0000-4000-8000-0000000000a2";

function memoryStore(managers: Record<string, readonly string[]> = {}) {
  const rows: StoredOutcome[] = [];
  const store: MemberOutcomeStore = {
    async insertOnce(outcome) {
      const prior = rows.find((row) => row.createdBy === outcome.createdBy && row.requestId === outcome.requestId);
      if (prior) return structuredClone(prior);
      rows.push(structuredClone(outcome));
      return structuredClone(outcome);
    },
    async findByRequest(profileId, requestId) {
      const row = rows.find((item) => item.createdBy === profileId && item.requestId === requestId);
      return row ? structuredClone(row) : null;
    },
    async find(outcomeId) {
      const row = rows.find((item) => item.id === outcomeId);
      return row ? structuredClone(row) : null;
    },
    async list({profileId, scope, before, limit, unfinishedOnly}) {
      return rows
        .filter((row) => !unfinishedOnly || row.status !== "completed")
        .filter((row) => scope.kind === "personal"
          ? row.scope.kind === "personal" && row.createdBy === profileId
          : row.scope.kind === "company" && row.scope.companyId === scope.companyId)
        .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt) || y.id.localeCompare(x.id))
        .filter((row) => !before || row.updatedAt < before.updatedAt || (row.updatedAt === before.updatedAt && row.id < before.id))
        .slice(0, limit)
        .map((row) => structuredClone(row));
    },
    async updateActions({outcomeId, expectedVersion, actions, status, updatedAt}) {
      const row = rows.find((item) => item.id === outcomeId);
      if (!row || row.version !== expectedVersion) return null;
      Object.assign(row, {actions: structuredClone(actions), status, version: row.version + 1, updatedAt});
      return structuredClone(row);
    },
    async canManageCompany(profileId, companyId) {
      return (managers[companyId] ?? []).includes(profileId);
    },
  };
  return {store, rows};
}

let n = 0;
const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 7, 10, 0, tick++));

const draft = {
  title: "Answer enquiries faster",
  brief: "Too many WhatsApp enquiries go unanswered at weekends.",
  actions: [
    {title: "List the ten most common questions", doneWhen: "A shared list exists"},
    {title: "Set an away message", doneWhen: "Weekend messages get an instant reply"},
  ],
  assumptions: ["Weekend volume is about 40 messages"],
};

describe("member outcome service", () => {
  it("saves at most three actions, all todo, with the status derived from them", async () => {
    const {store} = memoryStore();
    const service = createMemberOutcomeService({store, id: ids, now: clock});
    const result = await service.save(A, {scope: {kind: "personal"}, draft, requestId: REQUEST});
    expect(result).toMatchObject({status: "saved", outcome: {status: "saved", version: 1, createdBy: "profile-a"}});
    if (result.status !== "saved") throw new Error();
    expect(result.outcome.actions.map((action) => action.status)).toEqual(["todo", "todo"]);
    expect(result.outcome).not.toHaveProperty("requestId");
    const four = {...draft, actions: [...draft.actions, ...draft.actions]};
    await expect(service.save(A, {scope: {kind: "personal"}, draft: four, requestId: REQUEST_2})).resolves.toEqual({status: "rejected", code: "invalid_input"});
    await expect(service.save(A, {scope: {kind: "personal"}, draft: {...draft, status: "completed"}, requestId: REQUEST_2})).resolves.toEqual({status: "rejected", code: "invalid_input"});
  });

  it("a resubmitted save returns the first outcome, not a second one", async () => {
    const {store, rows} = memoryStore();
    const service = createMemberOutcomeService({store, id: ids, now: clock});
    const first = await service.save(A, {scope: {kind: "personal"}, draft, requestId: REQUEST});
    const again = await service.save(A, {scope: {kind: "personal"}, draft, requestId: REQUEST});
    expect(again).toEqual(first);
    expect(rows).toHaveLength(1);
  });

  it("keeps personal outcomes private to their creator", async () => {
    const {store} = memoryStore();
    const service = createMemberOutcomeService({store, id: ids, now: clock});
    const saved = await service.save(A, {scope: {kind: "personal"}, draft, requestId: REQUEST});
    if (saved.status !== "saved") throw new Error();
    expect((await service.list(B, {scope: {kind: "personal"}}))?.items).toEqual([]);
    await expect(service.setActionStatus(B, {outcomeId: saved.outcome.id, actionId: saved.outcome.actions[0]!.id, status: "done", expectedVersion: 1}))
      .resolves.toEqual({status: "rejected", code: "not_found"});
    expect(await service.findByRequest(B, REQUEST)).toBeNull();
  });

  it("limits company outcomes to current managers; a plain seat and a demoted manager see nothing", async () => {
    const managers: Record<string, string[]> = {[COMPANY]: ["profile-a", "profile-b"]};
    const {store} = memoryStore(managers);
    const service = createMemberOutcomeService({store, id: ids, now: clock});
    await expect(service.save(SEAT, {scope: {kind: "company", companyId: COMPANY}, draft, requestId: REQUEST}))
      .resolves.toEqual({status: "rejected", code: "forbidden"});
    const saved = await service.save(A, {scope: {kind: "company", companyId: COMPANY}, draft, requestId: REQUEST});
    if (saved.status !== "saved") throw new Error();
    expect((await service.list(B, {scope: {kind: "company", companyId: COMPANY}}))?.items).toHaveLength(1);
    expect(await service.list(SEAT, {scope: {kind: "company", companyId: COMPANY}})).toBeNull();
    managers[COMPANY] = ["profile-a"];
    await expect(service.setActionStatus(B, {outcomeId: saved.outcome.id, actionId: saved.outcome.actions[0]!.id, status: "done", expectedVersion: 1}))
      .resolves.toEqual({status: "rejected", code: "not_found"});
  });

  it("ticking actions moves the plan through in_progress to completed, and survives a reload", async () => {
    const {store} = memoryStore();
    const service = createMemberOutcomeService({store, id: ids, now: clock});
    const saved = await service.save(A, {scope: {kind: "personal"}, draft, requestId: REQUEST});
    if (saved.status !== "saved") throw new Error();
    const [first, second] = saved.outcome.actions;
    const step1 = await service.setActionStatus(A, {outcomeId: saved.outcome.id, actionId: first!.id, status: "done", expectedVersion: 1});
    expect(step1).toMatchObject({status: "updated", outcome: {status: "in_progress", version: 2}});
    const step2 = await service.setActionStatus(A, {outcomeId: saved.outcome.id, actionId: second!.id, status: "done", expectedVersion: 2});
    expect(step2).toMatchObject({status: "updated", outcome: {status: "completed", version: 3}});
    const reloaded = await service.list(A, {scope: {kind: "personal"}});
    expect(reloaded?.items[0]).toMatchObject({status: "completed", version: 3});
  });

  it("refuses a stale version, but treats a retried click that already landed as success", async () => {
    const {store} = memoryStore();
    const service = createMemberOutcomeService({store, id: ids, now: clock});
    const saved = await service.save(A, {scope: {kind: "personal"}, draft, requestId: REQUEST});
    if (saved.status !== "saved") throw new Error();
    const [first, second] = saved.outcome.actions;
    await service.setActionStatus(A, {outcomeId: saved.outcome.id, actionId: first!.id, status: "done", expectedVersion: 1});
    await expect(service.setActionStatus(A, {outcomeId: saved.outcome.id, actionId: first!.id, status: "done", expectedVersion: 1}))
      .resolves.toMatchObject({status: "updated", outcome: {version: 2}});
    await expect(service.setActionStatus(A, {outcomeId: saved.outcome.id, actionId: second!.id, status: "done", expectedVersion: 1}))
      .resolves.toEqual({status: "rejected", code: "stale_version"});
  });

  it("pages with a cursor and never repeats or skips an outcome", async () => {
    const {store} = memoryStore();
    const service = createMemberOutcomeService({store, id: ids, now: clock});
    for (let index = 0; index < 5; index += 1) {
      await service.save(A, {scope: {kind: "personal"}, draft: {...draft, title: `Plan ${index}`}, requestId: ids()});
    }
    const first = await service.list(A, {scope: {kind: "personal"}, limit: 2});
    const second = await service.list(A, {scope: {kind: "personal"}, limit: 2, cursor: first!.nextCursor!});
    const third = await service.list(A, {scope: {kind: "personal"}, limit: 2, cursor: second!.nextCursor!});
    const titles = [...first!.items, ...second!.items, ...third!.items].map((item) => item.title);
    expect(titles).toEqual(["Plan 4", "Plan 3", "Plan 2", "Plan 1", "Plan 0"]);
    expect(third!.nextCursor).toBeNull();
  });

  it("can list unfinished plans only, filtered before the limit", async () => {
    const {store} = memoryStore();
    const service = createMemberOutcomeService({store, id: ids, now: clock});
    const open = await service.save(A, {scope: {kind: "personal"}, draft: {...draft, title: "Still open"}, requestId: ids()});
    // Five newer plans, all finished: they must not hide the older open one.
    for (let index = 0; index < 5; index += 1) {
      const saved = await service.save(A, {scope: {kind: "personal"}, draft: {...draft, title: `Done ${index}`, actions: [draft.actions[0]!]}, requestId: ids()});
      if (saved.status !== "saved") throw new Error();
      await service.setActionStatus(A, {outcomeId: saved.outcome.id, actionId: saved.outcome.actions[0]!.id, status: "done", expectedVersion: 1});
    }
    if (open.status !== "saved") throw new Error();
    const page = await service.list(A, {scope: {kind: "personal"}, limit: 3, unfinishedOnly: true});
    expect(page?.items.map((item) => item.title)).toEqual(["Still open"]);
  });

  it("derives status only from the actions", () => {
    expect(outcomeStatus([{status: "todo"}, {status: "todo"}])).toBe("saved");
    expect(outcomeStatus([{status: "done"}, {status: "todo"}])).toBe("in_progress");
    expect(outcomeStatus([{status: "done"}])).toBe("completed");
  });
});
