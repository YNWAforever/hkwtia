import {describe, expect, it, vi} from "vitest";

import type {StoredIntent} from "@/lib/member-actions/service";
import {createSaveOutcomeHandler} from "@/lib/member-outcomes/handler";
import type {MemberOutcome} from "@/lib/member-outcomes/types";

const INTENT = "44444444-4444-4444-8444-444444444444";
const OUTCOME = "66666666-6666-4666-8666-666666666666";
const member = {kind: "member" as const, userId: "user-a", profileId: "profile-a"};
const draft = {
  title: "Answer enquiries faster",
  brief: "",
  actions: [{title: "Set an away message", doneWhen: "Weekend messages get an instant reply"}],
  assumptions: [],
};
const outcome = {id: OUTCOME} as MemberOutcome;

function handler(overrides: Partial<Parameters<typeof createSaveOutcomeHandler>[0]["outcomes"]> = {}) {
  const outcomes = {
    save: vi.fn(async () => ({status: "saved" as const, outcome})),
    findByRequest: vi.fn(async () => null as MemberOutcome | null),
    ...overrides,
  };
  return {outcomes, handler: createSaveOutcomeHandler({enabled: () => true, outcomes})};
}

const intent = {id: INTENT, payload: draft} as unknown as StoredIntent;

describe("save_outcome handler", () => {
  it("previews the plan without saving it, and refuses a malformed draft", async () => {
    const {handler: save, outcomes} = handler();
    const prepared = await save.prepare({profileId: "profile-a", origin: "concierge"}, {kind: "personal"}, draft);
    expect(prepared).toMatchObject({ok: true, target: {preview: {kind: "save_outcome", title: draft.title, actions: [{title: "Set an away message", doneWhen: "Weekend messages get an instant reply"}]}}});
    // Everything the save keeps is in the preview the member approves.
    const full = {
      title: "Answer enquiries faster",
      brief: "Weekend enquiries go unanswered.",
      actions: [{title: "Set an away message", doneWhen: "Instant weekend reply", owner: "Ops lead", dueOn: "2026-12-14"}],
      assumptions: ["Weekend volume is about 40 messages"],
    };
    const detailed = await save.prepare({profileId: "profile-a", origin: "concierge"}, {kind: "personal"}, full);
    expect(detailed).toEqual({ok: true, target: {targetId: null, sourceVersion: null, payload: full, preview: {kind: "save_outcome", ...full}}});
    await expect(save.prepare({profileId: "profile-a", origin: "concierge"}, {kind: "personal"}, {...draft, actions: []}))
      .resolves.toEqual({ok: false, code: "invalid_input"});
    expect(outcomes.save).not.toHaveBeenCalled();
    expect(save.scopes).toEqual(["personal"]);
  });

  it("saves on commit keyed by the intent id, so a retried commit lands on the same outcome", async () => {
    const {handler: save, outcomes} = handler();
    await expect(save.execute(member, intent, "req-1")).resolves.toEqual({ok: true, reference: {type: "member_outcome", id: OUTCOME}});
    await save.execute(member, intent, "req-2");
    expect(outcomes.save).toHaveBeenNthCalledWith(1, {kind: "member", profileId: "profile-a"}, {scope: {kind: "personal"}, draft, requestId: INTENT});
    expect(outcomes.save).toHaveBeenNthCalledWith(2, {kind: "member", profileId: "profile-a"}, {scope: {kind: "personal"}, draft, requestId: INTENT});
  });

  it("recovers a save whose response was lost, by the same key", async () => {
    const {handler: save, outcomes} = handler({findByRequest: vi.fn(async () => outcome)});
    await expect(save.recover!(member, intent, "req-1")).resolves.toEqual({type: "member_outcome", id: OUTCOME});
    expect(outcomes.findByRequest).toHaveBeenCalledWith({kind: "member", profileId: "profile-a"}, INTENT);
  });

  it("passes a service rejection through as a code", async () => {
    const {handler: save} = handler({save: vi.fn(async () => ({status: "rejected" as const, code: "invalid_input" as const}))});
    await expect(save.execute(member, intent, "req-1")).resolves.toEqual({ok: false, code: "invalid_input"});
  });
});
