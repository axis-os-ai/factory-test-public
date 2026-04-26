# Factory v1.0 — Task Breakdown (Phase 1: Temporal Core)

Phase 1 implements the Temporal workflow engine, stage activities, server binary, and CLI dispatch. This is the foundation — all subsequent phases (incremental validation, PR feedback, cross-pipeline coordination) build on these primitives.

## Dependency Graph

```
T-H01 (go.mod + Temporal SDK)
  |
  +-- T-H02 (signal/query types)
  |     |
  |     +-- T-H03 (PipelineWorkflow)
  |     |     |
  |     |     +-- T-H06 (workflow unit tests)
  |     |
  |     +-- T-H04 (stage activities)
  |     |     |
  |     |     +-- T-H06 (workflow unit tests)
  |     |
  |     +-- T-H05 (WorkOrderWorkflow + activity)
  |           |
  |           +-- T-H06 (workflow unit tests)
  |
  +-- T-H07 (worker setup)
  |     |
  |     +-- T-H09 (factory server command)
  |
  +-- T-H08 (config schema v2)
  |     |
  |     +-- T-H09 (factory server command)
  |
  +-- T-H10 (HTTP server + API handlers)
  |     |
  |     +-- T-H09 (factory server command)
  |
  T-H11 (CLI dispatch: local vs hosted)
  |
  T-H12 (Docker Compose dev setup)
  |
  T-H13 (integration tests)
```

## Layer 1: Foundation (T-H01..T-H02)

### T-H01: Add Temporal SDK dependency

**What:** Add `go.temporal.io/sdk` and `github.com/stretchr/testify` to `go.mod`. Verify build succeeds.

**Files:**
- `go.mod` — add requires
- `go.sum` — generated

**Acceptance:**
- `go build ./...` succeeds
- `go test -race ./...` passes (no regression)
- Temporal SDK importable from `temporal/` package

**Estimate:** 15 min

---

### T-H02: Signal, query, and type definitions

**What:** Create `temporal/` package with signal/query constants, input/output types, and error classification.

**Files:**
- `temporal/signals.go` — signal names (`pause`, `resume`, `approve`, `stop`), query names (`get-status`, `get-stage-detail`), `GateApproval` struct
- `temporal/types.go` — `PipelineInput`, `PipelineOutput`, `PipelineState`, `StageActivityInput`, `StageActivityOutput`, `WorkOrderInput`, `WorkOrderOutput`, `ReviewInput`, `ReviewOutput`, `IncrementalValInput`, `DeployerOutput`, task queue constants
- `temporal/errors.go` — `classifyError()` mapping Factory errors to Temporal `NonRetryableApplicationError` (QualityError, ConfigError) vs retryable (NetworkError, everything else)

**Acceptance:**
- All types are JSON-serializable (Temporal codec requirement)
- `classifyError` correctly wraps QualityError and ConfigError as non-retryable
- `classifyError` passes through NetworkError as retryable
- Unit tests for `classifyError` covering all error types

**Estimate:** 1 hour

---

## Layer 2: Workflows (T-H03..T-H05)

### T-H03: PipelineWorkflow

**What:** Implement the main Temporal workflow that replaces `controller.executeFrom()`.

**Files:**
- `temporal/workflows.go` — `PipelineWorkflow` function, `checkPause` helper, `activityOptionsForStage`, `activityNameForStage`

**Behavior:**
1. Register query handler for `get-status` returning `PipelineState`
2. Create signal channels for pause/resume/approve/stop
3. Iterate through `pipeline.StagesForType(input.PipelineType)`
4. Before each stage: check pause signal (non-blocking), reload config (local activity)
5. For assembler stage: call `executeAssemblerWithQualityGates` (stub in this task, full impl in T-H05)
6. For deployer stage: execute activity, store PR URL in state
7. For all other stages: execute stage activity, handle errors
8. After each stage: check gate, block on approve signal if required
9. Update `PipelineState` throughout

**Acceptance:**
- Workflow compiles and registers with Temporal worker
- Stage ordering matches `pipeline.StagesForType()` for both "feature" and "bug"
- Pause/resume signal handling: pauses between stages, resumes on signal
- Gate handling: blocks on approve signal when gate configured
- Error handling: non-retryable errors terminate workflow, retryable errors use Temporal retry

**Estimate:** 3 hours

---

### T-H04: Stage activities

**What:** Implement activity wrappers for all stage executors. Each activity creates the stage executor, runs it, writes artifacts, and commits.

**Files:**
- `temporal/activities.go` — `StageActivities` struct with `Refinery`, `Foundry`, `Planner`, `Assembler`, `Validator`, `Deployer`, `Triager` methods. Also `ReloadConfig` local activity. Also `heartbeatLoop` helper.

**Pattern (each stage activity):**
1. Start heartbeat goroutine (30s interval)
2. Load or create `pipeline.Run` from factory dir
3. Create stage executor (reuses existing `stage.New*` constructors)
4. Call `executor.Execute(ctx, run, cfg)`
5. Classify errors via `classifyError()`
6. Write artifacts and commit via `writeAndCommit()` helper (reuses `gitops.Engine`)
7. Save run state
8. Return serializable output

**Shared helpers:**
- `heartbeatLoop(ctx, interval)` — calls `activity.RecordHeartbeat` on ticker
- `loadOrCreateRun(factoryDir, input)` — deserializes Run or creates new
- `writeAndCommit(ctx, git, run, result)` — writes artifacts to disk, `git add`, `git commit` with trailers
- `toActivityOutput(result)` — converts `StageResult` to serializable `StageActivityOutput`

**Acceptance:**
- All 7 stage activities register and can be called from workflow
- Heartbeat fires every 30s during execution
- Artifacts written to `.factory/pipelines/<name>/` and committed
- Error classification: QualityError → non-retryable, NetworkError → retryable
- `ReloadConfig` reads fresh `factory.yaml` (local activity, no heartbeat needed)

**Estimate:** 4 hours

---

### T-H05: WorkOrderWorkflow and activities

**What:** Implement the child workflow for work orders and the assembler quality gate orchestration.

**Files:**
- `temporal/work_order.go` — `WorkOrderWorkflow`, `executeAssemblerWithQualityGates`
- `temporal/activities.go` (extend) — `WorkOrder` activity (wraps `orchestrator.Worker.Execute`), `CrossFamilyReview` activity (wraps `stage.StageReviewer`), `IncrementalValidation` activity (lint+test in target dir)

**WorkOrderWorkflow:**
1. Execute `WorkOrder` activity on `factory-assembler` queue
2. Return result (Critic review is internal to Worker.Execute — existing v0.0 behavior)

**executeAssemblerWithQualityGates:**
1. Load work orders via local activity (wraps `orchestrator.Coordinator.Plan`)
2. For each WO:
   a. Skip if completed (`CompletedWorkOrders` check)
   b. Execute child `WorkOrderWorkflow` — Gate 1 (Critic is internal)
   c. If `reviewer_enabled`: execute `CrossFamilyReview` activity — Gate 2
   d. If `incremental_validation`: execute `IncrementalValidation` activity — Gate 3
   e. On any gate failure: fail the assembler with the WO ID and error
3. After all WOs: stub hook for post-assembler integration validation (Phase 2)

**CrossFamilyReview activity:**
1. Load the WO's committed files
2. Call `stage.StageReviewer.Review()` with cross-family model (uses `roles.reviewer` routing)
3. Return pass/fail with feedback

**IncrementalValidation activity:**
1. Run `go vet ./...` (or `npm run lint`) in target dir
2. Run `go test -race ./...` (or `npm test`) in target dir
3. Return pass/fail with output

**Acceptance:**
- Child workflow executes on `factory-assembler` task queue
- Three-gate flow: Critic (internal) → CrossFamilyReview → IncrementalValidation
- Skip completed WOs (resume idempotency)
- Gate failures surface WO ID in error message
- `reviewer_enabled: false` skips Gate 2
- `incremental_validation: false` skips Gate 3

**Estimate:** 4 hours

---

## Layer 3: Tests (T-H06)

### T-H06: Workflow unit tests

**What:** Test all workflows and signal handling using Temporal's test framework (`testsuite.WorkflowTestSuite`).

**Files:**
- `temporal/workflows_test.go` — test suite for PipelineWorkflow
- `temporal/work_order_test.go` — test suite for WorkOrderWorkflow

**Test cases (PipelineWorkflow):**
1. `TestPipelineWorkflow_FullRun` — all stages execute in order, workflow completes
2. `TestPipelineWorkflow_BugPipeline` — Triager → Planner → Assembler → Validator → Deployer
3. `TestPipelineWorkflow_PauseResume` — pause signal pauses, resume signal continues
4. `TestPipelineWorkflow_GateApproval` — blocks at gate, approve signal proceeds
5. `TestPipelineWorkflow_StageFailure_Retryable` — NetworkError triggers retry
6. `TestPipelineWorkflow_StageFailure_NonRetryable` — QualityError terminates
7. `TestPipelineWorkflow_StatusQuery` — query returns correct stage and status

**Test cases (WorkOrderWorkflow):**
8. `TestWorkOrderWorkflow_Success` — WO executes and returns
9. `TestAssemblerQualityGates_AllPass` — Critic → Reviewer → lint+test all pass
10. `TestAssemblerQualityGates_ReviewerReject` — reviewer rejects, error surfaces
11. `TestAssemblerQualityGates_LintFail` — lint fails, error surfaces
12. `TestAssemblerQualityGates_SkipCompleted` — completed WO skipped

**Pattern:**
```go
type PipelineSuite struct {
    suite.Suite
    testsuite.WorkflowTestSuite
    env *testsuite.TestWorkflowEnvironment
}

func (s *PipelineSuite) SetupTest() {
    s.env = s.NewTestWorkflowEnvironment()
}

func (s *PipelineSuite) TestPipelineWorkflow_FullRun() {
    s.env.OnActivity((*StageActivities).Refinery, mock.Anything, mock.Anything).
        Return(StageActivityOutput{Outcome: "PASS"}, nil)
    // ... mock all stages
    s.env.ExecuteWorkflow(PipelineWorkflow, PipelineInput{Name: "test", PipelineType: "feature"})
    s.True(s.env.IsWorkflowCompleted())
    s.NoError(s.env.GetWorkflowError())
}
```

**Acceptance:**
- All 12 test cases pass with `go test -race ./temporal/...`
- Tests use mocked activities (no real model calls or git operations)
- Signal tests use `RegisterDelayedCallback` for timing
- Query tests use `QueryWorkflow` on the test environment

**Estimate:** 4 hours

---

## Layer 4: Server Infrastructure (T-H07..T-H10)

### T-H07: Worker setup and registration

**What:** Implement factory functions to create and configure Temporal workers.

**Files:**
- `temporal/worker.go` — `NewPipelineWorker`, `NewAssemblerWorker`
- `temporal/client.go` — `NewClient` (Temporal client factory from config)

**NewPipelineWorker:**
1. Create worker on `factory-pipeline` queue
2. Register `PipelineWorkflow`
3. Register all `StageActivities` methods
4. Configure `MaxConcurrentActivityExecutionSize` from config

**NewAssemblerWorker:**
1. Create worker on `factory-assembler` queue
2. Register `WorkOrderWorkflow`
3. Register `WorkOrder`, `CrossFamilyReview`, `IncrementalValidation` activities
4. Configure `MaxConcurrentActivityExecutionSize` from config

**NewClient:**
1. Read Temporal address from config (default `localhost:7233`)
2. Read namespace from config (default `default`)
3. Optional TLS from config
4. Return `client.Client`

**Acceptance:**
- Both workers start and connect to Temporal dev server
- All workflows and activities registered correctly
- Worker count configurable via `pipeline.worker_count` and `pipeline.assembler_worker_count`
- TLS optional, no-TLS works for local dev

**Estimate:** 2 hours

---

### T-H08: Config schema v2

**What:** Extend `config.Config` with server, deployer, and coordination fields. All new fields `omitempty` for backward compatibility.

**Files:**
- `config/config.go` — add `ServerConfig`, `TemporalConfig`, `TLSConfig`, `AuthConfig`, `LimitsConfig`, `DeployerConfig`, `CoordinationConfig` structs. Add fields to `Config`, `QualityConfig`, `PipelineConfig`.

**New structs:**
- `ServerConfig{Address, Temporal, Auth, Limits}`
- `TemporalConfig{Address, Namespace, TLS}`
- `TLSConfig{CertFile, KeyFile}`
- `AuthConfig{Provider, Issuer}`
- `LimitsConfig{MaxConcurrentPipelines, MaxModelCallsPerMinute}`
- `DeployerConfig{AutoMerge, MonitorPR}`
- `CoordinationConfig{ProtectedFiles, MergeQueue, StaleBranchDays}`

**New fields on existing structs:**
- `QualityConfig` — `IncrementalValidation bool`, `IntegrationTestCmd string`, `MaxPRFeedbackIterations int`
- `PipelineConfig` — `AssemblerWorkerCount int`

**Acceptance:**
- Existing v0.0 `factory.yaml` (version "1") parses without error — all new fields default to zero
- New v1.0 `factory.yaml` (version "2") parses with all new fields
- `go test -race ./config/...` passes
- `cfg.Server.Address == ""` means local mode

**Estimate:** 2 hours

---

### T-H09: `factory server` command

**What:** Implement the `factory server` subcommand that starts the Factory server process.

**Files:**
- `cmd/server.go` — `runServer` function: connect to Temporal, create workers, create HTTP server, run all with graceful shutdown
- `main.go` — add `server` subcommand dispatch

**Behavior:**
1. Load config
2. Create Temporal client via `temporal.NewClient(cfg)`
3. Create pipeline worker via `temporal.NewPipelineWorker(tc, cfg)`
4. Create assembler worker via `temporal.NewAssemblerWorker(tc, cfg)`
5. Create HTTP API server via `server.New(tc, cfg)`
6. Run all components concurrently
7. On SIGTERM: drain workers (graceful shutdown), stop HTTP server
8. Log startup/shutdown events via flog

**Acceptance:**
- `factory server` starts and connects to Temporal
- Workers register and begin polling task queues
- HTTP API serves on configured port (default `:8080`)
- SIGTERM triggers graceful shutdown (workers drain, HTTP stops)
- Error logged if Temporal unreachable

**Estimate:** 2 hours

---

### T-H10: HTTP server and API handlers

**What:** Implement the HTTP API server that translates REST calls to Temporal operations.

**Files:**
- `server/server.go` — `Server` struct, `New`, `routes`, `ListenAndServe`, `Shutdown`
- `server/handlers.go` — API handlers: `handleStartPipeline`, `handleListPipelines`, `handleGetPipeline`, `handleApprove`, `handlePause`, `handleResume`, `handleStop`, `handleHealth`
- `server/handlers_test.go` — handler unit tests

**API Routes:**
| Method | Path | Handler | Temporal Op |
|--------|------|---------|-------------|
| POST | `/api/v1/pipelines` | `handleStartPipeline` | `ExecuteWorkflow` |
| GET | `/api/v1/pipelines` | `handleListPipelines` | `ListWorkflow` |
| GET | `/api/v1/pipelines/{name}` | `handleGetPipeline` | `QueryWorkflow` |
| POST | `/api/v1/pipelines/{name}/approve` | `handleApprove` | `SignalWorkflow` |
| POST | `/api/v1/pipelines/{name}/pause` | `handlePause` | `SignalWorkflow` |
| POST | `/api/v1/pipelines/{name}/resume` | `handleResume` | `SignalWorkflow` |
| DELETE | `/api/v1/pipelines/{name}` | `handleStop` | `CancelWorkflow` |
| GET | `/health` | `handleHealth` | Ping Temporal |

**Implementation:**
- Uses Go 1.22+ `http.ServeMux` method routing (`"POST /api/v1/pipelines"`)
- JSON request/response bodies
- Error responses as `{"error": "message", "code": "NOT_FOUND"}`
- Health endpoint returns worker count, Temporal connection status

**Acceptance:**
- All 8 API endpoints respond correctly
- Start pipeline → creates Temporal workflow, returns workflow ID
- Get pipeline → queries workflow state, returns stage/status
- Approve/pause/resume → sends signal, returns 200
- Stop → cancels workflow, returns 200
- Health → returns 200 with connection status
- Handler tests use mocked Temporal client

**Estimate:** 3 hours

---

## Layer 5: CLI + Dev Environment (T-H11..T-H12)

### T-H11: CLI dispatch (local vs hosted)

**What:** Modify CLI commands to dispatch to the server API when `server.address` is configured, otherwise preserve local mode.

**Files:**
- `cmd/run.go` — `runPipeline`: check `cfg.Server.Address`, call `runRemote` or `runLocal`
- `cmd/status.go` — `runStatus`: query server API or scan files
- `cmd/approve.go` — `runApprove`: signal server or write sentinel
- `cmd/pause.go` — `runPause`: signal server or write sentinel
- `cmd/stop.go` — `runStop`: cancel workflow or write sentinel
- `cmd/resume.go` — `runResume`: signal server or scan and resume
- `cmd/client.go` — NEW: shared HTTP client for server API calls (`apiClient` struct with `Post`, `Get`, `Delete` methods)

**Pattern:**
```go
func runPipeline(name, input string) error {
    cfg := loadConfig()
    if cfg.Server.Address != "" {
        return runRemote(cfg.Server.Address, name, input)
    }
    return runLocal(name, input, cfg)
}
```

**Acceptance:**
- `server.address` empty → all commands work exactly as v0.0 (zero behavior change)
- `server.address` set → commands hit HTTP API
- `factory run` in hosted mode sends POST, prints workflow ID
- `factory status` in hosted mode sends GET, prints stage/status
- `factory approve/pause/stop/resume` in hosted mode sends appropriate signal

**Estimate:** 3 hours

---

### T-H12: Docker Compose dev setup

**What:** Create Docker Compose config for local development: Factory server + Temporal dev server.

**Files:**
- `docker-compose.yml` — services: `temporal` (temporalite dev server), `factory-server` (built from source)
- `Dockerfile` — multi-stage build for Factory server

**Services:**
- `temporal`: `temporalio/auto-setup:latest` with Postgres persistence, ports `7233` (gRPC) + `8233` (web UI)
- `factory-server`: builds from `Dockerfile`, depends on `temporal`, mounts repo dir, exposes `:8080`

**Acceptance:**
- `docker compose up` starts both services
- Factory server connects to Temporal on startup
- Temporal web UI accessible at `http://localhost:8233`
- Factory API accessible at `http://localhost:8080/health`
- `docker compose down` cleans up

**Estimate:** 1 hour

---

## Layer 6: Integration (T-H13)

### T-H13: Integration tests

**What:** End-to-end test of a pipeline workflow running on Temporal with mocked model responses.

**Files:**
- `tests/integration/temporal_test.go` — integration test using real Temporal dev server

**Test cases:**
1. `TestIntegration_PipelineWorkflow_FullRun` — start workflow, mock model responses, verify all stages execute, verify artifacts committed
2. `TestIntegration_PauseResumeApprove` — start workflow with gates, send pause/resume/approve signals, verify workflow completes
3. `TestIntegration_ServerAPI` — start HTTP server, POST pipeline, GET status, verify pipeline running

**Setup:**
- Skip if Temporal not available (`testing.Short()` or env check)
- Use `httptest.NewServer` for mock model responses (same pattern as v0.0 integration tests)
- Temp directory for repo and factory state
- Real Temporal client connecting to dev server

**Acceptance:**
- Tests pass against local Temporal dev server
- Tests skip gracefully in CI if Temporal not available
- Full pipeline lifecycle verified: start → stages → gate → approve → complete

**Estimate:** 4 hours

---

## Summary

| Task | Description | Depends On | Estimate |
|------|-------------|------------|----------|
| T-H01 | Temporal SDK dependency | — | 15 min |
| T-H02 | Signal/query/type definitions | T-H01 | 1 hr |
| T-H03 | PipelineWorkflow | T-H02 | 3 hr |
| T-H04 | Stage activities | T-H02 | 4 hr |
| T-H05 | WorkOrderWorkflow + quality gates | T-H02 | 4 hr |
| T-H06 | Workflow unit tests | T-H03, T-H04, T-H05 | 4 hr |
| T-H07 | Worker setup | T-H01 | 2 hr |
| T-H08 | Config schema v2 | — | 2 hr |
| T-H09 | `factory server` command | T-H07, T-H08, T-H10 | 2 hr |
| T-H10 | HTTP server + API handlers | T-H02 | 3 hr |
| T-H11 | CLI dispatch (local vs hosted) | T-H08, T-H10 | 3 hr |
| T-H12 | Docker Compose dev setup | — | 1 hr |
| T-H13 | Integration tests | T-H09 | 4 hr |
| **Total** | | | **~33 hr** |

## Execution Order (critical path)

```
T-H01 → T-H02 → T-H03 + T-H04 + T-H05 (parallel) → T-H06
T-H08 (parallel with T-H01)
T-H07 (after T-H01)
T-H10 (after T-H02)
T-H09 (after T-H07 + T-H08 + T-H10)
T-H11 (after T-H08 + T-H10)
T-H12 (independent)
T-H13 (after T-H09)
```

**Critical path:** T-H01 → T-H02 → T-H03/T-H04/T-H05 → T-H06 → T-H07 → T-H09 → T-H13

## PR Strategy

Three PRs for Phase 1:

1. **PR #26: Temporal foundation (T-H01, T-H02, T-H08, T-H12)** — SDK dep, types, config schema, Docker Compose. No behavior change. Safe to merge early.

2. **PR #27: Temporal workflows + activities + tests (T-H03, T-H04, T-H05, T-H06, T-H07)** — The core implementation. PipelineWorkflow, stage activities, WorkOrderWorkflow, quality gates, worker setup, all workflow unit tests.

3. **PR #28: Server + CLI dispatch + integration tests (T-H09, T-H10, T-H11, T-H13)** — HTTP server, API handlers, CLI dispatch, integration tests. Enables `factory server` command.
