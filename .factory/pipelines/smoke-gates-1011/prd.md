

I'll reason through this before writing the PRD.

**SCOPE**: Very narrow — a single Go binary with one HTTP endpoint. No existing Go code in the repo to conform to, so conventions are established fresh. The constraint "do not modify any other files" is explicit.

**USERS**: Operators/infrastructure running health checks against the service.

**CAPABILITIES**: Start HTTP server, respond to GET /healthz with "ok\n" and 200.

**CONSTRAINTS**: Single file at exact path. Port 8080. Go standard library only (no deps needed). Must define `func main`.

**QUALITY ATTRIBUTES**: Deterministic response content and status code. Graceful behavior around startup.

**RISKS**: Minimal — this is a leaf binary with no dependencies. Only real question is graceful shutdown, which the user didn't mention.

---

# PRD: Go HTTP Healthcheck Server

## 1. Overview

### Problem Statement
The repository currently contains no runnable service. Infrastructure tooling (container orchestrators, load balancers, monitoring probes) requires a health-check endpoint to determine whether a process is alive and ready to serve traffic.

### Product Vision
Provide a minimal, self-contained Go HTTP server whose sole purpose is to expose a health-check endpoint. This binary serves as the foundational entry point for the service and can be extended later.

### Scope Boundary
This PRD covers **exactly one new file** (`cmd/healthz/main.go`) containing a complete, runnable `main` package. No other files in the repository are created or modified.

## 2. User Personas and Goals

| Persona | Goal |
|---|---|
| **Infrastructure Operator** | Issue an HTTP request to a well-known endpoint and receive a deterministic response that confirms the process is running and listening. |
| **Developer** | Run `go run cmd/healthz/main.go` with zero configuration and have a working server immediately. |

## 3. Functional Requirements

| ID | Requirement | Source |
|---|---|---|
| **FR-001** | The file `cmd/healthz/main.go` SHALL declare `package main` and define a `func main` entry point. | Explicit |
| **FR-002** | When executed, the program SHALL start an HTTP server that binds to TCP port `8080` on all interfaces (`:8080`). | Explicit |
| **FR-003** | The server SHALL register a handler for the path `/healthz`. | Explicit |
| **FR-004** | When the server receives an HTTP `GET` request to `/healthz`, it SHALL respond with HTTP status code `200`. | Explicit |
| **FR-005** | The response body for a `GET /healthz` request SHALL be the exact byte sequence `ok\n` (three bytes: `o`, `k`, `0x0A`). | Explicit |
| **FR-006** | The server SHALL use Go's `net/http` standard library `http.Server` struct to start the listener (not the `http.ListenAndServe` convenience function). | Explicit — user specified "an http.Server" |
| **FR-007** | No files other than `cmd/healthz/main.go` SHALL be created or modified. | Explicit |

### Acceptance Tests

- **AT-FR-002**: Start the binary; `netstat`/`ss` confirms a listener on `0.0.0.0:8080` (or `:::8080`).
- **AT-FR-004 / AT-FR-005**: `curl -i http://localhost:8080/healthz` returns status `200` with body `ok\n`.
- **AT-FR-006**: Source inspection confirms an `http.Server{}` literal is constructed and its `ListenAndServe` method is called.

## 4. Non-Functional Requirements

| ID | Requirement | Threshold |
|---|---|---|
| **NFR-001** | The server SHALL be ready to accept connections within **2 seconds** of process start on commodity hardware. | Time-to-ready < 2 s |
| **NFR-002** | The `/healthz` response latency SHALL be < **5 ms** at p99 under zero concurrent load. | p99 < 5 ms |
| **NFR-003** | The binary SHALL compile with **only the Go standard library** (no third-party dependencies). | `go build` succeeds with no `go.mod` `require` directives beyond the module declaration, or with no `go.mod` at all if run via `go run`. |
| **NFR-004** | The source file SHALL be valid Go that compiles without errors or warnings under `go vet`. | Zero `go vet` findings |

## 5. Constraints and Dependencies

| Type | Detail |
|---|---|
| **Language** | Go (version implied by repository; no minimum specified — see Open Questions) |
| **File path** | Must be exactly `cmd/healthz/main.go` |
| **Port** | Hard-coded `:8080` — no configuration mechanism required |
| **Dependencies** | Go standard library only |
| **Repository** | No existing Go module (`go.mod`) is present — see Open Questions |

## 6. Out of Scope

- Graceful shutdown / signal handling
- Configurable port or address (environment variables, flags)
- Logging or structured output
- TLS / HTTPS
- Additional endpoints (readiness, liveness, metrics, etc.)
- `go.mod` / `go.sum` file creation or management
- Dockerfile or build scripts
- Handling of HTTP methods other than GET on `/healthz` (behavior for POST, etc. is left to Go's default multiplexer)
- Tests file (`main_test.go` or similar)

## 7. Success Criteria

| # | Observable Outcome |
|---|---|
| 1 | `go run cmd/healthz/main.go` starts without error and listens on port 8080. |
| 2 | `curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/healthz` outputs `200`. |
| 3 | `curl -s http://localhost:8080/healthz` outputs exactly `ok` followed by a newline. |
| 4 | No files other than `cmd/healthz/main.go` are added or changed in the repository. |

## 8. Open Questions

| # | Question | Impact if Unresolved |
|---|---|---|
| OQ-1 | The repository has no `go.mod`. Should one be created to make `go run` / `go build` work in module-aware mode, or is the intent to rely on `GOPATH` mode? The constraint "do not modify any other files" suggests no `go.mod`, but modern Go (≥ 1.16) requires module mode by default. | Build may fail without a `go.mod`. This contradicts the "no other files" constraint. Architecture team must resolve. |
| OQ-2 | What is the minimum supported Go version? | Determines available standard-library APIs (e.g., `http.Server.Addr` has existed since Go 1.0, so risk is low). |
| OQ-3 | Should non-GET methods to `/healthz` return `405 Method Not Allowed`, or is the default Go mux behavior (serve all methods) acceptable? | Affects strictness of the health-check contract. Currently left to default behavior per Out of Scope. |