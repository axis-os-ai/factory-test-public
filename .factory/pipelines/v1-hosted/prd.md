# Factory v1.0 — Hosted Multi-User Service with Temporal

## Overview

Factory v1.0 evolves from a single-user CLI tool to a hosted multi-user service. The orchestration layer migrates from file-backed state (FileStore) to Temporal for durable workflow execution. The CLI remains the primary interface but connects to a Factory server instead of executing pipelines locally.

**Key shift:** v0.0 runs everything in-process on the developer's machine. v1.0 runs pipeline orchestration on a server, model calls on Temporal workers, and git operations on worker nodes with repo access. The CLI becomes a thin client.

**Pipeline flow (v1.0):**
```
Refinery → Foundry → Planner → Assembler → Validator → Deployer → PR Feedback Loop
                                    |            |                        |
                                    |            |                   +---------+
                              [per-WO:           |                   | monitor |
                               Critic            |                   | PR for  |
                               → Reviewer        |                   | comments|
                               → lint+test       |                   | + CI    |
                               → fix loop]       |                   |         |
                              [after all WOs:    |                   +---------+
                               integration       |                        |
                               test harness      |              +--------+--------+
                               → fix loop]       |              |        |        |
                                                 |          ci_fail  code_rev  design
                                                 |              |        |        |
                                                 |           Fixer  Assembler  Foundry/
                                                 |                   rework   Planner
                                                 |                               |
                                                 +---------- re-enter pipeline --+
```

## Architecture Modes

| Mode | Orchestration | State | Git | Who it's for |
|------|--------------|-------|-----|--------------|
| **Local** (v0.0, preserved) | In-process Controller | FileStore (run.yaml) | Local repo | Solo developer, zero deps |
| **Hosted** (v1.0, new) | Temporal workflows | Temporal persistence | Worker clones | Teams, CI/CD, multi-user |

Both modes use the same `factory.yaml` config, same stage executors, same model providers. The difference is where orchestration runs.

---

## Functional Requirements

### FR-H1: Temporal Workflow Engine

The pipeline lifecycle migrates from the Controller's `executeFrom()` loop to Temporal workflows.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H1.1 | **Pipeline workflow:** Each `factory run <name>` creates a Temporal workflow. The workflow executes stages sequentially (same as v0.0 `executeFrom()`), handles gates, retries, and state transitions. Workflow ID = pipeline name. | P0 |
| FR-H1.2 | **Stage activities:** Each stage execution (Refinery, Foundry, Planner, Assembler, Validator, Deployer, Triager) is a Temporal activity. Activities are idempotent — re-execution on the same input produces the same output (or skips via `HasCommitForStage`). | P0 |
| FR-H1.3 | **Work order child workflows:** The Assembler stage spawns a child workflow per work order. Child workflows execute on worker task queues, enabling parallel execution when multiple workers are available. | P0 |
| FR-H1.4 | **Heartbeat via Temporal:** Replace `StateStore.RecordHeartbeat()` with Temporal activity heartbeats. Temporal's built-in timeout detection replaces `DetectStale()`. | P0 |
| FR-H1.5 | **Transient retry via Temporal:** Replace `executeWithTransientRetry()` with Temporal's retry policy. Configure per-activity retry with backoff matching current behavior (linear 2s * attempt, budget from config). `model.NetworkError` triggers activity retry automatically. | P0 |
| FR-H1.6 | **Gate signals:** Replace sentinel file IPC (`.pause`/`.stop`) with Temporal signals. `factory approve <name>` sends an "approve" signal to the workflow. `factory pause <name>` sends a "pause" signal. `factory stop <name>` cancels the workflow. | P0 |
| FR-H1.7 | **Status queries:** Replace `factory status` file scanning with Temporal queries. The workflow exposes its current state (stage, status, last activity) via a query handler. `factory status` calls the query. | P0 |
| FR-H1.8 | **Resume = Temporal retry:** `factory resume <name>` signals the paused/errored workflow to continue. If the workflow failed, it retries the failed activity. No separate Resume code path. | P1 |
| FR-H1.9 | **Workflow versioning:** Use Temporal's workflow versioning for schema evolution. When the pipeline stages change (e.g., adding a new stage), old workflows continue on the old version, new workflows use the new version. | P1 |
| FR-H1.10 | **Survive server restarts:** Pipeline state is durable across server restarts, crashes, deploys, and scaling events. Temporal persists every workflow state transition to its database. When a worker dies mid-activity, Temporal detects the heartbeat timeout and reassigns the activity to another available worker. The activity re-executes from the start, but idempotency guards (`HasCommitForStage`, `CompletedWorkOrders`) skip already-completed work. Pipelines never require manual intervention to recover from infrastructure failures. | P0 |
| FR-H1.11 | **Heartbeat during model calls:** Stage activities call `activity.RecordHeartbeat()` periodically during long-running model API calls (SSE streaming can run 5+ minutes for large generations). This prevents Temporal from treating a live activity as stuck. Heartbeat interval: every 30 seconds. Heartbeat timeout per stage: configurable via `DefaultStageTimeouts()`, default 10 minutes for assembler, 5 minutes for others. | P0 |
| FR-H1.12 | **Zero-loss deploy:** Server deployments use rolling restarts. Temporal's graceful shutdown drains in-flight activities (current stage completes), then the worker deregisters. New workers pick up queued work. Combined with activity idempotency, this guarantees zero pipeline loss during deploys. No maintenance windows needed. | P0 |

### FR-H2: Factory Server

A long-running Go process that hosts Temporal workers and exposes an API for the CLI.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H2.1 | **Server binary:** `factory server` starts the Factory server. Connects to Temporal (address from config or env). Registers workflow and activity workers. Serves HTTP API for CLI. | P0 |
| FR-H2.2 | **Worker registration:** Server registers workers for: pipeline workflows, stage activities, work order child workflows. Worker count configurable via `pipeline.worker_count`. | P0 |
| FR-H2.3 | **Task queues:** Two task queues: `factory-pipeline` (workflow + stage activities) and `factory-assembler` (work order child workflows). Separate queues enable independent scaling of design stages vs. code generation. | P0 |
| FR-H2.4 | **Git worker nodes:** Each worker needs repo access. Workers clone the repo on startup, pull before each activity. Workers operate on isolated branches (existing `factory/<name>` convention). Workers use git worktrees for parallel work orders within the same pipeline. | P0 |
| FR-H2.5 | **Config hot-reload:** Server watches `factory.yaml` for changes (same as v0.0 `config.Loader`). Config changes take effect at the next stage boundary (same as v0.0 inter-stage reload). | P1 |
| FR-H2.6 | **Health endpoint:** `GET /health` returns server status, Temporal connection state, active worker count, queue depths. | P0 |
| FR-H2.7 | **Graceful shutdown:** `SIGTERM` drains in-flight activities (waits for current stage to complete), then shuts down. No work is lost — Temporal will reassign timed-out activities to other workers. | P0 |

### FR-H3: Multi-User / Multi-Tenant

Multiple users can run pipelines concurrently on the same Factory server.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H3.1 | **User identity:** Each pipeline run is associated with a user ID. The CLI authenticates to the server (API key or OAuth token). Pipeline names are scoped per-user to avoid collisions. | P0 |
| FR-H3.2 | **Concurrent pipelines:** Multiple pipelines execute concurrently. Temporal handles scheduling, resource management, and isolation. No shared mutable state between pipelines (each has its own git branch). | P0 |
| FR-H3.3 | **Per-user rate limits:** Server enforces per-user limits on concurrent pipelines and model API calls. Prevents one user from starving others. Configurable in server config. | P1 |
| FR-H3.4 | **Namespace isolation:** Each organization gets a Temporal namespace. Pipelines within a namespace share workers and config. Cross-namespace access is forbidden. | P1 |
| FR-H3.5 | **Audit trail:** Every pipeline action (start, approve, pause, stop, stage completion) is logged with user ID, timestamp, and action. Temporal's event history provides this automatically. | P1 |

### FR-H4: CLI as Thin Client

The CLI connects to the Factory server instead of executing locally.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H4.1 | **Server discovery:** CLI reads server address from `factory.yaml` (`server.address`) or `FACTORY_SERVER` env var. If neither is set, CLI operates in local mode (v0.0 behavior, preserved). | P0 |
| FR-H4.2 | **API client:** CLI commands (`run`, `status`, `approve`, `pause`, `stop`, `resume`, `bug`) send HTTP requests to the server API. Server translates to Temporal workflow operations. | P0 |
| FR-H4.3 | **Streaming output:** `factory run` streams stage progress to the terminal via SSE. User sees real-time stage transitions, model output tokens, and completion status. | P1 |
| FR-H4.4 | **Local mode preserved:** When no server is configured, CLI operates exactly as v0.0 — in-process Controller, FileStore, local git. Zero behavior change for existing users. | P0 |
| FR-H4.5 | **Auth flow:** `factory login` authenticates to the server and stores credentials in `~/.factory/credentials`. Subsequent commands use the stored token. | P0 |

### FR-H5: Per-Work-Order Quality Gates

Each work order passes through three validation layers before commit: same-family Critic review (existing), cross-family adversarial review (new), and incremental lint+test validation (new). This catches issues at the smallest possible scope — fixing one WO is cheaper than fixing 25.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H5.1 | **Critic review (same family):** After the model generates code for a WO, the Critic reviews it (existing v0.0 behavior). Same model family, fast, catches obvious issues (missing error handling, wrong patterns). Rejection triggers generator retry with feedback. | P0 |
| FR-H5.2 | **Cross-family adversarial review:** After the Critic approves, the WO output is reviewed by a cross-family model (e.g., GPT-4o reviews Opus-generated code). The StageReviewer evaluates: correctness, spec compliance, edge cases, security. Rejection triggers generator retry with the cross-family feedback. Uses `roles.reviewer` model routing. | P0 |
| FR-H5.3 | **Incremental lint+test:** After adversarial review passes, run Layer 1 (static analysis / lint) and Layer 2 (unit tests) in the target directory. No model call — fast, deterministic checks only. If either fails, the WO enters the fix loop immediately (Fixer re-generates that single WO with the lint/test output as feedback). | P0 |
| FR-H5.4 | **Three-gate commit flow:** A WO is only committed after all three gates pass: Critic → StageReviewer → lint+test. This is the per-WO quality bar. | P0 |
| FR-H5.5 | **Fail-fast budget:** If a single work order fails any of the three gates more than `max_retries` times, the assembler stage pauses and surfaces the error. The remaining WOs are not executed — no point generating more code on a broken foundation. | P0 |
| FR-H5.6 | **Skip for passing WOs:** If all three gates pass, the WO is committed and the assembler moves to the next WO. No delay for passing work orders. | P0 |
| FR-H5.7 | **Per-WO review configurable:** `quality.critic_enabled`, `quality.reviewer_enabled`, `quality.incremental_validation` control the three gates independently. All default to true. Disabling any gate skips it in the per-WO flow. | P1 |

### FR-H6: Integration Validation

After all work orders complete, a full integration validation runs the complete test harness — builds, integration tests, E2E tests, and cross-service checks.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H6.1 | **Full test harness:** After the assembler stage completes all WOs (and per-WO validation passes), run the full validator with all 4 layers + an integration test suite. This catches cross-WO issues that per-WO validation misses (e.g., import cycles, interface mismatches, integration test failures). | P0 |
| FR-H6.2 | **Integration test command:** `quality.integration_test_cmd` in `factory.yaml` specifies the full integration test command (e.g., `make test-integration` or `docker compose run tests`). Runs in addition to Layer 2 unit tests, not instead of. | P0 |
| FR-H6.3 | **Build verification:** Before running integration tests, verify the project builds cleanly (`go build ./...`, `npm run build`, etc.). Build failure skips integration tests and enters the fix loop. | P0 |
| FR-H6.4 | **Fix loop for integration failures:** If integration validation fails, the Fixer receives the full validation report (not just a single WO's failure). It can modify files across multiple WOs to fix cross-cutting issues. The integration validator re-runs after each fix attempt. | P0 |
| FR-H6.5 | **CI parity:** The integration test command should match what CI runs. This ensures the PR created by the deployer will pass CI on first push. | P1 |

### FR-H7: PR Feedback Loop

The deployer monitors the PR for review comments and CI results, routing feedback back to the appropriate pipeline stage for automated remediation.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H7.1 | **PR monitoring:** After the deployer creates the PR, the pipeline enters a "review" state instead of completing. The deployer watches for: CI check results, review comments, review approvals/rejections, and PR merge. Implemented as a Temporal activity that polls the GitHub API (or receives webhooks in hosted mode). | P0 |
| FR-H7.2 | **CI failure routing:** If a CI check fails on the PR, the deployer extracts the failure output and routes it to the Fixer. The Fixer generates a fix, commits it to the branch, and the PR is updated. CI re-runs automatically. | P0 |
| FR-H7.3 | **Code review comment routing:** When a reviewer leaves comments on specific lines or files, the deployer collects all comments and routes them to the Assembler. The affected work orders are re-executed with the review feedback injected as context. New commits are pushed to the PR branch. | P0 |
| FR-H7.4 | **Design-level feedback routing:** If a reviewer's comment indicates a design-level concern (e.g., "this should use a different pattern", "the API shape is wrong"), the deployer routes back to Foundry or Planner. The design stage re-runs with the feedback, producing updated architecture/tasks, and the pipeline re-executes downstream stages. This is the most expensive path — used only when review feedback is architectural. | P1 |
| FR-H7.5 | **Feedback classification:** The deployer uses a model call to classify each review comment as: `code_fix` (route to Fixer/Assembler), `design_change` (route to Foundry/Planner), `nit` (auto-resolve or ignore), `question` (generate a reply comment), or `approval` (no action). Classification prevents over-reaction to minor comments. | P0 |
| FR-H7.6 | **PR approval = pipeline complete:** When the PR receives the required approvals (configurable: 1 or 2 reviewers) and all CI checks pass, the pipeline transitions to "completed". Optionally auto-merge if configured (`deployer.auto_merge: true`). | P0 |
| FR-H7.7 | **Feedback loop budget:** Maximum number of feedback iterations before the pipeline pauses and requests human intervention. Default: 3. Prevents infinite loops where the model can't satisfy a reviewer. Configurable via `quality.max_pr_feedback_iterations`. | P0 |
| FR-H7.8 | **Review reply generation:** For comments classified as `question`, the deployer generates a reply comment explaining the design decision, referencing the PRD or architecture doc. Posted as a PR comment attributed to Factory. | P1 |
| FR-H7.9 | **Comment threading:** Replies and fixes are threaded to the original review comment. Reviewers see "Fixed in commit abc123" or the generated answer directly on their comment. | P1 |

### FR-H8: Cross-Pipeline Coordination

When multiple pipelines run concurrently against the same repo, they can conflict — modifying the same files, depending on each other's unmerged code, or producing incompatible changes. The coordinator detects and manages these interactions.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H8.1 | **File overlap detection:** Before the assembler starts, the coordinator scans work orders across all active pipelines for file path overlap. If pipeline B's WOs target files that pipeline A is actively modifying (uncommitted or unmerged), pipeline B is flagged with a conflict warning. The user chooses: proceed (risk merge conflict), wait (block until A merges), or rebase (incorporate A's changes before generating). | P0 |
| FR-H8.2 | **Dependency declaration:** Pipelines can declare explicit dependencies on other pipelines via `factory run <name> --after <other>`. The dependent pipeline blocks at assembler until the upstream pipeline's PR merges. Temporal implements this as a signal — the upstream deployer signals the downstream workflow on merge. | P0 |
| FR-H8.3 | **Automatic rebase on conflict:** When a pipeline's PR has merge conflicts with main (because another pipeline merged first), the deployer automatically rebases the branch, re-runs the validator, and force-pushes. If rebase produces code conflicts that can't be resolved by git, the Fixer is invoked with the conflict markers as input. | P0 |
| FR-H8.4 | **Merge queue:** When multiple pipelines are ready to merge simultaneously, they enter a merge queue. Pipelines merge one at a time in priority order (configurable: FIFO, dependency-first, or manual priority). After each merge, subsequent pipelines in the queue rebase and re-validate before merging. Prevents broken main. | P0 |
| FR-H8.5 | **Shared file lock (advisory):** Files listed in `factory.yaml` under `coordination.protected_files` (e.g., `go.sum`, `package-lock.json`, `schema.sql`) trigger automatic sequencing — only one pipeline modifies these files at a time. Other pipelines wait. This is advisory, not enforced at git level. | P1 |
| FR-H8.6 | **Cross-pipeline context injection:** When pipeline B starts and pipeline A is in-flight touching related code, the Planner and Assembler for pipeline B receive A's PRD and architecture as additional context. This helps B generate code that's compatible with A's changes even before A merges. | P1 |
| FR-H8.7 | **Conflict dashboard:** The web dashboard shows a dependency graph of active pipelines. Edges indicate file overlaps, explicit dependencies, or merge queue ordering. Red edges = active conflict. Yellow = potential overlap. Green = independent. | P1 |
| FR-H8.8 | **Stale branch cleanup:** When a pipeline completes (PR merged or stopped), its branch is deleted. Orphaned branches from failed pipelines older than a configurable threshold (default: 7 days) are auto-deleted with a warning log. | P1 |

### FR-H9: Web Dashboard

Browser-based UI for pipeline visibility and gate approvals.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H9.1 | **Pipeline list:** Dashboard shows all pipelines for the authenticated user/org. Columns: name, status, current stage, created, last activity. Filterable by status. | P1 |
| FR-H9.2 | **Pipeline detail:** Click a pipeline to see stage-by-stage progress, artifacts (PRD, architecture, tasks, validation report), git commits, and model usage. | P1 |
| FR-H9.3 | **Gate approval UI:** When a pipeline is waiting at a gate, the dashboard shows the stage output with an Approve/Reject button. Sends a Temporal signal on click. | P1 |
| FR-H9.4 | **Real-time updates:** Dashboard uses WebSocket/SSE for live pipeline status. No polling. | P1 |
| FR-H9.5 | **Artifact viewer:** PRD, architecture, tasks, validation report rendered as Markdown in the browser. Side-by-side diff view for spec changes across pipeline runs. | P2 |

### FR-H10: Deployment

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H10.1 | **Temporal dependency:** Factory server requires a running Temporal cluster (self-hosted or Temporal Cloud). Server config specifies Temporal address, namespace, and TLS settings. | P0 |
| FR-H10.2 | **Docker Compose for local dev:** `docker compose up` starts Factory server + Temporal dev server + Postgres. Zero-friction local development and testing of hosted mode. | P0 |
| FR-H10.3 | **AWS deployment:** CloudFormation template for production: ECS Fargate (Factory server workers), Temporal Cloud (or self-hosted on ECS), ALB, and RDS Postgres (Temporal persistence). | P1 |
| FR-H10.4 | **Secrets management:** Model API keys (Anthropic, OpenAI, Google) stored in SSM Parameter Store or Secrets Manager. Server reads at startup. Never in `factory.yaml` or env vars on workers. | P0 |

---

## Temporal Mapping

The mapping from PR #6's Appendix I, now as the actual implementation target:

| Factory Concept | Temporal Primitive | Notes |
|----------------|-------------------|-------|
| Pipeline run | **Workflow** | Workflow ID = `{namespace}/{pipeline-name}`. Workflow type = `PipelineWorkflow` (feature) or `BugPipelineWorkflow` (bug). |
| Stage execution | **Activity** | Activity type = stage name (e.g., `refinery`, `assembler`). Retry policy per activity. Heartbeat timeout = stage timeout from `DefaultStageTimeouts()`. |
| Work order | **Child Workflow** | Child workflow ID = `{pipeline-name}/{work-order-id}`. Enables per-WO retry, parallel execution, and independent visibility. |
| Gate (human approval) | **Signal** | Workflow blocks on `awaitApproval` signal. Signal carries approver ID and optional comment. |
| Pause/Stop | **Signal / Cancel** | Pause = signal (workflow can resume). Stop = cancel (terminal). |
| Status query | **Query** | Query handler returns current stage, status, progress percentage, last error. |
| Heartbeat | **Activity heartbeat** | Activities call `activity.RecordHeartbeat()` during long model calls. Temporal detects stuck activities via heartbeat timeout. |
| Transient retry | **Retry policy** | `RetryPolicy{InitialInterval: 2s, BackoffCoefficient: 1.0, MaximumAttempts: budget+1, NonRetryableErrorTypes: ["QualityError", "ConfigError"]}` |
| Fix loop | **Activity retry with feedback** | Validator failure → Fixer activity → Validator activity. Modeled as a loop within the workflow, not Temporal retry. |
| Per-WO quality gates | **Activities after each child WO** | Three gates: Critic (in child WO), cross-family StageReviewer (activity), lint+test (activity). All must pass before commit. |
| Integration validation | **Activity after assembler** | Full test harness (build + integration + E2E) as a heavyweight activity after all WOs complete. |
| PR feedback loop | **Long-running activity / signal** | Deployer watches PR via polling activity. Review comments → signal back to workflow → re-enter at appropriate stage. |
| Cross-pipeline coordination | **Signals between workflows** | Upstream deployer signals downstream workflow on merge. Merge queue implemented as a Temporal workflow that sequences merges. File overlap detection via query on active workflows. |
| Sentinel IPC | **Eliminated** | Signals replace `.pause`/`.stop` files. No filesystem polling. |
| FileStore | **Eliminated in hosted mode** | Temporal persistence replaces all state management. Workflow state is the source of truth. |
| Config hot-reload | **Preserved** | Workflow reads fresh config at each stage boundary via a local activity. |

---

## Workflow Pseudocode

```go
// PipelineWorkflow orchestrates the full pipeline lifecycle.
func PipelineWorkflow(ctx workflow.Context, input PipelineInput) error {
    stages := pipeline.StagesForType(input.Type)

    for _, stage := range stages {
        // Hot-reload config
        cfg := loadConfig(ctx)

        // Check for pause/stop signals
        if paused := checkPauseSignal(ctx); paused {
            workflow.GetSignalChannel(ctx, "resume").Receive(ctx, nil)
        }

        // Execute stage as activity
        var result StageResult
        actOpts := workflow.ActivityOptions{
            TaskQueue:           taskQueueForStage(stage),
            StartToCloseTimeout: stageTimeout(stage),
            HeartbeatTimeout:    heartbeatTimeout(stage),
            RetryPolicy:         retryPolicyForStage(stage, cfg),
        }

        if stage == "assembler" {
            // Assembler: execute work orders as child workflows
            // with incremental validation after each WO
            result, err = executeAssemblerWithIncrementalValidation(ctx, input, cfg)
        } else {
            err = workflow.ExecuteActivity(
                workflow.WithActivityOptions(ctx, actOpts),
                stage.String(),
                StageInput{Run: input, Config: cfg},
            ).Get(ctx, &result)
        }

        if err != nil {
            // Fix loop for validator failures
            if stage == "validator" && cfg.Quality.FixerEnabled {
                result, err = runFixLoop(ctx, input, cfg, result)
            }
            if err != nil {
                return err
            }
        }

        // Post-assembler: TestWriter + E2ETestWriter + integration validation
        if stage == "assembler" {
            runTestWriters(ctx, input, cfg, result)

            // Full integration validation (FR-H6)
            if cfg.Quality.IntegrationTestCmd != "" {
                err := runIntegrationValidation(ctx, input, cfg)
                if err != nil {
                    // Integration fix loop: Fixer sees full report
                    err = runIntegrationFixLoop(ctx, input, cfg, err)
                    if err != nil {
                        return err
                    }
                }
            }
        }

        // Post-deployer: PR feedback loop (FR-H7)
        if stage == "deployer" {
            err := runPRFeedbackLoop(ctx, input, cfg)
            if err != nil {
                return err
            }
            // Pipeline completes when PR is approved + merged
            return nil
        }

        // Gate check
        if stage.RequiresGate(cfg.Gates) {
            var approval GateApproval
            workflow.GetSignalChannel(ctx, "approve").Receive(ctx, &approval)
        }
    }

    return nil
}

// executeAssemblerWithQualityGates runs each work order as a child workflow
// with three quality gates per WO: Critic → StageReviewer → lint+test (FR-H5).
func executeAssemblerWithQualityGates(
    ctx workflow.Context, input PipelineInput, cfg *config.Config,
) (StageResult, error) {
    orders := extractWorkOrders(input)
    var results []WorkResult

    for _, order := range orders {
        // Execute WO as child workflow
        // The child workflow includes Gate 1 (Critic) internally —
        // same as v0.0 generator-critic loop
        var woResult WorkResult
        err := workflow.ExecuteChildWorkflow(ctx, WorkOrderWorkflow, order).Get(ctx, &woResult)
        if err != nil {
            return StageResult{}, err
        }

        // Gate 2: Cross-family adversarial review (FR-H5.2)
        if cfg.Quality.ReviewerEnabled {
            err := runCrossFamilyReview(ctx, input, cfg, order, woResult)
            if err != nil {
                // Rejection: re-execute WO with cross-family feedback
                err = runWORetryWithFeedback(ctx, input, cfg, order, err)
                if err != nil {
                    return StageResult{}, fmt.Errorf(
                        "WO %s failed adversarial review: %w", order.ID, err)
                }
            }
        }

        // Gate 3: Incremental lint + test (FR-H5.3)
        if cfg.Quality.IncrementalValidation {
            err := runIncrementalValidation(ctx, input, cfg)
            if err != nil {
                // Fix this single WO with lint/test output as feedback
                err = runWOFixLoop(ctx, input, cfg, order, err)
                if err != nil {
                    return StageResult{}, fmt.Errorf(
                        "WO %s failed incremental validation: %w", order.ID, err)
                }
            }
        }

        results = append(results, woResult)
    }

    return buildAssemblerResult(results), nil
}

// runPRFeedbackLoop monitors the PR for review comments and CI results,
// routing feedback back to the appropriate pipeline stage (FR-H7).
func runPRFeedbackLoop(
    ctx workflow.Context, input PipelineInput, cfg *config.Config,
) error {
    maxIterations := cfg.Quality.MaxPRFeedbackIterations
    if maxIterations == 0 {
        maxIterations = 3
    }

    for iteration := 0; iteration < maxIterations; iteration++ {
        // Poll PR for new events (comments, CI results, approvals)
        var feedback PRFeedback
        err := workflow.ExecuteActivity(ctx, "poll_pr_feedback", input).Get(ctx, &feedback)
        if err != nil {
            return err
        }

        switch feedback.Type {
        case "approved":
            // PR approved — pipeline complete
            if cfg.Deployer.AutoMerge {
                workflow.ExecuteActivity(ctx, "merge_pr", input).Get(ctx, nil)
            }
            return nil

        case "ci_failure":
            // Route to Fixer
            workflow.ExecuteActivity(ctx, "fixer", FixerInput{
                Run: input, Feedback: feedback.Details,
            }).Get(ctx, nil)

        case "code_review":
            // Route to Assembler (re-execute affected WOs with feedback)
            workflow.ExecuteActivity(ctx, "assembler_rework", AssemblerReworkInput{
                Run: input, Comments: feedback.Comments,
            }).Get(ctx, nil)

        case "design_change":
            // Route back to Foundry or Planner — expensive path
            reEntryStage := feedback.TargetStage // "foundry" or "planner"
            return reRunFromStage(ctx, input, cfg, reEntryStage)

        case "question":
            // Generate and post a reply comment
            workflow.ExecuteActivity(ctx, "reply_to_comment", feedback).Get(ctx, nil)

        case "nit":
            // Auto-resolve or ignore
            continue
        }
    }

    // Budget exhausted — pause for human intervention
    workflow.GetSignalChannel(ctx, "resume").Receive(ctx, nil)
    return nil
}
```

---

## Server API

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/v1/pipelines` | Start a new pipeline (triggers Temporal workflow) |
| `GET` | `/api/v1/pipelines` | List pipelines for authenticated user |
| `GET` | `/api/v1/pipelines/{name}` | Get pipeline status (Temporal query) |
| `POST` | `/api/v1/pipelines/{name}/approve` | Approve gate (Temporal signal) |
| `POST` | `/api/v1/pipelines/{name}/pause` | Pause pipeline (Temporal signal) |
| `POST` | `/api/v1/pipelines/{name}/resume` | Resume pipeline (Temporal signal) |
| `DELETE` | `/api/v1/pipelines/{name}` | Stop/cancel pipeline (Temporal cancel) |
| `GET` | `/api/v1/pipelines/{name}/artifacts/{stage}` | Download stage artifacts |
| `GET` | `/api/v1/pipelines/{name}/logs` | Stream pipeline logs (SSE) |
| `GET` | `/health` | Server health check |
| `POST` | `/api/v1/auth/login` | Authenticate, return token |

---

## Config Changes

```yaml
# factory.yaml additions for v1.0
version: "2"

server:
  address: "https://factory.example.com"  # empty = local mode
  temporal:
    address: "temporal.example.com:7233"
    namespace: "factory-prod"
    tls:
      cert_file: "/etc/factory/tls/cert.pem"
      key_file: "/etc/factory/tls/key.pem"
  auth:
    provider: "oauth2"                     # or "api_key"
    issuer: "https://auth.example.com"

  # Per-user limits
  limits:
    max_concurrent_pipelines: 5
    max_model_calls_per_minute: 60

quality:
  incremental_validation: true             # lint+test after each WO (FR-H5)
  integration_test_cmd: "make test-integration"  # full harness after assembler (FR-H6)
  max_pr_feedback_iterations: 3            # PR feedback loop budget (FR-H7)

deployer:
  auto_merge: false                        # auto-merge PR on approval (FR-H7.6)
  monitor_pr: true                         # enable PR feedback loop (FR-H7.1)

coordination:
  protected_files:                         # advisory locks — one pipeline at a time (FR-H8.5)
    - "go.sum"
    - "package-lock.json"
  merge_queue: fifo                        # fifo | dependency-first | manual (FR-H8.4)
  stale_branch_days: 7                     # auto-delete orphaned branches (FR-H8.8)

pipeline:
  worker_count: 4                          # Temporal workers per task queue
  assembler_worker_count: 8                # Separate scaling for code gen
```

---

## Migration Path

### Phase 1: Temporal Core (skip SQLite)
- Implement `PipelineWorkflow` and stage activities
- Implement signal handlers (approve, pause, stop, resume)
- Implement query handlers (status)
- Docker Compose dev setup (Factory + Temporal dev server)
- `factory server` command
- Tests: workflow unit tests via Temporal test framework

### Phase 2: Incremental Validation + Integration Validator
- Post-WO lint+test activity with per-WO fix loop (FR-H5)
- Integration test harness activity after assembler (FR-H6)
- Integration fix loop (Fixer sees full report)
- `incremental_validation` and `integration_test_cmd` config

### Phase 3: PR Feedback Loop
- PR monitoring activity (poll GitHub API) (FR-H7)
- Feedback classifier (model-based: code_fix, design_change, nit, question, approval)
- CI failure → Fixer routing
- Code review → Assembler rework routing
- Design feedback → Foundry/Planner re-entry
- Reply generation for questions
- Auto-merge on approval
- Feedback loop budget

### Phase 4: CLI Thin Client
- Add `server.address` to config
- CLI commands dispatch to server API when configured
- `factory login` auth flow
- Local mode preserved when no server configured
- Streaming output via SSE

### Phase 5: Cross-Pipeline Coordination
- File overlap detection across active pipelines
- `--after` dependency declaration and signal-based blocking
- Automatic rebase on merge conflict
- Merge queue (FIFO default, dependency-first optional)
- Protected files advisory locking
- Cross-pipeline context injection for Planner/Assembler
- Stale branch cleanup

### Phase 6: Multi-User
- User identity and auth (API key first, OAuth later)
- Namespace isolation
- Per-user rate limits
- Audit trail (Temporal history + structured logs)

### Phase 7: Web Dashboard
- React + Vite + Tailwind (matches Axis stack)
- Pipeline list, detail, gate approval
- Real-time updates via WebSocket
- Artifact viewer (Markdown rendering)

### Phase 8: Production Deployment
- CloudFormation template (ECS + Temporal Cloud + ALB)
- Secrets in SSM Parameter Store
- Monitoring (CloudWatch + Temporal metrics)
- Runbook for operations

---

## What Stays the Same

- `factory.yaml` config format (extended, not replaced)
- Stage executors (Refinery, Foundry, Planner, Assembler, Validator, Deployer, Triager)
- Model providers (Anthropic, OpenAI, Google) and Router
- Agent personas and prompts
- Git operations (branches, commits, PRs via `gh`)
- Adversarial review, fix loop, test writers, reporter
- TargetDir for monorepo support
- Local mode for zero-dep solo development

## What Changes

- Controller's `executeFrom()` loop → Temporal workflow
- FileStore → Temporal persistence (hosted mode only)
- Sentinel files → Temporal signals
- `factory status` file scanning → Temporal queries
- Sequential work orders → parallel child workflows
- Single process → server + workers
- Single user → authenticated multi-user
- Validator runs once at end → incremental (per-WO) + integration (post-assembler)
- Deployer creates PR and exits → monitors PR, routes feedback, loops until merge

## What Gets Deleted

- `pipeline/filestore.go` (kept only for local mode)
- `executeWithTransientRetry()` (Temporal retry policy)
- `DetectStale()` (Temporal heartbeat timeout)
- Sentinel file IPC (`.pause`/`.stop` checking in controller and coordinator)
- `cmd/status.go` stale scanning logic

---

## Dependencies

| Dependency | Purpose | License |
|-----------|---------|---------|
| `go.temporal.io/sdk` | Temporal Go SDK (workflow, activity, client) | MIT |
| `go.temporal.io/api` | Temporal API protos | MIT |
| `gopkg.in/yaml.v3` | Config parsing (existing) | MIT |

**Note:** This breaks the "Go stdlib only + yaml.v3" constraint from v0.0. The Temporal SDK is the first non-trivial external dependency. This is intentional — building durable distributed execution from scratch would be orders of magnitude more code than the SDK dependency.

---

## Out of Scope (v1.0)

- Assembly Lines (pattern extraction and reuse)
- Cost tracking and spending caps
- Drift detection
- Progressive autonomy / gate classifier
- Pre-work engine
- Model success tracking and routing
