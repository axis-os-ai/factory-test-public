# Software Factory v0.0 — Test Plan

**Date:** 2026-04-01
**Author:** Abhinav Shah + Claude
**Status:** Draft
**Scope:** v0.0 — Pipeline skeleton
**Tasks:** `.claude/spec/01_platform/software-factory/tasks.md`

---

## Unit Tests

All unit tests co-located with source (`*_test.go`). Run with `go test -race -coverprofile=coverage.out ./...` from `tools/factory/`.

**Note:** `-race` is mandatory for all test runs (CI and local). All tests must pass the Go race detector.

### 1. Config (`config/`)

**Covers:** T-F02

| Test | Input | Expected |
|------|-------|----------|
| `TestLoad_ValidConfig` | Well-formed `factory.yaml` with all fields | `*Config` returned, all fields populated correctly |
| `TestLoad_MinimalConfig` | YAML with only `version` and `models.default` | Config loaded with zero-value defaults for optional fields |
| `TestLoad_MissingVersion` | YAML without `version` field | Error: "version is required" |
| `TestLoad_UnknownVersion` | `version: "99"` | Error: "unsupported config version" |
| `TestLoad_InvalidYAML` | Malformed YAML (bad indentation) | Error from YAML parser |
| `TestLoad_MissingFile` | Non-existent path | Error: file not found |
| `TestLoad_InvalidModelID` | `default: "no-slash"` (missing provider prefix) | Error: "model ID must be provider/model format" |
| `TestReload_Unchanged` | Call Reload without modifying file | Same config returned, no re-parse (verify via log or counter) |
| `TestReload_Changed` | Modify file between Load and Reload | New config returned with updated values |
| `TestReload_MtimeCheck` | Touch file without content change | Re-parses (mtime changed), returns same config |
| `TestCurrent_Concurrent` | 100 goroutines calling Current() | No race condition (run with `-race`) |
| `TestReload_InvalidAfterValid` | Replace valid config with malformed YAML mid-pipeline | Old config retained, warning logged, no crash |
| `TestDefaultConfig` | Call `DefaultConfig()` | Returns valid YAML string that parses without error |
| `TestDefaultConfig_Parseable` | Parse `DefaultConfig()` output with `Load` | Config loads successfully with Anthropic as default provider |

### 2. Logger (`flog/`)

**Covers:** T-F03

| Test | Input | Expected |
|------|-------|----------|
| `TestNew_CreatesLogDir` | Non-existent log directory path | Directory created, logger returned |
| `TestNew_ExistingDir` | Existing log directory | Logger returned, no error |
| `TestNew_WritesJSON` | Log an info message | File contains valid JSON with `level`, `msg`, `time` fields |
| `TestNew_DateNamedFile` | Create logger | File named `YYYY-MM-DD.jsonl` matching current date |
| `TestWithPipeline` | Add pipeline context | Log entries include `pipeline`, `stage`, `work_order` attributes |
| `TestLogLevels` | Log at debug, info, warn, error with level set via `factory.yaml` `logging.level` | Only messages at or above configured level appear |

### 3. Git Engine (`gitops/`)

**Covers:** T-F04

All tests use `t.TempDir()` with `git init` to create a real git repo.

| Test | Input | Expected |
|------|-------|----------|
| `TestCreateBranch` | Branch name "test-branch", from "main" | Branch created, `git branch` lists it |
| `TestCheckout` | Existing branch name | HEAD moves to branch |
| `TestCheckout_NonExistent` | Non-existent branch | Error returned |
| `TestCurrentBranch` | After checkout to "test-branch" | Returns "test-branch" |
| `TestAdd` | List of file paths | Files staged (`git status` shows them) |
| `TestCommitWithTrailers` | Message + trailers map | Commit created, `git log --format=%(trailers)` shows trailers |
| `TestCommitWithTrailers_MultipleTrailers` | 4 trailers (Pipeline, Stage, WO, Model) | All 4 trailers present in correct `Key: Value` format |
| `TestCommitWithTrailers_ValueWithColon` | Trailer value containing `:` (e.g., `anthropic/claude-sonnet-4-6`) | Value preserved correctly |
| `TestCommitWithTrailers_ValueSanitized` | Trailer value containing newline `\n` | Newline stripped/escaped, no trailer injection |
| `TestRevert` | Hash of a commit | Revert commit created, original changes undone |
| `TestRevert_InvalidHash` | Non-existent hash | Error returned |
| `TestStatus_Clean` | Clean repo | `IsClean()` returns true, no modified/untracked files |
| `TestStatus_Modified` | Modify a tracked file | Reports modified file |
| `TestStatus_Untracked` | Add untracked file | Reports untracked file |
| `TestLog` | Repo with 5 commits | Returns 5 `CommitInfo` with hashes, messages, trailers |
| `TestLog_WithTrailers` | Commits with Factory-* trailers | Trailers parsed into `CommitInfo.Trailers` map |
| `TestDiff` | Two commits with different files | Returns list of changed file paths |
| `TestDiff_NoDifference` | Same ref for base and head | Returns empty list |
| `TestIsClean_True` | Clean working tree | Returns true |
| `TestIsClean_False` | Modified file in working tree | Returns false |
| `TestPush_LocalBareRemote` | Branch name, local bare repo as remote | Push succeeds, ref exists in bare repo (`git init --bare` as remote) |
| `TestCreatePR_ArgsOnly` | PROptions with title, body, base, head | Verifies `gh pr create` args are correctly constructed (shell-out to `gh`, real path tested in IT-F01) |

### 4. Model — Anthropic Provider (`model/`)

**Covers:** T-F05

All tests use `httptest.NewServer` to mock the Anthropic API.

| Test | Input | Expected |
|------|-------|----------|
| `TestAnthropic_Success` | Valid request, mock returns 200 | `Response` with Content, Model, token counts populated |
| `TestAnthropic_RequestMapping` | Request with system prompt + messages | HTTP body has correct Anthropic Messages API format (`system`, `messages`, `model`, `max_tokens`) |
| `TestAnthropic_Headers` | Any request | `x-api-key` and `anthropic-version` headers set correctly |
| `TestAnthropic_APIVersionConstant` | — | `AnthropicAPIVersion` constant equals "2023-06-01" |
| `TestAnthropic_429Retry` | Mock returns 429 then 200 | Retries with backoff, returns success on 2nd attempt |
| `TestAnthropic_429RetryAfter` | Mock returns 429 with `Retry-After: 2` | Waits at least 2 seconds before retry |
| `TestAnthropic_429MaxRetries` | Mock returns 429 on all 5 attempts | Returns error after 5 attempts |
| `TestAnthropic_5xxRetry` | Mock returns 500 then 200 | Retries, returns success |
| `TestAnthropic_400NoRetry` | Mock returns 400 | Returns error immediately, no retry |
| `TestAnthropic_ContextCancelled` | Cancel context during backoff wait | Returns context error promptly |
| `TestAnthropic_StopReason` | Mock returns `stop_reason: "end_turn"` | `Response.StopReason` is "end_turn" |
| `TestAnthropic_TokenCounts` | Mock returns input/output token counts | `Response.InputTokens` and `OutputTokens` match |

### 5. Model — Router (`model/`)

**Covers:** T-F06

| Test | Input | Expected |
|------|-------|----------|
| `TestNewRouter_Valid` | Config with Anthropic provider, default model | Router created successfully |
| `TestNewRouter_MissingProvider` | Default model references "openai" but no openai provider configured | Error: "provider 'openai' not configured" |
| `TestNewRouter_MissingAPIKey` | Anthropic provider configured but `ANTHROPIC_API_KEY` not set | Error: "env var ANTHROPIC_API_KEY not set" |
| `TestNewRouter_UnusedProviderMissingKey` | OpenAI provider listed but not referenced in any model ID | No error (lazy validation) |
| `TestComplete_Default` | Request with no stage/role overrides | Routes to default model |
| `TestComplete_StageOverride` | Config has `stages.refinery: "anthropic/claude-opus-4-6"`, request has `Stage: "refinery"` | Routes to claude-opus-4-6 |
| `TestComplete_RoleOverride` | Config has `roles.reviewer: "openai/gpt-4o"`, request has `Role: "reviewer"` | Routes to gpt-4o via OpenAI provider |
| `TestComplete_StageBeatsRole` | Both stage and role overrides configured | Stage override wins |
| `TestCompleteWith_Direct` | Explicit model ID | Routes directly, bypasses resolution |
| `TestComplete_ModelNamePassing` | Route to Anthropic with model "claude-sonnet-4-6" | Provider.Complete receives model="claude-sonnet-4-6" (no provider prefix) |
| `TestOpenAIProvider_Stub` | Call Complete | Returns "not configured" error |
| `TestGoogleProvider_Stub` | Call Complete | Returns "not configured" error |

### 6. Pipeline — Stage Enum (`pipeline/`)

**Covers:** T-F07

| Test | Input | Expected |
|------|-------|----------|
| `TestStage_String` | Each Stage constant | Returns lowercase name ("refinery", "foundry", etc.) |
| `TestStage_Next` | `StageRefinery` through `StageValidator` | Returns correct next stage |
| `TestStage_Next_Deployer` | `StageDeployer` | Returns error (no next stage) |
| `TestStage_RequiresGate_Defaults` | Default GateConfig | Refinery/Foundry/Planner/Deployer → true; Assembler/Validator → false |
| `TestStage_RequiresGate_Never` | GatePolicy with `human_approval: "never"` | Returns false |
| `TestStage_AllStages` | Iterate iota 0-5 | All 6 stages have valid String() and Next() (except Deployer.Next) |

### 7. Pipeline — Run State (`pipeline/`)

**Covers:** T-F08

| Test | Input | Expected |
|------|-------|----------|
| `TestNewRun` | Name "test-pipeline", input text | Run with 6 StageRecords (all `pending`), status `active`, branch `factory/test-pipeline` |
| `TestRun_SaveLoad` | Save to temp file, load back | All fields preserved (YAML round-trip) |
| `TestRun_SaveLoad_Timestamps` | Run with CreatedAt/UpdatedAt set | Times round-trip correctly (no precision loss) |
| `TestRun_SaveLoad_OptionalFields` | Run with PauseReason and Checkpoint set | Optional fields preserved |
| `TestRun_StatusTransition_Valid` | `active` → `waiting` | Succeeds |
| `TestRun_StatusTransition_Valid2` | `waiting` → `active` (after approve) | Succeeds |
| `TestRun_StatusTransition_Invalid` | `stopped` → `active` | Error: invalid transition |
| `TestWorkOrder_YAML` | WorkOrder with ID, description, files, deps | YAML marshal/unmarshal round-trip |

### 8. Pipeline — Controller (`pipeline/`)

**Covers:** T-F09

Tests use mock `gitops.Engine` and mock `stage.StageExecutor`.

| Test | Input | Expected |
|------|-------|----------|
| `TestController_Run_CreatesBranch` | Name "test", input "hello" | `Engine.CreateBranch("factory/test", "main")` called |
| `TestController_Run_InitRunYAML` | Valid run | `run.yaml` written to `.factory/pipelines/test/run.yaml` |
| `TestController_Run_ExecutesFirstStage` | Valid run | Refinery executor called |
| `TestController_Run_PausesAtGate` | After Refinery completes | Status is `waiting`, exit without error |
| `TestController_Approve_AdvancesStage` | Pipeline waiting at Refinery gate | Gate approved, Foundry executor called |
| `TestController_Approve_NotWaiting` | Pipeline in `active` status | Error: "pipeline is not waiting at a gate" |
| `TestController_Pause_WritesSentinel` | Active pipeline | `.pause` file created in pipeline dir |
| `TestController_Pause_UpdatesStatus` | Active pipeline | Status changes to `paused` |
| `TestController_Resume_RemovesSentinel` | Paused pipeline with `.pause` file | `.pause` file removed |
| `TestController_Resume_ContinuesFromCheckpoint` | Paused at Assembler stage | Resumes from Assembler, not from start |
| `TestController_Stop` | Active pipeline | Status set to `stopped` |
| `TestController_Stop_Permanent` | Stopped pipeline, try Resume | Error: cannot resume stopped pipeline |
| `TestController_SentinelPause` | Write `.pause` file during execution | Controller pauses after current stage completes |
| `TestController_SentinelStop` | Write `.stop` file during execution | Controller stops after current stage completes |
| `TestController_StageError` | Stage executor returns error | Pipeline auto-paused with error in PauseReason |
| `TestController_Status` | Pipeline at various states | Returns correct RunStatus |
| `TestController_DuplicateName` | Run with name that already exists | Error: "pipeline already exists" |
| `TestController_ConcurrentApproveAndPause` | Approve and Pause called concurrently on same pipeline | One wins, no crash or corruption (run with `-race`) |
| `TestController_ConcurrentSentinelCheck` | Sentinel file written while Controller checks between stages | Graceful handling, no race (run with `-race`) |

### 9. Stage Executors (`stage/`)

**Covers:** T-F10 through T-F15

#### Prompt Builder (T-F10)

| Test | Input | Expected |
|------|-------|----------|
| `TestBuildSystemPrefix` | Repo directory with files | Prefix includes factory rules and repo structure |
| `TestBuildSystemPrefix_Deterministic` | Same repo, called twice | Identical output both times |
| `TestBuildSystemPrefix_CapsTokens` | Repo with thousands of files | Output capped at reasonable token limit |

#### Refinery (T-F11)

| Test | Input | Expected |
|------|-------|----------|
| `TestRefinery_Execute` | Run with input text, mock model returns PRD | Artifact at `.factory/pipelines/<name>/prd.md` |
| `TestRefinery_Trailers` | Successful execution | Trailers include `Factory-Pipeline`, `Factory-Stage: refinery`, `Factory-Model` |
| `TestRefinery_ModelError` | Mock model returns error | Execute returns error, no artifact |
| `TestRefinery_SystemPrompt` | Check prompt sent to model | Contains system prefix + user input |

#### Foundry (T-F12)

| Test | Input | Expected |
|------|-------|----------|
| `TestFoundry_Execute` | Pipeline with existing `prd.md` | Artifact at `architecture.md` |
| `TestFoundry_ReadsPRD` | Successful execution | Prompt includes content of `prd.md` |
| `TestFoundry_MissingPRD` | No `prd.md` in pipeline dir | Error: "prd.md not found" |

#### Planner (T-F13)

| Test | Input | Expected |
|------|-------|----------|
| `TestPlanner_Execute` | Pipeline with existing `architecture.md` | Artifact at `tasks.md`, work orders parsed |
| `TestPlanner_WorkOrders` | Model returns YAML work orders | Parsed into `[]WorkOrder` with sequential IDs |
| `TestPlanner_Dependencies` | Work orders with deps | Dependencies reference valid WO IDs |
| `TestPlanner_MissingArchitecture` | No `architecture.md` | Error |

#### Validator (T-F14)

| Test | Input | Expected |
|------|-------|----------|
| `TestValidator_AllPass` | Code that passes all 4 layers (Layer 4 uses mock Router returning "compliant") | `validation-report.md` with all pass, no error |
| `TestValidator_LintFail` | Code with vet issues | Report includes lint errors, returns quality error |
| `TestValidator_TestFail` | Code with failing tests | Report includes test failures, returns quality error |
| `TestValidator_SpecFail` | Model says code doesn't match PRD | Report includes spec issues, returns quality error |
| `TestValidator_MissingTool` | `gosec` not on PATH | Layer 3 skipped with warning, other layers still run |
| `TestValidator_GoProject` | `.go` files in repo | Uses `go vet`, `go test`, `gosec` |
| `TestValidator_Report` | Any execution | Produces `validation-report.md` with per-layer results |

#### Deployer (T-F15)

| Test | Input | Expected |
|------|-------|----------|
| `TestDeployer_Execute` | Valid pipeline state | Calls `Engine.Push` then `Engine.CreatePR` |
| `TestDeployer_PROptions` | Pipeline "auth-flow" | PR title/body reference pipeline, base="main", head="factory/auth-flow" |
| `TestDeployer_PushError` | Engine.Push returns error | Execute returns error |
| `TestDeployer_PRError` | Engine.CreatePR returns error | Returns error, logs warning (push already succeeded) |
| `TestDeployer_NoModelCall` | Any execution | No calls to model.Router |

### 10. Orchestrator (`orchestrator/`)

**Covers:** T-F16, T-F17, T-F18

#### parseCodeBlocks (T-F16)

| Test | Input | Expected |
|------|-------|----------|
| `TestParseCodeBlocks_Valid` | Response with `` ```go:cmd/main.go `` blocks | `[]OutputFile` with correct Path, Content, Language |
| `TestParseCodeBlocks_Multiple` | 3 fenced code blocks | 3 OutputFiles |
| `TestParseCodeBlocks_Empty` | Response with no code blocks | Empty slice (caller treats as quality error) |
| `TestParseCodeBlocks_NoPath` | `` ```go `` (language but no path) | Block skipped, warning logged |
| `TestParseCodeBlocks_PathTraversal` | `` ```go:../../../etc/passwd `` | Block skipped, warning logged |
| `TestParseCodeBlocks_AbsolutePath` | `` ```go:/usr/bin/file.go `` | Block skipped, warning logged |
| `TestParseCodeBlocks_DotGitPath` | `` ```go:.git/hooks/pre-commit `` | Block skipped, warning logged |
| `TestParseCodeBlocks_DotFactoryPath` | `` ```yaml:.factory/factory.yaml `` | Block skipped, warning logged |
| `TestParseCodeBlocks_NullByte` | Path containing `\x00` | Block skipped, warning logged |
| `TestParseCodeBlocks_NoLanguage` | `` ``` `` (no info string) | Block skipped, warning logged |
| `TestParseCodeBlocks_MixedValid` | 2 valid blocks + 1 invalid | 2 OutputFiles, 1 warning |

#### Worker (T-F16)

| Test | Input | Expected |
|------|-------|----------|
| `TestWorker_Execute_Success` | Valid work order, model returns code blocks | Files written, lint+test pass, commit created with trailers |
| `TestWorker_Execute_Trailers` | Successful execution | Commit has `Factory-Pipeline`, `Factory-Stage: assembler`, `Factory-Work-Order`, `Factory-Model` |
| `TestWorker_Execute_PreCommitValidate` | Model output with valid code | `preCommitValidate` called before commit |
| `TestWorker_Execute_LintFail_Retry` | First attempt fails lint, second passes | Revert first attempt, retry with feedback, second commit succeeds |
| `TestWorker_Execute_MaxRetries` | All 3 attempts fail quality check | Returns error after `cfg.Quality.MaxRetries` attempts |
| `TestWorker_Execute_InfraError` | Model API returns 500 (after provider retries exhausted) | Returns infrastructure error (not quality error) |
| `TestWorker_Execute_EmptyParse` | Model returns text with no code blocks | Quality error, retry with "no code blocks found" feedback |
| `TestWorker_Execute_GitAdd` | Successful execution | `Engine.Add` called with correct file paths before `CommitWithTrailers` |

#### Coordinator (T-F17)

| Test | Input | Expected |
|------|-------|----------|
| `TestCoordinator_Sequential` | 3 work orders | All 3 executed in order (verify call sequence) |
| `TestCoordinator_QualityError` | WO-2 fails with quality error | Worker retries (mocked), Coordinator continues |
| `TestCoordinator_InfraError` | WO-2 fails with infra error | Pipeline auto-paused, WO-1 result preserved, WO-3 not started |
| `TestCoordinator_SentinelPause` | `.pause` file created after WO-1 | WO-2 not started, partial results returned |
| `TestCoordinator_SentinelStop` | `.stop` file created after WO-1 | WO-2 not started, partial results returned |
| `TestCoordinator_ConfigReload` | Config changed between WO-1 and WO-2 | `Loader.Reload()` called before WO-2 |
| `TestCoordinator_AllSucceed` | 3 work orders, all pass | Returns 3 WorkResults, no error |

#### Assembler (T-F18)

| Test | Input | Expected |
|------|-------|----------|
| `TestAssembler_Execute` | Run with parsed work orders | Delegates to `Coordinator.ExecuteWorkOrders` |
| `TestAssembler_SharedPrefix` | Successful execution | Shared prefix includes factory rules + pipeline context |
| `TestAssembler_CoordinatorError` | Coordinator returns error | Assembler returns error with context |

### 11. CLI (`cmd/`)

**Covers:** T-F19, T-F20, T-F21, T-F22

#### init (T-F19)

| Test | Input | Expected |
|------|-------|----------|
| `TestInit_CreatesStructure` | `factory init` in temp dir | `.factory/` with `factory.yaml`, `pipelines/`, `logs/`, `graph/` |
| `TestInit_FactoryYAMLValid` | After init | `factory.yaml` parseable by `config.Loader` |
| `TestInit_GitignoreUpdated` | After init | `.gitignore` contains `.factory/logs/`, `.factory/graph/`, `.factory/index.db` |
| `TestInit_GitignoreAppends` | Existing `.gitignore` with content | Appends without overwriting existing entries |
| `TestInit_AlreadyExists` | Run init twice | Second call returns error: "factory already initialized" |
| `TestInit_CustomPath` | `factory init --path /tmp/test` | `.factory/` created at specified path |
| `TestInit_PipelinesGitTracked` | After init | `.factory/pipelines/` NOT in `.gitignore` (intentionally tracked) |

#### run (T-F20)

| Test | Input | Expected |
|------|-------|----------|
| `TestRun_TextInput` | `factory run test --input "Build X"` | Controller.Run called with input="Build X" |
| `TestRun_FileInput` | `factory run test --input @spec.md` | Controller.Run called with file contents |
| `TestRun_FileInput_Missing` | `factory run test --input @nonexistent.md` | Error: file not found |
| `TestRun_NoFactory` | Run without `.factory/` dir | Error: "factory not initialized, run 'factory init'" |
| `TestRun_MissingAPIKey` | No `ANTHROPIC_API_KEY` set | Error from Router validation |
| `TestRun_MissingInput` | `factory run test` (no --input) | Error: "--input is required" |
| `TestRun_MissingName` | `factory run` (no pipeline name) | Error: "pipeline name is required" |
| `TestRun_FlagSet` | `factory run --help` | Prints run-specific usage |

#### approve/pause/resume/stop/status (T-F21)

| Test | Input | Expected |
|------|-------|----------|
| `TestApprove_WithName` | `factory approve test-pipeline` | `Controller.Approve("test-pipeline")` called |
| `TestApprove_NoName` | `factory approve` (single active pipeline) | Finds and approves the active pipeline |
| `TestApprove_NoName_Multiple` | `factory approve` (multiple active) | Error: "specify pipeline name" |
| `TestPause_WithName` | `factory pause test` | `Controller.Pause("test")` called |
| `TestResume_WithName` | `factory resume test` | `Controller.Resume("test")` called |
| `TestStop_WithName` | `factory stop test` | `Controller.Stop("test")` called |
| `TestStatus_WithName` | `factory status test` | Prints detailed status (stage, gate, commits) |
| `TestStatus_NoName` | `factory status` | Lists all pipelines with status |

#### main (T-F22)

| Test | Input | Expected |
|------|-------|----------|
| `TestMain_Build` | `go build -o factory .` | Compiles successfully |
| `TestMain_Help` | `factory --help` | Prints usage, lists all 7 commands |
| `TestMain_UnknownCommand` | `factory foobar` | Exits 1, prints "unknown command: foobar" |
| `TestMain_NoArgs` | `factory` | Exits 1, prints usage |

---

## Integration Tests

**Covers:** T-F23

Location: `tests/integration/factory_test.go`

All integration tests use `httptest.NewServer` as a mock model server returning canned responses per stage.

### IT-F01: Full Pipeline Lifecycle

1. `factory init` in temp dir → verify `.factory/` structure
2. `factory run hello --input "Build a hello world CLI"` →
   - Branch `factory/hello` created
   - `run.yaml` exists with status `waiting` (Refinery gate)
   - `.factory/pipelines/hello/prd.md` written
   - Commit has `Factory-Pipeline: hello` and `Factory-Stage: refinery` trailers
3. `factory approve hello` → advances to Foundry, pauses at Foundry gate
4. `factory approve hello` → advances to Planner, pauses at Planner gate
5. `factory approve hello` → advances to Assembler (no gate), runs through Assembler + Validator
6. Pipeline pauses at Deployer gate
7. `factory approve hello` → Deployer runs (push + PR skipped in test)
8. Pipeline status is `completed`

### IT-F02: Pause and Resume

1. Start pipeline, approve through Refinery gate
2. `factory pause hello` → verify status `paused`, `.pause` sentinel exists
3. `factory resume hello` → verify sentinel removed, pipeline continues from Foundry

### IT-F03: Stop Pipeline

1. Start pipeline
2. `factory stop hello` → verify status `stopped`
3. `factory resume hello` → error (cannot resume stopped pipeline)
4. `factory approve hello` → error (cannot approve stopped pipeline)

### IT-F04: Model Failure Recovery

1. Start pipeline with mock server that returns 500 on first Refinery call
2. Verify pipeline auto-pauses with error in `PauseReason`
3. `factory resume hello` → retries Refinery, succeeds on second attempt

### IT-F05: Quality Retry Loop

1. Start pipeline, approve through to Assembler
2. Mock model returns code that fails `preCommitValidate` on first attempt, passes on second
3. Verify: revert commit exists, retry commit exists, final state is clean

### IT-F06: Sentinel File Mid-Execution

1. Start pipeline, approve through to Assembler
2. Write `.pause` sentinel file while Coordinator is processing work orders
3. Verify: current work order completes, next work order not started, status is `paused`

### IT-F07: Config Hot-Reload

1. Start pipeline with `max_retries: 3`
2. Approve through to Assembler
3. Verify: WO-1 uses original config (`max_retries: 3`)
4. Change `factory.yaml` to `max_retries: 1` between WO-1 and WO-2
5. Verify: WO-2 uses new config (`max_retries: 1`)

### IT-F08: Status Command

1. Create multiple pipelines in various states (active, paused, stopped, completed)
2. `factory status` → lists all with correct statuses
3. `factory status hello` → shows detailed view with stage, commits, gate state

---

## Coverage Requirements

| Package | Target | Rationale |
|---------|--------|-----------|
| `config/` | 85% | Standard |
| `flog/` | 85% | Standard |
| `gitops/` | 90% | Critical infrastructure — git corruption = data loss |
| `model/` | 90% | Critical infrastructure — API calls, retry logic, routing |
| `pipeline/` | 85% | Standard |
| `stage/` | 85% | Standard |
| `orchestrator/` | 85% | Standard |
| `cmd/` | 85% | Standard |
| **Overall** | **85%+** | Matches repo-wide standard from CLAUDE.md |

---

## Security Tests

| Test | Concern | Verification |
|------|---------|-------------|
| API key not in logs | Secrets in plaintext | Grep all log output for API key pattern — must not appear |
| API key not in config | Secrets in git | `factory.yaml` stores env var **names**, not values |
| API key not in git trailers | Secrets in commits | Factory-* trailers never contain API key content |
| Path traversal in parseCodeBlocks | Arbitrary file write | `../` paths rejected, absolute paths rejected |
| Prompt injection in commit message | Malicious trailer injection | Trailer values sanitized (no newlines) |

---

## Manual Validation Checklist

**Covers:** T-F24

Run against real Anthropic API (not in CI):

- [ ] `export ANTHROPIC_API_KEY=...` and `export GITHUB_TOKEN=...`
- [ ] `factory init` in a clean test repo — `.factory/` structure created correctly
- [ ] `factory run hello --input "Build a Go CLI that prints hello world"` — pipeline starts, pauses at Refinery gate
- [ ] `factory status hello` — shows current stage and status
- [ ] `factory approve hello` — advances through each gate (Refinery → Foundry → Planner → Assembler/Validator → Deployer)
- [ ] Generated PRD (`prd.md`) is coherent and addresses the input
- [ ] Generated architecture (`architecture.md`) references the PRD
- [ ] Generated work orders have sequential IDs and valid dependencies
- [ ] Generated code compiles (`go build ./...`)
- [ ] Generated tests pass (`go test ./...`)
- [ ] Git branch `factory/hello` exists with multiple commits
- [ ] All factory commits have `Factory-Pipeline`, `Factory-Stage`, `Factory-Model` trailers
- [ ] PR created on GitHub with meaningful title and body
- [ ] `.factory/logs/` contains structured JSON log entries
- [ ] Log entries include pipeline/stage context attributes
- [ ] No API keys or secrets appear in logs or git history
- [ ] `factory pause hello` + `factory resume hello` works mid-pipeline
- [ ] `factory stop hello` permanently halts the pipeline
- [ ] Pipeline completes end-to-end without crashes or hangs
- [ ] **Failure mode:** Revoke/unset API key mid-pipeline → graceful pause with clear error message
- [ ] **Failure mode:** Kill process (`Ctrl+C`) mid-stage → `factory resume` recovers from checkpoint
- [ ] **Failure mode:** Run `factory run` in repo with uncommitted changes → clear error or warning

---

## Task Coverage Matrix

| Task | Unit Tests | Integration Tests | Manual |
|------|-----------|-------------------|--------|
| T-F01 | `TestMain_Build` | — | — |
| T-F02 | Config section (13 tests) | IT-F07 | — |
| T-F03 | Logger section (6 tests) | IT-F01 | Checklist: logs |
| T-F04 | Git Engine section (19 tests) | IT-F01 | Checklist: branch/commits/trailers |
| T-F05 | Anthropic Provider section (12 tests) | IT-F04 | Checklist: real API |
| T-F06 | Router section (12 tests) | IT-F01 | — |
| T-F07 | Stage Enum section (6 tests) | IT-F01 | — |
| T-F08 | Run State section (8 tests) | IT-F01 | — |
| T-F09 | Controller section (17 tests) | IT-F01..IT-F08 | Checklist: pause/resume/stop |
| T-F10 | Prompt Builder section (3 tests) | IT-F01 | — |
| T-F11 | Refinery section (4 tests) | IT-F01 | Checklist: PRD quality |
| T-F12 | Foundry section (3 tests) | IT-F01 | Checklist: architecture quality |
| T-F13 | Planner section (4 tests) | IT-F01 | Checklist: work orders |
| T-F14 | Validator section (7 tests) | IT-F05 | Checklist: code compiles/tests pass |
| T-F15 | Deployer section (5 tests) | IT-F01 | Checklist: PR created |
| T-F16 | Worker + parseCodeBlocks (16 tests) | IT-F05, IT-F06 | — |
| T-F17 | Coordinator section (7 tests) | IT-F05, IT-F06, IT-F07 | — |
| T-F18 | Assembler section (3 tests) | IT-F01 | — |
| T-F19 | init section (7 tests) | IT-F01 | Checklist: init |
| T-F20 | run section (8 tests) | IT-F01 | Checklist: run |
| T-F21 | approve/pause/resume/stop/status (8 tests) | IT-F02, IT-F03, IT-F08 | Checklist: lifecycle |
| T-F22 | main section (4 tests) | IT-F01 | — |
| T-F23 | — | IT-F01..IT-F08 | — |
| T-F24 | — | — | Full checklist |
