import type {MemberActionHandler, MemberCommitActor} from "@/lib/member-actions/service";
import {
  supplementResponsePayloadSchema,
  supportRequestPayloadSchema,
  type SupportTopic,
} from "@/lib/member-actions/types";
import type {SupplementResult} from "@/lib/membership/supplement-service";
import {canonicalHttpsUrl} from "@/lib/security/https-url";

/**
 * Handlers adapt an existing service to the intent contract. They add no new
 * business rule of their own: the supplement handler defers every decision to
 * the supplement service, and the support handler only files a staff task.
 */

type OwnedRequest = Readonly<{
  requestId: string;
  applicationId: string;
  version: number;
  status: string;
  items: readonly Readonly<{itemId: string; label: string; required: boolean}>[];
}>;

type SupplementPorts = Readonly<{
  enabled: () => boolean;
  readOwnedRequest: (profileId: string, requestId: string) => Promise<OwnedRequest | null>;
  respond: (actor: MemberCommitActor, input: unknown) => Promise<SupplementResult>;
  receipt: (actor: MemberCommitActor, operationRequestId: string) => Promise<Extract<SupplementResult, {status: "saved"}> | null>;
}>;

function supplementReference(result: Extract<SupplementResult, {status: "saved"}>) {
  return {type: "supplement_response" as const, id: result.reference.responseId ?? result.reference.requestId};
}

export function createSupplementResponseHandler(ports: SupplementPorts): MemberActionHandler {
  return {
    kind: "supplement_response",
    scopes: ["personal"],
    available: ports.enabled,
    async prepare(preparer, _scope, raw) {
      const parsed = supplementResponsePayloadSchema.safeParse(raw);
      if (!parsed.success) return {ok: false, code: "invalid_input"};
      const request = await ports.readOwnedRequest(preparer.profileId, parsed.data.requestId);
      // Someone else's request reads exactly like a missing one.
      if (!request) return {ok: false, code: "not_found"};
      if (request.status !== "published") return {ok: false, code: "invalid_state"};
      const answers = parsed.data.answers;
      if (new Set(answers.map((answer) => answer.itemId)).size !== answers.length) return {ok: false, code: "invalid_input"};
      const items = new Map(request.items.map((item) => [item.itemId, item]));
      if (answers.some((answer) => !items.has(answer.itemId))) return {ok: false, code: "invalid_input"};
      const answered = (itemId: string) => answers.some((answer) => answer.itemId === itemId && (answer.text.length > 0 || answer.url));
      if (request.items.some((item) => item.required && !answered(item.itemId))) return {ok: false, code: "invalid_input"};
      try {
        for (const answer of answers) if (answer.url) canonicalHttpsUrl(answer.url, {allowQuery: true});
      } catch {
        return {ok: false, code: "invalid_input"};
      }
      return {
        ok: true,
        target: {
          targetId: request.requestId,
          sourceVersion: request.version,
          payload: {requestId: request.requestId, answers},
          preview: {
            kind: "supplement_response",
            applicationId: request.applicationId,
            answers: answers.map((answer) => ({
              itemId: answer.itemId,
              label: items.get(answer.itemId)!.label,
              text: answer.text,
              ...(answer.url ? {url: answer.url} : {}),
            })),
          },
        },
      };
    },
    async execute(actor, intent, requestId) {
      const payload = supplementResponsePayloadSchema.parse(intent.payload);
      // operationRequestId = requestId makes the supplement service's own
      // receipt the idempotency key, so a retry returns the first response.
      const result = await ports.respond(actor, {
        requestId: payload.requestId,
        expectedVersion: intent.sourceVersion,
        operationRequestId: requestId,
        answers: payload.answers,
      });
      switch (result.status) {
        case "saved": return {ok: true, reference: supplementReference(result)};
        case "unknown": return {ok: "unknown"};
        case "forbidden": return {ok: false, code: "forbidden"};
        case "validation": return {ok: false, code: "invalid_input"};
        case "conflict": return {ok: false, code: result.reason === "stale_version" ? "stale_version" : "invalid_state"};
      }
    },
    async recover(actor, _intent, requestId) {
      const receipt = await ports.receipt(actor, requestId);
      return receipt ? supplementReference(receipt) : null;
    },
  };
}

type SupportPorts = Readonly<{
  enabled: () => boolean;
  hasOpen: (profileId: string, topic: SupportTopic) => Promise<boolean>;
  createOnce: (input: Readonly<{intentId: string; profileId: string; topic: SupportTopic; message: string}>) => Promise<string>;
  findForIntent: (intentId: string, profileId: string) => Promise<string | null>;
}>;

export function createSupportRequestHandler(ports: SupportPorts): MemberActionHandler {
  return {
    kind: "support_request",
    scopes: ["personal"],
    available: ports.enabled,
    async prepare(preparer, _scope, raw) {
      const parsed = supportRequestPayloadSchema.safeParse(raw);
      if (!parsed.success) return {ok: false, code: "invalid_input"};
      // One open request per topic. A model that retries, or a member who
      // clicks twice across two chats, must not stack copies in the staff queue.
      if (await ports.hasOpen(preparer.profileId, parsed.data.topic)) return {ok: false, code: "duplicate_open_request"};
      return {
        ok: true,
        target: {
          targetId: null,
          sourceVersion: null,
          payload: parsed.data,
          preview: {kind: "support_request", topic: parsed.data.topic, message: parsed.data.message},
        },
      };
    },
    async execute(actor, intent) {
      const payload = supportRequestPayloadSchema.parse(intent.payload);
      const id = await ports.createOnce({intentId: intent.id, profileId: actor.profileId, ...payload});
      return {ok: true, reference: {type: "support_request", id}};
    },
    async recover(actor, intent) {
      const id = await ports.findForIntent(intent.id, actor.profileId);
      return id ? {type: "support_request", id} : null;
    },
  };
}
