# Software Factory v0.0 — Technical Design

**Date:** 2026-03-31 (drift refresh: 2026-04-26)
**Author:** Abhinav Shah + Claude
**Status:** v0.0 baseline shipped; code has grown beyond it (see §0)
**Scope:** v0.0 — Pipeline skeleton, with drift notes for current code
**Spec:** [`prd.md`](./prd.md) (PRD), [`tasks.md`](./tasks.md) (T-F01..T-F24), [`test-plan.md`](./test-plan.md), [`agent-personas.md`](./agent-personas.md)

---

## 0. Status & Drift from v0.0 Baseline

This document is the v0.0 design as of 2026-03-31. The implementation has shipped past v0.0 and gained features that were not in the original scope. They are all backward-compatible — a contributor reading just the v0.0 sections is not lied to about the **shape** of the system, but they will be misled about which agents and behaviors run by default. The drift list below is the canonical index; affected sections are also annotated inline.

| Drift item | Where in code | Where in this doc |
|---|---|---|
| Triager stage + bug pipeline (parallel to feature pipeline) | `pipeline/stage.go:9`, `stage/triager.go` | §1 Pipeline Flow note, §2.3 |
| Optional sub-agents: Critic, Fixer, TestWriter, E2ETestWriter, Reporter | `pipeline/controller.go:486-722`, `config/config.go` `QualityConfig.*Enabled` | §2.5 sub-agents subsection |
| 4-layer model resolution (`stage_roles[stage][role]` is the new top tier) | `model/router.go:421` | §2.7, §3.1 |
| Stage-level transient retry budget (default 2, separate from quality retries) | `pipeline/controller.go:780` `executeWithTransientRetry` | §6 |
| `WorkOrder.DependencyFiles` and `WorkOrder.SiblingFiles` (committed-file context for Critic) | `orchestrator/coordinator.go:165` | §3.4 |
| `StateStore` interface + heartbeats (hosted-mode monitoring; optional in local) | `pipeline/statestore.go`, `pipeline/controller.go:467` | §2.2 |
| Sentinel error wrapping (`PauseSentinel`/`StopSentinel` interfaces) | `pipeline/errors.go:12` | §6 |
| Git engine grew from ~11 to ~30 methods (worktrees, rebase, force-push, branch cleanup) | `gitops/engine.go:10-83` | §2.4 |
| Master mode — Refinery/Foundry propose `.factory/MASTER/` updates; Deployer applies | `stage/master_update.go`, `stage/deployer.go:92` | §8 (new) |
| Tool-use plumbing exists in `model.Request.Tools` but Worker never sets it | `model/provider.go:41`, `orchestrator/worker.go:79` | §2.6 note |
| Circuit breakers (per-provider + temporal/postgres) | `internal/circuit/`, `model/router.go`, `server/handlers.go` | §6 "Circuit Breakers" |
| Validator sandbox (container-based isolation, opt-in via `validator.sandbox.enabled`) | `internal/sandbox/`, `stage/validator.go`, `config/config.go` `ValidatorConfig` | see [deploy/README.md](../../../../deploy/README.md) "Validator sandboxing" |
| **Designer stage** between Refinery and Foundry (#391); the pipeline is now seven stages, not six | `stage/designer.go`, `pipeline/stage.go` (Designer at iota tail per L-002), `pipeline/rewind.go` (master prd → Designer per #412) | §1, §2.3 |
| **Metrics suite** — eight Prometheus-text collectors at `/metrics` (#357) | `internal/metrics/`, `cmd/common.go` (CircuitState wiring), `model/router.go` (ModelTokens), `server/tools/registry.go` (ToolCalls with `__unknown__` sentinel), `pipeline/controller.go` (QualityRetries), `stage/validator.go` (ValidatorLayerFailures) | see `v1-hosted/architecture.md` §15 |
| **Mutation-probe harness** (`tests/mutation/`) — 6 curated probes + weekly cron (#369 Phase 2) | `tests/mutation/probes.go`, `.github/workflows/mutation.yml` | not in v0; see `tests/mutation/doc.go` |
| **Temporal replay-fixture harness** (`temporal/replay/`) — workflow non-determinism guard (#369 Phase 3c) | `temporal/replay/`, `temporal/replay/fixtures/*.json` | not in v0; see `temporal/replay/doc.go` |
| **Token Transformation Pipeline foundation** (`internal/prompt/`) — Builder + 5-stage default impl (#356 PR 1) | `internal/prompt/prompt.go` (types), `internal/prompt/builder.go` (defaultBuilder) | not migrated into stages yet; see `internal/prompt/prompt.go` package doc |
| **Policy Gateway foundation** (`internal/policy/`) — Filter chain + chained Gate with fail-closed semantics (#358 PR 1) | `internal/policy/policy.go` | no Filter implementations yet; see `internal/policy/policy.go` package doc |
| **CI coverage floor** at 58% (#369 Phase 4; raised from 55% in #429) | `.github/workflows/ci.yml` | not in v0 |

Tracking issues for code/spec gaps: [#336](https://github.com/axis-os-ai/factory/issues/336) (chat workflow), [#337](https://github.com/axis-os-ai/factory/issues/337) (pgvector degradation), [#338](https://github.com/axis-os-ai/factory/issues/338) (SSE fallback), [#339](https://github.com/axis-os-ai/factory/issues/339) (server/dev asymmetry), [#340](https://github.com/axis-os-ai/factory/issues/340) (orchestrator tools unused). All resolved as of 2026-04-25. Doc-drift prevention captured in `~/.claude/LESSONS.md` L-007 + the PR template's spec-drift checklist (this commit).

---

## 0.5 Architectural Frame: Factory as a REPL Container

A useful lens borrowed from Trae AI's Harness Engineering writeup ([#344](https://github.com/axis-os-ai/factory/issues/344)): Factory's pipeline controller is a **REPL container** wrapping the stochastic LLM in a deterministic shell. The Read-Eval-Print loop maps onto Factory's **PPAF** cycle (Perception → Planning → Action → Feedback/Reflection):

| REPL phase | PPAF | Where in Factory |
|---|---|---|
| **Read** (Perception) | Perception | Config loader hot-reload (§2.8) + memory `RelevantForStage()` injection + Coordinator's shared prompt prefix (§2.6) — packaged into the system prompt and messages handed to the model. |
| **Eval** (Planning) | Planning | Stage executor's `router.Complete()` call. Returns text (or, post-#340, tool-use blocks). |
| **Print** (Action) | Action | Stage executor parses the model output, applies it (writes files, runs validator, opens PR), and commits via `gitops.Engine`. |
| **Loop** (Feedback) | Feedback | Generator-critic retry inside Assembler (§2.6); transient retry budget at the controller (§6); auto-pause + sentinel files for human-in-the-loop course correction. |

This framing is documentation, not a refactor. The code already does it — naming it makes the architecture easier to teach and audit.

The four **R.E.S.T pillars** (also from Harness Engineering) describe what a production-grade harness must guarantee. Factory's correspondence:

| Pillar | What it requires | Where Factory ships it |
|---|---|---|
| **Reliability** | Fault recovery from checkpoints, idempotent operations, predictable behavior on retry | `run.yaml` checkpoints (§3.2), `git revert`-only non-destructive policy (§5), transient retry budget (§6), circuit breakers (§6, [#343](https://github.com/axis-os-ai/factory/issues/343)) |
| **Efficiency** | Token / API / compute budget control, low latency, throughput | Prompt-prefix caching (FR20.7, §2.6), retries-with-backoff at the provider level (§6), Coordinator+Worker fan-out for hosted parallel mode (§2.6) |
| **Security** | Least privilege, sandboxed execution, I/O filtering | Validator container sandbox ([#342](https://github.com/axis-os-ai/factory/issues/342) / [#354](https://github.com/axis-os-ai/factory/issues/354)), api-key env var indirection (§5), unified policy gateway tracked at [#358](https://github.com/axis-os-ai/factory/issues/358) |
| **Traceability** | End-to-end tracing, explainable decisions, auditable state | structured slog JSON logs to `.factory/logs/` (§2.9), git trailers stamping every commit (§3.3), pipeline state visible in `run.yaml`, hosted-mode dashboard SSE event stream |

Both lenses are scaffolding for reading the rest of the document — every section below is assignable to one or more cells in these tables.

---

## 1. Architecture

### System Overview

The factory is a single Go binary (`factory`) that orchestrates AI agents through a six-stage pipeline. It reads/writes `.factory/` in the repo, calls LLM APIs over HTTP, and manages git branches via the `git` CLI.

```
┌──────────────────────────────────────────────────────────────┐
│  factory CLI process                                          │
│                                                               │
│  ┌──────────┐   ┌────────────────┐   ┌────────────────────┐  │
│  │   CLI    │──>│   Pipeline     │──>│  Stage Executors   │  │
│  │  (main)  │   │   Controller   │   │                    │  │
│  │          │   │                │   │  Refinery           │  │
│  │ init     │   │ - run          │   │  Foundry            │  │
│  │ run      │   │ - pause        │   │  Planner            │  │
│  │ pause    │   │ - resume       │   │  Assembler          │  │
│  │ resume   │   │ - stop         │   │  Validator          │  │
│  │ stop     │   │ - gate check   │   │  Deployer           │  │
│  │ status   │   │ - checkpoint   │   │                    │  │
│  │ approve  │   └───────┬────────┘   └────────┬───────────┘  │
│  └──────────┘           │                     │               │
│                         │                     │               │
│  ┌──────────────────────┼─────────────────────┘               │
│  │                      │                                     │
│  │  ┌──────────────┐  ┌┴─────────────┐  ┌──────────────┐    │
│  │  │  Git Engine  │  │ Coordinator  │  │  Config      │    │
│  │  │              │  │ + Worker     │  │  Loader      │    │
│  │  │ - branch     │  │              │  │              │    │
│  │  │ - commit     │  │ (1 worker    │  │ factory.yaml │    │
│  │  │ - revert     │  │  in v0.0)    │  │ hot-reload   │    │
│  │  │ - push       │  │              │  │ per work     │    │
│  │  │ - PR (gh)    │  │              │  │ order        │    │
│  │  └──────────────┘  └──────┬───────┘  └──────────────┘    │
│  │                           │                               │
│  │  ┌──────────────┐  ┌─────┴────────┐  ┌──────────────┐   │
│  │  │ Model Router │  │  Validator   │  │  Logger      │   │
│  │  │              │  │  (4 layers)  │  │  (JSON)      │   │
│  │  │ - Anthropic  │  │              │  │              │   │
│  │  │ - (future:   │  │  1. lint     │  │ - structured │   │
│  │  │   Gemini,    │  │  2. test     │  │ - leveled    │   │
│  │  │   OpenAI)    │  │  3. security │  │ - pipeline   │   │
│  │  └──────────────┘  │  4. spec     │  │   context    │   │
│  │                     └─────────────┘  └──────────────┘   │
│  └─────────────────────────────────────────────────────────┘ │
│                                                               │
│  Reads/writes: .factory/ (git-tracked)                       │
│  Calls: LLM APIs (Claude API over HTTPS)                     │
│  Calls: git CLI (branch, commit, revert, push)               │
│  Calls: gh CLI (PR creation)                                  │
└──────────────────────────────────────────────────────────────┘
```

### Pipeline Flow

```
factory run <name> --input "build auth endpoint"
     │
     ▼
  Create branch factory/<name>
     │
     ▼
  ┌──────────┐    gate     ┌──────────┐    gate     ┌──────────┐    gate
  │ Refinery │───────────>│ Foundry  │───────────>│ Planner  │──────────┐
  │          │  approve    │          │  approve    │          │  approve │
  │ → prd.md │             │ → arch.md│             │ → tasks  │          │
  └──────────┘             └──────────┘             └──────────┘          │
                                                                          ▼
  ┌──────────┐    gate     ┌──────────┐             ┌──────────┐
  │ Deployer │<───────────│ Validator│<────────────│ Assembler│
  │          │  approve    │          │              │          │
  │ → PR     │             │ → report │              │ → code   │
  └──────────┘             └──────────┘              │ → tests  │
                                                      └──────────┘
```

Each stage:
1. Config loader re-reads `factory.yaml` (hot-reload)
2. Stage executor runs — calls model API, produces artifacts
3. Git engine commits artifacts with structured trailers
4. If gate required: write checkpoint to `run.yaml`, exit with status code 0 and message "Awaiting approval. Run `factory approve <name>` to continue."
5. If no gate (or auto-approved in future versions): advance to next stage

> **Drift (current code):** the controller also runs a **bug pipeline** for incident-driven runs: `Triager → Planner → Assembler → Validator → Deployer`. Selection is by pipeline kind at `factory run` time; the feature pipeline above is the default. Triager produces `rca.md` (root-cause analysis) instead of a PRD. See §2.3.

### Process Model (v0.0)

v0.0 runs everything in a single OS process. The coordinator is an in-process component (not a subprocess) that manages one worker goroutine. The worker calls model APIs via HTTP.

```
factory CLI process (single process)
  │
  ├── main goroutine: CLI → PipelineController → StageExecutor
  │
  └── Assembler stage only:
        Coordinator (main goroutine)
          └── Worker (goroutine) → model API → git commit
```

v0.1 will extend this to N worker goroutines with isolated git worktrees. The interfaces are designed for this — `Coordinator.ExecuteWorkOrders()` accepts a slice of work orders and executes them. In v0.0 it processes them sequentially; in v0.1 it fans them out to a pool.

---

## 2. Component Design

### Package Layout

```
tools/factory/
├── go.mod                          # module github.com/axis-os-ai/axis/tools/factory
├── go.sum
├── main.go                         # Entry point, subcommand dispatch
├── cmd/                            # Subcommand handlers
│   ├── init.go                     # factory init
│   ├── run.go                      # factory run <name> --input <text>
│   ├── pause.go                    # factory pause [<name>]
│   ├── resume.go                   # factory resume [<name>]
│   ├── stop.go                     # factory stop [<name>]
│   ├── status.go                   # factory status [<name>]
│   └── approve.go                  # factory approve [<name>]
├── pipeline/                       # Pipeline state machine
│   ├── stage.go                    # Stage enum, transitions, gate policy
│   ├── controller.go               # Run/pause/resume/stop orchestration
│   ├── controller_test.go
│   ├── gate.go                     # Gate check + approval persistence
│   ├── gate_test.go
│   ├── run.go                      # run.yaml read/write
│   └── run_test.go
├── gitops/                         # Git engine (named gitops to avoid stdlib collision)
│   ├── engine.go                   # Engine interface + exec-based implementation
│   ├── engine_test.go
│   ├── branch.go                   # Branch create/checkout/delete
│   ├── commit.go                   # Commit with trailers
│   ├── revert.go                   # git revert (non-destructive)
│   └── pr.go                       # PR creation via gh CLI
├── stage/                          # Stage executors
│   ├── executor.go                 # StageExecutor interface
│   ├── refinery.go                 # Refinery: input → PRD
│   ├── refinery_test.go
│   ├── foundry.go                  # Foundry: PRD → architecture
│   ├── foundry_test.go
│   ├── planner.go                  # Planner: architecture → task DAG
│   ├── planner_test.go
│   ├── assembler.go                # Assembler: delegates to coordinator
│   ├── assembler_test.go
│   ├── validator.go                # Validator: 4 verification layers
│   ├── validator_test.go
│   ├── deployer.go                 # Deployer: create PR
│   └── deployer_test.go
├── orchestrator/                   # Coordinator + Worker
│   ├── coordinator.go              # Work order scheduling (sequential in v0.0)
│   ├── coordinator_test.go
│   ├── worker.go                   # Execute single work order via model API
│   ├── worker_test.go
│   ├── context.go                  # Build worker context (shared prefix + WO suffix)
│   └── prompt.go                   # System prompt templates per stage
├── model/                          # Model router + providers
│   ├── router.go                   # Route to provider by config
│   ├── router_test.go
│   ├── provider.go                 # Provider interface
│   ├── anthropic.go                # Claude API client
│   └── anthropic_test.go
├── config/                         # Configuration
│   ├── config.go                   # factory.yaml Go structs
│   ├── config_test.go
│   ├── loader.go                   # Load from disk, hot-reload
│   └── loader_test.go
└── flog/                           # Structured logging (named flog to avoid stdlib collision)
    ├── logger.go                   # JSON logger with pipeline context
    └── logger_test.go
```

**Module setup:**
```
module github.com/axis-os-ai/axis/tools/factory

go 1.24.0

require (
    gopkg.in/yaml.v3 v3.0.1
)
```

No dependency on any Axis OS packages. No shared code with `services/` or `packages/`. The factory is fully standalone.

### 2.1 CLI Entry Point

`main.go` dispatches subcommands via `os.Args[1]`:

```go
func main() {
    if len(os.Args) < 2 {
        printUsage()
        os.Exit(1)
    }

    switch os.Args[1] {
    case "init":
        cmd.Init(os.Args[2:])
    case "run":
        cmd.Run(os.Args[2:])
    case "pause":
        cmd.Pause(os.Args[2:])
    case "resume":
        cmd.Resume(os.Args[2:])
    case "stop":
        cmd.Stop(os.Args[2:])
    case "status":
        cmd.Status(os.Args[2:])
    case "approve":
        cmd.Approve(os.Args[2:])
    default:
        fmt.Fprintf(os.Stderr, "unknown command: %s\n", os.Args[1])
        printUsage()
        os.Exit(1)
    }
}
```

Each `cmd.*` function uses stdlib `flag.NewFlagSet` for per-command flags.

### 2.2 Pipeline Controller

The controller owns the pipeline lifecycle. It reads `run.yaml` to determine current state, advances through stages, and writes checkpoints.

```go
// pipeline/controller.go

type Controller struct {
    git       gitops.Engine
    config    *config.Loader
    executors map[Stage]stage.StageExecutor
    logger    *flog.Logger
}

// Run starts a new pipeline from scratch.
func (c *Controller) Run(ctx context.Context, name string, input string) error

// Resume continues a paused pipeline from its checkpoint.
func (c *Controller) Resume(ctx context.Context, name string) error

// Pause halts the active pipeline and writes checkpoint.
func (c *Controller) Pause(ctx context.Context, name string) error

// Stop abandons a pipeline. Branch preserved, status set to "stopped".
func (c *Controller) Stop(ctx context.Context, name string) error

// Approve marks the current gate as approved and advances to next stage.
func (c *Controller) Approve(ctx context.Context, name string) error

// Status returns the current state of a pipeline (or all pipelines).
func (c *Controller) Status(ctx context.Context, name string) (*RunStatus, error)
```

> **Drift (current code):** the controller has two extensions not in the v0.0 design:
> - **Transient retry budget per stage** (default 2). Distinct from the quality retries inside Assembler (§2.6). Wraps each stage execution in `executeWithTransientRetry` (`pipeline/controller.go:780`). Counts only infrastructure errors (5xx, timeouts, connection failures); quality errors still flow through the generator-critic loop. Backoff is `attempt * 2s` linear.
> - **Optional `StateStore` interface + heartbeats** (`pipeline/statestore.go`). Used by hosted mode for stale-pipeline detection. Local mode runs without a StateStore (file-backed `run.yaml` is sufficient); hosted mode wires a Postgres-backed implementation that records `RecordHeartbeat(ctx, pipeline)` between stages.

**Pipeline lifecycle:**

```
                          ┌──────────┐
         factory run ────>│  active  │
                          └────┬─────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
              ▼                ▼                ▼
       ┌────────────┐  ┌────────────┐   ┌────────────┐
       │   paused   │  │  waiting   │   │  stopped   │
       │            │  │  (at gate) │   │            │
       └─────┬──────┘  └─────┬──────┘   └────────────┘
             │               │
     resume  │       approve │
             │               │
             └───────┬───────┘
                     ▼
              ┌────────────┐
              │  active    │
              └─────┬──────┘
                    │
                    ▼ (all stages complete)
              ┌────────────┐
              │ completed  │
              └────────────┘
```

### 2.3 Stage Machine

Stages are a sequence keyed by pipeline kind. The `Stage` type is an enum with a `Next()` method that consults the active pipeline kind to choose the successor.

```go
// pipeline/stage.go

type Stage int

const (
    StageRefinery  Stage = iota
    StageFoundry
    StagePlanner
    StageAssembler
    StageValidator
    StageDeployer
    StageTriager   // bug pipeline only
)

// Next returns the next stage, or an error if at the terminal stage of the
// active pipeline kind.
//   Feature pipeline: Refinery → Foundry → Planner → Assembler → Validator → Deployer
//   Bug pipeline:     Triager  → Planner → Assembler → Validator → Deployer
func (s Stage) Next(kind PipelineKind) (Stage, error)

// String returns the stage name ("refinery", "foundry", "triager", etc.)
func (s Stage) String() string

// RequiresGate returns whether this stage needs human approval before advancing.
// Default gate set: Refinery, Foundry, Planner, Triager, Deployer require gates.
// Assembler and Validator are automated.
func (s Stage) RequiresGate(cfg *config.GateConfig) bool
```

**Triager** (`stage/triager.go`) takes a bug report as input and emits `.factory/pipelines/<name>/rca.md` (root-cause analysis). The Planner that follows consumes the RCA in place of a PRD/architecture pair.

### 2.4 Git Engine

All git operations go through the `Engine` interface, implemented by shelling out to the `git` CLI. This makes the git layer testable (mock the interface) and swappable (go-git later if needed).

```go
// gitops/engine.go

type Engine interface {
    // Branch operations
    CreateBranch(ctx context.Context, name, from string) error
    CreateBranchNoCheckout(ctx context.Context, name, from string) error
    Checkout(ctx context.Context, branch string) error
    ForceCheckout(ctx context.Context, branch string) error
    CurrentBranch(ctx context.Context) (string, error)
    DeleteBranch(ctx context.Context, name string) error
    DeleteRemoteBranch(ctx context.Context, name string) error
    ListBranches(ctx context.Context) ([]string, error)

    // Commit operations
    Add(ctx context.Context, paths []string) error
    Remove(ctx context.Context, paths []string) error
    CommitWithTrailers(ctx context.Context, msg string, trailers map[string]string) (hash string, err error)
    Revert(ctx context.Context, hash string) error
    Rebase(ctx context.Context, onto string) error
    AbortRebase(ctx context.Context) error

    // Remote operations
    Push(ctx context.Context, branch string) error
    ForcePush(ctx context.Context, branch string) error
    FetchRemote(ctx context.Context, remote string) error
    CreatePR(ctx context.Context, opts PROptions) (url string, err error)
    HasOpenPR(ctx context.Context, branch string) (bool, error)

    // Worktree operations (used by hosted mode parallel workers)
    WorktreeAdd(ctx context.Context, path, branch string) error
    WorktreeAddNewBranch(ctx context.Context, path, branch, from string) error
    WorktreeRemove(ctx context.Context, path string) error
    WorktreePrune(ctx context.Context) error

    // Query operations
    Status(ctx context.Context) (*WorkingTreeStatus, error)
    Log(ctx context.Context, n int) ([]CommitInfo, error)
    Diff(ctx context.Context, from, to string) (string, error)
    HasStagedChanges(ctx context.Context) (bool, error)
    HasCommitForStage(ctx context.Context, pipeline, stage string) (bool, error)
    CompletedWorkOrders(ctx context.Context, pipeline string) ([]string, error)

    // Cleanup
    IsClean(ctx context.Context) (bool, error)
}

type PROptions struct {
    Title  string
    Body   string
    Base   string   // target branch (usually "main")
    Head   string   // source branch (factory/<name>)
}

type CommitInfo struct {
    Hash     string
    Message  string
    Trailers map[string]string
}
```

**Implementation:** `ExecEngine` wraps `exec.CommandContext` calls to `git` and `gh`. Each method constructs the command, runs it, parses stdout/stderr.

```go
type ExecEngine struct {
    repoDir string   // working directory for git commands
    logger  *flog.Logger
}

func NewExecEngine(repoDir string, logger *flog.Logger) *ExecEngine
```

**Git trailers** are appended to commit messages using the standard git trailer format:

```
[assembler] WO-001: implement auth handler

Implement JWT verification middleware for the auth endpoint.

Factory-Pipeline: auth-flow-2026-03-30
Factory-Stage: assembler
Factory-Work-Order: WO-001
Factory-Model: anthropic/claude-sonnet-4-6
```

The `CommitWithTrailers` method constructs this by appending trailers after a blank line at the end of the commit message body.

> **Note:** `Factory-Confidence` trailer is a v0.1+ feature (FR20.4). In v0.0, only `Factory-Pipeline`, `Factory-Stage`, `Factory-Work-Order`, and `Factory-Model` are emitted.

### 2.5 Stage Executors

Each stage implements the `StageExecutor` interface:

```go
// stage/executor.go

type StageExecutor interface {
    // Name returns the stage name (e.g., "refinery").
    Name() string

    // Execute runs the stage, producing artifacts.
    // Returns the result (artifacts, trailers, summary) or an error.
    Execute(ctx context.Context, run *pipeline.Run, cfg *config.Config) (*Result, error)
}

type Result struct {
    Artifacts []Artifact          // files produced by this stage
    Trailers  map[string]string   // git trailers for the commit
    Summary   string              // human-readable commit message
}

type Artifact struct {
    Path    string  // relative path within the repo (e.g., ".factory/pipelines/<name>/prd.md")
    Content []byte  // file content
}
```

**Stage implementations (v0.0):**

| Stage | Input | Output | Model Call | Notes |
|-------|-------|--------|------------|-------|
| Refinery | User text (`--input`) | `.factory/pipelines/<name>/prd.md` | Yes — generate PRD | System prompt includes repo structure context |
| Foundry | `prd.md` | `.factory/pipelines/<name>/architecture.md` | Yes — generate architecture | Reads existing code structure via file listing |
| Planner | `architecture.md` | `.factory/pipelines/<name>/tasks.md` + work orders | Yes — decompose into DAG | Outputs YAML work orders |
| Assembler | Work orders | Code + test files | Yes — via coordinator/worker | One commit per work order |
| Validator | Code from Assembler | `.factory/pipelines/<name>/validation-report.md` | Partial — Layer 4 uses model | Layers 1-3 are tool-based |
| Deployer | Validated code | PR to main | No model call | Git push + gh pr create |

**Refinery executor example flow:**

```go
func (r *Refinery) Execute(ctx context.Context, run *pipeline.Run, cfg *config.Config) (*Result, error) {
    // 1. Build prompt: system prompt (factory rules + repo context) + user input
    prompt := r.buildPrompt(run.Input)

    // 2. Call model API
    resp, err := r.router.Complete(ctx, &model.Request{
        SystemPrompt: prompt.System,
        Messages:     prompt.Messages,
        MaxTokens:    cfg.Context.MaxTokensPerWorkOrder,
        Stage:        "refinery",
        Role:         "generator",
    })
    if err != nil {
        return nil, fmt.Errorf("refinery model call failed: %w", err)
    }

    // 3. Parse response into PRD artifact
    prd := resp.Content
    path := fmt.Sprintf(".factory/pipelines/%s/prd.md", run.Pipeline)

    // 4. Return result
    return &Result{
        Artifacts: []Artifact{{Path: path, Content: []byte(prd)}},
        Trailers: map[string]string{
            "Factory-Pipeline": run.Pipeline,
            "Factory-Stage":    "refinery",
            "Factory-Model":    resp.Model,
        },
        Summary: fmt.Sprintf("[refinery] Generate PRD for %s", run.Pipeline),
    }, nil
}
```

**Validator layers (v0.0):**

| Layer | Method | Tool |
|-------|--------|------|
| 1. Static analysis | Shell out | `go vet`, `golangci-lint`, `eslint` (detected from repo) |
| 2. Automated testing | Shell out | `go test ./...`, `npm test` (detected from repo) |
| 3. Security scanning | Shell out | `gosec`, `npm audit` (detected from repo) |
| 4. Spec compliance | Model API | Compare generated code against PRD + architecture |

The Validator executor detects which tools are available in the repo (by checking for `go.mod`, `package.json`, etc.) and runs the appropriate commands. Missing tools produce warnings, not failures.

#### Optional sub-agents (drift from v0.0)

The controller wires five optional agents that were not in the v0.0 baseline. Each is gated by a flag in `config.QualityConfig` and is opt-in. They sit *between* or *around* the core stages, not as new stages of their own.

| Agent | Config flag | Hook point | What it does |
|---|---|---|---|
| **Critic** | `quality.critic_enabled` | Inside Assembler, per work order | Adversarial review of generated code; rejects with feedback to drive a generator-critic retry. See §2.6. |
| **TestWriter** | `quality.test_writer_enabled` | Between Assembler and Validator | Generates unit tests for the assembler's outputs. |
| **E2ETestWriter** | `quality.e2e_test_writer_enabled` | After TestWriter | Generates end-to-end / integration tests. |
| **Fixer** | `quality.fixer_enabled` | After Validator failure | One-shot repair attempt on a failing file before pausing. |
| **Reporter** | `quality.reporter_enabled` | At Deployer | Synthesizes the PR body from pipeline artifacts. |

All five default to enabled in shipped `factory.yaml`. Setting any flag false removes that agent from the run; the rest of the pipeline is unaffected.

### 2.6 Coordinator + Worker

The Assembler stage delegates to the Coordinator, which manages work order execution.

```go
// orchestrator/coordinator.go

type Coordinator struct {
    router  *model.Router
    git     gitops.Engine
    config  *config.Loader
    logger  *flog.Logger
}

// ExecuteWorkOrders processes work orders sequentially (v0.0).
// In v0.1, this fans out to a worker pool.
func (c *Coordinator) ExecuteWorkOrders(
    ctx context.Context,
    orders []*WorkOrder,
    run *pipeline.Run,
) ([]WorkResult, error) {
    worker := NewWorker(c.router, c.git, c.logger)
    sharedPrefix := c.buildSharedPrefix(run)

    var results []WorkResult
    for _, order := range orders {
        // Hot-reload config before each work order (FR25.5)
        cfg, err := c.config.Reload()
        if err != nil {
            return results, fmt.Errorf("config reload failed: %w", err)
        }

        result, err := worker.Execute(ctx, order, sharedPrefix, cfg)
        if err != nil {
            // Distinguish quality vs infra failures
            if isInfraError(err) {
                return results, &InfraError{Cause: err, WorkOrder: order.ID}
            }
            // Quality failure: retry via generator-critic loop
            result, err = c.retryWithFeedback(ctx, worker, order, sharedPrefix, cfg, err)
            if err != nil {
                return results, err
            }
        }
        results = append(results, *result)
    }
    return results, nil
}
```

```go
// orchestrator/worker.go

type Worker struct {
    router *model.Router
    git    gitops.Engine
    logger *flog.Logger
}

// Execute runs a single work order: call model API, write files, commit.
func (w *Worker) Execute(
    ctx context.Context,
    order *WorkOrder,
    sharedPrefix string,
    cfg *config.Config,
) (*WorkResult, error) {
    // 1. Build prompt: shared prefix + work-order-specific suffix
    prompt := buildWorkerPrompt(sharedPrefix, order)

    // 2. Call model API
    //
    // Note: model.Request has a Tools []Tool field that all three providers
    // (Anthropic, OpenAI, Google) marshal into provider-specific tool-use
    // payloads. The Worker does not set Tools today — every call is text-in/
    // text-out. Wiring tool-use is tracked at issue #340.
    resp, err := w.router.Complete(ctx, &model.Request{
        SystemPrompt: prompt.System,
        Messages:     prompt.Messages,
        MaxTokens:    cfg.Context.MaxTokensPerWorkOrder,
        Stage:        "assembler",
        Role:         "generator",
    })
    if err != nil {
        return nil, err
    }

    // 3. Parse response — extract file contents from model output.
    //    Expected format: fenced code blocks with file path in the info string:
    //
    //    ```go:services/auth/handler.go
    //    package auth
    //    ...
    //    ```
    //
    //    The parser extracts path from the info string (after the colon) and
    //    content from the block body. Blocks without a file path are ignored.
    //    If no valid file blocks are found, returns a quality error (triggers retry).
    //    The system prompt instructs the model to use this exact format.
    files, err := parseCodeBlocks(resp.Content)
    if err != nil {
        return nil, fmt.Errorf("failed to parse model output: %w", err)
    }

    // 4. Write files to disk
    for _, f := range files {
        if err := os.WriteFile(f.Path, f.Content, 0644); err != nil {
            return nil, fmt.Errorf("write %s: %w", f.Path, err)
        }
    }

    // 5. Run pre-commit validation (lint + test on affected files)
    //    Only commit code that passes basic checks. Spec compliance (Layer 4)
    //    runs post-commit in the Validator stage.
    if err := w.preCommitValidate(ctx, files); err != nil {
        // Pre-commit validation failure is a quality error — don't commit
        return nil, fmt.Errorf("pre-commit validation failed for %s: %w", order.ID, err)
    }

    // 6. Git add + commit with trailers
    paths := make([]string, len(files))
    for i, f := range files {
        paths[i] = f.Path
    }
    if err := w.git.Add(ctx, paths); err != nil {
        return nil, fmt.Errorf("git add for %s: %w", order.ID, err)
    }
    hash, err := w.git.CommitWithTrailers(ctx,
        fmt.Sprintf("[assembler] %s: %s", order.ID, order.Description),
        map[string]string{
            "Factory-Pipeline":   order.PipelineName,
            "Factory-Stage":      "assembler",
            "Factory-Work-Order": order.ID,
            "Factory-Model":      resp.Model,
        },
    )
    if err != nil {
        return nil, fmt.Errorf("commit work order %s: %w", order.ID, err)
    }

    return &WorkResult{
        OrderID:    order.ID,
        CommitHash: hash,
        Files:      paths,
        Tokens:     resp.InputTokens + resp.OutputTokens,
    }, nil
}

// preCommitValidate runs lightweight checks before committing:
// Layer 1 (lint) and Layer 2 (test) on the affected files only.
// This prevents commit-revert churn for basic failures.
// Layer 3 (security) and Layer 4 (spec compliance) run in the full
// Validator stage after all work orders are committed.
func (w *Worker) preCommitValidate(ctx context.Context, files []OutputFile) error
```

**Shared prompt prefix** (FR20.7):

The prefix is deterministic — same content for all work orders in a pipeline run. This enables model-side prompt caching.

```go
func (c *Coordinator) buildSharedPrefix(run *pipeline.Run) string {
    // Concatenate in deterministic order:
    // 1. Factory system rules (static)
    // 2. Pipeline context: PRD summary, architecture decisions
    // 3. Stage requirements: "You are implementing code for work orders..."
    // 4. Quality expectations: coverage targets, style rules
    //
    // Work-order-specific content (file paths, test expectations)
    // is NOT in the prefix — it goes in the per-WO suffix.
}
```

**Generator-critic retry:**

```go
func (c *Coordinator) retryWithFeedback(
    ctx context.Context,
    worker *Worker,
    order *WorkOrder,
    sharedPrefix string,
    cfg *config.Config,
    prevErr error,
) (*WorkResult, error) {
    maxRetries := cfg.Pipeline.MaxRetries // default: 3
    for attempt := 1; attempt <= maxRetries; attempt++ {
        c.logger.Warn("quality retry",
            "work_order", order.ID,
            "attempt", attempt,
            "reason", prevErr.Error(),
        )

        // Revert the failed commit
        // (the worker already committed before validation caught the issue)

        // Inject feedback into the prompt
        order.Feedback = append(order.Feedback, prevErr.Error())

        result, err := worker.Execute(ctx, order, sharedPrefix, cfg)
        if err != nil {
            if isInfraError(err) {
                return nil, &InfraError{Cause: err, WorkOrder: order.ID}
            }
            prevErr = err
            continue
        }
        return result, nil
    }
    return nil, fmt.Errorf("work order %s failed after %d retries: %w", order.ID, maxRetries, prevErr)
}
```

### 2.7 Model Router

```go
// model/provider.go

type Provider interface {
    Name() string
    Complete(ctx context.Context, model string, req *Request) (*Response, error)
}

type Request struct {
    SystemPrompt string
    Messages     []Message
    MaxTokens    int
    Temperature  float64
    Stage        string // e.g., "refinery" — used by Router for model resolution
    Role         string // e.g., "generator", "reviewer" — used by Router for model resolution
}

// Note: The Router resolves a model ID (e.g., "anthropic/claude-sonnet-4-6"),
// splits it into provider prefix ("anthropic") and model name ("claude-sonnet-4-6"),
// then calls provider.Complete(ctx, "claude-sonnet-4-6", req).

type Message struct {
    Role    string // "user" or "assistant"
    Content string
}

type Response struct {
    Content      string
    Model        string  // e.g., "anthropic/claude-sonnet-4-6"
    StopReason   string
    InputTokens  int
    OutputTokens int
}
```

```go
// model/router.go

type Router struct {
    providers        map[string]Provider             // keyed by provider name
    defaultModel     string                          // e.g., "anthropic/claude-sonnet-4-6"
    roleModels       map[string]string               // role -> model ID overrides
    stageModels      map[string]string               // stage -> model ID overrides
    stageRoleModels  map[string]map[string]string    // stage -> role -> model ID overrides (drift from v0.0)
    logger           *slog.Logger
}

// NewRouter creates a Router and validates configuration:
// 1. Parses all model IDs (default, roles, stages) to extract provider prefixes
// 2. Verifies each referenced provider exists in the providers map
// 3. Verifies each referenced provider's API key env var is set
// Only providers actually referenced in model IDs are validated — unused providers
// in the config are ignored. Fails fast with a clear error at startup, e.g.:
//   "stage 'refinery' references provider 'openai' but no 'openai' provider is configured"
//   "provider 'anthropic' requires env var ANTHROPIC_API_KEY but it is not set"
func NewRouter(cfg ModelsConfig, logger *slog.Logger) (*Router, error)

// Complete resolves the model for the given request and routes to the correct provider.
// Resolution order (highest priority first):
//   1. stage_roles[req.Stage][req.Role]   — per-stage role override (drift from v0.0)
//   2. roles[req.Role]                    — global role override
//   3. stages[req.Stage]                  — global stage override
//   4. default
// Model ID format is "provider/model" (e.g., "anthropic/claude-sonnet-4-6").
// The provider prefix selects which Provider implementation; the model name is
// passed to Provider.Complete(ctx, model, req).
func (r *Router) Complete(ctx context.Context, req *Request) (*Response, error)

// CompleteWith routes to a specific provider/model directly, bypassing resolution.
func (r *Router) CompleteWith(ctx context.Context, modelID string, req *Request) (*Response, error)
```

**Provider implementations:**

Each provider implements the `Provider` interface. The router passes the resolved model name (without the provider prefix) to `Complete(ctx, model, req)`. Providers are stateless with respect to model selection — one instance handles all models from that provider.

```go
// model/anthropic.go — v0.0 (required)

type AnthropicProvider struct {
    apiKey     string
    httpClient *http.Client
    baseURL    string  // "https://api.anthropic.com"
}

func NewAnthropicProvider(apiKey string) *AnthropicProvider
func (a *AnthropicProvider) Name() string { return "anthropic" }
func (a *AnthropicProvider) Complete(ctx context.Context, model string, req *Request) (*Response, error)
// Calls POST /v1/messages with the given model name (e.g., "claude-sonnet-4-6")

// model/openai.go — available in v0.0, not in default config

type OpenAIProvider struct { /* same pattern */ }
func (o *OpenAIProvider) Complete(ctx context.Context, model string, req *Request) (*Response, error)
// Calls POST /v1/chat/completions with the given model name (e.g., "gpt-4o")

// model/google.go — available in v0.0, not in default config

type GoogleProvider struct { /* same pattern */ }
func (g *GoogleProvider) Complete(ctx context.Context, model string, req *Request) (*Response, error)
// Calls POST /v1beta/models/{model}:generateContent
```

> **v0.0 scope:** Only `AnthropicProvider` is included in the default `factory.yaml`. `OpenAIProvider` and `GoogleProvider` are implemented and available — users can add them to their config manually. They are not tested as part of the v0.0 release.

### 2.8 Config Loader

```go
// config/loader.go

type Loader struct {
    path     string  // path to factory.yaml
    current  *Config
    mu       sync.RWMutex
    logger   *flog.Logger
}

// Load reads factory.yaml from disk. Called once at startup.
func (l *Loader) Load() (*Config, error)

// Reload re-reads factory.yaml and returns the new config.
// Called at the start of each work order (FR25.5 hot-reload).
// If the file hasn't changed (by mtime), returns cached config.
// Logs any config changes detected.
func (l *Loader) Reload() (*Config, error)

// Current returns the current config (read-locked).
func (l *Loader) Current() *Config
```

The loader checks file mtime before re-parsing to avoid unnecessary YAML parsing on every work order. When a change is detected, it logs the diff (changed fields only).

### 2.9 Logger

Uses Go 1.21+ stdlib `log/slog` with a JSON handler — no custom logging package needed. The `flog` package is a thin wrapper that configures `slog` with the factory's log file and pipeline context attributes.

```go
// flog/logger.go

package flog

import "log/slog"

// New creates a slog.Logger that writes JSON to .factory/logs/YYYY-MM-DD.jsonl.
// The log file is opened in append mode, created if needed.
func New(logDir string, level slog.Level) (*slog.Logger, error)

// WithPipeline returns a child logger with pipeline/stage/WO context pre-set.
// Maps to slog.With("pipeline", name, "stage", stage, "work_order", wo).
func WithPipeline(logger *slog.Logger, pipeline, stage, workOrder string) *slog.Logger
```

All components accept `*slog.Logger` — standard Go interface, no custom types. Log entry format:

```json
{"time":"2026-03-31T14:30:00Z","level":"INFO","msg":"stage completed","pipeline":"auth-flow","stage":"refinery","work_order":""}
```

Logs are written to `.factory/logs/YYYY-MM-DD.jsonl` (one file per day, JSON Lines format). The log directory is created by `factory init` and added to `.gitignore`.

---

## 3. Data Model

### 3.1 factory.yaml Schema

```go
// config/config.go

type Config struct {
    Version  string         `yaml:"version"`  // "1"
    Gates    GateConfig     `yaml:"gates"`
    Models   ModelsConfig   `yaml:"models"`
    Quality  QualityConfig  `yaml:"quality"`
    Context  ContextConfig  `yaml:"context"`
    Pipeline PipelineConfig `yaml:"pipeline"`
    Logging  LogConfig      `yaml:"logging"`
}

type GateConfig struct {
    Refinery    GatePolicy `yaml:"refinery"`
    Foundry     GatePolicy `yaml:"foundry"`
    Planner     GatePolicy `yaml:"planner"`
    Deployer    GatePolicy `yaml:"deployer"`
    Triager     GatePolicy `yaml:"triager"`      // bug pipeline (drift from v0.0)
    MasterDiffs GatePolicy `yaml:"master_diffs"` // master mode auto-apply gate (drift from v0.0); see §8
}

type GatePolicy struct {
    HumanApproval string `yaml:"human_approval"` // "always", "never", "on_low_confidence"
}

type ModelsConfig struct {
    Default     string                         `yaml:"default"`                 // default model ID
    Roles       map[string]string              `yaml:"roles,omitempty"`         // role -> model ID
    Stages      map[string]string              `yaml:"stages,omitempty"`        // stage -> model ID
    StageRoles  map[string]map[string]string   `yaml:"stage_roles,omitempty"`   // stage -> role -> model ID (drift from v0.0)
    Providers   []ProviderConfig               `yaml:"providers"`
}

// Resolution order (highest first): stage_roles[stage][role] > roles[role] > stages[stage] > default.
// Model IDs use "provider/model" format (e.g., "anthropic/claude-sonnet-4-6").
// The provider prefix is used to route to the correct Provider implementation.

type ProviderConfig struct {
    Name      string `yaml:"name"`       // "anthropic", "google", "openai"
    APIKeyEnv string `yaml:"api_key_env"` // env var name, e.g., "ANTHROPIC_API_KEY"
}

type QualityConfig struct {
    CoverageMinimum   int  `yaml:"coverage_minimum"`     // default: 85
    MaxWorkOrderScope int  `yaml:"max_work_order_scope"` // max files per WO, default: 3
    MaxRetries        int  `yaml:"max_retries"`          // generator-critic retries, default: 3

    // Optional sub-agents (drift from v0.0; see §2.5).
    CriticEnabled         bool `yaml:"critic_enabled"`           // adversarial review per WO
    FixerEnabled          bool `yaml:"fixer_enabled"`            // post-validator one-shot repair
    TestWriterEnabled     bool `yaml:"test_writer_enabled"`      // unit test generation
    E2ETestWriterEnabled  bool `yaml:"e2e_test_writer_enabled"`  // e2e test generation
    ReporterEnabled       bool `yaml:"reporter_enabled"`         // PR-body synthesis
}

type ContextConfig struct {
    MaxTokensPerWorkOrder int `yaml:"max_tokens_per_work_order"` // default: 100000
    WarnAt                int `yaml:"warn_at"`                   // default: 80000
}

type PipelineConfig struct {
    WorkerCount int `yaml:"worker_count"` // v0.0: always 1
}

type LogConfig struct {
    Level string `yaml:"level"` // "debug", "info", "warn", "error"
}
```

**Default factory.yaml** (created by `factory init`):

```yaml
version: "1"

gates:
  refinery:     { human_approval: always }
  foundry:      { human_approval: always }
  planner:      { human_approval: always }
  deployer:     { human_approval: always }
  triager:      { human_approval: always }   # bug pipeline only
  master_diffs: { human_approval: never }    # auto-apply Refinery/Foundry proposals to .factory/MASTER

models:
  default: anthropic/claude-sonnet-4-6
  # roles:                              # optional global per-role overrides
  #   reviewer: openai/gpt-4o
  # stages:                             # optional global per-stage overrides
  #   refinery: anthropic/claude-opus-4-6
  # stage_roles:                        # optional per-stage role overrides (highest priority)
  #   refinery:
  #     reviewer: openai/gpt-4o
  providers:
    - name: anthropic
      api_key_env: ANTHROPIC_API_KEY
    # To add other providers, uncomment and set the env var:
    # - name: openai
    #   api_key_env: OPENAI_API_KEY
    # - name: google
    #   api_key_env: GEMINI_API_KEY

quality:
  coverage_minimum: 85
  max_work_order_scope: 3
  max_retries: 3
  critic_enabled: true             # adversarial review per work order
  fixer_enabled: true              # one-shot repair after validator failure
  test_writer_enabled: true        # generate unit tests
  e2e_test_writer_enabled: true    # generate e2e tests
  reporter_enabled: true           # synthesize PR body

context:
  max_tokens_per_work_order: 100000
  warn_at: 80000

pipeline:
  worker_count: 1

logging:
  level: info
```

### 3.2 run.yaml Schema

```go
// pipeline/run.go

type Run struct {
    Pipeline    string        `yaml:"pipeline"`
    Status      string        `yaml:"status"`        // active, waiting, paused, stopped, completed
    CurrentStage string       `yaml:"current_stage"`
    Branch      string        `yaml:"branch"`
    Input       string        `yaml:"input"`
    CreatedAt   time.Time     `yaml:"created_at"`
    UpdatedAt   time.Time     `yaml:"updated_at"`
    Stages      []StageRecord `yaml:"stages"`
    PauseReason string        `yaml:"pause_reason,omitempty"`
    Checkpoint  string        `yaml:"checkpoint,omitempty"` // last successful commit hash
}

type StageRecord struct {
    Name         string    `yaml:"name"`
    Status       string    `yaml:"status"`          // pending, active, completed, failed
    StartedAt    *time.Time `yaml:"started_at,omitempty"`
    CompletedAt  *time.Time `yaml:"completed_at,omitempty"`
    Commits      []string  `yaml:"commits,omitempty"`
    GateApproved *bool     `yaml:"gate_approved,omitempty"`
    Error        string    `yaml:"error,omitempty"`
}

// File path: .factory/pipelines/<name>/run.yaml
func LoadRun(path string) (*Run, error)
func (r *Run) Save(path string) error
```

### 3.3 Git Trailer Format

Every factory commit includes structured trailers:

| Trailer | Required | Example | Purpose |
|---------|----------|---------|---------|
| `Factory-Pipeline` | Always | `auth-flow-2026-03-30` | Links commit to pipeline |
| `Factory-Stage` | Always | `assembler` | Which stage produced this commit |
| `Factory-Work-Order` | Assembler only | `WO-003` | Which work order |
| `Factory-Model` | When model called | `anthropic/claude-sonnet-4-6` | Which model generated this |
| `Factory-Confidence` | v0.1+ only | `0.85` | Model success tracking score from FR20.4 (not in v0.0) |

### 3.4 Work Order Format

Work orders are generated by the Planner stage and stored in `.factory/pipelines/<name>/tasks.md` (human-readable) and parsed into Go structs for the Assembler.

```go
// orchestrator/coordinator.go

type WorkOrder struct {
    ID           string   `yaml:"id"`             // WO-001, WO-002, ...
    Description  string   `yaml:"description"`    // what to implement
    Files        []string `yaml:"files"`           // target files (create or modify)
    Dependencies []string `yaml:"dependencies"`    // IDs of prerequisite WOs
    Status       string   `yaml:"status"`          // pending, active, completed, failed, reverted

    // Context injected by coordinator (FR20.9)
    PRDSections      []string `yaml:"prd_sections,omitempty"`
    ArchDecisions    []string `yaml:"arch_decisions,omitempty"`
    TestExpectations []string `yaml:"test_expectations,omitempty"`
    RelevantFiles    []string `yaml:"relevant_files,omitempty"`

    // Drift from v0.0: file-content context populated by Coordinator before
    // worker invocation so Critic and Worker prompts can reference actual
    // committed code from related WOs, not just descriptions.
    //
    // DependencyFiles: WO ID -> files committed by declared prerequisite WOs.
    // SiblingFiles:    WO ID -> files committed by other WOs in the same run
    //                  (orthogonal siblings without an explicit dependency edge).
    DependencyFiles map[string][]string `yaml:"-"`
    SiblingFiles    map[string][]string `yaml:"-"`

    // Feedback from failed attempts (for retry)
    Feedback []string `yaml:"feedback,omitempty"`

    // Pipeline reference
    PipelineName string `yaml:"-"` // set at runtime, not serialized
}
```

---

## 4. API Surface

### CLI Commands

```
factory init [--path <dir>]
```
Initialize `.factory/` in the current directory (or specified path). Creates directory structure, default `factory.yaml`, and adds `.factory/logs/`, `.factory/graph/`, `.factory/index.db` to `.gitignore`.

```
factory run <pipeline-name> --input <text|@file>
```
Start a new pipeline. Creates branch `factory/<pipeline-name>`, begins at the Refinery stage. The `--input` flag accepts raw text or `@path/to/file` to read from a file. Runs stages sequentially until hitting a human gate, then exits with a message to run `factory approve`.

Exit codes:
- `0`: pipeline paused at gate (normal — awaiting approval)
- `0`: pipeline completed (all stages done, PR created)
- `1`: pipeline failed (error occurred, auto-paused)

```
factory approve [<pipeline-name>]
```
Approve the current gate and advance to the next stage. Continues running until the next gate or completion. If no pipeline name given, approves the only active pipeline (errors if multiple are active).

```
factory pause [<pipeline-name>]
```
Manually pause a running pipeline. If `factory run` is active in another terminal, `factory pause` writes a `.factory/pipelines/<name>/.pause` sentinel file. The pipeline controller checks for this file between stages and between work orders — when detected, it pauses gracefully (completes the current work order, writes checkpoint, exits). If no `factory run` is active, `factory pause` updates `run.yaml` directly.

```
factory resume [<pipeline-name>]
```
Resume a paused pipeline from its checkpoint. Removes the `.pause` sentinel if present.

```
factory stop [<pipeline-name>]
```
Abandon a pipeline. Writes a `.factory/pipelines/<name>/.stop` sentinel file (if `factory run` is active) or updates `run.yaml` directly. Sets status to `stopped`. Branch is preserved. The `.pause` and `.stop` sentinel files are gitignored (local runtime state).

```
factory status [<pipeline-name>]
```
Show pipeline status. With a name: show detailed status (current stage, gate status, work orders, commits). Without a name: list all pipelines with their status and current stage.

Example output:
```
Pipeline: auth-flow-2026-03-30
Status:   waiting (at gate)
Branch:   factory/auth-flow-2026-03-30
Stage:    planner (awaiting approval)
Created:  2026-03-30 09:00:00

Stages:
  ✓ refinery   completed  (2 commits)
  ✓ foundry    completed  (2 commits)
  ⏳ planner    waiting    (1 commit, gate pending)
  · assembler  pending
  · validator  pending
  · deployer   pending
```

### Environment Variables

| Variable | Required | Purpose |
|----------|----------|---------|
| `ANTHROPIC_API_KEY` | Yes (v0.0) | Anthropic API key for Claude |
| `GITHUB_TOKEN` | For PR creation | Used by `gh` CLI for `factory deploy` |

The factory reads API key env var names from `factory.yaml` (`providers[].api_key_env`), then reads the actual key from the environment at runtime. Keys never appear in config files or logs.

---

## 5. Security Considerations

### API Key Handling
- `factory.yaml` stores env var **names** (e.g., `api_key_env: ANTHROPIC_API_KEY`), never values.
- The model provider reads `os.Getenv(config.APIKeyEnv)` at construction time.
- If the env var is unset, the factory exits with a clear error message naming the missing variable.

### No Secrets in `.factory/`
- The entire `.factory/` directory is git-tracked (except `logs/`, `graph/`, `index.db`).
- Model prompts and responses are **not logged** by default (FR18.4).
- The `--debug-prompts` flag on `factory run` enables full prompt/response logging to `.factory/logs/`. The factory prints a warning: "Debug prompt logging enabled. Prompts and responses will be written to .factory/logs/. This may contain sensitive content."
- API keys are never written to logs. The logger has a sanitizer that redacts any string matching common API key patterns (`sk-ant-*`, `sk-*`, `AIza*`).

### Git Safety
- `git revert` only — never `git reset --hard` or `git push --force`.
- Pipeline branches are created from `main` and pushed with `-u`.
- The factory never modifies `main` directly — all output goes through PRs.

### `.gitignore` entries (created by `factory init`)
```
# Software Factory — local-only artifacts
.factory/logs/
.factory/graph/
.factory/index.db
.factory/traces/
.factory/daemon.state
```

---

## 6. Error Handling

### Error Classification

```go
// orchestrator/coordinator.go

// isInfraError returns true if the error is a hard infrastructure failure
// (should auto-pause, not retry). Rate limits (429) are NOT infra errors —
// they are retried with backoff at the provider level.
func isInfraError(err error) bool {
    // HTTP status >= 500: server error
    // Connection refused / timeout
    // Context canceled
    var httpErr *model.HTTPError
    if errors.As(err, &httpErr) {
        return httpErr.StatusCode >= 500
    }
    return errors.Is(err, context.DeadlineExceeded) ||
           errors.Is(err, context.Canceled) ||
           isConnectionError(err)
}
```

**Rate limit handling:** HTTP 429 responses are retried at the **provider level** (inside `AnthropicProvider.Complete()`) with exponential backoff: 1s, 2s, 4s, 8s, 16s (5 attempts max). If all retries are exhausted, the error bubbles up as an infra error and auto-pauses the pipeline. This prevents auto-pausing on transient rate limits during long Assembler runs. The `Retry-After` header is respected when present.

| Error Type | Example | Action |
|------------|---------|--------|
| **Transient** | Single API timeout, brief 5xx, momentary connection blip | Retry the whole stage up to `transient_retry_budget` (default 2) with linear backoff. Drift from v0.0; see below. |
| **Infrastructure** | Repeated API failure, persistent 5xx after retries | Auto-pause pipeline, record error in `run.yaml`, notify user |
| **Rate limit** | HTTP 429 | Retry with exponential backoff at provider level (5 attempts). Auto-pause only if all retries exhausted. |
| **Quality** | Model output fails validation, tests fail, spec non-compliance | Retry via generator-critic loop (up to `max_retries`). Inject failure feedback into retry prompt. |
| **Configuration** | Missing env var, invalid `factory.yaml`, missing git | Exit immediately with clear error message. No retry. |
| **Git** | Dirty working tree on resume, merge conflict | Detect on resume, report to user. Factory never auto-resolves git conflicts in v0.0. |

> **Drift (current code) — sentinel error wrapping.** `.pause` and `.stop` files are still the IPC mechanism (FR-X), but the controller no longer treats their detection as opaque. Stages return errors implementing `pipeline.PauseSentinel` / `pipeline.StopSentinel` interfaces (`pipeline/errors.go:12`); the controller catches them via `errors.As()` and transitions to `StatusPaused` / `StatusStopped` instead of `StatusError`. The wrappers carry structured context (completion counts, originating stage) that pure-sentinel-file detection cannot.

> **Drift (current code) — transient retry budget.** Layered above the quality retries inside Assembler (which fix bad model output) is a stage-level transient retry budget (`pipeline/controller.go:780` `executeWithTransientRetry`). It catches infrastructure errors that resolve quickly — a single 5xx, a momentary timeout — without escalating to auto-pause. Default budget: 2 attempts. Backoff: linear, `attempt * 2s`. Quality errors do not consume the transient budget; they still flow through the generator-critic loop.

### Circuit Breakers (drift from v0.0)

Above the transient retry budget sits a per-dependency **circuit breaker** (`internal/circuit/`). The breaker exists because transient retries alone are not enough during a multi-hour upstream outage: every new pipeline burns its full retry budget before pausing, and on `factory resume` does it again, paying for failed model calls indefinitely.

The breaker is a classic three-state machine:

```
            ┌──────────┐  Threshold consecutive failures within Window
            │  closed  │ ────────────────────────────────────────────┐
            └─────▲────┘                                              │
                  │                                                   ▼
                  │ probe success                              ┌──────────┐
                  │                                            │   open   │
                  │                                            └─────┬────┘
                  │                                                  │ CoolDown
                  │       probe failure (re-opens with fresh CoolDown) elapses
                  │                  ┌─────────────┐                  │
                  └──────────────────│  half-open  │◀─────────────────┘
                                     └─────────────┘
```

Configured in `factory.yaml`:

```yaml
circuit:
  enabled: true        # default; set false to bypass breakers
  threshold: 5         # consecutive failures within window that opens
  window: 30s          # rolling window for failure counting
  cool_down: 60s       # how long to stay open before half-opening
```

Wired sites:
- **Per-provider** (`anthropic`, `openai`, `google`) — `model/router.go` consults the breaker before every `Provider.Complete`. An open breaker rejects with `circuit.ErrOpen`, which the Router treats as a capacity error and cascades to the existing multi-provider fallback path. If no fallback succeeds, `circuit.ErrOpen` surfaces to the controller's auto-pause flow with `pause_reason: "circuit_open: <provider>"`.
- **Temporal** and **Postgres** — the `/health` endpoint pings each backend through its named breaker. Load balancers hit `/health` every few seconds, which keeps breaker state current without a separate background goroutine. The handler returns the live snapshot in the JSON response (`{"breakers": {"anthropic": "closed", "temporal": "open", ...}}`) so operators can correlate with platform incidents at a glance.

Counts only **infrastructure failures** (5xx, timeouts, connection errors). Quality errors flow through the generator-critic loop and do not poison the breaker. The breaker complements transient retries (which absorb single flaps) and auto-pause (which gives up after sustained failures); the breaker's job is the middle ground — refuse to pay for round-trips that we already know will fail.

### Auto-Pause Flow

```
Stage executor returns error
    │
    ├── isInfraError(err) == true
    │       │
    │       ▼
    │   PipelineController.Pause()
    │   run.yaml: status=paused, pause_reason=<error>
    │   Logger: ERROR "pipeline auto-paused" pipeline=X error=Y
    │   Exit code 1
    │
    └── isInfraError(err) == false (quality failure)
            │
            ▼
        Coordinator.retryWithFeedback()
            │
            ├── retry succeeds → continue
            │
            └── all retries exhausted
                    │
                    ▼
                PipelineController.Pause()
                run.yaml: status=paused, pause_reason="max retries exceeded for WO-X"
                Exit code 1
```

### Crash Recovery

If the factory process crashes mid-execution:

1. **On `factory resume`**: check `git status`. If working tree is dirty (uncommitted changes from a partial stage execution), warn the user and refuse to resume until they clean up (`git checkout .` or `git stash`).
2. `run.yaml` reflects the last **committed** state. The crash happened between the last commit and the next `run.yaml` update. The controller re-reads `run.yaml`, finds the last completed stage, and resumes from the next stage.
3. If a commit was made but `run.yaml` wasn't updated: the commit exists in git history with trailers. On resume, the controller scans recent commits for `Factory-Stage` trailers to reconcile with `run.yaml`.

### Revert on Validator Rejection

When the Validator produces a REWORK outcome for a work order:

```
1. Validator reports: "WO-003 failed spec compliance — missing input validation"
2. Assembler receives REWORK signal for WO-003
3. git revert <WO-003-commit-hash>  →  creates revert commit
4. Worker re-executes WO-003 with feedback injected:
   "Previous attempt failed: missing input validation. Ensure all endpoints
    validate request bodies before processing."
5. New commit for WO-003 (attempt 2)
6. Validator re-runs on the new commit
```

---

## 7. Migration Path

v0.0 is greenfield. The design supports forward migration to v0.1+:

### Extension Points

| Component | v0.0 | v0.1+ | Status | Extension Mechanism |
|-----------|------|-------|--------|---------------------|
| Workers | 1 (sequential) | N (parallel pool) | shipped (hosted mode) | `Coordinator.ExecuteWorkOrders()` accepts `[]WorkOrder`; hosted mode fans out via Temporal activities |
| Providers | Anthropic only | + Google, OpenAI | shipped | All three implement `model.Provider`; tool-use plumbing present but Worker unused (issue #340) |
| Validator | Layers 1-4 | + Layer 5 (multi-model cross-review) | not shipped | Add layer to `Validator.Execute()` |
| Git worktrees | Single worktree | Per-worker worktrees | shipped | `gitops.Engine` gained `WorktreeAdd/Remove/Prune`; see §2.4 |
| Config | Basic gates + models | Full factory.yaml schema (costs, hooks, classifier) | partial | `stage_roles`, `master_diffs` gate, `quality.*_enabled` flags shipped; cost tracking deferred |
| Logging | JSON to file | + OpenTelemetry traces | partial | Hosted mode emits structured events to Postgres + dashboard SSE; OTLP not yet wired |
| CLI | 7 commands | + stats, health, diagnose, audit | partial | `factory server`, `factory dev`, `factory migrate` shipped |

### Config Versioning

`factory.yaml` has a `version` field. The config loader validates the version:
- `version: "1"`: v0.0 schema
- Future versions: loader can migrate old schemas forward (add defaults for new fields)

### run.yaml Backward Compatibility

New fields added with `omitempty`. Old `run.yaml` files load correctly — missing fields get zero values. The controller handles zero values gracefully (e.g., missing `Checkpoint` means resume from stage start).

---

## 8. Master Mode (drift from v0.0)

**What it is.** A bidirectional flow between per-pipeline specs and project-wide "master" docs in `.factory/MASTER/` (project PRD, architecture, glossary). Refinery and Foundry, after producing their primary artifacts, make a follow-up model call that proposes updates to the master docs based on what they just learned. Proposals are written to `.factory/pipelines/<name>/master-proposals/` and applied by Deployer subject to a gate.

**Why.** Pipelines accumulate domain knowledge (new endpoints, glossary terms, architectural decisions). v0.0 forced that knowledge to die in pipeline-local artifacts; master mode lets pipelines feed back into the project's canonical understanding without the engineer having to manually copy-paste sections.

**How (controller hook).**
- `stage/master_update.go` — `ProposeMasterUpdate(ctx, ...)` is called by Refinery and Foundry after their primary artifact commit. It writes proposed diffs into `.factory/pipelines/<name>/master-proposals/<doc>.diff`.
- `stage/deployer.go:92` — `applyPendingMasterProposals(ctx, ...)` runs at the start of Deployer. If the `gates.master_diffs` gate is `never` (default), it commits the diffs into `.factory/MASTER/` directly. If `always`, it pauses for human approval before applying.
- The applied diffs are part of the same PR the Deployer creates, so master-doc changes ride alongside the feature change.

**Config.** `gates.master_diffs.human_approval` controls auto-apply behavior (`never` = auto, `always` = gate). Recent commits: PR [#327](https://github.com/axis-os-ai/factory/pull/327) (cross-provider cache breakpoints + wholesale stage injection), PR [#334](https://github.com/axis-os-ai/factory/pull/334) (bidirectional update flow — stages propose, Deployer applies).
