# Master Test Plan

## Language & Runtime

- All production code is written in **Go** (minimum Go 1.20).
- Only the **Go standard library** may be imported in production code; no third-party modules.

## Test Tiers

| Tier | Tool | Scope |
|------|------|-------|
| Static analysis | `go vet ./...` | All packages |
| Race-detected unit/integration tests | `go test -race ./...` | All packages |
| Security scanning | `gosec ./...` | All packages |
| Spec compliance | Manual / automated mapping of PRD FRs → implementation | Per pipeline |

All four tiers must pass before a pipeline is considered complete.

## Coverage Targets

- Every new package must have a corresponding `_test.go` file in the same directory.
- Tests must cover, at minimum, the happy path and the primary error/404 path for each handler or exported function.

## Mocking Policy

- Prefer `net/http/httptest` for HTTP handler tests; no third-party mocking libraries.

## Edge-Case Categories

The following edge-case categories must be considered for every HTTP service feature:

1. **Happy path** – expected status code and exact response body.
2. **Unknown routes** – unregistered paths must return HTTP 404 with the Go default body.
3. **Content-Type** – response headers must match the declared or Go-default content type.

## Spec Compliance Layer

Each pipeline validation report must include a numbered mapping of every functional requirement (FR) from the PRD to its implementation location, with a COMPLIANT / NON-COMPLIANT verdict per FR. The pipeline is blocked until all FRs are COMPLIANT.
