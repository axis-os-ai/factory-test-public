

# Architecture: Go HTTP Healthcheck Server

## 1. Overview

A single-file Go HTTP server that exposes a `GET /healthz` endpoint returning `200 ok\n`. The system is one process, one file, one route — designed for zero-configuration liveness probing by container orchestrators and load balancers. Key quality attributes are startup speed, minimal footprint, and zero external dependencies.

## 2. Target Directory

`cmd/healthz`

## 3. Language

go

## 4. Components

| Component | Responsibility | Technology | Rationale |
|---|---|---|---|
| **main** | Configures an `http.Server` bound to `:8080`, registers the `/healthz` route on a `ServeMux`, and calls `ListenAndServe`. | Go `net/http` stdlib | PRD mandates `http.Server` struct, stdlib only, single `func main`. No framework needed for one route. |
| **healthzHandler** | Writes the 3-byte response `ok\n` with HTTP 200 to the `ResponseWriter`. | Go `net/http.HandlerFunc` | A plain function satisfying `http.Handler`; no struct or interface wrapper needed for a stateless response. |

**Why only two components:** The PRD specifies a single file with one route. Introducing a "router" abstraction, a "config" layer, or a "server builder" would be scope creep — each would exist without a distinct requirement driving it. The `http.ServeMux` is the router; `http.Server` is the server. Nothing else is needed.

## 5. Interfaces

There is one internal boundary: `main` → `healthzHandler`.

### main → healthzHandler

```
Registration:
  mux.HandleFunc("/healthz", healthzHandler)

Contract:
  Input:  http.ResponseWriter, *http.Request  (standard Handler signature)
  Output: Writes to ResponseWriter:
          - Status: 200 (implicit — Go default when not explicitly set)
          - Header: Content-Type: text/plain; charset=utf-8 (set automatically by http.DetectContentType on first Write call)
          - Body: []byte("ok\n")  — exactly 3 bytes
  Errors: None produced by the handler itself. Write failures (broken client connection) are absorbed by net/http; no handler-level action needed.
```

### main → http.Server.ListenAndServe

```
Input:  Configured http.Server{Addr: ":8080", Handler: mux}
Output: Blocks until error
Error:  Returns error (non-nil). Only realistic error: port already bound (syscall.EADDRINUSE).
        Action: log.Fatal — print error and exit with code 1.
```

## 6. Data Model

There is no persistent data. The only "data" is the response payload:

| Field | Type | Value | Notes |
|---|---|---|---|
| Response body | `[]byte` | `ok\n` (3 bytes: 0x6F 0x6B 0x0A) | Hardcoded constant. No serialization. |
| HTTP status | `int` | `200` | Implicit default in Go's ResponseWriter. |

**Storage decision:** None. No state is stored, read, or mutated. This is a pure function of the request.

## 7. API Surface

### `GET /healthz`

**Success response:**

```
HTTP/1.1 200 OK
Content-Type: text/plain; charset=utf-8
Content-Length: 3

ok
```

| Field | Value |
|---|---|
| Method | GET (also responds to POST, PUT, DELETE, etc. — Go ServeMux matches by path only; see FR-008) |
| Path | `/healthz` |
| Request headers | None required |
| Request body | None; ignored if present |
| Response status | `200 OK` |
| Response Content-Type | `text/plain; charset=utf-8` |
| Response body | `ok\n` (3 bytes) |

**Error responses:**

| Condition | Status | Body | Source |
|---|---|---|---|
| Any path other than `/healthz` | `404 Not Found` | `404 page not found\n` (Go default) | `http.ServeMux` default behavior |
| Server not yet listening / process crashed | TCP connection refused | N/A | OS-level; no HTTP response produced |

There are no application-level error codes. The handler cannot fail — it writes a constant.

## 8. Error Handling

### Error Classification

| Error | Category | Blast Radius | Recovery Path |
|---|---|---|---|
| Port `:8080` already in use | **Fatal startup** | Entire process | `log.Fatal(err)` — exit code 1. Operator must free the port or change the bind address (out of scope per PRD). |
| Client disconnects mid-response | **Transient I/O** | Single request | `ResponseWriter.Write` returns an error. The `net/http` server already handles cleanup. No handler action needed — the 3-byte write is atomic in practice. |
| Panic in handler | **Bug** | Single request (Go's `net/http` recovers panics per-request by default) | Default recovery logs stack trace to stderr. No custom recovery middleware needed for a constant-response handler. |

### Retry Strategy

Not applicable. The server is stateless. Clients (probes) implement their own retry logic. The server has no outbound calls to retry.

### User-Facing Error Contract

The only user-facing error is the `404` for unknown paths, which is the Go standard library's default response. No custom error body or format is defined because the PRD specifies exactly one route and defers all other behavior to Go defaults.

## 9. Key Design Decisions

### KDD-1: Use `http.Server` struct, not `http.ListenAndServe` convenience function

- **Context:** Go offers both `http.ListenAndServe(addr, handler)` and constructing an `http.Server{...}` then calling its `.ListenAndServe()` method. Both work for this use case.
- **Options considered:**
  - (A) `http.ListenAndServe(":8080", mux)` — one line, minimal code.
  - **(B) `http.Server{Addr: ":8080", Handler: mux}` then `.ListenAndServe()`** — explicit struct.
- **Chosen:** (B).
- **Rationale:** FR-009 explicitly requires `http.Server` struct. Option (A) would violate the requirement.
- **Consequence:** Two extra lines of code. Gains: the struct is available if future work adds timeouts or graceful shutdown (though that is currently out of scope).

### KDD-2: Use `http.ServeMux` (explicit), not `http.DefaultServeMux` (implicit)

- **Context:** `http.HandleFunc` registers on the global `DefaultServeMux`. Alternatively, `http.NewServeMux()` creates a local mux passed to the server.
- **Options considered:**
  - (A) `http.HandleFunc("/healthz", ...)` + pass `nil` as handler to server (uses DefaultServeMux).
  - **(B) `mux := http.NewServeMux(); mux.HandleFunc("/healthz", ...); server.Handler = mux`.**
- **Chosen:** (B).
- **Rationale:** Using the global mux is a well-known footgun in Go — any imported package can silently register routes on it. An explicit mux is the idiomatic production pattern and costs one extra line.
- **Consequence:** Slightly more code. Traded away: the brevity of the global mux.

### KDD-3: Use `fmt.Fprint(w, "ok\n")` for the response body, not `w.Write([]byte(...))`

- **Context:** Need to write 3 bytes to the ResponseWriter.
- **Options considered:**
  - (A) `w.Write([]byte("ok\n"))` — explicit byte slice, must handle returned error.
  - **(B) `fmt.Fprint(w, "ok\n")` — idiomatic for short string writes to an `io.Writer`.**
  - (C) `io.WriteString(w, "ok\n")` — avoids allocation if writer implements `io.StringWriter`.
- **Chosen:** (B).
- **Rationale:** `fmt.Fprint` is the most readable for a constant string write. The returned error can be discarded (see Error Handling — client disconnect on a 3-byte write is not actionable). `io.WriteString` is marginally more efficient but the difference is meaningless for 3 bytes at probe frequency.
- **Consequence:** One `fmt` import. Traded away: the micro-optimization of `io.WriteString`.

### KDD-4: No method restriction on `/healthz`

- **Context:** PRD says "GET /healthz" but Go's `ServeMux` (pre-1.22 pattern) matches all methods for a path. Adding method checking requires explicit `if r.Method != http.MethodGet` logic.
- **Options considered:**
  - (A) Add method check, return 405 for non-GET.
  - **(B) Accept all methods, matching Go default mux behavior.**
- **Chosen:** (B).
- **Rationale:** FR-008 explicitly states this is the expected behavior. Health probes universally use GET. Adding method filtering is out-of-scope complexity for zero practical benefit. The PRD's OQ-002 flags this as an open question but defaults to allowing all methods.
- **Consequence:** A `POST /healthz` returns 200. This is harmless — the endpoint is stateless and idempotent regardless of method.

### KDD-5: `log.Fatal` for startup errors, no structured logging

- **Context:** If `ListenAndServe` returns a non-nil error (port in use), the process must communicate the failure.
- **Options considered:**
  - (A) `fmt.Fprintf(os.Stderr, ...)` + `os.Exit(1)`.
  - **(B) `log.Fatal(err)` — prints to stderr with timestamp and exits with code 1.**
  - (C) Structured JSON logging via third-party library.
- **Chosen:** (B).
- **Rationale:** `log.Fatal` is stdlib, includes a timestamp, and exits non-zero. Option (C) violates the no-third-party-dependency constraint. Option (A) loses the timestamp for no benefit.
- **Consequence:** Log output is unstructured plain text. Acceptable — this is a single-purpose health server, not a service with complex log correlation needs.

## 10. Open Questions

| ID | Question | Architectural Impact | Recommended Resolution |
|---|---|---|---|
| **OQ-001** | Does the repository have an existing `go.mod`? If not, `go build ./cmd/healthz` will fail in module mode. | Cannot compile without a module. Creating `go.mod` would violate "no other files modified." | Check for `go.mod`. If absent, a scope exception is needed to create one (single `go.mod` with module path and go version directive, no external dependencies). The architecture assumes `go.mod` exists or will be created. |
| **OQ-002** | Should a test file `cmd/healthz/main_test.go` be created? PRD says "do not modify other files" but repo rules say "write tests for all new code." A new test file is not modifying an existing file. | Determines whether test coverage exists. | **Create `cmd/healthz/main_test.go`**. It is a new file, not a modification. Test should start the server on an ephemeral port (`:0`), issue a GET to `/healthz`, and assert status 200 + body `ok\n`. Also assert 404 for an unknown path. |
| **OQ-003** | Go version: does the repo target ≥1.22 where `ServeMux` supports method-based routing (`"GET /healthz"`)? | If ≥1.22, we could use `mux.HandleFunc("GET /healthz", ...)` to restrict to GET only. | Design assumes pre-1.22 mux behavior (path-only matching) for maximum compatibility. If the repo's `go.mod` specifies ≥1.22, this could be revisited but is not required by the PRD. |