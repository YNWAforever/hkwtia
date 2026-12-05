import {render, screen, within} from "@testing-library/react";
import {expect, it} from "vitest";
import {SeatTable} from "@/components/portal/seat-table";
import {seatActionErrorKeys} from "@/lib/portal/seat-action-state";

it("identifies the colleague next to the seat manager's actions", () => {
  const member = {id: "seat-1", companyId: "company-1", userId: "profile-1", role: "member" as const, joinedAt: new Date(), revokedAt: null, displayName: "Ada Chan", email: "ada@example.test"};
  const labels = {
    members: "Members", pending: "Pending", member: "Member", email: "Email", role: "Role", revoke: "Revoke", changeRole: "Change role", owner: "Owner",
    admin: "Admin", noPending: "No pending invitations", inviteRevoke: "Revoke invitation", actions: "Actions", details: "Details", unknownName: "Unknown",
    revokeConfirm: "Remove {member}?", invitationConfirm: "Cancel {email}?",
  };
  const feedback = {pending: "Working", success: "Done", errors: Object.fromEntries(seatActionErrorKeys.map((key) => [key, key])) as Record<typeof seatActionErrorKeys[number], string>};
  const action = async () => ({status: "success"} as const);
  render(<SeatTable members={[member]} invitations={[]} labels={labels} feedback={feedback} canManage locale="en" changeRoleAction={action} revokeAction={action} />);
  const row = screen.getByRole("row", {name: /Ada Chan/});
  expect(within(row).getByText(member.email)).toBeVisible();
  expect(within(row).getByRole("button", {name: /^Revoke$/})).toBeVisible();
  // The internal profile id stays folded under "Details" rather than beside the name.
  expect(within(row).getByText(member.userId)).not.toBeVisible();
});
