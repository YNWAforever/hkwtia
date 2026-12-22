import type {NextConfig} from "next";
import createNextIntlPlugin from "next-intl/plugin";

import legacyUrls from "./content/legacy-urls.json";
import {memberToolOrigins} from "./config/member-tools";
import {wisetechDesignRedirects} from "./config/wisetech-redirects";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

/**
 * The origin of the Cloudflare Turnstile challenge iframe the concierge widget loads
 * (`components/ai/concierge-widget.tsx`). It shares the one `frame-src` directive with the
 * member tools below, so it is named here rather than derived from their registry: dropping
 * it silently refuses the challenge on every public and portal page, and production requires
 * Turnstile (`lib/config/env.ts` throws without the pair), so the concierge would be disabled
 * site-wide. `tests/unit/member-tools-csp.test.ts` reads the widget for this URL and fails if
 * the directive stops naming it.
 */
const turnstileChallengeOrigin = "https://challenges.cloudflare.com";

/**
 * A deliberately partial Content-Security-Policy.
 *
 * Directives that are absent fall back to `default-src`, and no `default-src`
 * is declared — so each entry below restricts exactly what it names and nothing
 * else. That keeps this free of the white-screen risk a `script-src` carries
 * with next-intl's inline scripts, while making several properties the browser
 * enforces rather than ones our validators merely intend.
 *
 * - `img-src`        the site displays its own images only.
 * - `frame-ancestors` the reason this grew: without it the authenticated admin
 *                    approve, publish and reject forms are framable, and
 *                    clickjacking them needs no other bug.
 * - `base-uri`       never falls back to anything, so it is unrestricted until
 *                    named. A `<base>` tag injection would otherwise repoint
 *                    every relative script URL on the page.
 * - `object-src`     no plugin content anywhere on this site.
 * - `form-action`    native forms post same-origin and can redirect to Stripe
 *                    Checkout or Billing Portal before hydration. Chromium
 *                    applies this directive to those redirects too.
 *
 * NOT set, deliberately:
 * - `script-src` / `default-src` — a useful policy needs a per-request nonce,
 *   which forces every page dynamic and defeats static caching. Its own change,
 *   staged report-only first.
 * - `Strict-Transport-Security` — Vercel already emits it, and `preload` is
 *   cached by browsers for up to two years and cannot be undone by a redeploy.
 *   It is the one header here that can outlive a mistake.
 */
const contentSecurityPolicy = [
  "img-src 'self' data:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
  // Phase D-2: the member tools are third-party pages iframed inside the portal, and the
  // concierge's Cloudflare Turnstile challenge is a third-party iframe on every page. Both
  // origins are named here; the tool origins are derived from config/member-tools.ts so a
  // tool cannot be declared without its host being allowed. No `default-src` is declared:
  // naming it would make every unnamed directive restrictive at once (see the block
  // comment above).
  `frame-src ${[...memberToolOrigins, turnstileChallengeOrigin].join(" ")}`,
].join("; ");

/**
 * hkwtia.org is retiring after 25 years and this domain is taking its place.
 * Twenty-five years of inbound citations — government filings, press coverage
 * in 明報, 星島, 大公報, HK01, RTHK, search results — point at its URLs, and
 * every one of them 404s the moment DNS moves unless it redirects here.
 *
 * `content/legacy-urls.json` is the full, reviewable classification: 576
 * entries (the capture recorded 577; the home page "/" is excluded because a
 * "/" -> "/" rule would redirect the site to itself forever — see
 * tests/unit/redirects.test.ts for the guard).
 *
 * Most of those 576 share one of a handful of URL shapes and a single
 * destination each, so `legacyPatternRedirects` matches by shape instead of
 * enumerating — the /event/ bucket alone is 453 otherwise-identical entries.
 * `legacyLiteralRedirects` derives everything the patterns don't cover
 * straight from the fixture, so the two can never drift apart.
 *
 * `/events/:path*` is deliberately NOT a pattern here even though it would
 * compact four entries into one: the live app has a real `/events/[slug]`
 * route, and a wildcard on `/events/` would swallow every one of those pages
 * into this redirect. Those four legacy `/events...` urls are matched by
 * exact literal source instead, which cannot over-match.
 */
type LegacyRedirect = {source: string; destination: string; permanent: boolean};

const legacyPatternRedirects: LegacyRedirect[] = [
  // WordPress's tribe-events plugin: 453 individual event pages, /event/<slug>/.
  {source: "/event/:path*", destination: "/events", permanent: true},
  // Milestone posts, /YYYY/MM/<slug>/, 2001-2025 (61 urls), used to live here
  // as a single wildcard rule to /about: no per-item destination existed yet.
  // Task 10 gave each one a real destination keyed by the source post's kind
  // (its own page, the history timeline, /showcase, or /news) -- destinations
  // that differ per url can no longer collapse into one pattern rule, so these
  // are now ordinary entries in legacyLiteralRedirects below, like everything
  // else content/legacy-urls.json classifies individually.
  {source: "/faq-items/:path*", destination: "/about", permanent: true},
  {source: "/faq_category/:path*", destination: "/about", permanent: true},
  {source: "/author/:path*", destination: "/news", permanent: true},
  {source: "/category/:path*", destination: "/news", permanent: true},
  {source: "/element_category/:path*", destination: "/", permanent: true},
];

function isCanonicalCutoverUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    // Match the configured site URL, including scheme and root path. A hostname
    // containing hkwtia.org is not evidence that the canonical domain is live.
    return new URL(value).href === "https://hkwtia.org/";
  } catch {
    return false;
  }
}

// Must stay in sync with the prefixes matched by legacyPatternRedirects above —
// this is what keeps legacyLiteralRedirects from double-covering the same url.
// The milestone posts' /YYYY/MM/ shape is deliberately NOT listed here (see the
// comment in legacyPatternRedirects): now that their destinations differ per
// url, they need to reach legacyLiteralRedirects instead of being swallowed by
// a wildcard, so this function must not treat that shape as pattern-covered.
function coveredByPattern(from: string): boolean {
  return (
    from.startsWith("/event/") ||
    from.startsWith("/faq-items/") ||
    from.startsWith("/faq_category/") ||
    from.startsWith("/author/") ||
    from.startsWith("/category/") ||
    from.startsWith("/element_category/")
  );
}

/**
 * WordPress served every one of these with a trailing slash, and the fixture
 * records them that way because it is a faithful capture of the old site. They
 * have to be stripped here: Next normalises `/about-us/` to `/about-us` with a
 * 308 *before* it consults this list, so a slashed source never matches and the
 * request lands on a 404 instead of the redirect. That silently affected every
 * `equivalent` mapping — the ones government filings and press coverage cite.
 *
 * `skipTrailingSlashRedirect: true` also fixes it and saves a hop, but it turns
 * that normalisation off for real pages too, leaving `/about` and `/about/`
 * both answering 200. Paying one extra hop on retired URLs is cheaper than
 * duplicate content on live ones.
 */
function redirectSource(from: string): string {
  return from.length > 1 && from.endsWith("/") ? from.slice(0, -1) : from;
}

const legacyLiteralRedirects: LegacyRedirect[] = legacyUrls.entries
  .filter((entry) => !coveredByPattern(entry.from))
  .map(({from, to}) => ({source: redirectSource(from), destination: to, permanent: true}))
  // `/news/` and `/events/` survive the migration under the same name, so
  // stripping the slash makes source and destination identical — a rule that
  // redirects a page to itself, forever. Next's own normalisation already
  // takes `/news/` to `/news`, which is the real page, so the correct number
  // of rules for these is zero. `/media-and-press-coverage/` is the same case
  // once the P0 press page exists: its old destination was `/news`, and leaving
  // that rule in place 308s the live page away.
  .filter(({source, destination}) => source !== destination);

const securityHeaders = [
  {key: "Content-Security-Policy", value: contentSecurityPolicy},
  // Redundant with frame-ancestors on modern browsers, free on older ones.
  {key: "X-Frame-Options", value: "DENY"},
  // Load-bearing rather than boilerplate: the unsubscribe link carries its
  // token in the query string, and this stops that leaking via Referer.
  {key: "Referrer-Policy", value: "strict-origin-when-cross-origin"},
  {key: "X-Content-Type-Options", value: "nosniff"},
  {key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()"},
] as const;

/**
 * There is deliberately no `images` key. The defaults are already the safe
 * values — `remotePatterns: []`, `dangerouslyAllowSVG: false`,
 * `contentDispositionType: 'attachment'` — and since the media registry accepts
 * own-origin paths only, there is no remote host to allowlist. Writing an
 * `images` block here would only create somewhere to weaken them later, and an
 * allowlisted host cannot be constrained anyway: the optimizer checks
 * `remotePatterns` once while parsing the URL, then follows up to three
 * redirects without re-checking.
 */
const nextConfig: NextConfig = {
  experimental: {serverActions: {bodySizeLimit: 4 * 1024 * 1024}},
  async headers() {
    return [
      {
        source: "/fonts/:path*",
        headers: [{key: "Cache-Control", value: "public, max-age=31536000, immutable"}],
      },
      {source: "/:path*", headers: [...securityHeaders]},
    ];
  },
  async redirects() {
    // The two explicit rules pre-date the programme and stay as they are; the WiseTech design
    // rules are generated from the manifest (config/wisetech-redirects.ts) and go before the
    // hkwtia.org legacy list so a design path is never swallowed by a legacy pattern.
    // Phase B2 (D-11) removed the temporary `/members` and `/members/:id` 307s to `/showcase`:
    // `/members` and `/members/[slug]` are real reviewed member pages now, and a redirect here
    // would shadow them for every request.
    const explicitRedirects = [
      {source: "/projects", destination: "/programs/asa", permanent: true},
      // T03 (t578s2629): keep this target. Moving /history to /about/history would
      // assume the old path meant the milestone page. That equivalence is HOLD.
      {source: "/history", destination: "/about", permanent: true},
      // Every programme page is /programs/<name>, so a trimmed url lands on /programs, which is
      // not a page. /programmes is the index. /zh is matched explicitly: the locale proxy would
      // otherwise rewrite it to a zh-HK page that does not exist.
      {source: "/programs", destination: "/programmes", permanent: true},
      {source: "/zh/programs", destination: "/zh/programmes", permanent: true},
    ];
    // Copied, not spread as-is: the generator returns frozen rules so no consumer can mutate
    // the shared list, but Next's load-custom-routes reassigns `r.source`/`r.destination` in
    // place on every rule it receives (basePath prefixing, unconditionally), and a frozen rule
    // fails `next build` with "Cannot assign to read only property 'source'".
    const designRedirects = wisetechDesignRedirects(explicitRedirects)
      .map((rule) => ({...rule}));
    // Only once NEXT_PUBLIC_SITE_URL says the cutover has happened. Shipped unconditionally
    // this would send every visitor to a WordPress site that no longer expects them, with no
    // way back except a deploy. Gated, it is inert until the env var flips and instant when
    // it does. Pinned by tests/unit/redirects.test.ts.
    const cutoverDone = isCanonicalCutoverUrl(process.env.NEXT_PUBLIC_SITE_URL);
    const hostRedirects = cutoverDone
      ? [{
          source: "/:path*",
          has: [{type: "host" as const, value: "hkwtia.vercel.app"}],
          destination: "https://hkwtia.org/:path*",
          permanent: true,
        }]
      : [];
    return [
      ...explicitRedirects,
      ...designRedirects,
      ...legacyPatternRedirects,
      ...legacyLiteralRedirects,
      ...hostRedirects,
    ];
  },
};

export default withNextIntl(nextConfig);
