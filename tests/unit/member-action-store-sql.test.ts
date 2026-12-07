import {drizzle} from "drizzle-orm/pg-proxy";
import {describe, expect, it} from "vitest";

import {
  createMemberActionStore,
  createMemberSupportTasks,
  createOpenSupplementLister,
  createOwnedSupplementReader,
} from "@/lib/db/repos/member-action-intents";

/**
 * There is no in-process Postgres in this repo, so these tests read the SQL
 * the store generates. They pin the two properties the service relies on and
 * cannot check itself: every intent query is owner-scoped, and every state
 * transition is a guarded compare-and-set rather than a blind write.
 */
function capture() {
  const statements: {query: string; params: unknown[]}[] = [];
  const db = drizzle(async (query, params) => {
    statements.push({query, params});
    return {rows: []};
  });
  // pg-proxy has no transactions; run the callback on the same capturing
  // connection so the statements inside it are recorded in order.
  const withTx = Object.assign(Object.create(db), {
    transaction: async (work: (tx: typeof db) => Promise<unknown>) => work(db),
  });
  return {statements, load: async () => withTx as never};
}

const PROFILE = "profile-a";
const INTENT = "44444444-4444-4444-8444-444444444444";
const REQUEST = "55555555-5555-4555-8555-555555555555";
const audit = {action: "member_action.committed", kind: "support_request", origin: "concierge", operationId: REQUEST} as const;

const intentQueries = (statements: {query: string; params: unknown[]}[]) =>
  statements.filter(({query}) => /"member_action_intents"/.test(query));

describe("member action SQL store", () => {
  it("scopes every intent read and write to the owning profile", async () => {
    const {statements, load} = capture();
    const store = createMemberActionStore(load);
    await store.find(PROFILE, INTENT);
    await store.countSince(PROFILE, new Date());
    await store.claim(PROFILE, INTENT, REQUEST);
    await store.complete(PROFILE, INTENT, REQUEST, {intentId: INTENT, operationId: REQUEST, kind: "support_request", committedAt: "x", reference: {type: "support_request", id: "t"}}, audit);
    await store.fail(PROFILE, INTENT, REQUEST, "stale_version", {...audit, action: "member_action.failed"});
    await store.cancel(PROFILE, INTENT, {...audit, action: "member_action.cancelled"});
    const queries = intentQueries(statements);
    // find, count, claim+read, complete+read, fail, cancel: an empty list would pass vacuously.
    expect(queries).toHaveLength(8);
    for (const {query, params} of queries) {
      expect(query).toMatch(/"member_action_intents"\."profile_id" = \$\d+/);
      expect(params).toContain(PROFILE);
    }
  });

  it("guards every transition with the state it expects to leave", async () => {
    const {statements, load} = capture();
    const store = createMemberActionStore(load);
    await store.claim(PROFILE, INTENT, REQUEST);
    await store.complete(PROFILE, INTENT, REQUEST, {intentId: INTENT, operationId: REQUEST, kind: "support_request", committedAt: "x", reference: {type: "support_request", id: "t"}}, audit);
    await store.cancel(PROFILE, INTENT, {...audit, action: "member_action.cancelled"});
    const updates = statements.filter(({query}) => query.startsWith("update \"member_action_intents\""));
    expect(updates).toHaveLength(3);
    const [claim, complete, cancel] = updates;
    expect(claim!.query).toMatch(/"status" = \$\d+/);
    expect(claim!.params).toEqual(expect.arrayContaining(["committing", REQUEST, "prepared"]));
    expect(complete!.query).toMatch(/"commit_request_id" = \$\d+/);
    expect(complete!.params).toEqual(expect.arrayContaining(["committed", "committing", REQUEST]));
    expect(cancel!.params).toEqual(expect.arrayContaining(["cancelled", "prepared"]));
  });

  it("writes no audit row when a guarded transition matched nothing", async () => {
    const {statements, load} = capture();
    await createMemberActionStore(load).cancel(PROFILE, INTENT, {...audit, action: "member_action.cancelled"});
    expect(statements.some(({query}) => query.startsWith("insert into \"audit_events\""))).toBe(false);
  });

  it("checks company manage rights against live owner/admin seats only", async () => {
    const {statements, load} = capture();
    await expect(createMemberActionStore(load).canManageCompany(PROFILE, INTENT)).resolves.toBe(false);
    const [{query, params}] = statements as [{query: string; params: unknown[]}];
    expect(query).toMatch(/"company_members"\."revoked_at" is null/);
    expect(params).toEqual(expect.arrayContaining([INTENT, PROFILE, "owner", "admin"]));
  });

  it("reads supplement requests only through the applicant's own application", async () => {
    const {statements, load} = capture();
    await createOwnedSupplementReader(load)(PROFILE, INTENT);
    await createOpenSupplementLister(load)(PROFILE);
    for (const {query, params} of statements as {query: string; params: unknown[]}[]) {
      expect(query).toMatch(/"membership_applications"\."applicant_user_id" = \$\d+/);
      expect(params).toContain(PROFILE);
      // Staff-only fields never leave these queries.
      expect(query).not.toMatch(/staff_context|created_by/);
    }
  });

  it("files support tasks idempotently on the intent's dedupe key", async () => {
    const {statements, load} = capture();
    await expect(createMemberSupportTasks(load).createOnce({intentId: INTENT, profileId: PROFILE, topic: "billing", message: "Help"}))
      .rejects.toThrow("MEMBER_SUPPORT_TASK_MISSING");
    const insert = (statements as {query: string; params: unknown[]}[]).find(({query}) => query.startsWith("insert into \"staff_tasks\""));
    expect(insert?.query).toMatch(/on conflict \("dedupe_key"\) do nothing/);
    expect(insert?.params).toEqual(expect.arrayContaining([`member_action:${INTENT}`, "member_support_billing", "member_support_request"]));
  });
});
