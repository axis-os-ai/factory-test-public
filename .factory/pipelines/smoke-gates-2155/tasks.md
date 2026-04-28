# Task Breakdown: Go HTTP Healthcheck Server

## Analysis

**Subsystems:**
1. Module scaffolding (prerequisite for `go build`)
2. Handler + mux wiring (`cmd/healthz/main.go`)
3. Test suite (`cmd/healthz/main_test.go`)

**Dependency order:**
- `go.mod` must exist before any Go file can be compiled or tested
- `main.go` (handler + mux + entry point) must exist before tests can reference `newMux()`
- `main_test.go` depends on `main.go` being complete

**Size check:** The architecture specifies exactly two files plus a `go.mod`. Three work orders is the correct granularity — merging any two would violate the "independently testable" constraint; splitting further would be over-decomposition.

**DAG validation:** WO-001 → WO-002 → WO-003. No cycles. No forward references.

---

## Tasks

### WO-001 — Go module initialization

Create `go.mod` at the repository root to establish the module path and minimum Go version. This is a prerequisite for all subsequent compilation and testing.

**Files:** `go.mod`
**Verification:** `go env GOMOD` returns the file path; `go mod verify` exits 0.

---

### WO-002 — Production server implementation (`main.go`)

Implement `cmd/healthz/main.go` containing:
- `healthzHandler(w http.ResponseWriter, r *http.Request)` — writes status 200 and body `ok\n`
- `newMux() *http.ServeMux` — creates an explicit mux, registers `healthzHandler` on `/healthz`, returns it
- `main()` — calls `newMux()`, passes result to `http.ListenAndServe(":8080", mux)`, calls `log.Fatal` on error

**Files:** `cmd/healthz/main.go`
**Dependencies:** WO-001
**Verification:** `go build ./cmd/healthz` exits 0; manual `curl localhost:8080/healthz` returns `200 ok\n` when run.

---

### WO-003 — Test suite (`main_test.go`)

Implement `cmd/healthz/main_test.go` containing tests that:
- Call `newMux()` and use `httptest.NewRecorder` to assert `/healthz` returns status 200, body `ok\n`, and `Content-Type: text/plain; charset=utf-8`
- Assert that an unregistered path (e.g., `/`) returns status 404 with Go's default body

**Files:** `cmd/healthz/main_test.go`
**Dependencies:** WO-002
**Verification:** `go test ./cmd/healthz/...` exits 0 with all tests passing.

---

```yaml:work-orders
- id: WO-001
  description: "Create go.mod at the repository root with an appropriate module path and minimum Go version (1.20). This is required for all subsequent go build and go test invocations."
  files:
    - "go.mod"
  dependencies: []
  status: pending

- id: WO-002
  description: "Implement cmd/healthz/main.go containing: (1) healthzHandler — an http.HandlerFunc that unconditionally writes status 200 and body 'ok\\n'; (2) newMux — a package-level function that creates an explicit http.ServeMux, registers healthzHandler on /healthz, and returns the mux; (3) main — calls newMux(), passes the result to http.ListenAndServe(\":8080\", mux), and calls log.Fatal on any returned error."
  files:
    - "cmd/healthz/main.go"
  dependencies:
    - WO-001
  status: pending

- id: WO-003
  description: "Implement cmd/healthz/main_test.go using Go's testing and net/http/httptest packages. Tests must: (1) call newMux() and use httptest.NewRecorder to verify GET /healthz returns status 200, body 'ok\\n', and Content-Type 'text/plain; charset=utf-8'; (2) verify that a request to an unregistered path returns status 404 with Go's default 404 body. No real TCP port is bound."
  files:
    - "cmd/healthz/main_test.go"
  dependencies:
    - WO-002
  status: pending
```