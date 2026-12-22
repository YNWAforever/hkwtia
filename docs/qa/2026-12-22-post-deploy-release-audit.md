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

Each promotion used `vercel promote <main-preview> --scope ynwaforevers-projects`; after the
alias flipped, `https://hkwtia.vercel.app` was verified to serve the promoted build (HTML preloads,
route font files, AVIF hero, immutable font cache header). No production database, secret, or
provider configuration was changed by this work.

## Performance: Lighthouse gate

### Final production run (main `7ca1df4a`, deployment `dpl_BCqWo9h1NVowJCqYA9uRUfzPxjid`)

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
| `/zh` | 94, 92, 92 | 94 | 1366 ms | 3242 ms | 63 ms | 0 |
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
- **Known residual:** `/zh/events` requests one extra 14 KB base shard
  (`core-home-membership-programmes…woff2`) about a second into load, right after an
  IntersectionObserver-driven layout of a `content-visibility: auto` section. Every rendered
  glyph on the page is covered by the route font or `latin` (checked across text nodes,
  placeholders, alt text and attributes); widening the route font range in an intercepted-CSS
  experiment did not remove the request. The route still scores 96–98 in production with a
  113.7 KiB cold-load font payload.

## Post-deploy live audit

All checks below are read-only against `https://hkwtia.vercel.app`; fixtures and provider tests
stayed in their isolated environments. The final HTTP audit, route-font/hero check and Lighthouse
gate ran against the final deployment `dpl_BCqWo9h1NVowJCqYA9uRUfzPxjid` (`7ca1df4a`). The 172-page
browser/axe sweep, the 12 interactive journeys and the cross-browser smoke ran against
`dpl_HZvLzfz4yUR8ifG7EXTBbeTF5xfT` (`ccab6009`) before the two font-only follow-ups; those two PRs change
no visible DOM (the hidden marker span became a small inline script that sets the same attribute on
`<html>`, and nine alt-text glyphs were added to two route fonts), and the final deployment was
re-verified for fonts, hero, sitemap/links and Lighthouse. Raw evidence remains in the ignored
`.tmp/postdeploy-final-20261222/` directory and the GitHub Actions artifacts.

- **Sitemap and links** (`http-audit.mjs`, final deployment): robots and sitemap HTTP 200;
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
- **Route fonts and hero in a real browser** (Playwright, 412px @ 1.75 DPR, final deployment):
  `/` loads 1 font (`latin`), `/zh` 2 (`latin` + `route-home`), `/zh/membership` 2,
  `/zh/programmes` 2, `/zh/partners` 2, `/zh/events` 3 (the residual described above);
  `data-core-font` is set on `<html>` before the header, computed `h1` family is the route
  family, no failed responses or console errors. `/zh/news` keeps loading the sharded base
  family and `extended` on demand. `/` and `/zh` select the 768w AVIF hero
  (`image/avif`, 36,161 bytes, HTTP 200); the route font responds `font/woff2` with
  `Cache-Control: public, max-age=31536000, immutable`.
- **Cross-browser smoke** (30 routes each): Firefox matches the pre-release baseline exactly
  (only the two intentional `/launchpad` 404 probes). WebKit shows the same pre-release
  prefetch-cancelled ("Load request cancelled" / access-control prefetch) notes on the same
  kind of RSC prefetches; every page returned HTTP 200.

## Remaining production configuration and acceptance gaps

These are owner/provider items, not code regressions, and remain outside this live pass:

- Production still lacks confirmed configuration and live acceptance for Resend email delivery,
  cron/worker secrets, Turnstile, the concierge/assistant widget, newer paid-tier Stripe price
  IDs, and live AI/Woztell features. Provider-dependent paths were therefore not exercised against
  production; mocked or isolated passes are not counted as live acceptance.
- `/launchpad` and `/zh/launchpad` remain intentionally retired (HTTP 404 with recovery page).
- The `/zh/events` extra base-shard request noted above is the only known remaining performance
  anomaly; it does not affect the Lighthouse gate (production 96–98, lab 94).
