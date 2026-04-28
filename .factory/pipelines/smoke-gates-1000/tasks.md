## Analysis

**Subsystems:** Single component — a Go HTTP server in one file. The architecture is intentionally minimal.

**Dependencies:**
1. Module initialization (`go.mod`) — foundational, required for `go build`
2. Server implementation (`cmd/healthz/main.go`) — the single deliverable
3. Test validation — integration test confirming the HTTP contract

**Sizing check:** The architecture is ~25 lines of code across 1-2 files. Three tasks is the correct decomposition — fewer would skip the module foundation; more would be over-decomposition.

**DAG validation:** WO-001 → WO-002 → WO-003. No cycles.

---

## tasks.md

# Tasks: Go HTTP Healthcheck Server

## WO-001 — Go Module Initialization

Initialize the Go module for the repository. Creates `go.mod` at the repository root with module path and Go version declaration. This is the build prerequisite for all subsequent Go compilation.

**Verification:** `go mod verify` succeeds; `go build ./cmd/healthz` produces a meaningful error about missing source (not a module error).

---

## WO-002 — Healthcheck Server Implementation

Implement `cmd/healthz/main.go`: a single-file Go binary that registers a `/healthz` handler on an explicit `http.ServeMux`, constructs an `http.Server` on `:8080`, and calls `ListenAndServe`. The handler sets `Content-Type: text/plain; charset=utf-8`, writes HTTP 200, and writes body `ok\n`. Bind failure is handled via `log.Fatal`.

**Verification:** `go build ./cmd/healthz` succeeds with zero errors and zero warnings.

---

## WO-003 — Integration Test

Implement `cmd/healthz/main_test.go` using `net/http/httptest` to exercise the handler directly (no port binding required). Tests must assert: status 200, body exactly `ok\n`, and `Content-Type: text/plain; charset=utf-8`. A second test case asserts that a request to `/` returns 404.

**Verification:** `go test ./cmd/healthz/...` passes with all assertions green.

---

```yaml:work-orders
- id: WO-001
  description: "Initialize the Go module at the repository root. Create go.mod with an appropriate module path (e.g., github.com/org/repo or a placeholder) and the minimum required Go version (1.21+). No source files are created in this task."
  files:
    - "go.mod"
  dependencies: []
  status: pending

- id: WO-002
  description: "Implement cmd/healthz/main.go: single-file Go binary. Register healthzHandler (package-level func) on http.NewServeMux() at path /healthz. Handler sets Content-Type header to 'text/plain; charset=utf-8', calls w.WriteHeader(http.StatusOK), and writes []byte(\"ok\\n\"). Construct &http.Server{Addr: \":8080\", Handler: mux} and call log.Fatal(srv.ListenAndServe()). Imports: net/http, log."
  files:
    - "cmd/healthz/main.go"
  dependencies:
    - WO-001
  status: pending

- id: WO-003
  description: "Implement cmd/healthz/main_test.go using net/http/httptest. Test 1: invoke healthzHandler via httptest.NewRecorder, assert status 200, body \"ok\\n\", Content-Type \"text/plain; charset=utf-8\". Test 2: send GET / through the mux (constructed the same way as in main) via httptest.NewRecorder, assert status 404. Package must be package main to access healthzHandler and allow mux construction parity."
  files:
    - "cmd/healthz/main_test.go"
  dependencies:
    - WO-002
  status: pending
```