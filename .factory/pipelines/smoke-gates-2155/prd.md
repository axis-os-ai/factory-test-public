

I'll reason through this before writing the PRD.

**SCOPE**: Extremely narrow — a single Go binary with one HTTP endpoint. The constraint "do not modify any other files" is explicit. This is a greenfield file addition.

**USERS**: Operations/infrastructure teams checking service health, plus orchestrators (Kubernetes, load balancers) issuing automated probes.

**CAPABILITIES**: Serve HTTP, respond to one route, return a fixed response. That's it.

**CONSTRAINTS**: Single file, specific path (`cmd/healthz/main.go`), specific port (`:8080`), specific route (`GET /healthz`), specific response body (`ok\n`), specific status (200). Very prescriptive input — the PRD should capture the behavioral contract precisely.

**RISKS**: Minimal given the simplicity. The main question is whether the repository has a `go.mod` already (it doesn't appear to from the repo structure). This is a genuine open question.

---

# PRD: Go HTTP Healthcheck Server

## 1. Overview

### Problem Statement
The repository currently has no runtime health-check endpoint. Infrastructure tooling (container orchestrators, load balancers, uptime monitors) requires a lightweight HTTP endpoint to determine whether a process is alive and able to serve traffic.

### Product Vision
Provide a minimal, standalone Go HTTP server binary whose sole purpose is to expose a healthcheck endpoint. It must be trivially deployable and have zero external dependencies beyond the Go standard library.

### Scope Boundary
This effort covers **one new file**: `cmd/healthz/main.go`. No existing files are created, modified, or deleted. The deliverable is a self-contained `func main` that starts an HTTP server with a single route.

---

## 2. User Personas and Goals

| Persona | Goal |
|---|---|
| **Platform / SRE Engineer** | Configure a liveness or readiness probe that returns a deterministic, fast response so orchestration systems can make routing and restart decisions. |
| **Container Orchestrator (e.g., Kubernetes kubelet)** | Issue periodic HTTP GET requests to a known path and port; interpret a 200 status as "healthy." |
| **Developer** | Run the binary locally during development to verify the healthcheck contract without standing up the full application stack. |

---

## 3. Functional Requirements

| ID | Requirement | Source |
|---|---|---|
| **FR-001** | The system SHALL be defined in a single new file located at `cmd/healthz/main.go`. | Explicit |
| **FR-002** | The file SHALL declare `package main` and define a `func main` as the program entry point. | Explicit |
| **FR-003** | On startup, the program SHALL start an HTTP server listening on TCP port `8080` on all network interfaces (bind address `:8080`). | Explicit |
| **FR-004** | The server SHALL register a handler for the path `/healthz`. | Explicit |
| **FR-005** | When the handler receives an HTTP `GET` request at `/healthz`, it SHALL respond with HTTP status code `200` and a body consisting of the exact bytes `ok\n` (ASCII `6F 6B 0A`). | Explicit |
| **FR-006** | The `Content-Type` response header for the `/healthz` response SHALL be `text/plain` (or the Go default for plain string writes, which is `text/plain; charset=utf-8`). | Inferred — standard Go `http.ResponseWriter.Write` behavior; required for probe tooling that inspects content type. |
| **FR-007** | Requests to any path other than `/healthz` SHALL receive the default Go HTTP 404 response (status `404`, standard body). | Inferred — default `http.ServeMux` behavior; stated to make the contract explicit. |
| **FR-008** | The program SHALL use only the Go standard library; no third-party modules SHALL be imported. | Inferred — aligns with "minimal, standalone" intent and avoids introducing new dependencies per repository rules. |

---

## 4. Non-Functional Requirements

| ID | Requirement | Threshold |
|---|---|---|
| **NFR-001** | **Startup latency**: The server SHALL be ready to accept TCP connections within **1 second** of process start on commodity hardware. | < 1 s wall-clock from `exec` to first accepted connection. |
| **NFR-002** | **Response latency**: The `/healthz` handler SHALL respond in under **5 ms** at p99 under zero concurrent load. | p99 < 5 ms (single-client sequential requests). |
| **NFR-003** | **Resource footprint**: The server process at idle SHALL consume less than **20 MB** resident memory. | RSS < 20 MB measured 10 s after startup with no traffic. |
| **NFR-004** | **Availability**: The server SHALL remain responsive indefinitely without restart under normal operating conditions (no memory leaks, no goroutine leaks). | No monotonic growth in RSS or goroutine count over a 24-hour idle soak. |
| **NFR-005** | **Compatibility**: The source file SHALL compile with Go 1.20 or later. | `go build` succeeds on Go 1.20+. |

---

## 5. Constraints and Dependencies

| Type | Detail |
|---|---|
| **File constraint** | Exactly one file is created: `cmd/healthz/main.go`. No other files in the repository may be modified. |
| **Language constraint** | Go (as specified). |
| **Port constraint** | Hard-coded to `:8080`. No configuration mechanism is in scope. |
| **Dependency constraint** | Standard library only. Repository rules prohibit introducing new dependencies unless absolutely necessary; a healthcheck server does not meet that bar. |
| **Repository dependency** | A `go.mod` file must exist at the repository root (or an appropriate parent) for `go build ./cmd/healthz` to succeed. See Open Questions. |

---

## 6. Out of Scope

- **Graceful shutdown / signal handling** — not requested; the server may terminate abruptly on SIGTERM.
- **Configurable port or bind address** — the port is hard-coded to `8080`.
- **Additional routes** (e.g., `/readyz`, `/livez`, `/metrics`) — only `/healthz` is in scope.
- **TLS / HTTPS** — plain HTTP only.
- **Structured logging or observability instrumentation** — no logging framework.
- **Dockerfile, Kubernetes manifests, or deployment configuration.**
- **Modification of any existing file** (including `go.mod`, `go.sum`, `README.md`).
- **Health checks that inspect downstream dependency state** — the response is unconditionally `ok`.

---

## 7. Success Criteria

| # | Observable Outcome |
|---|---|
| 1 | `cmd/healthz/main.go` exists, compiles with `go build ./cmd/healthz`, and produces a binary. |
| 2 | Running the binary and issuing `curl -i http://localhost:8080/healthz` returns HTTP `200` with body `ok\n`. |
| 3 | Requests to `GET /` or any other path return HTTP `404`. |
| 4 | No files other than `cmd/healthz/main.go` are added or modified. |
| 5 | The file imports only packages from the Go standard library. |
| 6 | A test (in `cmd/healthz/main_test.go` or equivalent) exercises FR-005 and FR-007 and passes. |

---

## 8. Open Questions

| # | Question | Impact if Unresolved |
|---|---|---|
| **OQ-001** | The repository structure does not show a `go.mod` file. Does one exist, or must one be created? If it must be created, this conflicts with the "do not modify any other files" constraint. | The binary cannot be compiled without a Go module. If no `go.mod` exists, the engineering team must either create one (violating the stated constraint) or place the file in a pre-existing module. This needs clarification before implementation. |
| **OQ-002** | Should requests to `GET /healthz` with unexpected methods (e.g., `POST /healthz`) return `200`, `405`, or `404`? The input specifies only `GET`. | Determines whether the handler must perform method checking or can respond `200` to all methods on that path. Go's default `http.ServeMux` does not enforce method restrictions (prior to Go 1.22 enhanced routing). |
| **OQ-003** | Is a test file (`cmd/healthz/main_test.go`) in scope? The input says "do not modify any other files" but does not explicitly address creating a *test* file. Repository rules say "write tests for all new code." | If tests are in scope, a second file will be created. If not, the repository's testing rule is violated. |