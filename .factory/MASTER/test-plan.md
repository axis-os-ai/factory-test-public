# Master Test Plan

## Test Tiers

All pipelines in this repository must pass the following tiers before a feature is considered complete.

### Tier 1 — Static Analysis
- Tool: `go vet ./...`
- Purpose: Catch common correctness issues at compile time.
- Required: Yes (skip only when toolchain is unavailable in CI environment; must be re-enabled before merge).

### Tier 2 — Automated Testing with Race Detection
- Tool: `go test -race ./...`
- Purpose: Verify correctness and detect data races across all packages.
- Required: Yes (skip only when toolchain is unavailable in CI environment; must be re-enabled before merge).

### Tier 3 — Security Scanning
- Tool: `gosec ./...`
- Purpose: Identify common security vulnerabilities in Go source code.
- Required: Yes (skip only when toolchain is unavailable in CI environment; must be re-enabled before merge).

### Tier 4 — Spec Compliance
- Purpose: Verify that the implementation satisfies every functional requirement (FR-*) and non-functional requirement (NFR-*) stated in the pipeline's PRD and architecture documents.
- Method: Manual or automated review against the PRD and architecture artifacts.
- Required: Yes. A pipeline may not be marked complete unless all FRs and NFRs are COMPLIANT.

## Coverage Targets

- All new packages must have accompanying `_test.go` files.
- Tests must exercise the primary happy path and any explicitly documented error paths.

## Dependency Policy

- Production code must use only the Go standard library unless a dependency is explicitly approved in the pipeline's architecture document.
- Test code may use lightweight test helpers from the standard library (`testing`, `net/http/httptest`, etc.) without additional approval.

## Mocking Policy

- Prefer the real implementation over mocks when the standard library provides a suitable in-process alternative (e.g., `net/http/httptest` for HTTP servers).
- External I/O (network calls to third-party services, file system side-effects) must be abstracted behind an interface so tests can substitute a mock or stub.

## Edge-Case Categories

The following edge-case categories must be considered for every feature:

1. **Invalid HTTP methods** — handlers must reject or ignore methods other than those explicitly supported.
2. **Startup and shutdown lifecycle** — binaries that bind ports must handle OS signals (e.g., `SIGTERM`) gracefully where the PRD requires it.
3. **Response contract** — status code, headers, and body must exactly match the specification; off-by-one or encoding differences are defects.
