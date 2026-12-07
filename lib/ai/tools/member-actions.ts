import {z} from "zod";

import type {AgentTool} from "@/lib/ai/provider";
import {
  auditBestEffort,
  createTool,
  durationSince,
  ok,
  parseToolInput,
  type ConciergeToolContext,
  type ConciergeToolName,
} from "@/lib/ai/tools/shared";
import {SUPPORT_TOPICS, type MemberActionCard, type PrepareMemberActionResult} from "@/lib/member-actions/types";
import {MAX_OUTCOME_ACTIONS} from "@/lib/member-outcomes/types";

/**
 * R3 pilot tools. They can read the member's own open supplement requests and
 * PREPARE an action. Nothing here can confirm one: the confirm button is the
 * member's own server action, and the model never holds that capability.
 * Registered only while HKWTIA_MEMBER_ACTIONS_ENABLED is on and the turn has a
 * signed-in profile on the web; the seven approved tools are unchanged.
 */

export const PILOT_MEMBER_ACTION_TOOL_NAMES = Object.freeze([
  "get_open_supplements",
  "prepare_support_request",
  "prepare_supplement_response",
  "prepare_outcome_plan",
] as const);

export type OpenSupplementSummary = Readonly<{
  requestId: string;
  applicationId: string;
  dueAt: string | null;
  items: readonly Readonly<{itemId: string; label: string; required: boolean}>[];
}>;

export type ConciergeMemberActionPort = Readonly<{
  prepare: (input: unknown) => Promise<PrepareMemberActionResult>;
  openSupplements: () => Promise<readonly OpenSupplementSummary[]>;
  /** Collects prepared cards for this turn; the service emits them on `done`. */
  onPrepared: (card: MemberActionCard) => void;
}>;

export const openSupplementsInputSchema = z.object({}).strict();
export const prepareSupportRequestInputSchema = z.object({
  topic: z.enum(SUPPORT_TOPICS),
  message: z.string().trim().min(1).max(1000),
}).strict();
export const prepareSupplementResponseInputSchema = z.object({
  requestId: z.string().uuid(),
  answers: z.array(z.object({
    itemId: z.string().min(1).max(80),
    text: z.string().max(2000),
    // Nullable rather than optional: strict tool schemas require every key.
    url: z.string().max(2048).nullable(),
  }).strict()).min(1).max(10),
}).strict();

export const prepareOutcomePlanInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  brief: z.string().trim().max(1000),
  actions: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    doneWhen: z.string().trim().min(1).max(300),
    owner: z.string().trim().min(1).max(80).nullable(),
    dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  }).strict()).min(1).max(MAX_OUTCOME_ACTIONS),
  // Anything the plan rests on that the member has not confirmed.
  assumptions: z.array(z.string().trim().min(1).max(300)).max(5),
}).strict();

async function prepareThrough(
  context: ConciergeToolContext,
  port: ConciergeMemberActionPort,
  tool: ConciergeToolName,
  input: unknown,
) {
  const startedAt = Date.now();
  try {
    const result = await port.prepare(input);
    if (result.status === "prepared") {
      port.onPrepared(result.card);
      await auditBestEffort(context, {tool, phase: "outcome", outcome: "success", durationMs: durationSince(startedAt), count: 1});
      // The model learns only that a card is waiting. It is told, in data, that
      // nothing has been saved, so it cannot truthfully claim otherwise.
      return ok([{code: "preview_ready", intentId: result.card.intentId, saved: false, requiresMemberConfirmation: true}]);
    }
    await auditBestEffort(context, {tool, phase: "outcome", outcome: "denied", durationMs: durationSince(startedAt)});
    return ok([{code: result.status === "rejected" ? result.code : "member_actions_disabled"}]);
  } catch {
    await auditBestEffort(context, {tool, phase: "outcome", outcome: "error", durationMs: durationSince(startedAt)});
    return ok([{code: "prepare_failed"}]);
  }
}

export function createMemberActionTools(
  context: ConciergeToolContext,
  port: ConciergeMemberActionPort,
): Readonly<Record<(typeof PILOT_MEMBER_ACTION_TOOL_NAMES)[number], AgentTool>> {
  return Object.freeze({
    get_open_supplements: createTool(
      "List the signed-in member's own open supplement requests (documents WTIA staff asked for), with item ids.",
      openSupplementsInputSchema,
      async (input) => {
        await parseToolInput(context, "get_open_supplements", openSupplementsInputSchema, input);
        const startedAt = Date.now();
        try {
          const requests = await port.openSupplements();
          await auditBestEffort(context, {tool: "get_open_supplements", phase: "outcome", outcome: "success", durationMs: durationSince(startedAt), count: requests.length});
          return ok(requests.length ? requests.map((request) => ({code: "ok", ...request})) : [{code: "no_open_supplements"}]);
        } catch {
          await auditBestEffort(context, {tool: "get_open_supplements", phase: "outcome", outcome: "error", durationMs: durationSince(startedAt)});
          return ok([{code: "open_supplements_failed"}]);
        }
      },
    ),
    prepare_support_request: createTool(
      "Prepare (not send) a support request to WTIA staff. The member must press Confirm on the preview card before anything is filed.",
      prepareSupportRequestInputSchema,
      async (input) => {
        const parsed = await parseToolInput(context, "prepare_support_request", prepareSupportRequestInputSchema, input);
        return prepareThrough(context, port, "prepare_support_request", {kind: "support_request", payload: parsed});
      },
    ),
    prepare_supplement_response: createTool(
      "Prepare (not submit) the member's reply to one of their open supplement requests. The member must press Confirm on the preview card before anything is submitted.",
      prepareSupplementResponseInputSchema,
      async (input) => {
        const parsed = await parseToolInput(context, "prepare_supplement_response", prepareSupplementResponseInputSchema, input);
        return prepareThrough(context, port, "prepare_supplement_response", {
          kind: "supplement_response",
          payload: {
            requestId: parsed.requestId,
            answers: parsed.answers.map(({itemId, text, url}) => ({itemId, text, ...(url === null ? {} : {url})})),
          },
        });
      },
    ),
    prepare_outcome_plan: createTool(
      "Prepare (not save) a short plan for the member: a title, one brief, at most three concrete actions each with how the member will know it is done, and any assumptions you made. The member must press Save on the preview card before it is kept.",
      prepareOutcomePlanInputSchema,
      async (input) => {
        const parsed = await parseToolInput(context, "prepare_outcome_plan", prepareOutcomePlanInputSchema, input);
        return prepareThrough(context, port, "prepare_outcome_plan", {
          kind: "save_outcome",
          payload: {
            title: parsed.title,
            brief: parsed.brief,
            actions: parsed.actions.map(({title, doneWhen, owner, dueOn}) => ({
              title,
              doneWhen,
              ...(owner === null ? {} : {owner}),
              ...(dueOn === null ? {} : {dueOn}),
            })),
            assumptions: parsed.assumptions,
          },
        });
      },
    ),
  });
}
