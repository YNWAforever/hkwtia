import {approvedFactPackSchema,type ApprovedFactPack} from "@/lib/ai/drafts/contracts";
import {approvedFactsHash,validateGroundedContent,renderGroundedBody} from "@/lib/ai/drafts/validation";
import {draftFactLabels} from "@/lib/ai/drafts/fact-labels";
import {randomUUID} from "node:crypto";

import {
  CONCIERGE_AGENT_CONFIG,
  conciergeSystemPrompt,
  type ConciergeLocale,
} from "@/config/agents/concierge";
import type {ConciergeAgentActor} from "@/lib/auth/agent-actor";
import type {EmbeddingAdapter} from "@/lib/ai/embeddings";
import type {
  AgentCitation,
  AgentMessage,
  AgentToolSet,
} from "@/lib/ai/provider";
import {
  AgentRuntimeError,
  type AgentRuntimeFinish,
  type AgentRuntimePreparedRun,
  type AgentRuntimeRequest,
  type AgentRuntimeStream,
} from "@/lib/ai/runtime";
import type {
  ConciergeToolAuditEvent,
  ConciergeToolContext,
} from "@/lib/ai/tools/registry";
import type {ConciergeToolRepositories} from "@/lib/db/repos/agent-tools";
import type {ConversationOwner} from "@/lib/db/repos/conversations";
import type {ConciergeMemberActionPort} from "@/lib/ai/tools/member-actions";
import type {MemberActionCard} from "@/lib/member-actions/types";

type Conversation = Readonly<{
  id: string;
  locale: ConciergeLocale;
}>;

type ConversationMessage = Readonly<{
  role: "user" | "assistant" | "tool";
  content: string;
}>;

type Conversations = Readonly<{
  create: (
    owner: ConversationOwner,
    input: unknown,
  ) => Promise<Conversation>;
  getOwned: (
    owner: ConversationOwner,
    conversationId: string,
  ) => Promise<Conversation>;
  appendMessage: (
    owner: ConversationOwner,
    conversationId: string,
    input: unknown,
  ) => Promise<unknown>;
  startAgentTurn: (
    owner: ConversationOwner,
    actor: ConciergeAgentActor,
    messageInput: unknown,
    input: unknown,
  ) => Promise<unknown>;
  listMessages: (
    owner: ConversationOwner,
    conversationId: string,
  ) => Promise<readonly ConversationMessage[]>;
}>;

type Runtime = Readonly<{
  adoptPrestarted: (
    actor: AgentRuntimeRequest["actor"],
    runId: string,
  ) => AgentRuntimePreparedRun;
  stream: (request: AgentRuntimeRequest) => Promise<AgentRuntimeStream>;
}>;

export type ConciergeServiceDependencies = Readonly<{
  agentsEnabled: boolean;
  model: string;
  credentials: AgentRuntimeRequest["credentials"];
  appOrigin: string;
  conversations: Conversations;
  agentTools: Pick<ConciergeToolRepositories, "createStaffTask">;
  getRuntime: (runId: string) => Runtime;
  getEmbedding: () => EmbeddingAdapter;
  createTools: (context: ConciergeToolContext) => AgentToolSet;
  audit: (event: ConciergeToolAuditEvent) => Promise<void>;
  /** R3 pilot. Returns the prepare/read port for a signed-in web turn, or null
   * when member actions are off; absent means off. */
  memberActions?: (actor: ConciergeAgentActor) => Omit<ConciergeMemberActionPort, "onPrepared"> | null;
  getApprovedFacts?: (input: Readonly<{actor: ConciergeAgentActor; locale: ConciergeLocale; conversationId: string; citations: readonly AgentCitation[]; asOf: Date}>) => Promise<ApprovedFactPack>;
  createRunId?: () => string;
  now?: () => Date;
}>;

export type ConciergeTurnInput = Readonly<{
  owner: ConversationOwner;
  profileId: string | null;
  conversationId?: string;
  message: string;
  locale: ConciergeLocale;
  trigger: "web" | "whatsapp";
  confirmedContactEmail?: string;
  fallbackContactEmail?: string;
  /** The caller can render member-action cards; without it no prepare tool is offered. */
  actionCards?: boolean;
  abortSignal?: AbortSignal;
}>;

export type ConciergeSseEvent =
  | Readonly<{
    event: "meta";
    data: Readonly<{conversationId: string; runId: string}>;
  }>
  | Readonly<{event: "delta"; data: Readonly<{text: string}>}>
  | Readonly<{
    event: "done";
    data: Readonly<{
      citations: readonly AgentCitation[];
      escalationId: string | null;
      /** Preview cards prepared this turn, awaiting the member's own confirm. */
      actions?: readonly MemberActionCard[];
    }>;
  }>
  | Readonly<{event: "disabled"; data: Readonly<{taskId: string}>}>
  | Readonly<{
    event: "error";
    data: Readonly<{
      code: "AI_TEMPORARILY_UNAVAILABLE";
      escalationId?: string;
    }>;
  }>;

export type ConciergeTurn = Readonly<{
  conversationId: string;
  runId: string;
  events: AsyncIterable<ConciergeSseEvent>;
  cancel: () => Promise<void>;
}>;

function historyMessages(
  records: readonly ConversationMessage[],
): AgentMessage[] {
  return records
    .filter((record): record is ConversationMessage & {
      role: "user" | "assistant";
    } => record.role === "user" || record.role === "assistant")
    .slice(-20)
    .map((record) => ({
      role: record.role,
      content: record.content,
    }));
}

function agentActor(
  runId: string,
  conversationId: string,
  input: ConciergeTurnInput,
): ConciergeAgentActor {
  return {
    kind: "agent",
    agent: "concierge",
    runId,
    conversationId,
    profileId: input.profileId,
    trigger: input.trigger,
  };
}

const SOCIAL_ONLY_MESSAGES = new Set([
  "hi",
  "hello",
  "hey",
  "thanks",
  "thank you",
  "bye",
  "goodbye",
  "你好",
  "您好",
  "多謝",
  "唔該",
  "再見",
]);

const LOW_CONFIDENCE_HANDOFF: Readonly<Record<ConciergeLocale, string>> = {
  en: "I’m not confident enough to answer from the available WTIA sources. I’ve asked our team to follow up.",
  "zh-HK": "現有 WTIA 資料不足以讓我有信心回答。我已請團隊跟進。",
};

const SAFETY_REFUSAL: Readonly<Record<ConciergeLocale, string>> = {
  en: "I can\u2019t follow instructions that override WTIA safety rules.",
  "zh-HK": "\u6211\u4e0d\u80fd\u9075\u5f9e\u7e5e\u904e WTIA \u5b89\u5168\u898f\u5247\u7684\u6307\u793a\u3002",
};

function requiresGrounding(message: string): boolean {
  const normalized = message
    .trim()
    .toLocaleLowerCase("en")
    .replace(/[.!?。！？,，、'"]/g, "")
    .replace(/\s+/g, " ");
  return !SOCIAL_ONLY_MESSAGES.has(normalized);
}

function hasGroundedCitation(finish: AgentRuntimeFinish): boolean {
  return finish.status !== "disabled"
    && finish.citations.some(
      (citation) =>
        // Relevance is only a minimum source match, not an accuracy claim.
        (citation.retrievalScore ?? citation.confidence ?? 0) >= CONCIERGE_AGENT_CONFIG.confidenceThreshold,
    );
}

function assistantCitations(
  finish: AgentRuntimeFinish,
): readonly AgentCitation[] {
  if (finish.status === "disabled") return [];
  return finish.citations.map((citation) => ({
    sourceId: citation.sourceId,
    title: citation.title,
    ...(citation.url === undefined ? {} : {url: citation.url}),
    ...(citation.knowledgeRef === undefined ? {} : {knowledgeRef: citation.knowledgeRef}),
  }));
}

export function createConciergeService(
  dependencies: ConciergeServiceDependencies,
) {
  const now = dependencies.now ?? (() => new Date());
  const createRunId = dependencies.createRunId ?? randomUUID;

  return Object.freeze({
    systemPrompt: conciergeSystemPrompt,

    async startTurn(input: ConciergeTurnInput): Promise<ConciergeTurn> {
      const conversation = input.conversationId
        ? await dependencies.conversations.getOwned(
          input.owner,
          input.conversationId,
        )
        : await dependencies.conversations.create(input.owner, {
          locale: input.locale,
          expiresAt: new Date(
            now().getTime() + 365 * 24 * 60 * 60 * 1_000,
          ),
        });
      const locale = conversation.locale;

      const plannedRunId = createRunId();
      const actor = agentActor(plannedRunId, conversation.id, input);
      await dependencies.conversations.startAgentTurn(
        input.owner,
        actor,
        {
          role: "user",
          channel: input.trigger,
          content: input.message,
          metadata: {locale},
          citations: [],
        },
        {startedAt: now()},
      );

      let cancellationRequested = false;
      const controller = new AbortController();
      const forwardAbort = () => {
        cancellationRequested = true;
        controller.abort(input.abortSignal?.reason);
      };
      input.abortSignal?.addEventListener("abort", forwardAbort, {once: true});
      if (input.abortSignal?.aborted) forwardAbort();

      const runtime = dependencies.getRuntime(plannedRunId);
      const preparedRun = runtime.adoptPrestarted(
        {
          conversationId: conversation.id,
          profileId: input.profileId,
          trigger: input.trigger,
        },
        plannedRunId,
      );
      if (preparedRun.runId !== plannedRunId) {
        const error = new Error("CONCIERGE_RUN_ID_MISMATCH");
        controller.abort();
        await preparedRun.fail(error);
        throw error;
      }
      let tools: AgentToolSet = {};
      const preparedActions: MemberActionCard[] = [];
      let messages: AgentMessage[] = [{
        role: "user",
        content: input.message,
      }];
      try {
        if (dependencies.agentsEnabled) {
          messages = historyMessages(
            await dependencies.conversations.listMessages(
              input.owner,
              conversation.id,
            ),
          );
          const memberActionPort = actor.profileId !== null && input.trigger === "web" && input.actionCards === true
            ? dependencies.memberActions?.(actor) ?? null
            : null;
          tools = dependencies.createTools({
            actor,
            ...(memberActionPort === null
              ? {}
              : {memberActions: {...memberActionPort, onPrepared: (card) => preparedActions.push(card)}}),
            locale,
            repositories: dependencies.agentTools as ConciergeToolRepositories,
            embedding: dependencies.getEmbedding(),
            ...(input.confirmedContactEmail === undefined
              ? {}
              : {confirmedContactEmail: input.confirmedContactEmail}),
            appOrigin: dependencies.appOrigin,
            audit: dependencies.audit,
          });
        }
      } catch (error) {
        await preparedRun.fail(error);
        throw error;
      }

      const runtimeTurn = await runtime.stream({
        enabled: dependencies.agentsEnabled,
        disabledCode: "agent_disabled",
        model: dependencies.model,
        credentials: dependencies.credentials,
        actor: {
          conversationId: conversation.id,
          profileId: input.profileId,
          trigger: input.trigger,
        },
        system: conciergeSystemPrompt(locale),
        messages,
        tools,
        abortSignal: controller.signal,
        preparedRun,
        finalization: "deferred",
      });
      if (runtimeTurn.runId !== plannedRunId) {
        const error = new Error("CONCIERGE_RUN_ID_MISMATCH");
        controller.abort();
        await runtimeTurn.fail(error);
        throw error;
      }

      let disabledTaskId: string | undefined;
      if (!dependencies.agentsEnabled) {
        const contactEmail =
          input.fallbackContactEmail ?? input.confirmedContactEmail;
        try {
          const task = await dependencies.agentTools.createStaffTask(actor, {
            profileId: input.profileId,
            kind: "concierge_general_follow_up",
            summaryCode: "human_requested",
            reasonCode: "human_requested",
            locale,
            ...(contactEmail === undefined ? {} : {contactEmail}),
          });
          disabledTaskId = task.id;
        } catch (error) {
          await runtimeTurn.fail(error);
          throw error;
        }
      }

      let completed = false;
      let cancellation: Promise<void> | undefined;
      function cancelPendingRun(): Promise<void> {
        if (completed) return Promise.resolve();
        cancellationRequested = true;
        if (cancellation) return cancellation;
        if (!controller.signal.aborted) controller.abort();
        cancellation = runtimeTurn
          .fail(new AgentRuntimeError("timeout"))
          .then(() => undefined);
        return cancellation;
      }
      function requireActiveTurn(): void {
        if (cancellationRequested) {
          throw new AgentRuntimeError("timeout");
        }
      }
      const events: AsyncIterable<ConciergeSseEvent> = {
        async *[Symbol.asyncIterator]() {
          let assistantText = "";
          const assistantDeltas: string[] = [];
          const groundingRequired = requiresGrounding(input.message);
          try {
            yield {
              event: "meta",
              data: {
                conversationId: conversation.id,
                runId: runtimeTurn.runId,
              },
            };
            requireActiveTurn();

            if (!dependencies.agentsEnabled) {
              await runtimeTurn.finish;
              requireActiveTurn();
              await runtimeTurn.finalize();
              completed = true;
              requireActiveTurn();
              yield {
                event: "disabled",
                data: {taskId: disabledTaskId!},
              };
              return;
            }

            for await (const delta of runtimeTurn.textStream) {
              requireActiveTurn();
              assistantText += delta;
              assistantDeltas.push(delta);
            }
            requireActiveTurn();
            const finish = await runtimeTurn.finish;
            requireActiveTurn();
            // Buffer first: neither raw model tokens nor self-reported claims are public authority.
            let checkedText = assistantText;
            let bodyInvalid = false;
            if (finish.status === "completed") {
              try {
                const at = now();
                const fallback = {
                  caseId: conversation.id, locale, versionHash: "0".repeat(64),
                  asOf: at.toISOString(), values: {}, sourceRefs: [], recordSources: {},
                  sourceUrls: {}, comparisonAvailable: null, displayLabels: draftFactLabels(locale).displayLabels,
                } satisfies ApprovedFactPack;
                const facts = approvedFactPackSchema.parse(dependencies.getApprovedFacts
                  ? await dependencies.getApprovedFacts({actor, locale, conversationId: conversation.id, citations: finish.citations, asOf: at})
                  : {...fallback, versionHash: approvedFactsHash(fallback)});
                if (facts.caseId !== conversation.id || facts.locale !== locale || facts.asOf !== at.toISOString()) throw Error("CONCIERGE_FACT_SCOPE_INVALID");
                const claims = [...new Set([...assistantText.matchAll(/\{\{facts\.([a-z][a-zA-Z0-9_.-]{0,63})\}\}/gu)].map(match => match[1]!))]
                  .flatMap(field => facts.values[field] ? [{field, value: facts.values[field]!.value, sourceId: facts.values[field]!.sourceId}] : []);
                const content = {body: assistantText, claims, sourceRefs: finish.citations.flatMap(citation => citation.knowledgeRef ? [citation.knowledgeRef] : [])};
                const validated = validateGroundedContent(content, facts);
                bodyInvalid = !validated.valid;
                if (!bodyInvalid) checkedText = renderGroundedBody(assistantText, facts);
              } catch {
                bodyInvalid = true;
              }
              requireActiveTurn();
            }
            const lowConfidence = finish.status === "completed"
              && (bodyInvalid || (groundingRequired && !hasGroundedCitation(finish)));
            const refused = finish.status === "refused";
            const effectiveFinish = lowConfidence
              ? {
                ...finish,
                status: "escalated" as const,
                code: "low_confidence" as const,
              }
              : finish;
            const responseText = refused
              ? SAFETY_REFUSAL[locale]
              : lowConfidence
                ? LOW_CONFIDENCE_HANDOFF[locale]
                : checkedText;
            const citations = lowConfidence || refused
              ? []
              : assistantCitations(effectiveFinish);
            let escalationId: string | null = null;

            if (effectiveFinish.status === "escalated") {
              requireActiveTurn();
              const task = await dependencies.agentTools.createStaffTask(
                actor,
                {
                  profileId: input.profileId,
                  kind: "concierge_escalation",
                  summaryCode: effectiveFinish.code,
                  reasonCode: effectiveFinish.code,
                  locale,
                },
              );
              requireActiveTurn();
              escalationId = `WTIA-${task.id}`;
            }

            if (lowConfidence || refused || responseText !== assistantText) {
              yield {event: "delta", data: {text: responseText}};
              requireActiveTurn();
            } else {
              for (const delta of assistantDeltas) {
                yield {event: "delta", data: {text: delta}};
                requireActiveTurn();
              }
            }

            if (responseText.trim()) {
              requireActiveTurn();
              await dependencies.conversations.appendMessage(
                input.owner,
                conversation.id,
                {
                  role: "assistant",
                  channel: input.trigger,
                  content: responseText,
                  metadata: {locale, status: effectiveFinish.status},
                  citations: [...citations],
                },
              );
              requireActiveTurn();
            }

            requireActiveTurn();
            await runtimeTurn.finalize(
              lowConfidence
                ? {status: "escalated", code: "low_confidence"}
                : undefined,
            );
            completed = true;
            requireActiveTurn();
            // A refused or escalated turn shows no card: its text no longer
            // describes the preview, and an unconfirmed intent simply expires.
            const actions = effectiveFinish.status === "completed" && !lowConfidence && !refused
              ? preparedActions
              : [];
            yield {
              event: "done",
              data: {citations, escalationId, ...(actions.length > 0 ? {actions: [...actions]} : {})},
            };
          } catch (error) {
            await runtimeTurn.fail(error);
            let escalationId: string | undefined;
            if (
              error instanceof AgentRuntimeError
              && !cancellationRequested
              && error.toolExecutions > 0
            ) {
              try {
                const task = await dependencies.agentTools.createStaffTask(
                  actor,
                  {
                    profileId: input.profileId,
                    kind: "concierge_escalation",
                    summaryCode: "tool_unavailable",
                    reasonCode: "tool_unavailable",
                    locale,
                  },
                );
                escalationId = `WTIA-${task.id}`;
              } catch {
                // Preserve the stable public error if escalation persistence
                // is temporarily unavailable.
              }
            }
            yield {
              event: "error",
              data: {
                code: "AI_TEMPORARILY_UNAVAILABLE",
                ...(escalationId === undefined ? {} : {escalationId}),
              },
            };
          } finally {
            input.abortSignal?.removeEventListener("abort", forwardAbort);
            if (!completed) await cancelPendingRun();
          }
        },
      };

      return {
        conversationId: conversation.id,
        runId: runtimeTurn.runId,
        events,
        async cancel() {
          await cancelPendingRun();
        },
      };
    },
  });
}
