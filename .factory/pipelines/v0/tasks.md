# Software Factory v0.0 — Task Breakdown

**Date:** 2026-03-31
**Author:** Abhinav Shah + Claude
**Status:** Draft
**Scope:** v0.0 — Pipeline skeleton
**Design:** `.claude/spec/01_platform/software-factory/design.md`

---

## Tasks

| # | Task | Depends On | Package | Size |
|---|------|-----------|---------|------|
| T-F01 | [Project scaffolding](#t-f01-project-scaffolding) | — | `tools/factory/` | S |
| T-F02 | [Config loader](#t-f02-config-loader) | T-F01 | `config/` | M |
| T-F03 | [Logger](#t-f03-logger) | T-F01 | (slog wrapper) | S |
| T-F04 | [Git engine](#t-f04-git-engine) | T-F01 | `gitops/` | M |
| T-F05 | [Anthropic provider](#t-f05-anthropic-provider) | T-F01 | `model/` | M |
| T-F06 | [Model router](#t-f06-model-router) | T-F05 | `model/` | M |
| T-F07 | [Stage enum](#t-f07-stage-enum) | T-F01 | `pipeline/` | S |
| T-F08 | [Run state + serialization](#t-f08-run-state--serialization) | T-F07 | `pipeline/` | S |
| T-F09 | [Pipeline controller](#t-f09-pipeline-controller) | T-F04, T-F08 | `pipeline/` | M |
| T-F10 | [Stage executor interface + prompt builder](#t-f10-stage-executor-interface--prompt-builder) | T-F07 | `stage/` | S |
| T-F11 | [Refinery executor](#t-f11-refinery-executor) | T-F06, T-F10 | `stage/` | M |
| T-F12 | [Foundry executor](#t-f12-foundry-executor) | T-F06, T-F10 | `stage/` | M |
| T-F13 | [Planner executor](#t-f13-planner-executor) | T-F06, T-F10 | `stage/` | M |
| T-F14 | [Validator executor](#t-f14-validator-executor) | T-F06, T-F10 | `stage/` | M |
| T-F15 | [Deployer executor](#t-f15-deployer-executor) | T-F04, T-F10 | `stage/` | S |
| T-F16 | [Worker](#t-f16-worker) | T-F04, T-F06, T-F10 | `orchestrator/` | M |
| T-F17 | [Coordinator](#t-f17-coordinator) | T-F16 | `orchestrator/` | M |
| T-F18 | [Assembler executor](#t-f18-assembler-executor) | T-F17 | `stage/` | M |
| T-F19 | [CLI: init command](#t-f19-cli-init-command) | T-F02 | `cmd/` | S |
| T-F20 | [CLI: run command](#t-f20-cli-run-command) | T-F09, T-F18 | `cmd/` | M |
| T-F21 | [CLI: approve/pause/resume/stop/status](#t-f21-cli-approvepauseresumestatuscommands) | T-F09 | `cmd/` | M |
| T-F22 | [Main entry point](#t-f22-main-entry-point) | T-F19, T-F20, T-F21 | `main.go` | S |
| T-F23 | [Integration test](#t-f23-integration-test) | T-F22 | `tests/` | L |
| T-F24 | [Manual validation](#t-f24-manual-validation) | T-F23 | — | L |

---

## Critical Path

```
T-F01 ──┬── T-F02 ──────────────────────────────────────────── T-F19 ──┐
        ├── T-F03                                                      │
        ├── T-F04 ──────────────────── T-F09 ── T-F21 ────────────────┤
        ├── T-F05 ── T-F06 ──┬── T-F11..T-F14 (parallel)             │
        │                    ├── T-F16 ── T-F17 ── T-F18 ── T-F20 ───┤
        └── T-F07 ── T-F08 ──┘                                        │
                              T-F10 ── T-F15                           │
                                                                       │
                                              T-F22 ── T-F23 ── T-F24 ┘
```

**Longest path:** T-F01 → T-F05 → T-F06 → T-F16 → T-F17 → T-F18 → T-F20 → T-F22 → T-F23 → T-F24

---

## Size Legend

| Size | Estimate |
|------|----------|
| S | 1-2 days |
| M | 3-5 days |
| L | 1-2 weeks |

---

## Task Details

### T-F01: Project Scaffolding

**Size:** S
**Creates:** `tools/factory/`

Initialize the Go module and directory structure.

```
tools/factory/
├── go.mod                    # module github.com/axis-os-ai/axis/tools/factory
├── go.sum
├── main.go                   # stub: prints "factory: not implemented" and exits
├── cmd/                      # empty, with .gitkeep
├── pipeline/                 # empty
├── gitops/                   # empty
├── stage/                    # empty
├── orchestrator/             # empty
├── model/                    # empty
└── config/                   # empty
```

- `go.mod` requires `go 1.24.0` and `gopkg.in/yaml.v3`
- No dependency on any `services/` or `packages/` module
- `main.go` compiles: `go build -o /dev/null .`

**Tests:** `go build` succeeds, `go vet ./...` passes.

---

### T-F02: Config Loader

**Size:** M
**Creates:** `config/config.go`, `config/loader.go`, `config/loader_test.go`

Go structs matching the `factory.yaml` schema from the design doc:

```go
type Config struct {
    Version  string         `yaml:"version"`
    Gates    GateConfig     `yaml:"gates"`
    Models   ModelsConfig   `yaml:"models"`
    Quality  QualityConfig  `yaml:"quality"`
    Context  ContextConfig  `yaml:"context"`
    Pipeline PipelineConfig `yaml:"pipeline"`
    Logging  LogConfig      `yaml:"logging"`
}
```

Implement:
- `Loader.Load()` — read and parse `factory.yaml`, validate version field
- `Loader.Reload()` — check file mtime, re-parse only if changed, log changes
- `Loader.Current()` — return current config (read-locked via `sync.RWMutex`)
- `DefaultConfig()` — return the default `factory.yaml` content as a string (for `factory init`)
- Validation: version must be "1", at least one provider configured, default model ID must have valid `provider/model` format

**Tests:**
- Load valid config → all fields populated
- Load config with missing version → error
- Load config with unknown version → error
- Reload unchanged file → no re-parse (mtime check)
- Reload changed file → new config returned
- DefaultConfig() → valid YAML that parses without error
- Concurrent `Current()` calls → no race (run with `-race`)

---

### T-F03: Logger

**Size:** S
**Creates:** `flog/flog.go`, `flog/flog_test.go`

Thin wrapper around `log/slog`:

```go
func New(logDir string, level slog.Level) (*slog.Logger, error)
func WithPipeline(logger *slog.Logger, pipeline, stage, workOrder string) *slog.Logger
```

- `New()`: create JSON handler writing to `.factory/logs/YYYY-MM-DD.jsonl`, create log directory if missing
- `WithPipeline()`: return `logger.With("pipeline", ..., "stage", ..., "work_order", ...)`
- Log file named by current date; new file per day

**Tests:**
- `New()` creates log directory and file
- JSON output contains expected fields (level, msg, timestamp)
- `WithPipeline()` adds pipeline/stage/work_order attributes
- Writes to correct date-named file

---

### T-F04: Git Engine

**Size:** M
**Creates:** `gitops/engine.go`, `gitops/exec.go`, `gitops/exec_test.go`

`Engine` interface (all methods from design doc Section 2.3):

```go
type Engine interface {
    CreateBranch(ctx context.Context, name, from string) error
    Checkout(ctx context.Context, branch string) error
    CurrentBranch(ctx context.Context) (string, error)
    Add(ctx context.Context, paths []string) error
    CommitWithTrailers(ctx context.Context, msg string, trailers map[string]string) (hash string, err error)
    Revert(ctx context.Context, hash string) error
    Push(ctx context.Context, branch string) error
    CreatePR(ctx context.Context, opts PROptions) (url string, err error)
    Status(ctx context.Context) (*WorkingTreeStatus, error)
    Log(ctx context.Context, n int) ([]CommitInfo, error)
    Diff(ctx context.Context, base, head string) ([]string, error) // changed file paths between two refs
    IsClean(ctx context.Context) (bool, error)
}
```

`ExecEngine` implementation: shells out to `git` (and `gh` for PR creation) via `exec.CommandContext`. Captures stdout/stderr. Returns structured errors.

`Diff`: runs `git diff --name-only <base> <head>`. Used by Validator (spec compliance on changed files) and Worker (know affected files before revert).

`CommitWithTrailers`: constructs commit message body with blank line + `Key: Value` trailer lines.

**Tests:** (use `t.TempDir()` with real `git init`)
- CreateBranch + Checkout + CurrentBranch round-trip
- Add + CommitWithTrailers → verify trailers via `git log --format=%(trailers)`
- Revert → verify revert commit exists
- IsClean → true on clean repo, false after file modification
- Log → returns correct number of commits with trailers parsed
- Status → reports modified/untracked files
- Diff → returns changed files between two commits
- Push/CreatePR → skip in unit tests (require remote), test argument construction only

---

### T-F05: Anthropic Provider

**Size:** M
**Creates:** `model/provider.go`, `model/anthropic.go`, `model/anthropic_test.go`

Types from design doc Section 2.7:

```go
type Provider interface {
    Name() string
    Complete(ctx context.Context, model string, req *Request) (*Response, error)
}

type Request struct {
    SystemPrompt string
    Messages     []Message
    MaxTokens    int
    Temperature  float64
    Stage        string
    Role         string
}
```

`AnthropicProvider`:
- Maps `Request` → Anthropic Messages API format (`POST /v1/messages`)
- Maps Anthropic response → `Response`
- Rate limit retry: exponential backoff (1s, 2s, 4s, 8s, 16s), respect `Retry-After` header, max 5 attempts
- Context cancellation respected during backoff
- API key from constructor (read from env var at startup, not per-request)
- `x-api-key` header, `anthropic-version` header (named constant `AnthropicAPIVersion = "2023-06-01"` — easy to find and update)

**Tests:** (use `httptest.NewServer`)
- Successful completion → correct response fields
- 429 → retry with backoff, succeed on 2nd attempt
- 429 with `Retry-After` header → respect the header value
- 5xx → retry, then return error after max attempts
- 400 → return error immediately (no retry)
- Context cancelled during backoff → return context error
- Request body mapping → verify Anthropic API format

---

### T-F06: Model Router

**Size:** M
**Creates:** `model/router.go`, `model/router_test.go`, `model/openai.go`, `model/google.go`

`Router`:
- `NewRouter(cfg ModelsConfig, logger)` — parse all model IDs, validate provider references, validate API key env vars for referenced providers only. Fail-fast with clear errors.
- `Complete(ctx, req)` — resolve model: `stageModels[req.Stage]` > `roleModels[req.Role]` > `defaultModel`. Split `provider/model`, call `provider.Complete(ctx, model, req)`.
- `CompleteWith(ctx, modelID, req)` — direct routing, bypass resolution.

`OpenAIProvider` + `GoogleProvider`: stub implementations that return "not configured" errors. Full implementation deferred to when needed.

**Tests:**
- Resolution order: stage override > role override > default
- Missing provider reference → error at construction
- Missing API key env var → error at construction
- Unused provider missing key → no error
- CompleteWith → routes to correct provider
- Complete with no overrides → uses default

---

### T-F07: Stage Enum

**Size:** S
**Creates:** `pipeline/stage.go`, `pipeline/stage_test.go`

```go
type Stage int
const (
    StageRefinery Stage = iota
    StageFoundry
    StagePlanner
    StageAssembler
    StageValidator
    StageDeployer
)
```

Methods: `Next()`, `String()`, `RequiresGate(cfg)`.

- `RequiresGate` reads from `GateConfig` — Refinery/Foundry/Planner/Deployer have gates by default; Assembler/Validator do not.
- `Next()` returns error at Deployer (no next stage).

**Tests:**
- String() returns lowercase stage name
- Next() returns correct successor
- Next() on Deployer returns error
- RequiresGate with default config → correct for all 6 stages
- RequiresGate with "never" gate policy → returns false

---

### T-F08: Run State + Serialization

**Size:** S
**Creates:** `pipeline/run.go`, `pipeline/run_test.go`

```go
type Run struct {
    Pipeline     string        `yaml:"pipeline"`
    Status       string        `yaml:"status"`
    CurrentStage string        `yaml:"current_stage"`
    Branch       string        `yaml:"branch"`
    Input        string        `yaml:"input"`
    CreatedAt    time.Time     `yaml:"created_at"`
    UpdatedAt    time.Time     `yaml:"updated_at"`
    Stages       []StageRecord `yaml:"stages"`
    PauseReason  string        `yaml:"pause_reason,omitempty"`
    Checkpoint   string        `yaml:"checkpoint,omitempty"`
}
```

- `NewRun(name, input)` — initialize with all 6 stages as `pending`, status `active`
- `LoadRun(path)` / `Save(path)` — YAML round-trip
- `WorkOrder` struct with YAML tags
- Status transition validation (e.g., can't go from `stopped` to `active`)

**Tests:**
- NewRun → 6 stage records, all pending
- Save + LoadRun → round-trip preserves all fields
- Status transitions: valid transitions succeed, invalid return error

---

### T-F09: Pipeline Controller

**Size:** M
**Creates:** `pipeline/controller.go`, `pipeline/controller_test.go`

The central orchestrator of pipeline lifecycle:

- `Run(ctx, name, input)`: validate no existing pipeline with same name, create branch `factory/<name>`, init `run.yaml`, execute stages sequentially. At each stage: check sentinel files (`.pause`/`.stop`), call stage executor, commit artifacts, advance to next stage or pause at gate.
- `Resume(ctx, name)`: load `run.yaml`, remove `.pause` sentinel, continue from `current_stage`.
- `Pause(ctx, name)`: write `.pause` sentinel, set status to `paused`.
- `Stop(ctx, name)`: set status to `stopped`, no further execution.
- `Approve(ctx, name)`: verify status is `waiting` (at gate), mark gate approved, advance to next stage.
- `Status(ctx, name)`: return `RunStatus` from `run.yaml`.

Sentinel file IPC:
- `.factory/pipelines/<name>/.pause` — checked between stages and work orders
- `.factory/pipelines/<name>/.stop` — checked between stages and work orders
- If found, controller pauses/stops gracefully after current unit completes
- **Known v0.0 limitation:** sentinel files are not detected during a model API call (which can take 30+ seconds). The pause/stop takes effect after the current model call returns. Acceptable for v0.0; v0.1 can add context cancellation for faster response.

**Tests:** (mock `Engine` + mock `StageExecutor`)
- Run → creates branch, initializes run.yaml, calls first stage executor
- Run → pauses at gate with status `waiting`
- Approve → advances past gate to next stage
- Pause → writes sentinel, status changes to `paused`
- Resume → removes sentinel, continues from checkpoint
- Stop → status set to `stopped`
- Sentinel file detected → graceful pause/stop
- Stage executor error → status set to error, pipeline paused

---

### T-F10: Stage Executor Interface + Prompt Builder

**Size:** S
**Creates:** `stage/executor.go`, `stage/prompt.go`, `stage/prompt_test.go`

```go
type StageExecutor interface {
    Name() string
    Execute(ctx context.Context, run *pipeline.Run, cfg *config.Config) (*Result, error)
}

type Result struct {
    Artifacts []Artifact
    Trailers  map[string]string
    Summary   string
}

type Artifact struct {
    Path    string
    Content []byte
}
```

Shared prompt builder:
- `BuildSystemPrefix(repoDir string)` — factory rules + repo file tree (via `find` or `ls -R`, capped at token limit) + quality expectations
- Deterministic output for prompt caching (same repo state → same prefix)

**Tests:**
- BuildSystemPrefix → includes factory rules section
- BuildSystemPrefix → includes repo structure
- BuildSystemPrefix → deterministic (call twice, same result)

---

### T-F11: Refinery Executor

**Size:** M
**Creates:** `stage/refinery.go`, `stage/refinery_test.go`

- Input: `run.Input` (user's raw text or file content)
- Prompt: system prefix + "Analyze this input and produce a PRD..."
- Output: `.factory/pipelines/<name>/prd.md`
- Trailers: `Factory-Pipeline`, `Factory-Stage: refinery`, `Factory-Model`

**Tests:** (mock model.Router)
- Successful execution → prd.md artifact with correct path
- Trailers include pipeline, stage, model
- Model error → returns error (no artifact)

---

### T-F12: Foundry Executor

**Size:** M
**Creates:** `stage/foundry.go`, `stage/foundry_test.go`

- Input: reads `prd.md` from previous stage
- Prompt: system prefix + PRD content + "Design the technical architecture..."
- Output: `.factory/pipelines/<name>/architecture.md`
- Reads existing code structure for context

**Tests:** (mock model.Router)
- Reads prd.md from pipeline directory
- Produces architecture.md artifact
- Missing prd.md → clear error

---

### T-F13: Planner Executor

**Size:** M
**Creates:** `stage/planner.go`, `stage/planner_test.go`

- Input: reads `architecture.md` from previous stage
- Prompt: system prefix + architecture + "Break this into a task DAG with work orders..."
- Output: `.factory/pipelines/<name>/tasks.md` (human-readable) + work orders parsed into `[]WorkOrder` structs
- Work order format: YAML with `id`, `description`, `files`, `dependencies`, `status`

**Tests:** (mock model.Router)
- Produces tasks.md artifact
- Parses work orders from model output
- Work orders have sequential IDs (WO-001, WO-002, ...)
- Dependencies reference valid WO IDs

---

### T-F14: Validator Executor

**Size:** M
**Creates:** `stage/validator.go`, `stage/validator_test.go`

Four validation layers, run sequentially:

| Layer | Method | Command |
|-------|--------|---------|
| 1. Static analysis | `exec.CommandContext` | `go vet ./...` (detected by file extension) |
| 2. Automated testing | `exec.CommandContext` | `go test ./...` or `npm test` |
| 3. Security scanning | `exec.CommandContext` | `gosec ./...` or `npm audit` |
| 4. Spec compliance | `model.Router.Complete` | Compare code against PRD + architecture |

- Output: `.factory/pipelines/<name>/validation-report.md`
- Each layer reports pass/fail with details
- Layer failure → quality error (retry in generator-critic loop via revert)
- Trailers: standard + `Factory-Stage: validator`
- **Tool availability:** Layers 1-3 gracefully skip if the tool is not installed (e.g., `gosec` not on PATH). Log a warning and mark layer as "skipped" in the report. `go vet` and `go test` are assumed always available for Go projects.

**Tests:**
- All layers pass → report with all pass
- Layer 1 fails → report includes lint errors, returns quality error
- Layer 4 (model) fails → report includes spec compliance issues
- Correct commands detected for Go vs JS projects
- Missing tool (e.g., `gosec`) → layer skipped with warning, not an error

---

### T-F15: Deployer Executor

**Size:** S
**Creates:** `stage/deployer.go`, `stage/deployer_test.go`

- No model call — pure git operations
- `git push origin factory/<name>`
- `gh pr create --title ... --body ...` via `gitops.Engine.CreatePR`
- Output: PR URL in result summary

**Tests:** (mock Engine)
- Calls Push with correct branch name
- Calls CreatePR with correct options (title, body, base=main, head=factory/<name>)
- Push error → returns error
- CreatePR error → returns error (push already succeeded — log warning)

---

### T-F16: Worker

**Size:** M
**Creates:** `orchestrator/worker.go`, `orchestrator/worker_test.go`, `orchestrator/parse.go`, `orchestrator/parse_test.go`

`Worker.Execute` flow:
1. Build prompt: shared prefix + work-order-specific suffix (description, target files, dependencies)
2. Call `model.Router.Complete` with `Stage: "assembler"`, `Role: "generator"`
3. `parseCodeBlocks(resp.Content)` — extract fenced code blocks with `` ```lang:filepath `` info string format
4. Write extracted files to disk
5. `preCommitValidate(ctx, files)` — run lint + test on affected files only
6. `git.Add(ctx, paths)` + `git.CommitWithTrailers(ctx, msg, trailers)`
7. On quality failure: revert commit, append feedback, retry (max `cfg.Quality.MaxRetries`)

`parseCodeBlocks`:
- Input: model response text
- Output: `[]OutputFile{Path, Content, Language}`
- Format: fenced code blocks with `` ```go:path/to/file.go `` info string
- Empty result → quality error (retry)
- **Partial-compliance handling:**
  - Code block with language but no path (e.g., `` ```go ``) → skip block, log warning
  - Code block with malformed path (e.g., absolute path, path traversal `../`) → skip block, log warning
  - Code block with no language or path → skip block, log warning
  - At least one valid block required, otherwise quality error → retry

**Tests:**
- parseCodeBlocks with valid fenced blocks → correct files extracted
- parseCodeBlocks with no code blocks → empty result (quality error)
- parseCodeBlocks with language but no path → skip, log warning
- parseCodeBlocks with path traversal (`../`) → skip, log warning
- parseCodeBlocks with mix of valid and invalid → extract valid, skip invalid
- Worker.Execute success → files written, commit created with trailers
- Worker.Execute quality failure → revert + retry
- Worker.Execute max retries exceeded → return error
- preCommitValidate failure → no commit created, retry triggered

---

### T-F17: Coordinator

**Size:** M
**Creates:** `orchestrator/coordinator.go`, `orchestrator/coordinator_test.go`

```go
func (c *Coordinator) ExecuteWorkOrders(
    ctx context.Context,
    orders []*WorkOrder,
    run *pipeline.Run,
) ([]WorkResult, error)
```

- Sequential dispatch to single Worker (v0.0)
- Before each work order: check sentinel files (`.pause`/`.stop`), reload config (hot-reload per FR25.5)
- Collect `WorkResult` from each work order
- Error handling: quality errors → retry via Worker; infrastructure errors → auto-pause pipeline
- Returns partial results on pause/stop (completed work orders preserved)

**Tests:** (mock Worker)
- 3 work orders → all executed sequentially
- Work order fails with quality error → Worker retries (mocked)
- Work order fails with infra error → pipeline auto-paused, partial results returned
- Sentinel file appears mid-execution → graceful pause after current WO
- Config reloaded before each WO

---

### T-F18: Assembler Executor

**Size:** M
**Creates:** `stage/assembler.go`, `stage/assembler_test.go`

- Reads work orders from `run.Stages[planner].WorkOrders` (parsed by Planner)
- Builds shared prompt prefix via `stage.BuildSystemPrefix` + pipeline context
- Delegates to `orchestrator.Coordinator.ExecuteWorkOrders`
- Trailers: standard + `Factory-Stage: assembler`
- Each work order produces its own commit (via Worker)

**Tests:** (mock Coordinator)
- Passes work orders to Coordinator
- Shared prefix includes factory rules + pipeline context
- Coordinator error → Assembler returns error with context

---

### T-F19: CLI: init Command

**Size:** S
**Creates:** `cmd/init.go`, `cmd/init_test.go`

`factory init [--path <dir>]`

- Create `.factory/` directory structure:
  ```
  .factory/
  ├── factory.yaml          # default config from config.DefaultConfig()
  ├── pipelines/            # empty
  ├── logs/                 # empty (added to .gitignore)
  ├── graph/                # empty (added to .gitignore)
  └── index.db              # empty (added to .gitignore)
  ```
- Append to `.gitignore`: `.factory/logs/`, `.factory/graph/`, `.factory/index.db`
- Note: `.factory/pipelines/` and `.factory/factory.yaml` are intentionally **git-tracked** (repo as knowledge store). Only ephemeral data (logs, graph, index) is gitignored.
- If `.factory/` already exists → error "factory already initialized"
- If `--path` specified → initialize in that directory

**Tests:**
- Init in temp dir → directory structure created
- Init → factory.yaml is valid (parseable by config.Loader)
- Init → .gitignore updated
- Init twice → error on second call

---

### T-F20: CLI: run Command

**Size:** M
**Creates:** `cmd/run.go`, `cmd/run_test.go`

`factory run <pipeline-name> --input <text|@file>`

- Parse `<pipeline-name>` as positional arg
- Parse `--input`: if starts with `@`, read file content; otherwise use as-is
- Validate: `.factory/` exists, `factory.yaml` parseable, required env vars set (via `model.NewRouter` validation)
- Construct: `slog.Logger`, `config.Loader`, `gitops.ExecEngine`, `model.Router`, stage executors, `pipeline.Controller`
- Call `Controller.Run(ctx, name, input)`
- Exit 0 on gate pause or completion, exit 1 on error

**Tests:**
- `@file` input → reads file content
- Raw text input → passed directly
- Missing `.factory/` → clear error
- Missing API key → clear error from Router validation
- Successful run → exit 0

---

### T-F21: CLI: approve/pause/resume/stop/status Commands

**Size:** M
**Creates:** `cmd/approve.go`, `cmd/pause.go`, `cmd/resume.go`, `cmd/stop.go`, `cmd/status.go`, `cmd/common.go`

Each command is a thin wrapper:

| Command | Controller Method | Notes |
|---------|-------------------|-------|
| `factory approve [name]` | `Controller.Approve(ctx, name)` | If no name, find the single active pipeline |
| `factory pause [name]` | `Controller.Pause(ctx, name)` | |
| `factory resume [name]` | `Controller.Resume(ctx, name)` | |
| `factory stop [name]` | `Controller.Stop(ctx, name)` | |
| `factory status [name]` | `Controller.Status(ctx, name)` | Pretty-print: stage, status, commits, gate state |

`cmd/common.go`: shared setup logic — load config, create logger, create Engine, create Controller. Used by all commands except `init`.

**Tests:**
- Each command calls correct Controller method
- `status` without name → lists all pipelines
- `approve` without name + multiple active → error

---

### T-F22: Main Entry Point

**Size:** S
**Creates:** `main.go` (replace stub from T-F01)

Each subcommand uses its own `flag.FlagSet` for clean flag parsing and `--help` per command:

```go
func main() {
    if len(os.Args) < 2 {
        printUsage()
        os.Exit(1)
    }
    switch os.Args[1] {
    case "init":    cmd.Init(os.Args[2:])
    case "run":     cmd.Run(os.Args[2:])
    case "approve": cmd.Approve(os.Args[2:])
    case "pause":   cmd.Pause(os.Args[2:])
    case "resume":  cmd.Resume(os.Args[2:])
    case "stop":    cmd.Stop(os.Args[2:])
    case "status":  cmd.Status(os.Args[2:])
    case "--help", "-h", "help":
        printUsage()
    default:
        fmt.Fprintf(os.Stderr, "unknown command: %s\n", os.Args[1])
        os.Exit(1)
    }
}
```

- Each `cmd.*` function creates a `flag.FlagSet` for its own flags (e.g., `run` has `--input`)
- `printUsage()`: list all commands with one-line descriptions
- Exit codes: 0 (success/gate), 1 (error)

**Tests:**
- Build succeeds: `go build -o factory .`
- `factory --help` → prints usage
- `factory unknown` → exits 1 with error

---

### T-F23: Integration Test

**Size:** L
**Creates:** `tests/integration/factory_test.go`

End-to-end test with a mock model server (`httptest.NewServer`):

1. `factory init` → verify `.factory/` structure
2. `factory run test-pipeline --input "Build a hello world CLI"` → verify:
   - Branch `factory/test-pipeline` created
   - `run.yaml` exists with status `waiting` (paused at Refinery gate)
   - Refinery stage artifacts written
   - Git commits have `Factory-Pipeline` and `Factory-Stage` trailers
3. `factory approve test-pipeline` → verify:
   - Advances to Foundry, pauses at Foundry gate
4. `factory status test-pipeline` → verify output shows current stage
5. `factory pause test-pipeline` → verify status is `paused`
6. `factory resume test-pipeline` → verify continues
7. `factory stop test-pipeline` → verify status is `stopped`

Mock model server returns canned responses per stage (PRD text, architecture text, work orders YAML, code blocks).

**Tests:**
- Full lifecycle: init → run → approve → ... → stop
- Error recovery: model returns 500 → pipeline auto-pauses
- Concurrent pause: sentinel file created during stage execution → graceful pause

---

### T-F24: Manual Validation

**Size:** L

Run against real Anthropic API (not in CI — manual only):

1. `export ANTHROPIC_API_KEY=...`
2. `factory init` in a test repo
3. `factory run hello-world --input "Build a Go CLI that prints hello world"`
4. `factory approve hello-world` through each gate
5. Verify: branch exists, PRD/architecture/tasks generated, code compiles, tests pass, PR created

**Acceptance criteria:**
- Pipeline completes end-to-end without manual intervention (except gate approvals)
- Generated code compiles (`go build`)
- Generated tests pass (`go test`)
- PR is created on GitHub with correct title and body
- Git trailers present on all factory commits
- `.factory/logs/` contains structured JSON logs

---

## FR Coverage

| FR | Task(s) | Notes |
|----|---------|-------|
| FR3 (Refinery) | T-F11 | PRD generation from user input |
| FR4 (Foundry) | T-F12 | Architecture from PRD |
| FR5 (Planner) | T-F13 | Task DAG + work orders |
| FR6 (Assembler) | T-F16, T-F17, T-F18 | Worker + Coordinator + Assembler executor |
| FR7 (Validator) | T-F14 | 4-layer validation |
| FR8 (Deployer) | T-F15 | Git push + PR creation |
| FR9 (Gates) | T-F07, T-F09 | Stage.RequiresGate + Controller gate logic |
| FR10 (Pipeline lifecycle) | T-F08, T-F09 | Run state + Controller |
| FR12 (Pause/Resume) | T-F09, T-F21 | Sentinel file IPC + CLI commands |
| FR18 (Logging) | T-F03 | Structured JSON logging |
| FR20 (Coordinator) | T-F17 | Sequential single-worker dispatch |
| FR25 (Config) | T-F02 | factory.yaml + hot-reload |
