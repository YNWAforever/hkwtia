# Browser and production-readiness audit — 2026-12-22

## Scope and evidence boundaries

This audit exercised the current checkout at `a734ad766d77bdfdfaf93eaf5b8b9eda7563bc35`,
equal to the refreshed `origin/main` (`feat: two-slide homepage hero slideshow (#257)`).
The prior 31-commit drift and stale lockfile findings in the earlier draft no longer apply.

Two production builds were checked:

- A clean copy of this checkout with `.env.local` absent and every variable named in
  `.env.example` unset. It used the repository's real
  `@neondatabase/serverless` adapter, Next.js 16.4.6, and the committed lockfile.
- An isolated QA build using the real Next.js routes and Server Actions against a
  disposable `pgvector/pgvector:pg17` PostgreSQL container (74 migrations and M1/M2/M3/M5/M6/D4B
  fixtures), with a loopback-only synthetic Better Auth provider mapping five test roles. Only
  this ignored copy used a direct-`pg` Drizzle adapter; the repository remains serverless.

No production database, hosted acceptance identity, or production secret was read or changed.
Stripe, Woztell, Resend, OpenAI, Anthropic, Turnstile, hosted Neon Auth, Cloudflare Workers, and
the Vercel deployment remain outside this local proof. Mock/test-provider passes are not live
provider acceptance evidence.

## Issues fixed

1. **Contact-only imports could never complete.** `markCompletedImportRuns` selected
   `coalesce(p.role, 'system')` where `profiles.role` is the `user_role` PostgreSQL enum.
   PostgreSQL attempted to cast `'system'` to that enum and aborted the transaction with
   `22P02`, leaving the run confirmed and the batch stuck at “Queued”. The query now uses
   `coalesce(p.role::text, 'system')`. The PostgreSQL fixture now uses the production enum,
   and its completed-import assertion verifies the audit actor is `staff`.
2. **Admin tables and forms overflowed phones.** The template registry widened a 375px page
   by 532px in English and 372px in Traditional Chinese, and the application case form widened
   it by 8px. Scroll containment, `min-w-0`/`w-full` form controls, and measured table wrappers
   remove the document overflow while keeping horizontal table access.
3. **Wide admin tables were not operable from the keyboard.** Scrollable regions now have
   accessible names, `tabIndex={0}`, visible focus rings, and scroll shadows that advertise
   off-screen columns. Populated contacts and inbox tables (previously 303/447px and 580/334px
   wider than their containers) now scroll inside labelled regions without widening the page.
4. **The mobile admin header truncated its page title and repeated the account role.** It now
   wraps the full localized page label, hides the duplicate role below `sm` while keeping it in
   the tooltip, and includes a localized public-site link in the mobile drawer.
5. **Touch targets and contrast failed on review/accessibility details.** Showcase review
   controls now meet 44px touch sizes; member outline links use a 50px inline-flex hit area
   instead of 20px inline anchors; public event action-bar and showcase/practical detail labels
   use existing AA-compliant shades.
6. **Personal plan actions had no optimistic feedback.** `OutcomeCard` now reflects a toggle
   immediately, rolls back on rejection, keeps the optimistic state through refresh, and sends
   the server-confirmed version on a quick second action. Unit coverage includes rejection,
   refresh continuity, and consecutive version updates.
7. **The new homepage slideshow over-announced and had contradictory pressed state.** Automatic
   rotation stays silent to assistive technology; manual changes announce once, play/pause no
   longer advertises a stale `aria-pressed`, reduced motion is respected, and mobile controls
   meet touch sizing.
8. **Regression drift and CI blind spots were corrected.** Stale selectors, route lists,
   localization expectations, and retired routes were fixed rather than bypassed. CI now
   collects the Playwright suite before build. Seed documentation now distinguishes M1 plan
   seeding from guarded M2 demo seeding. The member-event publishing walk tags its run-specific
   event and applies the real `/events` tag filter instead of assuming the newest fixture is on
   the unfiltered first page.
9. **The worker toolchain carried avoidable advisories.** Wrangler was updated from 4.114.0 to
   4.176.2 and Vitest from 4.1.10 to 4.1.12 with exact pins and explicit `allowScripts`
   approval for the installed `workerd`/`esbuild` binaries. The worker package now requires
   Node `>=22.19.0` (matching Wrangler), and its audit drops from 11 findings (including one
   critical and seven high) to zero.

## New durable coverage

- `tests/e2e/admin-workspace-journeys.spec.ts`: mobile application-form overflow, scrollable
  template registry, complete localized page title, drawer public-site link, populated
  contacts/inbox table containment, and listing-review touch targets.
- `tests/e2e/portal-member-journeys.spec.ts`: member personal-plan validation, partial progress,
  completion, reload persistence, rollback, and fast repeated toggles in both locales.
- `tests/e2e/public-hero-slideshow.spec.ts`: mobile sizing, manual announcements, no automatic
  announcements, pause/play semantics, and reduced motion.
- `tests/integration/member-import-commit.test.ts` and `admin-batch-fixture.ts`: production
  `user_role` enum and audit-actor assertion for contact-only completed imports.
- `workers/tests/package-contract.test.ts`: package, lockfile, and Wrangler Node engine parity
  at `>=22.19.0`.

## Verification

### Build, static, and dependency gates

| Check | Result |
| --- | --- |
| Clean lockfile install and Next.js build | Passed with Next.js 16.4.6 and the committed lockfile; clean `.env.local`-free build uses the real Neon adapter |
| Clean production build with application environment removed | Passed; 306/306 static pages generated. The build still needs outbound access to `fonts.googleapis.com` (or a cache) because the app uses `next/font/google` |
| `npm run lint` / `npm run typecheck` / `npm run audit:strings` | Passed; visible-string audit scanned 380 TSX files |
| `npm run test:e2e -- --list` | 879 tests in 99 files collected without credentials or a browser |
| Root production dependency audit (`--omit=dev --audit-level=high`) | 0 high, 0 critical, 5 moderate (`drizzle-kit`/esbuild chain and `semver` under `sharp`); no release-blocking advisory remains |
| Worker dependency audit (`npm audit --prefix workers`) | 0 vulnerabilities after upgrade |
| Worker typecheck and tests | Typecheck passed; 7 files, 57/57 tests passed under local `workerd` |

### Unit and PostgreSQL integration

| Check | Result |
| --- | --- |
| Full root Vitest suite | 8,477 passed, 666 skipped, 0 failed (973 passed files, 119 skipped files; 1,092 total) in 809.7s |
| CI/worker contract unit tests after dependency upgrade | 22/22 passed (`worker-cron-contract`, `ci-security-contract`) |
| Member import/commit PostgreSQL integration | 3/3 passed with a disposable PostgreSQL container, including contact-only completion and rollback/skip behavior |

### Browser and accessibility

| Check | Result |
| --- | --- |
| Final current-stack UI smoke | 10/10 passed: admin workspace journeys, member portal journeys, and hero slideshow in English and Traditional Chinese |
| Current-stack recovery and boundary checks | 6/6 passed: no idle admin prefetch, M3 automation console/Member 360 history, staff role revoke/restore denial, member denial at both localized admin consoles, company billing entry without provider subscription, membership-unavailable recovery/sign-out |
| Member event publishing regression | Updated walk passed 6/8 with 2 skips: both localized publishing/approval/public-detail/guest-RSVP walks and filter/cancel cases passed. The two skipped malformed-email probes depend on the six soonest accumulated fixtures containing a guest-form event; a separate probe passed 2/2 and the publishing walk itself registered a guest successfully |
| Admin/member regression suite | 43 passed, 6 hosted-identity skips; local equivalents for those six boundaries passed |
| Full portal experience suite | 133/133 passed, no skips |
| M2 CRM, grants/imports, batches, passes, cancellation, import/export | M2 CRM 11/11; grants/imports 4/4; batches 2/2; D4B pass/check-in 2/2; D4D cancellation 1/1; full import/export 2/2 |
| WhatsApp/messaging mock-provider flows | C1/C2 campaign/inbox workflows 24/24; M3 automation/unsubscribe flows 5/5 with synthetic local tokens. No live message was sent |
| Directory and join/auth flows | Company publish 1/1; public directory filter/JSON-LD 6/6; join auth/invite/resume focused rerun 16/16; portal misc 19 passed with 3 hosted-identity skips |
| Public route/a11y batches | Initial batches exposed stale assertions only: 152/158 and 73/80 (2 intentional skips); after fixes, focused reruns passed 8/8 and 25/25 |
| Manual editor flows | Announcement publish/public/archive, media validation/create/edit/archive, news draft/publish/archive, page-copy draft, member profile, and company profile save/restore passed during this audit |
| Chromium axe sweep | 432 renders (108 templates × 2 locales × 2 widths), zero WCAG 2.2 A/AA violations and no overflow. Four application-queue snapshots were taken before the streamed heading arrived; a settled recheck confirmed exactly one visible `h1` on each route, HTTP 200, and no alert text or runtime errors |
| WebKit 26.5 quick sweep | 104 renders across 26 templates, zero overflow/violations/failed responses. Two `/zh/news` access-control console messages appeared only when Playwright request interception was active; a non-intercepted check at 390px and 768px returned HTTP 200, one heading, and zero errors |
| Firefox 155.0 quick sweep | 104 renders across 26 templates, zero overflow, errors, failed responses, or axe violations |

## Production gate

**Decision:** No unresolved code, layout, accessibility, admin/member function, or local-QA
blocker remains for the locally verifiable scope. **Do not complete a live production flip
until the external owner steps below are evidenced.** A mocked-provider pass, a skipped
hosted-identity case, or a loopback database is not live acceptance.

1. **Deployment prerequisites.** Use Node 20+ for the web app and Node 22.19+ for the Worker
   toolchain. Apply the migrations in their documented order against the production database
   before enabling routes that depend on them. Confirm `RUN_LIVE_WOZTELL` is exactly `0`, blank,
   or unset before deploying; a typo is a startup error by design.
2. **Production configuration review.** Confirm, without printing values, the production
   `DATABASE_URL`, Neon Auth URL/cookie secret, Stripe live keys and price IDs, Resend sender
   and key, Turnstile pair, cron/token secrets, `APP_URL`, and allowed origins. Keep Stripe and
   Woztell test credentials separate from live credentials.
3. **Complete live-provider acceptance in isolated targets.** Record Stripe test-mode checkout,
   refund, and portal walks (D4A/D4C/M5); real Woztell delivery/webhook captures, Meta-approved
   template keys, webhook cap confirmation, PDPO retention answer, and STOP verification across
   member, contact, and journey paths; hosted Neon Auth login/session and Turnstile challenge;
   real Resend delivery; live M4A/M4B AI acceptance with its existing guards; and hosted M5/M6
   acceptance. Follow `docs/integration/phase-c-whatsapp-go-live.md` as the living checklist.
4. **Deploy and watch.** Verify Worker cron triggers, queue age, failed/ambiguous delivery
   counts, import/refund job status, and alert delivery after deploy. Keep the existing
   fail-closed guards for shared databases, expired hosted identities, and live flags.
5. **Residual dependency debt.** The root production graph has five moderate advisories
   (`drizzle-kit`/esbuild transitively through the auth stack and `semver` under `sharp`). None
   is high or critical; schedule a lockfile upgrade rather than forcing a major downgrade.

## Suggested UX next steps

- **Admin tables:** scroll shadows, keyboard focus, and labelled regions are now in place;
  consider sticky key/action columns and a compact density toggle for long queues on phones.
- **Cross-browser CI:** add opt-in Playwright WebKit and Firefox projects for non-mutating
  public smoke cases. The local sweeps are clean, but CI currently declares only Chromium.
- **Streamed headings:** the admin application queue can briefly render without its `h1` before
  Suspense resolves. A stable heading shell or `aria-busy` treatment would avoid a transient
  landmark gap for assistive technology and automated snapshots.
- **Feedback patterns:** extend the member-outcome optimistic/rollback pattern only to other
  versioned actions that have explicit conflict tests and server-confirmed versions.
- **Event discovery:** format, month, organiser, and tag filters work in both locales; add
  keyword search or visible active-filter chips if the event archive continues to grow.
