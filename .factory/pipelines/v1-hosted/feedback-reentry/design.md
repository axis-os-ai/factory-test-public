# Feedback Re-entry Design -- FR-H7.3 / FR-H7.4

This document specifies the stage re-entry mechanism for the PR feedback
loop. When reviewer feedback exceeds what the single-file Fixer can handle,
the pipeline re-enters earlier stages (Assembler for code fixes, Foundry or
Planner for design changes) with feedback injected as context.

## 1. Overview

### Problem

The current PR feedback loop (FR-H7) classifies reviewer comments into five
categories: `code_fix`, `design_change`, `nit`, `question`, `approval`. The
Fixer activity handles `code_fix` feedback with a single-file LLM-driven
approach -- it builds a prompt from the feedback, calls the model, parses
fenced code blocks, and commits the changes. This works for localized fixes
but fails for:

- Multi-file changes that span several work orders
- Architectural feedback requiring structural redesign
- Task decomposition changes where the plan itself was wrong
- Feedback that invalidates the foundation earlier stages produced

For `design_change` feedback, the workflow currently records the item as
processed and posts a PR comment acknowledging the design review, but does
not re-enter Foundry or Planner. The reviewer's architectural feedback is
effectively dropped.

### Solution

Add two re-entry paths in PipelineWorkflow:

1. **Assembler re-entry (FR-H7.3)**: When `code_fix` feedback is classified
   as multi-file scope (or the Fixer reports it cannot handle the fix), re-run
   affected work orders through the assembler stage with review feedback
   injected into the work order context.

2. **Foundry/Planner re-entry (FR-H7.4)**: When `design_change` feedback is
   received, re-enter the Foundry or Planner stage (model-driven routing) and
   cascade downstream through subsequent stages.

Both re-entry paths are bounded by a configurable budget to prevent infinite
loops.

## 2. Requirements

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-H7.3-R1 | Pipeline re-enters Assembler when code_fix feedback exceeds Fixer scope | P0 |
| FR-H7.3-R2 | Fixer reports scope assessment (single_file vs multi_file) after attempting a fix | P0 |
| FR-H7.3-R3 | Review comments map to affected work orders by file path | P0 |
| FR-H7.3-R4 | Review feedback is injected into WorkOrderInput for re-run work orders | P0 |
| FR-H7.3-R5 | Re-entry budget is capped by `max_pr_feedback_iterations` | P0 |
| FR-H7.4-R1 | Pipeline re-enters Foundry or Planner on design_change feedback | P0 |
| FR-H7.4-R2 | Routing between Foundry and Planner is model-driven | P1 |
| FR-H7.4-R3 | Downstream stages cascade automatically after design re-entry | P0 |
| FR-H7.4-R4 | PRD is preserved across re-entry; only derived artifacts are regenerated | P0 |
| FR-H7.4-R5 | Re-entry emits dashboard events for visibility | P1 |
| FR-SH-R1 | Total re-entry budget is shared across code and design feedback | P0 |
| FR-SH-R2 | Re-entry commits on the existing PR branch (no new PR) | P0 |
| FR-SH-R3 | Re-entry is backward-compatible: pipelines with `max_pr_feedback_iterations: 0` never re-enter | P0 |

## 3. Design

### 3.1 Scope Assessment in the Fixer

The Fixer activity currently returns `FixerOutput` with an `Acknowledged`
flag and an optional `FixResult`. We extend `FixerOutput` with a scope
assessment:

```go
type FixerOutput struct {
    Acknowledged bool       `json:"acknowledged"`
    Message      string     `json:"message,omitempty"`
    Fix          *FixResult `json:"fix,omitempty"`

    // NEW: Scope is set by the Fixer after analyzing the feedback.
    // Values: "single_file" (fix applied), "multi_file" (Fixer cannot
    // handle, re-entry recommended), "unknown" (assessment failed).
    Scope string `json:"scope,omitempty"`

    // NEW: AffectedFiles lists file paths the feedback references that
    // the Fixer could not address. Used by the workflow to identify
    // which work orders need re-running.
    AffectedFiles []string `json:"affected_files,omitempty"`
}
```

The Fixer determines scope through two mechanisms:

1. **Heuristic pre-check**: Before calling the model, count the number of
   distinct files referenced in the feedback comments. If >3 files or >1
   directory, set scope hint to `multi_file`.

2. **Model assessment**: The fixer prompt already asks the model to produce
   fenced code blocks. We extend it to include a structured preamble:
   ```
   Before providing the fix, assess the scope:
   SCOPE: single_file | multi_file
   AFFECTED_FILES: file1.go, file2.go, ...
   ```
   Parse this preamble from the model response.

When `Scope == "multi_file"` AND the Fixer produced no fix (or the fix was
partial), the workflow triggers assembler re-entry.

### 3.2 Assembler Re-entry (FR-H7.3)

#### 3.2.1 Work Order Targeting

Review comments carry file paths (from inline comments) or reference files
in the comment body. To map feedback to work orders:

1. Extract file paths from `PRFeedback.Comments` (each inline comment
   includes `file:line` prefix) and from `FixerOutput.AffectedFiles`.

2. Match against the completed `WorkOrderStatus` entries in
   `PipelineState.WorkOrders`. Each WO tracks the files it touched (from
   `WorkOrderOutput.Files`). Build an intersection:

   ```go
   // feedbackToWorkOrders maps review file paths to work order IDs.
   func feedbackToWorkOrders(
       feedbackFiles []string,
       woStatuses []WorkOrderStatus,
       woFiles map[string][]string, // order_id -> output files
   ) []string {
       affected := map[string]bool{}
       for _, fp := range feedbackFiles {
           for id, files := range woFiles {
               for _, f := range files {
                   if f == fp || strings.HasPrefix(fp, filepath.Dir(f)) {
                       affected[id] = true
                   }
               }
           }
       }
       // Deduplicate and return sorted.
       ...
   }
   ```

3. If no WO matches (feedback references files not in any WO's output),
   fall back to re-running all WOs. This handles the case where the reviewer
   requests new files that were not in the original task breakdown.

#### 3.2.2 Feedback Injection

Add a `ReviewFeedback` field to `WorkOrderInput`:

```go
type WorkOrderInput struct {
    // ... existing fields ...

    // ReviewFeedback carries PR review comments relevant to this work
    // order's files. Injected on assembler re-entry (FR-H7.3). The
    // WorkOrder activity prepends this to the quality gate feedback
    // slice so the model sees reviewer feedback alongside any prior
    // gate rejections.
    ReviewFeedback []string `json:"review_feedback,omitempty"`
}
```

In `WorkOrder` (work_order_activities.go), when `ReviewFeedback` is
non-empty, prepend it to the `feedback` slice before the first gate-1 call:

```go
if len(in.ReviewFeedback) > 0 {
    feedback = append(in.ReviewFeedback, feedback...)
}
```

This reuses the existing quality gate retry mechanism -- the model sees
the review feedback as prior rejection context, which is semantically
correct: the reviewer rejected the code, here is why.

#### 3.2.3 Workflow State Machine Changes

The re-entry loop lives inside the deployer case of PipelineWorkflow's
stage switch, after the Fixer runs and reports `Scope == "multi_file"`:

```
PR feedback loop iteration:
  1. Poll for feedback
  2. Classify feedback
  3. For code_fix:
     a. Run Fixer activity
     b. If Fixer.Scope == "multi_file":
        i.   Map feedback files to affected WO IDs
        ii.  Re-run executeAssemblerWithQualityGates() with
             ReviewFeedback injected into affected WOs
        iii. Re-run Validator stage
        iv.  Push commits to PR branch
        v.   Increment re-entry counter
     c. If Fixer.Scope == "single_file":
        Continue (fix already committed by Fixer)
  4. Continue polling loop
```

This approach extends the existing `for iter := 0; iter < maxIter; iter++`
loop rather than introducing a new loop construct. The re-entry is a
sub-step within an iteration, not a separate iteration. The overall
iteration budget (`max_pr_feedback_iterations`) bounds total cycles.

Key design decision: **no goto or stage index reset**. The re-entry calls
`executeAssemblerWithQualityGates` as a function call within the deployer
case, not by rewinding the stage loop. This keeps the state machine linear
and avoids re-running Refinery, Foundry, or Planner for code-level feedback.

#### 3.2.4 Re-entry Helper

```go
// reenterAssembler re-runs affected work orders with review feedback
// injected. Returns the list of files modified by the re-run.
func reenterAssembler(
    ctx workflow.Context,
    input StageActivityInput,
    cfg *config.Config,
    state *PipelineState,
    pipelineQueue, assemblerQueue string,
    feedbackFiles []string,
    reviewComments []string,
) ([]string, error) {
    // 1. Map feedbackFiles to affected WO IDs using state.WorkOrders.
    // 2. Call executeAssemblerWithQualityGates with ReviewFeedback set
    //    on the affected WO inputs.
    // 3. Re-run Validator stage activity.
    // 4. Return modified files.
}
```

### 3.3 Foundry/Planner Re-entry (FR-H7.4)

#### 3.3.1 Design Feedback Routing

When the classifier returns `design_change`, the workflow must decide
whether to re-enter at the Foundry (architecture-level change) or Planner
(task decomposition change). Three approaches were considered:

| Approach | Pros | Cons |
|----------|------|------|
| Always Foundry | Safe, complete re-derivation | Wasteful when only tasks need updating |
| Model-driven | Precise routing | Extra model call, potential misroute |
| Magic marker | User control | Requires reviewer knowledge of Factory internals |

**Decision: model-driven routing with Foundry fallback.** Extend the
existing `ClassifyFeedback` activity to return a `target_stage` field when
the classification is `design_change`:

```go
type ClassifyFeedbackOutput struct {
    Classification string `json:"classification"`

    // NEW: TargetStage is populated when Classification is
    // "design_change". Values: "foundry" (architecture change) or
    // "planner" (task decomposition change). Empty defaults to
    // "foundry" (safe fallback).
    TargetStage string `json:"target_stage,omitempty"`
}
```

The classifier prompt is extended with routing guidance:

```
If the feedback is a design_change, also determine the target stage:
- "foundry": the feedback concerns system architecture, component
  boundaries, data flow, API design, or technology choices
- "planner": the feedback concerns task breakdown, work order scope,
  implementation ordering, or file assignments
TARGET_STAGE: foundry | planner
```

When `TargetStage` is empty or unrecognized, default to `"foundry"` (the
safe, conservative path that re-derives everything downstream).

#### 3.3.2 Stage Re-execution

Design re-entry calls the stage activities directly from within the
deployer's feedback loop, similar to code re-entry:

```
For design_change:
  1. Determine target_stage (foundry or planner)
  2. Build StageActivityInput with ReviewFeedback appended to Input
  3. If target_stage == "foundry":
     a. Execute Foundry activity with feedback context
     b. Execute Planner activity (cascades from new architecture)
     c. Execute Assembler (full re-run, new task breakdown)
     d. Execute Validator
  4. If target_stage == "planner":
     a. Execute Planner activity with feedback context
     b. Execute Assembler (full re-run, new task breakdown)
     c. Execute Validator
  5. Push commits to PR branch
  6. Increment re-entry counter
```

#### 3.3.3 Feedback Injection for Design Stages

Rather than adding a new field to `StageActivityInput`, the review feedback
is appended to the existing `Input` field with a structured delimiter:

```go
func injectDesignFeedback(originalInput, feedback string) string {
    return originalInput + "\n\n---\n\n" +
        "## Reviewer Feedback (Design Review)\n\n" +
        "The following feedback was provided during PR review and requires " +
        "changes to the design:\n\n" + feedback
}
```

This approach works because:
- Foundry reads `Input` (originally the user's PRD/requirement) as user
  content for the model call
- Appending feedback to the input means the model sees both the original
  requirement AND the reviewer's design feedback in a single context
- No changes needed to stage activity signatures

The `StageActivityInput.Input` field is already a free-form string (the
pipeline's input text), so appending structured feedback is natural.

#### 3.3.4 Downstream Cascade

After the re-entered stage completes, all downstream stages must re-run
because their inputs have changed:

| Re-entry at | Stages that re-run |
|-------------|-------------------|
| Foundry | Foundry, Planner, Assembler, Validator |
| Planner | Planner, Assembler, Validator |
| Assembler | Assembler (affected WOs only), Validator |

The cascade is implemented as sequential activity calls within the
deployer's feedback loop. Each call uses the same `StageActivityInput`
template with the `Stage` field updated. The assembler call goes through
`executeAssemblerWithQualityGates` to preserve the full quality gate
pipeline.

#### 3.3.5 State Preservation

On design re-entry:

| Artifact | Foundry re-entry | Planner re-entry |
|----------|-----------------|-----------------|
| PRD (prd.md) | Preserved | Preserved |
| Architecture (architecture.md) | Regenerated | Preserved |
| Tasks (tasks.md) | Regenerated (cascade) | Regenerated |
| Work order commits | Overwritten (new assembler run) | Overwritten |
| Foundry review | Regenerated | Preserved |
| Planner review | Regenerated (cascade) | Regenerated |

The PRD is never regenerated on re-entry -- it represents the original
user intent. The Refinery stage is also never re-entered from the feedback
loop; if the PRD itself is wrong, that requires a new pipeline run.

### 3.4 Re-entry Helper Function

```go
// reenterDesignStages re-runs Foundry and/or Planner with design feedback
// injected, then cascades through Assembler and Validator.
func reenterDesignStages(
    ctx workflow.Context,
    logger log.Logger,
    targetStage string, // "foundry" or "planner"
    input PipelineInput,
    stageInput StageActivityInput,
    cfg *config.Config,
    state *PipelineState,
    pipelineQueue, assemblerQueue string,
    designFeedback string,
) error {
    // Inject feedback into stage input.
    modifiedInput := stageInput
    modifiedInput.Input = injectDesignFeedback(stageInput.Input, designFeedback)

    if targetStage == "foundry" {
        // Re-run Foundry.
        modifiedInput.Stage = "foundry"
        actCtx := workflow.WithActivityOptions(ctx,
            activityOptionsForStage(pipeline.StageFoundry, cfg, pipelineQueue, assemblerQueue))
        var result StageActivityOutput
        if err := workflow.ExecuteActivity(actCtx, ActivityFoundry, modifiedInput).
            Get(ctx, &result); err != nil {
            return fmt.Errorf("foundry re-entry: %w", err)
        }
    }

    // Planner always re-runs on design re-entry (either target).
    modifiedInput.Stage = "planner"
    plannerCtx := workflow.WithActivityOptions(ctx,
        activityOptionsForStage(pipeline.StagePlanner, cfg, pipelineQueue, assemblerQueue))
    var planResult StageActivityOutput
    if err := workflow.ExecuteActivity(plannerCtx, ActivityPlanner, modifiedInput).
        Get(ctx, &planResult); err != nil {
        return fmt.Errorf("planner re-entry: %w", err)
    }

    // Assembler re-run (full, since tasks changed).
    modifiedInput.Stage = "assembler"
    _, err := executeAssemblerWithQualityGates(ctx, modifiedInput, cfg, state,
        pipelineQueue, assemblerQueue)
    if err != nil {
        return fmt.Errorf("assembler re-entry after design change: %w", err)
    }

    // Validator re-run.
    modifiedInput.Stage = "validator"
    valCtx := workflow.WithActivityOptions(ctx,
        activityOptionsForStage(pipeline.StageValidator, cfg, pipelineQueue, assemblerQueue))
    var valResult StageActivityOutput
    if err := workflow.ExecuteActivity(valCtx, ActivityValidator, modifiedInput).
        Get(ctx, &valResult); err != nil {
        return fmt.Errorf("validator re-entry: %w", err)
    }

    return nil
}
```

## 4. API / Types

### 4.1 New and Modified Types

```go
// FixerOutput changes (fixer_activity.go):
type FixerOutput struct {
    Acknowledged  bool       `json:"acknowledged"`
    Message       string     `json:"message,omitempty"`
    Fix           *FixResult `json:"fix,omitempty"`
    Scope         string     `json:"scope,omitempty"`          // NEW
    AffectedFiles []string   `json:"affected_files,omitempty"` // NEW
}

// WorkOrderInput changes (types.go):
type WorkOrderInput struct {
    // ... existing fields ...
    ReviewFeedback []string `json:"review_feedback,omitempty"` // NEW
}

// ClassifyFeedbackOutput changes (classify_feedback_activity.go):
type ClassifyFeedbackOutput struct {
    Classification string `json:"classification"`
    TargetStage    string `json:"target_stage,omitempty"` // NEW
}

// PipelineState changes (types.go):
type PipelineState struct {
    // ... existing fields ...
    ReentryCount int `json:"reentry_count,omitempty"` // NEW: total re-entries this run
}
```

### 4.2 New Constants

```go
// Scope assessment values returned by the Fixer.
const (
    ScopeSingleFile = "single_file"
    ScopeMultiFile  = "multi_file"
    ScopeUnknown    = "unknown"
)

// Dashboard event types for re-entry.
const (
    DashboardEventAssemblerReentry = "pipeline.assembler_reentry"
    DashboardEventDesignReentry    = "pipeline.design_reentry"
    DashboardEventReentryComplete  = "pipeline.reentry_complete"
)
```

## 5. Workflow Changes

### 5.1 PipelineWorkflow Modifications

The deployer case in the stage switch gains re-entry logic within the
existing PR feedback polling loop. Pseudocode for the modified loop body:

```go
case "code_review":
    classification := classifyReviewFeedback(ctx, feedback, pipelineQueue, logger)
    switch classification {
    case ClassificationCodeFix:
        // Run Fixer first (existing behavior).
        fixerOut := runFixer(ctx, feedback, ...)
        
        // NEW: Check if re-entry is needed.
        if fixerOut.Scope == ScopeMultiFile && state.ReentryCount < maxReentries {
            emitDashboardEvent(ctx, ..., DashboardEventAssemblerReentry, ...)
            files, err := reenterAssembler(ctx, ...)
            if err != nil {
                logger.Warn("assembler re-entry failed", "err", err)
            } else {
                state.ReentryCount++
                emitDashboardEvent(ctx, ..., DashboardEventReentryComplete, ...)
            }
        }

    case ClassificationDesignChange:
        // NEW: Re-enter design stages.
        if state.ReentryCount < maxReentries {
            targetStage := classifyOutput.TargetStage
            if targetStage == "" {
                targetStage = "foundry"
            }
            emitDashboardEvent(ctx, ..., DashboardEventDesignReentry, ...)
            err := reenterDesignStages(ctx, logger, targetStage, ...)
            if err != nil {
                logger.Warn("design re-entry failed", "err", err)
            } else {
                state.ReentryCount++
                emitDashboardEvent(ctx, ..., DashboardEventReentryComplete, ...)
            }
        }
    }
```

### 5.2 No New Workflows

Re-entry does NOT create new child workflows. It calls existing activity
functions and `executeAssemblerWithQualityGates` from within the deployer
case. This keeps the workflow topology simple: one PipelineWorkflow per
pipeline run, with N child WorkOrderWorkflows during each assembler
execution (original + any re-entries).

### 5.3 Determinism

All re-entry decisions are based on activity results (Fixer output,
classifier output), which are recorded in workflow history. Replay
reproduces the same decisions. No new non-deterministic operations are
introduced.

## 6. Configuration

### 6.1 Existing Config (no changes needed)

```yaml
quality:
  # Bounds the total PR feedback loop iterations (existing).
  # Re-entry consumes iterations from this budget.
  max_pr_feedback_iterations: 5

  # Fixer model override (existing). Used for both single-file
  # fixes and scope assessment.
  fixer_model: "anthropic/claude-sonnet-4-6"
```

### 6.2 New Config Fields

```yaml
quality:
  # Maximum re-entries (assembler + design combined) per pipeline run.
  # Defaults to 2 when zero/unset. Set to 0 to disable re-entry
  # entirely (Fixer-only mode).
  max_reentries: 2

  # When true, the Fixer always attempts a single-file fix first before
  # escalating to assembler re-entry. When false, multi_file scope
  # skips the Fixer entirely and goes straight to re-entry.
  # Default: true
  fixer_before_reentry: true
```

Added to QualityConfig:

```go
type QualityConfig struct {
    // ... existing fields ...

    // MaxReentries caps total stage re-entries (assembler + design)
    // per pipeline run. Defaults to 2. Set to 0 to disable.
    MaxReentries int `yaml:"max_reentries,omitempty"`

    // FixerBeforeReentry controls whether the Fixer attempts a
    // single-file fix before escalating to assembler re-entry.
    // Default (nil/unset): true.
    FixerBeforeReentry *bool `yaml:"fixer_before_reentry,omitempty"`
}
```

### 6.3 Budget Interaction

The re-entry budget (`max_reentries`) is independent of the feedback loop
budget (`max_pr_feedback_iterations`). Both must be positive for re-entry to
trigger:

```
re-entry happens when:
    max_pr_feedback_iterations > 0  (feedback loop enabled)
    AND max_reentries > 0           (re-entry enabled)
    AND state.ReentryCount < max_reentries
    AND iter < max_pr_feedback_iterations
```

Each re-entry consumes one feedback loop iteration AND one re-entry count.
This double-gating prevents re-entry from consuming the entire feedback
budget (leaving no room for subsequent fixer iterations) while also
preventing unbounded re-entries.

## 7. Git Branch Management

Re-entry commits land on the existing pipeline branch (`factory/<name>`).
The workflow does not create new branches for re-entry. The sequence of
commits on the branch reflects the full pipeline history:

```
initial assembler WO commits
  |-- validator pass
  |-- deployer creates PR
  |-- reviewer leaves feedback
  |-- fixer single-file fix (if applicable)
  |-- assembler re-entry WO commits   <-- new
  |-- validator re-run                 <-- new
  |-- (or) foundry re-entry commit     <-- new
  |-- (or) planner re-entry commit     <-- new
  |-- (or) assembler cascade commits   <-- new
  |-- (or) validator cascade re-run    <-- new
```

The PR on GitHub automatically reflects new commits pushed to the branch.
No PR close/reopen cycle is needed.

For design re-entry where Foundry/Planner regenerate architecture.md and
tasks.md, these files are overwritten in place. The git history preserves
the original versions. The PR diff will show the delta from the original
architecture to the reviewer-influenced revision.

## 8. Dashboard Events

New events emitted during re-entry:

| Event | Payload | When |
|-------|---------|------|
| `pipeline.assembler_reentry` | `{pipeline, affected_wos, feedback_summary, reentry_count}` | Assembler re-entry starts |
| `pipeline.design_reentry` | `{pipeline, target_stage, feedback_summary, reentry_count}` | Design re-entry starts |
| `pipeline.reentry_complete` | `{pipeline, reentry_type, files_changed, reentry_count}` | Re-entry finishes |

These events flow through the existing `emitDashboardEvent` mechanism and
are visible in the dashboard's pipeline timeline. No new SSE channels or
event schema changes are required.

## 9. Testing Strategy

### 9.1 Unit Tests

| Test | File | Description |
|------|------|-------------|
| `TestFixerScopeAssessment` | `temporal/fixer_activity_test.go` | Verify Fixer parses SCOPE preamble from model response |
| `TestFeedbackToWorkOrders` | `temporal/workflows_test.go` | File-path to WO mapping with edge cases (no match, partial match) |
| `TestInjectDesignFeedback` | `temporal/workflows_test.go` | Verify delimiter and formatting of injected feedback |
| `TestClassifyTargetStage` | `temporal/classify_feedback_activity_test.go` | Verify TARGET_STAGE parsing in classifier |
| `TestReentryBudget` | `temporal/workflows_test.go` | Re-entry stops at MaxReentries |

### 9.2 Workflow Tests (Temporal test framework)

| Test | Description |
|------|-------------|
| `TestPipelineWorkflow_AssemblerReentry` | End-to-end: deployer -> feedback poll returns code_review -> classifier returns code_fix -> Fixer returns multi_file -> assembler re-entry -> validator re-run -> next poll returns approved |
| `TestPipelineWorkflow_DesignReentry_Foundry` | End-to-end: deployer -> feedback poll returns code_review -> classifier returns design_change with target_stage=foundry -> foundry + planner + assembler + validator cascade -> approved |
| `TestPipelineWorkflow_DesignReentry_Planner` | Same but target_stage=planner, verify foundry is NOT called |
| `TestPipelineWorkflow_ReentryBudgetExhausted` | Verify re-entry stops after MaxReentries and the loop continues with Fixer-only behavior |
| `TestPipelineWorkflow_NoReentryWhenDisabled` | max_reentries=0 or max_pr_feedback_iterations=0 prevents re-entry |
| `TestPipelineWorkflow_ReentryThenApproval` | Re-entry succeeds, subsequent poll returns approved, PR merges |

### 9.3 Integration Tests

| Scenario | Description |
|----------|-------------|
| Multi-file code review | Submit a code review touching 3+ files across 2 WOs. Verify Fixer escalates, assembler re-runs affected WOs, validator passes, PR updates. |
| Design review with foundry cascade | Submit design_change feedback. Verify architecture.md is regenerated, tasks.md is regenerated, new WOs are executed, PR updates with full cascade. |

## 10. Migration / Backward Compatibility

### 10.1 Wire Compatibility

All new fields are `omitempty` in JSON serialization. Existing workflow
histories replay correctly because:

- `FixerOutput.Scope` defaults to empty string (treated as `ScopeUnknown`,
  which does not trigger re-entry)
- `WorkOrderInput.ReviewFeedback` defaults to nil (no feedback injected)
- `ClassifyFeedbackOutput.TargetStage` defaults to empty string (routed to
  foundry if design_change, irrelevant otherwise)
- `PipelineState.ReentryCount` defaults to 0

### 10.2 Config Compatibility

New config fields (`max_reentries`, `fixer_before_reentry`) are omitempty.
When absent:
- `max_reentries` defaults to 2 (re-entry enabled with conservative budget)
- `fixer_before_reentry` defaults to true (try Fixer first)

Operators who want the current behavior (no re-entry) set
`max_reentries: 0`.

### 10.3 Rollout Plan

1. Land scope assessment in FixerOutput (no behavioral change, just adds
   the field)
2. Land TargetStage in ClassifyFeedbackOutput (no behavioral change)
3. Land ReviewFeedback in WorkOrderInput (plumbing only, unused until
   re-entry logic activates)
4. Land reenterAssembler helper (called only when Scope == multi_file)
5. Land reenterDesignStages helper (called only on design_change)
6. Land workflow integration (enable re-entry paths in the feedback loop)

Each step is independently deployable and backward-compatible.

## 11. Open Questions

1. **Test/E2E writer re-run**: Should TestWriter and E2ETestWriter re-run
   after assembler re-entry? Current design says yes (they run as part of
   the assembler post-processing). Confirm this matches operator
   expectations.

2. **Memory extraction**: Should memory extraction re-run after a design
   re-entry? Current design does not re-run it (it runs once at pipeline
   completion). This seems correct since the final pipeline output is what
   matters for memory.

3. **Cross-pipeline overlap**: Should assembler re-entry re-check file
   overlap with concurrent pipelines? If a re-entry touches new files, the
   overlap set may have changed. Current design does not re-check (the
   initial registration + post-assembler refinement already ran). A
   follow-up could add a `refineTouchedPostAssembler` call after re-entry.

4. **PR comment on re-entry**: Should Factory post a PR comment explaining
   that a re-entry cycle is starting? The dashboard event provides
   visibility, but a PR comment would be visible to reviewers who don't use
   the dashboard. Recommend yes, using the existing `ReplyToComment`
   activity.
