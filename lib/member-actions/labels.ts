import type {MemberActionRejection, SupportTopic} from "@/lib/member-actions/types";

/** Copy for the action preview cards, resolved on the server from the
 * `MemberActions` bundle and handed to the client widget as plain strings. */
export type MemberActionCardLabels = Readonly<{
  previewTitle: Readonly<{supplement_response: string; support_request: string; save_outcome: string}>;
  notSentYet: string;
  validUntil: string;
  scopePersonal: string;
  scopeCompany: string;
  topic: string;
  topics: Readonly<Record<SupportTopic, string>>;
  message: string;
  answer: string;
  link: string;
  actionDoneWhen: string;
  confirm: string;
  confirming: string;
  cancel: string;
  committed: string;
  viewApplication: string;
  viewOutcomes: string;
  cancelled: string;
  unknown: string;
  checkStatus: string;
  outcomeBrief: string;
  outcomeAssumptions: string;
  actionOwner: string;
  actionDueOn: string;
  retry: string;
  inProgress: string;
  contextChanged: string;
  disabled: string;
  errors: Readonly<Record<MemberActionRejection | "generic", string>>;
}>;
