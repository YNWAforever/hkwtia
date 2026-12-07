# R3 — Member actions and saved outcomes (T22-09 + T22-12A)

Source: `docs/superpowers/plans/2026-10-23-hkwtia-product-development.md`, sections 2.4, 3.3, 3.4 and
Tasks 16 and 18. That plan's R1/R2 work is on main as of 2026-12-07 (supplements, owned-application
paging, plan comparison). Nothing in R3 existed: no action intents, no outcomes, no member-facing
action cards.

Owner decision 2026-12-07: build R3 "actions + outcomes" first; staff case AI (T22-10), MCP
(T22-11) and the acceptance programme (T22-07) stay later.

## Shape

Two PRs, stacked:

1. **Action intents (T22-09).** One server contract for "the assistant prepared it, the member
   confirmed it": prepare → preview → confirm → receipt. The concierge can only *prepare*. Only the
   member's own session can *confirm*, through a server action that resolves its own actor.
2. **Saved outcomes (T22-12A).** `member_outcomes` (a brief plus at most three actions), a
   `/portal/outcomes` page, unfinished outcomes on the portal home, and `save_outcome` added to the
   intent registry once its service and tests exist.

Everything is off unless `HKWTIA_MEMBER_ACTIONS_ENABLED=true`. With the flag off, the concierge
registers no new tool, the server actions return `disabled`, and the outcomes route is a 404, so
merging changes nothing in production until the owner turns it on.

## Contract (PR 1)

Table `member_action_intents`: id, profile_id, company_id (null = personal scope), kind, target_id,
payload (jsonb), payload_hash, source_version, origin (`portal` | `concierge`), conversation_id,
status (`prepared` | `committing` | `committed` | `cancelled` | `failed`), failure_code,
expires_at, commit_request_id, receipt (jsonb), timestamps. Unique (profile_id, commit_request_id).

- `prepareMemberAction(actor, input)`: validates kind, scope and payload through the kind's handler,
  reads the target's current version, and stores the intent with a 10-minute server-clock expiry.
  **No business write.**
- `commitMemberAction(actor, {intentId, expectedPayloadHash, requestId})`: re-checks owner, status,
  expiry, hash and scope, then claims the intent for that `requestId` (`committing`). It runs the
  handler, which must be idempotent on the intent, and records the receipt plus an `audit_events`
  row. The same `requestId` again returns the same receipt; a different one while committing is
  `in_progress`, and once committed it returns the stored receipt.
- `cancelMemberAction(actor, {intentId})`: only from `prepared`; zero business writes.
- `readMemberActionReceipt(actor, {intentId})`: for a lost response. It is the owner's, and a
  `committing` intent asks the handler to recover (for example the supplement service's own
  receipt) before reporting `unknown`.

Kinds:

| kind | PR | scope | handler |
|---|---|---|---|
| `supplement_response` | 1 | personal | existing supplement service; `operationRequestId = requestId`, `expectedVersion = source_version`; also requires `HKWTIA_SUPPLEMENT_WRITES_ENABLED` |
| `support_request` | 1 | personal | `staff_tasks` row kind `member_support_request`, dedupe key `member_action:<intentId>`; prepare refuses when the member already has an open request on the same topic |
| `save_outcome` | 2 | personal or company (owner/admin) | outcome service |
| anything else, including `application_draft`, charge, refund, activate, role change, send | — | — | rejected at prepare with zero writes |

`application_draft` is deliberately unregistered. The join flow already saves drafts through its own
form, and a second write path for the same row is the kind of thing that turns one bug into two.

Concierge: tool `prepare_member_action`, registered only when the flag is on and the turn has a
signed-in `profileId` on the web trigger. Prepared previews collected during the turn ride on the
`done` SSE event as typed `actions`. Turns that end refused or escalated carry none; the intent then
expires untouched. The widget renders typed cards (no HTML, no model URLs) with Confirm and Cancel.
It generates the `requestId` once per card, shows "unknown — check status" on a lost response, and
drops cards when the portal company context changes (context epoch). The server re-validates scope
regardless.

## Outcomes (PR 2)

Table `member_outcomes`: id, profile_id, company_id, kind (`action_plan`), title, brief, actions
(jsonb, 1–3 of {id, title, doneWhen, owner?, dueOn?, status todo|done}), assumptions, source_refs,
version, status derived from actions (saved / in_progress / completed), timestamps.

- `saveMemberOutcome(actor, {scope, draft, requestId})`, idempotent on requestId.
- `listMemberOutcomes(actor, {scope, cursor, limit})`.
- `setOutcomeActionStatus(actor, {outcomeId, actionId, status, expectedVersion, requestId})`, which
  returns a conflict on a stale version.
- Company scope is limited to owner/admin. A plain seat neither reads nor writes company outcomes.
  Personal scope works for members with no company.

### As built (PR 2)

Where the build differs from the sketch above:

- Table `member_outcomes` (migration 0074) uses `created_by` for the creator, has no `kind` or
  `source_refs` column (one kind exists; sources are the free-text `assumptions`), and stores
  `request_id` with a unique index on (created_by, request_id) — that index is the idempotency.
  A check constraint holds the actions array to 1–3 entries.
- Ticking an action takes no requestId: the version guard already makes a retry safe. A retried
  tick whose change already landed returns `updated`, not a conflict.
- Saves and ticks write an `audit_events` row in the same transaction (shape only: scope, count,
  status, version — never the member's own words).
- `save_outcome` and the concierge tool `prepare_outcome_plan` are personal scope only. The
  `/portal/outcomes` page and the dashboard section are personal only too. The service and store
  already handle company scope and are tested for it; company plans need their own confirmation
  copy before they get a UI.
- `/portal/outcomes` returns 404 while `HKWTIA_MEMBER_ACTIONS_ENABLED` is off, and the dashboard
  section is not rendered at all.

## Not in this phase

- A real-provider evaluation of the concierge choosing the tool. Unit tests use a fake runtime; the
  provider run is recorded as NOT_TESTED and the flag stays off until the owner pilots it.
- A supplier/event shortlist inside outcomes: sources are free-text assumptions for now.
- Staff case AI, MCP and the T22-07 acceptance run.

## Verification

Focused tests for each module, then the full unit suite, lint, typecheck, `audit:strings`, build.
Migrations are applied to production only with owner approval, after merge.
