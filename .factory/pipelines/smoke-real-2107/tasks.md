## Analysis

**Subsystems:**
1. Go module foundation (`go.mod`)
2. Main server implementation (`cmd/healthz/main.go`)
3. Test suite (`cmd/healthz/main_test.go`)

**Dependency order:**
1. `go.mod` must exist before any Go code can compile
2. `main.go` implements the server (depends on `go.mod`)
3. `main_test.go` tests the server (depends on `main.go`)

**Size check:** This is a minimal 3-component system. Three tasks is correct — merging would produce an untestable monolith; splitting further would be over-decomposition.

**DAG validation:** WO-001 → WO-002 → WO-003. No cycles.

---

## tasks.md

# Implementation Tasks: Go HTTP Healthcheck Server

## WO-001 — Go Module Initialization

**Goal:** Create `go.mod` so the module compiles in Go module mode with no external dependencies.

**Files:**
- `go.mod`

**Verification:** `go mod verify` succeeds; `go build ./...` from repo root produces no "no Go files" or "cannot find module" errors (will error on missing source until WO-002, but module resolution itself is valid).

---

## WO-002 — Healthcheck Server Implementation

**Goal:** Implement `cmd/healthz/main.go` — a single-file Go HTTP server binding to `:8080`, registering `/healthz` on an explicit `ServeMux`, and responding `ok\n` with HTTP 200.

**Design constraints from architecture:**
- Use `http.Server{Addr: ":8080", Handler: mux}` struct (KDD-1, FR-009)
- Use `http.NewServeMux()` — not `DefaultServeMux` (KDD-2)
- Use `fmt.Fprint(w, "ok\n")` for response body (KDD-3)
- No method restriction on `/healthz` (KDD-4)
- `log.Fatal(err)` on `ListenAndServe` error (KDD-5)

**Files:**
- `cmd/healthz/main.go`

**Verification:** `go build ./cmd/healthz` succeeds and produces a binary; running the binary and issuing `curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/healthz` returns `200`.

---

## WO-003 — Healthcheck Server Tests

**Goal:** Implement `cmd/healthz/main_test.go` — tests that start the server on an ephemeral port (`:0`), issue HTTP requests, and assert correctness without requiring a fixed port or external tooling.

**Test cases:**
1. `GET /healthz` → status 200, body exactly `ok\n`
2. `GET /notfound` → status 404
3. `POST /healthz` → status 200 (all-methods behavior per KDD-4)

**Files:**
- `cmd/healthz/main_test.go`

**Verification:** `go test ./cmd/healthz/...` passes with all test cases green.

---

```yaml:work-orders
- id: WO-001
  description: "Create go.mod to initialize the Go module with no external dependencies, enabling module-mode compilation of cmd/healthz."
  files: ["go.mod"]
  dependencies: []
  status: pending

- id: WO-002
  description: "Implement cmd/healthz/main.go: HTTP server on :8080 with an explicit ServeMux, /healthz route returning 200 ok\\n via fmt.Fprint, and log.Fatal on ListenAndServe error. Uses http.Server struct (not convenience function) and http.NewServeMux (not DefaultServeMux)."
  files: ["cmd/healthz/main.go"]
  dependencies: ["WO-001"]
  status: pending

- id: WO-003
  description: "Implement cmd/healthz/main_test.go: table-driven tests that wire the handler directly to httptest.NewRecorder (no port binding required) and assert: GET /healthz returns 200 with body 'ok\\n'; GET /unknown returns 404; POST /healthz returns 200 (all-methods behavior)."
  files: ["cmd/healthz/main_test.go"]
  dependencies: ["WO-002"]
  status: pending
```