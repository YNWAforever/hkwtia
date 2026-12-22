import {act, cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react";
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

  it("ticks an action immediately while saving and rolls back when the server refuses", async () => {
    let resolveUpdate: (value: {status: "rejected"; code: "forbidden"}) => void = () => {};
    mocks.setMemberOutcomeActionStatus.mockImplementationOnce(() => new Promise((resolve) => {resolveUpdate = resolve;}));
    render(<ul><OutcomeCard labels={labels} outcome={outcome} /></ul>);
    const action = screen.getByLabelText("Set an away message");
    expect(action).not.toBeChecked();

    fireEvent.click(action);
    expect(action).toBeChecked();
    expect(screen.getByText(labels.updating)).toBeTruthy();

    await act(async () => resolveUpdate({status: "rejected", code: "forbidden"}));
    await waitFor(() => expect(action).not.toBeChecked());
    expect(screen.getByText(labels.updateFailed)).toBeTruthy();
    expect(screen.queryByText(labels.updating)).toBeNull();
  });

  it("keeps the optimistic tick through refresh until the confirmed outcome arrives", async () => {
    let resolveUpdate: (value: {status: "updated"; outcome: MemberOutcome}) => void = () => {};
    mocks.setMemberOutcomeActionStatus.mockImplementationOnce(() => new Promise((resolve) => {resolveUpdate = resolve;}));
    const updated: MemberOutcome = {
      ...outcome,
      version: 4,
      status: "completed",
      actions: outcome.actions.map((action) => ({...action, status: "done"})),
    };
    const {rerender} = render(<ul><OutcomeCard labels={labels} outcome={outcome} /></ul>);
    const action = screen.getByLabelText("Set an away message");
    fireEvent.click(action);
    expect(action).toBeChecked();

    await act(async () => resolveUpdate({status: "updated", outcome: updated}));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(action).toBeChecked();

    rerender(<ul><OutcomeCard labels={labels} outcome={updated} /></ul>);
    await waitFor(() => expect(screen.queryByText(labels.updating)).toBeNull());
    expect(action).toBeChecked();
  });

  it("uses the confirmed server version for another tick before refreshed props arrive", async () => {
    const updated: MemberOutcome = {
      ...outcome,
      version: 4,
      status: "completed",
      actions: outcome.actions.map((action) => ({...action, status: "done"})),
    };
    const reverted: MemberOutcome = {
      ...updated,
      version: 5,
      status: "in_progress",
      actions: updated.actions.map((action) => action.id === "a1" ? {...action, status: "todo"} : action),
    };
    mocks.setMemberOutcomeActionStatus
      .mockResolvedValueOnce({status: "updated", outcome: updated})
      .mockResolvedValueOnce({status: "updated", outcome: reverted});
    render(<ul><OutcomeCard labels={labels} outcome={outcome} /></ul>);
    const action = screen.getByLabelText("Set an away message");

    fireEvent.click(action);
    await waitFor(() => expect(action).toBeChecked());
    expect(screen.getByText(labels.status.completed)).toBeTruthy();

    fireEvent.click(action);
    await waitFor(() => expect(action).not.toBeChecked());
    expect(screen.getByText(labels.status.in_progress)).toBeTruthy();
    expect(mocks.setMemberOutcomeActionStatus).toHaveBeenNthCalledWith(1, {
      outcomeId: outcome.id,
      actionId: "a1",
      status: "done",
      expectedVersion: 3,
    });
    expect(mocks.setMemberOutcomeActionStatus).toHaveBeenNthCalledWith(2, {
      outcomeId: outcome.id,
      actionId: "a1",
      status: "todo",
      expectedVersion: 4,
    });
  });
});
