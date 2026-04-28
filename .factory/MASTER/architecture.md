# Master Architecture

## 1. Overview

This repository hosts a Go-based service ecosystem built exclusively on the Go standard library. The guiding quality attributes are **minimal footprint**, **zero-configuration startup**, **deterministic behavior for automated probes**, and **production-quality test coverage using in-process test servers**.

## 2. Language & Runtime

| Aspect | Detail |
|---|---|
| **Language** | Go (minimum 1.20) |
| **Dependency policy** | Standard library only. Third-party modules must not be introduced unless absolutely necessary and explicitly justified. |
| **Module** | A `go.mod` file at the repository root is required for all `go build` / `go test` invocations. |

## 3. Repository Layout

```
go.mod                  # Go module definition (repository root)
cmd/                    # Entry-point binaries — one sub-directory per service
  healthz/              # HTTP healthcheck server
```

Each binary lives under `cmd/<name>/` and contains a `main.go` plus a `main_test.go`. Binaries are not libraries; unexported symbols are intentional.

## 4. Subsystems

| Subsystem | Directory | Responsibility |
|---|---|---|
| **healthz** | `cmd/healthz` | HTTP server on `:8080` exposing `GET /healthz` → `200 ok\n`. Stateless, unconditional. |

## 5. Cross-Cutting Conventions

### 5.1 HTTP Server Construction

- Each HTTP binary **must** create an explicit `http.ServeMux` (via `http.NewServeMux()`) rather than using `http.DefaultServeMux`, to avoid global state and enable deterministic testing.
- A package-level `newMux() *http.ServeMux` function serves as the single source of truth for route registration, shared by `main()` and tests.

### 5.2 Testing

- All new code must have accompanying tests.
- HTTP handlers are tested in-process using `net/http/httptest` (`httptest.NewRecorder` or `httptest.NewServer`). Real port binding in tests is prohibited to avoid flaky CI from port conflicts.

### 5.3 Error Handling

| Scenario | Convention |
|---|---|
| **Fatal startup error** (e.g., port bind failure) | `log.Fatal(err)` — logs to stderr with timestamp, exits with code 1. No retry. |
| **Transient I/O errors** (e.g., client disconnect mid-write) | Silently dropped when the response is trivially small and side-effect-free, per standard `net/http` behavior. |
| **Panics in handlers** | Handled by Go's built-in `net/http` recovery; no custom middleware required unless a subsystem introduces complex handler logic. |

### 5.4 Configuration

- Services start with **zero configuration** by default (hard-coded listen address, no config files, no environment variable parsing).
- If future subsystems require configuration, a consistent approach must be added to this document before implementation.

## 6. API Surface (Global)

| Method | Path | Owner | Status | Body |
|---|---|---|---|---|
| `GET` | `/healthz` | `cmd/healthz` | `200 OK` | `ok\n` |

All unregistered paths return Go's default `404 Not Found`.

## 7. Data Model

The system is currently **stateless**. No persistent storage, databases, caches, or file I/O exist. If a future subsystem introduces state, this section must be updated with storage technology, schema, and data-flow contracts.

## 8. Open Questions

| # | Question | Impact |
|---|---|---|
| OQ-001 | The canonical Go module path in `go.mod` has not been established. | All `go build` / `go test` commands depend on it. Must be resolved before any implementation begins. |
