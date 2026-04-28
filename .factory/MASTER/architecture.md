# Master Architecture

## 1. Overview

This repository hosts a collection of lightweight Go services and tools. Each service is a standalone binary under the `cmd/` directory. The overarching design principles are:

- **Simplicity** — minimal abstractions, small binaries, easy-to-audit code.
- **Zero external dependencies** — all services use the Go standard library only (see §4 Dependency Policy).
- **Convention over configuration** — services follow shared directory layout and error-handling conventions described below.

## 2. Repository Layout

```
cmd/
  <service-name>/
    main.go          # entry point; may be a single-file service
```

Each binary lives in its own directory under `cmd/`. Shared library code, if ever introduced, would go under `internal/` following standard Go project layout conventions.

## 3. Language & Runtime

| Aspect | Standard |
|---|---|
| **Language** | Go |
| **Module system** | Go modules (`go.mod` at repo root) |
| **Minimum Go version** | Determined by `go.mod`; services must build with the declared version. |

## 4. Dependency Policy

Services MUST use only the Go standard library unless a new dependency is explicitly justified and recorded as an ADR in the relevant pipeline's architecture document. This keeps binaries small, auditable, and free of supply-chain risk.

## 5. HTTP Service Conventions

Where a service exposes an HTTP API, the following conventions apply:

| Convention | Detail |
|---|---|
| **Server construction** | Use an explicit `&http.Server{Addr: ":<port>", Handler: mux}` struct (not the `http.ListenAndServe` convenience function). This enables future addition of timeouts or graceful shutdown without restructuring. |
| **Routing** | Use `http.NewServeMux` even for single-route services, so that unregistered paths correctly return 404. |
| **Content-Type** | Set `Content-Type` explicitly on responses rather than relying on Go's auto-detection, for determinism across Go versions. |

## 6. Error Handling Conventions

| Failure class | Convention |
|---|---|
| **Fatal / startup failure** (e.g., port bind error) | Log to stderr via `log.Fatal(err)` and exit with code 1. Do not panic. |
| **Transient / per-request failure** (e.g., client disconnect on write) | Ignore when no meaningful recovery exists (e.g., healthcheck response write errors). Log only when the information is actionable. |

## 7. Cross-Cutting Concerns

| Concern | Current approach |
|---|---|
| **Logging** | Go `log` stdlib package, writing to stderr. No structured logging framework at this time. |
| **Configuration** | Hard-coded defaults (e.g., port numbers). No config files or environment variable parsing unless a service's PRD requires it. |
| **Observability** | Health endpoints (`/healthz`) on HTTP services for infrastructure probes. |
| **Testing** | Integration-level tests (build binary, issue HTTP requests, assert responses) are the primary verification strategy for trivially simple services. Unit tests are added when logic warrants isolation. |

## 8. ADR Index

Architectural Decision Records that affect the entire repository are recorded here. Per-service ADRs remain in their respective pipeline architecture documents.

| ADR | Title | Status |
|---|---|---|
| *(none yet — per-service ADRs live in pipeline docs)* | | |
