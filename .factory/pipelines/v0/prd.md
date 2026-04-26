# Software Factory — Requirements

**Date:** 2026-03-30
**Author:** Abhinav Shah
**Status:** Historical (see drift notice below)

> **Drift notice (2026-04-26):** This PRD was authored against the original
> six-stage pipeline (Refinery → Foundry → Planner → Assembler → Validator →
> Deployer) and tracks FR1-FR26. Subsequent PRs added a seventh stage
> (Designer, between Refinery and Foundry, in #391), two more FRs (#357
> metrics, #369 test-coverage tracker), and substantial new infrastructure
> (master-doc backbone, smart-rewind, memory store, mutation probes, replay
> harness, prompt-pipeline + policy-gateway foundations).
>
> **For canonical current state, read** `CLAUDE.md` (Repository Structure +
> the "notable infrastructure shipped after the original specs" section) and
> the per-package `// Package X` doc comments. When this spec contradicts
> the code, the code wins.
>
> Per `~/.claude/LESSONS.md` L-007, future PRs that change pipeline-stage
> semantics or add new top-level packages MUST update CLAUDE.md in the same
> commit. Spec rewrites (this file + `architecture.md` + `tasks.md`) happen
> on a slower cadence and are tracked as their own backlog item rather than
> being required for every feature PR.

---

## 1. Problem Statement

Software development remains a craft industry. Each engineer writes features from scratch with their own patterns, documentation styles, and architectural opinions. AI coding tools (Copilot, Cursor, Devin) accelerate the inner loop (writing code) but ignore the outer loop: requirements management, architectural planning, task decomposition, specification-code synchronization, quality governance, and institutional knowledge capture.

The result:
- **45% of AI-generated code** introduces OWASP Top 10 vulnerabilities (Veracode 2025)
- Experienced developers are **19% slower** with AI on complex codebases (METR RCT)
- **8x increase in duplicated code** and 60% decline in refactoring (GitClear, 211M lines)
- The "18-Month Wall": AI-generated codebases stall by month 16-18 as teams lose comprehension
- **83% of legacy migration projects** fail or exceed budgets (Gartner)
- Engineers spend **23 hours/month** seeking tribal knowledge that walked out the door

The market gap: no product delivers the complete pipeline from business intent to deployed, tested, production software with structural quality assurance at every stage.

### Relationship to Axis OS

The Software Factory is **not a feature of Axis OS**. It is a separate developer tool used to **build** Axis OS (and any other software project).

```
┌─────────────────────────────────────────────────────┐
│  Software Factory (developer tool)                  │
│                                                     │
│  Reads/writes: the repo (.factory/, .claude/spec/)  │
│  Powered by: Claude Code / MCP / inference APIs     │
│  Stores knowledge in: .factory/ (git-tracked)       │
│  Human gates: PRs and code review                   │
│  Runs on: developer's machine or CI                 │
└───────────────────────┬─────────────────────────────┘
                        │ builds
                        ▼
┌─────────────────────────────────────────────────────┐
│  Axis OS (the product)                              │
│                                                     │
│  instance-runtime, trust engine, memory engine,     │
│  gateway, auth, orchestrator, billing,              │
│  iOS, Android, Web clients                          │
└─────────────────────────────────────────────────────┘
```

Axis OS components (Trust Engine, Memory Engine, Inference Gateway) are **product components for end users**. The factory does not depend on them. It is a standalone developer productivity system that:
1. Is built first to ship Axis OS faster
2. Uses the repo itself as the knowledge store (not a proprietary database)
3. Could later be offered to any development team as a separate product

### Runtime Architecture (Option A: Fully Separate)

The factory builds its own lightweight agent runtime. No shared code with Axis OS. The two systems solve similar problems (agent orchestration, multi-agent coordination, tool access, human-in-the-loop) but at different layers for different audiences.

```
┌─────────────────────────────────────────────────────────────────────┐
│  Software Factory Runtime                                          │
│                                                                     │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────────────────┐   │
│  │ CLI / Daemon │  │ Pipeline     │  │ Agent Orchestrator       │   │
│  │              │  │ State Machine│  │                          │   │
│  │ - Interactive│  │              │  │ - Coordinator process    │   │
│  │ - Daemon mode│  │ - 6 stages   │  │ - Worker pool (fork/mgmt)│  │
│  │ - CI runner  │  │ - Gates      │  │ - Adversarial reviewer   │   │
│  └──────────────┘  │ - Checkpoints│  │ - Pre-work engine        │   │
│                     └──────────────┘  └──────────────────────────┘   │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────────────────┐   │
│  │ Git Engine   │  │ Model Router │  │ Gate Classifier          │   │
│  │              │  │              │  │                          │   │
│  │ - Branches   │  │ - Multi-model│  │ - Auto-approve low-risk  │   │
│  │ - Trailers   │  │ - Failover   │  │ - Escalate high-risk     │   │
│  │ - Reverts    │  │ - Budget mgmt│  │ - Progressive autonomy   │   │
│  └──────────────┘  └──────────────┘  └──────────────────────────┘   │
│                                                                     │
│  Model-agnostic: works with any LLM API (Claude, Gemini, GPT, etc.)│
│  Agent-agnostic: can invoke Claude Code, Cursor, Copilot, or raw API│
│  No dependency on any single tool's feature flags or roadmap.       │
└─────────────────────────────────────────────────────────────────────┘
```

**Why separate:** Both Axis OS and the factory need agent orchestration, but we don't know what the right shared abstractions are yet. Building both independently lets the shared kernel emerge from real code rather than speculation. If patterns converge, extract a shared package later (Option B). Premature abstraction is worse than duplication.

**Why factory-native orchestration:** AI coding tools (Claude Code, Cursor, Devin) are building autonomous agent capabilities (daemon modes, coordinator/worker patterns, parallel agents, auto-approve classifiers). Rather than depending on any single tool's implementation — which can change, be removed, or be gated behind pricing tiers — the factory owns these capabilities directly. This makes the factory model-agnostic and agent-agnostic.

**Factory runtime scope (v1):**
- Pipeline state machine (6 stages, gate transitions)
- **Agent orchestrator** (coordinator process, worker pool, adversarial reviewer)
- **Daemon mode** (background process, watches git events, processes stages autonomously)
- **Pre-work engine** (prepares next stage while waiting at human gates)
- **Gate classifier** (AI-driven auto-approve for low-risk decisions, escalation for high-risk)
- **Inference budget engine** (per-work-order and per-pipeline token accounting)
- Git branch management (create pipeline branch, commit per stage, structured trailers)
- Multi-model routing (different providers for generation vs. review, with failover)
- Assembly Line matcher (identify applicable patterns for work orders)

### The Repo as the Knowledge Store

Every competitor (8090, Factory.ai, Devin) stores factory knowledge in a proprietary database — vendor lock-in by design. The Software Factory inverts this: **the repo IS the knowledge graph.**

A team of developers shares a repo, not a database. If institutional knowledge lives in the repo:

| Knowledge Graph Need | Git/Repo Primitive |
|---|---|
| Versioning | Git commits |
| Temporal grounding | Commit timestamps, `git log`, `git blame` |
| Relational links | File references, imports, spec cross-references |
| Team sharing | Push/pull, branches, PRs |
| Review workflow | PR reviews = human approval gates |
| Audit trail | Git history is append-only |
| Conflict resolution | Merge/rebase — solved problem |
| Access control | GitHub permissions |
| Forking | Fork the repo, get the full factory knowledge |
| Onboarding | Clone the repo, have every pattern, decision, and Assembly Line |

Benefits over a database-backed Knowledge Graph:
- **Knowledge goes through code review.** New Assembly Lines and ADRs are PRs. Bad patterns get caught before they become institutional.
- **Branching works.** Experimental factory patterns live on a branch. Try, test, merge if it works.
- **`git blame` answers "why."** Every factory decision has provenance.
- **No sync problem.** Specs and code are in the same repo — they're always in sync at any commit. Drift detection is `git diff`, not cross-system reconciliation.
- **Zero lock-in.** Stop using the factory — every Assembly Line, ADR, and pipeline record stays in your git history forever.

## 2. Goals

### G1: End-to-end pipeline
Implement the six-stage factory pipeline (Refinery -> Foundry -> Planner -> Assembler -> Validator -> Deployer) as a developer tool that orchestrates AI coding agents, with the repo as the shared state store.

### G2: Specification-code synchronization
Maintain a live, bidirectional link between requirements, architectural designs, task breakdowns, and code — all co-located in the repo. Detect and flag drift automatically on every push.

### G3: Structural quality assurance
Enforce quality gates at every pipeline stage. No AI-generated code reaches production without passing static analysis, automated testing, security scanning, specification compliance, and multi-model cross-review.

### G4: Institutional knowledge in the repo
Store all factory knowledge — pipeline artifacts, Assembly Lines, architectural decisions, review feedback — as git-tracked files in `.factory/`. The repo is the source of truth. New team members clone and have the full institutional history.

### G5: Progressive autonomy
Factory agents start with minimal autonomy and earn expanded permissions based on observed output quality. Governed by factory configuration in `.factory/factory.yaml`, not a runtime trust engine.

### G6: Assembly Lines (reusable workflows)
Capture proven development patterns as git-tracked, reviewable, parameterized workflows in `.factory/assembly-lines/`. When a team solves "add a new API endpoint with auth, validation, tests, and docs," the factory memorizes the pattern and replays it with increasing accuracy. Assembly Lines improve through PRs — Kaizen through code review.

### G7: Multi-model verification
Route generation and verification to different model providers, preventing correlated errors. Generator on Claude, critic on Gemini, security review on a third model.

## 3. Non-Goals

- **An Axis OS feature.** The factory is a developer tool. It does not run on instance-runtime, does not use the Trust Engine or Memory Engine. Those are product components for Axis OS end users.
- **Replacing developers.** The factory augments engineers. Humans own requirements, architecture decisions, and production approval.
- **A proprietary knowledge store.** All factory knowledge lives in the repo as git-tracked files. No external database, no vendor lock-in.
- **Supporting arbitrary languages in v1.** Phase 1 targets Go, React/TypeScript, Swift, Kotlin — the Axis stack. Language-agnostic support is Phase 2+.
- **A hosted SaaS product in v1.** The factory runs on developer machines and CI. A hosted offering is a future consideration.
- **Competing with IDEs.** Users keep their preferred editor (Cursor, VS Code, Claude Code). MCP provides the integration layer.

## 4. Platform Coverage

The factory is a developer tool with three interfaces: CLI for automation and power users, a web app for team visibility and collaboration, and a native macOS app for the desktop developer experience.

| Platform | In Scope | Phase | Notes |
|----------|----------|-------|-------|
| CLI      | Yes      | v0.1  | Primary interface — invoke factory stages, script pipelines, CI/CD integration |
| CI/CD    | Yes      | v0.1  | Factory stages triggered by GitHub Actions (drift detection, validation) |
| Web      | Yes      | v0.2  | Team dashboard — pipeline visualization, artifact browser, approval gates, quality reports, Assembly Line management |
| macOS    | Yes      | v0.2  | Native desktop app — real-time pipeline status in menu bar, approval notifications, artifact browsing, deep OS integration |
| iOS      | No       | —     | Not applicable — this is a developer tool |
| Android  | No       | —     | Not applicable — this is a developer tool |

## 5. Functional Requirements

### FR1: Repo Knowledge Store (`.factory/`)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR1.1 | Initialize `.factory/` directory structure in any repo with `factory init` | P0 |
| FR1.2 | Store all pipeline artifacts as git-tracked markdown and YAML files under `.factory/pipelines/<name>/` | P0 |
| FR1.3 | Store Assembly Lines as git-tracked YAML files under `.factory/assembly-lines/` | P0 |
| FR1.4 | Store factory configuration in `.factory/factory.yaml` (trust levels, model routing, quality thresholds, gate policies) | P0 |
| FR1.5 | Store drift detection reports under `.factory/drift/` | P1 |
| FR1.6 | Integrate with existing `.claude/spec/` structure — factory reads and writes specs in the established format | P0 |
| FR1.7 | All factory writes go to a pipeline branch, never directly to main. Factory output reaches main through PRs only. | P0 |
| FR1.8 | `.factory/INDEX.yaml` is a **derived artifact** generated on demand from pipeline `run.yaml` files and assembly line metadata (`factory index`). Not auto-committed — avoids merge conflicts when multiple pipelines are active. Can be regenerated at any time. Committed only when explicitly included in a PR. | P0 |

### FR2: Pipeline Branches (Git as Orchestration)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR2.1 | Each pipeline run creates a branch `factory/<pipeline-name>` from main | P0 |
| FR2.2 | Each pipeline stage produces one or more commits with structured metadata in git trailers (Factory-Pipeline, Factory-Stage, Factory-Model, Factory-Confidence, Factory-Work-Order) | P0 |
| FR2.3 | Pipeline can resume from any commit (checkpoint/resume via git history) | P0 |
| FR2.4 | If Validator rejects a work order, factory creates a revert commit for the rejected work order, then regenerates and commits the fix. Non-destructive history — no `git reset` or force-push on pipeline branches that may be shared. (Andon cord via `git revert`, not `git reset`.) | P0 |
| FR2.5 | Final pipeline output is a PR to main with auto-generated description: PRD summary, architecture decisions, validation results, coverage, security scan output | P0 |
| FR2.6 | Git trailers enable structured queries: `git log --grep="Factory-Confidence: 0.[0-5]"` finds low-confidence commits, `git log --grep="Factory-Assembly-Line:"` traces pattern usage | P1 |

### FR3: Refinery (Requirements Intake)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR3.1 | Accept natural language input (text, pasted documents, existing issues/tickets) and produce structured PRDs with user stories, acceptance criteria, and Given/When/Then acceptance tests | P0 |
| FR3.2 | Ingest existing codebase and generate requirements documentation from code analysis | P1 |
| FR3.3 | Detect ambiguities, contradictions, and missing requirements — flag for human clarification | P0 |
| FR3.4 | Reference `.factory/` history for prior patterns: "Last time you built an API endpoint, the auth middleware was structured like X" | P1 |
| FR3.5 | Human approval gate: PRD must be explicitly approved (commit message or CLI confirmation) before pipeline proceeds | P0 |
| FR3.6 | Output PRD to `.factory/pipelines/<name>/prd.md` and optionally to `.claude/spec/` in the established template format | P0 |

### FR4: Foundry (Architectural Planning)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR4.1 | Generate system architecture from approved PRD: component diagrams (Mermaid), sequence diagrams, API schemas (OpenAPI YAML), data models, dependency graphs | P0 |
| FR4.2 | Produce structured documents, not dialogue — machine-parseable artifacts committed to the repo | P0 |
| FR4.3 | Cross-reference existing codebase: identify files to modify vs. create, flag breaking changes to existing APIs | P0 |
| FR4.4 | Security architecture review: data flow analysis, auth/authz requirements, encryption needs | P0 |
| FR4.5 | Human approval gate: architecture must be approved before decomposition | P0 |
| FR4.6 | Output to `.factory/pipelines/<name>/architecture.md` | P0 |

### FR5: Planner (Task Decomposition)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR5.1 | Decompose approved architecture into a DAG of atomic work orders, each scoped to 1-3 files | P0 |
| FR5.2 | Each work order carries full upstream context: relevant PRD sections, architecture decisions, file paths, test expectations | P0 |
| FR5.3 | Identify independent tasks for parallel execution and mark critical path | P0 |
| FR5.4 | Group tasks by platform (backend, web, iOS, Android) with cross-platform dependencies noted | P0 |
| FR5.5 | Human approval gate: task breakdown approved before execution begins | P0 |
| FR5.6 | Output to `.factory/pipelines/<name>/tasks.md` with scope estimates (S/M/L/XL) | P0 |
| FR5.7 | **Pipeline conflict detection:** Before generating work orders, check all active pipeline branches for overlapping file scopes. If overlap detected, serialize conflicting work orders or flag for human decision. Prevents merge conflicts when multiple pipelines run in parallel. | P0 |

### FR6: Assembler (Code Generation)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR6.1 | Execute work orders via the Agent Orchestrator (FR20). Workers call model APIs directly (default) or invoke coding agents (Claude Code, Cursor) as an alternative execution mode per FR20.6. | P0 |
| FR6.2 | Generate implementation code and unit tests for each work order — one commit per work order | P0 |
| FR6.3 | Parallel execution of independent work orders via worker pool (FR20.2). Workers use isolated git worktrees (FR20.5). Merge strategy: sequential merge in DAG topological order. | P1 |
| FR6.4 | Generator-Critic loop: generate -> evaluate against criteria -> retry (max 3 cycles) before escalating to human. Infrastructure failures (API timeout, rate limit, connection errors) are handled by the transient error retry layer (FR29) underneath this loop — they do not consume quality retry budget. Only quality failures (bad output, test failures, spec violations) consume Generator-Critic retries. If transient retries are also exhausted, pipeline transitions to `blocked` state for human attention. | P0 |
| FR6.5 | Assembly Lines: when a work order matches an existing Assembly Line pattern, use it. Otherwise execute from first principles. | P1 |
| FR6.6 | Context management: coordinator (FR20.9) provides each worker with only the context relevant to its work order, not the entire repo. Shared factory context uses common prompt prefix (FR20.7) for cache efficiency. | P1 |
| FR6.7 | **Inference budget per work order:** Each work order has a maximum total inference cost (input tokens + output tokens + retries, configurable in `factory.yaml`). Factory tracks cumulative cost per work order and halts if exceeded. In `api` mode, tracking is exact. In `agent` mode (FR20.6), tracking is best-effort based on CLI-reported usage. Context size limit (default 100K input tokens) is a sub-constraint that forces better decomposition. | P0 |

### FR7: Validator (Verification)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR7.1 | **Layer 1 — Static analysis:** Lint (language-appropriate), style enforcement, complexity analysis | P0 |
| FR7.2 | **Layer 2 — Automated testing:** Run generated unit tests, integration tests, and E2E tests (Playwright for web, Appium for mobile). Verify coverage meets repo thresholds | P0 |
| FR7.3 | **Layer 3 — Security scanning:** SAST, dependency scanning, OWASP Top 10 verification | P0 |
| FR7.4 | **Layer 4 — Specification compliance:** Contract testing (API matches OpenAPI spec), architectural conformance, drift detection against PRD | P0 |
| FR7.5 | **Layer 5 — Multi-model cross-review:** Route to different model provider than generator. Adversarial prompting: "find bugs, security issues, and specification violations" | P1 |
| FR7.6 | Gate outcomes: PASS (proceed) / CONCERNS (proceed with warnings logged) / REWORK (revert rejected commit, route back to Assembler, regenerate) / FAIL (escalate to human). REWORK increments a rejection counter per work order. If `rejection_count >= max_rejection_cycles` (configurable, default 3), outcome escalates to FAIL regardless — prevents infinite rework loops. | P0 |
| FR7.7 | Validation report committed to `.factory/pipelines/<name>/validation-report.md` | P0 |

### FR8: Deployer (Integration & Deployment)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR8.1 | Create PR to main with auto-generated description from pipeline artifacts | P0 |
| FR8.2 | Trigger CI/CD pipeline on PR (GitHub Actions, aligned with repo's existing CI) | P0 |
| FR8.3 | Infrastructure provisioning via CDK when architecture requires new resources | P1 |
| FR8.4 | Human approval gate for merging to main and production deployments | P0 |
| FR8.5 | **CI failure handling:** If CI fails after PR creation, factory updates the PR with failure analysis, reruns the Validator on the failing tests, and either auto-fixes (if within generator-critic retry budget) or transitions the pipeline to `needs_attention` state for human intervention. Pipeline does not silently stall on CI failure. | P0 |

### FR9: Drift Detection (Continuous)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR9.1 | On PR creation, compare implementation against specs in `.claude/spec/` and `.factory/pipelines/` — flag files modified that architecture didn't scope, and scoped files not modified | P0 |
| FR9.2 | Detect when specs on main have changed since the pipeline branch was created — flag stale upstream requirements | P1 |
| FR9.3 | Output drift report to `.factory/drift/latest.md` and as a PR comment | P0 |
| FR9.4 | Configurable: run on every push or PR creation only (default: PR creation) | P1 |

### FR10: Assembly Lines (Pattern Learning)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR10.1 | After N successful pipeline runs (configurable, default 3) with similar patterns, suggest extracting an Assembly Line | P1 |
| FR10.2 | Assembly Lines stored as YAML in `.factory/assembly-lines/` with: name, description, stages, context references, quality thresholds, version history | P1 |
| FR10.3 | Assembly Line extraction and updates are commits on the pipeline branch — they go through PR review like code | P1 |
| FR10.4 | Assembly Line metrics (total runs, pass rate, rework cycles, common failures) are **derived from git history** at query time (`git log --grep="Factory-Assembly-Line: <name>"`), not stored as mutable state in the YAML file. Avoids self-reported metrics and ensures accuracy. | P1 |
| FR10.5 | Composable: Assembly Lines can reference other Assembly Lines (max 2 levels of nesting) | P2 |
| FR10.6 | Cross-repo: `.factory/factory.yaml` can reference a shared Assembly Line repo as a source | P2 |

### FR11: Usage Limits and Cost Control

| ID | Requirement | Priority |
|----|-------------|----------|
| FR11.1 | **Per-pipeline spending cap:** Configurable maximum dollar amount per pipeline run. Factory tracks cumulative inference cost (input + output tokens x model pricing) and halts pipeline when budget is exceeded. | P0 |
| FR11.2 | **Per-day and per-month spending caps:** Configurable in `factory.yaml`. Factory refuses to start new pipelines when limits are reached. | P0 |
| FR11.3 | **Cost tracking:** Every commit trailer includes `Factory-Cost: $X.XX` for that stage's inference spend. Running total visible in pipeline `run.yaml` and on the dashboard. | P0 |
| FR11.4 | **Model cost optimization:** Configurable model tiers per stage — use cheaper models (Haiku, Flash) for validation layers 1-3, reserve expensive models (Opus, Pro) for generation and cross-review. | P1 |
| FR11.5 | **Cost reporting:** Per-pipeline, per-assembly-line, and per-model cost breakdowns in `.factory/INDEX.yaml` and dashboard. | P1 |

### FR12: Pipeline Lifecycle Control (STOP / PAUSE / RESUME)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR12.1 | **PAUSE:** Halt a running pipeline at the current stage. Record checkpoint (last successful commit, current stage, pending work orders) in `run.yaml`. No further agent invocations until resumed. | P0 |
| FR12.2 | **RESUME:** Resume a paused pipeline from its checkpoint. Verify no upstream changes on main that would invalidate the pipeline's assumptions (run drift detection first). If drift detected, flag for human decision before resuming. On resume, the Coordinator generates a structured **resume brief** from git history and gate feedback — summarizing what was completed, what failed and why, what's next, and any human feedback from gates. Workers receive this brief as context rather than raw replay of prior state. | P0 |
| FR12.3 | **STOP:** Abandon a running or paused pipeline. Mark as `stopped` in `run.yaml`. Pipeline branch is preserved (not deleted) for reference. No further agent invocations. | P0 |
| FR12.4 | **Auto-pause on error:** If an agent invocation fails (API error, timeout, unexpected output), auto-pause the pipeline rather than retrying indefinitely. Notify the user. | P0 |
| FR12.5 | **Auto-pause on cost limit:** If a pipeline approaches its spending cap (configurable threshold, default 80%), auto-pause and notify. | P0 |
| FR12.6 | **Pipeline status in INDEX.yaml:** All active, paused, and recently stopped pipelines visible with current stage, checkpoint, and reason for pause/stop. | P0 |

### Semantic Index and Dependency DAG (Two-Tier: Local + Cloud)

Both the semantic index (vector embeddings) and the codebase dependency DAG are **caches regenerable from the repo**. They use a two-tier architecture: Tier 2 (cloud) when available, Tier 1 (local) as fallback. The repo is always the source of truth.

```
Query flow:

  Factory agent needs semantic search or DAG lookup
      │
      ▼
  Tier 2 (Cloud) available?
      │
    Yes ──► Query cloud index (shared, covers main + open pipeline branches)
      │
     No ──► Tier 1 (Local) — query local SQLite-vec (always works, current branch state)
```

| Property | Tier 1 (Local) | Tier 2 (Cloud) |
|---|---|---|
| Availability | Always — offline, airplane, VPN down | When connected |
| Scope | Current branch on this machine | `main` + all open pipeline branches |
| Freshness | Real-time (working tree) | Updated on push (webhook) |
| Shared across team | No | Yes |
| CI/CD access | Rebuild per runner | Pre-built, fast |
| Web dashboard | N/A | Powers semantic search and DAG viz |
| macOS app | Primary source | Enriches with team-wide data |
| Cost | Zero | Hosting + embedding inference |
| Privacy | Code stays local | Code indexed on team's cloud infra |

### FR13: Semantic Index

| ID | Requirement | Priority |
|----|-------------|----------|
| FR13.1 | **Tier 1 (Local):** Maintain a local SQLite-vec index over `.factory/` artifacts and the codebase for semantic search. Always available, reflects current branch state. Not committed (`.gitignore`). Regenerable via `factory reindex`. | P0 |
| FR13.2 | **Tier 2 (Cloud):** Optional hosted index covering `main` and all open pipeline branches. Updated on push via webhook. Shared across team. Powers the web dashboard. | P1 |
| FR13.3 | **Tiered query:** Query Tier 2 first when available. Fall back to Tier 1 when cloud is unreachable. Merge results when both are available (local knows branch-specific files, cloud knows team-wide patterns). | P0 |
| FR13.4 | Both tiers are **caches**, not sources of truth. Either can be regenerated from the repo at any time. | P0 |
| FR13.5 | Refinery and Foundry agents query the semantic index to find relevant prior patterns, decisions, and code before generating artifacts. | P1 |
| FR13.6 | Index updates incrementally on each factory operation — no full rebuild required unless explicitly requested. | P1 |
| FR13.7 | Configurable embedding model in `factory.yaml` (default: lightweight local model for Tier 1, cloud-hosted model for Tier 2). | P2 |
| FR13.8 | Tier 2 opt-in via `factory.yaml` (`index.cloud.enabled: true`). Factory works fully offline with Tier 1 only by default. | P0 |

### FR14: Codebase Dependency DAG

| ID | Requirement | Priority |
|----|-------------|----------|
| FR14.1 | Generate a dependency graph via static analysis: which packages import which, which files are tightly coupled, blast radius of changes. | P0 |
| FR14.2 | **Tier 1 (Local):** DAG cached in `.factory/graph/` (not committed). Generated via `factory graph`, auto-updated when Planner runs. | P0 |
| FR14.3 | **Tier 2 (Cloud):** Optional hosted DAG for `main`, updated on push. Powers web dashboard DAG visualization. Falls back to Tier 1 when unavailable. | P1 |
| FR14.4 | Planner uses the DAG to scope work orders correctly — if changing `packages/axisauth/verify.go`, automatically include downstream consumers in the blast radius assessment. | P0 |
| FR14.5 | Validator uses the DAG to determine what to retest — changes to a shared package trigger tests in all consuming services. | P0 |
| FR14.6 | Language-aware: Go import graph, TypeScript/React import graph, Swift module graph, Kotlin module graph. Phase 1: Go and TypeScript. | P1 |
| FR14.7 | DAG visualization available in web dashboard (Tier 2) and macOS app (Tier 1 or 2) — click a file, see upstream and downstream dependencies. | P1 |

### FR15: Traceability

Every artifact in the factory — from a line of generated code to the business requirement that motivated it — must be traceable end-to-end, forward and backward.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR15.1 | **Forward traceability (requirement -> code):** From any requirement in a PRD, trace to the architecture decisions that address it, the work orders that implement it, the commits that contain it, and the tests that verify it. No requirement exists without a traceable implementation path. | P0 |
| FR15.2 | **Backward traceability (code -> requirement):** From any generated commit, trace back to the work order, architecture decision, and original PRD requirement that motivated it. Git trailers (`Factory-Work-Order`, `Factory-Pipeline`) provide the commit-level link. Work order files reference PRD section IDs and architecture component IDs. | P0 |
| FR15.3 | **Traceability matrix:** Each pipeline produces a traceability matrix in `.factory/pipelines/<name>/traceability.yaml` mapping every requirement ID to its implementing work orders, commits, and test cases. Generated automatically by the Planner and updated by the Assembler and Validator. | P0 |
| FR15.4 | **Impact analysis:** Given a requirement change, the factory can identify all downstream artifacts affected — architecture sections, work orders, code files, tests. Given a code change, the factory can identify all upstream requirements it traces to. Uses the traceability matrix + dependency DAG. | P0 |
| FR15.5 | **Coverage gaps:** Flag requirements with no implementing work order, work orders with no tests, and tests with no requirement link. Zero orphan artifacts. | P0 |
| FR15.6 | **Cross-pipeline traceability:** If a requirement spans multiple pipelines (e.g., backend + web + iOS), the traceability matrix links across pipeline boundaries. | P1 |
| FR15.7 | **Audit trail:** Every gate decision (approve/reject/rework), every human intervention, every agent invocation is logged with timestamp, actor, and rationale. Stored in pipeline `run.yaml` and queryable via `factory audit <pipeline>`. | P0 |

### FR16: KPIs and Dashboards

Factory KPIs measure whether the factory is achieving its goals: faster delivery, higher quality, lower cost. All KPIs derived from git history and pipeline artifacts — no separate metrics database required for Tier 1.

| ID | Requirement | Priority |
|----|-------------|----------|
| **Throughput** | | |
| FR16.1 | **Pipeline throughput:** Pipelines completed (merged to main) per week/month. Trend over time. | P0 |
| FR16.2 | **Pipeline cycle time:** Wall-clock time from pipeline creation to PR merge. Broken down by stage (how long in Refinery vs. Foundry vs. Assembler vs. waiting for human approval). | P0 |
| FR16.3 | **Work order throughput:** Work orders completed per day. Average execution time per work order. | P0 |
| **Quality** | | |
| FR16.4 | **First-pass yield:** Percentage of work orders that pass Validator on first attempt (no rework). This is the factory's equivalent of manufacturing defect rate. Target: > 80%. | P0 |
| FR16.5 | **Rework rate:** Average number of generator-critic retries per work order. Trend over time — should decrease as Assembly Lines improve. | P0 |
| FR16.6 | **Security defect rate:** Percentage of work orders flagged by security scanning (Layer 3). Broken down by vulnerability type. | P0 |
| FR16.7 | **Specification drift rate:** How often drift detection flags divergence between specs and code. Decreasing trend = factory is getting better at following specs. | P1 |
| FR16.8 | **Test coverage delta:** Coverage before and after each pipeline. Factory should maintain or improve coverage, never decrease it. | P0 |
| **Cost** | | |
| FR16.9 | **Cost per pipeline:** Total inference cost per pipeline run. Trend over time. Broken down by stage and model. | P0 |
| FR16.10 | **Cost per work order:** Average inference cost per work order. Compare first-principles execution vs. Assembly Line execution — Assembly Lines should be cheaper. | P0 |
| FR16.11 | **Cost per line of code:** Total inference cost / lines of code generated. Benchmark against manual development cost. | P1 |
| **Efficiency** | | |
| FR16.12 | **Assembly Line reuse rate:** Percentage of work orders executed via Assembly Line vs. first principles. Higher = more institutional knowledge captured. | P1 |
| FR16.13 | **Human gate wait time:** Time pipelines spend blocked on human approval. Identifies bottlenecks — if humans are the slowest stage, progressive autonomy should be increased. | P0 |
| FR16.14 | **Parallel execution efficiency:** Ratio of wall-clock time to total agent-time. Higher parallelism = better efficiency. | P1 |
| **Dashboard** | | |
| FR16.15 | **CLI dashboard:** `factory stats` command shows KPI summary for current repo. `factory stats --pipeline <name>` shows per-pipeline breakdown. | P0 |
| FR16.16 | **Web dashboard (v0.2):** Real-time KPI visualization with time-series charts, per-pipeline drill-down, and team-wide aggregations. | P1 |
| FR16.17 | **Alerting:** Configurable thresholds in `factory.yaml`. Alert (CLI notification, webhook) when: first-pass yield drops below target, cost exceeds budget, cycle time exceeds threshold. | P1 |

### FR17: Operational Metrics

Operational metrics measure the factory's internal health — is it running correctly, is it performant, is it reliable? Distinct from KPIs (which measure business outcomes).

| ID | Requirement | Priority |
|----|-------------|----------|
| **Agent Operations** | | |
| FR17.1 | **Agent invocation metrics:** Per-agent: invocation count, latency (p50/p95/p99), error rate, timeout rate, tokens consumed (input + output), cost. Broken down by model provider. | P0 |
| FR17.2 | **Agent error classification:** Categorize failures: API timeout, rate limit, context overflow, invalid output, model refusal. Each category tracked separately for root cause analysis. | P0 |
| FR17.3 | **Retry metrics:** Per-stage: retry count, retry success rate, total retries before escalation. Distinguish quality retries (generator-critic) from infra retries (API failures). | P0 |
| **Pipeline Operations** | | |
| FR17.4 | **Stage duration:** Wall-clock time per pipeline stage. Includes queue time (waiting for agent availability) and execution time. | P0 |
| FR17.5 | **Gate metrics:** Per gate: approval rate, rejection rate, average review time, most common rejection reasons. | P0 |
| FR17.6 | **Pipeline state transitions:** Count of pipelines entering each state (active, paused, stopped, merged) per day. Paused/stopped reasons categorized (cost limit, error, manual, drift). | P0 |
| **Infrastructure** | | |
| FR17.7 | **Git operation metrics:** Branch creation, commit, push, revert latency. Failures tracked. | P1 |
| FR17.8 | **Semantic index metrics:** Query latency (Tier 1 and Tier 2), cache hit rate, index size, reindex duration. | P1 |
| FR17.9 | **DAG metrics:** Generation time, query latency, graph size (nodes/edges), cache freshness. | P1 |
| FR17.10 | **Model provider metrics:** Per-provider: availability, latency, error rate, rate limit hits. Used to inform model routing decisions and failover. | P0 |

### FR18: Observability

The factory must be observable end-to-end. Every pipeline run is a distributed trace. Every stage is a span. Every agent invocation is a child span. Structured logs, metrics, and traces flow through a unified observability stack.

| ID | Requirement | Priority |
|----|-------------|----------|
| **Structured Logging** | | |
| FR18.1 | All factory operations emit structured logs (JSON) with: timestamp, pipeline ID, stage, work order ID (if applicable), agent ID, log level, message, and context metadata. | P0 |
| FR18.2 | Log levels: DEBUG (agent prompts/responses, for troubleshooting), INFO (stage transitions, gate decisions, commits), WARN (retries, cost threshold warnings, drift detected), ERROR (agent failures, budget exceeded, pipeline paused). | P0 |
| FR18.3 | Logs written to `.factory/logs/` (local, not committed) and optionally streamed to external log aggregator (Tier 2). Configurable retention. | P0 |
| FR18.4 | **No secrets in logs.** Prompt/response content is NOT logged by default. An explicit `--debug-prompts` flag enables full prompt/response logging with a CLI warning ("This may log sensitive content"). No regex-based redaction — either log everything (opt-in) or log nothing (default). API keys and credentials must never appear in logs regardless of flag. | P0 |
| **Distributed Tracing** | | |
| FR18.5 | Each pipeline run is a **trace**. Each stage (Refinery, Foundry, etc.) is a **span**. Each agent invocation within a stage is a **child span**. Each generator-critic retry is a nested span. OpenTelemetry-compatible trace format. | P0 |
| FR18.6 | Trace context optionally propagated through git trailers: `Factory-Trace-ID` and `Factory-Span-ID`. Configurable in `factory.yaml` (`observability.tracing.trailers: true/false`, default: true). Enables correlating commits to execution traces without permanently coupling git history to a specific observability format. | P0 |
| FR18.7 | Traces exportable to any OpenTelemetry-compatible backend (Jaeger, Grafana Tempo, etc.) for Tier 2 visualization. Tier 1: traces queryable via `factory trace <pipeline>` CLI command. | P0 |
| **Metrics Export** | | |
| FR18.8 | All operational metrics (FR17) and KPIs (FR16) exportable in OpenTelemetry metrics format. Tier 1: local metrics file. Tier 2: push to Prometheus/Grafana or any OTLP-compatible backend. | P1 |
| FR18.9 | Built-in metrics endpoint for Tier 2: factory exposes `/metrics` (Prometheus format) when running in server mode for web dashboard. | P1 |
| **Health and Diagnostics** | | |
| FR18.10 | `factory health` command: verify model API connectivity, git access, semantic index status, DAG freshness, active pipeline states. Returns structured health report. | P0 |
| FR18.11 | `factory diagnose <pipeline>` command: for a failed or paused pipeline, show the execution trace, the failing agent's input/output, the error classification, and suggested remediation. | P0 |
| FR18.12 | **Anomaly detection (v0.3):** Alert when operational metrics deviate significantly from historical baselines — e.g., sudden spike in agent error rate, unusual cost per work order, or degraded model provider latency. | P2 |

### FR20: Agent Orchestrator (Coordinator + Worker Pool)

The factory owns its agent orchestration. A coordinator process decomposes work, spawns worker processes, delegates work orders, and handles worker failures. This is model-agnostic — workers can invoke any LLM API or coding agent.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR20.1 | **Coordinator process:** For each pipeline's Assembler stage, the factory spawns a coordinator that reads the task DAG, identifies parallelizable work orders, and manages execution across workers. The coordinator is a factory-native Go process, not an LLM invocation. | P0 |
| FR20.2 | **Worker pool:** Coordinator spawns N worker processes (configurable in `factory.yaml`, default: 5) for parallel work order execution. Each worker is an isolated process with its own git worktree, context window, and model session. | P0 |
| FR20.3 | **Worker lifecycle:** Coordinator tracks worker state (idle, executing, succeeded, failed, timed out). On failure: log error, mark work order for retry or escalation per FR6.4 rules. On timeout: kill worker, auto-pause pipeline per FR12.4. Workers batch read operations in parallel and serialize write operations. The Coordinator's DAG-based assignment (FR20.4) minimizes concurrent writes to the same file; FR20.5's merge-conflict-retry handles any remaining overlaps. | P0 |
| FR20.4 | **Work order assignment:** Coordinator assigns work orders based on DAG dependencies — only assign a work order when all its predecessors have succeeded. Independent work orders assigned to parallel workers. The Coordinator tracks model success rates per stage and task type, derived from git history (commits that pass gates vs. those rejected). Over time, it routes work orders to models with the highest success rate for that work type. | P0 |
| FR20.5 | **Worker isolation:** Each worker operates on its own git worktree (branch from the pipeline branch). On success, coordinator merges the worktree back in DAG topological order — earlier dependencies merge first, later work orders rebase onto the updated pipeline branch before merge. On merge conflict: discard the conflicting worker's result and retry the work order with the merged state as new context. On failure, worktree is discarded. No cross-contamination between workers. | P0 |
| FR20.6 | **Model-agnostic workers:** Workers invoke model APIs directly (Claude, Gemini, GPT, etc.) via a provider abstraction. Workers can also invoke coding agents (Claude Code, Cursor) via CLI/MCP as an alternative execution mode. Configurable per Assembly Line or per work order. | P0 |
| FR20.7 | **Shared prompt prefix:** Worker prompts MUST share a common prefix (factory context + Assembly Line rules + stage requirements). Work-order-specific instructions appear only in the suffix. This enables prompt cache reuse across the worker pool — workers forked from the coordinator share the cached prefix, making parallel execution significantly cheaper. | P0 |
| FR20.8 | **Worker context management:** Workers implement context management strategies for large work orders: (1) **Checkpoint compaction** — commit current progress, summarize completed sub-tasks, continue with summary + remaining work. (2) **Result compaction** — replace raw tool output (file contents, test output) with structured summaries. (3) **Scope splitting** — if a work order exceeds context capacity, Coordinator splits it into smaller work orders and merges results. (4) **Handoff** — complete with a structured handoff document that the next worker picks up (fresh context). The Coordinator monitors worker context usage and triggers compaction or splitting proactively. | P0 |
| FR20.9 | **Worker context injection:** Coordinator prepares each worker's context: relevant PRD sections, architecture decisions, file contents (from DAG), test expectations. Worker receives exactly what it needs, nothing more. Context is structured with shared prefix first (FR20.7), work-order-specific content last. | P0 |

### FR21: Adversarial Reviewer

Independent verification process that runs separately from the generator. Its job is to find problems, not confirm correctness.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR21.1 | **Separate process, separate model:** Adversarial reviewer runs as its own worker, using a different model provider than the generator (configurable in `factory.yaml`). Prevents correlated errors. | P0 |
| FR21.2 | **Adversarial prompting:** Reviewer is explicitly instructed to find bugs, security vulnerabilities, specification violations, edge cases, and performance issues. It is NOT asked "does this look good?" — it is asked "what is wrong with this?" | P0 |
| FR21.3 | **Review scope:** Reviewer receives the generated code, the original work order spec, the relevant architecture decisions, and the test suite. It evaluates against all four. | P0 |
| FR21.4 | **Review output:** Structured report with findings categorized as: BLOCKING (must fix before merge), WARNING (should fix), INFO (observation). Blocking findings trigger rework (FR7.6 REWORK outcome). | P0 |
| FR21.5 | **Reviewer per work order:** Each work order gets its own adversarial review. Reviews run in parallel across the worker pool. | P1 |
| FR21.6 | **Review feedback loop:** If a reviewer consistently finds the same class of bug (e.g., missing input validation), this pattern is fed back to the generator's prompt for future work orders. The factory learns from its own mistakes within a pipeline run. | P1 |

### FR22: Daemon Mode

The factory can run as a background process that watches for events and processes pipeline stages autonomously between human gates.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR22.1 | `factory daemon start` launches a background process that watches the repo for events: git push, PR creation, PR comment, webhook. `factory daemon stop` shuts it down. `factory daemon status` shows state. | P1 |
| FR22.2 | **Event-driven pipeline progression:** When a human approves a gate (e.g., approves PRD via PR comment or CLI), the daemon detects the approval and automatically advances the pipeline to the next stage. No manual `factory run` needed. | P1 |
| FR22.3 | **Push-triggered drift detection:** When code is pushed to a pipeline branch (by a human developer, not the factory), the daemon runs drift detection and posts results as a PR comment. | P1 |
| FR22.4 | **Configurable wake events:** `factory.yaml` defines which events trigger daemon action. Default: gate approvals, pushes to pipeline branches. Optional: scheduled wake-ups (cron-style), webhook events. | P1 |
| FR22.5 | **Daemon state persisted:** Daemon state (active pipelines, pending gates, last processed event) persisted in `.factory/daemon.state` (not committed — local runtime state). On restart after crash, daemon replays events since last checkpoint. In-progress stages are treated as failed and retried per FR20.3 worker lifecycle rules. | P1 |
| FR22.6 | **Resource limits:** Daemon respects all spending caps (FR11) and auto-pause rules (FR12). Daemon mode does not bypass any safety controls. | P0 |

### FR23: Pre-Work Engine

While the pipeline is blocked at a human gate, the factory proactively prepares the next stage so it's ready to execute immediately when the human approves.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR23.1 | **Pre-work at Refinery gate:** While human reviews PRD, factory pre-analyzes the codebase to identify relevant files, existing patterns, and potential architectural approaches. Cached locally — not committed until human approves and Foundry runs. | P1 |
| FR23.2 | **Pre-work at Foundry gate:** While human reviews architecture, factory pre-generates task decomposition candidates and identifies applicable Assembly Lines. | P1 |
| FR23.3 | **Pre-work at Planner gate:** While human reviews task breakdown, factory pre-fetches file contents for the first batch of work orders and prepares worker contexts. | P1 |
| FR23.4 | **Pre-work is speculative:** If the human rejects or modifies the artifact at the gate, pre-work is discarded. Pre-work never commits, pushes, or modifies the repo. It only populates local caches. | P0 |
| FR23.5 | **Pre-work cost budgeted separately:** Pre-work inference costs count against a separate budget (`pre_work.budget_percent` in `factory.yaml`, default: 10% of pipeline budget). If pre-work budget exceeded, factory stops pre-work and waits normally. | P0 |
| FR23.6 | **Measurable impact:** KPI FR16.2 (pipeline cycle time) should show measurable reduction in stage-to-stage transition time when pre-work is enabled vs. disabled. | P1 |

### FR24: Gate Classifier (Auto-Approve)

AI classifier that evaluates gate artifacts and auto-approves low-risk decisions, escalating high-risk ones to humans. Enables progressive autonomy without removing human oversight for critical decisions.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR24.1 | **Risk classification per gate:** Gate classifier evaluates the artifact at each gate and assigns a risk score: LOW (cosmetic changes, well-tested patterns), MEDIUM (new logic, moderate blast radius), HIGH (auth/crypto/data, large blast radius, novel patterns). | P1 |
| FR24.2 | **Auto-approve policy:** Configurable in `factory.yaml` per stage. Example: `assembler.auto_approve: low` means auto-approve LOW risk work orders, escalate MEDIUM and HIGH. `refinery.auto_approve: never` means always require human approval for PRDs. | P1 |
| FR24.3 | **Classifier is a separate model invocation:** The classifier runs on a lightweight model (Haiku/Flash) — it only reads the artifact and the risk criteria, it doesn't generate anything. Low cost per classification. | P1 |
| FR24.4 | **Auto-approve audit trail:** Every auto-approved gate is logged with: the risk score, the classifier's reasoning, the model used, and the auto-approve policy that allowed it. Fully traceable in pipeline `run.yaml` and via `factory audit`. | P0 |
| FR24.5 | **Override mechanism:** Human can retroactively reject an auto-approved gate. This triggers pipeline pause and rework from that stage. Auto-approve rate for the affected pattern is reduced. | P1 |
| FR24.6 | **Cascading gate policies:** Gate policies cascade in four layers: **global** (factory.yaml org-wide defaults) → **Assembly Line** (per-workflow overrides) → **pipeline** (per-run overrides) → **stage** (per-stage overrides). Each child layer may tighten its parent's policy but never loosen it (principle of least privilege). Example: global says "assembler auto-approve: low", but a security-focused Assembly Line tightens to "assembler auto-approve: never". | P1 |
| FR24.7 | **Classifier accuracy KPI:** Track auto-approve accuracy: what percentage of auto-approved gates would the human have also approved? Measured by sampling (periodic human review of auto-approved gates). Target: > 95% agreement. | P1 |

### FR25: Factory Configuration

| ID | Requirement | Priority |
|----|-------------|----------|
| FR25.1 | `.factory/factory.yaml` defines: gate policies, model routing, quality thresholds, Assembly Line policies, context size limits, spending caps, worker pool config (including context management strategy), adversarial review config, daemon config, pre-work config, gate classifier config (including cascade policies), drift trigger policy, lifecycle hooks, observability settings, KPI alert thresholds | P0 |
| FR25.2 | Configuration is git-tracked — changes go through PRs. `git blame` shows who changed gate policies and when. | P0 |
| FR25.3 | Different branches can have different factory configs (e.g., `hotfix/` branches skip Foundry, go straight to Planner) | P1 |
| FR25.4 | Progressive autonomy: configure per-stage confidence thresholds. Above threshold -> autonomous. Below -> human escalation. Interacts with gate classifier (FR24) — classifier provides the risk signal, config sets the policy. | P1 |
| FR25.5 | **Hot-reload configuration:** Workers reload `factory.yaml` and the active Assembly Line definition at the start of each work order, not just at pipeline start. If a human edits configuration mid-run (e.g., tightens a quality gate via PR), the next work order picks up the change immediately. Config changes during a pipeline run are logged in the pipeline trace. | P0 |

### FR26: Factory Lifecycle Hooks

Extensible hook system that allows teams to attach shell commands or scripts to factory lifecycle events. Hooks observe or gate pipeline execution without modifying core factory code.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR26.1 | **Hook definition in factory.yaml:** Hooks are defined in a `hooks` section of `factory.yaml`. Each hook specifies: event name, command (shell command or script path), mode (`blocking` or `observe`). Blocking hooks halt pipeline execution on non-zero exit. Observe hooks run fire-and-forget — exit code is logged but ignored. | P0 |
| FR26.2 | **Supported lifecycle events:** `pre_stage`, `post_stage`, `pre_work_order`, `post_work_order`, `on_gate_decision`, `on_drift`, `on_budget_threshold`, `on_worker_failure`, `on_pipeline_start`, `on_pipeline_complete`, `on_pipeline_pause`, `on_pipeline_resume`. | P0 |
| FR26.3 | **Structured event payload:** Hooks receive a JSON payload on stdin containing: event type, pipeline ID, stage name, work order ID (if applicable), timestamp, and event-specific metadata (e.g., gate decision, drift report, budget percentage, failure details). | P0 |
| FR26.4 | **Budget threshold hooks:** `on_budget_threshold` fires at configurable cost thresholds (default: 50%, 75%, 90% of pipeline budget). Enables external alerting (Slack, PagerDuty) without building integrations into the factory core. | P1 |
| FR26.5 | **Hook timeout:** Hooks have a configurable timeout (default: 30s). Timed-out blocking hooks are treated as failures — pipeline pauses. Timed-out observe hooks are logged and skipped. | P0 |
| FR26.6 | **Hook ordering:** Multiple hooks on the same event execute in definition order. Blocking hooks execute sequentially (first failure stops the chain). Observe hooks execute in parallel. | P1 |
| FR26.7 | **Hook audit trail:** Every hook execution is logged with: event, hook name, command, exit code, duration, stdout/stderr (truncated to 1KB). Visible in pipeline trace and `factory audit`. | P0 |

### FR27: StateStore Interface

Pipeline orchestration state requires atomic transitions that file-based storage (run.yaml) cannot guarantee. The StateStore abstracts state persistence behind an interface, enabling upgrade from file-backed (v0.0) to SQLite (v0.1) to Postgres/Aurora (server/AWS) without changing pipeline logic.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR27.1 | **StateStore interface:** Define a `StateStore` interface with methods: `BeginTransition(pipeline, fromStage) -> Transaction`, `Transaction.RecordArtifact(path, metadata)`, `Transaction.RecordOutput(structuredJSON)`, `Transaction.EnqueueNextStage(stage)`, `Transaction.Commit()`, `Transaction.Rollback()`. All state mutations go through this interface. `RecordOutput` stores the structured JSON summary (FR27.6) produced by each stage. Controller's existing `Run.Transition` + `Run.Save` pairs become `StateStore.BeginTransition` -> `.Commit()` — the refactor replaces persistence calls, not the `executeFrom` loop logic. | P0 |
| FR27.2 | **File-backed implementation (v0.0):** Default implementation writes to `run.yaml` with best-effort atomicity (write-tmp-rename). Sufficient for single-process CLI usage. | P0 |
| FR27.3 | **SQLite implementation (v0.1):** `.factory/factory.db` (gitignored) provides true ACID transitions. Schema mirrors Temporal's durable execution model with Factory nomenclature — 4 tables: `pipeline_runs` (workflows), `stage_executions` (activities), `work_orders` (child workflows), `job_queue` (task queue). Single `completeJob()` function wraps artifact recording + stage transition + next-stage enqueue in one transaction. Full schema in Appendix I. Key Temporal patterns adopted: input/output at every level, attempt counters, timestamps on every state, status as primary query dimension. Not adopted: signals/queries, event sourcing, sagas. | P1 |
| FR27.4 | **Queryable state:** StateStore supports queries: active pipelines, in-progress items with no active job (orphan detection), items blocked longer than threshold (stale detection). File-backed impl scans `run.yaml` files; SQLite impl uses SQL queries. | P0 |
| FR27.5 | **Upgrade path:** SQLite (local CLI) -> Postgres (server mode) -> Aurora (AWS service). Same interface, same query patterns. Schema migrations managed by the factory binary. | P1 |
| FR27.6 | **Structured stage outputs:** Each stage execution returns both artifact paths (git-committed files) and a structured JSON summary. The summary contains: stage name, artifact paths, key metrics (token count, duration, pass/fail counts), and stage-specific data (e.g., Planner returns work order count and dependency graph; Validator returns per-layer pass/fail). Stored in `stage_executions.output` (JSON) in the database and as `StageResult.OutputJSON` (structured map) in code. **v0.0 scope:** `StageResult` carries structured output; downstream stages can consume it without parsing markdown; `factory status` displays structured metrics. **v0.1+ scope:** orchestrator workflow code branches on stage results, A/B testing of stages, short-circuiting bad runs, cross-run artifact reuse. | P0 |

### FR28: Stale Detection

Detect and surface pipeline stages that have stalled — the model API hung, a process crashed silently, or a work order is taking abnormally long.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR28.1 | **Per-stage timeouts:** Configurable in `factory.yaml`. Defaults: Refinery/Foundry/Planner = 10 min, Assembler (per work order) = 20 min, Validator = 15 min, Deployer = 5 min. | P0 |
| FR28.2 | **Stale detection scan:** Staleness is evaluated on read — `factory status` compares `last_activity` timestamp against stage timeout and surfaces blocked pipelines. No background goroutine in v0.0 (single-threaded CLI). Daemon mode (v0.1+) adds periodic background scanning. | P0 |
| FR28.3 | **Activity heartbeat:** Workers update a last-activity timestamp in the StateStore on each meaningful progress event (model response received, file written, test completed). Absence of heartbeat for longer than the stage timeout triggers stale detection. | P0 |
| FR28.4 | **Blocked pipeline surfacing:** Blocked pipelines appear prominently in `factory status` output with the stale reason and duration. | P0 |

### FR29: Transient Error Classification

Distinguish infrastructure failures (retry automatically) from quality failures (Generator-Critic loop). Infrastructure retries happen underneath the quality retry loop — they do not consume quality retry budget.

| ID | Requirement | Priority |
|----|-------------|----------|
| FR29.1 | **Transient error patterns:** Classify these as transient (auto-retry up to 2x with exponential backoff): API timeout, rate limit (429), connection refused, socket hang up, HTTP 502/503/504. | P0 |
| FR29.2 | **Non-transient infrastructure errors:** API key invalid (401), request too large (413), model not found (404). These halt immediately — no retry. | P0 |
| FR29.3 | **Quality errors:** No valid code blocks in output, code fails lint/test, specification non-compliance. These enter the Generator-Critic retry loop (FR6.4). | P0 |
| FR29.4 | **Error classification in Worker:** Worker wraps errors with classification metadata (`InfraError` vs quality error). Coordinator uses classification to route to the correct retry path. | P0 |
| FR29.5 | **Infra retry budget:** Maximum 2 transient retries at the Worker level per work order per attempt. This is on top of provider-level HTTP retries (e.g., Anthropic provider's 5 retries for 429/5xx). Worker-level retries handle cases where the provider is fully down or git operations fail — a different failure domain than HTTP transients. If all Worker-level retries exhausted, mark as blocked (not failed — the work order itself may be fine). | P0 |

## 6. Non-Functional Requirements

| ID | Requirement | Target |
|----|-------------|--------|
| NFR1 | Pipeline stage transition latency | < 30s between stages (excluding human gates) |
| NFR2 | Work order execution (Assembler) | < 5 min per atomic work order |
| NFR3 | Validation layer execution | < 10 min for full 5-layer verification |
| NFR4 | Drift detection on PR | < 60s to flag specification divergence |
| NFR5 | Assembly Line pattern matching | < 5s to identify applicable Assembly Line for a work order |
| NFR6 | Concurrent work orders | >= 5 parallel agent instances for independent tasks |
| NFR7 | Repo overhead | `.factory/` adds < 1% to repo size for typical projects |
| NFR8 | Minimal external dependencies | Tier 1 (local) requires only: git, Go runtime, and a model API key. Tier 2 (cloud) is opt-in. Note: "offline" means no cloud tier dependency — the factory still requires network access to model APIs for agent invocations. |
| NFR9 | Context budget enforcement | Work orders exceeding configured inference budget are rejected before agent invocation |
| NFR10 | Cost tracking accuracy | Inference cost tracking within 5% of actual API billing |
| NFR11 | Tier fallback latency | < 500ms to detect Tier 2 unavailability and fall back to Tier 1 |
| NFR12 | Tier 2 index freshness | Updated within 60s of push to remote |
| NFR13 | Mean time to recovery (MTTR) | < 5 min for transient failures, < 2 min for stale detection |

## 7. Security Requirements

| ID | Requirement |
|----|-------------|
| SR1 | All generated code passes OWASP Top 10 security scanning before leaving the Validator stage. No exceptions. |
| SR2 | Multi-model cross-review for security-sensitive code (auth, crypto, data access). Generator and reviewer must use different model providers. |
| SR3 | Factory never stores credentials, API keys, or secrets in `.factory/` or commits. Model API keys are environment variables. |
| SR4 | Assembly Lines that modify auth, crypto, or data access patterns are flagged for mandatory human review on every invocation, regardless of autonomy level. |
| SR5 | Factory configuration changes (`.factory/factory.yaml`) require PR approval — no unilateral weakening of quality gates. |
| SR6 | Pipeline branches are ephemeral. Sensitive intermediate artifacts (e.g., security scan details) can be excluded from the final PR via `.gitignore` patterns or squash merge. |

## 8. Open Questions

| # | Question | Impact | Notes |
|---|----------|--------|-------|
| OQ1 | How do Assembly Lines compose? Can one invoke another? | FR10.5 | Max 2 levels of nesting to prevent recursion. Each level requires its own validation pass. |
| OQ2 | Should drift detection run on every push or PR creation? | FR9.4 | Every push = faster feedback, higher inference cost. PR-only = cheaper, delayed detection. Default to PR creation, configurable to per-push. |
| ~~OQ3~~ | ~~How does the factory handle merge conflicts when multiple pipelines modify the same files?~~ | ~~FR6.3~~ | **Resolved: promoted to FR5.7.** Planner detects overlapping file scopes across active pipelines and serializes conflicting work orders. |
| OQ4 | Pipeline history retention policy? | FR1.2 | Options: keep all (git handles it), archive completed runs to `history.jsonl`, prune after N days. Leaning toward: keep completed pipeline metadata, prune intermediate artifacts. |
| OQ5 | How does progressive autonomy persist across runs? | FR25.4 | Assembly Line metrics (pass rate, rework cycles) derived from git history are the trust signal. High-performing patterns earn autonomy. |
| OQ6 | Should the factory integrate with issue trackers (Linear, Jira, GitHub Issues) for Refinery input? | FR3.1 | Phase 1: manual input and existing specs. Phase 2: issue tracker integration via MCP. |
| OQ7 | Web app framework? | FR platform | Options: React + Vite + Tailwind (consistent with Axis web client), or a simpler framework since this is a developer tool not a consumer product. |
| OQ8 | macOS app framework? | FR platform | Options: SwiftUI (native, consistent with Axis iOS), Electron/Tauri (shared code with web). Leaning SwiftUI for native feel and OS integration. |
| OQ9 | Should the semantic index support cross-repo search for monorepo-adjacent setups? | FR13 | Phase 1: single repo. Phase 2: configurable additional repo paths. |
| OQ10 | DAG granularity — file-level or symbol-level? | FR14 | File-level is cheaper and sufficient for work order scoping. Symbol-level gives better blast radius but requires deeper parsing. Start with file-level. |

## 9. Dependencies

| Dependency | Status | Required By |
|------------|--------|-------------|
| LLM API access (Claude, Gemini, GPT) | Available | FR20 (Workers — primary execution mode via direct API) |
| Claude Code CLI (optional) | Available | FR20.6 (Alternative agent execution mode) |
| MCP protocol | Available (Linux Foundation, 5,800+ servers) | FR6.1 (IDE/tool connectivity) |
| Git | Available | FR2 (Pipeline branches), FR1 (Knowledge store) |
| GitHub Actions | Available | FR8.2 (CI/CD triggering), FR9 (Drift detection) |
| Model API access (Claude, Gemini, etc.) | Available | FR7.5 (Multi-model cross-review), FR6 (Generation) |
| `.claude/spec/` convention | Established in Axis repo | FR1.6 (Spec integration) |
| Go toolchain | Available | Factory CLI runtime |

No dependency on Axis OS runtime components (Trust Engine, Memory Engine, Inference Gateway, instance-runtime). The factory builds its own lightweight runtime (Option A). Shared abstractions may be extracted later if patterns converge (Option B), but that is a future decision driven by real code, not upfront design.

## 10. Phased Scope

### v0.0 — Pipeline skeleton (internal milestone, not shipped)

Get the core loop working end-to-end before layering on observability. A Go CLI that can run a complete 6-stage pipeline from PRD to PR with human gates. No KPIs, no tracing, no semantic index, no DAG.

| Included | FR |
|----------|-----|
| `factory init` — initialize `.factory/` | FR1.1 |
| Pipeline branches (create, commit, PR) | FR2.1, FR2.2, FR2.5 |
| Revert on rejection (not reset) | FR2.4 |
| Refinery (PRD generation + human gate) | FR3.1, FR3.3, FR3.5, FR3.6 |
| Foundry (architecture + human gate) | FR4.1-FR4.6 |
| Planner (task DAG + human gate) | FR5.1-FR5.6 |
| Assembler (single worker, sequential execution) | FR6.1, FR6.2, FR6.4 |
| Coordinator + single worker (foundation for pool) | FR20.1, FR20.3, FR20.4, FR20.6, FR20.7, FR20.9 |
| Hot-reload factory config per work order | FR25.5 |
| Validator layers 1-4 (lint, test, security, spec compliance) | FR7.1-FR7.4, FR7.6, FR7.7 |
| Deployer (create PR, trigger CI) | FR8.1, FR8.2, FR8.4 |
| STOP / PAUSE / RESUME (basic) | FR12.1-FR12.3 |
| `factory.yaml` configuration (basic: gates, models) | FR25.1, FR25.2 |
| Structured logging (INFO level) | FR18.1, FR18.2, FR18.3 |
| StateStore interface (file-backed) | FR27.1, FR27.2, FR27.4, FR27.6 |
| Stale detection (per-stage timeouts) | FR28.1-FR28.4 |
| Transient error classification | FR29.1-FR29.5 |
| Rejection cycle limits on REWORK | FR7.6 (enhanced) |

### v0.1 — Production-ready CLI with observability

Layer on cost controls, traceability, KPIs, metrics, and full observability. Data collection infrastructure that everything else builds on.

| Included | FR |
|----------|-----|
| Pipeline conflict detection | FR5.7 |
| Inference budget per work order | FR6.7 |
| CI failure handling | FR8.5 |
| Cost tracking and per-pipeline spending cap | FR11.1, FR11.3 |
| Auto-pause on error and cost limit | FR12.4, FR12.5 |
| Tier 1 (local) semantic index | FR13.1, FR13.4 |
| Tier 1 (local) dependency DAG | FR14.1, FR14.2, FR14.4, FR14.5 |
| Traceability matrix (forward + backward) | FR15.1-FR15.5, FR15.7 |
| KPIs via CLI (`factory stats`) | FR16.1-FR16.6, FR16.8-FR16.10, FR16.13, FR16.15 |
| Operational metrics (agent, pipeline, model provider) | FR17.1-FR17.6, FR17.10 |
| Distributed tracing (OpenTelemetry, local export) | FR18.5-FR18.7 |
| Health and diagnostics (`factory health`, `factory diagnose`) | FR18.10, FR18.11 |
| Worker pool (parallel work orders) | FR20.2, FR20.5 |
| Worker context management (compaction, splitting, handoff) | FR20.8 |
| Adversarial reviewer (independent verification) | FR21.1-FR21.4 |
| Lifecycle hooks (pre/post stage, budget alerts, failure hooks) | FR26.1-FR26.7 |
| Structured resume briefs on pipeline RESUME | FR12.2 (enhancement) |
| SQLite StateStore | FR27.3, FR27.5 |
| Orphan recovery (startup + periodic scan) | FR27.4 (enhanced) |
| Agent health monitoring (healthy/degraded/down) | New — per-agent state machine, health score 0-100 |
| Escalation routing (inline playbook + human escalation) | New — two-tier autonomous recovery |
| Factory Dashboard (`factory ui` local web server) | New — pipeline visualization, stage dots, action buttons |

### v0.2 — Web + macOS, team features

| Included | FR |
|----------|-----|
| Web dashboard (pipeline viz, artifacts, approvals, KPIs) | Platform, FR16.16 |
| macOS native app | Platform |
| Tier 2 (cloud) semantic index and DAG | FR13.2, FR13.3, FR14.3, FR14.7 |
| Multi-model cross-review (Layer 5) | FR7.5 |
| Assembly Lines (extraction, matching, reuse) | FR10.1-FR10.4 |
| Per-day and per-month spending caps | FR11.2 |
| Drift detection (continuous) | FR9.1-FR9.4 |
| Parallel work order execution | FR6.3 |
| Progressive autonomy | FR25.4 |
| Daemon mode (event-driven pipeline progression) | FR22.1-FR22.6 |
| Pre-work engine (prepare next stage at gates) | FR23.1-FR23.6 |
| Gate classifier (auto-approve low-risk decisions) | FR24.1-FR24.7 |
| Cascading gate policies (global → Assembly Line → pipeline → stage) | FR24.6 |
| Model success tracking and routing | FR20.4 (enhancement) |
| Adversarial reviewer feedback loop | FR21.5, FR21.6 |
| Cross-pipeline traceability | FR15.6 |
| KPI alerting | FR16.17 |
| Metrics export (OpenTelemetry / Prometheus) | FR18.8, FR18.9 |
| Infrastructure metrics (git, index, DAG) | FR17.7-FR17.9 |

### v0.3 — Advanced patterns

| Included | FR |
|----------|-----|
| Composable Assembly Lines | FR10.5 |
| Cross-repo Assembly Lines | FR10.6 |
| Issue tracker integration (Linear, Jira, GitHub Issues) | OQ6 |
| Language-aware DAG beyond Go/TypeScript | FR14.6 |
| Anomaly detection on operational metrics | FR18.12 |

---

## Appendix A: `.factory/` Directory Structure

```
.factory/
├── factory.yaml                        # Factory configuration (gates, models, thresholds, limits)
├── INDEX.yaml                          # Derived artifact — generated via `factory index`, not auto-committed
├── assembly-lines/                     # Reusable patterns (the moat)
│   ├── new-go-endpoint.yaml
│   ├── react-feature.yaml
│   └── db-migration.yaml
├── pipelines/                          # Active and completed pipeline runs
│   └── auth-flow-2026-03-30/
│       ├── prd.md                      # Refinery output
│       ├── architecture.md             # Foundry output
│       ├── tasks.md                    # Planner output
│       ├── validation-report.md        # Validator output
│       ├── traceability.yaml           # Requirement -> work order -> commit -> test mapping
│       └── run.yaml                    # Pipeline metadata (status, stage, cost, gates, timestamps)
├── drift/                              # Drift detection reports
│   └── latest.md
├── decisions/                          # ADRs generated/updated by factory
│   ├── 001-websocket-over-sse.md
│   └── 002-sqlite-vec-choice.md
└── graph/                              # Codebase dependency DAG (not committed — .gitignore'd)
    └── deps.json                       # Generated via `factory graph`

# Not committed (in .gitignore):
# .factory/graph/                       # Dependency DAG cache
# .factory/index.db                     # Semantic index (SQLite-vec)
# .factory/logs/                        # Structured logs (JSON)
# .factory/traces/                      # OpenTelemetry trace exports
```

## Appendix B: Pipeline Branch Lifecycle

```
main
 └── factory/auth-flow-2026-03-30
      ├── commit 1: [refinery] PRD generated
      │   Factory-Stage: refinery
      │   Factory-Confidence: 0.85
      ├── commit 2: [refinery] PRD approved        ← human approval
      ├── commit 3: [foundry] architecture generated
      ├── commit 4: [foundry] architecture approved ← human approval
      ├── commit 5: [planner] 14 work orders generated
      ├── commit 6: [planner] task breakdown approved ← human approval
      ├── commit 7: [assembler] WO-1: auth handler + tests
      │   Factory-Work-Order: WO-1
      │   Factory-Model: claude-opus-4-6
      │   Factory-Confidence: 0.91
      │   Factory-Cost: $0.47
      │   Factory-Assembly-Line: new-go-endpoint@v3
      │   Factory-Trace-ID: abc123def456
      │   Factory-Span-ID: wo1-attempt-1
      ├── commit 8: [assembler] WO-2: middleware + tests
      ├── ...
      ├── commit 20: [validator] all 5 layers passed
      └── PR → main                                 ← final human gate
          Auto-generated description with:
          - PRD summary
          - Architecture decisions
          - Validation results
          - Coverage numbers
          - Security scan output
```

## Appendix C: Assembly Line Format

```yaml
# .factory/assembly-lines/new-go-endpoint.yaml
name: new-go-endpoint
description: Add a new HTTP endpoint with auth, validation, tests, and docs
version: 5

stages:
  - name: scaffold
    actions:
      - add handler function to router
      - add request/response types
      - add axisauth middleware
      - add input validation
    context:
      - .claude/rules/backend.md
      - packages/contracts/openapi.yaml

  - name: test
    actions:
      - generate table-driven unit tests
      - generate integration test with real HTTP server
    quality:
      coverage_target: 85%

  - name: contract
    actions:
      - update OpenAPI spec in packages/contracts/
      - verify client surfaces flagged for update

  - name: verify
    model: different_from_generator
    checks: [lint, security, spec-compliance]

# Metrics are NOT stored here — derived from git history at query time:
#   git log --grep="Factory-Assembly-Line: new-go-endpoint"
# This avoids self-reported metrics and ensures accuracy.

evolution:
  - version: 1
    date: 2026-04-01
    commit: abc123
    note: "Initial extraction from auth-flow pipeline"
  - version: 3
    date: 2026-04-15
    commit: def456
    note: "Added input validation stage after 3 failures on PATCH"
  - version: 5
    date: 2026-05-02
    commit: 789abc
    note: "Added OpenAPI sync check — caught by code review on PR #47"
```

## Appendix D: Factory Configuration Format

```yaml
# .factory/factory.yaml
version: 1

gates:
  refinery:   { human_approval: always }
  foundry:    { human_approval: always }
  planner:    { human_approval: always }
  assembler:  { human_approval: on_low_confidence, confidence_threshold: 0.7 }
  validator:  { human_approval: on_failure }
  deployer:   { human_approval: always }

models:
  generation: claude-opus-4-6
  review: gemini-2.5-pro
  security: claude-opus-4-6
  validation_layers_1_3: claude-haiku-4-5    # Cheaper model for lint/test/scan
  embedding: local                            # Local model for semantic index

quality:
  coverage_minimum: 85
  security_scan: required
  multi_model_review: required_for: [auth, crypto, data_access]
  max_work_order_scope: 3  # files

context:
  max_tokens_per_work_order: 100000   # 100K tokens
  warn_at: 80000                       # Warn at 80K

limits:
  max_cost_per_pipeline: 50.00        # USD
  max_cost_per_day: 200.00
  max_cost_per_month: 2000.00
  auto_pause_at_percent: 80           # Pause pipeline at 80% of budget

workers:
  pool_size: 5                         # Max parallel workers
  execution_mode: api                  # api (direct model calls) | agent (Claude Code/Cursor via CLI)
  worker_timeout: 300                  # Seconds per work order
  worktree_isolation: true             # Each worker gets its own git worktree
  context_management:
    compaction_strategy: checkpoint     # checkpoint | result | split | handoff (FR20.8)
    context_usage_warn_percent: 80     # Coordinator triggers compaction at 80% context usage

adversarial_review:
  enabled: true
  model: gemini-2.5-pro               # Must differ from generation model
  review_scope: per_work_order         # per_work_order | per_stage

daemon:
  enabled: false                       # Set true to enable daemon mode
  watch_events: [gate_approval, push]  # Events that trigger daemon action
  # schedule: "*/15 * * * *"           # Optional: cron-style scheduled wake-ups

pre_work:
  enabled: true
  budget_percent: 10                   # Max 10% of pipeline budget for pre-work

gate_classifier:
  model: claude-haiku-4-5              # Lightweight model for risk classification
  auto_approve:                        # Global defaults (FR24.6 cascade: global level)
    refinery: never                    # Always require human for PRDs
    foundry: never                     # Always require human for architecture
    planner: never                     # Always require human for task breakdown
    assembler: low                     # Auto-approve LOW risk work orders
    validator: never                   # Validator gates are automated, not classified
    deployer: never                    # Always require human for deploys
  # Assembly Lines and pipelines can tighten these (never loosen) via FR24.6

assembly_lines:
  auto_suggest_after: 3
  require_review: true
  max_nesting: 2
  sources:
    - local: .factory/assembly-lines/

drift:
  trigger: pr_creation    # or: every_push
  fail_on_unscoped_files: warn
  fail_on_stale_requirements: block

graph:
  languages: [go, typescript]          # Phase 1 languages for DAG
  auto_update: true                    # Regenerate when Planner runs

# Tier 2 (Cloud) — opt-in
cloud:
  enabled: false                       # Set true to enable Tier 2
  provider: aws                        # Cloud provider for hosting
  index_on_push: true                  # Update index on git push (webhook)
  region: us-west-2

observability:
  log_level: info                      # debug | info | warn | error
  log_dir: .factory/logs/              # Local logs (not committed)
  log_retention_days: 30
  tracing:
    enabled: true
    export: local                      # local | otlp
    otlp_endpoint: ""                  # Set for Tier 2: e.g., tempo.internal:4317
  metrics:
    export: local                      # local | prometheus | otlp
    prometheus_endpoint: ""            # Set for Tier 2: e.g., :9090/metrics

hooks:                                   # FR26: Factory Lifecycle Hooks
  timeout: 30                            # Default hook timeout in seconds
  events:
    pre_stage:
      - command: ./scripts/notify-slack.sh
        mode: observe                    # observe = fire-and-forget, blocking = halt on failure
    post_stage:
      - command: ./scripts/collect-metrics.sh
        mode: observe
    on_gate_decision:
      - command: ./scripts/audit-log.sh
        mode: observe
    on_budget_threshold:
      thresholds: [50, 75, 90]           # Percentage thresholds (default: 50%, 75%, 90%)
      hooks:
        - command: ./scripts/budget-alert.sh
          mode: observe
    on_worker_failure:
      - command: ./scripts/collect-diagnostics.sh
        mode: observe
    # on_drift, on_pipeline_start, on_pipeline_complete,
    # on_pipeline_pause, on_pipeline_resume,
    # pre_work_order, post_work_order also supported

kpi_alerts:
  first_pass_yield_min: 0.80           # Alert if first-pass yield drops below 80%
  max_cycle_time_hours: 48             # Alert if pipeline takes > 48h
  cost_per_pipeline_warn: 40.00        # Alert if pipeline cost approaches cap
  webhook: ""                          # Optional webhook URL for alerts
```

## Appendix E: INDEX.yaml Format

```yaml
# .factory/INDEX.yaml — derived artifact, generated via `factory index`
# Not auto-committed. Regenerated from pipeline run.yaml files and git history.
# Human-readable summary: 2 active pipelines, 5 assembly lines, 3 decisions

pipelines:
  - name: auth-flow-2026-03-30
    status: active           # active | paused | stopped | merged
    stage: assembler         # current stage
    branch: factory/auth-flow-2026-03-30
    created: 2026-03-30T09:00:00Z
    updated: 2026-03-30T14:30:00Z
    work_orders: { total: 14, completed: 8, failed: 0 }
    cost: { total: 12.47, budget: 50.00 }
    checkpoint: commit_abc123   # resume point if paused

  - name: billing-integration
    status: paused
    stage: assembler
    pause_reason: "Cost limit reached (80% of $50 budget)"
    branch: factory/billing-integration
    created: 2026-03-29T10:00:00Z
    updated: 2026-03-30T11:00:00Z
    cost: { total: 40.12, budget: 50.00 }
    checkpoint: commit_def456

assembly_lines:
  - name: new-go-endpoint
    version: 5
    # Metrics below are derived from git history, not stored in assembly line YAML
    pass_rate: 0.87         # computed from: git log --grep="Factory-Assembly-Line: new-go-endpoint"
    total_runs: 23
    last_used: 2026-03-30T14:00:00Z

  - name: react-feature
    version: 2
    pass_rate: 0.92
    total_runs: 11
    last_used: 2026-03-28T16:00:00Z

decisions:
  - name: 001-websocket-over-sse
    date: 2026-03-15
  - name: 002-sqlite-vec-choice
    date: 2026-03-20
```

## Appendix F: Mapping to Manufacturing Revolutions


| Manufacturing Principle | Factory Implementation |
|------------------------|----------------------|
| **Arkwright: The system is the invention** | Six-stage pipeline with quality gates, repo as knowledge store |
| **Arkwright: Division of labor** | Specialized agents per stage (PM, Architect, Planner, Engineer, Reviewer) |
| **Ford: Task decomposition** | Atomic work orders scoped to 1-3 files, one commit each |
| **Ford: Interchangeable parts** | Assembly Lines produce consistent structure across repos |
| **Ford: Assembly line** | Assembly Lines — reusable, git-tracked, reviewable workflows |
| **Toyota: Jidoka** | Confidence-based escalation, generator-critic loops, `git revert` on failure |
| **Toyota: Andon cord** | Quality gates halt pipeline; Validator rejects -> revert and regenerate |
| **Toyota: Kaizen** | Assembly Lines improve through PRs — continuous improvement via code review |
| **Toyota: Kanban** | Work orders pulled by available agents, DAG controls flow |
| **Toyota: 8th waste** | Engineers improve the factory (Assembly Lines, gate policies) instead of writing boilerplate |

## Appendix G: Competitive Positioning

| Competitor | What They Do | What They Miss | Software Factory Advantage |
|-----------|-------------|---------------|--------------------------|
| **8090 Software Factory** | Most complete pipeline (Refinery-Foundry-Planner-Assembler-Validator) | Proprietary Knowledge Graph, vendor lock-in, cloud-only | Repo-native knowledge store, zero lock-in, runs on developer's machine |
| **Cursor** ($29B) | AI-augmented IDE, agent mode | No outer loop (requirements, planning, verification) | Full pipeline, specification-code sync, Assembly Lines |
| **Devin** ($10.2B) | Autonomous coding agent | Task-by-task, no institutional knowledge | Git-tracked Assembly Lines, drift detection, pattern learning |
| **Factory.ai** | Workflow-focused "Droids" | Not full SDLC, no specification management | End-to-end from PRD to PR, specs co-located with code |
| **GitHub Copilot** | Code completion at scale | Autocomplete only, no architecture or verification | Full factory pipeline with quality gates |

**Core differentiator:** Knowledge lives in the repo, not a vendor's database. Fork the repo, get the full factory. Stop using the tool, keep every pattern and decision in git history forever. Zero lock-in is the adoption strategy.

## Appendix I: SQLite Schema (FR27.3)

Schema mirrors Temporal's durable execution model with Factory nomenclature. JSON columns are intentional over normalized tables — the primary access pattern is "load all state for a pipeline" (single query + JSON parse), not "find all pipelines that modify file X" (which would need normalization). SQLite's `json_extract()` covers ad-hoc queries when needed.

```sql
-- Maps to Temporal: Workflow
-- One row per pipeline run. Primary orchestration state.
CREATE TABLE pipeline_runs (
    id              TEXT PRIMARY KEY,       -- e.g. "auth-flow-2026-04-02"
    status          TEXT NOT NULL,          -- active/waiting/paused/blocked/stopped/completed/error
    current_stage   TEXT,                   -- current or last-executed stage name
    branch          TEXT NOT NULL,          -- git branch: "factory/<id>"
    input           TEXT,                   -- original user input to Refinery
    output          TEXT,                   -- final structured result (JSON) after Deployer
    created_at      TEXT NOT NULL,          -- ISO 8601 timestamp
    updated_at      TEXT NOT NULL,          -- ISO 8601, updated on every state change
    last_activity_at TEXT NOT NULL,         -- ISO 8601, updated on heartbeat (FR28.3)
    checkpoint      TEXT,                   -- last successful commit hash for resume
    pause_reason    TEXT                    -- why paused/blocked (human-readable)
);

-- Maps to Temporal: Activity
-- One row per stage execution attempt. Re-attempts create new rows.
CREATE TABLE stage_executions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    pipeline_id     TEXT NOT NULL REFERENCES pipeline_runs(id),
    stage           TEXT NOT NULL,          -- refinery/foundry/planner/assembler/validator/deployer
    status          TEXT NOT NULL,          -- pending/active/completed/failed/blocked
    attempt         INTEGER NOT NULL DEFAULT 1,  -- increments on retry
    input           TEXT,                   -- stage-specific input context (JSON)
    output          TEXT,                   -- structured JSON summary (FR27.6):
                                            --   { "artifacts": ["path/to/file.md"],
                                            --     "metrics": { "tokens": 1500, "duration_ms": 12000 },
                                            --     "stage_data": { ... stage-specific ... } }
    error           TEXT,                   -- error message if failed
    started_at      TEXT,                   -- ISO 8601
    completed_at    TEXT,                   -- ISO 8601
    timeout_seconds INTEGER                 -- per-stage timeout from config (FR28.1)
);

-- Maps to Temporal: Child Workflow
-- One row per work order. Assembler stage decomposes into multiple work orders.
CREATE TABLE work_orders (
    id                  TEXT PRIMARY KEY,   -- e.g. "WO-001"
    pipeline_id         TEXT NOT NULL REFERENCES pipeline_runs(id),
    stage_execution_id  INTEGER REFERENCES stage_executions(id),
    status              TEXT NOT NULL,      -- pending/active/completed/failed/blocked
    description         TEXT,               -- work order description
    files               TEXT,               -- JSON array of target file paths
                                            --   e.g. ["cmd/login.go", "cmd/login_test.go"]
                                            --   JSON chosen over normalized table: primary access is
                                            --   "load all WOs for a pipeline", not "find WOs by file"
    dependencies        TEXT,               -- JSON array of prerequisite WO IDs
                                            --   e.g. ["WO-001", "WO-002"]
    attempt             INTEGER NOT NULL DEFAULT 1,
    rejection_count     INTEGER NOT NULL DEFAULT 0,  -- FR7.6: incremented on REWORK,
                                                      -- escalates to FAIL at max_rejection_cycles
    commit_hash         TEXT,               -- git commit hash on success
    tokens_used         INTEGER,            -- total tokens (input + output) across attempts
    error               TEXT,               -- last error message
    feedback            TEXT,               -- JSON array of retry feedback strings from Generator-Critic
                                            --   e.g. ["missing error handling", "no input validation"]
                                            --   each entry = one rejection cycle's feedback
    created_at          TEXT NOT NULL,
    completed_at        TEXT
);

-- Maps to Temporal: Task Queue
-- Pending work items. Coordinator reads from this to dispatch work.
CREATE TABLE job_queue (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    pipeline_id     TEXT NOT NULL REFERENCES pipeline_runs(id),
    stage           TEXT,                   -- target stage name
    work_order_id   TEXT,                   -- NULL for stage-level jobs, set for WO-level
    status          TEXT NOT NULL,          -- pending/active/completed/failed
    scheduled_at    TEXT NOT NULL,          -- when job was enqueued
    started_at      TEXT,                   -- when execution began
    completed_at    TEXT                    -- when execution finished
);

-- Indexes for common queries
CREATE INDEX idx_pipeline_status ON pipeline_runs(status);
CREATE INDEX idx_stage_pipeline ON stage_executions(pipeline_id, stage);
CREATE INDEX idx_wo_pipeline ON work_orders(pipeline_id);
CREATE INDEX idx_wo_status ON work_orders(status);
CREATE INDEX idx_job_status ON job_queue(status);
CREATE INDEX idx_job_pipeline ON job_queue(pipeline_id);
```

**`completeJob()` transaction pattern:**
```sql
BEGIN;
    UPDATE work_orders SET status='completed', commit_hash=$hash,
           tokens_used=$tokens, completed_at=$now WHERE id=$wo_id;
    UPDATE stage_executions SET output=$structured_json
           WHERE id=$se_id;
    UPDATE pipeline_runs SET last_activity_at=$now, checkpoint=$hash
           WHERE id=$pipeline_id;
    INSERT INTO job_queue (pipeline_id, work_order_id, status, scheduled_at)
           VALUES ($pipeline_id, $next_wo_id, 'pending', $now);
COMMIT;
-- If any step fails, entire transition rolls back. Pipeline never in inconsistent state.
```

## Appendix H: Reviewer Feedback Log

| Date | Reviewer | Feedback | Decision | Rationale |
|------|----------|----------|----------|-----------|
| 2026-04-02 | Rex | Add local database (SQLite) for orchestration state alongside git artifacts | **Partially accepted.** v0.0: StateStore interface with file-backed impl. v0.1: SQLite impl. | Rex is right that `run.yaml` lacks atomic guarantees and queryable state. But SQLite adds an external dependency (pure-Go driver) that conflicts with stdlib-only constraint. The interface abstraction gives us the clean upgrade path without the v0.0 dependency. |
| 2026-04-02 | Rex | Ship `factory ui` web dashboard from day one | **Deferred to v0.1.** | UI matters for AWS multi-tenant. Doesn't matter for single-user CLI tool. Would double v0.0 scope. Ship with server mode. |
| 2026-04-02 | Rex | Production-grade error handling: stale detection, orphan recovery, escalation routing, transient classification, health monitoring | **Split.** v0.0: stale detection, transient error classification, rejection cycle limits. v0.1: orphan recovery, health monitoring, escalation routing. | Stale detection and transient classification are genuinely v0.0 — without them the factory hangs on API issues. Orphan recovery needs the database (v0.1). Health monitoring and escalation routing need multiple concurrent pipelines to matter. |
