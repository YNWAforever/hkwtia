import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import en from "@/messages/en.json";
import zh from "@/messages/zh-HK.json";

const mocks = vi.hoisted(() => ({
  saveMemberOutcome: vi.fn(),
  setMemberOutcomeActionStatus: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/app/actions/member-outcomes", () => ({
  saveMemberOutcome: mocks.saveMemberOutcome,
  setMemberOutcomeActionStatus: mocks.setMemberOutcomeActionStatus,
}));
vi.mock("next/navigation", () => ({useRouter: () => ({refresh: mocks.refresh})}));

import {OutcomeCard, OutcomeCreateForm} from "@/components/portal/member-outcomes";
import type {MemberOutcomeLabels} from "@/lib/member-outcomes/labels";
import type {MemberOutcome} from "@/lib/member-outcomes/types";

const labels = (en as unknown as {MemberOutcomes: MemberOutcomeLabels}).MemberOutcomes;
const REQUEST = "33333333-3333-4333-8333-333333333333";
const outcome: MemberOutcome = {
  id: "22222222-2222-4222-8222-222222222222",
  scope: {kind: "personal"},
  createdBy: "profile-a",
  title: "Answer enquiries faster",
  brief: "",
  actions: [
    {id: "a1", title: "Set an away message", doneWhen: "Weekend messages get an instant reply", status: "todo"},
    {id: "a2", title: "List common questions", doneWhen: "A shared list exists", owner: "Ops lead", status: "done"},
  ],
  assumptions: [],
  status: "in_progress",
  version: 3,
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function fillPlan() {
  fireEvent.change(screen.getByLabelText(labels.form.title), {target: {value: "Answer enquiries faster"}});
  fireEvent.change(screen.getByLabelText(labels.form.actionTitle), {target: {value: "Set an away message"}});
  fireEvent.change(screen.getByLabelText(labels.form.actionDoneWhen), {target: {value: "Weekend messages get an instant reply"}});
}

describe("portal outcomes", () => {
  it("keep label parity across locales", () => {
    const keys = (value: unknown, prefix = ""): string[] => typeof value === "object" && value !== null
      ? Object.entries(value).flatMap(([key, item]) => keys(item, `${prefix}${key}.`))
      : [prefix];
    const zhLabels = (zh as unknown as {MemberOutcomes: MemberOutcomeLabels}).MemberOutcomes;
    expect(keys(zhLabels).sort()).toEqual(keys(labels).sort());
  });

  it("refuse an incomplete plan without calling the server", async () => {
    render(<OutcomeCreateForm labels={labels} requestId={REQUEST} />);
    fireEvent.change(screen.getByLabelText(labels.form.title), {target: {value: "Only a title"}});
    fireEvent.click(screen.getByRole("button", {name: labels.form.save}));
    await screen.findByText(labels.form.invalid);
    expect(mocks.saveMemberOutcome).not.toHaveBeenCalled();
  });

  it("send the same request id when a failed save is retried, and cap actions at three", async () => {
    mocks.saveMemberOutcome.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({status: "saved", outcome});
    render(<OutcomeCreateForm labels={labels} requestId={REQUEST} />);
    fireEvent.click(screen.getByRole("button", {name: labels.form.addAction}));
    fireEvent.click(screen.getByRole("button", {name: labels.form.addAction}));
    expect(screen.queryByRole("button", {name: labels.form.addAction})).toBeNull();
    for (const button of screen.getAllByRole("button", {name: labels.form.removeAction}).slice(1)) fireEvent.click(button);
    // The last action cannot be removed: a plan needs at least one.
    expect(screen.queryByRole("button", {name: labels.form.removeAction})).toBeNull();
    fillPlan();
    fireEvent.click(screen.getByRole("button", {name: labels.form.save}));
    await screen.findByText(labels.form.failed);
    fireEvent.click(screen.getByRole("button", {name: labels.form.save}));
    await screen.findByText(labels.form.saved);
    expect(mocks.saveMemberOutcome).toHaveBeenCalledTimes(2);
    for (const [input] of mocks.saveMemberOutcome.mock.calls) {
      expect(input).toEqual({
        requestId: REQUEST,
        draft: {title: "Answer enquiries faster", brief: "", actions: [{title: "Set an away message", doneWhen: "Weekend messages get an instant reply"}], assumptions: []},
      });
    }
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("tick an action against the version shown, and explain a stale version", async () => {
    mocks.setMemberOutcomeActionStatus.mockResolvedValueOnce({status: "rejected", code: "stale_version"});
    render(<ul><OutcomeCard labels={labels} outcome={outcome} /></ul>);
    expect(screen.getByText(labels.status.in_progress)).toBeTruthy();
    expect(screen.getByText(/Owner: Ops lead/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Set an away message"));
    await screen.findByText(labels.staleVersion);
    expect(mocks.setMemberOutcomeActionStatus).toHaveBeenCalledWith({outcomeId: outcome.id, actionId: "a1", status: "done", expectedVersion: 3});
    expect(mocks.refresh).toHaveBeenCalled();
  });
});
