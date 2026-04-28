

# Architecture: Go HTTP Healthcheck Server

## 1. Overview

A single-file Go binary (`cmd/healthz/main.go`) that starts an HTTP server on port 8080 and responds to `GET /healthz` with status 200 and body `ok\n`. The key quality attributes are simplicity (one file, zero dependencies, zero configuration) and determinism (fixed port, fixed response). The system is a single process with a single component — no decomposition is warranted.

## 2. Target Directory

`cmd/healthz`

## 3. Language

go

## 4. Components

| Component | Responsibility | Technology | Rationale |
|---|---|---|---|
| **main** | Start an HTTP server on `:8080` with a single registered handler for `/healthz` that writes a fixed response. | Go `net/http` standard library, specifically `http.Server` struct and `http.ServeMux` | PRD mandates Go standard library only and explicit `http.Server` construction (FR-006). A single `main` function with an inline or package-level handler is sufficient — extracting a "handler package" or "server package" would be hollow abstraction for three bytes of response. |

There is exactly one component because the system does exactly one thing. No router library, no middleware chain, no config loader, no graceful-shutdown manager. Each of those would violate the PRD's scope boundary or the "no third-party dependencies" constraint without earning its existence.

## 5. Interfaces

There is one internal boundary: `main` → `http.ServeMux` → handler function.

### 5.1 Handler Registration

| Caller | Callee | Contract |
|---|---|---|
| `main()` | `mux.HandleFunc("/healthz", healthz)` | Registers a function with signature `func(http.ResponseWriter, *http.Request)` on the path `/healthz`. No return value. Panics if `mux` is nil (impossible in this design since `mux` is constructed immediately before). |

### 5.2 Handler Function Signature

```
func healthz(w http.ResponseWriter, r *http.Request)
```

| Direction | Type | Description |
|---|---|---|
| **Input** | `http.ResponseWriter` | Target for status code and body bytes. Owned by `net/http`. |
| **Input** | `*http.Request` | Incoming request. Not inspected (method filtering is out of scope per PRD §6). |
| **Output** | None (writes directly to `w`) | |
| **Side effects** | Writes header `200` via `w.WriteHeader(http.StatusOK)`, then writes `[]byte("ok\n")` via `w.Write(...)`. |
| **Error behavior** | `w.Write` returns `(int, error)`. The error is ignored — the connection is already open, the client will see a truncated response or TCP RST if the write fails, and there is no logging facility in scope. This is acceptable for a health-check endpoint. |

### 5.3 Server → Listener

| Caller | Callee | Contract |
|---|---|---|
| `main()` | `server.ListenAndServe()` | Blocks until the listener encounters a fatal error. Returns `error`. If the error is non-nil, the program exits with a non-zero status via `log.Fatal` (standard library `log` package — the only logging in the binary, used solely for the fatal startup/runtime error). |

## 6. Data Model

There are no persistent entities, no database, no state. The system is stateless and ephemeral.

| Concept | Representation | Lifetime |
|---|---|---|
| Health response body | `[]byte("ok\n")` — a compile-time constant byte slice (3 bytes: `0x6F`, `0x6B`, `0x0A`) | Exists for process lifetime as a package-level variable or literal in the handler. |
| Server address | String literal `":8080"` assigned to `http.Server.Addr` | Compile-time constant. |

No storage engine is involved. No schema exists.

## 7. API Surface

### `GET /healthz`

| Field | Value |
|---|---|
| **Method** | `GET` (other methods also accepted — Go's `ServeMux` does not filter by method; see Key Design Decisions §9.2) |
| **Path** | `/healthz` |
| **Request headers** | None required |
| **Request body** | None |
| **Response status** | `200 OK` |
| **Response headers** | `Content-Type: text/plain; charset=utf-8` (set implicitly by `http.ResponseWriter.Write` via `http.DetectContentType` when `WriteHeader` is called before or during `Write`). `Content-Length: 3` (set by Go's HTTP infrastructure for small responses). |
| **Response body** | `ok\n` (exactly 3 bytes) |

#### Error Responses

| Condition | Status | Body | Origin |
|---|---|---|---|
| Request to any path other than `/healthz` | `404 Not Found` | Go default: `"404 page not found\n"` | `http.ServeMux` default behavior — no custom 404 handler registered. |
| Server is not yet listening (connection refused) | N/A (TCP RST) | N/A | OS network stack — process hasn't bound the port yet. |
| Server's `ListenAndServe` fails to bind (e.g., port in use) | N/A (process exits) | N/A | `log.Fatal` prints error to stderr, `os.Exit(1)`. |

No authentication, no rate limiting, no request validation — all out of scope per PRD §6.

## 8. Error Handling

### Error Classification

| Error | Category | Blast Radius | Recovery Path |
|---|---|---|---|
| Port 8080 already in use | **Fatal / startup** | Entire process — cannot serve any traffic. | Process exits with non-zero code. Operator must free the port or change the binary (out of scope). Supervisor (systemd, k8s) restarts the process. |
| `ListenAndServe` returns non-nil error at runtime (e.g., `accept` failure) | **Fatal / runtime** | Entire process. | Same as above — `log.Fatal` exits. Go's `net/http` internally handles transient accept errors with backoff, so a returned error is genuinely fatal. |
| `w.Write([]byte("ok\n"))` fails in handler | **Transient / per-request** | Single request. Client sees incomplete response or connection reset. | No retry by server. Client (health-check probe) retries on its own schedule. Error is silently discarded — no logging facility in scope. |

### Retry Strategy

None. This is a server, not a client. The caller (infrastructure probe) owns retry policy.

### User-Facing Error Contract

The only user-facing error is a `404` for wrong paths, produced by Go's default mux. The body is `404 page not found\n` with status `404`. This is not customized.

## 9. Key Design Decisions

### 9.1 Single File, No Packages

**Context**: The PRD mandates exactly one file at `cmd/healthz/main.go`. We could theoretically argue for a `pkg/health/handler.go` for testability.

**Options considered**:
1. Single file `cmd/healthz/main.go` with handler defined inline.
2. Separate `internal/health/handler.go` with handler, imported by `main.go`.

**Chosen**: Option 1.

**Rationale**: The PRD constraint FR-007 ("no files other than `cmd/healthz/main.go` shall be created") eliminates option 2. Beyond the constraint, a 3-byte response handler does not benefit from indirection — there is no logic to unit-test independently.

**Consequences**: If the handler grows (e.g., database connectivity checks), this decision must be revisited. For now, the handler is a single function.

### 9.2 No HTTP Method Filtering

**Context**: The PRD specifies behavior for `GET /healthz` but is silent on other methods. PRD §6 explicitly places method handling out of scope.

**Options considered**:
1. Accept all methods (default `ServeMux` behavior).
2. Check `r.Method` and return `405 Method Not Allowed` for non-GET.

**Chosen**: Option 1.

**Rationale**: PRD §6 explicitly defers this. Adding method checks introduces branching logic and a second response path that must be tested, for zero stated benefit. Health-check probes universally use GET.

**Consequences**: A `POST /healthz` returns `200 ok\n`. This is unconventional but harmless for a health endpoint. If strictness is later required, a method check is a one-line addition.

### 9.3 Explicit `http.Server` Struct vs. `http.ListenAndServe` Convenience Function

**Context**: FR-006 mandates using `http.Server{}` directly.

**Options considered**:
1. `http.ListenAndServe(":8080", mux)` — fewer lines.
2. Construct `http.Server{Addr: ":8080", Handler: mux}` and call `server.ListenAndServe()`.

**Chosen**: Option 2.

**Rationale**: Explicit PRD requirement. Additionally, the `http.Server` struct is the extension point for future timeouts, TLS config, and graceful shutdown — even though those are out of scope now.

**Consequences**: Two extra lines of code. No functional difference for current requirements.

### 9.4 `log.Fatal` for Startup/Runtime Errors

**Context**: If `ListenAndServe` returns a non-nil error, the process must communicate failure.

**Options considered**:
1. `log.Fatal(err)` — prints to stderr, calls `os.Exit(1)`.
2. `fmt.Fprintf(os.Stderr, ...)` + `os.Exit(1)`.
3. `panic(err)`.

**Chosen**: Option 1.

**Rationale**: `log.Fatal` is idiomatic Go for fatal errors in `main`. It produces a timestamp and message on stderr, which container runtimes capture. `panic` produces a stack trace that is noise for a port-binding error. `fmt.Fprintf` loses the timestamp.

**Consequences**: Imports `log` in addition to `net/http`. No third-party dependency introduced.

### 9.5 Dedicated `ServeMux` vs. `DefaultServeMux`

**Context**: Go's `http.HandleFunc` registers on the global `DefaultServeMux`. Alternatively, we construct a local `http.NewServeMux()`.

**Options considered**:
1. Use `http.DefaultServeMux` (register via `http.HandleFunc`, pass `nil` as `Handler` to `http.Server`).
2. Create a local `mux := http.NewServeMux()` and pass it as `Handler`.

**Chosen**: Option 2.

**Rationale**: Using `DefaultServeMux` is a known footgun — any imported package can register routes on it via `init()`. A local mux is explicit about what routes exist. The cost is one extra line.

**Consequences**: The handler set is fully controlled by `main`. No surprise routes from transitive imports (though there are no imports beyond stdlib here).

## 10. Open Questions

| # | Question | Impact | Recommendation |
|---|---|---|---|
| **OQ-1** | The repository has no `go.mod`. Modern Go (≥1.16) requires module mode by default. Creating `go.mod` would violate FR-007 ("no other files created"). | `go run cmd/healthz/main.go` and `go build` will fail in module mode without `go.mod`. | **Resolve before implementation.** The pragmatic answer is to create a `go.mod` (one line: `module <name>`) and treat it as infrastructure, not application code — amending FR-007 to exclude module metadata. Alternatively, set `GO111MODULE=off` in the build environment, but this is deprecated. The implementer should create `go.mod` (and `go.sum` if needed) as a prerequisite, acknowledging the PRD tension. |
| **OQ-2** | Minimum supported Go version. | Low risk — `net/http.Server` exists since Go 1.0. `http.NewServeMux` exists since Go 1.0. No modern APIs are needed. | Assume Go 1.21+ (current stable) for `go.mod` `go` directive. No code changes needed for older versions. |
| **OQ-3** | Should `Content-Type` be explicitly set to `text/plain; charset=utf-8`? | Go's `http.DetectContentType` will infer `text/plain` for `"ok\n"`, but the PRD doesn't specify a `Content-Type` requirement. | Do not explicitly set it. Go's default behavior produces the correct header. Explicitly setting it adds a line with no behavioral change. If the response body changes later, an explicit header prevents misdetection — but that's a future concern. |