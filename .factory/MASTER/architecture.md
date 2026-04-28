# Architecture

## 1. Overview

This repository hosts a collection of lightweight Go services and utilities. All components target the Go standard library exclusively — no third-party dependencies — prioritising minimal footprint, fast startup, and zero-configuration operation.

## 2. Repository Conventions

| Convention | Detail |
|---|---|
| **Language** | Go (stdlib only; no third-party modules) |
| **Service layout** | Each runnable service lives under `cmd/<name>/` (e.g. `cmd/healthz/`). |
| **Module system** | A single `go.mod` at the repository root. Services are built with `go build ./cmd/<name>`. |
| **Error handling** | Fatal startup errors use `log.Fatal` (stdlib). Transient per-request errors are handled by `net/http` defaults unless a service's design explicitly overrides. |
| **Logging** | Plain-text stdlib `log` package. No structured logging framework. |
| **Testing** | Every service has a `*_test.go` file alongside its source. Tests use the Go stdlib `testing` and `net/http/httptest` packages. |

## 3. Subsystems

| Subsystem | Path | Purpose |
|---|---|---|
| **healthz** | `cmd/healthz/` | HTTP server exposing `GET /healthz` → `200 ok\n`. Used as a liveness probe target by orchestrators and load balancers. |

## 4. Cross-Cutting Concerns

### 4.1 Dependency Policy

Only Go standard library packages are permitted. This constraint applies to all subsystems unless a future architectural decision explicitly grants an exception and is recorded here.

### 4.2 HTTP Server Pattern

Services that expose HTTP endpoints follow this pattern:

1. Create an explicit `http.ServeMux` (never use `http.DefaultServeMux`).
2. Construct an `http.Server` struct with the mux assigned to `Handler`.
3. Call `server.ListenAndServe()`.

This avoids the global-mux footgun and keeps each service's routing self-contained.

## 5. Data-Flow Contracts

No cross-service data flows exist yet. Each subsystem is a standalone process.

## 6. Open Architectural Questions

| ID | Question | Impact |
|---|---|---|
| OA-001 | Does the repository already have a `go.mod`? If not, one must be created at the root before any subsystem can compile in module mode. | Blocks all Go builds. |
| OA-002 | Target Go version (pre-1.22 vs ≥1.22) affects `ServeMux` capabilities (method-based routing). Current convention assumes pre-1.22 path-only matching for maximum compatibility. | Affects HTTP routing patterns across all subsystems. |
