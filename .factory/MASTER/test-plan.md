# Master Test Plan

## Language & Toolchain

- **Language**: Go (standard library only unless explicitly approved)
- **Build gate**: code must compile without errors under `go vet`

## Test Tiers

All pipelines must attempt the following tiers in order. A tier may be marked
**SKIPPED** only when the required tool is unavailable in the execution
environment; the reason must be recorded in the per-pipeline validation report.

| # | Tier | Tool / Command | Blocking? |
|---|------|----------------|-----------|
| 1 | Static analysis | `go vet ./...` | Yes |
| 2 | Automated tests (race detector) | `go test -race ./...` | Yes |
| 3 | Security scanning | `gosec ./...` | Yes |
| 4 | Spec compliance | manual / automated review against PRD & architecture | Yes |

## Coverage Targets

- Every functional requirement (FR-*) listed in a pipeline's PRD must reach
  **COMPLIANT** status in the spec-compliance layer before the pipeline is
  considered passing.
- Non-functional requirements (NFR-*) that cannot be verified statically must
  be explicitly marked **NEEDS_HUMAN_VERIFICATION** and tracked for runtime
  validation outside the automated pipeline.

## Mocking Exceptions

- No mocking exceptions have been granted yet. Any future exception must be
  recorded here with a rationale before it is used in a pipeline.

## Edge-Case Categories

### Runtime / Performance NFRs
Requirements such as startup latency, p99 response time, and throughput cannot
be asserted by static or unit-test tooling alone. These must be:
1. Flagged as **NEEDS_HUMAN_VERIFICATION** in the per-pipeline report.
2. Verified manually or via a dedicated load/integration test suite before
   the feature is considered production-ready.

## General Conventions

- Only Go standard library packages may be used unless a third-party dependency
  is explicitly approved and recorded in the pipeline's architecture document.
- Source files must pass `go vet` with zero warnings.
- Per-pipeline validation reports must record SKIPPED tiers with a reason;
  they must not silently omit a tier.
