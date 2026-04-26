# Factory Dashboard — Product Requirements

## Overview

The Factory Dashboard is a browser-based operator console for Factory v1.0 hosted mode. It is the human-facing counterpart to the CLI and Temporal workers — a chat-first, pipeline-native UI where operators start, observe, approve, schedule, and intervene on pipelines without leaving a single tab.

Factory v1.0 replaced file-backed state with Temporal workflows (FR-H1). The dashboard turns those workflows into a first-class user surface. It is not a thin wrapper over Temporal Web UI and not a generic chat app bolted onto a backend. It is "Claude Code for pipelines": the chat pane *is* the control plane, the pipeline canvas *is* the debugger, and the fleet view *is* the ops console.

**Key shift:** v1.0 CLI users drive pipelines with `factory run`, `factory approve`, `factory status`. Dashboard users drive the same pipelines via a chat thread bound to each pipeline, a live stage timeline, a per-work-order fanout grid, and a per-user inbox of pending approvals. The CLI remains the power-user surface; the dashboard complements it without replacing it.

**Dashboard surfaces (v1 scope):**

```
+---------------------+   +---------------------------------------------+
|  Fleet (sidebar)    |   |  Pipeline canvas                            |
|  - Active           |   |  [timeline] [WO fanout] [logs] [chat] [PR] |
|  - Recent           |   |                                             |
|  - Scheduled        |   |   Refinery -> Foundry -> Planner -> ...     |
|  - Inbox (3)        |   |                                             |
|  - Schedules        |   |   +---+ +---+ +---+   (WO fanout grid)      |
|  - Global chat      |   |   |WO1| |WO2| |WO3|   gates 1/2/3 per card  |
+---------------------+   +---------------------------------------------+
```

Three primary surfaces: **chat**, **pipeline canvas**, **fleet view**. First-class **scheduling** via Temporal Schedules. **Multi-user** collaboration built on the FR-H3 JWT identity layer (Track E).

## Goals

- **Chat is the control plane.** Every CLI verb (`run`, `status`, `approve`, `pause`, `stop`, `resume`, `bug`) is reachable from a durable chat thread. Natural-language intents translate to signals against `PipelineWorkflow` and `ChatSessionWorkflow`.
- **Observability without polling.** Stage transitions, per-WO gate outcomes, log lines, cost deltas, and PR events stream live via SSE. No "refresh to see status".
- **Fanout is legible.** The per-WO fanout grid makes Assembler concurrency inspectable: one card per `WorkOrderWorkflow`, gates 1/2/3 status, retry count, diff preview, token spend. Unlocks the work landed in T-H14/PR #31+#32.
- **Approvals happen where the human is.** Inbox-driven approval routing with first-approver-wins. Approvers don't hunt for pipelines; pipelines find approvers.
- **Scheduling is first-class.** Cron-triggered pipelines with overlap policies (skip/buffer/cancel/allow) managed from the UI, not the CLI.
- **Backwards compatible.** The dashboard is purely additive. CLI, `factory.yaml`, and existing API contracts are unchanged. Local mode (v0.0) users are unaffected.

## Non-Goals (v1 dashboard)

- Mobile or tablet layouts. Desktop only.
- Fine-grained RBAC beyond owner, approver, and viewer roles.
- Pipeline editing UI (editing `prd.md`, `tasks.md`, `factory.yaml` in-browser). Pipelines are still authored in the repo.
- Custom theming or multi-tenant branding.
- Replacing Temporal Web for raw workflow introspection (we link out to it for debug).
- Model provider key management UI. Secrets continue to live in SSM per FR-H10.4.
- Offline mode / local-only operation. The dashboard requires a hosted factory server.

## Personas

| Persona | Role | Primary surfaces | Primary actions |
|--------|------|------------------|-----------------|
| **Operator** (Alice) | Day-to-day feature author | Chat, canvas | Start pipelines, watch progress, react to WO failures |
| **Approver** (Bob) | Tech lead / reviewer | Inbox, canvas | Review paused pipelines, approve/reject gates, leave comments |
| **Lead** (Carol) | Team lead / manager | Fleet, schedules | Triage stuck pipelines, manage schedules, cost rollups |
| **Contributor** (Dan) | On-call engineer | Canvas, fanout grid | Investigate failed WOs, retry fixes, drop into logs |

## User Journeys

### J1: Alice starts a feature pipeline from chat
Alice opens the global chat tab, types "add dark mode toggle to settings page". The intent parser classifies this as a feature request and proposes a pipeline name (`alice/dark-mode-toggle`), repo, and pipeline type. Alice confirms with one click. A new `PipelineWorkflow` is started, the sidebar gets a new row, the canvas opens on Refinery. The chat thread rebinds to this new pipeline. Alice watches the stage timeline advance without leaving the tab.

### J2: Bob approves a paused pipeline from his inbox
Bob's inbox shows three pipelines awaiting approval. He clicks the top one — Alice's `dark-mode-toggle` paused at the Planner gate. The canvas opens to the Planner output with the generated `tasks.md` rendered as Markdown. Bob scans it, adds an inline comment on WO-3 ("use the existing ThemeProvider, don't add a new one"), and clicks Approve-with-comment. The workflow receives an `approve` signal with his JWT `sub` and the comment text. Alice sees Bob's comment appear in real time via SSE.

### J3: Carol schedules a nightly bug-triage pipeline
Carol opens the Schedules tab, clicks New Schedule, picks the `bug-triage` pipeline template, sets cron to `0 2 * * *`, overlap policy to Skip, and adds a fixed input ("scan GitHub issues labeled needs-triage"). The dashboard calls `POST /api/v1/schedules` which creates a Temporal Schedule wrapping `PipelineWorkflow`. Carol sees the next 7 scheduled runs on the calendar view.

### J4: Dan investigates a failed WO from the fanout grid
A `WorkOrderWorkflow` in Alice's pipeline failed gate 2 (cross-family reviewer). Dan clicks the red WO card. A drawer opens showing: the WO description, the generated diff, the reviewer's rejection reason, the three retry attempts with their diffs, token spend per attempt, and the current state (`paused:quality`). Dan clicks Retry-with-hint, types a one-line hint, and the WO resumes. The card turns yellow, then green. No terminal, no SSH.

### J5: Bob triages stuck pipelines from the fleet view
Bob opens the Fleet view sorted by "last activity". Two pipelines are highlighted red with a "Stuck" badge — no activity for >30 minutes while in an active state. Bob bulk-selects both and clicks Pause-all. A confirmation shows the owners. Bob adds a comment ("blocked on flaky integration tests, investigating") and confirms. Both pipelines receive pause signals; owners are notified via inbox.

### J6: Alice scrubs the cost meter
Alice sees her pipeline has burned $4.20 in model tokens. The cost meter drawer breaks down spend by stage and by WO. Assembler WO-5 is an outlier at $1.80 — it retried gate 2 three times. Alice cancels that WO via the card's Stop action and drops a comment.

---

## Functional Requirements

### FR-D1: Chat Surface

Durable, multi-modal chat thread that is the primary control plane for every pipeline.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D1.1 | **Per-pipeline chat thread:** Every pipeline has a chat tab on its canvas. Messages persist across browser sessions, server restarts, and workflow completions. Thread outlives the `PipelineWorkflow` lifetime. | P0 |
| FR-D1.2 | **Global chat (spawn new pipeline):** A global chat tab, not bound to any pipeline, where natural-language requests spawn new pipelines. Once a pipeline is created, the chat thread rebinds to that pipeline's per-pipeline thread. | P0 |
| FR-D1.3 | **Chat is durable side-effect producer:** Chat is the control plane, not a log. Sending a message to a pipeline's chat can signal, pause, resume, approve, reject, comment, or start a new pipeline. Intent classification determines the verb. | P0 |
| FR-D1.4 | **Intent parser produces a plan before executing:** The `ChatSessionWorkflow` runs an LLM intent-parser activity that returns a structured plan (e.g., `{verb: "approve", pipeline: "dark-mode", comment: "lgtm"}`). The UI shows the plan as a confirmation card with Confirm/Edit/Cancel buttons before any side effect. Destructive verbs (stop, reject) always require confirmation; idempotent queries (status) may auto-execute. | P0 |
| FR-D1.5 | **Multi-modal messages:** Messages render as text, code blocks, Markdown, status cards (stage/WO state), unified diffs, approval cards (Approve/Reject buttons inline), log tails (auto-updating), and artifact links (PRD, architecture, tasks). | P0 |
| FR-D1.6 | **Attribution:** Every message carries a `sub` (user ID from JWT) and timestamp. System messages (signal outcomes, workflow events) are attributed to `factory`. | P0 |
| FR-D1.7 | **Chat history persistence:** Chat messages are stored in Postgres, not in workflow memory. A `ChatSessionWorkflow` holds only the last N messages in workflow state for intent-parser context; the full history lives in the `chat_messages` table, keyed by `(pipeline_id, message_id)`. | P0 |
| FR-D1.8 | **Message ordering:** Messages are ordered by server-assigned monotonic sequence number, not client clock. Out-of-order delivery is corrected by the UI via sequence number. | P0 |
| FR-D1.9 | **No "regenerate":** The workflow primitive for unsatisfactory output is reject-with-feedback (triggers retry with the feedback injected). There is no regenerate button. | P1 |
| FR-D1.10 | **Streamed tokens are debug-only:** When a stage activity is streaming model output, raw tokens are visible in a collapsible "model stream" drawer but are not the primary loading state. The primary loading state is the stage timeline advancing. | P1 |
| FR-D1.11 | **@mentions:** Typing `@user` in a chat message creates a mention. Mentioned users receive an inbox notification with a deep link. Mentions resolve against the JWT identity provider's user directory. | P1 |
| FR-D1.12 | **Slash commands:** `/approve`, `/pause`, `/stop`, `/resume`, `/rerun wo-5`, `/cost` bypass intent parsing and execute directly with confirmation where required. Power-user escape hatch. | P1 |

### FR-D2: Pipeline Canvas

Live per-pipeline view combining stage timeline, WO fanout, logs, chat, and PR events.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D2.1 | **Stage timeline:** Horizontal timeline showing Refinery → Foundry → Planner → Assembler → Validator → Deployer. Current stage highlighted. Each completed stage shows duration, attempt count, and pass/fail badge. Click a stage to see its artifacts and model usage. | P0 |
| FR-D2.2 | **Assembler fanout grid:** While Assembler is active (or after), a grid shows one card per child `WorkOrderWorkflow`. Each card shows: WO ID, description (one line), gate 1 (Critic) status, gate 2 (Cross-family reviewer) status, gate 3 (lint+test) status, retry count (`n/max`), token spend, commit hash on success. Grid is sorted by WO start order; failed WOs float to the top. | P0 |
| FR-D2.3 | **WO detail drawer:** Clicking a WO card opens a drawer with: full description, target files, current state, per-attempt diff (unified), per-attempt gate outcomes and rejection reasons, per-attempt token spend, and action buttons (Retry, Retry-with-hint, Stop). | P0 |
| FR-D2.4 | **Live log tail:** A log panel streams structured log lines (from `flog` via SSE) for the pipeline. Filterable by stage, WO ID, and level (info/warn/error). Auto-scroll unless the user scrolls up (sticky-pause). Max 2000 lines in the client buffer; older lines are dropped. | P0 |
| FR-D2.5 | **Approval banner:** When a pipeline is paused at a gate (`state.Status == "waiting"`), a banner at the top of the canvas shows the gate artifact (rendered Markdown), an Approve button, a Reject button, and a comment textarea. Approve sends the `SignalApprove` with `sub` and comment. Reject sends a reject signal with required comment. | P0 |
| FR-D2.6 | **PR panel:** Once the Deployer creates a PR, a PR panel shows: PR URL, status (open/merged/closed), CI check results, review comments (threaded), and the FR-H7 feedback iteration counter. Clicking a comment jumps to the relevant WO card. | P0 |
| FR-D2.7 | **Cost meter:** A persistent cost meter shows total tokens and USD spend for the pipeline, broken down by stage and provider on click. Updates live as stage activities complete and report `Tokens` in `StageActivityOutput`. | P0 |
| FR-D2.8 | **Retry visibility:** When a stage or WO is in a retry loop (Temporal transient retry or quality retry), the card shows `attempt n/max` and the most recent error. Does not flicker on each retry. | P0 |
| FR-D2.9 | **Mid-fanout pause:** Pausing a pipeline mid-Assembler shows which WOs are in-flight, which are queued, and which have completed. Resume continues from the current position. | P0 |
| FR-D2.10 | **Deep links:** Every canvas element (stage, WO, log line, comment) has a deep link (`/pipelines/{name}?stage=assembler&wo=wo-3&line=1234`). Shareable in chat. | P1 |
| FR-D2.11 | **Temporal Web escape hatch:** A "Open in Temporal Web" link on each pipeline opens the raw Temporal workflow for debug. | P2 |

### FR-D3: Fleet View

Top-level operator pane for all active and recent pipelines across the org.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D3.1 | **Pipeline table:** Sortable, filterable table of all pipelines. Columns: name, owner, status, current stage, duration, cost, last activity, PR link. Default sort: last activity desc. | P0 |
| FR-D3.2 | **Filters:** Filter by status (active/paused/waiting/error/completed), owner (`sub`), pipeline type (feature/bug), repo, and stage. Filters persist in URL query string. | P0 |
| FR-D3.3 | **Stuck detection:** Pipelines with no stage transition or activity heartbeat for > `dashboard.stuck_threshold` (default 30 minutes) while in an active state are badged "Stuck" and sortable to the top. | P0 |
| FR-D3.4 | **Bulk actions:** Multi-select pipelines and bulk Pause, Resume, or Stop. Confirmation modal shows owner list. Bulk actions require the user's JWT to have operator role for every selected pipeline's owner or for the org. | P0 |
| FR-D3.5 | **Cost rollup:** Daily cost rollup per owner and per org, rendered as a small chart at the top of the fleet view. Click to drill into per-pipeline spend. Data comes from aggregated `Tokens` fields. | P1 |
| FR-D3.6 | **Schedule calendar:** A calendar view of cron-triggered runs for the next 7 days, merged with active pipelines. Click a scheduled slot to see the schedule detail. | P1 |
| FR-D3.7 | **Saved views:** Users can save filter combinations as named views ("my active", "stuck in validator", "nightly runs"). | P2 |

### FR-D4: Schedules (Cron-Triggered Pipelines)

First-class scheduling via Temporal Schedules.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D4.1 | **Schedule CRUD:** Create, read, update, delete schedules via UI. Each schedule wraps a `PipelineWorkflow` invocation with a fixed input, pipeline type, and owner (`sub`). Persisted as a Temporal Schedule. | P0 |
| FR-D4.2 | **Cron + interval:** Schedules accept cron expressions (5-field) and interval expressions (`every 2h`). Cron is validated in the UI with a preview of the next 5 fire times. | P0 |
| FR-D4.3 | **Overlap policies:** Each schedule selects an overlap policy: `skip` (skip if previous run still active), `buffer_one` (queue at most one), `cancel_other` (cancel previous), `allow_all` (start regardless). Maps 1:1 to Temporal Schedule overlap policies. | P0 |
| FR-D4.4 | **Pause/resume schedule:** Schedules can be paused without deletion. Paused schedules do not fire but retain history. | P0 |
| FR-D4.5 | **Run history:** Each schedule shows the last N fire results (success, skipped, failed, still-running) with links to the resulting pipelines. | P0 |
| FR-D4.6 | **Catch-up window:** Schedules missed during server downtime can be either caught up (`catchup_window > 0`) or dropped. UI exposes the window setting. | P1 |
| FR-D4.7 | **Time zone:** Schedules are authored in the owner's TZ but stored in UTC. UI shows both. | P1 |

### FR-D5: Auth and Multi-User

Built on the FR-H3 JWT identity layer (Track E).

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D5.1 | **OIDC PKCE login:** Dashboard authenticates via OIDC PKCE against the same identity provider used by FR-H3. The resulting JWT is attached to every API request. No separate dashboard credentials. | P0 |
| FR-D5.2 | **JWT on SSE:** SSE endpoints accept the JWT via an `Authorization: Bearer` header for `fetch`-based EventSource polyfills, or via a short-lived `?token=` query parameter issued by a `POST /api/v1/sse-token` endpoint for native `EventSource` (which cannot set headers). Tokens are single-use and expire in 60 seconds. | P0 |
| FR-D5.3 | **Inbox:** Per-user inbox listing pipelines where the user is the owner, an assigned approver, CC'd on a comment, or mentioned. Sorted by urgency (waiting > stuck > active > completed). Unread counts in the sidebar. | P0 |
| FR-D5.4 | **Approval routing:** A pipeline's `factory.yaml` can specify approvers as a list of user IDs or a group. All approvers see the pipeline in their inbox when it pauses at a gate. First approval wins; other approvers see the outcome. | P0 |
| FR-D5.5 | **Audit trail (v1 surfaced in UI):** Every signal (approve, pause, stop, resume, dispatch from chat) records the JWT `sub`, timestamp, verb, target, source (`dashboard`/`chat`/`cli`/`schedule`/`webhook`), and optional comment. Backed by Temporal workflow event history plus the Postgres `audit_log` table (§8 data model) which `DispatchActivity` already writes to. **v1 surfaces it in the UI** via an "Audit" tab on the pipeline canvas and a per-user audit view — the data is already being captured in D1, so exposing the read path is a free win and ships in v1 rather than deferring. | P0 |
| FR-D5.6 | **Live presence:** The canvas shows avatars of users currently viewing the pipeline, updated via an SSE presence channel. Presence is ephemeral (Postgres `presence` table with 30s TTL, refreshed by heartbeat). | P1 |
| FR-D5.7 | **Threaded comments:** Users can leave threaded comments on a stage or a specific WO. Comments are persistent (Postgres), mention-aware, and notify mentioned users via inbox. | P1 |
| FR-D5.8 | **Roles:** Three roles per pipeline: owner (full control), approver (approve/reject), viewer (read-only). Roles derived from `factory.yaml` + JWT claims. Org-level admin role can bulk-act across all pipelines. | P1 |
| FR-D5.9 | **CSRF protection on state-changing routes:** Every POST/DELETE route requires a CSRF token tied to the session, double-submit cookie pattern. SSE and GETs are exempt. | P0 |
| FR-D5.10 | **Per-user rate limits:** Reuses FR-H3.3 server-side limits. UI renders a friendly error when rate-limited with the retry-after time. | P1 |

### FR-D6: Native Shell (Tauri Menubar)

Phase 2 daily-driver upgrade.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D6.1 | **Tauri shell:** The dashboard web app runs inside a Tauri (Rust+webview) shell as a macOS menubar app. The React bundle is embedded; network calls go to the configured factory server URL. | P2 |
| FR-D6.2 | **Global hotkey:** `Cmd-Shift-F` opens a quick-launcher window from the menubar. Typing starts a new pipeline via the global chat intent parser. | P2 |
| FR-D6.3 | **Native notifications:** Pipeline events matching the user's inbox (approval needed, stuck, failed, PR merged) fire native macOS notifications. Click-through deep-links into the canvas. | P2 |
| FR-D6.4 | **File drop:** Dragging a file onto the menubar icon attaches it to the current global chat composer as context for a new pipeline. | P2 |
| FR-D6.5 | **Auth handoff:** The Tauri shell performs OIDC PKCE in the system browser, captures the redirect via a registered `factory://` URL handler, and stores the refresh token in the macOS Keychain. No JWT is stored in plain files. | P1 |
| FR-D6.6 | **Windows/Linux parity:** Same Tauri shell builds for Windows (system tray) and Linux (AppIndicator). Global hotkey is `Ctrl-Shift-F` on those platforms. | P3 |

### FR-D7: Event Triggers (Phase 2)

Non-cron triggers: webhooks and chat-ops.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D7.1 | **GitHub webhook trigger:** A `POST /api/v1/triggers/github` endpoint accepts GitHub webhook events (signed with HMAC). Configured trigger rules match event type + repo + label and start a `PipelineWorkflow`. | P2 |
| FR-D7.2 | **Slack slash command trigger:** A `POST /api/v1/triggers/slack` endpoint accepts Slack slash commands (`/factory run ...`). Slack signature verification required. Responses are posted back to the originating channel with a pipeline link. | P2 |
| FR-D7.3 | **Trigger config UI:** Triggers CRUD UI in the fleet view. Each trigger has: source (github/slack), match rule (DSL), target pipeline template, owner. | P2 |
| FR-D7.4 | **Dry-run mode:** Triggers can be created in dry-run mode — matched events log a would-fire record but do not start pipelines. For safe rollout. | P2 |

### FR-D8: SSE Event Semantics

Precise contract for live updates.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D8.1 | **Event envelope:** Every SSE event carries `{seq, ts, pipeline, type, payload}`. `seq` is monotonic per pipeline. Clients use `Last-Event-ID` for resume. | P0 |
| FR-D8.2 | **Event types:** `stage.started`, `stage.completed`, `stage.failed`, `stage.retry`, `wo.started`, `wo.gate.passed`, `wo.gate.failed`, `wo.completed`, `log.line`, `cost.delta`, `pr.update`, `chat.message`, `presence.join`, `presence.leave`, `schedule.fired`. | P0 |
| FR-D8.3 | **Backpressure:** The server buffers up to 1000 events per subscriber. If a slow client exceeds the buffer, the server closes the connection and the client reconnects with `Last-Event-ID`. | P0 |
| FR-D8.4 | **Best-effort delivery with bounded replay window:** The server retains the last 1000 events per pipeline in a ring buffer (see architecture §5.2). On reconnect with `Last-Event-ID`, events still inside the ring are replayed; events older than the ring window are lost and the client is told to resync from REST. Clients tolerate duplicate events on reconnect and all event handlers are idempotent keyed by `seq`. This is explicitly not at-least-once — sustained disconnects longer than the replay window drop events. | P0 |
| FR-D8.5 | **Heartbeat:** The server emits a `:ping` comment every 15 seconds to keep NAT and proxies alive. Clients that miss 3 pings reconnect. | P0 |
| FR-D8.6 | **Per-pipeline and per-user channels:** `/api/v1/pipelines/{name}/events` for pipeline scope, `/api/v1/users/me/events` for inbox and presence. Fleet view subscribes to `/api/v1/events` with a filter query for org-wide events. | P0 |
| FR-D8.7 | **Dashboard event store retention:** The `dashboard_events` Postgres table is weekly-partitioned by `created_at`. A background rollover task (one per `factory server` instance, leader-elected) runs daily and (a) creates next-week's partition if missing and (b) drops partitions older than `dashboard.events.retention_days` (default `7`). Retention is config-driven; operators can raise it for long-lived debugging without code changes. Rollover is idempotent — re-running it is a no-op. See architecture §8 and T-D03b. | P0 |

### FR-D9: Log Store Backend (Placeholder)

Pluggable backend for the dashboard log stream, flagged for future work.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-D9.1 | **Log store backend swap:** The initial dashboard log pipeline uses Postgres `LISTEN/NOTIFY` on a `log_lines` table as the fan-in source for the SSE hub (see architecture §5.1). This is known to degrade past roughly 100 concurrently active pipelines because every worker insert fires a NOTIFY and every hub instance carries one listening connection. The spec reserves FR-D9 to swap this backend to a streaming-native store (NATS JetStream, Redis Streams, or Kafka) without changing the client-facing SSE contract. A decision is deferred until measurements from D1..D4 exist. | P2 |

---

## Out of Scope (v1)

- Mobile or tablet layouts.
- Pipeline authoring UI (editing `prd.md` / `tasks.md` / `factory.yaml` in-browser).
- Multi-tenant branding, themes, or white-labeling.
- Replacing Temporal Web as the raw workflow debugger.
- Full audit log UI with search and export (basic per-pipeline audit is in scope; org-wide search is not).
- Secrets management UI.
- Custom model routing UI; `factory.yaml` remains the source of truth.
- Fine-grained RBAC beyond the three roles in FR-D5.8.
- Collaborative document editing inside chat (Google-Docs-style).
- Pipeline forking / branching from chat.

## Success Metrics

| Metric | Target | How measured |
|--------|--------|-------------|
| **Time-to-approve** (gate pause → approval signal) | p50 < 3 minutes, p90 < 15 minutes | Audit log, compared against CLI-approve baseline |
| **% approvals via dashboard vs CLI** | > 70% within 60 days of launch | Audit log `source` field |
| **Stuck-pipeline detection latency** | p95 < 60 seconds after threshold crossed | Fleet view badge timestamp minus last-activity timestamp |
| **Dashboard DAU / licensed operators** | > 60% | OIDC session count |
| **Chat-started pipelines / total pipelines** | > 30% | Pipeline metadata `source: chat` |
| **SSE reconnect rate** | < 2% of sessions per hour | Server-side reconnect counter |
| **Mean time-to-diagnose a failed WO** | < 2 minutes from red card click | Client instrumentation |

## Dependencies

- **FR-H1 Temporal workflows** — must be deployed and stable. Met by PRs #26-#32.
- **FR-H3 JWT auth (Track E)** — dashboard assumes verified `sub` claim on every request. Until Track E lands a real verifier, the dashboard runs against the stub verifier in dev mode with a warning banner.
- **T-H14 per-WO PipelineState persistence** — the fanout grid depends on per-WO results being queryable via `GetStatus`. MVP degrades gracefully to "in progress / completed" summary if T-H14 is not yet merged.
- **FR-H5 Cross-family reviewer** — still a stub per PR #31 notes; fanout grid shows gate 2 as "skipped" until FR-H5 real implementation lands.
- **Postgres** — new persistence for chat, inbox, comments, presence, audit. Runs alongside Temporal's persistence DB (can share a cluster, separate schemas).

## Comparison Reference Points

The dashboard is the fusion of several existing tools, not a clone of any one:

- **ChatGPT macOS app:** Chat UI inspiration, but that app is stateless, single-user, and has no durable side effects. Factory chat *is* durable and *does* have side effects.
- **Claude Code macOS app:** File/diff-centric and single-workspace. Factory canvas is multi-workspace (fleet view) and pipeline-centric.
- **Linear:** Issue-list-as-sidebar, inbox-as-first-class, keyboard-first. We borrow the shape.
- **GitHub Actions:** Run list + per-run log tailing. We borrow the log viewer affordances.
- **Temporal Web:** Workflow history and signals. We link out to it for debug, do not try to replace it.

The closest analog is Linear + ChatGPT + GitHub Actions + Temporal Web fused into one surface, with pipelines as the unit of work.
