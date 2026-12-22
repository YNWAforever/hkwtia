# WTIA Platform

The WTIA public platform is a bilingual Next.js App Router site for the Hong Kong Wireless Technology Industry Association. M0 ships the server-rendered public route surface in English and Traditional Chinese (`/` and `/zh`); M1 adds self-service membership, Stripe billing, company seats, and an authenticated member portal; M2 adds the staff-only Admin CRM; M3 adds deterministic member journeys, campaigns, provider boundaries, scheduled jobs, and staff automation operations. M4A adds the bilingual, provider-neutral AI Concierge with durable web and WhatsApp conversations, citations, approvals, telemetry, and retention. M5 adds the member Showcase directory, review workflow, public detail pages, request-intro leads, view debounce, and sitemap indexing. M6 adds the Launch Pad cohort programme, deterministic funding-scheme picker, guarded application flow, staff Kanban, audit trail, and public Gone Global graduate badge.

## Requirements

- Node.js 20+ and npm for the Next.js application
- Node.js 22.19+ for tooling in `workers/` (required by Wrangler 4.176.2)
- A copy of `.env.example` saved as `.env.local` for local overrides (public M0 pages can run with only `NEXT_PUBLIC_SITE_URL`; M1 database/auth/billing flows require the corresponding server variables)

```sh
npm install
npm run dev
```

Open `http://localhost:3000/` or `http://localhost:3000/zh`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm test` | Run the Vitest unit suite |
| `npm run test:e2e` | Run Playwright browser tests |
| `npm run test:e2e -- tests/e2e/m1-acceptance.spec.ts` | Run deterministic M1 acceptance contracts (live mode is credential-gated) |
| `npm run test:e2e -- tests/e2e/m2-admin-crm.spec.ts` | Run M2 browser acceptance; authenticated tests require isolated Neon/Auth credentials |
| `npm run test:e2e -- tests/e2e/m3-automations.spec.ts` | Run M3 Preview acceptance; tests skip safely when the isolated URL, credentials, or confirmation tokens are absent |
| `npm run test:e2e -- tests/e2e/m5-showcase.spec.ts` | Run deterministic M5 Showcase contracts; live Preview browser checks require explicit isolated credentials |
| `npm run audit:strings` | Reject unapproved visible JSX literals |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run strict TypeScript checking |
| `npm run build` | Create the production build |
| `npm run test:lighthouse` | Run Lighthouse CI on the ten URLs in `lighthouserc.js`: `/`, `/membership`, `/events`, `/programmes`, `/partners`, each in both locales |
| `npm run db:migrate` | Apply Drizzle migrations from `drizzle/` using `DATABASE_URL` |
| `npm run db:seed` | Idempotently seed the four M1 membership plans |
| `npm run db:seed:demo` | With `DEMO_ACCEPTANCE_SEED=true`, seed the guarded deterministic M2 CRM demo data |
| `npm run db:seed:m1` / `npm run db:seed:m2` | Run one seed layer directly |
| `npm run db:seed:m3` | Reconcile the deterministic M3 acceptance fixture using explicit `DATABASE_URL` and `M3_SEED_NOW` |
| `npm run db:seed:m4a` | Replace the scoped M4A KB namespace and reconcile the fixed isolated acceptance fixture |
| `npm run db:seed:m4a-knowledge` | Load only the real funding-scheme sources into the M4A KB namespace; safe in production |
| `npm run db:seed:m5` | Reconcile the opt-in synthetic M5 Showcase fixture in an isolated database |
| `npm run db:seed:m6` | Reconcile the opt-in synthetic M6 Launch Pad fixture in an isolated database |
| `npm test -- tests/integration/m4a-acceptance.test.ts` | Run deterministic M4A acceptance; the database case needs the explicit opt-in gate |
| `npm run eval:concierge` | Run 25 deterministic bilingual Concierge golden cases offline |
| `npm run eval:concierge:live` | Run separately authorized live-provider evals only when every live guard is present |
| `npm test --prefix workers` | Run the isolated Cloudflare automation Worker tests |
| `npm run typecheck --prefix workers` | Type-check the isolated Cloudflare automation Worker |
| `npm run deploy:preview --prefix workers` | Deploy the Preview-only automation Worker |

For a production-style local check:

```sh
npm run build
npm run start
```

Set `PLAYWRIGHT_BASE_URL` or `LHCI_BASE_URL` when browser or Lighthouse checks should target an already running Preview/production deployment. Never commit populated environment values.

The M1 acceptance evidence template is [`docs/m1-acceptance.md`](./docs/m1-acceptance.md). The deterministic acceptance contracts run without credentials; the real Neon/Stripe preview flow is enabled only when isolated `DATABASE_URL_TEST` and Stripe test variables are present.

The M2 evidence is [`docs/m2-acceptance.md`](./docs/m2-acceptance.md). For an authenticated demo, migrate and seed an isolated Neon branch, create test-only Neon Auth staff/member accounts mapped to the seeded profiles, set the seven names documented there, and run the focused M2 Playwright file. Storage state is written only below ignored `test-results`; never copy production database or Auth credentials into the test environment.

## M5 Showcase acceptance

M5 database seeding is intentionally opt-in and isolated. Set `DATABASE_URL` and
`DATABASE_URL_TEST` to the same already-migrated, non-production Neon branch,
set `M5_ACCEPTANCE_SEED=true`, and keep `NODE_ENV` away from production before
running:

```sh
npm run db:migrate
npm run db:seed:m5
```

The seed reconciles only the owned synthetic Showcase companies/listings under
the `m5-showcase-acceptance-v1` key, uses an advisory lock, and never truncates
or mutates M1–M4C data. Do not point it at a shared or Production database, and
do not print or commit database credentials.

The deterministic M5 contract suite can run without credentials:

```sh
npm test -- tests/unit/m5-schema-contract.test.ts tests/unit/m5-contracts.test.ts tests/unit/m5-repository.test.ts tests/unit/m5-seed.test.ts tests/unit/m5-member-listing.test.tsx tests/unit/m5-admin-review.test.tsx tests/unit/m5-public-showcase.test.tsx tests/unit/m5-leads.test.ts tests/unit/m5-request-intro-form.test.tsx tests/unit/m5-views.test.ts tests/unit/sitemap.test.ts
npm run test:e2e -- tests/e2e/m5-showcase.spec.ts
```

The browser file always runs pure contract checks; live member/staff/public
flows skip unless `PLAYWRIGHT_BASE_URL`, `M5_ACCEPTANCE_EMAIL`, and
`M5_ACCEPTANCE_PASSWORD` are explicitly set for an isolated non-Production
Preview. See [`docs/m5-acceptance.md`](./docs/m5-acceptance.md) for the evidence
record and remaining credential-gated scenarios.

## M6 Launch Pad acceptance

M6 uses a separate, explicitly authorized acceptance seed. Set `DATABASE_URL`
and `DATABASE_URL_TEST` to the same migrated isolated database,
`M6_ACCEPTANCE_DATABASE_HOST_ALLOWLIST` to its exact normalized hostname, and
`M6_ACCEPTANCE_SEED=true` before running `npm run db:seed:m6`. The guard
rejects Production mode, a missing/mismatched test URL, or an unlisted host;
it does not prove that an allowlisted non-Production host is isolated. The
operator must make that confirmation before use. The seed only reconciles the
synthetic `m6-launch-pad-acceptance-v1` scope.

The managed browser command starts the actual Next development server with
Webpack. The funding mapping runs without credentials; the durable journey is
credential-gated and uses only an explicitly seeded isolated runtime:

```powershell
npm.cmd run e2e -- tests/e2e/m6-launch-pad.spec.ts
```

The mutating real-route journey is intentionally restricted to the managed
loopback server: its Playwright configuration maps the runtime
`DATABASE_URL` to the isolated `DATABASE_URL_TEST`. If
`PLAYWRIGHT_BASE_URL` is set (including a Vercel Preview or separately started
loopback), this spec runs only the funding contract and skips the two mutating
tests, so direct database assertions cannot accidentally target an unverified
hosted/shared/Production runtime. The managed journey requires the M6 seed
guard, an allowlisted `DATABASE_URL_TEST`, M6 test-only member/staff email and
password variables (`M6_TEST_MEMBER_*` and `M6_TEST_STAFF_*`), and synthetic
company display-name variables. See
[`docs/m6-acceptance.md`](./docs/m6-acceptance.md) for the fixture answers,
journey demonstration, and verification record.

## M3 acceptance

The M3 seed is intentionally opt-in. Set `DATABASE_URL` to an isolated,
currently migrated test or Preview database and set `M3_SEED_NOW` to one
explicit ISO-8601 instant that includes `Z` or a numeric timezone offset. Then
run:

```sh
npm run db:seed:m3
```

The seed uses fixed, visibly synthetic identities under `m3.example.test`,
derives its Day-7 and renewal D-14 rows from the controlled Hong Kong calendar
day, and reconciles only its fixed fixture scope in one advisory-locked
transaction. Do not point it at a shared or production database.

The Postgres acceptance suite runs its five destructive cases only when
`DATABASE_URL_TEST` is a valid TLS Neon URL,
`M3_ACCEPTANCE_ALLOW_DESTRUCTIVE` is exactly `isolated-preview`, and
`M3_ACCEPTANCE_EXPECTED_DB_HOST` exactly matches the normalized hostname parsed
from that URL. The guard rejects production-looking hosts and reuse of the
runtime database before opening a connection or cleaning any rows. Without
`DATABASE_URL_TEST`, the cases are collected and reported as skipped; with a
configured URL but an incomplete or mismatched guard, collection fails closed.
Migrate the isolated database before running the focused integration file.
Provider calls remain local: email uses the test transport, and WhatsApp uses
credential-free mock mode.

For browser acceptance, deploy the same seeded database to an isolated Preview,
map test-only staff and member Auth accounts to the seeded profile IDs, and set
`PLAYWRIGHT_BASE_URL`, `M3_E2E_ALLOWED_ORIGIN`, the four `M3_TEST_*` credential
names, and both `M3_TEST_UNSUBSCRIBE_TOKEN_*` names outside the repository.
For a remote run, the allowlisted origin must exactly match a preview-safe
HTTPS `*.vercel.app` target; `https://hkwtia.vercel.app`, remote HTTP, and
arbitrary hosts are rejected before credentials or unsubscribe tokens are
used. Loopback targets are exempt from the remote allowlist. Set
`VERCEL_SHARE_TOKEN` only when the validated Preview is protected; it provides
Preview authentication and never authorizes the target. Generate unsubscribe
confirmation tokens from that Preview's signing configuration and never commit
populated values.

For the read-only public suites and Lighthouse against a protected Preview, turn
a share link into a browser session instead. Mint the share URL from the Vercel
dashboard (deployment → Share) or the Vercel tooling, then run
`VERCEL_SHARE_URL=<share-url> node scripts/vercel-preview-session.mjs`. It
visits the link once and writes `.playwright/preview-state.json` (Playwright
storage state) and `.playwright/preview-cookie.txt` (the `_vercel_jwt` cookie
header), printing only the Preview origin. Then run
`PLAYWRIGHT_BASE_URL=<preview> PLAYWRIGHT_STORAGE_STATE=.playwright/preview-state.json npm run test:e2e -- <read-only specs>`
and
`LHCI_BASE_URL=<preview> LHCI_COOKIE_FILE=.playwright/preview-cookie.txt npm run test:lighthouse`
(a remote base URL skips Lighthouse's local server). Both files expire with the
share link, live under the git-ignored `.playwright/` directory, and must never
be committed or pasted into a report. The script prints only its own error
codes; a navigation failure is reported as `VERCEL_SHARE_URL_NAVIGATION_FAILED`
because Playwright's own message would quote the share link.

Lighthouse copies the `Cookie` header into every report it writes
(`lhr.configSettings.extraHeaders`), so a run with `LHCI_COOKIE_FILE` set has
`lighthouserc.js` select the filesystem target instead of the public one — do
not pass `--upload.target` on the `lhci autorun` CLI for a cookie run, since a
CLI flag overrides the rc file's `upload.target` and would silently restore the
public upload. Its reports land in the
git-ignored `.lighthouseci/` (Lighthouse's own working directory) and
`.playwright/lighthouse` (the output directory). Those reports embed the session
cookie, must be deleted together with the session files, and are never shared.
The evidence record for a cookie run cites the category scores, never a report
link or file; the public `temporary-public-storage` upload stays only for the
cookie-less local run. With a session cookie, `LHCI_BASE_URL` must be an HTTPS
`*.vercel.app` Preview; `https://hkwtia.vercel.app` and any other host are
rejected before the cookie is read into the config.

## M3 Preview automation Worker

The isolated [`workers`](./workers) package contains the Preview-only Cloudflare Cron Worker. It invokes the authenticated Next.js job routes and does not own journey or delivery state. Its UTC triggers are:

- Hourly: journey runner and approval expirer
- 02:00: renewal runner
- 18:00: engagement-score runner

Cloudflare fires matching overlapping cron expressions as separate events. Each HTTP attempt uses manual redirect handling and a fixed 10-second deadline; redirect responses fail without following their `Location` target.

Configure these Worker bindings in Cloudflare Preview:

- `APP_URL`: the canonical HTTPS origin of the matching Vercel Preview deployment. Plain HTTP is accepted only for `localhost` development.
- `CRON_SECRET`: the same non-empty bearer secret configured on the matching Next.js Preview deployment.

Keep both values out of `wrangler.toml` and committed environment files. Add them interactively without placing real values in shell history:

```sh
cd workers
npx wrangler secret put APP_URL --env preview
npx wrangler secret put CRON_SECRET --env preview
cd ..
```

Install and verify the Worker independently from the root application:

```sh
npm ci --prefix workers
npm test --prefix workers
npm run typecheck --prefix workers
```

After Preview bindings and the matching Next.js Preview are ready, deploy only the isolated Preview Worker:

```sh
npm run deploy:preview --prefix workers
```

## M4A AI Concierge operations

M4A adds the provider-neutral bilingual Concierge for web and WOZTELL
WhatsApp. Keep `AGENTS_ENABLED=false` for initial setup and rollback. The
agent runs only when the value is exactly `true`; disabled turns still create
a zero-cost `agent_runs` record and a scoped leave-message staff task without
constructing a provider or embedding client.

Configure server-only values from `.env.example`. Never place populated
provider, database, cookie, webhook, Turnstile, or approval values in source
control. `CONCIERGE_COOKIE_SECRET` must be an independent high-entropy secret,
not the Neon Auth cookie secret.

Apply and seed an isolated environment in this order:

```sh
npm run db:migrate
npm run db:seed:m1
npm run db:seed:m2
# M3 is optional for an M4A-only fixture and retains its own M3_SEED_NOW guard
npm run db:seed:m3
npm run db:seed:m4a
```

`db:seed:m4a` requires `OPENAI_API_KEY` because knowledge vectors use the live
embedding adapter, plus the same isolation guard as M3/M5/M6: set `DATABASE_URL`
and `DATABASE_URL_TEST` to the same already-migrated, non-production database
and set `M4A_ACCEPTANCE_SEED=true`. It replaces the entire `m4a-core-v1` KB
namespace with the funding-scheme sources plus fixed acceptance sources,
reconciles the fixed `m4a-acceptance-member` and two `m4a-*` events, and clears
only that synthetic member's Concierge approval/task residue. It never
truncates or cleans M1-M3 fixtures.

`db:seed:m4a` cannot run against production, by design — it reconciles a
synthetic member and two fictional events. Loading the real funding-scheme
sources into a production knowledge base is a separate command:

```sh
npm run db:seed:m4a-knowledge
```

It needs only `DATABASE_URL` and `OPENAI_API_KEY`, takes no isolation flag, and
is safe to run in production for the same reason `db:seed:m1` is: everything it
writes is real configuration. It seeds `M4A_FUNDING_SOURCES` and nothing else —
it never touches `profiles` or `events`, and
`tests/unit/seed-guard-boundary.test.ts` fails if `scripts/seed-m4a-knowledge.ts`
ever gains a reference to the acceptance fixture.

Both commands call `replaceNamespace`, which replaces `m4a-core-v1` rather than
merging into it. That is what makes the production command safe — the namespace
ends up holding exactly the real sources — but it also means running
`db:seed:m4a-knowledge` against an acceptance database drops the acceptance
sources. Re-run `db:seed:m4a` there to restore them.

The deterministic acceptance and evaluation gates require no external
credentials:

```sh
npm test -- tests/integration/m4a-acceptance.test.ts
npm run eval:concierge
npm run build
# In another terminal, serve the production build with the normal required
# production variables pointed at isolated/non-live values, plus both exact gates:
APP_URL=http://localhost:3000 M4A_DETERMINISTIC_ACCEPTANCE=true M4A_DETERMINISTIC_ACCEPTANCE_AUTHORIZED=true npm run start
# Then target that local production server (the gate rejects non-loopback hosts):
PLAYWRIGHT_BASE_URL=http://localhost:3000 npm run test:e2e -- tests/e2e/concierge.spec.ts
```

The acceptance suite uses an in-memory persistence boundary and deterministic
provider behind the real Concierge service/runtime/tool composition. The
production-build browser gate requires both exact flags above, rejects any
non-empty `VERCEL` or `VERCEL_ENV`, and requires `APP_URL` to be a loopback
origin that exactly matches the request origin. Only `localhost`, `127.0.0.1`,
or `::1` are accepted, so a hosted runtime or forged localhost request URL
cannot activate it. The boundary performs no provider, database, email,
WOZTELL, or deployment network calls. Set `RUN_DATABASE_TESTS=true` and `DATABASE_URL_TEST` only for an
explicitly isolated, migrated test database; this separately enables the fixed
fixture reconciliation case.

Live model evaluation is a distinct manual action and requires all of
`RUN_LIVE_AI_EVALS=true`, `RUN_LIVE_EVALS=1`,
`LIVE_AI_EVALS_AUTHORIZED=true`, and the selected provider key before running
`npm run eval:concierge:live`. Ordinary CI and commits use only the
deterministic evaluator.

Production enablement remains blocked until named business and technical
approvers have recorded prompt/policy approval in the release ticket, both
WOZTELL templates (`concierge_follow_up_en` and
`concierge_follow_up_zh_hk`) are approved with the exact two body parameters,
and live acceptance is separately authorized. Live WhatsApp also requires
`RUN_LIVE_WOZTELL=1`; set `WOZTELL_APPROVED_TEMPLATE_KEYS` only to template
keys confirmed approved by WOZTELL. Both send paths read that allowlist — the
concierge reply and, since B-5, the journey runner — so a registered but
unapproved key never reaches WOZTELL, and the journey step delivers by email
alone. Bilingual templates are approved as a pair
(`wtia_event_reminder_24h_{en,zh_hk}`): approving one half does not make the
runner write to the other language's members in the approved language. The live acceptance fixture has its own
`RUN_LIVE_WOZTELL_ACCEPTANCE=1` gate and
`WOZTELL_ACCEPTANCE_APPROVED_TEMPLATE_KEYS` allowlist.

Chat retention is invoked by the authenticated daily retention job and removes
Concierge transcript data at the twelve-month cutoff in bounded, idempotent
batches. `CRON_SECRET` must match the caller; verify dry-run counts before the
first production mutation.

Rollback does not require a schema downgrade:

1. Set `AGENTS_ENABLED=false` and redeploy, which preserves leave-message
   handling and zero-cost run evidence.
2. Set `RUN_LIVE_WOZTELL` to `0`, or remove it, and remove live template
   allowlisting. Since C-9 it is parsed as `"0" | "1"`: any other value is a
   startup error rather than a silent downgrade to mock mode, so "a non-`1`
   value" is no longer a rollback instruction.
3. Stop the retention scheduler while investigating; do not reverse or
   truncate additive migrations.
4. Restore the prior application deployment if needed. Preserve conversations,
   `agent_runs`, pending approvals, staff tasks, and audit evidence for review.

## Deployment

The repository is configured for Vercel. Import the GitHub repository, set the variables listed in `.env.example` through the Vercel project settings, and deploy the branch. Preview deployments should use a safe public URL. Configure isolated Neon and Stripe test variables before exercising authenticated M1 flows; the build remains safe without runtime credentials.

Before promotion, run the repository gates:

```sh
npm run audit:strings
npm test
npm run lint
npm run typecheck
npm run build
npm run test:e2e
npm audit --omit=dev --audit-level=high
```

## Repository guidance

See [`AGENTS.md`](./AGENTS.md) for i18n, accessibility, server-component, test, commit, and secret-handling conventions.

## 2026-09-26 audit remediation branch

The implementation and release evidence are in [`docs/audits/hkwtia-2026-09-26/`](./docs/audits/hkwtia-2026-09-26/). Read `finding-status.md` for F01–F25, `verification.md` for commands actually run and skips, `decisions.md` for policy gates, and `release-runbook.md` for the additive migration and rollback order. The [staff guide](./docs/audits/hkwtia-2026-09-26/staff-guide.md) covers search, batch preview/retry, import, grants, ticket resend, cancellation and check-in in an isolated Preview.

The manual [audit acceptance workflow](./.github/workflows/audit-acceptance.yml) runs disposable PostgreSQL transaction/concurrency tests and bilingual public Playwright checks against a supplied HTTPS Preview URL. It rejects the production alias. Its public job does not exercise authenticated Stripe, Neon Auth or real delivery; those require the isolated environment and test credentials recorded in the runbook. All new effect flags default off.

Audit remediation communication controls and staged activation: see [staff guide](docs/audits/hkwtia-2026-09-26/staff-guide.md) and [release runbook](docs/audits/hkwtia-2026-09-26/release-runbook.md). MEMBER_COMMUNICATION_BATCH_ENABLED defaults off; batch execution creates reviewed campaign drafts and does not authorize sending to live members.

The audit workflow also offers `run_authenticated` in the `audit-isolated` environment. Its preflight and report checker fail missing credentials and skipped tests. The controlled batch retry case requires the isolated scheduled batch worker paused; see the release runbook for the exact secret/flag mapping. `AUDIT_METRICS_ENABLED` adds aggregate job/webhook/worker correlation logs; `scripts/audit-alert-check.ts` rehearses proposed alerts locally without sending notifications. Import payload cleanup is default-off behind `MEMBER_IMPORT_RETENTION_ENABLED`, with configurable day values and an authenticated dry run. No production activation is implied.

The attendee CSV continuation uses the same batch engine and private download route. Apply additive migration 0050 before its web/worker code; EVENT_ATTENDEE_EXPORT_ENABLED defaults false and EVENT_ATTENDEE_EXPORT_TTL_MINUTES defaults to 30. When enabled, the worker materializes the current event/search preview and the download serves an owner-scoped expiring artifact. See the runbook before enabling or rolling back this operation.
