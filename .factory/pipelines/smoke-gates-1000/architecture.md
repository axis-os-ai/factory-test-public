

# Architecture: Go HTTP Healthcheck Server

## 1. Overview

A single-file Go binary (`cmd/healthz/main.go`) that starts an `http.Server` on port 8080 and responds to `GET /healthz` with HTTP 200 and body `ok\n`. The key quality attributes are simplicity (one file, zero dependencies, zero configuration) and correctness (exact response contract for infrastructure probes).

## 2. Target Directory

`cmd/healthz`

## 3. Language

go

## 4. Components

There is exactly one component. The system is a single `main` function in a single file — decomposing further would be unjustified abstraction for a ~25-line program.

| Component | Responsibility | Technology | Rationale |
|---|---|---|---|
| **healthz server** (`cmd/healthz/main.go`) | Listen on `:8080` and respond to `/healthz` with HTTP 200 and body `ok\n`. | Go `net/http` stdlib (`http.Server`, `http.ServeMux`) | FR-007 requires `http.Server` explicitly. stdlib-only satisfies NFR-003. A single file satisfies FR-001. |

## 5. Interfaces

There is one internal boundary: the HTTP handler registered on the mux.

### 5.1 Mux → Handler function

| Aspect | Detail |
|---|---|
| **Registration** | `mux.HandleFunc("/healthz", healthzHandler)` where `healthzHandler` is a `func(http.ResponseWriter, *http.Request)` defined at package scope or as a closure in `main`. |
| **Input type** | `*http.Request` — the handler does not inspect any field (method, headers, body are all ignored per PRD §6 / OQ-2 default behavior). |
| **Output type** | Writes to `http.ResponseWriter`: status 200 (`w.WriteHeader(http.StatusOK)`) followed by body bytes `[]byte("ok\n")`. |
| **Error type** | None. The handler cannot fail — it writes a static response. If `w.Write` returns an error (client disconnected), it is silently dropped; there is no meaningful recovery action for a healthcheck response. |

### 5.2 main → http.Server

| Aspect | Detail |
|---|---|
| **Construction** | `&http.Server{Addr: ":8080", Handler: mux}` |
| **Call** | `server.ListenAndServe()` — blocks until fatal error. |
| **Return type** | `error`. If non-nil, the process must terminate. See §8 Error Handling. |

## 6. Data Model

There is no persistent data. No entities, no storage, no state. The server is stateless and produces a fixed response. Including a data model section for completeness: **N/A — no data to model.**

## 7. API Surface

### `GET /healthz`

| Field | Value |
|---|---|
| **Method** | `GET` |
| **Path** | `/healthz` |
| **Request headers** | None required. |
| **Request body** | None. |
| **Success status** | `200 OK` |
| **Success body** | `ok\n` (4 bytes: `o`, `k`, `\n`) |
| **Success Content-Type** | `text/plain; charset=utf-8` (Go's default detection for short ASCII — OQ-3 resolved: default is sufficient, but we will set it explicitly for determinism; cost is one line). |
| **Error responses** | See table below. |

#### Error / edge-case responses

| Scenario | Status | Body | Source |
|---|---|---|---|
| Request to any path other than `/healthz` (e.g., `/`, `/ready`) | `404 Not Found` | Go default 404 body (`404 page not found\n`) | Default `http.ServeMux` behavior. No custom handling required. |
| Non-GET method to `/healthz` (e.g., `POST /healthz`) | `200 OK` | `ok\n` | PRD OQ-2 resolved: default mux behavior serves all methods; this is acceptable. The handler does not discriminate by method. |
| Server cannot bind to `:8080` (port in use, permission denied) | N/A — no HTTP response | Process exits with non-zero code, error printed to stderr via `log.Fatal`. | See §8. |

## 8. Error Handling

There are exactly two failure modes in this system:

### 8.1 Failure classification

| Failure | Classification | Blast radius | Detection | Recovery |
|---|---|---|---|---|
| **Port bind failure** (`ListenAndServe` returns immediately) | Fatal, unrecoverable | Entire process — it never starts serving. | `ListenAndServe` returns a non-nil `error` (e.g., `bind: address already in use`). | Log the error to stderr via `log.Fatal(err)` and exit with code 1. There is no retry — the operator must resolve the port conflict. |
| **Write failure on response** (`w.Write` returns error) | Transient, per-request | Single request — client already disconnected. | `w.Write` returns `(n int, err error)` with `err != nil`. | Ignore. The client is gone; logging every disconnected probe would be noise. The error is not actionable by the server. |

### 8.2 Retry strategy

None. This is a server, not a client. Infrastructure probes implement their own retry/backoff (e.g., Kubernetes `failureThreshold` + `periodSeconds`). The server's only job is to be available.

### 8.3 User-facing error contract

The only "user" is the probe issuer. They receive either:
- `200 OK` with `ok\n` → healthy.
- TCP connection refused → process is not running (OS-level, not application-level).
- `404` → probe misconfigured to wrong path.

## 9. Key Design Decisions

### ADR-001: Single file with inline handler vs. package decomposition

- **Context**: The PRD requires exactly one file. Even without that constraint, the behavior is ~20 lines of logic.
- **Options considered**:
  - (A) Single `main.go` with handler defined as a package-level function.
  - (B) Separate `handler.go` + `main.go` in the same package.
  - (C) Separate `internal/healthz` package imported by `cmd/healthz/main.go`.
- **Chosen**: (A) — single file, handler as a package-level function.
- **Consequences**: Cannot unit-test the handler in isolation from `main` without building the binary. Accepted because the handler is trivially correct (static response) and integration testing (`go build` + `curl`) is the appropriate verification level. Traceability: FR-001.

### ADR-002: `http.Server{}` struct vs. `http.ListenAndServe` convenience function

- **Context**: FR-007 explicitly requires `http.Server`.
- **Options considered**:
  - (A) `http.ListenAndServe(":8080", mux)` — simpler, one line.
  - (B) `srv := &http.Server{Addr: ":8080", Handler: mux}; srv.ListenAndServe()` — explicit struct.
- **Chosen**: (B) — explicit `http.Server` struct.
- **Consequences**: Two lines instead of one. Enables future addition of timeouts or graceful shutdown without restructuring (though both are out of scope). Satisfies FR-007.

### ADR-003: `http.ServeMux` vs. handler registered directly on `http.Server.Handler`

- **Context**: With only one route, we could pass the handler function directly as `http.Server.Handler` using `http.HandlerFunc(healthzHandler)`, skipping the mux entirely.
- **Options considered**:
  - (A) No mux — `Server.Handler = http.HandlerFunc(fn)`. Every path returns 200.
  - (B) `http.NewServeMux()` with one route registered.
- **Chosen**: (B) — explicit `ServeMux`.
- **Consequences**: Requests to paths other than `/healthz` correctly return 404 instead of 200. This prevents a misconfigured probe from appearing healthy when pointed at the wrong path. One extra line of code. Traceability: API Surface §7 error table.

### ADR-004: Explicit `Content-Type` header vs. relying on Go's sniffing

- **Context**: OQ-3. Go's `http.ResponseWriter` calls `DetectContentType` on the first `Write` if `Content-Type` is not set. For `ok\n` it will produce `text/plain; charset=utf-8`.
- **Options considered**:
  - (A) Rely on auto-detection.
  - (B) Set `w.Header().Set("Content-Type", "text/plain; charset=utf-8")` explicitly.
- **Chosen**: (B) — explicit header.
- **Consequences**: Deterministic output regardless of Go version sniffing behavior changes. One extra line. No downside.

### ADR-005: `log.Fatal` for bind failure vs. `fmt.Fprintf(os.Stderr, ...)` + `os.Exit(1)`

- **Context**: Need to report bind failure and exit non-zero.
- **Options considered**:
  - (A) `log.Fatal(err)` — prints timestamp + message to stderr, calls `os.Exit(1)`.
  - (B) `fmt.Fprintf(os.Stderr, ...)` + `os.Exit(1)` — no timestamp.
  - (C) `panic(err)` — prints stack trace, exits non-zero.
- **Chosen**: (A) — `log.Fatal`.
- **Consequences**: Adds a `"log"` import (stdlib). Provides a timestamp in the error message, which is useful for post-mortem. Cleaner than a panic stack trace. Traceability: §8.1.

## 10. Open Questions

| # | Question | Architectural Impact | Recommended Resolution |
|---|---|---|---|
| **OQ-1** | Does the repository have an existing `go.mod`? | If no `go.mod` exists, `go build ./cmd/healthz` will fail unless run in GOPATH mode or a `go.mod` is created. Creating `go.mod` would violate FR-008 ("no other files modified/created"). | Implementation team must check. If no `go.mod` exists, escalate to product owner: either (a) relax FR-008 to allow `go.mod` creation, or (b) document that the build requires `GO111MODULE=off`. The architecture is unchanged either way — only the build invocation differs. |
| **OQ-2** (resolved) | Non-GET method behavior. | Resolved in ADR-003: the mux routes all methods to the handler; the handler responds 200 regardless of method. This matches PRD's "default behavior is acceptable." | No action needed. |
| **OQ-3** (resolved) | Explicit Content-Type header. | Resolved in ADR-004: set explicitly. | No action needed. |