"use server";

import {z} from "zod";

import {getActor} from "@/lib/auth/actor";
import {memberActionsEnabled} from "@/lib/member-actions/flag";
import {createMemberOutcomeBinding} from "@/lib/member-outcomes/binding";
import type {OutcomeActor} from "@/lib/member-outcomes/service";
import type {SaveOutcomeResult, SetOutcomeActionResult} from "@/lib/member-outcomes/types";

/**
 * Same rule as member-actions.ts: each export takes only client input and
 * resolves the member from the session. The portal form writes personal plans
 * only; the scope is fixed here, not read from the form.
 */
async function sessionMember(): Promise<OutcomeActor | null> {
  const actor = await getActor();
  return actor?.kind === "member" ? {kind: "member", profileId: actor.profileId} : null;
}

const saveInput = z.object({draft: z.unknown(), requestId: z.string()}).strict();

export async function saveMemberOutcome(input: unknown): Promise<SaveOutcomeResult | Readonly<{status: "disabled"}>> {
  if (!memberActionsEnabled()) return {status: "disabled"};
  const member = await sessionMember();
  if (!member) return {status: "rejected", code: "forbidden"};
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) return {status: "rejected", code: "invalid_input"};
  return createMemberOutcomeBinding().save(member, {scope: {kind: "personal"}, draft: parsed.data.draft, requestId: parsed.data.requestId});
}

export async function setMemberOutcomeActionStatus(input: unknown): Promise<SetOutcomeActionResult | Readonly<{status: "disabled"}>> {
  if (!memberActionsEnabled()) return {status: "disabled"};
  const member = await sessionMember();
  if (!member) return {status: "rejected", code: "forbidden"};
  return createMemberOutcomeBinding().setActionStatus(member, input);
}
