# Master Product Requirements Document — Software Factory

## 1. Product Vision

Provide a collection of lightweight, production-quality Go services and utilities that support infrastructure operations. Each component is delivered as a standalone binary with minimal coupling to other components in the repository.

## 2. User Personas and Jobs-to-be-Done

| Persona | Job to be Done |
|---|---|
| **Infrastructure Operator** | Integrate services into orchestration platforms (Kubernetes, load balancers, monitoring) with confidence that each binary behaves predictably and exposes well-defined operational interfaces. |
| **Developer** | Build, test, and run any component locally using standard Go tooling with no special setup beyond a supported Go compiler. |

## 3. Cross-Cutting Functional Requirements

| ID | Requirement |
|---|---|
| **MFR-001** | Every deliverable SHALL be buildable with `go build` using only the Go standard library unless a pipeline explicitly justifies and documents a third-party dependency. |
| **MFR-002** | Each new component SHALL include tests that can be executed via `go test`. |

## 4. Cross-Cutting Non-Functional Requirements

| ID | Requirement | Threshold / Policy |
|---|---|---|
| **MNFR-001** | **Language** | Go, stable release ≥ 1.21 (or whichever version the repository's `go.mod` specifies). |
| **MNFR-002** | **Third-party dependencies** | Prohibited by default. A pipeline may introduce a dependency only when the standard library cannot reasonably satisfy the requirement; the dependency must be documented in that pipeline's PRD. |
| **MNFR-003** | **Binary artifact** | Each component SHALL compile to a single, statically-linkable Go binary via standard `go build`. |
| **MNFR-004** | **Startup latency** | Any server component SHALL be ready to accept connections within 2 seconds of process start on a standard development machine (p99). |

## 5. Repository Conventions

| Convention | Detail |
|---|---|
| **Code layout** | Server/CLI entry points live under `cmd/<name>/main.go`. |
| **Error handling** | Follow the repository's existing patterns; do not introduce new error-handling libraries. |
| **Logging** | Use the Go standard library (`log` or `log/slog`). No third-party logging frameworks unless explicitly scoped in a pipeline. |
| **Testing** | All new code must have accompanying tests. Use the standard `testing` package. |

## 6. Standing Out-of-Scope Items

The following are out of scope for **all** pipelines unless a specific pipeline's PRD explicitly brings them in:

- TLS / HTTPS termination (assumed handled by infrastructure layer).
- Dockerfile, Makefile, or CI pipeline definitions.
- Deployment manifests (Kubernetes YAML, Helm charts, etc.).
- Structured logging beyond standard library capabilities.
- Configuration frameworks or external config file parsing.

## 7. Open Questions (Project-Level)

| # | Question | Impact |
|---|---|---|
| **MOQ-1** | Does the repository have an established `go.mod`? Components added under `cmd/` require a module root to build in module mode. | Build failures if no module root exists; may need a one-time `go mod init`. |
