import {afterEach, describe, expect, it, vi} from "vitest";

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  prepare: vi.fn(),
  commit: vi.fn(),
  cancel: vi.fn(),
  readReceipt: vi.fn(),
}));
vi.mock("@/lib/auth/actor", () => ({getActor: mocks.actor}));
vi.mock("@/lib/member-actions/binding", () => ({
  createMemberActionBinding: () => ({
    prepare: mocks.prepare,
    commit: mocks.commit,
    cancel: mocks.cancel,
    readReceipt: mocks.readReceipt,
  }),
}));

import {
  cancelMemberAction,
  confirmMemberAction,
  prepareMemberAction,
  readMemberActionReceipt,
} from "@/app/actions/member-actions";

const MEMBER = {kind: "member", userId: "user-a", profileId: "profile-a"};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("member action server actions", () => {
  it.each([prepareMemberAction, confirmMemberAction, cancelMemberAction])(
    "are disabled unless the pilot switch is on, before reading the session",
    async (action) => {
      vi.stubEnv("HKWTIA_MEMBER_ACTIONS_ENABLED", "");
      await expect(action({})).resolves.toEqual({status: "disabled"});
      expect(mocks.actor).not.toHaveBeenCalled();
    },
  );

  it.each([prepareMemberAction, confirmMemberAction, cancelMemberAction])(
    "refuse anyone who is not a signed-in member, whatever the input claims",
    async (action) => {
      vi.stubEnv("HKWTIA_MEMBER_ACTIONS_ENABLED", "true");
      for (const actor of [null, {kind: "staff", userId: "u", profileId: "p"}]) {
        mocks.actor.mockResolvedValueOnce(actor);
        await expect(action({actor: MEMBER, profileId: "profile-a"})).resolves.toEqual({status: "rejected", code: "forbidden"});
      }
      expect(mocks.prepare).not.toHaveBeenCalled();
      expect(mocks.commit).not.toHaveBeenCalled();
      expect(mocks.cancel).not.toHaveBeenCalled();
    },
  );

  it("confirms as the session member and prepares from the portal origin", async () => {
    vi.stubEnv("HKWTIA_MEMBER_ACTIONS_ENABLED", "true");
    mocks.actor.mockResolvedValue({...MEMBER, companyRoles: {}});
    mocks.commit.mockResolvedValue({status: "in_progress"});
    mocks.prepare.mockResolvedValue({status: "rejected", code: "invalid_input"});
    await confirmMemberAction({intentId: "x"});
    await prepareMemberAction({kind: "support_request"});
    expect(mocks.commit).toHaveBeenCalledWith(MEMBER, {intentId: "x"});
    expect(mocks.prepare).toHaveBeenCalledWith({profileId: "profile-a", origin: "portal"}, {kind: "support_request"});
  });

  it("keeps receipts readable with the pilot off, but only for a member", async () => {
    vi.stubEnv("HKWTIA_MEMBER_ACTIONS_ENABLED", "");
    mocks.actor.mockResolvedValueOnce(MEMBER);
    mocks.readReceipt.mockResolvedValue({status: "unknown"});
    await expect(readMemberActionReceipt({intentId: "x"})).resolves.toEqual({status: "unknown"});
    mocks.actor.mockResolvedValueOnce(null);
    await expect(readMemberActionReceipt({intentId: "x"})).resolves.toEqual({status: "not_found"});
  });
});
