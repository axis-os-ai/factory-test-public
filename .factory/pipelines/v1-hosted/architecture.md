# Factory v1.0 — Technical Design

## 1. Package Structure

```
factory/
├── main.go                    # Entry point (unchanged)
├── cmd/                       # CLI commands (extended)
│   ├── run.go                 # factory run — dispatches to local or server
│   ├── server.go              # factory server — NEW: starts hosted server
│   ├── login.go               # factory login — NEW: auth flow
│   └── ...                    # existing commands (status, approve, pause, stop, resume)
├── config/                    # factory.yaml (extended schema v2)
├── gitops/                    # Git Engine (unchanged)
├── model/                     # Providers + Router (unchanged)
├── pipeline/                  # Run, Stage, StageResult (unchanged)
├── stage/                     # Stage executors (unchanged, wrapped as activities)
├── orchestrator/              # Coordinator + Worker (unchanged, wrapped as child workflows)
├── flog/                      # Structured logging (unchanged)
├── temporal/                  # NEW: Temporal integration layer
│   ├── workflows.go           # PipelineWorkflow, WorkOrderWorkflow
│   ├── activities.go          # Activity wrappers around stage executors
│   ├── signals.go             # Signal/query types and handlers
│   ├── worker.go              # Worker setup and registration
│   ├── client.go              # Temporal client factory
│   └── workflows_test.go      # Workflow unit tests (testsuite)
├── server/                    # NEW: HTTP API server
│   ├── server.go              # HTTP server, routes, middleware
│   ├── handlers.go            # API handlers (pipeline CRUD, auth)
│   └── auth.go                # Authentication (API key, OAuth)
└── tests/integration/         # Extended with Temporal integration tests
```

### Design Principle: Wrap, Don't Rewrite

The existing packages (`stage/`, `orchestrator/`, `pipeline/`, `model/`) stay unchanged. The new `temporal/` package wraps them as Temporal workflows and activities. This means:
- Local mode (v0.0) continues to work with zero changes
- The `temporal/` package is a thin adapter layer, not a rewrite
- Stage executors, model providers, git operations — all reused

---

## 2. Temporal Workflows

### 2.1 PipelineWorkflow

The main workflow. Replaces `controller.executeFrom()`.

```go
package temporal

import (
    "fmt"
    "time"

    "go.temporal.io/sdk/temporal"
    "go.temporal.io/sdk/workflow"

    "github.com/axis-os-ai/factory/config"
    "github.com/axis-os-ai/factory/pipeline"
)

// PipelineInput is the serializable input to the pipeline workflow.
type PipelineInput struct {
    Name         string `json:"name"`
    Input        string `json:"input"`
    PipelineType string `json:"pipeline_type"` // "feature" or "bug"
}

// PipelineOutput is the workflow result.
type PipelineOutput struct {
    Status string `json:"status"`
    PRURL  string `json:"pr_url,omitempty"`
}

// PipelineState holds mutable workflow state exposed via queries.
type PipelineState struct {
    CurrentStage string `json:"current_stage"`
    Status       string `json:"status"`
    Paused       bool   `json:"paused"`
    LastError    string `json:"last_error,omitempty"`
    PRURL        string `json:"pr_url,omitempty"`
}

func PipelineWorkflow(ctx workflow.Context, input PipelineInput) (PipelineOutput, error) {
    state := &PipelineState{Status: "active"}

    // Register query handler
    if err := workflow.SetQueryHandler(ctx, QueryGetStatus, func() (PipelineState, error) {
        return *state, nil
    }); err != nil {
        return PipelineOutput{}, err
    }

    // Signal channels
    pauseCh := workflow.GetSignalChannel(ctx, SignalPause)
    resumeCh := workflow.GetSignalChannel(ctx, SignalResume)
    approveCh := workflow.GetSignalChannel(ctx, SignalApprove)

    stages := pipeline.StagesForType(input.PipelineType)

    for _, stage := range stages {
        state.CurrentStage = stage.String()

        // Check pause signal (non-blocking)
        checkPause(ctx, pauseCh, resumeCh, state)

        // Hot-reload config via local activity
        cfg := reloadConfig(ctx)

        // Execute stage
        actOpts := activityOptionsForStage(stage, cfg)
        actCtx := workflow.WithActivityOptions(ctx, actOpts)

        stageInput := StageActivityInput{
            Pipeline:     input.Name,
            PipelineType: input.PipelineType,
            Input:        input.Input,
            Stage:        stage.String(),
        }

        if stage == pipeline.StageAssembler {
            // Assembler: child workflows with per-WO quality gates
            err := executeAssemblerWithQualityGates(ctx, stageInput, cfg)
            if err != nil {
                state.Status = "error"
                state.LastError = err.Error()
                return PipelineOutput{}, err
            }

            // Post-assembler: test writers + integration validation
            runPostAssembler(ctx, stageInput, cfg)

        } else if stage == pipeline.StageDeployer {
            // Deployer: create PR then enter feedback loop
            var deployResult DeployerOutput
            err := workflow.ExecuteActivity(actCtx, ActivityDeployer, stageInput).Get(ctx, &deployResult)
            if err != nil {
                state.Status = "error"
                state.LastError = err.Error()
                return PipelineOutput{}, err
            }
            state.PRURL = deployResult.PRURL

            // PR feedback loop
            if cfg.Deployer.MonitorPR {
                err = runPRFeedbackLoop(ctx, stageInput, cfg, state, pauseCh, resumeCh)
                if err != nil {
                    return PipelineOutput{}, err
                }
            }
        } else {
            // Standard stage: execute as activity
            var result StageActivityOutput
            err := workflow.ExecuteActivity(actCtx, activityNameForStage(stage), stageInput).Get(ctx, &result)
            if err != nil {
                state.Status = "error"
                state.LastError = err.Error()
                return PipelineOutput{}, err
            }
        }

        // Gate check
        if stage.RequiresGate(cfg.Gates) {
            state.Status = "waiting"
            var approval GateApproval
            approveCh.Receive(ctx, &approval)
            state.Status = "active"
        }
    }

    state.Status = "completed"
    return PipelineOutput{Status: "completed", PRURL: state.PRURL}, nil
}
```

### 2.2 WorkOrderWorkflow

Child workflow for each work order. Wraps `Worker.Execute()`.

```go
type WorkOrderInput struct {
    Pipeline     string `json:"pipeline"`
    OrderID      string `json:"order_id"`
    Description  string `json:"description"`
    Files        []string `json:"files"`
    TargetDir    string `json:"target_dir,omitempty"`
    SystemPrefix string `json:"system_prefix"`
}

type WorkOrderOutput struct {
    CommitHash string   `json:"commit_hash"`
    Files      []string `json:"files"`
    Tokens     int      `json:"tokens"`
}

func WorkOrderWorkflow(ctx workflow.Context, input WorkOrderInput) (WorkOrderOutput, error) {
    // Gate 1: Generate code (includes Critic review internally)
    actOpts := workflow.ActivityOptions{
        TaskQueue:           TaskQueueAssembler,
        StartToCloseTimeout: 10 * time.Minute,
        HeartbeatTimeout:    60 * time.Second,
        RetryPolicy: &temporal.RetryPolicy{
            InitialInterval:    2 * time.Second,
            BackoffCoefficient: 1.5,
            MaximumAttempts:    4,
            NonRetryableErrorTypes: []string{"QualityError", "ConfigError"},
        },
    }
    actCtx := workflow.WithActivityOptions(ctx, actOpts)

    var genResult WorkOrderOutput
    err := workflow.ExecuteActivity(actCtx, ActivityWorkOrder, input).Get(ctx, &genResult)
    if err != nil {
        return WorkOrderOutput{}, err
    }

    return genResult, nil
}
```

---

## 3. Activities

Activities wrap existing stage executors. Each activity receives serializable input, creates the required in-memory objects, calls the existing executor, and returns serializable output.

### 3.1 Activity Struct

```go
// StageActivities holds dependencies shared across all stage activities.
// Registered as a struct so Temporal registers all exported methods.
type StageActivities struct {
    RepoDir    string
    FactoryDir string
    Router     *model.Router
    Git        gitops.Engine
    Loader     *config.Loader
}
```

### 3.2 Stage Activity Pattern

Each stage follows the same pattern:

```go
func (a *StageActivities) Refinery(ctx context.Context, input StageActivityInput) (StageActivityOutput, error) {
    // Heartbeat periodically during model calls
    go heartbeatLoop(ctx, 30*time.Second)

    // Load run state
    run, err := loadOrCreateRun(a.FactoryDir, input)
    if err != nil {
        return StageActivityOutput{}, err
    }

    // Create executor (reuses existing stage package)
    executor := stage.NewRefinery(a.Router, a.RepoDir, a.Git)
    cfg := a.Loader.Current()

    // Execute (identical to v0.0)
    result, err := executor.Execute(ctx, run, cfg)
    if err != nil {
        // Classify error for Temporal retry policy
        return StageActivityOutput{}, classifyError(err)
    }

    // Write artifacts and commit (same as controller.executeFrom)
    if err := writeAndCommit(ctx, a.Git, run, result); err != nil {
        return StageActivityOutput{}, err
    }

    // Save run state
    if err := run.Save(runPath(a.FactoryDir, input.Pipeline)); err != nil {
        return StageActivityOutput{}, err
    }

    return toActivityOutput(result), nil
}
```

### 3.3 Heartbeat Loop

Used during long model calls (SSE streaming can run 5+ minutes):

```go
func heartbeatLoop(ctx context.Context, interval time.Duration) {
    ticker := time.NewTicker(interval)
    defer ticker.Stop()
    for {
        select {
        case <-ctx.Done():
            return
        case <-ticker.C:
            activity.RecordHeartbeat(ctx, nil)
        }
    }
}
```

### 3.4 Error Classification

Maps Factory error types to Temporal's retry semantics:

```go
func classifyError(err error) error {
    // Quality errors: do NOT retry at Temporal level (handled by generator-critic loop)
    var qe *orchestrator.QualityError
    if errors.As(err, &qe) {
        return temporal.NewNonRetryableApplicationError(err.Error(), "QualityError", err)
    }

    // Config errors: do NOT retry
    if strings.Contains(err.Error(), "config") || strings.Contains(err.Error(), "missing") {
        return temporal.NewNonRetryableApplicationError(err.Error(), "ConfigError", err)
    }

    // Network errors: retry (Temporal will use the RetryPolicy)
    var ne *model.NetworkError
    if errors.As(err, &ne) {
        return err // retryable by default
    }

    // Everything else: retry (infra errors, transient failures)
    return err
}
```

### 3.5 Activity Registration

All activities registered on the worker:

```go
// Stage activities (one method per stage)
a.Refinery(ctx, input)     // wraps stage.Refinery
a.Foundry(ctx, input)      // wraps stage.Foundry
a.Planner(ctx, input)      // wraps stage.Planner
a.Assembler(ctx, input)    // wraps assembler (orchestrator.Coordinator)
a.Validator(ctx, input)    // wraps stage.Validator
a.Deployer(ctx, input)     // wraps stage.Deployer
a.Triager(ctx, input)      // wraps stage.Triager

// Sub-activities
a.WorkOrder(ctx, input)           // wraps orchestrator.Worker.Execute
a.CrossFamilyReview(ctx, input)   // wraps stage.StageReviewer
a.IncrementalValidation(ctx, input)  // lint + test in target dir
a.IntegrationValidation(ctx, input)  // full test harness
a.Fixer(ctx, input)               // wraps stage.Fixer
a.TestWriter(ctx, input)          // wraps stage.TestWriter
a.E2ETestWriter(ctx, input)       // wraps stage.E2ETestWriter
a.Reporter(ctx, input)            // wraps stage.Reporter
a.PollPRFeedback(ctx, input)      // polls GitHub API for PR events
a.ReplyToComment(ctx, input)      // posts reply comment on PR
a.MergePR(ctx, input)             // merges PR via gh CLI
a.ReloadConfig(ctx)               // local activity, reads factory.yaml
```

---

## 4. Signal and Query Types

```go
package temporal

// Signal names
const (
    SignalPause   = "pause"
    SignalResume  = "resume"
    SignalApprove = "approve"
    SignalStop    = "stop"
)

// Query names
const (
    QueryGetStatus      = "get-status"
    QueryGetStageDetail = "get-stage-detail"
)

// GateApproval is the payload for the approve signal.
type GateApproval struct {
    Approver string `json:"approver"`
    Comment  string `json:"comment,omitempty"`
}
```

### Pause/Resume Pattern

```go
// checkPause drains any pending pause signal and blocks until resume.
func checkPause(
    ctx workflow.Context,
    pauseCh, resumeCh workflow.ReceiveChannel,
    state *PipelineState,
) {
    for {
        // Non-blocking check for pause
        var pause bool
        if !pauseCh.ReceiveAsync(&pause) {
            return // no pause signal, continue
        }

        state.Status = "paused"
        state.Paused = true

        // Block until resume
        resumeCh.Receive(ctx, nil)
        state.Status = "active"
        state.Paused = false
    }
}
```

---

## 5. Per-WO Quality Gates (Assembler)

The assembler workflow spawns child workflows and runs quality gates between them:

```go
func executeAssemblerWithQualityGates(
    ctx workflow.Context,
    input StageActivityInput,
    cfg *config.Config,
) error {
    // Load work orders (via local activity)
    orders := loadWorkOrders(ctx, input)

    for _, order := range orders {
        // Skip completed WOs (resume idempotency)
        if isCompleted(ctx, input.Pipeline, order.ID) {
            continue
        }

        // Gate 1: Generate + Critic (child workflow)
        childOpts := workflow.ChildWorkflowOptions{
            WorkflowID: fmt.Sprintf("%s/%s", input.Pipeline, order.ID),
            TaskQueue:  TaskQueueAssembler,
            RetryPolicy: &temporal.RetryPolicy{
                MaximumAttempts:        4,
                NonRetryableErrorTypes: []string{"QualityError"},
            },
        }
        childCtx := workflow.WithChildOptions(ctx, childOpts)

        var woResult WorkOrderOutput
        err := workflow.ExecuteChildWorkflow(childCtx, WorkOrderWorkflow, order).Get(ctx, &woResult)
        if err != nil {
            return fmt.Errorf("WO %s failed: %w", order.ID, err)
        }

        // Gate 2: Cross-family adversarial review
        if cfg.Quality.ReviewerEnabled {
            reviewOpts := workflow.ActivityOptions{
                StartToCloseTimeout: 5 * time.Minute,
                HeartbeatTimeout:    30 * time.Second,
                RetryPolicy:         defaultRetryPolicy(cfg),
            }
            reviewCtx := workflow.WithActivityOptions(ctx, reviewOpts)

            var reviewResult ReviewOutput
            err := workflow.ExecuteActivity(reviewCtx, ActivityCrossFamilyReview,
                ReviewInput{Pipeline: input.Pipeline, OrderID: order.ID, Files: woResult.Files},
            ).Get(ctx, &reviewResult)
            if err != nil {
                return fmt.Errorf("WO %s failed adversarial review: %w", order.ID, err)
            }
        }

        // Gate 3: Incremental lint + test
        if cfg.Quality.IncrementalValidation {
            valOpts := workflow.ActivityOptions{
                StartToCloseTimeout: 3 * time.Minute,
                RetryPolicy: &temporal.RetryPolicy{MaximumAttempts: 1}, // no retry, fail-fast
            }
            valCtx := workflow.WithActivityOptions(ctx, valOpts)

            err := workflow.ExecuteActivity(valCtx, ActivityIncrementalValidation,
                IncrementalValInput{Pipeline: input.Pipeline, TargetDir: order.TargetDir},
            ).Get(ctx, nil)
            if err != nil {
                return fmt.Errorf("WO %s failed incremental validation: %w", order.ID, err)
            }
        }
    }

    return nil
}
```

---

## 6. Task Queues

```
factory-pipeline     — PipelineWorkflow + all stage activities
factory-assembler    — WorkOrderWorkflow + WorkOrder activity + CrossFamilyReview
```

Separation enables:
- Scale assembler workers independently (code gen is the bottleneck)
- Different machine specs (assembler workers need more memory for large context windows)
- Rate limiting per queue (assembler workers consume more model API budget)

---

## 7. Server Binary

### 7.1 `factory server` Command

```go
// cmd/server.go
func runServer(cfg *config.Config) error {
    // 1. Connect to Temporal
    tc, err := temporal.NewClient(cfg.Server.Temporal)

    // 2. Start workers
    pipelineWorker := temporal.NewPipelineWorker(tc, cfg)
    assemblerWorker := temporal.NewAssemblerWorker(tc, cfg)

    // 3. Start HTTP API server
    apiServer := server.New(tc, cfg)

    // 4. Run all components (blocking, graceful shutdown on SIGTERM)
    return runAll(pipelineWorker, assemblerWorker, apiServer)
}
```

### 7.2 HTTP API

```go
// server/server.go
type Server struct {
    temporal client.Client
    cfg      *config.Config
    router   *http.ServeMux
}

func (s *Server) routes() {
    s.router.HandleFunc("POST /api/v1/pipelines", s.handleStartPipeline)
    s.router.HandleFunc("GET /api/v1/pipelines", s.handleListPipelines)
    s.router.HandleFunc("GET /api/v1/pipelines/{name}", s.handleGetPipeline)
    s.router.HandleFunc("POST /api/v1/pipelines/{name}/approve", s.handleApprove)
    s.router.HandleFunc("POST /api/v1/pipelines/{name}/pause", s.handlePause)
    s.router.HandleFunc("POST /api/v1/pipelines/{name}/resume", s.handleResume)
    s.router.HandleFunc("DELETE /api/v1/pipelines/{name}", s.handleStop)
    s.router.HandleFunc("GET /api/v1/pipelines/{name}/logs", s.handleStreamLogs)
    s.router.HandleFunc("GET /health", s.handleHealth)
}
```

### 7.3 API Handler Pattern

Each handler translates HTTP to Temporal operations:

```go
func (s *Server) handleStartPipeline(w http.ResponseWriter, r *http.Request) {
    var req StartPipelineRequest
    json.NewDecoder(r.Body).Decode(&req)

    // Start Temporal workflow
    opts := client.StartWorkflowOptions{
        ID:        req.Name,
        TaskQueue: TaskQueuePipeline,
    }
    we, err := s.temporal.ExecuteWorkflow(r.Context(), opts, PipelineWorkflow, PipelineInput{
        Name:         req.Name,
        Input:        req.Input,
        PipelineType: req.Type,
    })
    // ...
}

func (s *Server) handleApprove(w http.ResponseWriter, r *http.Request) {
    name := r.PathValue("name")
    err := s.temporal.SignalWorkflow(r.Context(), name, "", SignalApprove, GateApproval{
        Approver: r.Header.Get("X-User-ID"),
    })
    // ...
}

func (s *Server) handleGetPipeline(w http.ResponseWriter, r *http.Request) {
    name := r.PathValue("name")
    resp, err := s.temporal.QueryWorkflow(r.Context(), name, "", QueryGetStatus)
    var status PipelineState
    resp.Get(&status)
    json.NewEncoder(w).Encode(status)
}
```

---

## 8. CLI Dispatch

The CLI detects local vs. hosted mode and dispatches accordingly:

```go
// cmd/run.go
func runPipeline(name, input string) error {
    cfg := loadConfig()

    if cfg.Server.Address != "" {
        // Hosted mode: HTTP API call
        return runRemote(cfg.Server.Address, name, input)
    }

    // Local mode: v0.0 behavior (unchanged)
    return runLocal(name, input, cfg)
}
```

`runRemote` is a thin HTTP client:

```go
func runRemote(serverAddr, name, input string) error {
    resp, err := http.Post(serverAddr+"/api/v1/pipelines", "application/json",
        bytes.NewReader(marshalJSON(StartPipelineRequest{Name: name, Input: input})))
    // Stream progress via SSE from /api/v1/pipelines/{name}/logs
    return streamLogs(serverAddr, name)
}
```

---

## 9. Worker Setup

### 9.1 Pipeline Worker

```go
func NewPipelineWorker(tc client.Client, cfg *config.Config) worker.Worker {
    w := worker.New(tc, TaskQueuePipeline, worker.Options{
        MaxConcurrentActivityExecutionSize:     cfg.Pipeline.WorkerCount,
        MaxConcurrentWorkflowTaskExecutionSize: cfg.Pipeline.WorkerCount * 2,
    })

    // Workflows
    w.RegisterWorkflow(PipelineWorkflow)

    // Activities (struct-based, shares dependencies)
    activities := &StageActivities{
        RepoDir:    cfg.RepoDir,
        FactoryDir: cfg.FactoryDir,
        Router:     buildRouter(cfg),
        Git:        gitops.NewExecEngine(cfg.RepoDir),
        Loader:     config.NewLoader(cfg.FactoryDir),
    }
    w.RegisterActivity(activities)

    return w
}
```

### 9.2 Assembler Worker

```go
func NewAssemblerWorker(tc client.Client, cfg *config.Config) worker.Worker {
    w := worker.New(tc, TaskQueueAssembler, worker.Options{
        MaxConcurrentActivityExecutionSize: cfg.Pipeline.AssemblerWorkerCount,
    })

    w.RegisterWorkflow(WorkOrderWorkflow)
    w.RegisterActivity(&StageActivities{...})

    return w
}
```

---

## 10. Activity Options Per Stage

```go
func activityOptionsForStage(stage pipeline.Stage, cfg *config.Config) workflow.ActivityOptions {
    budget := cfg.Quality.TransientRetryBudget
    if budget == 0 {
        budget = 2
    }

    base := workflow.ActivityOptions{
        StartToCloseTimeout: 10 * time.Minute,
        HeartbeatTimeout:    60 * time.Second,
        RetryPolicy: &temporal.RetryPolicy{
            InitialInterval:        2 * time.Second,
            BackoffCoefficient:     1.5,
            MaximumAttempts:        int32(budget + 1),
            NonRetryableErrorTypes: []string{"QualityError", "ConfigError"},
        },
    }

    switch stage {
    case pipeline.StageRefinery, pipeline.StageFoundry:
        base.StartToCloseTimeout = 15 * time.Minute // design stages run longer
    case pipeline.StageAssembler:
        base.TaskQueue = TaskQueueAssembler
        base.StartToCloseTimeout = 30 * time.Minute // many WOs
        base.HeartbeatTimeout = 120 * time.Second
    case pipeline.StageValidator:
        base.StartToCloseTimeout = 10 * time.Minute
    case pipeline.StageDeployer:
        base.StartToCloseTimeout = 5 * time.Minute
        base.HeartbeatTimeout = 30 * time.Second
    }

    return base
}
```

---

## 11. Config Schema v2

New fields added to `config.Config` (existing fields unchanged):

```go
type Config struct {
    // ... existing fields ...
    Server       ServerConfig       `yaml:"server,omitempty"`
    Deployer     DeployerConfig     `yaml:"deployer,omitempty"`
    Coordination CoordinationConfig `yaml:"coordination,omitempty"`
}

type ServerConfig struct {
    Address  string         `yaml:"address,omitempty"`  // empty = local mode
    Temporal TemporalConfig `yaml:"temporal,omitempty"`
    Auth     AuthConfig     `yaml:"auth,omitempty"`
    Limits   LimitsConfig   `yaml:"limits,omitempty"`
}

type TemporalConfig struct {
    Address   string    `yaml:"address"`
    Namespace string    `yaml:"namespace"`
    TLS       TLSConfig `yaml:"tls,omitempty"`
}

type TLSConfig struct {
    CertFile string `yaml:"cert_file,omitempty"`
    KeyFile  string `yaml:"key_file,omitempty"`
}

type AuthConfig struct {
    Provider string `yaml:"provider,omitempty"` // "api_key" or "oauth2"
    Issuer   string `yaml:"issuer,omitempty"`
}

type LimitsConfig struct {
    MaxConcurrentPipelines  int `yaml:"max_concurrent_pipelines,omitempty"`
    MaxModelCallsPerMinute  int `yaml:"max_model_calls_per_minute,omitempty"`
}

type DeployerConfig struct {
    AutoMerge bool `yaml:"auto_merge,omitempty"`
    MonitorPR bool `yaml:"monitor_pr,omitempty"`
}

type CoordinationConfig struct {
    ProtectedFiles []string `yaml:"protected_files,omitempty"`
    MergeQueue     string   `yaml:"merge_queue,omitempty"` // fifo | dependency-first
    StaleBranchDays int     `yaml:"stale_branch_days,omitempty"`
}

// QualityConfig additions:
type QualityConfig struct {
    // ... existing fields ...
    IncrementalValidation    bool   `yaml:"incremental_validation,omitempty"`
    IntegrationTestCmd       string `yaml:"integration_test_cmd,omitempty"`
    MaxPRFeedbackIterations  int    `yaml:"max_pr_feedback_iterations,omitempty"`
}

// PipelineConfig additions:
type PipelineConfig struct {
    WorkerCount          int `yaml:"worker_count"`
    AssemblerWorkerCount int `yaml:"assembler_worker_count,omitempty"`
}
```

All new fields are `omitempty`. Old `factory.yaml` files (version "1") parse without error — new fields default to zero values. Config version "2" is the target for hosted mode features.

---

## 12. Testing Strategy

### 12.1 Workflow Unit Tests (Temporal test framework)

```go
func (s *PipelineSuite) TestPipelineWorkflow_FullRun() {
    // Mock all stage activities
    s.env.OnActivity((*StageActivities).Refinery, mock.Anything, mock.Anything).
        Return(StageActivityOutput{Outcome: "PASS"}, nil)
    s.env.OnActivity((*StageActivities).Foundry, mock.Anything, mock.Anything).
        Return(StageActivityOutput{Outcome: "PASS"}, nil)
    // ... etc for all stages

    s.env.ExecuteWorkflow(PipelineWorkflow, PipelineInput{
        Name: "test", PipelineType: "feature",
    })

    s.True(s.env.IsWorkflowCompleted())
    s.NoError(s.env.GetWorkflowError())
}

func (s *PipelineSuite) TestPipelineWorkflow_PauseResumeSignal() {
    s.env.RegisterDelayedCallback(func() {
        s.env.SignalWorkflow(SignalPause, true)
    }, time.Minute)
    s.env.RegisterDelayedCallback(func() {
        s.env.SignalWorkflow(SignalResume, true)
    }, 2*time.Minute)

    // ... mock activities, execute, assert
}

func (s *PipelineSuite) TestPipelineWorkflow_GateApproval() {
    s.env.RegisterDelayedCallback(func() {
        s.env.SignalWorkflow(SignalApprove, GateApproval{Approver: "abhi"})
    }, time.Second)

    // ... mock activities with gates enabled, execute, assert
}
```

### 12.2 Activity Tests

Activities are tested by calling the existing stage executors directly (same as v0.0 tests). The activity wrapper is thin enough to not need separate unit tests — the workflow tests cover the integration.

### 12.3 Integration Tests

```
Docker Compose:
  - Temporal dev server (temporalite)
  - Factory server (built from source)
  - Mock model server (httptest)

Test: start pipeline workflow, verify stages execute, send approve signal,
      verify PR created, send feedback, verify fix loop runs.
```

---

## 13. Dependencies

```
go.temporal.io/sdk v1.29+     # Temporal Go SDK
github.com/stretchr/testify   # Required by Temporal test framework
gopkg.in/yaml.v3              # Existing (config parsing)
```

### What stays stdlib-only:
- `model/` — HTTP clients, SSE streaming, JSON parsing
- `gitops/` — exec.CommandContext for git/gh
- `stage/` — stage executors, personas, prompts
- `config/` — YAML parsing
- `flog/` — log/slog wrapper
- `server/` — net/http (Go 1.22+ routing)

### What adds Temporal dependency:
- `temporal/` — workflow definitions, activity wrappers, worker setup
- `cmd/server.go` — Temporal client initialization
- `tests/integration/` — Temporal test framework

---

## 14. Migration from v0.0

### What stays unchanged (zero modifications):
- `model/` (all providers, router, NetworkError)
- `gitops/` (all git operations)
- `stage/` (all executors, personas, prompts, review loop)
- `orchestrator/` (Coordinator, Worker, Critic, types)
- `pipeline/run.go` (Run struct, state machine)
- `pipeline/stage.go` (Stage enum, sequencing)
- `flog/` (logging)
- `config/` (loader, validation — extended, not modified)

### What gets extended:
- `config/config.go` — new fields with `omitempty` (backward compatible)
- `cmd/` — new commands (server, login), dispatch logic in existing commands
- `pipeline/controller.go` — preserved for local mode, not used in hosted mode

### What gets added:
- `temporal/` — new package (workflows, activities, worker, client)
- `server/` — new package (HTTP API, handlers, auth)

### What gets removed:
- Nothing. Local mode is preserved entirely.

---

## 15. Metrics

### 15.1 Why a metrics suite

Factory's structured logs (slog JSON) and the dashboard SSE event stream are great for *what happened* on a single run, but they don't aggregate well across runs. The metric suite (issue #357) gives operators four kinds of signal that logs can't:

1. **Task effectiveness** — pipeline success rate, retry frequency
2. **Quality of Service** — end-to-end + per-stage latency distributions
3. **Resource efficiency** — token consumption per provider, tool call rates
4. **Security & operational health** — circuit-breaker state, validator-layer regressions

The labels are intentionally narrow so a Prometheus scrape stays cheap; cardinality risks (model-hallucinated tool names) are bounded by sentinel values rather than passing caller-controlled strings into label sets.

### 15.2 Implementation

`internal/metrics/` is a self-contained Prometheus-text exposition layer. The Counter/Gauge/Histogram primitives are hand-rolled (no `prometheus/client_golang` dep) — the text format is the stable scrape contract, and the foundation stays small until a feature-wall (linked counters, native histograms, exemplars) forces the substitution. Public surface mirrors `client_golang`'s verbs (`NewCounter`/`Inc`/`Add`/`Observe`/`Set`) so the swap-in is mechanical.

`internal/metrics/factory.go` declares every package-level metric Factory exposes. Adding a new metric is one line in this file + one line at the call site; `go build` catches every dangling reference.

The `/metrics` HTTP handler (in `server/`) renders `metrics.DefaultRegistry` in Prometheus text format. Enabled via `metrics.enabled` in `factory.yaml` (default on).

### 15.3 Collector inventory (v0)

| Metric | Type | Labels | Wire site | Increment semantics |
|---|---|---|---|---|
| `factory_pipeline_runs_total` | counter | `kind`, `outcome` | `pipeline/controller.go` terminal transitions | Once per pipeline terminal state |
| `factory_pipeline_duration_seconds` | histogram | `kind`, `outcome` | `pipeline/controller.go` terminal transitions | Once per pipeline run |
| `factory_stage_duration_seconds` | histogram | `stage`, `outcome` | `pipeline/controller.go::ObserveStageDuration` | Once per stage execution |
| `factory_circuit_state` | gauge | `name` | `internal/circuit/breaker.go::transition` via `OnTransition` callback wired in `cmd/common.go` | Set on every state change (Closed/HalfOpen/Open → 0/1/2) |
| `factory_model_tokens_total` | counter | `provider`, `direction` | `model/router.go::CompleteWith` (fast path + fallback) | Add by token count on every successful provider call |
| `factory_tool_calls_total` | counter | `tool`, `outcome` | `server/tools/registry.go::Execute` | Once per dispatch; unknown-tool requests aggregate under sentinel `__unknown__` |
| `factory_retries_total` | counter | `stage`, `reason` | `pipeline/controller.go` transient + fixer loops | Once per retry attempt; `reason=transient` for provider flap, `reason=fixer` for validator-fail-then-fix |
| `factory_validator_layer_failures_total` | counter | `layer`, `project_kind` | `stage/validator.go` per-layer call sites | Per `(layer × project_kind)` failure; `e2e` and `spec_compliance` use empty `project_kind` (language-agnostic) |

### 15.4 Cardinality bounds

Prometheus label cardinality has a hard cost — every distinct label-set creates a permanent series in the registry. Factory bounds cardinality at every wire site:

- **Stage labels** are drawn from the fixed `pipeline.AllStages()` slice. Adding a new stage is a controlled change, not user input.
- **Provider labels** are drawn from the configured provider set in `factory.yaml`. Three providers today.
- **Tool labels** are drawn from the registered tool set. The chat handler's per-name budget caps repeats per turn, but the *set of distinct names* across the service lifetime is what matters for cardinality. Unknown-tool dispatches (model hallucinations) all aggregate under the `__unknown__` sentinel — the actual hallucinated name flows to slog/the returned error so operators retain diagnostics.
- **Circuit names** are a fixed 5-element set (anthropic / openai / google / temporal / postgres). New names are added explicitly in `cmd/common.go`.
- **Validator layer + project_kind** are bounded by `projectkind.Layer` + `projectkind.Kind` enums.

A metric with a caller-controlled string label is a bug; the registry will grow without bound and the scrape output will eventually OOM the scraper. The pattern for adding a new metric: identify every input that flows into a label, confirm each one is a fixed enum or registered set, and prefer a sentinel + log over a raw passthrough when the input is open-ended.

### 15.5 Concurrency contract

The metric primitives (`Counter`/`Gauge`/`Histogram`) serialize through internal mutexes and atomics; every public method is safe under concurrent use. The hot-path overhead per increment is one map lookup + one atomic add (counter) or atomic store (gauge). Histograms additionally walk the bucket vector to find the right bucket — bounded by the bucket count (≤16 in current configs).

Hooks that fire metrics from inside another package's lock (e.g. `circuit.OnTransition` runs while `breaker.mu` is held) MUST stay non-blocking. Map lookups, channel sends with default, atomic stores, and short uncontended mutex acquisitions (e.g. `Gauge.Set`'s internal lookup mutex) all qualify; I/O, network calls, and re-entrant calls back into the calling package do NOT. The lock chain is documented at each integration site (e.g. `cmd/common.go` notes `breaker.mu → gauge.mu, never reversed`).

### 15.6 Out of scope (for v0 / followups)

- **Cache token labels** — `Response.CacheCreationInputTokens` and `CacheReadInputTokens` exist but `factory_model_tokens_total` only labels by direction (input/output). Adding a cache-aware label set is a follow-up once dashboards demand the discount visibility.
- **Streaming token wire-up** — `model/router.go::StreamCompleteWith` does NOT currently increment `factory_model_tokens_total`. The Anthropic SSE protocol carries usage in its `message_delta` event but `StreamChunk` has no token-count field. Wiring this requires extending `StreamChunk` (or adding a side channel for final-stats); tracked inline in `model/router.go`.
- **Quality-retry counter** — `factory_retries_total{reason=quality}` would cover the generator-critic loop. That loop currently lives inside individual stage executors rather than the controller; instrumenting it cleanly needs a contract change (executor returns retry stats, or critic returns a `Retried bool`).
- **Histogram-native exemplars** — single-trace correlation from a high-latency observation back to a `trace_id`. The hand-rolled metrics layer doesn't support exemplars; this is one of the feature-walls that motivates swapping in `prometheus/client_golang`.

### 15.7 Validation

The metric set is validated end-to-end by:
- Per-package unit tests that assert counter deltas after triggering each wire site (`internal/circuit/breaker_test.go`, `model/router_metrics_test.go`, `server/tools/registry_metrics_test.go`, `pipeline/controller_metrics_test.go`, `stage/validator_metrics_test.go`).
- The integration suite (`tests/integration/`) implicitly covers the happy path by running a full pipeline through the controller; the `/metrics` endpoint can be scraped post-run to confirm the expected counters incremented.
- Hand-rolled rendering in `internal/metrics/metrics.go::Render` produces stable output (sorted by metric name + label set) so diff tools work cleanly when comparing scrapes across versions.
