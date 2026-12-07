import {z} from "zod";

/**
 * Member actions: "the assistant prepared it, the member confirmed it".
 *
 * Shared by the server service, the server actions and the client cards, so
 * this module stays free of `server-only` and of anything that reads the
 * database. Only types and Zod schemas live here.
 */

/** Every kind the table accepts. Being listed here does not make a kind live:
 * the server registry decides that, and an unregistered kind is refused at
 * prepare with zero writes. */
export const MEMBER_ACTION_KINDS = [
  "supplement_response",
  "support_request",
  "save_outcome",
] as const;
export type MemberActionKind = (typeof MEMBER_ACTION_KINDS)[number];

export const MEMBER_ACTION_STATUSES = [
  "prepared",
  "committing",
  "committed",
  "cancelled",
  "failed",
] as const;
export type MemberActionStatus = (typeof MEMBER_ACTION_STATUSES)[number];

export const MEMBER_ACTION_ORIGINS = ["portal", "concierge"] as const;
export type MemberActionOrigin = (typeof MEMBER_ACTION_ORIGINS)[number];

/** Ten minutes on the server clock, as the product plan recommends (3.3). */
export const MEMBER_ACTION_TTL_MS = 10 * 60 * 1000;

export const SUPPORT_TOPICS = ["application", "billing", "events", "account", "other"] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

const uuid = z.string().uuid();

export const memberActionScopeSchema = z.discriminatedUnion("kind", [
  z.object({kind: z.literal("personal")}).strict(),
  z.object({kind: z.literal("company"), companyId: uuid}).strict(),
]);
export type MemberActionScope = z.infer<typeof memberActionScopeSchema>;

export const supplementResponsePayloadSchema = z.object({
  requestId: uuid,
  answers: z.array(z.object({
    itemId: z.string().trim().min(1).max(80),
    text: z.string().trim().max(2000),
    url: z.string().max(2048).optional(),
  }).strict()).min(1).max(10),
}).strict();

export const supportRequestPayloadSchema = z.object({
  topic: z.enum(SUPPORT_TOPICS),
  message: z.string().trim().min(1).max(1000),
}).strict();

export const prepareMemberActionSchema = z.object({
  kind: z.string().min(1).max(64),
  scope: memberActionScopeSchema.default({kind: "personal"}),
  payload: z.unknown(),
}).strict();

export const commitMemberActionSchema = z.object({
  intentId: uuid,
  expectedPayloadHash: z.string().regex(/^[0-9a-f]{64}$/),
  requestId: uuid,
}).strict();

export const intentRefSchema = z.object({intentId: uuid}).strict();

/** What the member is shown before confirming. Plain data only: the card
 * renders labels from the message bundles and never trusts HTML or URLs. */
export type MemberActionPreview =
  | Readonly<{
    kind: "supplement_response";
    applicationId: string;
    answers: readonly Readonly<{itemId: string; label: string; text: string; url?: string}>[];
  }>
  | Readonly<{kind: "support_request"; topic: SupportTopic; message: string}>
  | Readonly<{
    kind: "save_outcome";
    title: string;
    // Everything that will be saved is shown before the member confirms:
    // an assumption qualifying an action must be visible at approval.
    brief: string;
    actions: readonly Readonly<{title: string; doneWhen: string; owner?: string; dueOn?: string}>[];
    assumptions: readonly string[];
  }>;

export type MemberActionCard = Readonly<{
  intentId: string;
  kind: MemberActionKind;
  scope: MemberActionScope;
  payloadHash: string;
  expiresAt: string;
  preview: MemberActionPreview;
}>;

/** Where a committed action landed. `reference` is what the member can open or
 * quote to staff; it is never a credential. */
export type MemberActionReceipt = Readonly<{
  intentId: string;
  operationId: string;
  kind: MemberActionKind;
  committedAt: string;
  reference: Readonly<{type: "supplement_response" | "support_request" | "member_outcome"; id: string}>;
}>;

export type PrepareMemberActionResult =
  | Readonly<{status: "prepared"; card: MemberActionCard}>
  | Readonly<{status: "rejected"; code: MemberActionRejection}>
  | Readonly<{status: "disabled"}>;

export type CommitMemberActionResult =
  | Readonly<{status: "committed"; receipt: MemberActionReceipt}>
  | Readonly<{status: "rejected"; code: MemberActionRejection}>
  | Readonly<{status: "in_progress"}>
  | Readonly<{status: "unknown"; intentId: string}>
  | Readonly<{status: "disabled"}>;

export type CancelMemberActionResult =
  | Readonly<{status: "cancelled"}>
  | Readonly<{status: "rejected"; code: MemberActionRejection}>
  | Readonly<{status: "disabled"}>;

export type ReadMemberActionReceiptResult =
  | Readonly<{status: "committed"; receipt: MemberActionReceipt}>
  | Readonly<{status: "pending"; intentStatus: Exclude<MemberActionStatus, "committed">; failureCode?: string}>
  | Readonly<{status: "unknown"}>
  | Readonly<{status: "not_found"}>;

export type MemberActionRejection =
  | "forbidden"
  | "invalid_input"
  | "unsupported_kind"
  | "unsupported_scope"
  | "kind_unavailable"
  | "not_found"
  | "expired"
  | "payload_changed"
  | "scope_changed"
  | "stale_version"
  | "invalid_state"
  | "already_closed"
  | "duplicate_open_request"
  | "rate_limited";
