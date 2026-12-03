import {MEMBER_TOOLS} from "@/config/member-tools";
import {companyPages} from "@/lib/portal/company-selection";

// Note: /portal/company/seats/accept deliberately excluded—it's a one-time, token-gated invitation route, not a generic continuation target.
export const PORTAL_CONTINUATIONS = [
  "/portal",
  "/portal/profile",
  "/portal/company",
  "/portal/company/listing",
  "/portal/company/seats",
  "/portal/billing",
  "/portal/documents",
  "/portal/events",
  "/portal/directory",
  "/portal/tools",
  ...MEMBER_TOOLS.map(tool => `/portal/tools/${tool.key}` as const),
] as const;

// Preserve the selected event across sign-in for both editing and private ticket checkout.
const MEMBER_EVENT_CONTINUATION =
  /^\/portal\/events\/(?:new|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/(?:edit|tickets))$/i;

export type PortalContinuation =
  | (typeof PORTAL_CONTINUATIONS)[number]
  | `/portal/documents?${string}`
  | `/portal/directory?${string}`
  | `${(typeof companyPages)[number]}?${string}`
  | "/portal/events/new"
  | `/portal/events/${string}/edit`
  | `/portal/events/${string}/tickets`;

export const PORTAL_CONTINUATION_HEADER = "x-wtia-portal-continuation";
const DEFAULT_PORTAL_CONTINUATION: PortalContinuation = "/portal";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isPortalContinuation(path: string): path is PortalContinuation {
  if (path.length > 2048 || /[#\\\u0000-\u001f\u007f]/.test(path)) return false;
  const separator = path.indexOf("?");
  if (separator < 0) return (PORTAL_CONTINUATIONS as readonly string[]).includes(path) || MEMBER_EVENT_CONTINUATION.test(path);
  const base = path.slice(0, separator);
  const query = new URLSearchParams(path.slice(separator + 1));
  if ((companyPages as readonly string[]).includes(base)) {
    return query.size === 1 && uuid.test(query.get("companyId") ?? "");
  }
  if (base === "/portal/documents") {
    return query.size === 2 && uuid.test(query.get("membership") ?? "") && /^in_[a-zA-Z0-9_]{1,250}$/.test(query.get("after") ?? "");
  }
  if (base !== "/portal/directory" || query.size === 0) return false;
  return [...query].every(([key, value]) => query.getAll(key).length === 1 && (
    key === "q" ? value.length <= 256 && !/[\\\u0000-\u001f\u007f]/.test(value) : key === "cursor" && /^[A-Za-z0-9_-]{1,1000}$/.test(value)
  ));
}

export function parsePortalContinuation(
  path: string | null | undefined,
): PortalContinuation {
  if (typeof path === "string" && isPortalContinuation(path)) {
    return path;
  }
  return DEFAULT_PORTAL_CONTINUATION;
}
