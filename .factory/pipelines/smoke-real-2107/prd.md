

I'll analyze the input and produce a PRD for this focused feature.

---

# PRD: Go HTTP Healthcheck Server

## 1. Overview

### Problem Statement
The repository currently has no runtime health-check endpoint. Infrastructure tooling (container orchestrators, load balancers, uptime monitors) needs a lightweight HTTP endpoint to determine whether a process is alive and ready to serve traffic.

### Product Vision
Provide a minimal, self-contained Go HTTP server whose sole purpose is to expose a health-check endpoint. This serves as the foundational liveness signal for deployment infrastructure.

### Scope Boundary
A single new file (`cmd/healthz/main.go`) containing a `func main` that starts an HTTP server with one route. No other files in the repository are created or modified.

---

## 2. User Personas and Goals

| Persona | Goal |
|---|---|
| **Infrastructure Operator** | Point a liveness/readiness probe at a well-known HTTP endpoint and receive a deterministic, fast response indicating the process is running. |
| **Developer** | Run `go run cmd/healthz/main.go` with zero configuration and immediately have a working health-check server for local or deployed use. |

---

## 3. Functional Requirements

| ID | Requirement | Source |
|---|---|---|
| **FR-001** | The file `cmd/healthz/main.go` SHALL declare `package main` and define a `func main` as its entry point. | Explicit |
| **FR-002** | On startup, the server SHALL listen for TCP connections on port `8080` on all network interfaces (bind address `:8080`). | Explicit |
| **FR-003** | The server SHALL register exactly one HTTP route: `GET /healthz`. | Explicit |
| **FR-004** | When a `GET /healthz` request is received, the server SHALL respond with HTTP status code `200`. | Explicit |
| **FR-005** | The response body for `GET /healthz` SHALL be the exact byte sequence `ok\n` (two ASCII characters followed by a newline, 3 bytes total). | Explicit |
| **FR-006** | The response `Content-Type` header for `GET /healthz` SHALL be `text/plain` (or the Go default for plain string writes, which is `text/plain; charset=utf-8`). | Inferred — standard expectation for plain-text health endpoints; Go's `http.ResponseWriter.Write` sets this by default. |
| **FR-007** | Requests to paths other than `/healthz` SHALL receive the default Go `http.ServeMux` behavior (404 Not Found). | Inferred — consequence of registering only one route on a standard mux. |
| **FR-008** | Requests to `/healthz` using HTTP methods other than GET (e.g., POST, DELETE) SHALL still be handled by the same handler (standard Go mux does not discriminate by method). | Inferred — Go's `http.ServeMux` matches by path only. Noted here for test clarity. See Open Questions OQ-002. |
| **FR-009** | The server SHALL use Go's `net/http` standard library `http.Server` struct (not just `http.ListenAndServe` convenience function), as the input specifies "an http.Server". | Explicit |
| **FR-010** | No existing files in the repository SHALL be modified. | Explicit |

---

## 4. Non-Functional Requirements

| ID | Requirement | Threshold |
|---|---|---|
| **NFR-001** | **Startup latency**: The server SHALL be accepting TCP connections within a bounded time after process start. | ≤ 2 seconds on a standard development machine. |
| **NFR-002** | **Response latency**: `GET /healthz` p99 response time under negligible load (≤ 10 concurrent requests). | < 10 ms |
| **NFR-003** | **Response size**: The response body SHALL be exactly 3 bytes (`o`, `k`, `\n`). | 3 bytes |
| **NFR-004** | **Dependencies**: The server SHALL use only the Go standard library. No third-party modules. | 0 external dependencies added |
| **NFR-005** | **Binary size**: The compiled binary SHALL be a single, statically-linkable Go executable with no CGO requirement. | Default `CGO_ENABLED=0` build succeeds |

---

## 5. Constraints and Dependencies

| Type | Detail |
|---|---|
| **Language** | Go (version compatible with the repository's existing `go.mod`, if present; otherwise any stable Go release ≥ 1.18). |
| **File location** | Must be exactly `cmd/healthz/main.go`. |
| **Port** | Hard-coded `:8080`. No configuration mechanism required. |
| **Modification boundary** | Only the single new file may be created. No `go.mod`, `go.sum`, `Makefile`, `Dockerfile`, or other file changes. |
| **Standard library only** | No third-party imports. |

---

## 6. Out of Scope

- Graceful shutdown / signal handling (SIGTERM, SIGINT).
- Configurable bind address or port (environment variables, flags).
- Structured logging or request logging middleware.
- TLS / HTTPS support.
- Additional endpoints (readiness, metrics, version).
- Dockerfile, CI pipeline, or deployment manifests.
- Modification of any existing repository files (including `go.mod`).
- Unit or integration test files (see OQ-003).

---

## 7. Success Criteria

| # | Observable Outcome |
|---|---|
| SC-1 | `go build ./cmd/healthz` compiles without errors. |
| SC-2 | Running the binary and executing `curl -i http://localhost:8080/healthz` returns HTTP 200 with body `ok\n`. |
| SC-3 | `curl -i http://localhost:8080/nonexistent` returns HTTP 404. |
| SC-4 | No files other than `cmd/healthz/main.go` are added or modified. |
| SC-5 | The file contains zero third-party imports. |

---

## 8. Open Questions

| ID | Question | Impact |
|---|---|---|
| **OQ-001** | Does the repository have an existing `go.mod`? If not, will one need to be created (which would conflict with the "do not modify any other files" constraint)? | If no `go.mod` exists, the file cannot be built with `go build` in module mode without creating one. This may require a scope exception. |
| **OQ-002** | Should non-GET methods on `/healthz` (e.g., `POST /healthz`) return 405 Method Not Allowed instead of 200? The input specifies "GET /healthz" but Go's default mux matches all methods. | Affects whether method-checking logic is needed in the handler. Current PRD follows Go default (allow all methods) per the simplicity of the input. |
| **OQ-003** | The task instruction says "do not modify any other files" and the rules say "write tests for all new code." These conflict. Should a `cmd/healthz/main_test.go` file be created? | Recommend creating the test file since it is a *new* file (not modifying an existing one) and aligns with the repository rule. Awaiting confirmation. |