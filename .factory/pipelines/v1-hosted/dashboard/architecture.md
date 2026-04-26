# Factory Dashboard — Technical Design

This document specifies the architecture of the Factory Dashboard — the browser-based operator console layered on top of Factory v1.0 hosted mode. It mirrors the structure of `.factory/pipelines/v1-hosted/architecture.md`: package layout, Temporal additions, server additions, data model, frontend design, realtime fanout, security, and backwards compatibility.

## 1. High-Level Topology

```
  +---------------------+               +-------------------------------+
  |   Browser           |    HTTPS      |   Factory Server              |
  |  React + Vite       | <-----------> |  server/ (existing)           |
  |  Tailwind, shadcn   |  SSE          |   + dashboard API handlers    |
  |  TanStack Query     | <-- (fetch -->|   + SSE fanout hub            |
  |  Zustand            |     polyfill) |   + Chat HTTP handlers (sync) |
  |                     |               |   + ChatSessionWorkflow       |
  |                     |               |     (dispatch only)           |
  +----------+----------+               +--------+----------------------+
             |                             |
             |  OIDC PKCE                  |  Temporal SDK
             v                             v
  +----------+----------+         +--------+----------------------+
  | Identity Provider   |         |  Temporal Cluster             |
  | (OIDC, Track E)     |         |  - PipelineWorkflow           |
  +---------------------+         |  - WorkOrderWorkflow          |
                                  |  - ChatSessionWorkflow (NEW)  |
                                  |  - Schedules API (NEW)        |
                                  +--------+----------------------+
                                           |
                                           v
                                  +-------------------------------+
                                  |  Postgres                     |
                                  |  (dashboard schema: chat,     |
                                  |   inbox, comments, presence,  |
                                  |   audit, schedules_meta)      |
                                  +-------------------------------+
```

**Key principle: additive at the API surface.** The dashboard adds new routes on the existing `server/` package and a new `temporal/chat_session.go` workflow. The only change inside the existing workflow code is one new `EmitPipelineEventActivity` invocation at each state transition in `PipelineWorkflow`, `WorkOrderWorkflow`, and `executeAssemblerWithQualityGates` for SSE event emission (see §5.1 and T-D03b). That change is bounded by activity idempotency keyed by `(pipeline, seq)` and carries no new control-flow semantics. Existing API contracts are unchanged. Local-mode users (v0.0) remain unaffected; they simply do not run the dashboard.

## 2. Package Structure

```
factory/
├── cmd/
│   └── server.go                # unchanged; dashboard routes mount inside existing server
├── server/
│   ├── server.go                # existing routes preserved
│   ├── handlers.go              # existing pipeline handlers preserved
│   ├── dashboard.go             # NEW: dashboard route registration
│   ├── dashboard_events.go      # NEW: SSE endpoints + fanout hub
│   ├── dashboard_chat.go        # NEW: chat API handlers
│   ├── dashboard_inbox.go       # NEW: inbox API handlers
│   ├── dashboard_schedules.go   # NEW: schedules API handlers
│   ├── dashboard_comments.go    # NEW: comments + presence
│   ├── dashboard_oidc.go        # NEW: OIDC PKCE flow, SSE token mint
│   ├── dashboard_store.go       # NEW: Postgres store interface + impl
│   └── dashboard_store_test.go
├── temporal/
│   ├── workflows.go             # existing, unchanged
│   ├── work_order.go            # existing, unchanged
│   ├── chat_session.go          # NEW: ChatSessionWorkflow
│   ├── chat_activities.go       # NEW: intent parser + dispatcher activities
│   └── chat_session_test.go
├── web/                         # NEW: frontend source
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── routes/              # TanStack Router
│       ├── api/                 # TanStack Query hooks
│       ├── sse/                 # EventSource subscription manager
│       ├── state/               # Zustand stores
│       ├── components/
│       │   ├── fleet/
│       │   ├── canvas/
│       │   │   ├── StageTimeline.tsx
│       │   │   ├── FanoutGrid.tsx
│       │   │   ├── WorkOrderDrawer.tsx
│       │   │   ├── LogTail.tsx
│       │   │   ├── ApprovalBanner.tsx
│       │   │   └── CostMeter.tsx
│       │   ├── chat/
│       │   │   ├── ChatThread.tsx
│       │   │   ├── IntentPreview.tsx
│       │   │   └── messages/
│       │   ├── inbox/
│       │   ├── schedules/
│       │   └── common/
│       └── types/               # shared TS types mirroring server JSON
├── tauri/                       # NEW (Phase D5): Tauri shell
│   ├── src-tauri/
│   │   ├── tauri.conf.json
│   │   ├── src/main.rs
│   │   └── Cargo.toml
│   └── README.md
└── migrations/                  # NEW: Postgres migrations for dashboard schema
    ├── 001_chat_messages.sql
    ├── 002_inbox.sql
    ├── 003_comments.sql
    ├── 004_presence.sql
    ├── 005_audit_log.sql
    └── 006_schedules_meta.sql
```

The frontend is embedded at build time into the `factory server` binary via `embed.FS`. In dev, Vite runs on `localhost:5173` and the server proxies `/api` and `/events` to it. In production, the server serves the SPA from `/ui/*` and the API from `/api/v1/*`.

## 3. Server API Additions

All routes mount on the existing `http.ServeMux` in `server/server.go` behind the existing `authMiddleware` (extended to verify OIDC JWT, not just API keys).

| Method | Path | Purpose |
|--------|------|---------|
| `GET`    | `/api/v1/pipelines`                        | (existing) extended with filters (status, owner, repo, stage) and pagination |
| `GET`    | `/api/v1/pipelines/{name}/events`          | NEW: SSE stream of pipeline events (stage, WO, log, cost, PR) |
| `GET`    | `/api/v1/pipelines/{name}/logs`            | NEW: historical log window (last N lines) |
| `GET`    | `/api/v1/pipelines/{name}/work-orders`     | NEW: per-WO results for the fanout grid (reads `PipelineState.WorkOrders` from query) |
| `POST`   | `/api/v1/pipelines/{name}/comments`        | NEW: add threaded comment (stage or WO scoped) |
| `GET`    | `/api/v1/pipelines/{name}/comments`        | NEW: list comments |
| `POST`   | `/api/v1/pipelines/{name}/approve`         | (existing) extended to accept `{comment, source}` and emit audit row |
| `POST`   | `/api/v1/pipelines/{name}/reject`          | NEW: reject-with-feedback signal (replaces regenerate) |
| `POST`   | `/api/v1/chats`                            | NEW: create a chat session row in Postgres (global or per-pipeline). Does NOT start a workflow. |
| `GET`    | `/api/v1/chats/{id}/messages`              | NEW: paginated chat history from Postgres |
| `POST`   | `/api/v1/chats/{id}/messages`              | NEW: **synchronous HTTP handler.** Writes the user message to Postgres, calls the intent-parser activity synchronously, returns the draft `ChatIntentPlan` to the client. No workflow is involved. |
| `POST`   | `/api/v1/chats/{id}/confirm`               | NEW: confirm a draft plan. **This is the only path that touches Temporal**: it starts (or signals an existing) `ChatSessionWorkflow` to durably dispatch the plan (start pipeline / approve / pause / etc.). |
| `GET`    | `/api/v1/chats/{id}/events`                | NEW: SSE stream of chat messages and dispatch outcomes for this session. Served by the same fanout hub that serves pipeline events. |
| `GET`    | `/api/v1/inbox`                            | NEW: per-user pending items |
| `GET`    | `/api/v1/users/me/events`                  | NEW: SSE for inbox, mentions, presence |
| `GET`    | `/api/v1/events`                           | NEW: SSE org-wide fleet event stream (filtered server-side by JWT claims) |
| `GET`    | `/api/v1/schedules`                        | NEW: list schedules |
| `POST`   | `/api/v1/schedules`                        | NEW: create schedule (Temporal Schedule client) |
| `GET`    | `/api/v1/schedules/{id}`                   | NEW: schedule detail + run history |
| `PATCH`  | `/api/v1/schedules/{id}`                   | NEW: update (pause/resume, edit cron, edit overlap policy) |
| `DELETE` | `/api/v1/schedules/{id}`                   | NEW: delete |
| `POST`   | `/api/v1/sse-token`                        | NEW: mint a 60s single-use token for native `EventSource` (see §7.2) |
| `POST`   | `/api/v1/auth/oidc/start`                  | NEW: begin OIDC PKCE |
| `GET`    | `/api/v1/auth/oidc/callback`               | NEW: OIDC redirect handler, exchanges code, issues session cookie + JWT |
| `POST`   | `/api/v1/triggers/github`                  | NEW (D6): GitHub webhook ingestion |
| `POST`   | `/api/v1/triggers/slack`                   | NEW (D6): Slack slash command ingestion |

CSRF: all POST/PATCH/DELETE routes except OIDC callback require a double-submit cookie CSRF token. GETs and SSE are exempt (SSE is guarded by JWT + per-user rate limits).

## 4. Chat Backend (agentic tool-call loop)

> **Spec history note (2026-04-25):** an earlier draft of this section
> described an intent-parser + explicit `/confirm` + `ChatSessionWorkflow`
> + `DispatchActivity` design. That design was tracked as
> [issue #336](https://github.com/axis-os-ai/factory/issues/336) and
> closed without implementation — Factory's chat shipped using an
> agentic tool-call loop instead, which addresses the same durability
> concern more elegantly. The text below describes the actual shipped
> architecture; the prior design is preserved in git history at the
> last revision of this file before this rewrite.

Chat is one layer, not two. The HTTP handler runs the **agentic tool-call loop**:

1. User sends `POST /api/chat/{sessionId}/messages`.
2. Handler persists the user message to `chat_messages` (seq assigned).
3. Handler calls the chat completer (`model.Router` under role `chat`) with the message history, the chat system prompt, and the active tool definitions from the chat tool registry (`server/tools/`).
4. The model emits zero or more `tool_use` blocks. Each tool — `pipeline_start`, `pipeline_status`, `pipeline_list`, `pipeline_stop`, `memory_save`, `memory_search`, `file_read`, `git_*`, etc. — runs synchronously in the handler and its result is injected back into the model context as a `tool_result` observation.
5. Loop until the model emits `end_turn`.
6. Handler persists the assistant response to `chat_messages` and fans the messages out to the SSE hub.

### 4.1 Why no separate workflow

The earlier "intent-parser + /confirm + ChatSessionWorkflow" design existed to make pipeline starts (and other side-effectful verbs) durable. The shipped tool-call architecture achieves that durability *inside the tools themselves*:

- `pipeline_start` (`server/tools/pipeline.go`) calls `Temporal.ExecuteWorkflow` directly. The resulting `PipelineWorkflow` is fully durable — once Temporal accepts the start request, the run survives server restarts, retries on infra error, and reports state via workflow queries.
- `pipeline_stop` signals an existing workflow.
- `pipeline_status` reads `pipeline_runs` (Postgres) and falls back to a Temporal query.
- Memory tools (`memory_save`, `memory_search`, …) write through `internal/memory/` to Postgres + pgvector with the same durability guarantees as any other DB write.

The window of non-durability is small: from the moment the model decides to call `pipeline_start` to the moment Temporal accepts the start request. That's a single in-process function call. If the server crashes during that window, the user message is already persisted (step 2 above), so on retry the user re-prompts and the agent calls the tool again. We accept this small re-ask cost in exchange for not building a parallel architecture.

### 4.2 Confirmation for destructive verbs

The earlier design enforced confirmation architecturally — `/confirm` was a separate HTTP request gated on a `destructive: bool` flag in the plan. The shipped design enforces it via the system prompt:

> "When starting a pipeline, confirm the name and description with the user before calling pipeline_start."

Soft confirmation. It works in practice because the chat agent is a fast model (Haiku / Sonnet) and the system prompt is byte-stable across turns (prompt-cached). When the user types "start a pipeline to X", the agent responds with a one-line summary and waits for "yes" before invoking the tool — same UX as a /confirm button, no extra route or workflow needed.

If a future incident shows that soft confirmation is insufficient (model misfires on destructive verbs, audit requirements demand a hard gate, etc.), the architectural confirmation can be added then — either as a `confirm_destructive` middleware tool that wraps destructive tool calls, or as a `requires_confirmation: true` flag on the tool registry. Both extensions are smaller than the original ChatSessionWorkflow design.

### 4.3 Audit trail

Every chat-driven dispatch lands in three places:

- `chat_messages` row for the user message and the assistant response.
- A `pipeline_runs` row (and the resulting Temporal workflow history) for any pipeline started via `pipeline_start`.
- The `auth_audit` table for the authn/authz decisions on the request.

The earlier design's `DispatchActivity` would have written one extra audit row keyed on `(sub, verb, target, timestamp)`. That row would be useful for compliance reporting where "who asked X via chat" is queryable independently of "what pipeline ran". If we ever need that view, the cleanest place to add it is a `chat_dispatch_audit` table written by the existing `pipeline_start` tool (and friends) — not a separate workflow. Tracked as a follow-up if compliance asks for it.

### 4.4 Idempotency

The earlier design relied on `LoadPlanActivity` idempotency keyed by `plan_id` to handle workflow signal retries. The tool-call architecture handles idempotency at the tool level:

- `pipeline_start`: workflow ID is the pipeline name. A duplicate start with the same name returns Temporal's "WorkflowExecutionAlreadyStarted" error, which the tool surfaces as a clear human-readable observation. The model can then call `pipeline_status` to report state instead of starting a duplicate.
- Memory tools use deterministic IDs derived from content hashes for idempotent writes.

### 4.5 What's still in `temporal/`

The dashboard does have Temporal workflows — they're just not in the chat critical path. They are:
- `PipelineWorkflow` — the per-pipeline durable runner (started by `pipeline_start`).
- `MemoryConsolidationWorkflow` — the dream-state consolidation runner (cron-scheduled).
- `WorkOrderWorkflow` — child of PipelineWorkflow for assembler work orders.

Chat itself owns no workflow. The HTTP handler is the durability boundary; tool implementations cross it on demand.

## 5. SSE Fanout Hub

The hardest part of the dashboard is efficiently streaming per-pipeline events to many browsers without hammering Temporal. The design uses a single server-side subscriber per pipeline, multiplexed to N dashboard clients.

### 5.1 Data Sources

Three event sources feed the hub. All three share the same pattern: a writer inserts into a Postgres table, Postgres fires `NOTIFY` on a channel keyed by pipeline name, and the hub's single `LISTEN` connection routes the notification into the matching `pipelineChannel`.

1. **Workflow state transitions** (stage transitions, WO state changes, gate outcomes). Rather than polling Temporal on a 1Hz timer — which wastes a goroutine per pipeline, has a visible latency ceiling, and re-queries state that the worker already knows — the workers emit events directly from inside the workflow at the point of transition. Specifically:
   - `WorkOrderWorkflow` (and the parent `executeAssemblerWithQualityGates` for cross-WO transitions) calls a new activity, `EmitPipelineEventActivity`, at every state transition: `stage.started`, `stage.completed`, `stage.failed`, `stage.retry`, `wo.started`, `wo.gate.passed`, `wo.gate.failed`, `wo.completed`, `wo.paused`, `wo.resumed`.
   - The activity writes a row to a `dashboard_events` Postgres table (append-only, monotonic `seq` per pipeline, weekly-partitioned by `created_at` — see §8 data model and FR-D8.7) and issues `pg_notify('dashboard_events', pipeline)`.
   - The hub's `LISTEN/NOTIFY` loop picks up the notification, reads the new rows via `SELECT ... WHERE seq > lastSeen`, and fans them out to subscribers for that pipeline.
   - **This replaces the 1Hz `GetWorkflowHistory` poll and the 1Hz `PipelineState.WorkOrders` diff from earlier drafts entirely.** Clients see state transitions within the activity RTT (single-digit ms against a local Postgres), not within the poll interval.
   - **This requires a small code change in `temporal/`** — adding `EmitPipelineEventActivity` and calling it from `WorkOrderWorkflow` and `executeAssemblerWithQualityGates`. It is tracked as a new task `T-D03b SSE event emission activity` in tasks.md and is a prerequisite for D1 shipping.
2. **Flog log lines** (structured log output from workers): workers write `flog` lines to a per-pipeline `log_lines` Postgres table via an existing `flog` sink (T-D08). The same `LISTEN/NOTIFY` mechanism fans them out to the hub, which emits `log.line` events. This is the pre-existing infrastructure referenced above.
3. **Dashboard-native events** (chat messages, comments, presence, cost deltas): emitted directly from the corresponding handlers, either via a direct in-process call into the hub (same binary) or via the same `LISTEN/NOTIFY` path (multi-replica). Both produce a `seq`-stamped row before fan-out so that reconnects can replay them.

> **Removed:** earlier drafts described a 1Hz Temporal-history fallback poller guarded by `dashboard.fallback_history_poll`. It is not implemented and is not on the roadmap (the activity-emission path above is the canonical and only source). If a future debugging scenario justifies it, file a new task; do not infer the toggle from this document. Tracked in [#338](https://github.com/axis-os-ai/factory/issues/338).

### 5.2 Hub Structure

```go
// server/dashboard_events.go

type Hub struct {
    mu        sync.RWMutex
    pipelines map[string]*pipelineChannel   // key: pipeline name
    userChans map[string]*userChannel       // key: user sub
    orgChan   *orgChannel
}

type pipelineChannel struct {
    name        string
    seq         atomic.Uint64
    ring        *ringBuffer[Event]           // last 1000 events for Last-Event-ID replay
    subscribers map[*subscriber]struct{}
    refcount    int                           // decremented on subscriber unsubscribe; channel closes at 0
}

type subscriber struct {
    ch       chan Event
    lastSeen uint64
    userSub  string
    filters  EventFilter
}
```

- **Lazy pipeline channel lifecycle**: the first subscriber for pipeline `P` allocates a `pipelineChannel` and primes it with the tail of `dashboard_events`/`log_lines`. When the last subscriber unsubscribes, the channel is garbage-collected after an idle window (default `60s`, configurable via `dashboard.sse.idle_window`). The idle window keeps state warm across tab reloads without pinning memory indefinitely.
- **Ring buffer per pipeline**: stores the last N events by `seq` (default `1000`, configurable via `dashboard.sse.ring_size`). On reconnect with `Last-Event-ID`, the hub replays events with `seq > Last-Event-ID` from the ring, then attaches the subscriber to the live stream. If `Last-Event-ID` is older than the ring window, the client is told to do a full refetch (via a `resync` event) and then reattaches. Both the default and the cap (maximum ring size) are config-validated at server startup.
- **Backpressure**: per-subscriber buffered channel sized the same as the ring (`dashboard.sse.ring_size`). On overflow, the subscriber is closed with a `slow-consumer` code and the client reconnects.
- **Heartbeat**: the subscriber goroutine ticks a `:ping\n\n` comment every `dashboard.sse.heartbeat_interval` (default 15s); see §5.3 for the ticker pattern.
- **Fan-in for all event sources**: a single Postgres `LISTEN` connection per hub instance handles both `dashboard_events` and `log_lines` notifications and routes them to the right `pipelineChannel` by pipeline name.

### 5.3 Handler

```go
func (s *Server) handlePipelineEvents(w http.ResponseWriter, r *http.Request) {
    user := authCtx(r).Sub
    name := r.PathValue("name")
    if !s.canRead(user, name) { http.Error(w, "forbidden", 403); return }

    lastID, _ := strconv.ParseUint(r.Header.Get("Last-Event-ID"), 10, 64)
    sub := s.hub.Subscribe(name, user, lastID)
    defer s.hub.Unsubscribe(name, sub)

    w.Header().Set("Content-Type", "text/event-stream")
    w.Header().Set("Cache-Control", "no-cache")
    w.Header().Set("X-Accel-Buffering", "no")
    flusher := w.(http.Flusher)

    // Heartbeat ticker is allocated once, outside the select loop.
    // Using `time.After` inside the case would reset the timer on every event,
    // producing irregular (and sometimes never-firing) heartbeats under load.
    ticker := time.NewTicker(s.cfg.Dashboard.SSE.HeartbeatInterval) // default 15s
    defer ticker.Stop()

    for {
        select {
        case <-r.Context().Done():
            return
        case <-ticker.C:
            fmt.Fprintf(w, ":ping\n\n")
            flusher.Flush()
        case ev, ok := <-sub.ch:
            if !ok { return }
            fmt.Fprintf(w, "id: %d\nevent: %s\ndata: %s\n\n", ev.Seq, ev.Type, ev.JSON())
            flusher.Flush()
        }
    }
}
```

### 5.4 Event emission points inside the workflow

Because workers emit events directly (see §5.1), the mapping is defined in workflow code, not by parsing Temporal history. The canonical emission points are:

| Emission site | Dashboard event |
|---|---|
| `PipelineWorkflow` before dispatching a stage activity | `stage.started` |
| `PipelineWorkflow` after stage activity returns | `stage.completed` / `stage.failed` / `stage.retry` |
| `executeAssemblerWithQualityGates` when a child WO is scheduled | `wo.started` |
| `WorkOrderWorkflow` at each gate boundary | `wo.gate.passed` / `wo.gate.failed` |
| `WorkOrderWorkflow` on terminal state | `wo.completed` / `wo.failed` |
| `WorkOrderWorkflow` on pause/resume signal | `wo.paused` / `wo.resumed` |
| `PipelineWorkflow` on approve/pause/resume/stop signal | audit row + `stage.approved` / `stage.paused` / ... |

All emissions call `EmitPipelineEventActivity(ctx, PipelineEvent{seq, pipeline, type, payload})`. The activity is idempotent keyed by `(pipeline, seq)` so workflow replay is safe.

## 6. Schedules

Schedules wrap `client.ScheduleClient` from the Temporal SDK. The dashboard's role is CRUD UI + a thin metadata table for names, owners, and descriptions that Temporal Schedules don't model natively.

```go
// server/dashboard_schedules.go

type ScheduleSpec struct {
    ID           string   `json:"id"`
    Name         string   `json:"name"`
    OwnerSub     string   `json:"owner_sub"`
    Description  string   `json:"description"`
    Cron         []string `json:"cron,omitempty"`         // one or more cron exprs
    Interval     string   `json:"interval,omitempty"`
    TZ           string   `json:"tz"`
    Overlap      string   `json:"overlap"`                 // skip|buffer_one|cancel_other|allow_all
    CatchupWindow string  `json:"catchup_window,omitempty"`
    Jitter        string  `json:"jitter,omitempty"`        // e.g. "1s", "30s"; default "1s" if empty
    Pipeline     PipelineInput `json:"pipeline"`          // fixed input for each fire
    Paused       bool     `json:"paused"`
}

func (s *Server) createSchedule(spec ScheduleSpec) error {
    action := &client.ScheduleWorkflowAction{
        ID:        spec.ID,
        Workflow:  PipelineWorkflowName,
        Args:      []any{spec.Pipeline},
        TaskQueue: TaskQueuePipeline,
    }
    overlap := mapOverlap(spec.Overlap)
    _, err := s.temporal.ScheduleClient().Create(ctx, client.ScheduleOptions{
        ID:      spec.ID,
        Spec:    client.ScheduleSpec{CronExpressions: spec.Cron, Jitter: parseJitter(spec.Jitter)},
        Action:  action,
        Overlap: overlap,
        CatchupWindow: parseDuration(spec.CatchupWindow),
        Paused: spec.Paused,
    })
    if err != nil { return err }
    return s.store.InsertScheduleMeta(spec)
}
```

Run history is read via `scheduleHandle.Describe(ctx)` which returns the last N actions; we cache it in `schedules_meta` for quick listing.

## 7. Security

### 7.1 Authentication

- OIDC PKCE against the Track E identity provider. Redirect URI: `https://factory.example.com/api/v1/auth/oidc/callback`. On success the server exchanges the code, verifies the ID token using the Track E verifier (same code path as FR-H3), issues:
  - an HttpOnly, Secure, SameSite=Lax session cookie containing a random session ID;
  - a short-lived access JWT (15 min) and refresh token bound to the session;
  - a CSRF token returned in both a cookie and the response body (double-submit).
- The session table lives in Postgres (`dashboard_sessions`).
- Refresh is automatic via a silent `/api/v1/auth/refresh` call when the access JWT has <2 min remaining.

### 7.2 JWT on SSE

`EventSource` cannot set custom headers. Two options:

1. **Fetch-based EventSource polyfill** (used for the main dashboard): sends `Authorization: Bearer <jwt>` on the SSE request.
2. **Native `EventSource`** (Tauri shell fallback, some browsers): the client first calls `POST /api/v1/sse-token` with the JWT and receives a single-use, 60-second, **session-bound** token. It then opens `GET /api/v1/pipelines/{name}/events?token=<t>`. The handler validates the token, invalidates it immediately, and proceeds. Tokens are HMAC-signed by the server using a rotating key, and the signed payload includes the dashboard session ID from the HttpOnly session cookie — **not** the client IP. IP binding was considered and rejected because corporate NATs, mobile carrier-grade NATs, VPN reconnections, and residential dual-stack IPv4/IPv6 all cause spurious IP changes within a single user session and would force constant reconnects with no actual security benefit (the IP is trivially forgeable on the LAN anyway).

**Token re-fetch on every reconnect:** SSE tokens are single-use and short-lived. The client must call `POST /api/v1/sse-token` fresh every time it opens an `EventSource`, including every reconnect after a dropped stream. Clients must **not** cache the token — re-using a token returns `401`. The fetch-polyfill path (option 1 above) does not use these tokens and is unaffected.

**SSE auth never uses cookies.** Both the fetch-polyfill path and the native-`EventSource` path authenticate via the `Authorization` header (the JWT) or the `?token=` query parameter (single-use from `POST /api/v1/sse-token`). The dashboard session cookie is used only to mint the SSE token — never to authenticate the SSE request itself. This closes the CSRF-on-SSE hole that would exist if `GET /api/v1/pipelines/{name}/events` accepted the session cookie directly (an attacker page could open an `EventSource` on behalf of the logged-in user and exfiltrate live events).

Both paths log the `sub` on the subscription for audit and presence.

### 7.3 CSRF

Double-submit cookie: the server sets `csrf_token=<random>` cookie on login; every state-changing request must include the same value in an `X-CSRF-Token` header. GETs are exempt.

SSE is CSRF-exempt **only because SSE auth does not use cookies at all** (see §7.2). Both SSE paths require either an `Authorization: Bearer` header (fetch polyfill) or a single-use `?token=` query parameter (native `EventSource`). Cookie-only authentication on SSE endpoints is explicitly forbidden — a middleware enforces that `GET /api/v1/**/events` requests without a header or query token are rejected with `401`, even if the session cookie is valid. This prevents an attacker page from opening an `EventSource` to the dashboard and reading live events via the user's ambient session.

### 7.4 Rate Limits

Per-user limits: 60 state-changing requests / min, 5 concurrent SSE subscriptions. Enforced by a token bucket keyed on `sub` in memory, with Postgres fallback for distributed enforcement in multi-replica deployments.

### 7.5 Authorization

- Pipeline read: owner or listed viewer/approver in `factory.yaml`, or org-admin.
- Pipeline write (signal): owner or approver, or org-admin.
- Schedule edit: schedule owner or org-admin.
- Bulk actions: org-admin role.

**Source of truth for the `org-admin` role:** the OIDC IdP (Track E). Specifically, the access JWT must carry a `roles` claim (RFC 9068-style) containing `"factory:org-admin"` for a user to be treated as an org-admin. The Track E verifier reads this claim during JWT verification and attaches it to `authCtx`. There is no dashboard-managed admin list in v1 — admin membership is managed entirely in the IdP, the same way every other org-wide role (engineering-manager, security, etc.) already is at the company.

**Fallback order** (when the OIDC claim is missing or the IdP does not support custom claims):

1. `roles` claim on the JWT (primary).
2. A Postgres `user_roles` table keyed on `sub`, populated out-of-band by an admin tool. Only consulted if the JWT has no `roles` claim at all (not if the claim is present but empty).
3. No other source. A `factory.yaml` `org_admins:` list is **not** supported — that would put org-wide authz into per-pipeline config, which is the wrong blast radius.

The `user_roles` table exists in migrations as an escape hatch but is expected to be empty in normal deployments. A server-startup warning is logged if any rows exist, to nudge operators toward IdP-native role management.

## 8. Data Model

New Postgres schema (`dashboard` namespace). Temporal persistence is untouched.

```sql
-- 001_chat_messages.sql
CREATE TABLE chat_sessions (
    id              text PRIMARY KEY,          -- chat/global/{sub} | chat/pipeline/{name}
    user_sub        text NOT NULL,
    bound_pipeline  text,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chat_messages (
    id              bigserial PRIMARY KEY,
    session_id      text NOT NULL REFERENCES chat_sessions(id),
    seq             bigint NOT NULL,
    author_sub      text NOT NULL,             -- 'factory' for system
    kind            text NOT NULL,             -- user | system | plan | confirm | outcome
    text            text,
    payload         jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (session_id, seq)
);

-- 002_inbox.sql
CREATE TABLE inbox_items (
    id              bigserial PRIMARY KEY,
    user_sub        text NOT NULL,
    pipeline        text NOT NULL,
    reason          text NOT NULL,             -- owner | approver | mention | cc | stuck
    state           text NOT NULL,             -- unread | read | dismissed
    created_at      timestamptz NOT NULL DEFAULT now(),
    read_at         timestamptz
);
CREATE INDEX inbox_user_state ON inbox_items(user_sub, state);

-- 003_comments.sql
CREATE TABLE comments (
    id              bigserial PRIMARY KEY,
    pipeline        text NOT NULL,
    scope_kind      text NOT NULL,             -- pipeline | stage | wo
    scope_ref       text,                       -- stage name or WO id
    parent_id       bigint REFERENCES comments(id),
    author_sub      text NOT NULL,
    body            text NOT NULL,
    mentions        text[] NOT NULL DEFAULT '{}',
    created_at      timestamptz NOT NULL DEFAULT now()
);

-- 004_presence.sql
CREATE TABLE presence (
    user_sub        text NOT NULL,
    pipeline        text NOT NULL,
    last_heartbeat  timestamptz NOT NULL,
    PRIMARY KEY (user_sub, pipeline)
);
-- Sweeper deletes rows with last_heartbeat < now() - interval '30 seconds' every 10s.

-- 005_audit_log.sql
CREATE TABLE audit_log (
    id              bigserial PRIMARY KEY,
    ts              timestamptz NOT NULL DEFAULT now(),
    actor_sub       text NOT NULL,
    verb            text NOT NULL,             -- start|approve|reject|pause|stop|resume|comment|schedule.create|...
    pipeline        text,
    target          text,                       -- e.g. wo id, schedule id
    comment         text,
    source          text NOT NULL               -- dashboard | chat | cli | schedule | webhook
);

-- 006_schedules_meta.sql
CREATE TABLE schedules_meta (
    id              text PRIMARY KEY,
    owner_sub       text NOT NULL,
    description     text,
    tz              text NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

-- 007_dashboard_events.sql
-- Append-only SSE event store. Weekly-partitioned for cheap retention drops
-- (see FR-D8.7). Retention default: 7 days, configurable via
-- `dashboard.events.retention_days`.
CREATE TABLE dashboard_events (
    seq             bigserial NOT NULL,
    pipeline        text NOT NULL,
    type            text NOT NULL,
    payload         jsonb NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (pipeline, seq, created_at)
) PARTITION BY RANGE (created_at);

-- Initial partition created by the migration; a cron job (`dashboard_events_rollover`)
-- runs daily to (a) CREATE the next week's partition if missing and
-- (b) DROP partitions whose upper bound is older than
-- `now() - dashboard.events.retention_days` days. Both the rollover cron and
-- the retention window live in config; see T-D03b acceptance criteria.
CREATE UNIQUE INDEX dashboard_events_pipeline_seq
    ON dashboard_events (pipeline, seq);
```

**Retention policy (FR-D8.7).** `dashboard_events` uses weekly range partitions on `created_at`. A background rollover task (registered on the `factory server` worker loop) runs once per day and performs two operations: it creates next-week's partition if not yet present, and it drops partitions whose maximum `created_at` is older than `dashboard.events.retention_days` (default `7`). Dropping a partition is an O(1) metadata operation with no table rewrite, which is why partitioning was chosen over a row-level sweeper. The rollover task's behavior is covered by a migration test and a unit test in T-D03b.

Rationale for Postgres over Temporal workflow state:
- Chat history, inbox, comments, and audit log outlive any single workflow and must be queryable by user across pipelines. Workflow state only exposes per-workflow data and is expensive to scan.
- Presence has a 30s TTL and requires a sweeper — trivial in Postgres, awkward in a workflow.
- Schedules metadata augments Temporal Schedules which do not carry owner or description fields.

## 9. Frontend Architecture

### 9.1 Stack

- **Bun toolchain** (npm-compatible single binary). ~10x faster install than Node/pnpm; no version-manager fatigue; reversible to Node via standard `package.json` if needed (`rm bun.lockb && npm install`). Production has zero JS runtime — the dashboard is a static SPA after `bun run build`, served from `web/dist/` by the Go server via `embed.FS`. **v1 ships static only.** Any future move to SSR or per-route streaming (e.g. a server-rendered chat UI) would require a runtime decision between Bun-in-production and Node; that decision is explicitly out of scope for v1. This is the same class of deferred infrastructure call as FR-D9 (log store backend swap) — shipped with a known-good default, revisited when measurements justify the complexity.
- **React 18 + Vite + TypeScript** (repo convention; runs unmodified under Bun).
- **Tailwind CSS + shadcn/ui** component primitives.
- **TanStack Router** for typed routing.
- **TanStack Query** for server state (list/get endpoints) with SSE-driven invalidation.
- **Zustand** for transient UI state (open drawers, filter selections, chat composer draft).
- **@tanstack/react-virtual** for log tails and fleet tables.
- **codemirror 6** for the diff viewer (read-only unified diff, syntax-highlighted).
- **date-fns** and `cronstrue` for schedule UI.
- **Vitest** for unit tests, **Playwright** for integration (both run via `bun run`).

### 9.2 Route Map

```
/                             -> redirect to /fleet
/login
/fleet                        -> Fleet view (table + filters + schedule calendar)
/fleet/schedules              -> Schedules tab
/fleet/schedules/:id
/inbox                        -> Inbox
/pipelines/:name              -> Canvas (default tab: overview)
/pipelines/:name/chat
/pipelines/:name/logs
/pipelines/:name/pr
/pipelines/:name/comments
/chat                         -> Global chat (spawn new pipelines)
/settings                     -> User settings (TZ, notifications)
/debug/:name                  -> Temporal Web escape hatch (iframe or link-out)
```

### 9.3 SSE Subscription Manager

A single `SSEManager` (Zustand slice) owns EventSource instances keyed by channel URL. Components subscribe via `useEvents(pipelineName)` which returns the latest event and increments a reactive counter. On each event, the manager both:

1. Invalidates the relevant TanStack Query cache key (triggering a refetch for the authoritative state), and
2. Optimistically applies the event to the in-memory store for immediate UI update.

This dual-write pattern avoids the "flicker on refetch" problem while keeping the server as the source of truth.

### 9.4 Optimistic Updates

Approve, pause, resume, stop: the UI optimistically sets `state.Status = waiting|paused|active|stopping` and shows a spinner badge. The subsequent SSE event (or refetch) confirms or rolls back.

### 9.5 Chat Rendering

Each chat message is a tagged union (`kind`: `text | plan | diff | status_card | approval_card | log_tail | mention | system`). Renderers live in `components/chat/messages/`. Plan cards render the `ChatIntentPlan` with Confirm/Edit/Cancel. Approval cards embed the ApprovalBanner component.

### 9.6 Canvas Composition

The canvas is a tabbed layout:

- **Overview**: StageTimeline + FanoutGrid + CostMeter + ApprovalBanner (when waiting).
- **Chat**: ChatThread bound to this pipeline.
- **Logs**: full-screen LogTail.
- **PR**: PR panel with CI and review comments.
- **Comments**: threaded comments list.

The StageTimeline and FanoutGrid are sibling components sharing a `PipelineStateProvider` that subscribes to `/api/v1/pipelines/{name}/events` and `work-orders` queries.

## 10. Native Shell (Tauri, Phase D5)

- Tauri app embeds the same React bundle. No code fork.
- The shell process (Rust) owns:
  - The menubar/system tray icon and its popover.
  - A global hotkey registration (`tauri-plugin-global-shortcut`).
  - Native notifications (`tauri-plugin-notification`) driven by an SSE subscription to `/api/v1/users/me/events`.
  - File drop handling: dropped paths are forwarded to the React side via a Tauri event, which inserts them into the global chat composer.
- Auth: OIDC PKCE is performed in the system browser via `tauri-plugin-shell` `open`. A custom URL scheme (`factory://auth-callback`) receives the redirect. The refresh token is stored in the macOS Keychain via `tauri-plugin-stronghold` (or native Keychain bindings). Access JWTs never touch disk.
- The shell talks to the factory server over HTTPS/SSE. There is no direct Temporal connection from the shell.

## 11. Backwards Compatibility

- No changes to `PipelineWorkflow`, `WorkOrderWorkflow`, `temporal/activities.go`, `gitops/`, `model/`, `stage/`, `pipeline/`, `orchestrator/`, or `config/`.
- No changes to existing API routes or CLI commands. The CLI remains fully functional and is the documented power-user interface.
- Local mode (v0.0) is unaffected. The dashboard requires hosted mode.
- `factory.yaml` gains optional sections (`dashboard`, `approvers`, `schedules.defaults`) that are ignored by v0.0 loaders.

## 12. Testing Strategy

- **Unit tests** for dashboard handlers under `server/dashboard_*_test.go`, using `httptest` and the existing mock factories.
- **SSE fanout tests** using an in-process hub and a fake Temporal history iterator.
- **Workflow tests** for `ChatSessionWorkflow` using `go.temporal.io/sdk/testsuite` (same pattern as `temporal/workflows_test.go`).
- **Frontend unit tests** with Vitest + React Testing Library. Mocked SSE via a manual `EventSource` stub.
- **Frontend integration tests** with Playwright against a docker-compose test stack (factory server + Temporal dev + Postgres + fake OIDC).
- **E2E scenario**: dashboard-driven J1..J6 journeys from the PRD, executed against a real Temporal cluster in CI.
- **Coverage targets**: 85% for new Go packages, 80% for `web/src` excluding UI primitives.

## 13. Deployment

- The factory server binary embeds the built React bundle via `go:embed web/dist`. `factory server --embedded-ui=false` disables embedding for dev.
- Postgres migrations run on server startup behind a `--migrate` flag or at deploy time via a separate `factory migrate` subcommand.
- The SSE hub is in-memory and single-replica. For multi-replica deployments, the hub needs a cross-instance event bus (NATS or Postgres `LISTEN/NOTIFY` with consistent hashing on pipeline name to pin subscribers to one replica). This is called out in tasks.md but not implemented in D1; single-replica is sufficient for MVP.
- OIDC client ID and secret, Postgres DSN, CSRF secret, and SSE token HMAC key are sourced from SSM Parameter Store (FR-H10.4 pattern).

## 14. Observability

- **Metrics** (Prometheus): `dashboard_sse_subscribers{pipeline}`, `dashboard_sse_events_emitted_total{type}`, `dashboard_chat_messages_total{kind}`, `dashboard_intent_parser_latency_seconds`, `dashboard_approval_latency_seconds`.
- **Logs**: `flog` structured logs for every handler; every SSE lifecycle (subscribe, unsubscribe, slow-consumer drop) is logged with `sub` and `pipeline`.
- **Audit**: every state-changing action writes to `audit_log` with `source`.

## 15. UI Wireframes

ASCII sketches of the three primary surfaces. These are intentionally low-fidelity — shadcn/ui component selection happens at implementation time. The goal is to pin down pane structure, information density, and the most important interactions.

### 15.1 Pipeline canvas

The `[ Chat ]` tab in the header is the per-pipeline chat surface (FR-D3.6). It reuses the same `ChatThread` component as the global chat in §15.3, but is scoped to this pipeline — the `bound_pipeline` field on `chat_sessions` pins every message's context so intent parsing can default verbs like `approve` / `pause` / `status` to this pipeline without the user re-typing the name. An unread-message dot decorates the tab label when new chat events arrive while another tab is active.

```
+------------------------------------------------------------------------------+
| Factory  >  alice/dark-mode-toggle                       [Bob] [Alice] [+2]  |
+------------------+-----------------------------------------------------------+
| FLEET            |  [ Overview ] [ Chat (2) ] [ Logs ] [ PR ] [ Comments ]   |
|                  |                  ^-- unread dot when chat events arrive   |
|  Active (3)      +-----------------------------------------------------------+
|  > dark-mode ... |  Refinery -> Foundry -> Planner -> [Assembler] -> V -> D  |
|  nightly-triage  |     OK        OK        OK          2/5 WOs     .    .    |
|  auth-refactor   |                                                           |
|                  |  +-- Approval needed (Planner) -----------------------+   |
|  Scheduled (2)   |  | tasks.md generated. 5 work orders. Review?         |   |
|  Inbox (3)       |  | [View diff]  [ Approve ]  [ Reject ]  comment: __  |   |
|                  |  +----------------------------------------------------+   |
|  + New pipeline  |                                                           |
|                  |  Work orders (Assembler fanout)                           |
|                  |  +---------+ +---------+ +---------+ +---------+          |
|                  |  | WO-1 OK | | WO-2 OK | | WO-3 .. | | WO-4    |          |
|                  |  | g1 g2 g3| | g1 g2 g3| | g1 .. . | | queued  |          |
|                  |  | $0.12   | | $0.18   | | retry 2 | |         |          |
|                  |  +---------+ +---------+ +---------+ +---------+          |
|                  |  +---------+                                              |
|                  |  | WO-5 !  |  <-- failed, floated to top                  |
|                  |  | g2 FAIL |                                              |
|                  |  +---------+                                              |
|                  |                                                           |
|                  |  Cost: $1.42  |  Stage: Assembler  |  Elapsed: 00:12:34   |
+------------------+-----------------------------------------------------------+
```

### 15.2 Fleet view

```
+------------------------------------------------------------------------------+
| Factory  >  Fleet                                            [me]  [search]  |
+------------------+-----------------------------------------------------------+
| FLEET            |  Filters: [status v] [owner v] [repo v] [stage v]  [x]    |
|  > Active        +-----------------------------------------------------------+
|  Recent          |  Cost today: $14.22  (org)   $3.10  (me)    [chart]       |
|  Scheduled       +-----------------------------------------------------------+
|  Inbox (3)       |  NAME               OWNER  STATUS   STAGE     COST  LAST  |
|  Schedules       |  dark-mode-toggle   alice  waiting  Planner   1.42  2m    |
|  Global chat     |  nightly-triage     carol  active   Assembler 0.87  1m    |
|                  |  auth-refactor      bob    STUCK!   Validator 2.31  34m   |
|                  |  billing-fix        dan    failed   Foundry   0.44  3h    |
|                  |  ...                                                      |
|                  |                                                           |
|                  |  Schedule calendar (next 7d)                              |
|                  |  Mon Tue Wed Thu Fri Sat Sun                              |
|                  |   2   2   2   2   2   1   1   <- runs/day                 |
+------------------+-----------------------------------------------------------+
```

### 15.3 Chat (global, spawning a new pipeline)

```
+------------------------------------------------------------------------------+
| Factory  >  Chat (global)                                            [me]    |
+------------------+-----------------------------------------------------------+
| FLEET            |                                                           |
|  Active (3)      |  you  >  add dark mode toggle to settings page            |
|  Scheduled       |                                                           |
|  Inbox (3)       |  factory > I think you want to start a feature pipeline.  |
|                  |           +- plan -----------------------------------+    |
|  > Global chat   |           | verb:     start                          |    |
|                  |           | pipeline: alice/dark-mode-toggle (new)   |    |
|                  |           | input:    "add dark mode toggle ..."     |    |
|                  |           | confidence: 0.94                         |    |
|                  |           +------------------------------------------+    |
|                  |           [ Confirm ]  [ Edit ]  [ Cancel ]               |
|                  |                                                           |
|                  |  you  > /status auth-refactor                             |
|                  |                                                           |
|                  |  factory > auth-refactor: active, Validator, $2.31,       |
|                  |           stuck 34m (no stage transition)  [ open ]      |
|                  |                                                           |
|                  +-----------------------------------------------------------+
|                  |  >  [ compose a message or /command ]              [Send] |
+------------------+-----------------------------------------------------------+
```

## 16. Open Questions

1. **Multi-replica SSE hub**: NATS vs Postgres NOTIFY vs sticky load balancer. Deferred to post-D1.
2. **Chat model routing**: reuse `roles.reviewer` or add a dedicated `roles.chat_intent`? Leaning toward dedicated with a fast default model.
3. **Comment storage in workflow vs Postgres**: chose Postgres for cross-pipeline queryability; revisit if audit becomes the single source of truth.
4. **Mobile**: out of scope for v1 but worth validating that the React bundle degrades gracefully on narrow viewports.
5. **Pipeline draft state**: when chat produces an intent plan but the user hasn't confirmed, where does the draft live? Currently in workflow state (pending plans map); should this move to Postgres?
