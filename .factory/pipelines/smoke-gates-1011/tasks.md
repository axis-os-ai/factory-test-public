# Analysis

## Subsystem Identification
The architecture describes a single-component system: one Go binary with one HTTP handler. The only meaningful decomposition is:
1. Module initialization (go.mod — prerequisite infrastructure)
2. The main server implementation (cmd/healthz/main.go)
3. Test validation (integration test confirming the server behaves correctly)

## Dependency Order
1. `go.mod` must exist before any Go code can be built or tested
2. `main.go` depends on `go.mod`
3. Tests depend on `main.go`

## Size Check
Three tasks total — appropriate for a single-file system. Merging any further would eliminate testability checkpoints; splitting further would be artificial.

---

# Task Breakdown (tasks.md)

## WO-001 — Initialize Go Module

**Goal**: Create the `go.mod` file that enables module-aware builds. This resolves OQ-1 from the architecture: `go.mod` is treated as infrastructure metadata, not application code.

**Files**:
- `go.mod`

**Verification**: `go mod verify` succeeds; `go build ./...` does not fail with "no Go files" or module errors.

---

## WO-002 — Implement Healthcheck HTTP Server

**Goal**: Implement `cmd/healthz/main.go` — the single-file Go binary that starts an HTTP server on `:8080` with a dedicated `ServeMux`, registers a `/healthz` handler that writes `200 ok\n`, and calls `log.Fatal` on any `ListenAndServe` error.

**Constraints from architecture**:
- Use `http.Server{}` struct explicitly (FR-006 / §9.3)
- Use `http.NewServeMux()`, not `DefaultServeMux` (§9.5)
- No third-party dependencies
- `log.Fatal` for fatal errors (§9.4)
- No method filtering (§9.2)

**Files**:
- `cmd/healthz/main.go`

**Dependencies**: WO-001

**Verification**: `go build ./cmd/healthz` produces a binary; running it and issuing `curl -s http://localhost:8080/healthz` returns `ok\n` with HTTP 200.

---

## WO-003 — Write Integration Tests

**Goal**: Write a Go test file that starts the server in-process (using `httptest.NewServer` or by binding to a random port), issues HTTP requests, and asserts the contract:
- `GET /healthz` → 200, body `ok\n`
- `GET /other` → 404
- Non-GET method (`POST /healthz`) → 200, body `ok\n` (confirming no method filtering)

Because `main.go` is `package main` and the handler is not exported, the test must either (a) extract the handler and mux construction into a testable helper function within `package main`, or (b) use `httptest` against the mux directly. The implementation in WO-002 should expose a `newMux() *http.ServeMux` package-level function (unexported from `main` package perspective but accessible within `package main` tests) to enable this.

**Note**: WO-002 must wire `newMux()` into `main()` so the test and production path share the same handler registration logic.

**Files**:
- `cmd/healthz/main_test.go`

**Dependencies**: WO-002

**Verification**: `go test ./cmd/healthz/...` passes with all assertions green.

---

```yaml:work-orders
- id: WO-001
  description: "Initialize the Go module by creating go.mod with module path and minimum Go version directive. This is prerequisite infrastructure required for all builds and tests. Module path should be a simple local path (e.g., 'healthz'). No go.sum is needed since there are zero external dependencies."
  files:
    - "go.mod"
  dependencies: []
  status: pending

- id: WO-002
  description: "Implement cmd/healthz/main.go: a single-file Go binary (package main) that constructs a local http.ServeMux via a newMux() function, registers a /healthz handler that writes status 200 and body 'ok\\n', constructs an explicit http.Server{Addr: ':8080', Handler: mux}, and calls log.Fatal on any error returned by server.ListenAndServe(). The newMux() helper must be defined at package level so it is accessible to tests in the same package. No third-party imports. Imports: 'log' and 'net/http' only."
  files:
    - "cmd/healthz/main.go"
  dependencies:
    - WO-001
  status: pending

- id: WO-003
  description: "Write cmd/healthz/main_test.go (package main) containing integration tests using net/http/httptest.NewServer(newMux()). Assert: (1) GET /healthz returns status 200 and body 'ok\\n'; (2) GET /notfound returns status 404; (3) POST /healthz returns status 200 and body 'ok\\n' confirming no method filtering. Use standard library only: 'net/http', 'net/http/httptest', 'io', 'testing'."
  files:
    - "cmd/healthz/main_test.go"
  dependencies:
    - WO-002
  status: pending
```