# Architecture — Master

> This document captures the durable, cross-cutting architectural decisions, subsystems, conventions, and contracts that apply across all pipelines in the repository. Per-feature wiring belongs in per-pipeline architecture documents; only elements that other features depend on or must conform to are recorded here.

## 1. Repository-Level Conventions

| Convention | Detail | Rationale |
|---|---|---|
| **Language** | Go (assume ≥ 1.21 stable) | First subsystem (`cmd/healthz`) established Go as the implementation language. |
| **Dependency policy** | Go standard library only; no third-party modules unless a future PRD explicitly requires one. | Minimises supply-chain risk and build complexity. |
| **Module metadata** | A `go.mod` file at the repository root is required for module-mode builds. | Go ≥ 1.16 defaults to module mode; without `go.mod`, `go build` / `go run` fail. |
| **Binary layout** | Each deployable binary lives under `cmd/<name>/main.go`. | Standard Go project layout convention. |
| **Error handling — fatal** | Use `log.Fatal(err)` for unrecoverable errors in `main`. | Idiomatic; produces timestamped stderr output captured by container runtimes. |
| **ServeMux policy** | Always construct a dedicated `http.NewServeMux()`; never register on `http.DefaultServeMux`. | Prevents route pollution from transitive `init()` registrations. |
| **Server construction** | Use an explicit `http.Server{}` struct rather than `http.ListenAndServe` convenience wrapper. | Provides a clear extension point for timeouts, TLS, and graceful shutdown. |

## 2. Subsystems

| Subsystem | Location | Responsibility | Status |
|---|---|---|---|
| **healthz** | `cmd/healthz/` | HTTP health-check server on `:8080` responding to `GET /healthz` with `200 ok\n`. | Active |

## 3. Cross-Cutting API Contracts

### 3.1 Health-Check Endpoint

Every deployable that exposes HTTP traffic SHOULD register a `GET /healthz` endpoint returning `200` with body `ok\n` (`text/plain; charset=utf-8`). This allows uniform liveness probing by orchestrators (Kubernetes, systemd, etc.).

| Field | Value |
|---|---|
| **Path** | `/healthz` |
| **Success status** | `200 OK` |
| **Success body** | `ok\n` (3 bytes) |
| **Content-Type** | `text/plain; charset=utf-8` (Go default detection) |

## 4. Data Flow

The repository currently contains no inter-subsystem data flows. Each subsystem is a standalone process. This section will be updated when a second subsystem introduces a cross-boundary contract.

## 5. Open Questions (Project-Wide)

| # | Question | Impact | Status |
|---|---|---|---|
| **OQ-1** | Minimum supported Go version for CI and developer machines. | Affects `go.mod` `go` directive and available stdlib APIs. | Assumed 1.21+; not yet formally decided. |
