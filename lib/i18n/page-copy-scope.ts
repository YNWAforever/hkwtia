import {publicRoutes, type PublicRoute} from "@/config/public-routes";

/**
 * The message namespaces staff may edit. This is a hard-coded allowlist rather
 * than a database flag: widening it is a reviewed code change, not a click.
 *
 * Deliberately excluded are the product UI namespaces (`LaunchPad`, `AiOps`,
 * `Join`, `Showcase`) and the structural ones (`Navigation`, `Footer`,
 * `Metadata`, `NotFound`, `Error`). Renaming a form field or a chart axis
 * through a CMS is risk without benefit.
 */
export const pageCopyNamespaces = [
  "Home",
  "About",
  "Chairman",
  "Committees",
  "Contact",
  "programs",
  "Membership",
  "Privacy",
  "RefundPolicy",
  "AiTransparency",
  "Programmes",
  "Partners",
  // WP-5: not a page namespace -- copy that renders sitewide but doesn't belong to
  // the deliberately-excluded structural Footer namespace. Keep this small; it is
  // not a place to route around Footer's own exclusion for anything else.
  "MarketingExtras",
] as const;

export type PageCopyNamespace = (typeof pageCopyNamespaces)[number];

/**
 * The public routes each namespace renders on, so a save invalidates exactly
 * the pages it can change. Every entry must be a real `publicRoutes` member —
 * a typo would silently stop invalidation, so a test asserts the mapping.
 */
export const pageCopyRoutes: Readonly<Record<PageCopyNamespace, readonly PublicRoute[]>> = {
  // WP-7: /programmes prerenders `Home.programmeShowcase` copy (the shared grid labels) and,
  // unlike "/", is not `force-dynamic`, so a staff edit to Home must revalidate it too or the
  // programmes index keeps serving the stale labels until its next deploy.
  Home: ["/", "/programmes"],
  About: ["/about"],
  Chairman: ["/about/chairman"],
  Committees: ["/about/committees"],
  Contact: ["/contact"],
  programs: ["/programs/cpai", "/programs/hkict", "/programs/tct", "/programs/asa"],
  Membership: ["/membership"],
  Privacy: ["/privacy"],
  RefundPolicy: ["/refund-policy"],
  AiTransparency: ["/ai-transparency"],
  Programmes: ["/programmes"],
  Partners: ["/partners"],
  // SiteFooter renders on every public route via the shared (public) layout, not
  // just "/" -- a save here must invalidate all of them.
  MarketingExtras: publicRoutes,
};

const namespaceSet: ReadonlySet<string> = new Set(pageCopyNamespaces);
const routeSet: ReadonlySet<string> = new Set(publicRoutes);

export function isPageCopyNamespace(value: unknown): value is PageCopyNamespace {
  return typeof value === "string" && namespaceSet.has(value);
}

export function isPublicRoute(value: unknown): value is PublicRoute {
  return typeof value === "string" && routeSet.has(value);
}

/** Runtime loading/failure messages are product state, outside the agreed CMS copy surface. */
export function isPageCopyKeyEditable(namespace: string, keyPath: string): boolean {
  if (namespace === "Membership" && (keyPath.startsWith("selfService.") || keyPath.startsWith("compare."))) return false;
  // t578s2629: the verified identity and chairman sentences stay in the bundles.
  // Page-copy must not rewrite them. The CPAI topics Q&A was removed by the
  // approved wording polish (t723u, 10 Dec 2026); it is no longer a bundle key.
  const lockedVerifiedAnswer =
    ((namespace === "Home" || namespace === "About") && (keyPath === "identity" || keyPath === "identityQuestion"))
    || (namespace === "Chairman" && (keyPath === "term" || keyPath === "termQuestion"));
  if (lockedVerifiedAnswer) return false;
  // The homepage hero is now two pinned photographs (Willy t823s3683, 15 Dec 2026).
  // Their alts and the player labels are not staff copy. hero.imageAlt is the
  // previous Tech Connect sentence: it stays in the bundle, and the hero no longer reads it.
  if (namespace === "Home" && (
    keyPath === "hero.imageAlt"
    || keyPath.startsWith("hero.slides.")
    || keyPath.startsWith("hero.slideshow.")
  )) return false;
  return namespace !== "Home" || (keyPath !== "openNow.loading" && !keyPath.startsWith("openNow.unavailable."));
}
