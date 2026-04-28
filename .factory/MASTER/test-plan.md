# Master Test Plan

## Language & Toolchain

- **Language**: Go
- **Build/test tool**: standard `go` toolchain

## Test Tiers

All pipelines must pass (or explicitly document a skip with justification) each of the following tiers in order:

| Tier | Tool | Purpose |
|------|------|---------|
| 1 — Static Analysis | `go vet ./...` | Catch suspicious constructs and common mistakes |
| 2 — Automated Testing | `go test -race ./...` | Unit/integration tests with race-condition detection |
| 3 — Security Scanning | `gosec ./...` | Identify known security anti-patterns |
| 4 — Spec Compliance | Manual / automated review | Verify all FR/NFR/SC items from the pipeline PRD |

## Coverage Targets

- Every new package must have accompanying `_test.go` files.
- Race detection (`-race`) is mandatory; tests must pass cleanly under the race detector.

## Mocking Exceptions

- Standard-library HTTP behaviour (e.g., `net/http` default `ServeMux` 404 responses, default `Content-Type` inference) is accepted as-is and does not require explicit mocking or stubbing.

## Edge-Case Categories

The following edge-case categories must be considered for every HTTP service feature:

1. **Unknown routes** — paths not registered must return `404 Not Found`.
2. **Non-GET methods on GET-only endpoints** — document whether the handler rejects or accepts them, consistent with the chosen mux behaviour.
3. **Response body exactness** — byte-level correctness of response bodies must be asserted in tests.
4. **Content-Type header** — the `Content-Type` of every response must be verified.

## Skipped-Tool Policy

When a required tool is unavailable in the execution environment, the tier is recorded as **SKIPPED** with an explicit note. A SKIPPED tier does not count as a failure for pipeline gating purposes, but must be resolved before a feature is considered production-ready.
