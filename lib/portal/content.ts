import "server-only";

import type {EventRecord} from "@/content/schemas";
import {listReceiptPage, listReceipts, type Receipt} from "@/lib/billing/receipt-service";
import {portalContentRepository, type DirectoryCandidate} from "@/lib/db/repos/portal-content";
import {eventsRepository, localizeEvent, type LocalizedEvent} from "@/lib/db/repos/events";
import type {Event} from "@/lib/db/server-schema";
import {membershipsRepository} from "@/lib/db/repos/memberships";
import {requireMember, type Actor, type MembershipRecord} from "@/lib/membership/lifecycle";
import {isBenefitEligibleMembershipStatus} from "@/lib/membership/entitlements";

type MemberActor = Extract<Actor, {kind: "member"}>;

const defaultPageSize = 20;
const maxPageSize = 50;

export type DirectoryQuery = string | Readonly<{
  search?: string;
  industry?: string;
  sizeBand?: string;
  limit?: number;
}>;

export type DirectoryRecord = Readonly<{
  userId: string;
  displayName: string;
  jobTitle: string | null;
  companyId: string | null;
  companyDisplayName: string | null;
  industry: string | null;
  sizeBand: string | null;
}>;

export type DirectoryPage = Readonly<{
  items: readonly DirectoryRecord[];
  nextCursor: string | null;
  /** An empty cursor links back to the first page. Null means there is no earlier page. */
  previousCursor: string | null;
}>;

export type DocumentItem = Readonly<{
  id: string;
  title: string;
  kind: "resource" | "receipt";
  url: string | null;
  issuedAt: string | null;
  amount: number | null;
  currency: string | null;
  status: string | null;
}>;

type MembershipReader = Readonly<{
  list: (actor: Actor) => Promise<MembershipRecord[]>;
}>;

type DirectoryReader = Readonly<{
  list: (actor: MemberActor) => Promise<DirectoryCandidate[]>;
}>;

type EventReader = Readonly<{
  list: (actor: MemberActor) => Promise<readonly (EventRecord | Event)[]>;
}>;

type ReceiptLike = Pick<Receipt, "id" | "date" | "amount" | "currency" | "status" | "hostedInvoiceUrl">;

type DocumentReader = Readonly<{
  listApproved: (actor: MemberActor) => Promise<readonly DocumentItem[]>;
  listReceipts: (actor: MemberActor, membership: MembershipRecord) => Promise<readonly ReceiptLike[]>;
}>;

export type PortalContentDependencies = Readonly<{
  memberships: MembershipReader;
  directory: DirectoryReader;
  events: EventReader;
  documents: DocumentReader;
}>;

function normalizeSearch(query: DirectoryQuery | null | undefined): Readonly<{text: string; industry: string; sizeBand: string; limit: number}> {
  if (typeof query !== "object" || query === null) {
    return {text: typeof query === "string" ? query.trim().toLocaleLowerCase() : "", industry: "", sizeBand: "", limit: defaultPageSize};
  }
  const limit = Number.isFinite(query.limit) ? Math.min(maxPageSize, Math.max(1, Math.trunc(query.limit!))) : defaultPageSize;
  return {
    text: (query.search ?? "").trim().toLocaleLowerCase(),
    industry: (query.industry ?? "").trim().toLocaleLowerCase(),
    sizeBand: (query.sizeBand ?? "").trim().toLocaleLowerCase(),
    limit,
  };
}

type CursorPayload = Readonly<{displayName: string; userId: string; companyId: string}>;

function encodeCursor(record: DirectoryRecord): string {
  const payload: CursorPayload = {
    displayName: record.displayName.toLocaleLowerCase(),
    userId: record.userId,
    companyId: record.companyId ?? "",
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(cursor: string | null | undefined): CursorPayload | null {
  if (!cursor) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") throw new Error("INVALID_CURSOR");
    const value = parsed as Record<string, unknown>;
    if (typeof value.displayName !== "string" || typeof value.userId !== "string" || typeof value.companyId !== "string") {
      throw new Error("INVALID_CURSOR");
    }
    return {displayName: value.displayName, userId: value.userId, companyId: value.companyId};
  } catch {
    throw new Error("INVALID_CURSOR");
  }
}

type DirectorySortKey = Pick<DirectoryRecord, "displayName" | "userId" | "companyId">;

function compareDirectoryRecords(left: DirectorySortKey, right: DirectorySortKey): number {
  const nameOrder = left.displayName.toLocaleLowerCase().localeCompare(right.displayName.toLocaleLowerCase(), "en");
  if (nameOrder !== 0) return nameOrder;
  const userOrder = left.userId.localeCompare(right.userId, "en");
  if (userOrder !== 0) return userOrder;
  return (left.companyId ?? "").localeCompare(right.companyId ?? "", "en");
}

function matchesDirectoryQuery(record: DirectoryRecord, query: Readonly<{text: string; industry: string; sizeBand: string}>): boolean {
  if (query.industry && !(record.industry ?? "").toLocaleLowerCase().includes(query.industry)) return false;
  if (query.sizeBand && !(record.sizeBand ?? "").toLocaleLowerCase().includes(query.sizeBand)) return false;
  if (!query.text) return true;
  return [record.displayName, record.jobTitle, record.companyDisplayName, record.industry, record.sizeBand]
    .some((value) => (value ?? "").toLocaleLowerCase().includes(query.text));
}

function visibleDirectoryRecords(rows: readonly DirectoryCandidate[], query: Readonly<{text: string; industry: string; sizeBand: string}>): DirectoryRecord[] {
  const seen = new Set<string>();
  return rows
    .filter((row) => row.active && row.profileDirectoryVisible && (row.companyId === null || row.companyDirectoryVisible))
    .filter((row) => matchesDirectoryQuery(row, query))
    .map((row) => ({
      userId: row.userId,
      displayName: row.displayName,
      jobTitle: row.jobTitle,
      companyId: row.companyId,
      companyDisplayName: row.companyDisplayName,
      industry: row.industry,
      sizeBand: row.sizeBand,
    }))
    .filter((record) => {
      const key = `${record.userId}:${record.companyId ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(compareDirectoryRecords);
}

function membershipIsDirectoryEligible(membership: MembershipRecord): boolean {
  return isBenefitEligibleMembershipStatus(membership.status);
}

async function requirePortalEntitlement(actor: Actor, dependencies: PortalContentDependencies): Promise<MemberActor> {
  requireMember(actor);
  const membershipsForActor = await dependencies.memberships.list(actor);
  if (!membershipsForActor.some(membershipIsDirectoryEligible)) throw new Error("MEMBERSHIP_INACTIVE");
  return actor;
}

const defaultPortalContentDependencies: PortalContentDependencies = {
  memberships: membershipsRepository,
  directory: {list: portalContentRepository.listDirectory},
  events: {list: eventsRepository.listForMember},
  documents: {
    listApproved: async () => [],
    listReceipts: async (actor, membership) => {
      if (!membership.stripeCustomerId) return [];
      try {
        return await listReceipts(actor, membership.id);
      } catch (error) {
        // Company members can view approved resources but cannot read owner-only billing receipts.
        if (error instanceof Error && error.message === "FORBIDDEN") return [];
        throw error;
      }
    },
  },
};

function dependencies(input?: Partial<PortalContentDependencies>): PortalContentDependencies {
  return {...defaultPortalContentDependencies, ...input};
}

/** Search only the opted-in, active member surface; all private fields are stripped before return. */
export async function searchDirectory(
  actor: Actor,
  query: DirectoryQuery | null = "",
  cursor: string | null = null,
  inputDependencies?: Partial<PortalContentDependencies>,
): Promise<DirectoryPage> {
  const deps = dependencies(inputDependencies);
  const member = await requirePortalEntitlement(actor, deps);
  const parsedQuery = normalizeSearch(query);
  const decodedCursor = decodeCursor(cursor);
  const records = visibleDirectoryRecords(await deps.directory.list(member), parsedQuery);
  const afterCursor = decodedCursor ? records.filter((record) => compareDirectoryRecords(record, decodedCursor) > 0) : records;
  const page = afterCursor.slice(0, parsedQuery.limit);
  const start = records.length - afterCursor.length;
  const previousAnchor = records[start - parsedQuery.limit - 1];
  return {
    items: page,
    previousCursor: start === 0 ? null : previousAnchor ? encodeCursor(previousAnchor) : "",
    nextCursor: afterCursor.length > parsedQuery.limit && page.length > 0 ? encodeCursor(page[page.length - 1]) : null,
  };
}

/** Return typed public event records for an entitled member; locale is resolved by the caller via `namespace`. */
export async function getMemberEvents(
  actor: Actor,
  inputDependencies?: Partial<PortalContentDependencies>,
  locale = "en",
): Promise<Array<EventRecord | LocalizedEvent>> {
  const deps = dependencies(inputDependencies);
  const member = await requirePortalEntitlement(actor, deps);
  const records = await deps.events.list(member);
  return records
    .filter((event) => {
      const boundary = "registrationMode" in event && event.registrationMode === "ticketed" ? event.startsAt : event.endsAt ?? event.startsAt;
      return new Date(boundary).getTime() >= Date.now();
    })
    .map((event) => "titleEn" in event ? localizeEvent(event, locale) : event)
    .sort((left, right) => new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime() || left.slug.localeCompare(right.slug));
}

function documentFromReceipt(receipt: ReceiptLike): DocumentItem {
  return {
    id: receipt.id,
    title: receipt.id,
    kind: "receipt",
    url: receipt.hostedInvoiceUrl,
    issuedAt: receipt.date,
    amount: receipt.amount,
    currency: receipt.currency,
    status: receipt.status,
  };
}

/** Combine approved WTIA resources with receipts owned by this actor's memberships. */
export async function getDocuments(
  actor: Actor,
  inputDependencies?: Partial<PortalContentDependencies>,
): Promise<DocumentItem[]> {
  const deps = dependencies(inputDependencies);
  const member = await requirePortalEntitlement(actor, deps);
  const membershipsForActor = (await deps.memberships.list(member)).filter(membershipIsDirectoryEligible);
  const [approved, receiptGroups] = await Promise.all([
    deps.documents.listApproved(member),
    Promise.all(membershipsForActor.map((membership) => deps.documents.listReceipts(member, membership))),
  ]);
  const resources = approved.map((document) => ({
    id: document.id,
    title: document.title,
    kind: "resource" as const,
    url: document.url,
    issuedAt: document.issuedAt,
    amount: null,
    currency: null,
    status: null,
  }));
  return [...resources, ...receiptGroups.flat().map(documentFromReceipt)];
}

/** Each continuation belongs to a membership whose billing access is rechecked on every request. */
export async function getDocumentPage(actor: Actor, selection?: {membershipId: string; cursor: string}) {
  requireMember(actor);
  const memberships = (await membershipsRepository.list(actor)).filter(membershipIsDirectoryEligible);
  if (!memberships.length) throw new Error("MEMBERSHIP_INACTIVE");
  const visible = memberships.filter(m => m.stripeCustomerId && (!selection || m.id === selection.membershipId));
  const groups = await Promise.all(visible.map(async membership => {
    try {
      const page = await listReceiptPage(actor, membership.id, selection?.cursor);
      return {items: page.items.map(documentFromReceipt), nextCursor: page.nextCursor, membershipId: membership.id, plan: membership.planCode};
    } catch (error) {
      if (error instanceof Error && error.message === "FORBIDDEN") return null;
      throw error;
    }
  }));
  return {items: groups.flatMap(group => group?.items ?? []), next: groups.flatMap(group => group?.nextCursor
    ? [{membershipId: group.membershipId, cursor: group.nextCursor, plan: group.plan}] : [])};
}

export {defaultPortalContentDependencies};
