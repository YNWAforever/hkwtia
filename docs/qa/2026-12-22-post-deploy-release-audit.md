# Post-deploy release audit — 2026-12-22 (UTC)

Companion to [the 2026-12-22 browser and production-readiness audit](2026-12-22-browser-production-audit.md).
This report records the release train that followed it, the production promotions, the live-site
Lighthouse gate, and the post-deploy HTTP and browser re-audit.

## Release train and production deployments

| PR | Change | Merge commit on `main` | Promoted production deployment |
|---|---|---|---|
| #258 | fix: resolve admin and member production audit findings | `ac014719` | deployed earlier in the day |
| #259 | test: pin Lighthouse browser language for production audits | `bd6e28d5` | `dpl_5y99KCvinfshKRQC6gDKTe82Wo6t` (production before this release train) |
| #260 | fix: harden post-deploy 404 routing and web performance (localized dotted-path routing, self-hosted Noto Sans TC subsets and route fonts, AVIF/768w hero) | `ccab6009` (`45c81f95`, `419d75be`, `6dd7df5a`, `1641ab84`, `490b9cbc`, `32d5fe43`) | `dpl_HZvLzfz4yUR8ifG7EXTBbeTF5xfT`, promoted from main preview `dpl_7Yy2g28bNjoDdbdrKoDFczVCCCrF` |
| #261 | fix: cover hero alt glyphs in the route-scoped fonts | `95da1d42` (`61b3c309`) | `dpl_4Hc1TRQGXgDFUSCzsq9jLyfG3FbF`, promoted from preview `dpl_71QgcDMAtAEnyS2HoKKwnsYCLZKa` |
| #262 | fix: set the route font attribute before the header parses | `7ca1df4a` (`6ce293ba`) | `dpl_BCqWo9h1NVowJCqYA9uRUfzPxjid`, promoted from preview `dpl_ATcEDM835tTXxwcnS9YkyMbornmJ` (verified production at report time) |
| #264 | fix: cover the events month-input year glyph in the route font | `1c99fecb` (`38dda87c`) | `dpl_9FVDmoUH45YbWtZYXQxHYkKVScGd`, promoted from preview `dpl_CuL1xLVSbgbFwdb2xXAq7fiXrJVz` (production until PR #265) |
| #265 | fix: degrade checkout gracefully when Stripe rejects a session; pin the recovery notice and correct audit medians | `4a8b05eb` (`8c4104b2`, `d8be4179`) | `dpl_7nZmGGhL2SHcTwxKTMSS3npUxqFM`, promoted from main preview `dpl_8zZ7J2t46yiKuy6EyCp78H79CqVK` (production until PR #267) |
| #267 | fix: return 503 when disabled provider routes are unconfigured; keep backfill authorisation ahead of provider env | `ba87223f` (`8dd09cf6`, `486cb4af`) | `dpl_3ntzmv2DQXrQd94RMiwLKpfxLKNU`, promoted from main preview `dpl_skZezdo7hf8YDAkcFkkc5vMuiKPb` (production until PR #268) |
| #268 | fix: update vulnerable auth and email dependencies; align accessible names | `59361bef` (`322d7391`, `1931870e`) | `dpl_6K8Fi1yWKgZBkc7oAjyDCWPfj9nn`, promoted from main preview `dpl_CgXSajnetVYswQnBoxx9mD6kpGXb` (current production) |

Each promotion used `vercel promote <main-preview> --scope ynwaforevers-projects`; after the
alias flipped, `https://hkwtia.vercel.app` was verified to serve the promoted build (HTML preloads,
route font files, AVIF hero, immutable font cache header). PR #265's main CI run
[51149055730](https://github.com/YNWAforever/hkwtia/actions/runs/51149055730) passed all
checks, tests, worker and quality jobs before its exact main preview
(`https://hkwtia-9p8kun7su-ynwaforevers-projects.vercel.app`) was promoted to production
`dpl_7nZmGGhL2SHcTwxKTMSS3npUxqFM` (`https://hkwtia-hd6pn0o29-ynwaforevers-projects.vercel.app`). PR #267's
main CI run [51159244213](https://github.com/YNWAforever/hkwtia/actions/runs/51159244213)
passed all jobs before its exact main preview
(`dpl_skZezdo7hf8YDAkcFkkc5vMuiKPb`, `https://hkwtia-dmwiiylkd-ynwaforevers-projects.vercel.app`)
was promoted to production `dpl_3ntzmv2DQXrQd94RMiwLKpfxLKNU`
(`https://hkwtia-3upecgo7y-ynwaforevers-projects.vercel.app`). PR #268's main CI run
[51178223682](https://github.com/YNWAforever/hkwtia/actions/runs/51178223682) passed all
jobs before its exact main preview
(`dpl_CgXSajnetVYswQnBoxx9mD6kpGXb`, `https://hkwtia-kf0m2r9g5-ynwaforevers-projects.vercel.app`)
was promoted to production `dpl_6K8Fi1yWKgZBkc7oAjyDCWPfj9nn`
(`https://hkwtia-frkg85krf-ynwaforevers-projects.vercel.app`). No production database, secret, or
provider configuration was changed by this work.

## Performance: Lighthouse gate

### Final production run (main `1c99fecb`, deployment `dpl_9FVDmoUH45YbWtZYXQxHYkKVScGd`)

[Weekly production Lighthouse run 51138802878](https://github.com/YNWAforever/hkwtia/actions/runs/51138802878):
3 runs per route; assertions are median `performance >= 0.90`, `accessibility >= 0.95`,
`seo >= 0.95`. **All ten routes passed.**

| Route | Performance (3 runs) | Median | FCP | LCP | TBT | CLS |
|---|---|---:|---:|---:|---:|---:|
| `/` | 97, 97, 95 | 97 | 1363 ms | 2497 ms | 57 ms | 0 |
| `/events` | 98, 98, 98 | 98 | 1212 ms | 2382 ms | 29 ms | 0 |
| `/membership` | 100, 99, 99 | 99 | 1212 ms | 2032 ms | 32 ms | 0 |
| `/partners` | 99, 99, 99 | 99 | 1218 ms | 2029 ms | 27 ms | 0 |
| `/programmes` | 99, 98, 98 | 98 | 1245 ms | 2295 ms | 59 ms | 0 |
| `/zh` | 93, 92, 92 | 92 | 1364 ms | 3239 ms | 54 ms | 0 |
| `/zh/events` | 98, 96, 96 | 96 | 1220 ms | 2788 ms | 48 ms | 0 |
| `/zh/membership` | 96, 96, 96 | 96 | 1212 ms | 2712 ms | 52 ms | 0 |
| `/zh/partners` | 98, 98, 97 | 98 | 1210 ms | 2348 ms | 46 ms | 0 |
| `/zh/programmes` | 97, 97, 96 | 97 | 1248 ms | 2598 ms | 58 ms | 0 |

### Earlier production run (main `7ca1df4a`, deployment `dpl_BCqWo9h1NVowJCqYA9uRUfzPxjid`)

[Weekly production Lighthouse run 51125651932](https://github.com/YNWAforever/hkwtia/actions/runs/51125651932):
3 runs per route; assertions are median `performance >= 0.90`, `accessibility >= 0.95`,
`seo >= 0.95`. **All ten routes passed.**

| Route | Performance (3 runs) | Median | FCP | LCP | TBT | CLS |
|---|---|---:|---:|---:|---:|---:|
| `/` | 99, 98, 70 | 98 | 1363 ms | 2263 ms | 33 ms | 0 |
| `/events` | 98, 97, 97 | 97 | 1213 ms | 2464 ms | 51 ms | 0 |
| `/membership` | 100, 99, 98 | 99 | 1211 ms | 2013 ms | 30 ms | 0 |
| `/partners` | 99, 99, 98 | 99 | 1210 ms | 2072 ms | 62 ms | 0 |
| `/programmes` | 98, 98, 98 | 98 | 1224 ms | 2274 ms | 56 ms | 0 |
| `/zh` | 94, 92, 92 | 92 | 1366 ms | 3242 ms | 63 ms | 0 |
| `/zh/events` | 98, 96, 96 | 96 | 1215 ms | 2790 ms | 53 ms | 0 |
| `/zh/membership` | 98, 96, 96 | 96 | 1214 ms | 2713 ms | 60 ms | 0 |
| `/zh/partners` | 98, 98, 97 | 98 | 1209 ms | 2258 ms | 62 ms | 0 |
| `/zh/programmes` | 98, 97, 96 | 97 | 1226 ms | 2566 ms | 63 ms | 0 |

The earlier production run on `ccab6009` (deployment `dpl_HZvLzfz4yUR8ifG7EXTBbeTF5xfT`, run
51108069235) also passed all ten routes (`/zh` median 92; other Chinese routes 95–97). For
comparison, the 10:34 UTC production run 51035470738 on `bd6e28d5` failed `/zh` with median
0.77 (values 0.92, 0.65, 0.77) while that page loaded 18 Google Fonts shards (~1.12 MB).

### Isolated lab gate (local build of `32d5fe43`, run 51103022702)

All ten routes passed (assertions unchanged, 3 runs per route, median): `/zh` 91/90/91 (91),
`/zh/events` 94/94/91 (94), `/zh/membership` 93/93/94 (93), `/zh/partners` 95/95/92 (95),
`/zh/programmes` 93/93/93 (93); English routes 95–97. This is the gate the ad-hoc lab runs
51064276643, 51071708901, 51092167284, 51095832775 and 51103022702 converged on.

### What changed on the critical path

- `app/fonts.css` self-hosts the Noto Sans TC variable font as disjoint `unicode-range` subsets,
  served with a one-year immutable cache; the build and the browser make no request to
  `fonts.googleapis.com`. Subsetting trims glyph names, non-Latin name records, vertical
  metrics/features and hinting.
- Each primary Chinese route renders `CoreFontPreloads`, which preloads one route-scoped font
  file at low fetch priority; the zh-HK layout sets `data-core-font` on `<html>` with a small
  inline script before the streamed header is parsed, and CSS switches `--font-sans`,
  `--font-serif` and `--font-display-zh` to that route family (`"Noto Sans TC Home"`,
  `"Noto Sans TC Membership"`, `"Noto Sans TC Events"`, `"Noto Sans TC Programmes"`,
  `"Noto Sans TC Partners"`).
- Cold-load font payload is two requests (`latin` + route file): `/zh` 157.9 KiB (previously
  194.6 KiB as one core file, and ~1.12 MB across 18 Google shards before that),
  `/zh/membership` 127.2 KiB, `/zh/events` 99.7 KiB, `/zh/programmes` 81.1 KiB,
  `/zh/partners` 70.4 KiB. The sharded base family serves non-primary Chinese pages
  (`/zh/news`, `/zh/about`, ...) and remains the fallback for glyphs outside a route inventory.
  Route inventories include the rendered DOM text, streamed HTML, image `alt` text (painted while
  an image loads), degraded-state copy and navigation labels, so error/empty states and opened
  menus stay on the route font.
- The hero uses precomputed AVIF and WebP sources (`scripts/build-hero-derivatives.mjs`) with
  480/768/960/1600w (slide 2: 1400w) candidates; the 412px @ 1.75 DPR mobile slot loads the
  36 KB 768w AVIF instead of the 64 KB 960w WebP, and the second slideshow photograph still mounts
  only after six seconds or manual navigation.
- `proxy.ts` keeps unknown application paths containing periods inside locale middleware while
  excluding real static asset directories (including `/fonts/`), so localized 404s render the
  recovery page instead of a false asset miss.
- **Resolved follow-up:** `/zh/events` had been requesting one extra 14 KB base shard
  (`core-home-membership-programmes…woff2`). Bisecting the face's `unicode-range` identified
  the trigger as `年` (U+5E74): the page's `<input type="month">` filter renders the year
  suffix in Chromium's UA shadow DOM, and `年` was missing from the events route inventory, so it
  fell back to the base family. Adding `年` to the events route font (PR #264) removes the
  request; `/zh/events` now loads two font files (99.8 KiB).

## Provider and configuration verification (2026-12-22)

Read-only checks against the production configuration (values pulled only into an ignored temp
file; no secret printed). The production Vercel project carries 21 environment variables:

| Integration | Production configuration | Live check | Verdict |
|---|---|---|---|
| Neon Postgres | `DATABASE_URL` (sensitive) | all 170 sitemap pages 200 with DB-driven content | working |
| Neon Auth (hosted) | `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, `AUTH_GOOGLE_ENABLED=true` | `<base>/ok` → 200 `{ok:true}`, `<base>/get-session` → 200 `null`; `/member-login` and `/admin-login` render the Google button; 47 admin pages 307 → `/admin-login`, 20 portal pages 307 → `/member-login`, admin API routes 405/404 (none 200 unauthenticated) | healthy (Google OAuth exchange itself needs a browser sign-in) |
| Stripe | `STRIPE_SECRET_KEY` is a **test-mode** `sk_test_…` key (publishable keys are `pk_test_…`), plus webhook secret and startup/corporate price IDs | Stripe API returns **401 `api_key_expired`** for the account, both price IDs and webhooks | **blocked**: checkout, billing portal and ticket payment cannot create sessions until an owner supplies valid live keys, live price IDs and the webhook secret (Individual/Platinum price IDs are also unset) |
| Cloudflare R2 | five `R2_*` variables present (sensitive, unreadable through `vercel env pull`) | two live `/api/media` assets return 200 `image/png` (154,951 and 200,209 bytes) and `?w=640` returns 200 `image/webp` (27,172 bytes) through `privateR2Storage` | read delivery working; uploads not exercised |
| Unsubscribe / ticket-pass signing | `UNSUBSCRIBE_TOKEN_SECRET`, `TICKET_PASS_TOKEN_SECRET` | `/unsubscribe?token=bad` 200 recovery; `/pass/not-a-valid-token` 404 | working |
| Resend email | `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_DELIVERY_MODE` unset | `emailEnv()` throws in production for email-dependent flows (event RSVP/ticket notifications, campaign and job sends) | missing |
| Turnstile | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` unset | not enabled | missing |
| AI / Woztell / concierge | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `WOZTELL_*`, `AGENTS_ENABLED`, `CONCIERGE_COOKIE_SECRET` unset | concierge deferred, live Woztell off | missing |
| Cron / jobs | `CRON_SECRET` unset | `/api/jobs/*` reject GET (405); POST would fail `automationEnv()` without the secret | missing |

Public integration probes: `/api/og` returns 200 `image/png`; `/api/stripe/webhook`,
`/api/webhooks/woztell` and `/api/jobs/*` return 405 to GET; `/api/media/not-a-uuid` 404.

Graceful degradation: when Stripe rejects a checkout session, `beginMembershipCheckoutAction`
now redirects back to `/join/checkout?membership_id=…&payment=unavailable` and shows a localized
notice (`Join.checkoutSummary.paymentUnavailable`) instead of surfacing an unhandled server
error. Non-provider failures and the existing policy/price branches are unchanged.

PR #267 adds the same fail-closed contract to disabled provider route boundaries:
`/api/ai/conversations/[id]/feedback` checks AI readiness and returns 503 `AI_DISABLED` or
`AI_CONFIGURATION_UNAVAILABLE`; `/api/webhooks/woztell` returns 503 `WEBHOOK_NOT_CONFIGURED`;
and the admin `/api/admin/woztell/backfill` wrapper keeps unauthenticated callers at 404 and
returns 503 `BACKFILL_NOT_CONFIGURED` for an authorised caller when configuration is absent.
These responses use `cache-control: no-store`, and integration tests pin each boundary.

Admin/member write functions could not be exercised against the live site in this pass: no
production staff/member credentials are available to the agent, and prior approval review
declined live POST probes. Access gates, login surfaces and API method restrictions were
verified read-only; the write paths remain covered by the isolated acceptance runs recorded in
the companion audit.

## Post-deploy live audit (releases through PR #264)

All checks below are read-only against `https://hkwtia.vercel.app`; fixtures and provider tests
stayed in their isolated environments. The 172-page browser/axe sweep, the 12 interactive journeys
and the cross-browser smoke ran against `dpl_HZvLzfz4yUR8ifG7EXTBbeTF5xfT` (`ccab6009`). The HTTP
sitemap/link audit ran against `dpl_BCqWo9h1NVowJCqYA9uRUfzPxjid` (`7ca1df4a`) at 17:49 UTC, after PR #262
and before PR #264. The production Lighthouse run (`51138802878`) ran against
`dpl_9FVDmoUH45YbWtZYXQxHYkKVScGd` (`1c99fecb`, production until PR #265). The two font-only follow-ups change no
visible DOM (the hidden marker span became a small inline script that sets the same attribute on
`<html>`, and nine alt-text glyphs plus `年` were added to route fonts); that deployment was
re-verified for route fonts and hero in a real browser in the bullets below. Raw evidence remains
in the ignored `.tmp/postdeploy-final-20261222/` directory and the GitHub Actions artifacts.

- **Sitemap and links** (`http-audit.mjs`, PR #262 deployment `dpl_BCqWo9h1NVowJCqYA9uRUfzPxjid`): robots and sitemap HTTP 200;
  **170/170 sitemap pages HTTP 200** (200 targets including extra probes); **216 internal links,
  0 failures**, 4 intentional redirects; 0 canonical, 0 hreflang and 0 JSON-LD errors;
  `http://` → `https://hkwtia.vercel.app/` 308; `/api/unsubscribe` 405, `/api/media/not-a-uuid`
  404, `/pass/not-a-valid-token` 404, `/unsubscribe?token=bad` 200 recovery notice.
- **Browser sweep** (`browser-audit.mjs full`, Chromium desktop 1440px + mobile 375px):
  172 pages — 170 HTTP 200 plus the intentionally retired `/launchpad` and `/zh/launchpad`
  probes returning 404 with the localized recovery page; **224 axe scans (112 pages × 2
  viewports), 0 WCAG 2.2 A/AA violations**; 0 horizontal overflow; 0 broken images; no console
  errors beyond the two intentional 404 probes. Same baseline as the pre-release sweep.
- **Interactive journeys** (`interactions.mjs`): **12/12 passed** — slideshow manual controls and
  announcements, reduced motion, locale switch preserving path/query/fragment, mobile navigation
  focus handling, concierge open/close without sending, events filter URL round-trip, search
  forms preserving queries, join plan chooser, localized login forms, invalid guest-cancel
  recovery, skip link, localized 404 recovery.
- **Route fonts and hero in a real browser** (Playwright, 412px @ 1.75 DPR, PR #264 deployment `dpl_9FVDmoUH45YbWtZYXQxHYkKVScGd`):
  `/` loads 1 font (`latin`), `/zh` 2 (`latin` + `route-home`), `/zh/membership` 2,
  `/zh/programmes` 2, `/zh/partners` 2, `/zh/events` 2 after PR #264 (3 before it);
  `data-core-font` is set on `<html>` before the header, computed `h1` family is the route
  family, no failed responses or console errors. `/zh/news` keeps loading the sharded base
  family and `extended` on demand. `/` and `/zh` select the 768w AVIF hero
  (`image/avif`, 36,161 bytes, HTTP 200); the route font responds `font/woff2` with
  `Cache-Control: public, max-age=31536000, immutable`.
- **Cross-browser smoke** (30 routes each): Firefox matches the pre-release baseline exactly
  (only the two intentional `/launchpad` 404 probes). WebKit shows the same pre-release
  prefetch-cancelled ("Load request cancelled" / access-control prefetch) notes on the same
  kind of RSC prefetches; every page returned HTTP 200.

## Post-deploy live audit (PR #265, deployment `dpl_7nZmGGhL2SHcTwxKTMSS3npUxqFM`)

The PR #265 production deployment `dpl_7nZmGGhL2SHcTwxKTMSS3npUxqFM`
(`https://hkwtia-hd6pn0o29-ynwaforevers-projects.vercel.app`, promoted from main preview
`dpl_8zZ7J2t46yiKuy6EyCp78H79CqVK`) was checked read-only after promotion.
`https://hkwtia.vercel.app` returned 200 with `Link: …?dpl=dpl_7nZmGGhL2SHcTwxKTMSS3npUxqFM`, `Age: 0`,
HSTS, CSP and the other security headers; `http://hkwtia.vercel.app/` returned 308 to HTTPS.
Raw evidence is in the ignored `.tmp/postdeploy-265-20261222/` directory.

- **HTTP, sitemap and links** (`http-audit.mjs`, 19:37:40 UTC): robots and sitemap HTTP 200;
  **170/170 sitemap pages HTTP 200** (200 targets including extra probes); **216 internal links,
  0 failures**, 4 intentional redirects; 0 canonical, 0 hreflang and 0 JSON-LD errors. Non-200
  extra probes were all intentional: localized `/join` plan aliases (307), `/admin` and
  `/portal` auth gates (307), invalid guest-cancel tokens and retired `/launchpad` pages
  (404); `/en` 307 → `/`. `/api/jobs/*`, `/api/ai/concierge`, `/api/webhooks/woztell`,
  `/api/stripe/webhook` and `/api/unsubscribe` reject GET with 405; `/api/og` returns 200
  `image/png`; `/api/media/not-a-uuid` and `/pass/not-a-valid-token` return 404;
  `/unsubscribe?token=bad` returns 200 recovery; `.env`, `.env.local`, `.git/config` and
  `package.json` probes all return 404.
- **Browser and accessibility sweep** (`browser-audit.mjs full`, Chromium desktop 1440px +
  mobile 375px, 19:39–19:45 UTC): 172 pages — 170 HTTP 200 plus the intentionally retired
  `/launchpad` and `/zh/launchpad` 404 probes; **224 axe scans, 0 WCAG 2.2 A/AA violations**;
  0 horizontal overflow, 0 broken images, 0 missing alt attributes, and exactly one visible `h1`
  in both viewports on every page. The only reported issues are the 2 intentional 404s
  (6 summary entries).
- **Interactive journeys** (`interactions.mjs`): **12/12 passed** — slideshow manual controls
  and announcements, reduced motion, locale switch preserving path/query/fragment, mobile
  navigation focus handling, concierge open/close without sending, events filter URL
  round-trip, search forms preserving queries, join plan chooser, localized login forms,
  invalid guest-cancel recovery, skip link, localized 404 recovery.
- **Route fonts and hero** (live Playwright, 412px @ 1.75 DPR): `/` loads 1 font (`latin`),
  `/zh` loads 2 (`latin` + `route-home`), `/zh/membership`, `/zh/events`, `/zh/programmes` and
  `/zh/partners` load 2 each (route file + `latin`), and `/zh/news` loads the sharded base
  family (10 files, as designed); `data-core-font` and computed `h1` families are correct, with
  no failed responses or console errors. `/` and `/zh` select the 768w AVIF hero
  (`image/avif`, 36,161 bytes, HTTP 200). The `/zh/events` route font
  `/fonts/noto-sans-tc-route-events.66073a45.woff2` returns 200 `font/woff2`, 83,160 bytes,
  `Cache-Control: public, max-age=31536000, immutable`.
- **Cross-browser smoke** (30 routes each): Firefox returns 28/30 200 plus the 2 intentional
  `/launchpad` 404s with no request failures; WebKit returns 28/30 200 plus the same 2
  intentional 404s, with the known RSC-prefetch "Load request cancelled" notes on 19 pages
  (25 before) and one access-control prefetch page error on
  `/news/2026-hong-kong-ict-awards-presentation` (2 before). No real page failed.
- **R2 delivery** (live): `/api/media/8f5e1973-1ccf-4af1-bb59-94c49ddf4696` 200 `image/png`
  154,951 bytes; `/api/media/452a8055-bd8d-4a25-974a-777231546a83` 200 `image/png` 200,209
  bytes; the first with `?w=640` 200 `image/webp` 27,172 bytes. This confirms production R2
  read delivery; uploads still require authenticated acceptance.
- **Provider read-back** (same deployment): Neon Auth `/ok` 200 `{ok:true}` and `/get-session`
  200 anonymous `null`; Stripe account API still returns 401 `api_key_expired`; `/admin` and
  `/portal` localized gates redirect 307 to localized login pages, and all four login pages
  return 200 with one form, one `h1` and the Google control.

## Post-deploy live audit (PR #267, deployment `dpl_3ntzmv2DQXrQd94RMiwLKpfxLKNU`)

The final production deployment `dpl_3ntzmv2DQXrQd94RMiwLKpfxLKNU`
(`https://hkwtia-3upecgo7y-ynwaforevers-projects.vercel.app`), promoted from the CI-verified main
preview `dpl_skZezdo7hf8YDAkcFkkc5vMuiKPb`
(`https://hkwtia-dmwiiylkd-ynwaforevers-projects.vercel.app`), was checked read-only after
promotion. `https://hkwtia.vercel.app` returned 200 with
`Link: …?dpl=dpl_3ntzmv2DQXrQd94RMiwLKpfxLKNU`, `Age: 0`, HSTS, CSP and the other security headers;
`http://hkwtia.vercel.app/` returned 308 to HTTPS. Raw evidence is in the ignored
`.tmp/postdeploy-267-20261222/` directory.

- **HTTP, sitemap and links** (`http-audit.mjs`, 20:25:09 UTC): robots and sitemap HTTP 200;
  **170/170 sitemap pages HTTP 200** (200 targets); **216 internal links, 0 failures**, 4
  intentional redirects; 0 canonical, 0 hreflang and 0 JSON-LD errors. The same intentional
  307/404 extra probes as the PR #265 run; `.env`, `.env.local`, `.git/config` and
  `package.json` probes return 404.
- **Browser and accessibility sweep** (`browser-audit.mjs full`, 20:28–20:36 UTC): 172 pages —
  170 HTTP 200 plus the retired `/launchpad` and `/zh/launchpad` probes (404); **224 axe scans,
  0 WCAG 2.2 A/AA violations**; 0 horizontal overflow, 0 broken images, 0 missing alt
  attributes, and exactly one visible `h1` per viewport; only the 2 intentional 404s are
  reported.
- **Interactive journeys** (`interactions.mjs`): **12/12 passed** with the same 12 journeys as
  the PR #265 run.
- **Route fonts and hero** (live Playwright, 412px @ 1.75 DPR): `/` loads 1 font (`latin`),
  `/zh` and the other four primary Chinese routes load 2 each, `/zh/news` loads the 10-file
  sharded base family as designed, `data-core-font`/computed `h1` families are correct, and
  there are no failed responses or console errors. `/` and `/zh` select the 768w AVIF hero
  (`image/avif`, 36,161 bytes, HTTP 200). The `/zh/events` route font
  `/fonts/noto-sans-tc-route-events.66073a45.woff2` returns 200 `font/woff2`, 83,160 bytes,
  `Cache-Control: public, max-age=31536000, immutable`.
- **Cross-browser smoke** (30 routes each): Firefox returns 28/30 HTTP 200 plus the 2
  intentional `/launchpad` 404s with no request failures; WebKit returns 28/30 HTTP 200 plus
  the same 2 intentional 404s, with the known RSC-prefetch "Load request cancelled" noise on
  23 pages (41 cancelled requests) and 3 access-control prefetch page errors (prior runs:
  25/2 and 19/1). No real page failed.
- **Live probes and monitoring**: `/admin` and `/portal` localized gates return 307 to login,
  all four login pages return 200 with one form, one `h1` and the Google control; `/api/og`
  returns 200 `image/png`; both R2 media assets return 200 `image/png` and `?w=640` returns
  200 `image/webp`; `/api/jobs/*`, `/api/ai/concierge`, `/api/webhooks/woztell`,
  `/api/stripe/webhook` and `/api/unsubscribe` reject GET with 405; invalid pass returns 404,
  invalid unsubscribe returns 200 recovery, and retired `/launchpad` pages return 404. A
  30-minute Vercel production log query found no HTTP 500 entries. Provider configuration is
  unchanged from the PR #265 read-back (Neon Auth healthy, Stripe 401 `api_key_expired`,
  Resend/Turnstile/cron/AI/Woztell missing).

## Final post-deploy audit (PR #268, deployment `dpl_6K8Fi1yWKgZBkc7oAjyDCWPfj9nn`)

After PR #267, the documentation PR's CI dependency check reported newly published high-severity
advisories affecting the Better Auth and React Email dependency trees. PR #268 updates
Better Auth, its core and Passkey packages to 1.7.16, Better Call to 1.4.5, React Email Render
to 2.3.2, domutils to 4.1.2, and the test environment to jsdom 27.4.0 with patched parse5
and ws. The Neon Auth magic-link calls share a compatibility helper backed by a runtime SDK
test. The footer enquiry heading, brand link and company billing controls now have consistently
spaced, descriptive accessible names.

Both PR and merged-main CI passed, including both test shards, worker tests, typecheck, lint,
the production build, string audit and the production dependency gate. The latter passed
with zero high or critical findings (five moderate advisories remained at check time).
The local production build also generated all 306 static pages after setting a valid local
site URL.

Production was promoted at 21:53 UTC and the public alias was subsequently confirmed serving
`dpl_6K8Fi1yWKgZBkc7oAjyDCWPfj9nn`. The following checks ran after that promotion, with evidence in
the ignored `.tmp/postdeploy-268-20261222/` directory.

- **HTTP and public navigation** (21:57:45 UTC): 170/170 sitemap URLs returned 200 and
  216 internal links had zero failures, with four intentional link redirects.
- **Chromium accessibility and layout** (22:03:25 UTC): 172 pages, including the two retired
  routes with their intended 404 recovery. All 224 axe scans reported zero WCAG 2.2 A/AA
  violations. No overflow, broken images, missing alt attributes or incorrect heading counts.
- **Interactive public journeys:** all 12 existing browser journeys passed.
- **Cross-browser smoke:** Firefox and WebKit each returned 200 on the 28 active routes
  and 404 on the two retired routes. WebKit reported 33 cancelled requests on 22 pages and
  two known prefetch-related page errors. No active page failed navigation.
- **Font and image delivery:** the five primary Chinese pages each loaded two font files;
  the English home loaded one. Both homepages selected the 768w AVIF hero. R2 delivered
  the two sampled PNG images and resized WebP successfully.
- **Hosted authentication:** both localized admin and member login surfaces returned 200.
  The application auth proxy returned 200 for its health and anonymous session routes.
  Authenticated session exchanges and write operations await dedicated production test
  identities.

- **Lighthouse:** the production performance workflow
  [51182023286](https://github.com/YNWAforever/hkwtia/actions/runs/51182023286) ran from
  main `59361bef` after the PR #268 promotion and passed the existing ten-route gate.

## Remaining production configuration and acceptance gaps

These provider dependencies and authenticated acceptance scenarios remain open:

- **Stripe is blocked** by an expired test-mode secret key (`api_key_expired`); the owner must
  replace `STRIPE_SECRET_KEY` (and the publishable keys) with live keys, confirm the live
  webhook secret and startup/corporate price IDs, and add the Individual/Platinum price IDs to
  enable those tiers.
- Production still lacks confirmed configuration and live acceptance for Resend email delivery,
  cron/worker secrets, Turnstile, the concierge/assistant widget, newer paid-tier Stripe price
  IDs, and live AI/Woztell features. Provider-dependent paths were therefore not exercised against
  production; mocked or isolated passes are not counted as live acceptance.
- **Cloudflare account read-back:** R2 bucket listing and live `/api/media` delivery confirm R2
  read capability. The known HKWTIA Worker is a stale `hkwtia-m3-preview` deployment last changed
  on 2026-07-26 with `APP_URL` and `CRON_SECRET` secrets; no HKWTIA queues exist, and production
  has no `CRON_SECRET`. Do not reuse that preview Worker for production; deploy the current
  Worker and web cron secret together, then verify schedules and queue health. The only
  Turnstile widget in the account is `HKSCDA` for `hkscda.vercel.app`; no `hkwtia.vercel.app`
  widget or production key pair exists. Enable Turnstile together with the AI/concierge rollout.
- **No authorized source for the missing secrets:** Vercel Production has 21 variables (R2,
  Neon/Auth, Stripe, app/signing/rate-limit); Preview contains only historical branch-scoped
  entries and Development is empty; GitHub has no repository secrets or variables. The missing
  Resend, Turnstile, cron, concierge, AI and Woztell credentials therefore require the owner or
  provider account.
- **Live authenticated admin/member acceptance remains incomplete:** no production staff or
  member session is available, and prior approval review declined live POST probes. Access
  gates, login surfaces, public journeys and provider read-backs were verified live; admin and
  member write paths remain covered only by the isolated acceptance runs in the companion audit.
  Owner-supplied production test identities and approval for sanctioned live writes are required
  to finish that part of the live verification.
- `/launchpad` and `/zh/launchpad` remain intentionally retired (HTTP 404 with recovery page).

## Authenticated production follow-up — 2026-12-23 UTC

The owner completed sign-in in the in-app browser. The dashboard identified the session as
superadmin and rendered its work queues and entitlement summary. At the time of the checks,
the canonical production alias served the ready PR #269 release from main `5c614376`.
The independent concierge signing secret was present in the Vercel Production environment.

### Staff workspace browser checks

All 26 navigation views rendered a visible page heading in both English and Traditional
Chinese, for 52 authenticated page checks. No visible alert or document-level horizontal
overflow was detected at the browser's current viewport. These checks used the owner's existing
session and read-only navigation.

| Area | Views exercised in both languages |
|---|---|
| Daily work | Dashboard, tasks and search |
| Members and organisations | Members, applications and payments, at-risk queue, batches, contacts, segments, showcase review, member-page review and cohorts |
| Events and payments | Event management and approvals |
| Messages and support | Inbox, campaigns and WhatsApp templates |
| Site content | Announcements, news, page copy, media, partners and Launch Pad partners |
| System and audit | Knowledge and policies, reports and automations |

The English-to-Chinese dashboard switch and Chinese-to-English search switch preserved
authenticated navigation. A search for a unique QA marker returned the intended
no-match state and preserved the query in the URL.

The dashboard's Unassigned, All work and My work controls updated the active scope in the
URL and selected navigation state. Opening an existing canary-labelled application from
the dashboard rendered the application case and its form controls. No case was edited.

The automation health panel displayed `Unknown` and “Expected worker version is not configured”
for its monitored jobs, with no observed poll or completion timestamps. A rendered dashboard
therefore establishes the admin viewing workflow; scheduler operation remains unverified.

### Account and provider prerequisites

- The member editor has no staff-role creation control. The repository's reviewed identity
  boundary excludes role and email changes from that editor. A new member profile requires
  an email-verified provider session. Dedicated test mailboxes must be reachable and controlled
  by the operator before provisioning and sign-in.
- The accessible Stripe dashboard offered a sandbox and other businesses, with no HKWTIA
  account identified in its account switcher. No payment configuration was changed.
- The accessible Resend dashboard did not list an HKWTIA or WiseTech sending domain.
  The domain and its DNS verification remain prerequisites for live delivery.
- Cloudflare and Woztell browser sessions required sign-in. Production Turnstile,
  scheduler, email, AI and WhatsApp configuration variables were still absent in the
  Vercel environment inventory.
- The documented production Neon project has managed Better Auth with magic-link sign-up
  enabled and the canonical HKWTIA trusted origin. The auth email provider is shared SMTP.
  No changes were made to its account directory or authentication configuration in this pass.

The live superadmin read-only baseline is complete for the exposed navigation views.
Dedicated staff and member identities, production write journeys, actual payments,
notifications, AI and verified scheduler execution remain open.

### Dedicated QA identity follow-up — 2026-12-23, 18:22 UTC

The operator supplied a controlled inbox for two distinct test aliases. Both designated
QA identities were created successfully using the official Neon Auth management interface
on the documented production branch. The member identity's normal sign-in form accepted
an email-link request at 18:24 UTC. Receipt and verified member session remain pending.
The staff identity has no application staff entitlement yet; the reviewed staff profile
role process must follow identity verification. No application role, live payment or
provider configuration was changed by these account-directory operations.

### QA member live walk — 2026-12-23, 19:12–19:31 UTC

The in-app browser session was the verified QA member
`laichiwillyjp+hkwtia-qa-member@gmail.com` (Neon Auth subject
`d4864365-3030-4c11-bb3a-edd100f24351`, `emailVerified: true`). Production remained
`dpl_4zR8z47Ah5zQboijGX5b1dxcxooX` on main `5c614376`.

- Before a profile existed, `/member-login?next=/portal` offered **Create member profile**.
  The normal provision action created `profiles.role = member`. The portal then showed the
  honest no-membership recovery, and `/admin` refused staff access in both locales.
- Profile save on `/zh/portal/profile` persisted job title `QA acceptance check` after reload
  and in the production row, then the job title was cleared again. Saving that Chinese page
  also changed the stored profile locale from `en` to `zh-HK`; an English save restored `en`.
- Community join created application `59855a70-0dc6-4ca9-80bb-7edcae00628e` and active
  membership `c9479a0a-6406-4781-9ed9-26b9d1a3c568` with no Stripe customer. The portal
  dashboard, events, directory, documents, billing, applications, company and registrations
  pages then rendered for that membership. Paid checkout was not started.
- Ask WTIA accepted one QA message and failed closed with reference
  `a9dd1c9a-d53d-45cc-a1a3-7014f141446f`. Production logs recorded
  `CONCIERGE_READINESS` code `DISABLED` and HTTP 503 because `AGENTS_ENABLED` is not `true`.
- `/join/complete` told the already signed-in member to sign in. `/portal/tools` renders an
  empty list because `MEMBER_TOOLS` is intentionally empty, with no empty-state sentence.
- The QA staff Auth user `8485ed1d-28b1-42fe-afc7-7ab3440e0694` still has
  `emailVerified: false` and no application profile. A staff magic link was requested at
  19:31 UTC. Staff role grant remains blocked until that identity completes sign-in.
  Production still has no Resend, Turnstile, cron, `AGENTS_ENABLED`, AI or Woztell variables.

### QA staff live walk — 2026-12-23, 19:38–19:50 UTC

The QA staff identity completed magic-link sign-in. Neon Auth then showed
`emailVerified: true` for `8485ed1d-28b1-42fe-afc7-7ab3440e0694`, with no application
profile. A single `staff` profile was created for that verified subject and recorded once
as `profile.staff_provisioned`. The QA member profile stayed `member`, with consent and
directory flags unchanged.

- Reloading `/admin-login` opened `/admin` as `HKWTIA QA Staff` with role Staff.
- All 26 staff navigation views rendered one heading in English and Traditional Chinese
  (52 checks). No error alert, wrong destination, or horizontal overflow was detected at
  the 304–319px browser width. Escape closed the workspace menu and returned focus to the
  menu button.
- Workspace search and the member-list filter both returned only `HKWTIA QA Member`.
  Member 360 showed Community / Active, and the application case showed completed. The
  language switch kept that case open. `/portal` redirected the staff session to `/admin`,
  and a reload kept the staff workspace.
- All work listed unfinished applications and a payment follow-up. Staff tasks listed
  existing canary application cases. No case, note, or member record was edited.
- Background job health remained `Unknown` because the expected worker version is not
  configured. The only Turnstile widget in the signed-in Cloudflare account is still
  `HKSCDA` for `hkscda.vercel.app`. The deployed Worker remains the July preview
  `hkwtia-m3-preview`.
- Local fixes, not yet deployed: profile save now keeps the stored preferred language,
  the empty tools page explains that no tools are configured, and the join confirmation
  no longer tells a signed-in member to sign in.

## Signed-in member verification after PR #270

Production deployment `dpl_HFGJFogtW8oMFkkudxBqUqJWeAtJ` is live on
`https://hkwtia.vercel.app`. The in-app browser session is the verified QA member
`d4864365-3030-4c11-bb3a-edd100f24351`.

- `/zh/portal/tools` shows `目前尚未提供會員工具。`
- `/portal/tools` shows `No member tools are available yet.`
- `/zh/join/complete` shows `你的會籍已生效。請前往會員專區，並選擇第一個活動。`
- `/join/complete` shows `Your membership is active. Open your member portal and pick a first event.`
- Saving the Chinese profile left `profiles.locale` as `en` at `2026-12-23T21:02:15.299Z`.
- Applications, billing, directory, events, documents, and registrations still load.
- `/admin` still denies this member account.
- The confirmation page still offers a Member login link while the member is signed in.
  The follow-up change hides that link for a signed-in viewer.
- Resend still lists only the verified `fimmick.com` domain. `AGENTS_ENABLED`,
  `CRON_SECRET`, model keys, and Woztell credentials remain unset.

## PR #271 deployment and scoped scheduler configuration

PR [#271](https://github.com/YNWAforever/hkwtia/pull/271) merged as main
`a120a8886988e720828028733d7783934181c1ef` and was promoted from its ready main
preview. Production now serves `dpl_8YNXnKsZ1bNU6FVnHScfZgQi98BY`, a redeploy of that build
with the new scheduler environment.

### Signed-in confirmation copy

The QA member session was used again on `https://hkwtia.vercel.app`:

- `/join/complete?membership_id=c9479a0a-6406-4781-9ed9-26b9d1a3c568` shows no
  `Member login` link and keeps the activity lead, WhatsApp opt-in and events links.
- `/zh/join/complete?...` likewise shows no `會員登入` link and keeps the Chinese lead.
- The member tab was returned to `/portal` with the QA member still signed in.

### Turnstile

The Cloudflare account now has a second widget: `HKWTIA` on `hkwtia.vercel.app`
(managed mode). `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` are present in Vercel
Production, and the contact page includes the public site key. The public concierge
shows “Human verification” before sending. No challenge was completed in this pass.

### Cloudflare worker

A separate worker `hkwtia-automation` was deployed from `workers/` with source
`a120a8886988e720828028733d7783934181c1ef`, `APP_URL=https://hkwtia.vercel.app`,
`WORKER_REVISION` set to the same full commit and `WORKER_JOB_ALLOWLIST=rate-limit-cleanup`.
`CRON_SECRET` is stored in Vercel Production and on the worker (value not recorded here).
Vercel Production also has `WORKER_HEALTH_REVISION` set to the same commit and
`WORKER_HEALTH_JOBS=rate-limit-cleanup`. The stale `hkwtia-m3-preview` worker was
left unchanged (last deployment 2026-07-26).

Two scheduled windows were observed:

| UTC start | UTC finish | Outcome | Removed | Worker / web revision |
|---|---|---|---|---|
| 2026-12-24 03:20:30 | 03:20:33 | completed | 26 | `a120a888` / `a120a888` |
| 2026-12-24 03:30:30 | 03:30:32 | completed | 0 | `a120a888` / `a120a888` |

Both rows are in `job_health` with `last_succeeded_at` set and no error code; the matching
`jobs` row for the 03:20 window is `completed` with one attempt. The job route exists and
answers 405 to an unauthenticated GET. A manual authenticated POST probe was declined by
the approval review and was not retried; the evidence above comes from the worker’s own
scheduled runs.

### Remaining owner configuration

- Stripe still needs a valid live secret and publishable key, webhook secret, and the
  Individual/Platinum price IDs. Paid checkout was not started.
- Resend still has only the verified `fimmick.com` domain; no HKWTIA sender is configured.
- Concierge generation remains disabled: `AGENTS_ENABLED`, model keys, and AI budgets are
  unset. Only the safe `rate-limit-cleanup` job is enabled on the worker; effectful jobs
  remain outside the allowlist pending provider credentials and policy approval.
- Woztell credentials and approved templates remain unset.

## Safe worker jobs enabled

On 2026-12-24 the `hkwtia-automation` worker was redeployed with the narrower
allowlist `rate-limit-cleanup,aiops-metrics,engagement-score` (version
`e0454fe0-e27f-4bcd-97fd-8d6e76a6a3c4`, source revision `a120a888`) and
`AUDIT_METRICS_ENABLED=true`. `WORKER_HEALTH_JOBS` in Vercel Production was set to
the same three jobs and production was redeployed as `dpl_5jYF7qeNZshQULzfJcjD9DtQh6m8`
(`https://hkwtia-anjwvnnyp-ynwaforevers-projects.vercel.app`). Homepages returned
200 after the switch.

Observed receipts:

| Job | Schedule | Latest receipt (UTC) | Result |
|---|---|---|---|
| `rate-limit-cleanup` | every 10 min | 18:00:30–18:00:32 | completed; 0 removed |
| `aiops-metrics` | hourly | 18:00:02–18:00:05 | completed; materialized view refreshed |
| `engagement-score` | daily 18:00 | 18:00:46–18:00:49 | completed; scanned 6, skipped 0, upserted 6 |

Between 04:30 and 18:00 UTC the `jobs` table recorded 14 completed `aiops-metrics`
runs, 82 completed `rate-limit-cleanup` runs, one completed `engagement-score` run
and no failed or uncertain runs. `engagement_scores` now holds six scored rows.
Every receipt carries worker revision `a120a888` and web revision `a120a888`.

### Deliberately not enabled

- `chat-retention` can delete or redact conversation and message rows older than 12
  months. Production currently has zero conversations and zero messages, but the
  allowlist change including it was declined by the approval review and was not
  retried. It needs explicit owner approval for the retention scope.
- `approvals-expirer` expires pending approvals older than 72 hours (0 pending today).
- `renewal-runner` enrolls renewal journey steps (no membership has a billing period
  end today).
- `event-cancellation-refunds` needs valid Stripe credentials; email, WhatsApp and AI
  jobs need the providers listed above; flag-gated jobs remain disabled by their
  flags.
- All jobs outside the allowlist stay uninvoked by the worker and are not reported as
  enabled.

## Five safe worker jobs verified — 2026-12-24/25 UTC

The operator then asked to enable the remaining safe jobs. The allowlist was widened to
`rate-limit-cleanup,aiops-metrics,engagement-score,approvals-expirer,renewal-runner`
(worker version `a08533c1-9107-4d3b-a57b-27565a79c95f`, source revision `a120a888`).
Vercel Production `WORKER_HEALTH_JOBS` was set to the same five jobs and production was
redeployed as `dpl_4sU6hNqoUdcnwMgx4VN11sbphR3d`
(`https://hkwtia-hc145uzeb-ynwaforevers-projects.vercel.app`).

Observed receipts (worker and web revision `a120a888` on every row):

| Job | First verified window (UTC) | Outcome | Counters |
|---|---|---|---|
| `approvals-expirer` | 2026-12-24 19:00:03–19:00:05 | completed | scanned 0, expired 0, skipped 0 |
| `renewal-runner` | 2026-12-25 02:00:37–02:00:38 | completed | scanned 0, skipped 0, createdSteps 0, existingSteps 0 |
| `aiops-metrics` | hourly | completed | 22 runs in the 24 h to 02:01 UTC |
| `engagement-score` | 2026-12-24 18:00:46–18:00:49 | completed | scanned 6, skipped 0 |
| `rate-limit-cleanup` | every 10 min | completed | 137 runs in the 24 h to 02:01 UTC |

The signed-in staff view of `/zh/admin/automations` was refreshed after the redeploy.
The five enabled jobs each showed `健康` / `已核實完成` (Healthy / Verified complete) with
worker version `a120a8886988`. The other thirteen rows showed `已停用` (Disabled,
`配置已停用此工作`). The panel also showed nine due and nine upcoming journey steps, with
zero failed or processing jobs.

### Still disabled

- `chat-retention` remains off: it can delete or redact conversation and message rows
  older than 12 months and needs the operator's explicit approval for that scope.
- `journey-runner` remains off because it reads the missing `RESEND_API_KEY` and
  `EMAIL_FROM`; the nine due onboarding journey steps cannot be attempted until a
  sender is configured.
- `approvals-expirer` and `renewal-runner` are now enabled as above; all flag-gated
  and provider-dependent jobs (`whatsapp-send-queue`, `event-notifications`,
  `event-cancellation-refunds`, `showcase-lead-emails`, `ticket-emails`,
  `admin-batches`, `membership-grant-expiry`, `member-import-retention`,
  `retention-analyst`, `board-reporter`, `lead-reminders`) stay disabled.
- Provider credentials remain unchanged: Stripe, Resend, AI and Woztell still require
  owner-supplied live values.
