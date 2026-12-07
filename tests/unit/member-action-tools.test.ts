import {describe, expect, it, vi} from "vitest";

import type {ConciergeAgentActor} from "@/lib/auth/agent-actor";
import {PILOT_MEMBER_ACTION_TOOL_NAMES, type ConciergeMemberActionPort} from "@/lib/ai/tools/member-actions";
import {APPROVED_CONCIERGE_TOOL_NAMES, createConciergeTools, type ConciergeToolRepositories} from "@/lib/ai/tools/registry";
import type {MemberActionCard} from "@/lib/member-actions/types";

const actor: ConciergeAgentActor = {
  kind: "agent",
  agent: "concierge",
  runId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
  profileId: "member-profile",
  trigger: "web",
};
const REQUEST_ID = "33333333-3333-4333-8333-333333333333";

const card: MemberActionCard = {
  intentId: "44444444-4444-4444-8444-444444444444",
  kind: "support_request",
  scope: {kind: "personal"},
  payloadHash: "b".repeat(64),
  expiresAt: "2026-12-07T10:10:00.000Z",
  preview: {kind: "support_request", topic: "billing", message: "Card declined"},
};

function build(options: {actor?: ConciergeAgentActor; port?: Partial<ConciergeMemberActionPort> | null} = {}) {
  const port: ConciergeMemberActionPort = {
    prepare: vi.fn(async () => ({status: "prepared" as const, card})),
    openSupplements: vi.fn(async () => []),
    onPrepared: vi.fn(),
    ...options.port,
  };
  const tools = createConciergeTools({
    actor: options.actor ?? actor,
    locale: "en",
    repositories: {} as ConciergeToolRepositories,
    embedding: {dimensions: 1536, embed: vi.fn(async () => [])},
    appOrigin: "https://www.hkwtia.org",
    audit: vi.fn(async () => undefined),
    ...(options.port === null ? {} : {memberActions: port}),
  });
  return {tools, port};
}

async function run(tool: ReturnType<typeof createConciergeTools>[string] | undefined, input: unknown) {
  if (!tool) throw new Error("tool missing");
  return tool.execute(input, {toolCallId: "call-1", messages: []} as never);
}

describe("R3 concierge member-action tools", () => {
  it("are absent unless the pilot port is supplied for a signed-in web turn", () => {
    expect(Object.keys(build({port: null}).tools)).toEqual([...APPROVED_CONCIERGE_TOOL_NAMES]);
    expect(Object.keys(build({actor: {...actor, profileId: null}}).tools)).toEqual([...APPROVED_CONCIERGE_TOOL_NAMES]);
    expect(Object.keys(build({actor: {...actor, trigger: "whatsapp"}}).tools)).toEqual([...APPROVED_CONCIERGE_TOOL_NAMES]);
    expect(Object.keys(build().tools)).toEqual([...APPROVED_CONCIERGE_TOOL_NAMES, ...PILOT_MEMBER_ACTION_TOOL_NAMES]);
  });

  it("no tool can confirm, commit, send, charge or change a role", () => {
    const names = Object.keys(build().tools).join(" ");
    expect(names).not.toMatch(/confirm|commit|submit_|send|charge|refund|activate|role/);
  });

  it("prepare tells the model nothing was saved and hands the card to the turn", async () => {
    const {tools, port} = build();
    const result = await run(tools.prepare_support_request, {topic: "billing", message: "Card declined"});
    expect(port.prepare).toHaveBeenCalledWith({kind: "support_request", payload: {topic: "billing", message: "Card declined"}});
    expect(port.onPrepared).toHaveBeenCalledWith(card);
    expect(result.value).toEqual([{code: "preview_ready", intentId: card.intentId, saved: false, requiresMemberConfirmation: true}]);
  });

  it("maps a nullable link to an absent one before preparing a supplement reply", async () => {
    const {tools, port} = build();
    await run(tools.prepare_supplement_response, {
      requestId: REQUEST_ID,
      answers: [{itemId: "br", text: "BR 123", url: null}, {itemId: "site", text: "", url: "https://example.com/br.pdf"}],
    });
    expect(port.prepare).toHaveBeenCalledWith({
      kind: "supplement_response",
      payload: {requestId: REQUEST_ID, answers: [{itemId: "br", text: "BR 123"}, {itemId: "site", text: "", url: "https://example.com/br.pdf"}]},
    });
  });

  it("prepares an outcome plan of at most three actions, dropping null owners and dates", async () => {
    const {tools, port} = build();
    await run(tools.prepare_outcome_plan, {
      title: "Answer enquiries faster",
      brief: "Weekend enquiries go unanswered.",
      actions: [
        {title: "Set an away message", doneWhen: "Weekend messages get an instant reply", owner: null, dueOn: "2026-12-14"},
        {title: "List common questions", doneWhen: "A shared list exists", owner: "Ops lead", dueOn: null},
      ],
      assumptions: [],
    });
    expect(port.prepare).toHaveBeenCalledWith({
      kind: "save_outcome",
      payload: {
        title: "Answer enquiries faster",
        brief: "Weekend enquiries go unanswered.",
        actions: [
          {title: "Set an away message", doneWhen: "Weekend messages get an instant reply", dueOn: "2026-12-14"},
          {title: "List common questions", doneWhen: "A shared list exists", owner: "Ops lead"},
        ],
        assumptions: [],
      },
    });
    const action = {title: "x", doneWhen: "y", owner: null, dueOn: null};
    await expect(run(tools.prepare_outcome_plan, {title: "t", brief: "", actions: [action, action, action, action], assumptions: []})).rejects.toThrow();
    await expect(run(tools.prepare_outcome_plan, {title: "t", brief: "", actions: [action], assumptions: [], status: "completed"})).rejects.toThrow();
    expect(port.prepare).toHaveBeenCalledTimes(1);
  });

  it("surfaces a rejection as a code and emits no card", async () => {
    const {tools, port} = build({port: {prepare: vi.fn(async () => ({status: "rejected" as const, code: "duplicate_open_request" as const}))}});
    const result = await run(tools.prepare_support_request, {topic: "billing", message: "Again"});
    expect(result.value).toEqual([{code: "duplicate_open_request"}]);
    expect(port.onPrepared).not.toHaveBeenCalled();
  });

  it("refuses free-form kinds at the schema, before any prepare", async () => {
    const {tools, port} = build();
    await expect(run(tools.prepare_support_request, {topic: "refund", message: "x"})).rejects.toThrow();
    await expect(run(tools.prepare_support_request, {topic: "billing", message: "x", kind: "charge"})).rejects.toThrow();
    expect(port.prepare).not.toHaveBeenCalled();
  });
});
