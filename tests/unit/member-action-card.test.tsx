import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import en from "@/messages/en.json";
import zh from "@/messages/zh-HK.json";

const actions = vi.hoisted(() => ({
  confirmMemberAction: vi.fn(),
  cancelMemberAction: vi.fn(),
  readMemberActionReceipt: vi.fn(),
}));
vi.mock("@/app/actions/member-actions", () => actions);

import {MemberActionCardView, parseMemberActionCards} from "@/components/ai/member-action-card";
import type {MemberActionCardLabels} from "@/lib/member-actions/labels";
import type {MemberActionCard} from "@/lib/member-actions/types";

const labels = (en as unknown as {MemberActions: MemberActionCardLabels}).MemberActions;
const INTENT = "44444444-4444-4444-8444-444444444444";
const APPLICATION = "55555555-5555-4555-8555-555555555555";

const support: MemberActionCard = {
  intentId: INTENT,
  kind: "support_request",
  scope: {kind: "personal"},
  payloadHash: "c".repeat(64),
  expiresAt: "2026-12-07T10:10:00.000Z",
  preview: {kind: "support_request", topic: "billing", message: "Card declined"},
};
const supplement: MemberActionCard = {
  ...support,
  kind: "supplement_response",
  preview: {kind: "supplement_response", applicationId: APPLICATION, answers: [{itemId: "br", label: "Business registration", text: "", url: "https://example.com/br.pdf"}]},
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function view(card: MemberActionCard, currentCompanyId = () => "") {
  return render(<MemberActionCardView card={card} labels={labels} locale="en" contextCompanyId="" currentCompanyId={currentCompanyId} />);
}

describe("member action cards", () => {
  it("keep label parity across locales", () => {
    const keys = (value: unknown, prefix = ""): string[] => typeof value === "object" && value !== null
      ? Object.entries(value).flatMap(([key, item]) => keys(item, `${prefix}${key}.`))
      : [prefix];
    const zhLabels = (zh as unknown as {MemberActions: MemberActionCardLabels}).MemberActions;
    expect(keys(zhLabels).sort()).toEqual(keys(labels).sort());
  });

  it("parse only cards that match the contract exactly", () => {
    expect(parseMemberActionCards([support, supplement])).toEqual([support, supplement]);
    expect(parseMemberActionCards([
      {...support, intentId: "not-a-uuid"},
      {...support, kind: "charge"},
      {...support, preview: {...supplement.preview}},
      {...support, payloadHash: "zz"},
      {...support, preview: {kind: "support_request", topic: "refund", message: "x"}},
      {...support, scope: {kind: "company", companyId: "nope"}},
      "<script>",
      null,
    ])).toEqual([]);
    expect(parseMemberActionCards([support, support, support, support])).toHaveLength(3);
    expect(parseMemberActionCards({0: support})).toEqual([]);
  });

  it("say nothing has been sent, and show a link as text rather than a link", () => {
    view(supplement);
    expect(screen.getByText(labels.notSentYet)).toBeTruthy();
    expect(screen.getByText("Link: https://example.com/br.pdf")).toBeTruthy();
    expect(document.querySelector('a[href="https://example.com/br.pdf"]')).toBeNull();
  });

  it("reuse one request id when a lost response is retried, then recover the receipt", async () => {
    actions.confirmMemberAction.mockRejectedValueOnce(new Error("network"));
    actions.readMemberActionReceipt.mockResolvedValueOnce({
      status: "committed",
      receipt: {intentId: INTENT, operationId: "op", kind: "supplement_response", committedAt: "2026-12-07T10:01:00.000Z", reference: {type: "supplement_response", id: "abcdef12-0000-4000-8000-000000000000"}},
    });
    view(supplement);
    fireEvent.click(screen.getByRole("button", {name: labels.confirm}));
    await screen.findByText(labels.unknown);
    expect(screen.queryByRole("button", {name: labels.confirm})).toBeNull();
    fireEvent.click(screen.getByRole("button", {name: labels.checkStatus}));
    await screen.findByText(labels.committed.replace("{reference}", "ABCDEF12"));
    expect(screen.getByRole("link", {name: labels.viewApplication}).getAttribute("href")).toBe(`/portal/applications/${APPLICATION}`);
    expect(actions.confirmMemberAction).toHaveBeenCalledTimes(1);
    const sent = actions.confirmMemberAction.mock.calls[0]![0];
    expect(sent).toEqual({intentId: INTENT, expectedPayloadHash: "c".repeat(64), requestId: expect.stringMatching(/^[0-9a-f-]{36}$/)});
  });

  it("retry an unknown confirm with the same request id, so a transient failure is not a dead end", async () => {
    actions.confirmMemberAction
      .mockResolvedValueOnce({status: "unknown", intentId: INTENT})
      .mockResolvedValueOnce({
        status: "committed",
        receipt: {intentId: INTENT, operationId: "op", kind: "support_request", committedAt: "2026-12-07T10:01:00.000Z", reference: {type: "support_request", id: "abcdef12-0000-4000-8000-000000000000"}},
      });
    view(support);
    fireEvent.click(screen.getByRole("button", {name: labels.confirm}));
    await screen.findByText(labels.unknown);
    fireEvent.click(screen.getByRole("button", {name: labels.retry}));
    await screen.findByText(labels.committed.replace("{reference}", "ABCDEF12"));
    expect(actions.confirmMemberAction).toHaveBeenCalledTimes(2);
    const [[first], [second]] = actions.confirmMemberAction.mock.calls as [[{requestId: string}], [{requestId: string}]];
    expect(second.requestId).toBe(first.requestId);
  });

  it("show every field of a plan before it is saved, assumptions included", () => {
    const plan: MemberActionCard = {
      ...support,
      kind: "save_outcome",
      preview: {
        kind: "save_outcome",
        title: "Answer enquiries faster",
        brief: "Weekend enquiries go unanswered.",
        actions: [{title: "Set an away message", doneWhen: "Instant weekend reply", owner: "Ops lead", dueOn: "2026-12-14"}],
        assumptions: ["Weekend volume is about 40 messages"],
      },
    };
    expect(parseMemberActionCards([plan])).toEqual([plan]);
    // A plan preview that omits its assumptions is not a valid card.
    const {assumptions, ...withoutAssumptions} = plan.preview as Extract<MemberActionCard["preview"], {kind: "save_outcome"}>;
    void assumptions;
    expect(parseMemberActionCards([{...plan, preview: withoutAssumptions}])).toEqual([]);
    view(plan);
    for (const text of [
      "Weekend enquiries go unanswered.",
      labels.actionOwner.replace("{name}", "Ops lead"),
      labels.actionDueOn.replace("{date}", "2026-12-14"),
      labels.outcomeAssumptions,
      "Weekend volume is about 40 messages",
    ]) expect(screen.getByText(text)).toBeTruthy();
  });

  it("refuse to confirm after the member switched company, without calling the server", async () => {
    view(support, () => "66666666-6666-4666-8666-666666666666");
    fireEvent.click(screen.getByRole("button", {name: labels.confirm}));
    await screen.findByText(labels.contextChanged);
    expect(actions.confirmMemberAction).not.toHaveBeenCalled();
  });

  it("show the server's reason when a confirm is refused, and cancel cleanly", async () => {
    actions.confirmMemberAction.mockResolvedValueOnce({status: "rejected", code: "duplicate_open_request"});
    view(support);
    fireEvent.click(screen.getByRole("button", {name: labels.confirm}));
    await screen.findByText(labels.errors.duplicate_open_request);
    cleanup();
    actions.cancelMemberAction.mockResolvedValueOnce({status: "cancelled"});
    view(support);
    fireEvent.click(screen.getByRole("button", {name: labels.cancel}));
    await waitFor(() => expect(screen.getByText(labels.cancelled)).toBeTruthy());
    expect(actions.cancelMemberAction).toHaveBeenCalledWith({intentId: INTENT});
  });
});
