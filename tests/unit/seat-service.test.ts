import {describe, expect, it} from "vitest";

import type {Actor} from "@/lib/membership/lifecycle";
import {createSeatService, type SeatServiceDependencies} from "@/lib/db/repos/seats";

type Role = "owner" | "admin" | "member";
type TestRow = {id: string; [key: string]: unknown};
const actor = (userId: string): Actor => ({kind: "member", userId, profileId: userId});

function makeDependencies(overrides: Record<string, unknown> = {}) {
  const members: TestRow[] = [{id: "m-owner", companyId: "company-a", userId: "owner", role: "owner" as Role, revokedAt: null}];
  const invitations: TestRow[] = [];
  const profiles = new Map([
    ["owner", {id: "owner", email: "owner@example.com", displayName: "Owner"}],
    ["member", {id: "member", email: "member@example.com", displayName: "Member"}],
    ["other", {id: "other", email: "other@example.com", displayName: "Other"}],
  ]);
  return {
    getCompany: async () => ({id: "company-a", seatLimit: 3}),
    listMembers: async () => members,
    hasMemberEmail: async (_companyId: string, email: string) => members.some(row => !row.revokedAt && profiles.get(String(row.userId))?.email === email),
    listPendingInvitations: async () => invitations.filter(row => !row.acceptedAt && !row.revokedAt),
    getProfileByUserId: async (_actor: Actor, userId: string) => profiles.get(userId) ?? null,
    insertInvitation: async (input: unknown) => { const row = {...(input as Record<string, unknown>), id: `inv-${invitations.length + 1}`, acceptedAt: null, revokedAt: null}; invitations.push(row); return row; },
    getInvitationByDigest: async (tokenDigest: string) => invitations.find((candidate) => candidate.tokenDigest === tokenDigest) ?? null,
    getInvitation: async (invitationId: string) => invitations.find((candidate) => candidate.id === invitationId) ?? null,
    updateInvitation: async (invitationId: string, input: unknown) => { const row = invitations.find((candidate) => candidate.id === invitationId); if (row) Object.assign(row, input as Record<string, unknown>); return row ?? null; },
    markInvitationAccepted: async (id: string, userId: string) => { const row = invitations.find((candidate) => candidate.id === id); if (row) Object.assign(row, {acceptedAt: new Date(), acceptedByUserId: userId}); return row; },
    insertMember: async (input: unknown) => { const row = {...(input as Record<string, unknown>), id: `m-${members.length + 1}`, joinedAt: new Date(), revokedAt: null}; members.push(row); return row; },
    getMember: async (memberId: string) => members.find((candidate) => candidate.id === memberId) ?? null,
    updateMember: async (id: string, input: unknown) => { const row = members.find((candidate) => candidate.id === id); if (row) Object.assign(row, input as Record<string, unknown>); return row ?? null; },
    withCompanyTransaction: async (_companyId: string, fn: unknown) => (fn as (transaction: unknown) => Promise<unknown>)({}),
    ...overrides,
  } as unknown as SeatServiceDependencies;
}

describe("transactional company seat service", () => {
  it.each(["revoke", "role", "cancelInvite"])("rechecks current entitlement under the lock before %s", async (operation) => {
    let eligible = true;
    let withdrawing = false;
    const deps = makeDependencies({
      getCompany: async (_actor: Actor, _companyId: string, transaction?: unknown) => eligible ? {id: "company-a", seatLimit: 5} : (expect(transaction).toBeTruthy(), null),
      withCompanyTransaction: async (_companyId: string, work: (transaction: unknown) => Promise<unknown>) => {if (withdrawing) eligible = false; return work({locked: true});},
    });
    const service = createSeatService(deps);
    const invite = await service.inviteSeat(actor("owner"), "company-a", {email: "member@example.com"});
    if (operation !== "cancelInvite") await service.acceptSeatInvitation(actor("member"), invite.token);
    const target = (await deps.listMembers("company-a")).find((row) => row.userId === "member");
    // Equivalent to the page/target preflight succeeding before cancellation wins the lock.
    expect(await deps.getCompany(actor("owner"), "company-a")).not.toBeNull();
    withdrawing = true;
    const mutation = operation === "revoke" ? service.revokeSeat(actor("owner"), target!.id)
      : operation === "role" ? service.changeSeatRole(actor("owner"), target!.id, "owner")
      : service.revokeInvitation(actor("owner"), invite.id);
    await expect(mutation).rejects.toThrow("FORBIDDEN");
    if (target) {expect(target.revokedAt).toBeNull(); expect(target.role).toBe("member");}
    else expect((await deps.getInvitation!(invite.id))?.revokedAt).toBeNull();
  });
  it("rejects invites when active members plus pending invitations reach the seat limit", async () => {
    const deps = makeDependencies({getCompany: async () => ({id: "company-a", seatLimit: 2}), listMembers: async () => [{id: "m-owner", companyId: "company-a", userId: "owner", role: "owner", revokedAt: null}], listPendingInvitations: async () => [{id: "pending", companyId: "company-a", invitedEmail: "pending@example.com"}]});
    await expect(createSeatService(deps).inviteSeat(actor("owner"), "company-a", {email: "new@example.com"})).rejects.toThrow("SEAT_LIMIT_REACHED");
  });
  it("reserves one seat per normalized email and retains the originally invited role", async () => {
    const service = createSeatService(makeDependencies());
    const first = await service.inviteSeat(actor("owner"), "company-a", {email: "Member@example.com"});
    const second = await service.inviteSeat(actor("owner"), "company-a", {email: " member@example.com ", role: "admin"});
    expect(second).toMatchObject({id: first.id, role: "member", token: ""});
    await service.acceptSeatInvitation(actor("member"), first.token);
    await expect(service.inviteSeat(actor("owner"), "company-a", {email: "other@example.com"})).resolves.toHaveProperty("token");
  });
  it("refuses another role invitation for a colleague who already occupies a seat", async () => {
    const service = createSeatService(makeDependencies());
    const invite = await service.inviteSeat(actor("owner"), "company-a", {email: "member@example.com"});
    await service.acceptSeatInvitation(actor("member"), invite.token);
    await expect(service.inviteSeat(actor("owner"), "company-a", {email: " Member@example.com ", role: "admin"})).rejects.toThrow("MEMBERSHIP_EXISTS");
  });
  it("counts duplicate legacy invitations once and revokes the sibling on acceptance", async () => {
    const deps = makeDependencies();
    const service = createSeatService(deps);
    const invite = await service.inviteSeat(actor("owner"), "company-a", {email: "member@example.com"});
    const sibling = await deps.insertInvitation({...invite, invitedEmail: " Member@example.com ", role: "admin", tokenDigest: "old-digest"});
    await expect(service.inviteSeat(actor("owner"), "company-a", {email: "other@example.com"})).resolves.toHaveProperty("token");
    await service.acceptSeatInvitation(actor("member"), invite.token);
    expect((await deps.getInvitation?.(sibling.id))?.revokedAt).toBeInstanceOf(Date);
  });
  it("normalizes invitation email and rejects an authenticated user with a different email", async () => {
    const service = createSeatService(makeDependencies());
    const invitation = await service.inviteSeat(actor("owner"), "company-a", {email: "  Invitee@Example.COM "});
    expect(invitation.invitedEmail).toBe("invitee@example.com");
    await expect(service.acceptSeatInvitation(actor("other"), invitation.token)).rejects.toThrow("INVITATION_EMAIL_MISMATCH");
  });
  it("accepts an invitee without requiring existing company membership", async () => {
    const deps = makeDependencies({
      getCompany: async (currentActor: Actor) => currentActor.userId === "owner" ? {id: "company-a", seatLimit: 3} : null,
      getCompanyById: async () => ({id: "company-a", seatLimit: 3}),
    });
    const service = createSeatService(deps);
    const invitation = await service.inviteSeat(actor("owner"), "company-a", {email: "member@example.com"});
    await expect(service.acceptSeatInvitation(actor("member"), invitation.token)).resolves.toMatchObject({userId: "member", companyId: "company-a"});
  });
  it("rejects duplicate invitation acceptance", async () => {
    const service = createSeatService(makeDependencies());
    const invitation = await service.inviteSeat(actor("owner"), "company-a", {email: "member@example.com"});
    await expect(service.acceptSeatInvitation(actor("member"), invitation.token)).resolves.toMatchObject({userId: "member"});
    await expect(service.acceptSeatInvitation(actor("member"), invitation.token)).rejects.toThrow("INVITATION_ALREADY_ACCEPTED");
  });
  it("protects the last owner and prevents admins from assigning owners", async () => {
    const deps = makeDependencies({getCompany: async () => ({id: "company-a", seatLimit: 5}), listMembers: async () => [{id: "m-owner", companyId: "company-a", userId: "owner", role: "owner", revokedAt: null}]});
    const service = createSeatService(deps);
    await expect(service.revokeSeat(actor("owner"), "m-owner")).rejects.toThrow("LAST_OWNER_PROTECTION");
    await expect(service.changeSeatRole(actor("owner"), "m-owner", "member")).rejects.toThrow("LAST_OWNER_PROTECTION");
    const adminDeps = makeDependencies({getCompany: async () => ({id: "company-a", seatLimit: 5}), listMembers: async () => [{id: "m-owner", companyId: "company-a", userId: "owner", role: "owner", revokedAt: null}, {id: "m-admin", companyId: "company-a", userId: "admin", role: "admin", revokedAt: null}]});
    await expect(createSeatService(adminDeps).changeSeatRole(actor("admin"), "m-owner", "member")).rejects.toThrow("ROLE_POLICY");
  });
  it("allows owners and admins to manage seats but denies ordinary members", async () => {
    const deps = makeDependencies({getCompany: async () => ({id: "company-a", seatLimit: 5}), listMembers: async () => [{id: "m-owner", companyId: "company-a", userId: "owner", role: "owner", revokedAt: null}, {id: "m-admin", companyId: "company-a", userId: "admin", role: "admin", revokedAt: null}, {id: "m-member", companyId: "company-a", userId: "member", role: "member", revokedAt: null}]});
    await expect(createSeatService(deps).inviteSeat(actor("member"), "company-a", {email: "new@example.com"})).rejects.toThrow("FORBIDDEN");
    await expect(createSeatService(deps).inviteSeat(actor("admin"), "company-a", {email: "new@example.com"})).resolves.toBeTruthy();
  });
  it("returns the existing pending invitation on duplicate submission", async () => {
    const deps = makeDependencies({getCompany: async () => ({id: "company-a", seatLimit: 5})});
    const service = createSeatService(deps);
    const first = await service.inviteSeat(actor("owner"), "company-a", {email: "same@example.com"});
    const second = await service.inviteSeat(actor("owner"), "company-a", {email: " same@example.com "});
    expect(second.id).toBe(first.id);
    expect(second.token).toBe("");
  });
  it("does not reserve another seat or replace a pending invitation when only the requested role changes", async () => {
    const service = createSeatService(makeDependencies());
    const first = await service.inviteSeat(actor("owner"), "company-a", {email: "same@example.com", role: "member"});
    const second = await service.inviteSeat(actor("owner"), "company-a", {email: "SAME@example.com", role: "admin"});
    expect(second.id).toBe(first.id);
    expect(second.role).toBe("member");
    expect(second.token).toBe("");
  });
  it("rejects a new invitation for an existing active company member", async () => {
    const service = createSeatService(makeDependencies({hasMemberEmail: async () => true}));
    await expect(service.inviteSeat(actor("owner"), "company-a", {email: "owner@example.com"})).rejects.toThrow("MEMBERSHIP_EXISTS");
  });
  it("rechecks the target role inside the transaction before an admin mutation", async () => {
    let reads = 0;
    const deps = makeDependencies({
      getCompany: async () => ({id: "company-a", seatLimit: 5}),
      listMembers: async () => [{id: "m-owner", companyId: "company-a", userId: "owner", role: "owner", revokedAt: null}, {id: "m-admin", companyId: "company-a", userId: "admin", role: "admin", revokedAt: null}, {id: "m-target", companyId: "company-a", userId: "member", role: "member", revokedAt: null}],
      getMember: async () => { reads += 1; return {id: "m-target", companyId: "company-a", userId: "member", role: reads === 1 ? "member" : "owner", revokedAt: null}; },
    });
    await expect(createSeatService(deps).changeSeatRole(actor("admin"), "m-target", "member")).rejects.toThrow("ROLE_POLICY");
  });
  it("revokes a pending invitation without changing capacity rows", async () => {
    const deps = makeDependencies({getCompany: async () => ({id: "company-a", seatLimit: 5})}) as SeatServiceDependencies & {getInvitation: NonNullable<SeatServiceDependencies["getInvitation"]>; updateInvitation: NonNullable<SeatServiceDependencies["updateInvitation"]>};
    const service = createSeatService(deps);
    const invitation = await service.inviteSeat(actor("owner"), "company-a", {email: "cancel@example.com"});
    await expect(service.revokeInvitation(actor("owner"), invitation.id)).resolves.toBeUndefined();
  });
  it("ensures a profile row before accepting a first-time invitee", async () => {
    let ensured = 0;
    const deps = makeDependencies({
      getCompanyById: async () => ({id: "company-a", seatLimit: 3}),
      getProfileByUserId: async () => null,
      getUserEmail: async (currentActor: Actor) => currentActor.userId === "member" ? "member@example.com" : "owner@example.com",
      ensureProfile: async () => { ensured += 1; },
    });
    const service = createSeatService(deps);
    const invitation = await service.inviteSeat(actor("owner"), "company-a", {email: "member@example.com"});
    await service.acceptSeatInvitation(actor("member"), invitation.token);
    expect(ensured).toBe(1);
  });
});
