

I'll reason through this before writing the PRD.

**SCOPE**: Extremely narrow — a single Go binary with one HTTP endpoint. The constraint "do not modify any other files" means this is a standalone addition.

**USERS**: Operations/infrastructure teams checking service health, plus orchestrators (Kubernetes, load balancers).

**CAPABILITIES**: Serve a healthcheck response. That's it.

**CONSTRAINTS**: Specific file path, specific port, specific response body, specific status code. Very prescriptive input — the PRD should capture the behavioral contract precisely.

**RISKS**: Minimal given the simplicity. The main risk is scope creep.

---

# PRD: Go HTTP Healthcheck Server

## 1. Overview

### Problem Statement
The repository currently has no runtime health-check endpoint. Infrastructure orchestrators (Kubernetes liveness/readiness probes, load balancers, monitoring systems) need a lightweight HTTP endpoint to determine whether a process is alive and able to serve traffic.

### Product Vision
Provide a minimal, standalone Go binary that exposes a single HTTP health-check endpoint. The binary must be self-contained in a single new file with zero dependencies on other repository code.

### Scope Boundary
This effort covers **one new file** (`cmd/healthz/main.go`) containing a complete `func main` that starts an HTTP server. No existing files in the repository are created, modified, or deleted.

---

## 2. User Personas and Goals

| Persona | Goal |
|---|---|
| **Infrastructure Operator** | Configure orchestrator probes (e.g., Kubernetes `livenessProbe`) against a known HTTP endpoint to determine process liveness. |
| **Developer** | Run the healthcheck server locally to verify it compiles, starts, and responds correctly. |

---

## 3. Functional Requirements

| ID | Requirement | Source |
|---|---|---|
| **FR-001** | The system SHALL be defined entirely within a single new file located at `cmd/healthz/main.go`. | Explicit |
| **FR-002** | The file SHALL define a `func main` in `package main` that is the sole entry point of the binary. | Explicit |
| **FR-003** | On startup, the system SHALL begin listening for TCP connections on port `8080` on all network interfaces (bind address `:8080`). | Explicit |
| **FR-004** | The system SHALL accept HTTP `GET` requests at the path `/healthz`. | Explicit |
| **FR-005** | When a `GET /healthz` request is received, the system SHALL respond with HTTP status code `200 OK`. | Explicit |
| **FR-006** | When a `GET /healthz` request is received, the response body SHALL be exactly the four bytes `ok\n` (the string "ok" followed by a single newline character, U+000A). | Explicit |
| **FR-007** | The system SHALL use Go's `net/http` standard library `http.Server` type to serve requests (not the `http.ListenAndServe` convenience function). | Explicit — input specifies "starts an http.Server" |
| **FR-008** | No existing files in the repository SHALL be modified, created, or deleted as part of this change. | Explicit |

---

## 4. Non-Functional Requirements

| ID | Requirement | Threshold |
|---|---|---|
| **NFR-001** | **Startup latency**: The server SHALL be ready to accept connections within 2 seconds of process start on a standard development machine. | p99 < 2 s |
| **NFR-002** | **Response latency**: A `GET /healthz` request to a running server SHALL return a complete response in under 50 ms when the server is under no other load. | p99 < 50 ms |
| **NFR-003** | **Dependencies**: The binary SHALL depend only on the Go standard library. No third-party modules shall be required. | 0 third-party imports |
| **NFR-004** | **Binary size**: The compiled binary SHALL be a single statically-linkable Go executable (standard `go build` output). | Single artifact |

---

## 5. Constraints and Dependencies

| Type | Detail |
|---|---|
| **Language** | Go (version compatible with the repository's existing Go toolchain, if any; otherwise any stable Go release ≥ 1.21). |
| **File system** | Exactly one file added: `cmd/healthz/main.go`. No `go.mod` changes are in scope (see Open Questions). |
| **Port** | Hard-coded to `:8080`. No configuration mechanism is required. |
| **Repository policy** | No other files may be touched. |

---

## 6. Out of Scope

- Graceful shutdown / signal handling.
- Configurable bind address or port (environment variables, flags).
- Additional endpoints (readiness, metrics, version).
- Structured logging or any logging beyond what `http.Server` emits by default.
- TLS / HTTPS.
- Dockerfile, Makefile, CI pipeline changes, or deployment manifests.
- `go.mod` / `go.sum` modifications.
- Response content-type negotiation (plain text is sufficient).
- Handling of HTTP methods other than GET on `/healthz` (default server behavior is acceptable).

---

## 7. Success Criteria

| # | Observable Outcome |
|---|---|
| **SC-1** | `go build ./cmd/healthz` completes with exit code 0 and produces a binary. |
| **SC-2** | Running the binary and issuing `curl -i http://localhost:8080/healthz` returns HTTP 200 with body `ok\n`. |
| **SC-3** | `git diff --stat` against the base branch shows exactly one file added (`cmd/healthz/main.go`) and zero files modified. |
| **SC-4** | The file contains no imports outside the Go standard library. |

---

## 8. Open Questions

| # | Question | Impact if Unresolved |
|---|---|---|
| **OQ-1** | Does the repository already have a `go.mod`? If not, adding `cmd/healthz/main.go` without one means the file can only be built with `GOPATH` mode or a module must be initialized. The constraint "do not modify any other files" may conflict with the need for a `go.mod`. | Build may fail if no module root exists. Architecture/implementation team should verify and flag if a `go.mod` is needed. |
| **OQ-2** | Should non-GET methods to `/healthz` (e.g., POST) return 405 Method Not Allowed, or is the default Go mux behavior (serving them with 200) acceptable? | Affects probe compatibility in edge cases. Current requirement does not specify; default behavior is assumed acceptable. |
| **OQ-3** | Should the response include a `Content-Type: text/plain` header explicitly, or is Go's default sniffing behavior sufficient? | Minor; Go's `http.ResponseWriter` will default to `text/plain` for short ASCII bodies, which satisfies the intent. |