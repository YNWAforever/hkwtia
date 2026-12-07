"use server";

import {getActor} from "@/lib/auth/actor";
import {createMemberActionBinding} from "@/lib/member-actions/binding";
import {memberActionsEnabled} from "@/lib/member-actions/flag";
import type {MemberCommitActor} from "@/lib/member-actions/service";
import type {
  CancelMemberActionResult,
  CommitMemberActionResult,
  PrepareMemberActionResult,
  ReadMemberActionReceiptResult,
} from "@/lib/member-actions/types";

/**
 * Every export takes only client input and resolves its own actor: `"use
 * server"` publishes each export as an endpoint, so an actor parameter here
 * would accept a forged one. Confirming is only ever this member's own click;
 * the concierge prepares through its tool and never reaches these.
 */
async function sessionMember(): Promise<MemberCommitActor | null> {
  const actor = await getActor();
  return actor?.kind === "member" ? {kind: "member", userId: actor.userId, profileId: actor.profileId} : null;
}

export async function prepareMemberAction(input: unknown): Promise<PrepareMemberActionResult> {
  if (!memberActionsEnabled()) return {status: "disabled"};
  const member = await sessionMember();
  if (!member) return {status: "rejected", code: "forbidden"};
  return createMemberActionBinding().prepare({profileId: member.profileId, origin: "portal"}, input);
}

export async function confirmMemberAction(input: unknown): Promise<CommitMemberActionResult> {
  if (!memberActionsEnabled()) return {status: "disabled"};
  const member = await sessionMember();
  if (!member) return {status: "rejected", code: "forbidden"};
  return createMemberActionBinding().commit(member, input);
}

export async function cancelMemberAction(input: unknown): Promise<CancelMemberActionResult> {
  if (!memberActionsEnabled()) return {status: "disabled"};
  const member = await sessionMember();
  if (!member) return {status: "rejected", code: "forbidden"};
  return createMemberActionBinding().cancel(member, input);
}

/** Receipts stay readable with the pilot switched off: a member who confirmed
 * before the switch flipped can still find out what happened. */
export async function readMemberActionReceipt(input: unknown): Promise<ReadMemberActionReceiptResult> {
  const member = await sessionMember();
  if (!member) return {status: "not_found"};
  return createMemberActionBinding().readReceipt(member, input);
}
