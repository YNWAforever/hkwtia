import "server-only";

import {and, count, eq, gte, inArray, isNull} from "drizzle-orm";

import type {MemberActionAudit, MemberActionStore, StoredIntent} from "@/lib/member-actions/service";
import type {MemberActionReceipt, SupportTopic} from "@/lib/member-actions/types";
import {
  applicationSupplementRequests,
  auditEvents,
  companyMembers,
  memberActionIntents,
  membershipApplications,
  staffTasks,
} from "@/lib/db/server-schema";

import {getDb, type Database} from "./common";

/**
 * SQL ports for member actions. Every query is owner-scoped: the profile id
 * comes from the service, which takes it from the signed-in actor (or, for a
 * concierge prepare, from the profile the route resolved), never from input.
 */

type Row = typeof memberActionIntents.$inferSelect;
type Executor = Pick<Database, "insert">;

function toIntent(row: Row): StoredIntent {
  return {
    id: row.id,
    profileId: row.profileId,
    companyId: row.companyId,
    kind: row.kind,
    targetId: row.targetId,
    payload: row.payload,
    payloadHash: row.payloadHash,
    sourceVersion: row.sourceVersion,
    origin: row.origin,
    conversationId: row.conversationId,
    status: row.status,
    failureCode: row.failureCode,
    expiresAt: row.expiresAt,
    commitRequestId: row.commitRequestId,
    receipt: row.receipt ?? null,
    createdAt: row.createdAt,
  };
}

async function writeAudit(tx: Executor, profileId: string, intentId: string, audit: MemberActionAudit) {
  await tx.insert(auditEvents).values({
    // A concierge prepare is the agent acting for the member; everything after
    // it is the member's own session.
    actorType: audit.action === "member_action.prepared" && audit.origin === "concierge" ? "agent" : "member",
    actorUserId: profileId,
    action: audit.action,
    targetType: "member_action_intent",
    targetId: intentId,
    requestId: audit.operationId ?? null,
    metadata: {
      kind: audit.kind,
      origin: audit.origin,
      ...(audit.failureCode ? {failureCode: audit.failureCode} : {}),
    },
  });
}

const owned = (profileId: string, intentId: string) =>
  and(eq(memberActionIntents.id, intentId), eq(memberActionIntents.profileId, profileId));

export function createMemberActionStore(load: () => Promise<Database> = getDb): MemberActionStore {
  async function read(db: Database, profileId: string, intentId: string): Promise<StoredIntent | null> {
    const [row] = await db.select().from(memberActionIntents).where(owned(profileId, intentId)).limit(1);
    return row ? toIntent(row) : null;
  }

  return {
    async insert(intent, audit) {
      const db = await load();
      await db.transaction(async (tx) => {
        await tx.insert(memberActionIntents).values({
          id: intent.id,
          profileId: intent.profileId,
          companyId: intent.companyId,
          kind: intent.kind,
          targetId: intent.targetId,
          payload: intent.payload,
          payloadHash: intent.payloadHash,
          sourceVersion: intent.sourceVersion,
          origin: intent.origin,
          conversationId: intent.conversationId,
          status: intent.status,
          expiresAt: intent.expiresAt,
          createdAt: intent.createdAt,
        });
        await writeAudit(tx, intent.profileId, intent.id, audit);
      });
    },

    async find(profileId, intentId) {
      return read(await load(), profileId, intentId);
    },

    async countSince(profileId, since) {
      const db = await load();
      const [row] = await db.select({value: count()}).from(memberActionIntents)
        .where(and(eq(memberActionIntents.profileId, profileId), gte(memberActionIntents.createdAt, since)));
      return Number(row?.value ?? 0);
    },

    async claim(profileId, intentId, requestId) {
      const db = await load();
      try {
        await db.update(memberActionIntents)
          .set({status: "committing", commitRequestId: requestId, updatedAt: new Date()})
          .where(and(owned(profileId, intentId), eq(memberActionIntents.status, "prepared")));
      } catch {
        // The (profile, requestId) unique index refused a request id already used
        // for another intent. Report the row unchanged; the service reads that as
        // invalid_state instead of committing under a borrowed receipt.
      }
      return read(db, profileId, intentId);
    },

    async complete(profileId, intentId, requestId, receipt: MemberActionReceipt, audit) {
      const db = await load();
      await db.transaction(async (tx) => {
        const updated = await tx.update(memberActionIntents)
          .set({status: "committed", receipt, updatedAt: new Date()})
          .where(and(
            owned(profileId, intentId),
            eq(memberActionIntents.status, "committing"),
            eq(memberActionIntents.commitRequestId, requestId),
          ))
          .returning({id: memberActionIntents.id});
        if (updated.length > 0) await writeAudit(tx, profileId, intentId, audit);
      });
      return read(db, profileId, intentId);
    },

    async fail(profileId, intentId, requestId, failureCode, audit) {
      const db = await load();
      await db.transaction(async (tx) => {
        const updated = await tx.update(memberActionIntents)
          .set({status: "failed", failureCode, updatedAt: new Date()})
          .where(and(
            owned(profileId, intentId),
            eq(memberActionIntents.status, "committing"),
            eq(memberActionIntents.commitRequestId, requestId),
          ))
          .returning({id: memberActionIntents.id});
        if (updated.length > 0) await writeAudit(tx, profileId, intentId, audit);
      });
    },

    async cancel(profileId, intentId, audit) {
      const db = await load();
      return db.transaction(async (tx) => {
        const updated = await tx.update(memberActionIntents)
          .set({status: "cancelled", updatedAt: new Date()})
          .where(and(owned(profileId, intentId), eq(memberActionIntents.status, "prepared")))
          .returning({id: memberActionIntents.id});
        if (updated.length === 0) return false;
        await writeAudit(tx, profileId, intentId, audit);
        return true;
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

/** What the supplement handler needs to prepare: the request as it stands,
 * only if it belongs to an application this profile applied with. */
export type OwnedSupplementRequest = Readonly<{
  requestId: string;
  applicationId: string;
  version: number;
  status: string;
  items: readonly Readonly<{itemId: string; label: string; required: boolean}>[];
}>;

export function createOwnedSupplementReader(load: () => Promise<Database> = getDb) {
  return async function readOwnedSupplementRequest(profileId: string, requestId: string): Promise<OwnedSupplementRequest | null> {
    const db = await load();
    const [row] = await db.select({
      requestId: applicationSupplementRequests.id,
      applicationId: applicationSupplementRequests.applicationId,
      version: applicationSupplementRequests.version,
      status: applicationSupplementRequests.status,
      items: applicationSupplementRequests.items,
    }).from(applicationSupplementRequests)
      .innerJoin(membershipApplications, eq(membershipApplications.id, applicationSupplementRequests.applicationId))
      .where(and(
        eq(applicationSupplementRequests.id, requestId),
        eq(membershipApplications.applicantUserId, profileId),
      ))
      .limit(1);
    if (!row) return null;
    return {
      ...row,
      items: row.items.map(({itemId, label, required}) => ({itemId, label, required})),
    };
  };
}

export const MEMBER_SUPPORT_TASK_KIND = "member_support_request";

/** Support requests land in the existing staff work queue, one task per
 * intent. The dedupe key is what makes a retried confirm land on the same
 * task instead of filing a second one. */
export function createMemberSupportTasks(load: () => Promise<Database> = getDb) {
  const summaryCode = (topic: SupportTopic) => `member_support_${topic}`;
  const dedupeKey = (intentId: string) => `member_action:${intentId}`;

  async function find(db: Database, intentId: string, profileId: string): Promise<string | null> {
    const [row] = await db.select({id: staffTasks.id}).from(staffTasks).where(and(
      eq(staffTasks.dedupeKey, dedupeKey(intentId)),
      eq(staffTasks.profileId, profileId),
    )).limit(1);
    return row?.id ?? null;
  }

  return {
    async hasOpen(profileId: string, topic: SupportTopic): Promise<boolean> {
      const db = await load();
      const [row] = await db.select({id: staffTasks.id}).from(staffTasks).where(and(
        eq(staffTasks.profileId, profileId),
        eq(staffTasks.kind, MEMBER_SUPPORT_TASK_KIND),
        eq(staffTasks.summaryCode, summaryCode(topic)),
        eq(staffTasks.status, "open"),
      )).limit(1);
      return Boolean(row);
    },
    async createOnce(input: Readonly<{intentId: string; profileId: string; topic: SupportTopic; message: string}>): Promise<string> {
      const db = await load();
      await db.insert(staffTasks).values({
        profileId: input.profileId,
        kind: MEMBER_SUPPORT_TASK_KIND,
        dedupeKey: dedupeKey(input.intentId),
        summaryCode: summaryCode(input.topic),
        context: {handoffNote: input.message, reasonCode: input.topic, nextActionCode: "reply_to_member"},
      }).onConflictDoNothing({target: staffTasks.dedupeKey});
      const id = await find(db, input.intentId, input.profileId);
      if (!id) throw new Error("MEMBER_SUPPORT_TASK_MISSING");
      return id;
    },
    async findForIntent(intentId: string, profileId: string): Promise<string | null> {
      return find(await load(), intentId, profileId);
    },
  };
}

/** The member's own published, unanswered supplement requests, newest first.
 * Drafts and staff context never leave this query. */
export function createOpenSupplementLister(load: () => Promise<Database> = getDb) {
  return async function listOpenSupplements(profileId: string) {
    const db = await load();
    const rows = await db.select({
      requestId: applicationSupplementRequests.id,
      applicationId: applicationSupplementRequests.applicationId,
      dueAt: applicationSupplementRequests.dueAt,
      items: applicationSupplementRequests.items,
      publishedAt: applicationSupplementRequests.publishedAt,
    }).from(applicationSupplementRequests)
      .innerJoin(membershipApplications, eq(membershipApplications.id, applicationSupplementRequests.applicationId))
      .where(and(
        eq(membershipApplications.applicantUserId, profileId),
        eq(applicationSupplementRequests.status, "published"),
      ))
      .limit(10);
    return rows
      .filter((row) => row.publishedAt !== null)
      .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))
      .map((row) => ({
        requestId: row.requestId,
        applicationId: row.applicationId,
        dueAt: row.dueAt,
        items: row.items.map(({itemId, label, required}) => ({itemId, label, required})),
      }));
  };
}
