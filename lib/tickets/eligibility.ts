import "server-only";
import type {AppLocale} from "@/i18n/routing";
import {localizedPath} from "@/lib/urls";

/** Use the stricter visibility when old and new event flags disagree. */
export function ticketPurchaseAudience(event: Readonly<{visibility: string; memberOnly: boolean}>): "public" | "members_only" | "invite_only" {
  if (event.visibility === "invite_only") return "invite_only";
  if (event.visibility === "members_only" || event.memberOnly) return "members_only";
  return event.visibility === "public" ? "public" : "invite_only";
}

export function ticketEventPath(locale: AppLocale, eventId: string, event: {slug: string; visibility: string; memberOnly: boolean}) {
  const audience = ticketPurchaseAudience(event);
  if (audience === "invite_only") return localizedPath(locale, "/contact");
  return localizedPath(locale, audience === "members_only" ? `/portal/events/${eventId}/tickets` : `/events/${event.slug}`);
}
