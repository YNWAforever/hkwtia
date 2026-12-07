import {afterEach, describe, expect, it, vi} from "vitest";

const mocks = vi.hoisted(() => ({actor: vi.fn(), save: vi.fn(), setActionStatus: vi.fn()}));
vi.mock("@/lib/auth/actor", () => ({getActor: mocks.actor}));
vi.mock("@/lib/member-outcomes/binding", () => ({
  createMemberOutcomeBinding: () => ({save: mocks.save, setActionStatus: mocks.setActionStatus}),
}));

import {saveMemberOutcome, setMemberOutcomeActionStatus} from "@/app/actions/member-outcomes";

const REQUEST = "33333333-3333-4333-8333-333333333333";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("member outcome server actions", () => {
  it.each([saveMemberOutcome, setMemberOutcomeActionStatus])("are disabled unless the pilot switch is on, before reading the session", async (action) => {
    vi.stubEnv("HKWTIA_MEMBER_ACTIONS_ENABLED", "");
    await expect(action({})).resolves.toEqual({status: "disabled"});
    expect(mocks.actor).not.toHaveBeenCalled();
  });

  it.each([saveMemberOutcome, setMemberOutcomeActionStatus])("refuse anyone who is not a signed-in member", async (action) => {
    vi.stubEnv("HKWTIA_MEMBER_ACTIONS_ENABLED", "true");
    for (const actor of [null, {kind: "admin", userId: "staff", profileId: "staff"}]) {
      mocks.actor.mockResolvedValueOnce(actor);
      await expect(action({})).resolves.toEqual({status: "rejected", code: "forbidden"});
    }
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.setActionStatus).not.toHaveBeenCalled();
  });

  it("saves as the session member, always personal, and refuses a client-sent scope", async () => {
    vi.stubEnv("HKWTIA_MEMBER_ACTIONS_ENABLED", "true");
    mocks.actor.mockResolvedValue({kind: "member", userId: "user-a", profileId: "profile-a"});
    mocks.save.mockResolvedValue({status: "saved", outcome: {}});
    await saveMemberOutcome({draft: {title: "x"}, requestId: REQUEST});
    expect(mocks.save).toHaveBeenCalledWith({kind: "member", profileId: "profile-a"}, {scope: {kind: "personal"}, draft: {title: "x"}, requestId: REQUEST});
    await expect(saveMemberOutcome({draft: {}, requestId: REQUEST, scope: {kind: "company", companyId: REQUEST}}))
      .resolves.toEqual({status: "rejected", code: "invalid_input"});
    expect(mocks.save).toHaveBeenCalledTimes(1);
  });

  it("ticks an action as the session member", async () => {
    vi.stubEnv("HKWTIA_MEMBER_ACTIONS_ENABLED", "true");
    mocks.actor.mockResolvedValue({kind: "member", userId: "user-a", profileId: "profile-a"});
    const input = {outcomeId: REQUEST, actionId: "a", status: "done", expectedVersion: 1};
    await setMemberOutcomeActionStatus(input);
    expect(mocks.setActionStatus).toHaveBeenCalledWith({kind: "member", profileId: "profile-a"}, input);
  });
});
