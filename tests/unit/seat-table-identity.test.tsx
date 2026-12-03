import {render, screen, within} from "@testing-library/react";
import {expect, it} from "vitest";
import {SeatTable} from "@/components/portal/seat-table";

it("identifies the colleague next to the seat manager's actions", () => {
  const member = {id: "seat-1", companyId: "company-1", userId: "profile-1", role: "member" as const, joinedAt: new Date(), revokedAt: null, displayName: "Ada Chan", email: "ada@example.test"};
  const labels = {members: "Members", pending: "Pending", member: "Member", email: "Email", role: "Role", revoke: "Revoke", changeRole: "Change role", owner: "Owner", admin: "Admin", noPending: "No pending invitations", inviteRevoke: "Revoke invitation"};
  render(<SeatTable members={[member]} invitations={[]} labels={labels} canManage locale="en" changeRoleAction={async () => {}} revokeAction={async () => {}} />);
  const row = screen.getByRole("row", {name: /Ada Chan/});
  expect(within(row).getByText(member.email)).toBeVisible();
  expect(within(row).getByRole("button", {name: /Revoke/})).toBeVisible();
  expect(screen.queryByText(member.userId)).toBeNull();
});
