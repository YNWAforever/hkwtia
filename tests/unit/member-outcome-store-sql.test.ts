import {drizzle} from "drizzle-orm/pg-proxy";
import {describe, expect, it} from "vitest";

import {createMemberOutcomeStore} from "@/lib/db/repos/member-outcomes";

/**
 * No in-process Postgres here, so these read the SQL the store generates: a
 * personal list never reaches another member's rows or any company row, a
 * company list never reaches personal rows, and a tick is a version-guarded
 * compare-and-set that writes its audit row only when it matched.
 */
function capture() {
  const statements: {query: string; params: unknown[]}[] = [];
  const db = drizzle(async (query, params) => {
    statements.push({query, params});
    return {rows: []};
  });
  const withTx = Object.assign(Object.create(db), {
    transaction: async (work: (tx: typeof db) => Promise<unknown>) => work(db),
  });
  return {statements, load: async () => withTx as never};
}

const PROFILE = "profile-a";
const COMPANY = "11111111-1111-4111-8111-111111111111";
const OUTCOME = "22222222-2222-4222-8222-222222222222";
const REQUEST = "33333333-3333-4333-8333-333333333333";

describe("member outcome SQL store", () => {
  it("lists personal plans by creator with no company, and company plans by company only", async () => {
    const {statements, load} = capture();
    const store = createMemberOutcomeStore(load);
    await store.list({profileId: PROFILE, scope: {kind: "personal"}, limit: 21});
    await store.list({profileId: PROFILE, scope: {kind: "company", companyId: COMPANY}, before: {updatedAt: "2026-12-07T10:00:00.000Z", id: OUTCOME}, limit: 21});
    expect(statements).toHaveLength(2);
    const [personal, company] = statements;
    expect(personal!.query).toMatch(/"member_outcomes"\."created_by" = \$\d+ and "member_outcomes"\."company_id" is null/);
    expect(personal!.params).toContain(PROFILE);
    expect(company!.query).toMatch(/"member_outcomes"\."company_id" = \$\d+/);
    expect(company!.query).not.toMatch(/"created_by" = /);
    expect(company!.params).toEqual(expect.arrayContaining([COMPANY, OUTCOME]));
    for (const {query} of statements) expect(query).toMatch(/order by "member_outcomes"\."updated_at" desc, "member_outcomes"\."id" desc limit \$\d+/);
  });

  it("drops completed plans in the query, before the limit, when asked for unfinished only", async () => {
    const {statements, load} = capture();
    await createMemberOutcomeStore(load).list({profileId: PROFILE, scope: {kind: "personal"}, limit: 3, unfinishedOnly: true});
    expect(statements[0]!.query).toMatch(/"member_outcomes"\."status" <> \$\d+.* order by .* limit \$\d+/);
    expect(statements[0]!.params).toEqual(expect.arrayContaining([PROFILE, "completed", 3]));
  });

  it("finds a retried save only among the member's own rows", async () => {
    const {statements, load} = capture();
    await createMemberOutcomeStore(load).findByRequest(PROFILE, REQUEST);
    expect(statements[0]!.query).toMatch(/"created_by" = \$\d+ and "member_outcomes"\."request_id" = \$\d+/);
    expect(statements[0]!.params).toEqual(expect.arrayContaining([PROFILE, REQUEST]));
  });

  it("inserts once per (creator, request) and writes no audit row when the insert matched nothing", async () => {
    const {statements, load} = capture();
    const outcome = {
      id: OUTCOME, requestId: REQUEST, scope: {kind: "personal" as const}, createdBy: PROFILE, title: "t", brief: "",
      actions: [{id: "a", title: "x", doneWhen: "y", status: "todo" as const}], assumptions: [], status: "saved" as const,
      version: 1, createdAt: "2026-12-07T10:00:00.000Z", updatedAt: "2026-12-07T10:00:00.000Z",
    };
    // Nothing comes back from the insert or the re-read: the store must not invent a row.
    await expect(createMemberOutcomeStore(load).insertOnce(outcome)).rejects.toThrow("MEMBER_OUTCOME_INSERT_LOST");
    expect(statements[0]!.query).toMatch(/on conflict \("created_by","request_id"\) do nothing/);
    expect(statements.some(({query}) => query.startsWith("insert into \"audit_events\""))).toBe(false);
  });

  it("guards a tick on the version it read, and audits only a write that matched", async () => {
    const {statements, load} = capture();
    const store = createMemberOutcomeStore(load);
    await expect(store.updateActions({outcomeId: OUTCOME, expectedVersion: 4, actions: [], status: "saved", updatedAt: "2026-12-07T10:00:00.000Z", actorProfileId: PROFILE}))
      .resolves.toBeNull();
    expect(statements).toHaveLength(1);
    const [update] = statements;
    expect(update!.query).toMatch(/^update "member_outcomes" set .* where \("member_outcomes"\."id" = \$\d+ and "member_outcomes"\."version" = \$\d+\)/);
    expect(update!.params).toEqual(expect.arrayContaining([OUTCOME, 4, 5]));
  });

  it("checks company manage rights against live owner/admin seats only", async () => {
    const {statements, load} = capture();
    await expect(createMemberOutcomeStore(load).canManageCompany(PROFILE, COMPANY)).resolves.toBe(false);
    expect(statements[0]!.query).toMatch(/"company_members"\."revoked_at" is null/);
    expect(statements[0]!.params).toEqual(expect.arrayContaining([COMPANY, PROFILE, "owner", "admin"]));
  });
});
