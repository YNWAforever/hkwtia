import type {MemberActionHandler} from "@/lib/member-actions/service";
import type {MemberOutcomeService} from "@/lib/member-outcomes/service";
import {outcomeDraftSchema} from "@/lib/member-outcomes/types";

/**
 * save_outcome adapts the outcome service to the intent contract. The saved
 * plan is keyed on the intent id, so a commit retried with a new request id
 * after a lost response still lands on the one outcome, and recover can find
 * it by the same key.
 *
 * Personal scope only for the pilot: a company plan is shared with every
 * manager, and that deserves its own confirmation copy before a model can
 * propose one.
 */
export function createSaveOutcomeHandler(ports: Readonly<{
  enabled: () => boolean;
  outcomes: Pick<MemberOutcomeService, "save" | "findByRequest">;
}>): MemberActionHandler {
  return {
    kind: "save_outcome",
    scopes: ["personal"],
    available: ports.enabled,
    async prepare(_preparer, _scope, raw) {
      const parsed = outcomeDraftSchema.safeParse(raw);
      if (!parsed.success) return {ok: false, code: "invalid_input"};
      const draft = parsed.data;
      return {
        ok: true,
        target: {
          targetId: null,
          sourceVersion: null,
          payload: draft,
          // The preview carries every field the save will keep, so nothing
          // the model wrote is first seen after it is already saved.
          preview: {
            kind: "save_outcome",
            title: draft.title,
            brief: draft.brief,
            actions: draft.actions.map((action) => ({
              title: action.title,
              doneWhen: action.doneWhen,
              ...(action.owner ? {owner: action.owner} : {}),
              ...(action.dueOn ? {dueOn: action.dueOn} : {}),
            })),
            assumptions: draft.assumptions,
          },
        },
      };
    },
    async execute(actor, intent) {
      const result = await ports.outcomes.save(
        {kind: "member", profileId: actor.profileId},
        {scope: {kind: "personal"}, draft: intent.payload, requestId: intent.id},
      );
      if (result.status === "rejected") return {ok: false, code: result.code === "stale_version" ? "invalid_state" : result.code};
      return {ok: true, reference: {type: "member_outcome", id: result.outcome.id}};
    },
    async recover(actor, intent) {
      const found = await ports.outcomes.findByRequest({kind: "member", profileId: actor.profileId}, intent.id);
      return found ? {type: "member_outcome", id: found.id} : null;
    },
  };
}
