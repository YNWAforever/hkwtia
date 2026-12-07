import {describe, expect, it, vi} from "vitest";

import {createSupplementResponseHandler, createSupportRequestHandler} from "@/lib/member-actions/handlers";
import type {StoredIntent} from "@/lib/member-actions/service";

const MEMBER = {kind: "member" as const, userId: "user-a", profileId: "profile-a"};
const PREPARER = {profileId: "profile-a", origin: "concierge" as const};
const REQUEST_ID = "00000000-0000-4000-8000-000000000001";
const APPLICATION_ID = "00000000-0000-4000-8000-000000000002";
const OP = "00000000-0000-4000-8000-000000000003";
const PERSONAL = {kind: "personal" as const};

const published = {
  requestId: REQUEST_ID,
  applicationId: APPLICATION_ID,
  version: 3,
  status: "published",
  items: [
    {itemId: "br", label: "Business registration", required: true},
    {itemId: "site", label: "Website", required: false},
  ],
};

function supplementPorts(overrides: Partial<Parameters<typeof createSupplementResponseHandler>[0]> = {}) {
  return {
    enabled: () => true,
    readOwnedRequest: vi.fn(async (profileId: string) => (profileId === "profile-a" ? published : null)),
    respond: vi.fn(async () => ({
      status: "saved" as const,
      operationRequestId: OP,
      reference: {applicationId: APPLICATION_ID, requestId: REQUEST_ID, version: 4, responseId: "response-1"},
    })),
    receipt: vi.fn(async () => null),
    ...overrides,
  };
}

function intent(payload: unknown, overrides: Partial<StoredIntent> = {}): StoredIntent {
  return {
    id: "intent-1", profileId: "profile-a", companyId: null, kind: "supplement_response",
    targetId: REQUEST_ID, payload, payloadHash: "h", sourceVersion: 3, origin: "concierge",
    conversationId: null, status: "committing", failureCode: null, expiresAt: new Date(),
    commitRequestId: OP, receipt: null, createdAt: new Date(), ...overrides,
  };
}

describe("supplement_response handler", () => {
  const answers = [{itemId: "br", text: "BR 12345678"}];

  it("previews labelled answers and binds the request version", async () => {
    const handler = createSupplementResponseHandler(supplementPorts());
    const result = await handler.prepare(PREPARER, PERSONAL, {requestId: REQUEST_ID, answers});
    expect(result).toEqual({
      ok: true,
      target: {
        targetId: REQUEST_ID,
        sourceVersion: 3,
        payload: {requestId: REQUEST_ID, answers},
        preview: {kind: "supplement_response", applicationId: APPLICATION_ID, answers: [{itemId: "br", label: "Business registration", text: "BR 12345678"}]},
      },
    });
  });

  it("treats another applicant's request as missing", async () => {
    const handler = createSupplementResponseHandler(supplementPorts());
    await expect(handler.prepare({...PREPARER, profileId: "profile-b"}, PERSONAL, {requestId: REQUEST_ID, answers}))
      .resolves.toEqual({ok: false, code: "not_found"});
  });

  it("refuses requests that are not open, missing required items, unknown items and unsafe links", async () => {
    const closed = createSupplementResponseHandler(supplementPorts({readOwnedRequest: async () => ({...published, status: "responded"})}));
    await expect(closed.prepare(PREPARER, PERSONAL, {requestId: REQUEST_ID, answers})).resolves.toEqual({ok: false, code: "invalid_state"});
    const handler = createSupplementResponseHandler(supplementPorts());
    for (const bad of [
      [{itemId: "site", text: "x"}],
      [{itemId: "br", text: "x"}, {itemId: "nope", text: "y"}],
      [{itemId: "br", text: "x"}, {itemId: "br", text: "y"}],
      [{itemId: "br", text: "", url: "http://example.com/doc"}],
      [{itemId: "br", text: "", url: "javascript:alert(1)"}],
    ]) {
      await expect(handler.prepare(PREPARER, PERSONAL, {requestId: REQUEST_ID, answers: bad})).resolves.toEqual({ok: false, code: "invalid_input"});
    }
  });

  it("commits through the supplement service with the preview's version and request id as its idempotency key", async () => {
    const ports = supplementPorts();
    const handler = createSupplementResponseHandler(ports);
    const result = await handler.execute(MEMBER, intent({requestId: REQUEST_ID, answers}), OP);
    expect(ports.respond).toHaveBeenCalledWith(MEMBER, {requestId: REQUEST_ID, expectedVersion: 3, operationRequestId: OP, answers});
    expect(result).toEqual({ok: true, reference: {type: "supplement_response", id: "response-1"}});
  });

  it("maps the supplement service's outcomes without inventing new ones", async () => {
    const cases = [
      [{status: "conflict", reason: "stale_version"}, {ok: false, code: "stale_version"}],
      [{status: "conflict", reason: "invalid_state"}, {ok: false, code: "invalid_state"}],
      [{status: "unknown", operationRequestId: OP}, {ok: "unknown"}],
      [{status: "forbidden"}, {ok: false, code: "forbidden"}],
      [{status: "validation", reason: "invalid_answers"}, {ok: false, code: "invalid_input"}],
    ] as const;
    for (const [serviceResult, expected] of cases) {
      const handler = createSupplementResponseHandler(supplementPorts({respond: async () => serviceResult}));
      await expect(handler.execute(MEMBER, intent({requestId: REQUEST_ID, answers}), OP)).resolves.toEqual(expected);
    }
  });

  it("recovers a reply that landed before the response was lost", async () => {
    const handler = createSupplementResponseHandler(supplementPorts({
      receipt: async () => ({status: "saved", operationRequestId: OP, reference: {applicationId: APPLICATION_ID, requestId: REQUEST_ID, version: 4, responseId: "response-1"}}),
    }));
    await expect(handler.recover!(MEMBER, intent({}), OP)).resolves.toEqual({type: "supplement_response", id: "response-1"});
  });
});

describe("support_request handler", () => {
  function supportPorts(open = false) {
    return {
      enabled: () => true,
      hasOpen: vi.fn(async () => open),
      createOnce: vi.fn(async () => "task-1"),
      findForIntent: vi.fn(async () => null),
    };
  }

  it("refuses a second open request on the same topic", async () => {
    const handler = createSupportRequestHandler(supportPorts(true));
    await expect(handler.prepare(PREPARER, PERSONAL, {topic: "billing", message: "Card declined"}))
      .resolves.toEqual({ok: false, code: "duplicate_open_request"});
  });

  it("files the task under the confirming member, keyed by the intent", async () => {
    const ports = supportPorts();
    const handler = createSupportRequestHandler(ports);
    const prepared = await handler.prepare(PREPARER, PERSONAL, {topic: "billing", message: "Card declined"});
    expect(prepared).toMatchObject({ok: true, target: {preview: {kind: "support_request", topic: "billing", message: "Card declined"}}});
    await expect(handler.execute(MEMBER, intent({topic: "billing", message: "Card declined"}, {kind: "support_request"}), OP))
      .resolves.toEqual({ok: true, reference: {type: "support_request", id: "task-1"}});
    expect(ports.createOnce).toHaveBeenCalledWith({intentId: "intent-1", profileId: "profile-a", topic: "billing", message: "Card declined"});
  });

  it("rejects free-form topics and empty messages", async () => {
    const handler = createSupportRequestHandler(supportPorts());
    await expect(handler.prepare(PREPARER, PERSONAL, {topic: "refund_me", message: "x"})).resolves.toEqual({ok: false, code: "invalid_input"});
    await expect(handler.prepare(PREPARER, PERSONAL, {topic: "billing", message: "   "})).resolves.toEqual({ok: false, code: "invalid_input"});
  });
});
