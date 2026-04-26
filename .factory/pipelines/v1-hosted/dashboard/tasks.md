# Factory Dashboard — Task Breakdown

Tasks are grouped into six phases (D1..D6). D1–D3 are the MVP (read-only dashboard + chat + schedules); D4–D6 are daily-driver upgrades. Each task is sized 2–8 hours. Task IDs are `T-D01`..`T-D36`. Tasks are grouped into reviewable PRs at the end of each phase; see the "PR grouping" sections.

## Phase Summary

| Phase | Scope | Tasks | PRs |
|-------|-------|-------|-----|
| D1 | Read-only dashboard (fleet, canvas, timeline, fanout, logs, approvals, auth) | T-D01..T-D11 + T-D03b | 3 PRs |
| D2 | Chat surface (ChatSessionWorkflow, intent parser, chat UI) | T-D12..T-D17 | 2 PRs |
| D3 | Schedules (Temporal Schedules wiring, CRUD UI, calendar) | T-D18..T-D22 | 2 PRs |
| D4 | Multi-user polish (inbox, presence, comments, mentions, audit) | T-D23..T-D28 | 2 PRs |
| D5 | Native shell (Tauri menubar, hotkey, notifications, packaging) | T-D29..T-D33 | 2 PRs |
| D6 | Event triggers (GitHub webhook, Slack slash, config UI) | T-D34..T-D37 | 1 PR |

Total: 37 tasks, 12 PRs.

---

## Dependency Overview

```
T-D01 (frontend scaffold)
  |
  +-- T-D02 (OIDC PKCE backend + session) ---+
  |                                          |
  +-- T-D03 (SSE hub + LISTEN/NOTIFY) --------+
  |       |                                  |
  |       +-- T-D03b (SSE event emission) ---+
  |       |       |                          |
  |       +-- T-D07 (fanout grid) -----------+
  |       +-- T-D08 (log tail) --------------+
  |                                          |
  +-- T-D04 (dashboard_store + migrations) --+
  |                                          |
  +-- T-D05 (fleet table + filters) ---------+
  +-- T-D06 (stage timeline) ----------------+
  +-- T-D09 (approval banner + reject verb) -+
  +-- T-D10 (auth integration in frontend)  -+
  +-- T-D11 (docker-compose + CI + deploy)  -+
                                              |
                                              v
                                            D1 DONE (MVP read-only)

T-D12 (ChatSessionWorkflow skeleton)
  +-- T-D13 (intent parser activity)
  +-- T-D14 (chat API handlers + SSE)
  +-- T-D15 (chat UI thread + plan cards)
  +-- T-D16 (multi-modal message renderers)
  +-- T-D17 (chat history persistence)
       |
       v
     D2 DONE

T-D18 (schedules API + Temporal ScheduleClient)
  +-- T-D19 (schedule CRUD UI)
  +-- T-D20 (schedule run history + detail)
  +-- T-D21 (schedule calendar view)
  +-- T-D22 (overlap policy UI + cron preview)
       |
       v
     D3 DONE (MVP SHIPPABLE)

T-D23 (inbox API + schema)
  +-- T-D24 (inbox UI)
  +-- T-D25 (presence channel + sweeper)
  +-- T-D26 (comments API + UI)
  +-- T-D27 (mentions + notifications)
  +-- T-D28 (audit trail API + UI)
       |
       v
     D4 DONE

T-D29 (Tauri shell scaffold)
  +-- T-D30 (global hotkey + quick launcher)
  +-- T-D31 (native notifications)
  +-- T-D32 (file drop + OIDC handoff)
  +-- T-D33 (packaging + signing)
       |
       v
     D5 DONE

T-D34 (webhook ingestion framework)
  +-- T-D35 (GitHub trigger)
  +-- T-D36 (Slack trigger)
  +-- T-D37 (trigger config UI)
       |
       v
     D6 DONE
```

Parallelization notes:

- **T-D02 (OIDC backend) is only a hard prerequisite for tasks that touch user identity** — specifically T-D09 (approval banner, needs `sub` on signals), T-D10 (frontend auth integration), T-D23..T-D28 (inbox, presence, comments, mentions, audit — all per-user), T-D02 itself, and any task that writes audit rows.
- **T-D03 (SSE hub), T-D04 (store + migrations), T-D05 (fleet table), and T-D06 (stage timeline) can be built in parallel with T-D02**, as long as they develop against the existing API-key auth middleware and a stub `sub` on the context until T-D02 lands. This unblocks four engineers on D1 from day one instead of serializing behind OIDC.
- Within D1 the SSE-consumer tasks (T-D07, T-D08) still depend on T-D03 and T-D03b landing first.
- Across phases, D2, D3, D4 can be started in parallel by different engineers once D1 lands. D5 depends on D2 (for hotkey-launcher chat).

---

## Phase D1 — Read-Only Dashboard

### T-D01: Frontend scaffold (web/)

**What:** Create the `web/` directory with Vite + React + TS + Tailwind + shadcn/ui + TanStack Router/Query + Zustand using the **Bun toolchain** (npm-compatible single binary). Produce a minimal running app with a placeholder `/fleet` route.

**Toolchain prereq:** install Bun via `curl -fsSL https://bun.sh/install | bash`. Pin via `"packageManager": "bun@1.x.x"` in `web/package.json`. Editor/IDE integration is unchanged (Bun reads `package.json`, runs Vite/Vitest/ESLint/Tailwind/PostCSS/shadcn unmodified).

**Files (new):**
- `web/package.json`, `web/vite.config.ts`, `web/tailwind.config.ts`, `web/postcss.config.js`, `web/tsconfig.json`
- `web/bun.lockb` (binary lockfile, committed to git)
- `web/index.html`, `web/src/main.tsx`, `web/src/App.tsx`, `web/src/routes/fleet.tsx`
- `web/src/api/client.ts` (fetch wrapper with JWT + CSRF)
- `.gitignore` — add `web/node_modules`, `web/dist`

**Scaffolding commands:**
- `bun create vite@latest web -- --template react-ts`
- `cd web && bun add -D tailwindcss postcss autoprefixer && bunx tailwindcss init -p`
- `bunx shadcn@latest init`
- Scripts in `web/package.json`: `"dev": "vite"`, `"build": "vite build"`, `"test": "vitest"`, `"lint": "eslint ."`. All run via `bun run <script>`.

**Acceptance:**
- `bun install && bun run build` inside `web/` produces a `dist/` bundle.
- `bun run dev` serves a running app on :5173 with a fleet placeholder page.
- `go:embed web/dist` compiles inside `server/server.go` behind a build tag.
- CI job uses `oven-sh/setup-bun@<full-commit-sha>  # pin to a vetted SHA at adoption time, not a major/tag version` then runs `bun install --frozen-lockfile && bun run build` on every PR touching `web/`. **Pinning rationale:** `setup-bun` is a build tool that runs arbitrary code on every CI run, so a compromised tag would give an attacker code execution inside CI. Pin by SHA and bump explicitly after vetting; do not track `@v1`.

**Escape hatch (Node fallback):** Bun is deliberately reversible. If a Bun-specific issue blocks a contributor, `cd web && rm bun.lockb && npm install` falls back to Node with the same `package.json` — no other changes required. Document this in the CLAUDE.md note (below) so the option is discoverable.

**`bun.lockb` review tax and mitigation.** `bun.lockb` is a binary lockfile, so dependency additions/bumps do not produce human-readable diffs in `git diff` or on GitHub's PR view. This is a real code-review hazard — a reviewer cannot eyeball whether a PR added a new transitive dep, changed a pinned version, or introduced a typosquat. Mitigations, in preference order:
- **(a) Preferred — text lockfile.** Bun 1.1.x and later support `bun install --save-text-lockfile`, which writes a human-diffable `bun.lock` text file alongside (or instead of) the binary `bun.lockb`. Check the pinned Bun version against the Bun changelog at adoption time. If the pinned version supports it, make `bun.lock` the canonical committed lockfile and add the text flag to the install script; `bun.lockb` becomes a local cache artifact and is `.gitignore`'d.
- **(b) Fallback — explicit PR discipline.** If the pinned Bun version does not yet support the text lockfile, require every PR that changes `bun.lockb` to call out in the PR description exactly which dependencies changed and why, with `bun pm ls --all` output pasted in. This is weaker than (a) and should be revisited at every Bun version bump.

The CLAUDE.md note added by this task must document both options and name which one is currently in force.

**Note:** This is the first JavaScript toolchain in the Factory repository. The task must also add Bun install + `bun install` / `bun run build` instructions (Bun version, lockfile policy, `web/node_modules` ignore, Node fallback escape hatch) to the root `CLAUDE.md` Build Commands section so that future contributors and AI assistants discover them. Reference the existing Go build commands block as the model.

**Rationale for Bun over Node/pnpm or Deno:** npm-compatible single binary; ~10x faster install (~3-5s vs 45-60s) compounding across CI and onboarding; no version-manager fatigue (no nvm/Volta/Corepack); smaller CI cache footprint; feels like a Go tool (one binary, fast startup). Reversible to Node in <5 minutes if needed. Deno was considered but its npm-compat layer has rough edges for React/Vite/PostCSS tooling that would cost Principal-SDE-hours debugging instead of building Factory.

**Rough sizing:** small

---

### T-D02: OIDC PKCE backend + session + CSRF

**What:** Implement the OIDC PKCE auth flow in `server/dashboard_oidc.go`, session cookie, access JWT issuance, refresh, and CSRF double-submit cookie. Reuse the Track E JWT verifier.

**Files:**
- `server/dashboard_oidc.go` (new)
- `server/dashboard_session.go` (new)
- `server/server.go` — mount `/api/v1/auth/*`, extend `authMiddleware` to accept OIDC JWT in addition to API key
- `migrations/000_dashboard_sessions.sql` (new)
- `server/dashboard_oidc_test.go` (new)

**Acceptance:**
- `POST /api/v1/auth/oidc/start` returns an auth URL with PKCE code challenge.
- `GET /api/v1/auth/oidc/callback` exchanges the code, issues session cookie + JWT + CSRF token.
- `authMiddleware` accepts either existing API key or OIDC JWT.
- CSRF token validated on every state-changing dashboard route; GETs/SSE exempt.
- Unit tests cover PKCE state verification, token exchange failure, CSRF mismatch.
- Dev mode uses a stub OIDC provider when Track E real verifier is not yet wired.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D03: SSE hub + pipeline events endpoint

**What:** Build the in-memory SSE fanout hub and the `/api/v1/pipelines/{name}/events` endpoint. The hub is fed by Postgres `LISTEN/NOTIFY` on `dashboard_events` (rows written by T-D03b) and `log_lines` (rows written by T-D08). Ring buffer and `Last-Event-ID` replay implemented here. **No Temporal long-poll is in the main path** — see architecture §5.1. An optional fallback history poller exists behind `dashboard.fallback_history_poll` config for debugging only.

**Files:**
- `server/dashboard_events.go` (new)
- `server/dashboard_hub.go` (new) — `Hub`, `pipelineChannel`, `subscriber`, ring buffer (`dashboard.sse.ring_size`, default 1000)
- `server/dashboard_listen_notify.go` (new) — single Postgres `LISTEN` connection, routes notifications to `pipelineChannel`
- `server/dashboard_fallback_poll.go` (new, optional) — Temporal history translation to events, off by default
- `server/dashboard_events_test.go` (new)

**Acceptance:**
- Subscribing to a pipeline replays ring events with `seq > Last-Event-ID` then attaches to the live stream.
- A test that inserts a row into `dashboard_events` and issues `pg_notify` sees the event delivered to a subscribed client within 50ms.
- Ring size and idle window are read from config (`dashboard.sse.ring_size`, `dashboard.sse.idle_window`) with defaults of 1000 and 60s.
- Heartbeat uses `time.NewTicker` allocated outside the select loop (see architecture §5.3).
- Slow consumer is closed after buffer overflow with a `slow-consumer` sentinel event.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D03b: SSE event emission activity (temporal/)

**What:** Add a new `EmitPipelineEventActivity` to `temporal/activities.go` (or a new `temporal/emit_events.go`). Call it from `PipelineWorkflow`, `WorkOrderWorkflow`, and `executeAssemblerWithQualityGates` at every state transition (see architecture §5.1 and §5.4 for the canonical list of emission points). The activity writes a row to the `dashboard_events` Postgres table and issues `pg_notify('dashboard_events', pipeline_name)`. This replaces the earlier 1Hz Temporal Query poll proposed in an earlier draft of T-D07.

**Files:**
- `temporal/emit_events.go` (new) — `EmitPipelineEventActivity` + `PipelineEvent` type
- `temporal/workflows.go` — emission calls at stage boundaries
- `temporal/work_order.go` — emission calls at WO and gate boundaries
- `migrations/007_dashboard_events.sql` (new) — `dashboard_events` table declared `PARTITION BY RANGE (created_at)` with `(pipeline, seq)` unique index; creates the initial weekly partition covering the current week
- `server/dashboard_events_rollover.go` (new) — daily rollover task registered on the `factory server` worker loop that creates next-week's partition and drops partitions older than `dashboard.events.retention_days` (default `7`, configurable)
- `temporal/emit_events_test.go` (new)

**Acceptance:**
- Activity is idempotent keyed by `(pipeline, seq)` — replay of the workflow never produces duplicate rows. The `(pipeline, seq)` unique index is the safety net; the test below proves the activity logic is correctly idempotent across workflow replays and retries.
- **Idempotency test (`testsuite`):** a `testsuite` test forces a workflow replay by making `EmitPipelineEventActivity` return an error on the first invocation and succeed on the retry, then asserts that exactly one row exists for the `(pipeline, seq)` pair. A second test replays the entire workflow history from scratch and asserts no duplicate rows are produced.
- Writing a row fires `NOTIFY dashboard_events, pipeline_name`.
- Workflow unit tests (using `testsuite`) verify that every existing stage/WO transition produces exactly one emission.
- **Retention / partitioning:** migration `007_dashboard_events.sql` creates the `dashboard_events` table as a `PARTITION BY RANGE (created_at)` parent plus an initial weekly partition. The follow-up rollover task (daily cron on the `factory server` worker loop) creates next-week's partition if missing and drops partitions older than `dashboard.events.retention_days` (default `7`). A unit test fast-forwards the clock, runs the rollover, and asserts that stale partitions are dropped and the next partition is created. Retention window is read from config; default `7` days.
- Ships before T-D07 and T-D08 so the hub has a source to tail.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D04: dashboard_store interface + Postgres migrations

**What:** Define the `DashboardStore` interface and a Postgres implementation. Bring up migrations `001`..`006`. Wire into `factory server --migrate`.

**Files:**
- `server/dashboard_store.go` (new) — interface with methods for chat, inbox, comments, presence, audit, schedules_meta
- `server/dashboard_store_pg.go` (new)
- `server/dashboard_store_test.go` (new) — in-memory test double
- `migrations/001..006_*.sql` (new)
- `cmd/migrate.go` (new) — `factory migrate` subcommand

**Acceptance:**
- `factory migrate --dsn <pg-url>` creates all tables.
- Interface has methods for: `InsertChatMessage`, `ListChatMessages`, `InsertInboxItem`, `ListInbox`, `InsertComment`, `ListComments`, `UpsertPresence`, `SweepPresence`, `InsertAudit`, `InsertScheduleMeta`, `ListSchedulesMeta`, etc.
- Unit tests run against a dockerized Postgres in CI.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D05: Fleet table + filters

**What:** Build the fleet view route with a sortable, filterable pipeline table. Backend extends `GET /api/v1/pipelines` with status/owner/repo/stage filters and pagination.

**Files:**
- `server/handlers.go` — extend `handleListPipelines` with query params
- `web/src/routes/fleet.tsx` (new)
- `web/src/components/fleet/PipelineTable.tsx` (new)
- `web/src/components/fleet/FilterBar.tsx` (new)
- `web/src/api/pipelines.ts` (new)

**Acceptance:**
- Table shows name, owner, status, stage, duration, cost, last activity, PR link.
- Filters persist in URL query string.
- Clicking a row navigates to `/pipelines/:name`.
- Stuck-pipeline badge appears on pipelines with no activity > 30 min while active.
- Sort by any column.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D06: Stage timeline component

**What:** Build the `StageTimeline` React component. Subscribes to pipeline events and renders Refinery → Deployer with per-stage status, duration, attempt count.

**Files:**
- `web/src/components/canvas/StageTimeline.tsx` (new)
- `web/src/state/pipelineState.ts` (new) — Zustand slice for per-pipeline state
- `web/src/sse/useEvents.ts` (new) — SSE subscription hook
- `web/src/routes/pipelines/$name.tsx` (new)

**Acceptance:**
- Component renders six stages with correct active/completed/failed visual states.
- Live updates on `stage.started`/`stage.completed` within 1 second.
- Click a stage opens a drawer with artifacts and model usage.
- Unit tests with mock SSE.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D07: Assembler fanout grid + WO drawer

**What:** Build the `FanoutGrid` and `WorkOrderDrawer`. Backend endpoint `GET /api/v1/pipelines/{name}/work-orders` reads `PipelineState.WorkOrders` via Temporal query.

**Files:**
- `server/dashboard_workorders.go` (new) — query handler
- `web/src/components/canvas/FanoutGrid.tsx` (new)
- `web/src/components/canvas/WorkOrderDrawer.tsx` (new)
- `web/src/components/canvas/DiffViewer.tsx` (new) — codemirror-based

**Acceptance:**
- Grid shows one card per WO with gate 1/2/3 status, retry count, token spend.
- Failed WOs float to the top.
- Clicking a card opens a drawer with per-attempt diffs and gate outcomes.
- Live updates on `wo.gate.passed`/`wo.gate.failed` events.
- **Degraded mode (explicit acceptance criterion):** ships with a fallback rendering path when T-H14 per-WO persistence is unavailable — the grid shows one card per work order but **omits gate status badges** and shows only "in progress" or "completed" from child workflow events. The component must detect missing per-WO fields in the API response and render this degraded layout without errors. An integration test covers the degraded path against a server built without T-H14.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D08: Log tail component + backend stream

**What:** Build the log tail component and the backend bridge from `flog` to SSE. Workers write structured logs to a per-pipeline Postgres `log_lines` table; the hub tails via `LISTEN/NOTIFY`.

**Files:**
- `flog/pg_sink.go` (new) — optional Postgres sink for workers
- `server/dashboard_logs.go` (new) — `GET /api/v1/pipelines/{name}/logs` historical window
- `server/dashboard_events.go` — add `log.line` emission via `LISTEN`
- `web/src/components/canvas/LogTail.tsx` (new) — virtualized, sticky-pause on scroll-up

**Acceptance:**
- Structured log lines appear in the log tail within 500ms of worker emission.
- Historical window returns last 500 lines on mount.
- Filter by stage, WO ID, level.
- Virtualized list handles 2000 lines without jank.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D09: Approval banner + reject verb

**What:** Build the `ApprovalBanner` component. Backend adds `POST /api/v1/pipelines/{name}/reject` which sends a reject-with-feedback signal to the workflow. Both approve and reject write audit rows with `sub` and comment.

**Files:**
- `temporal/signals.go` — add `SignalReject`
- `temporal/workflows.go` — handle reject signal in gate wait
- `server/handlers.go` — extend `handleApprove` with comment/source; add `handleReject`
- `web/src/components/canvas/ApprovalBanner.tsx` (new)
- `web/src/components/canvas/ArtifactRenderer.tsx` (new) — Markdown + diff

**Acceptance:**
- Banner appears when `state.Status == "waiting"` with the gate artifact rendered.
- Approve/Reject buttons send signal with `sub` and optional comment.
- Audit row written.
- Reject triggers workflow retry at the current stage with feedback injected (reuses existing reject-with-feedback path).
- Unit tests for workflow behavior on reject.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D10: Frontend auth integration + route guards

**What:** Wire OIDC login flow into the frontend. Add route guards, automatic refresh, and CSRF header injection.

**Files:**
- `web/src/api/auth.ts` (new)
- `web/src/routes/login.tsx` (new)
- `web/src/components/common/RequireAuth.tsx` (new)
- `web/src/api/client.ts` — inject `Authorization` and `X-CSRF-Token`
- `web/src/sse/useEvents.ts` — use `POST /api/v1/sse-token` fallback for native EventSource; prefer fetch polyfill with header

**Acceptance:**
- Unauthenticated users are redirected to `/login`.
- Silent refresh renews JWT before expiry without disrupting active SSE streams.
- CSRF token attached to all state-changing calls.
- SSE subscriptions survive token refresh via reconnect with new token.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D11: Docker-compose + CI + deploy

**What:** Add a docker-compose stack (factory server + Temporal dev + Postgres + fake OIDC) for local dev and Playwright. Add CI jobs for backend and frontend. Embed `web/dist` in the server binary via `go:embed`.

**Files:**
- `docker-compose.dashboard.yaml` (new)
- `.github/workflows/dashboard.yml` (new)
- `server/dashboard_embed.go` (new) — `//go:embed web/dist`
- `web/tests/e2e/smoke.spec.ts` (new) — Playwright smoke

**Acceptance:**
- `docker compose -f docker-compose.dashboard.yaml up` brings up the stack.
- Playwright smoke test logs in, sees the fleet page, opens a running pipeline, and asserts stage timeline updates.
- CI runs unit + Playwright on every PR touching `web/` or `server/dashboard_*`.
- Production build of `factory server` embeds `web/dist`.

**Rough sizing:** small (see phase summary for relative scale)

**D1 PR grouping:**
- **PR-D1a**: T-D01, T-D02, T-D04, T-D11 (scaffold, auth, store, deploy) — foundational.
- **PR-D1b**: T-D03, T-D03b, T-D05, T-D06, T-D10 (SSE hub + emission activity, fleet, timeline, auth frontend).
- **PR-D1c**: T-D07, T-D08, T-D09 (fanout grid, logs, approvals).

---

## Phase D2 — Chat Surface

### T-D12: ChatSessionWorkflow skeleton (dispatch-only)

**What:** Implement `ChatSessionWorkflow` as the **dispatch-only** half of the chat backend described in architecture §4. The workflow accepts `SignalDispatchPlan{plan_id}`, loads the plan via `LoadPlanActivity`, and no-ops with a stub `DispatchActivity` at this stage. It is **not** responsible for intent parsing or message persistence — those happen synchronously in the HTTP handler (T-D14). ContinueAsNew at 1000 dispatches or 24h idle.

**Files:**
- `temporal/chat_session.go` (new)
- `temporal/chat_session_test.go` (new)
- `temporal/signals.go` — add `SignalDispatchPlan`, `QueryChatState`
- `temporal/worker.go` — register workflow

**Acceptance:**
- Workflow starts with `ChatSessionInput`.
- Signal `dispatch-plan` looks up the plan and calls a stub `DispatchActivity`.
- Query `chat-state` returns recent dispatched plan IDs.
- ContinueAsNew fires at the **1000-dispatch** threshold or 24h idle, verified with `testsuite`.
- Idle timer is cancelled on every incoming signal and recreated inside the select loop (determinism — see architecture §4.5). A `testsuite` test replays the workflow and asserts no non-determinism errors.
- The workflow performs no direct IO; all DB writes go through activities.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D13: Intent parser function + dispatcher activity

**What:** Implement `IntentParser` as a **plain Go function** in `server/dashboard_chat.go` (or a new `chat/intent.go` package) that calls the model via `roles.chat_intent` and returns a `ChatIntentPlan` with a `Destructive` flag. It is **not** a Temporal activity — it runs synchronously inside the HTTP handler for `POST /api/v1/chats/{id}/messages`. Activity semantics (heartbeat, retry policy, task-queue routing, workflow-scoped timeouts) add no value for a synchronous HTTP-scoped call and only add overhead. Implement `DispatchActivity` as a real Temporal activity that executes confirmed plans via the same internal dispatch functions the CLI/REST handlers use. If `DispatchActivity` needs to re-parse a plan (e.g. a follow-up confirm mutates args), it calls the same `IntentParser` function directly — no activity wrapper required, since the function is process-local and reentrant.

**Files:**
- `server/dashboard_chat.go` (new) or `chat/intent.go` (new) — `IntentParser` function
- `server/dashboard_chat_test.go` (new) — unit tests for the parser function
- `temporal/chat_activities.go` (new) — `DispatchActivity` only
- `temporal/chat_activities_test.go` (new)
- `config/config.go` — add `roles.chat_intent`

**Acceptance:**
- `IntentParser` is a plain Go function, not registered with the Temporal worker. It produces structured plans for representative inputs ("start a feature pipeline for X", "approve Y", "what's the status of Z").
- The HTTP handler in T-D14 calls `IntentParser` directly, not via `workflow.ExecuteActivity` or an activity shim.
- `DispatchActivity` reuses the same internal functions as `handleStartPipeline`, `handleApprove`, etc.
- Network errors inside `IntentParser` return plain Go errors the handler maps to HTTP 502/504; parse errors return HTTP 400. `DispatchActivity` keeps the existing `classifyError` retry policy.
- Unit tests mock the model provider.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D14: Chat API handlers + SSE (HTTP sync + workflow confirm)

**What:** Backend endpoints for chat sessions, message append, confirm, and SSE stream. Implements the split described in architecture §4: messages and intent parsing are synchronous HTTP, confirm is the only path that touches Temporal.

**Files:**
- `server/dashboard_chat.go` (new)
- `server/dashboard_chat_test.go` (new)
- `server/dashboard_events.go` — extend hub with `chat.message` events

**Acceptance:**
- `POST /api/v1/chats` creates a row in `chat_sessions`. Does NOT start a workflow.
- `POST /api/v1/chats/{id}/messages` is a plain HTTP handler that (a) writes the user message to `chat_messages`, (b) synchronously calls the `IntentParser` function from T-D13 (a plain Go call — no workflow, no activity shim), (c) writes the returned plan as a new row, and (d) returns `{message, plan}` to the client. No Temporal involvement whatsoever.
- `POST /api/v1/chats/{id}/confirm` starts `ChatSessionWorkflow` if not running and signals `dispatch-plan` with the plan ID.
- `GET /api/v1/chats/{id}/events` streams messages and dispatch outcomes live.
- Audit row written on every confirmed dispatch.
- Test: a /messages call returns a plan within 1 second without any Temporal interaction.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D15: Chat UI thread + plan confirmation card

**What:** Frontend ChatThread component with message list, composer, and the plan confirmation card.

**Files:**
- `web/src/components/chat/ChatThread.tsx` (new)
- `web/src/components/chat/IntentPreview.tsx` (new)
- `web/src/components/chat/Composer.tsx` (new)
- `web/src/routes/chat.tsx` (new) — global chat
- `web/src/routes/pipelines/$name/chat.tsx` (new)

**Acceptance:**
- Global chat opens at `/chat`, spawns new pipelines.
- Per-pipeline chat tab on canvas.
- Plan cards render with Confirm/Edit/Cancel.
- Destructive verbs always require confirmation.
- Slash commands (`/approve`, `/pause`, etc.) bypass intent parsing.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D16: Multi-modal message renderers

**What:** Build renderers for each message kind: text, code, Markdown, diff, status card, approval card, log tail, mention, system.

**Files:**
- `web/src/components/chat/messages/TextMessage.tsx` (new)
- `web/src/components/chat/messages/DiffMessage.tsx` (new)
- `web/src/components/chat/messages/StatusCardMessage.tsx` (new)
- `web/src/components/chat/messages/ApprovalCardMessage.tsx` (new)
- `web/src/components/chat/messages/LogTailMessage.tsx` (new)
- `web/src/components/chat/messages/index.ts`

**Acceptance:**
- All renderers pass Storybook (optional) or Vitest snapshot tests.
- Diff renderer is read-only and syntax-highlighted.
- Approval card embeds the ApprovalBanner component.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D17: Chat history persistence

**What:** Persist chat messages to Postgres via `DashboardStore.InsertChatMessage`. Load history on thread mount via `GET /api/v1/chats/{id}/messages` with pagination.

**Files:**
- `server/dashboard_chat.go` — history pagination
- `web/src/api/chat.ts` — history query + infinite scroll

**Acceptance:**
- Messages survive server restart.
- Infinite scroll loads older messages in pages of 50.
- Message ordering preserved by server-assigned `seq`.

**Rough sizing:** small (see phase summary for relative scale)

**D2 PR grouping:**
- **PR-D2a**: T-D12, T-D13, T-D14, T-D17 (backend chat + workflow + persistence).
- **PR-D2b**: T-D15, T-D16 (chat UI).

---

## Phase D3 — Schedules

### T-D18: Schedules API + Temporal ScheduleClient wiring

**What:** CRUD endpoints wrapping `client.ScheduleClient`. Persist metadata to `schedules_meta`.

**Files:**
- `server/dashboard_schedules.go` (new)
- `server/dashboard_schedules_test.go` (new)

**Acceptance:**
- Create, list, get, update, delete schedules via API.
- Cron validation server-side.
- Overlap policy maps to Temporal enum.
- Pause/resume endpoint works.
- Audit rows on every mutation.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D19: Schedule CRUD UI

**What:** Schedule list and form.

**Files:**
- `web/src/routes/fleet/schedules.tsx` (new)
- `web/src/routes/fleet/schedules/$id.tsx` (new)
- `web/src/components/schedules/ScheduleForm.tsx` (new)

**Acceptance:**
- List shows all schedules with status, next fire time, owner.
- Form supports cron, interval, overlap, TZ, catchup window.
- Pause/resume buttons.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D20: Schedule run history + detail

**What:** Show last N fire results for each schedule, linked to resulting pipelines.

**Files:**
- `server/dashboard_schedules.go` — `GET /api/v1/schedules/{id}` with run history
- `web/src/components/schedules/RunHistory.tsx` (new)

**Acceptance:**
- Detail page shows last 20 fires with status, start time, pipeline link.
- Live update via SSE `schedule.fired` event.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D21: Schedule calendar view

**What:** Calendar on fleet view showing next 7 days of scheduled runs, merged with active pipelines.

**Files:**
- `web/src/components/fleet/ScheduleCalendar.tsx` (new)

**Acceptance:**
- Calendar renders slots for scheduled runs.
- Click a slot opens the schedule detail.
- Cron-to-next-fire-times computed client-side via `cronstrue` + a small interval generator.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D22: Overlap policy UI + cron preview

**What:** Form-level UX: cron preview (next 5 fires), overlap policy tooltips, TZ picker.

**Files:**
- `web/src/components/schedules/CronPreview.tsx` (new)
- `web/src/components/schedules/OverlapPicker.tsx` (new)

**Acceptance:**
- Cron preview updates on every keystroke.
- Invalid cron shows inline error.
- Overlap policy options include human-readable descriptions.

**Rough sizing:** small (see phase summary for relative scale)

**D3 PR grouping:**
- **PR-D3a**: T-D18, T-D20 (backend).
- **PR-D3b**: T-D19, T-D21, T-D22 (frontend).

**MVP SHIPPED** after D3.

---

## Phase D4 — Multi-User Polish

### T-D23: Inbox API + schema consumers

**What:** `GET /api/v1/inbox` + background job that populates inbox rows on gate pause, mentions, CC, and stuck detection.

**Files:**
- `server/dashboard_inbox.go` (new)
- `server/dashboard_inbox_populator.go` (new) — subscribes to SSE hub internally

**Acceptance:**
- Inbox returns owned, awaiting-approval, mentioned, and stuck pipelines.
- Sorted by urgency.
- Unread counts tracked.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D24: Inbox UI

**What:** Sidebar inbox with unread counts, full inbox route.

**Files:**
- `web/src/routes/inbox.tsx` (new)
- `web/src/components/inbox/InboxList.tsx` (new)
- `web/src/components/common/Sidebar.tsx` — extend with inbox badge

**Acceptance:**
- Inbox updates live via `/api/v1/users/me/events` SSE.
- Clicking an item navigates to the pipeline.
- Mark-as-read on visit.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D25: Presence channel + sweeper

**What:** Presence heartbeat (client → `PATCH /api/v1/presence`), presence SSE events, Postgres sweeper goroutine.

**Files:**
- `server/dashboard_presence.go` (new)
- `web/src/sse/usePresence.ts` (new)
- `web/src/components/canvas/PresenceAvatars.tsx` (new)

**Acceptance:**
- Avatars appear on canvas for users currently viewing.
- Heartbeat every 15s.
- Sweeper deletes stale rows every 10s.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D26: Comments API + UI

**What:** Threaded comments scoped to pipeline, stage, or WO.

**Files:**
- `server/dashboard_comments.go` (new)
- `web/src/components/canvas/CommentThread.tsx` (new)
- `web/src/routes/pipelines/$name/comments.tsx` (new)

**Acceptance:**
- Comments persist to Postgres.
- Reply-to-comment threading works.
- Comments linkable via deep link.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D27: Mentions + notifications

**What:** `@user` mention parser, mention index, inbox notification on mention.

**Files:**
- `server/dashboard_mentions.go` (new)
- `web/src/components/chat/MentionAutocomplete.tsx` (new)

**Acceptance:**
- Typing `@` in chat or comments opens an autocomplete.
- Mentioned user receives an inbox item.
- Mention rendering styles in message renderers.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D28: Audit trail API + UI

**What:** `GET /api/v1/pipelines/{name}/audit` returning audit rows; UI panel on canvas.

**Files:**
- `server/dashboard_audit.go` (new)
- `web/src/components/canvas/AuditTrail.tsx` (new)

**Acceptance:**
- Audit panel shows actor, verb, target, timestamp, source.
- Filterable by verb.
- Exportable as JSON (button).

**Rough sizing:** small (see phase summary for relative scale)

**D4 PR grouping:**
- **PR-D4a**: T-D23, T-D24, T-D28 (inbox + audit).
- **PR-D4b**: T-D25, T-D26, T-D27 (presence, comments, mentions).

---

## Phase D5 — Native Shell (Tauri)

### T-D29: Tauri shell scaffold

**What:** Create `tauri/` with Rust + Tauri v2. Embed the same React bundle. Menubar icon that opens a popover to the dashboard.

**Files:**
- `tauri/src-tauri/Cargo.toml` (new)
- `tauri/src-tauri/tauri.conf.json` (new)
- `tauri/src-tauri/src/main.rs` (new)

**Acceptance:**
- `cargo tauri dev` launches a menubar app showing the dashboard.
- Points at `http://localhost:8080` in dev.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D30: Global hotkey + quick launcher

**What:** Register `Cmd-Shift-F` (Ctrl-Shift-F on Windows/Linux) to open a small quick-launcher window wired to global chat.

**Files:**
- `tauri/src-tauri/src/hotkey.rs` (new)
- `web/src/routes/quick-launch.tsx` (new) — minimal chat composer

**Acceptance:**
- Hotkey opens the launcher from any app.
- Typing and pressing Enter sends to global chat intent parser.
- ESC closes.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D31: Native notifications

**What:** Subscribe to `/api/v1/users/me/events` from the Rust shell. Fire native notifications on inbox-relevant events. Click-through deep-links into the canvas.

**Files:**
- `tauri/src-tauri/src/notifications.rs` (new)

**Acceptance:**
- macOS notifications fire for: gate waiting, stuck, failed, PR merged.
- Click opens the main window on the correct canvas.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D32: File drop + OIDC handoff

**What:** File drop on menubar icon forwards paths to the chat composer. OIDC PKCE runs in system browser with `factory://` URL handler; refresh token stored in macOS Keychain.

**Files:**
- `tauri/src-tauri/src/file_drop.rs` (new)
- `tauri/src-tauri/src/oidc.rs` (new)

**Acceptance:**
- Dropped files show up as attachments in the global chat composer.
- OIDC login flow works end-to-end in the shell.
- Tokens in Keychain, not plain files.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D33: Packaging + signing

**What:** Build, code-sign, and notarize the macOS app. Produce a DMG. CI job.

**Files:**
- `.github/workflows/tauri-release.yml` (new)
- `tauri/scripts/sign.sh` (new)

**Acceptance:**
- `cargo tauri build` produces a signed, notarized `.dmg`.
- CI uploads artifact on tag.

**Rough sizing:** small (see phase summary for relative scale)

**D5 PR grouping:**
- **PR-D5a**: T-D29, T-D30, T-D31 (shell + hotkey + notifications).
- **PR-D5b**: T-D32, T-D33 (auth handoff + packaging).

---

## Phase D6 — Event Triggers

### T-D34: Webhook ingestion framework

**What:** Generic trigger dispatcher. `POST /api/v1/triggers/{source}`. Verifies signatures per source. Matches trigger rules, starts pipelines.

**Files:**
- `server/dashboard_triggers.go` (new)
- `server/dashboard_triggers_test.go` (new)
- `migrations/007_triggers.sql` (new)

**Acceptance:**
- Trigger rules stored in Postgres.
- Signature verification per source.
- Dry-run mode logs without starting pipelines.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D35: GitHub trigger

**What:** GitHub webhook signature verification, event type matching (PR labeled, issue opened, push to branch), rule DSL.

**Files:**
- `server/triggers_github.go` (new)
- `server/triggers_github_test.go` (new)

**Acceptance:**
- Matching events start the configured pipeline with event payload as input.
- Non-matching events are ignored with a log line.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D36: Slack slash command trigger

**What:** Slack request signing, slash command parser, response posting back to channel.

**Files:**
- `server/triggers_slack.go` (new)
- `server/triggers_slack_test.go` (new)

**Acceptance:**
- `/factory run <pipeline> <input>` starts a pipeline.
- Immediate 200 with "starting..." response.
- Follow-up message with pipeline link.

**Rough sizing:** small (see phase summary for relative scale)

---

### T-D37: Trigger config UI

**What:** Triggers CRUD UI under fleet view.

**Files:**
- `web/src/routes/fleet/triggers.tsx` (new)
- `web/src/components/triggers/TriggerForm.tsx` (new)

**Acceptance:**
- Create, list, edit, delete triggers.
- Dry-run toggle.
- Rule DSL editor with preview of recent matched events.

**Rough sizing:** small (see phase summary for relative scale)

**D6 PR grouping:**
- **PR-D6**: T-D34, T-D35, T-D36, T-D37 (single PR for triggers).

---

## Parallelization Matrix

| Can run in parallel | With | Notes |
|---|---|---|
| T-D03, T-D04, T-D05, T-D06 | each other | All depend only on T-D01 + T-D02 |
| T-D07, T-D08 | each other | Both depend on T-D03 |
| Phase D2, D3, D4 | each other | Once D1 merges, three engineers can own one phase each |
| T-D29..T-D33 (D5) | any other phase | Tauri shell does not touch server routes beyond what D1/D2 provide |
| T-D34..T-D37 (D6) | any other phase | Triggers are additive backend + a single new UI route |

Strictly serial:
- T-D01 → T-D02 → everything else in D1
- T-D12 → T-D13 → T-D14 → T-D15 in D2
- T-D18 → T-D19, T-D20, T-D21 in D3
- T-D29 → T-D30, T-D31, T-D32 → T-D33 in D5

---

## Rough Sizing

Per CLAUDE.md, specs do not carry time estimates. Relative sizing only:

- **D1** is the largest phase (11 tasks + T-D03b) and is the MVP read-path foundation.
- **D2, D3, D4** are each roughly half the size of D1 and can run in parallel after D1 merges.
- **D5 (Tauri shell)** and **D6 (triggers)** are comparable to D3 in scope and are independent of each other.

MVP = D1 + D2 + D3. Full v1 dashboard = D1..D6.
