import "server-only";

import {and, desc, eq, inArray, isNull, lt, ne, or} from "drizzle-orm";

import type {MemberOutcomeStore, StoredOutcome} from "@/lib/member-outcomes/service";
import {auditEvents, companyMembers, memberOutcomes} from "@/lib/db/server-schema";

import {getDb, type Database} from "./common";

/**
 * SQL port for saved outcomes. The service decides who may see a row; this
 * store keeps every read narrow anyway — a personal list is the creator's
 * personal rows only, a company list is that company's rows only — so a bug
 * in the service cannot widen one into the other.
 */

type Row = typeof memberOutcomes.$inferSelect;

function toOutcome(row: Row): StoredOutcome {
  return {
    id: row.id,
    requestId: row.requestId,
    scope: row.companyId ? {kind: "company", companyId: row.companyId} : {kind: "personal"},
    createdBy: row.createdBy,
    title: row.title,
    brief: row.brief,
    actions: row.actions,
    assumptions: row.assumptions,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createMemberOutcomeStore(load: () => Promise<Database> = getDb): MemberOutcomeStore {
  return {
    async insertOnce(outcome) {
      const db = await load();
      return db.transaction(async (tx) => {
        const [inserted] = await tx.insert(memberOutcomes).values({
          id: outcome.id,
          createdBy: outcome.createdBy,
          companyId: outcome.scope.kind === "company" ? outcome.scope.companyId : null,
          requestId: outcome.requestId,
          title: outcome.title,
          brief: outcome.brief,
          actions: outcome.actions,
          assumptions: outcome.assumptions,
          status: outcome.status,
          version: outcome.version,
          createdAt: new Date(outcome.createdAt),
          updatedAt: new Date(outcome.updatedAt),
        }).onConflictDoNothing({target: [memberOutcomes.createdBy, memberOutcomes.requestId]}).returning();
        if (inserted) {
          await tx.insert(auditEvents).values({
            actorType: "member",
            actorUserId: outcome.createdBy,
            action: "member_outcome.saved",
            targetType: "member_outcome",
            targetId: inserted.id,
            requestId: outcome.requestId,
            // Titles and briefs are the member's words; the audit keeps shape only.
            metadata: {scope: outcome.scope.kind, actions: outcome.actions.length},
          });
          return toOutcome(inserted);
        }
        // A concurrent retry won the insert: hand back the row it wrote.
        const [existing] = await tx.select().from(memberOutcomes).where(and(
          eq(memberOutcomes.createdBy, outcome.createdBy),
          eq(memberOutcomes.requestId, outcome.requestId),
        )).limit(1);
        if (!existing) throw new Error("MEMBER_OUTCOME_INSERT_LOST");
        return toOutcome(existing);
      });
    },

    async findByRequest(profileId, requestId) {
      const db = await load();
      const [row] = await db.select().from(memberOutcomes).where(and(
        eq(memberOutcomes.createdBy, profileId),
        eq(memberOutcomes.requestId, requestId),
      )).limit(1);
      return row ? toOutcome(row) : null;
    },

    async find(outcomeId) {
      const db = await load();
      const [row] = await db.select().from(memberOutcomes).where(eq(memberOutcomes.id, outcomeId)).limit(1);
      return row ? toOutcome(row) : null;
    },

    async list({profileId, scope, before, limit, unfinishedOnly}) {
      const db = await load();
      const owner = scope.kind === "personal"
        ? and(eq(memberOutcomes.createdBy, profileId), isNull(memberOutcomes.companyId))
        : eq(memberOutcomes.companyId, scope.companyId);
      const page = before
        ? or(
          lt(memberOutcomes.updatedAt, new Date(before.updatedAt)),
          and(eq(memberOutcomes.updatedAt, new Date(before.updatedAt)), lt(memberOutcomes.id, before.id)),
        )
        : undefined;
      const rows = await db.select().from(memberOutcomes)
        .where(and(owner, page, unfinishedOnly ? ne(memberOutcomes.status, "completed") : undefined))
        .orderBy(desc(memberOutcomes.updatedAt), desc(memberOutcomes.id))
        .limit(limit);
      return rows.map(toOutcome);
    },

    async updateActions({outcomeId, expectedVersion, actions, status, updatedAt, actorProfileId}) {
      const db = await load();
      return db.transaction(async (tx) => {
        const [row] = await tx.update(memberOutcomes)
          .set({actions, status, version: expectedVersion + 1, updatedAt: new Date(updatedAt)})
          .where(and(eq(memberOutcomes.id, outcomeId), eq(memberOutcomes.version, expectedVersion)))
          .returning();
        if (!row) return null;
        await tx.insert(auditEvents).values({
          actorType: "member",
          actorUserId: actorProfileId,
          action: "member_outcome.actions_updated",
          targetType: "member_outcome",
          targetId: outcomeId,
          metadata: {status, version: row.version},
        });
        return toOutcome(row);
      });
    },

    async canManageCompany(profileId, companyId) {
      const db = await load();
      const [row] = await db.select({id: companyMembers.id}).from(companyMembers).where(and(
        eq(companyMembers.companyId, companyId),
        eq(companyMembers.userId, profileId),
        isNull(companyMembers.revokedAt),
        inArray(companyMembers.role, ["owner", "admin"]),
      )).limit(1);
      return Boolean(row);
    },
  };
}
