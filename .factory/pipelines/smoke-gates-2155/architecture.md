

# Architecture: Go HTTP Healthcheck Server

## 1. Overview

A single-process, single-file Go HTTP server that listens on `:8080` and responds to `GET /healthz` with a `200 ok\n` response. The key quality attributes are minimal footprint (standard library only, sub-millisecond response), zero-configuration startup, and deterministic behavior for automated health probes. A companion test file validates the behavioral contract using Go's `httptest` package.

## 2. Target Directory

`cmd/healthz`

## 3. Language

go

## 4. Components

| Component | Responsibility | Technology | Rationale |
|---|---|---|---|
| **main (entry point)** | Start an HTTP server bound to `:8080` with a single registered route. | Go `net/http` (`http.ListenAndServe`, `http.ServeMux`) | Standard library satisfies all requirements; no third-party router is warranted for a single route. |
| **healthzHandler (handler func)** | Respond to requests on `/healthz` with status `200` and body `ok\n`. | Go `net/http.HandlerFunc` | A plain function registered on the default or explicit mux. No interface abstraction needed for a single handler. |
| **test suite** | Verify the `/healthz` response contract (status, body, content-type) and the 404 behavior for unregistered paths. | Go `testing` + `net/http/httptest` | `httptest.NewServer` / `httptest.NewRecorder` allow in-process testing without binding a real port, avoiding flaky CI from port conflicts. |

There are exactly two files: `cmd/healthz/main.go` (production) and `cmd/healthz/main_test.go` (test). No packages, no sub-directories, no shared libraries.

## 5. Interfaces

There is one internal boundary: `main` → `healthzHandler`.

### main → healthzHandler

| Aspect | Detail |
|---|---|
| **Registration** | `mux.HandleFunc("/healthz", healthzHandler)` |
| **Input type** | `http.ResponseWriter`, `*http.Request` (standard `http.HandlerFunc` signature) |
| **Output type** | Writes to `http.ResponseWriter`: status `200`, body `[]byte("ok\n")` |
| **Error type** | None. The handler is unconditional; it cannot fail. `Write` errors (broken client connection) are silently dropped per standard Go HTTP server behavior. |

### main → http.ListenAndServe

| Aspect | Detail |
|---|---|
| **Input** | Address string `":8080"`, `http.Handler` (the mux) |
| **Output** | Blocks until error |
| **Error type** | `error` — returned only if the listener cannot bind (port in use, permission denied). The program calls `log.Fatal(err)` to exit with status 1 and print the error to stderr. |

### test → httptest.NewServer (or httptest.NewRecorder)

| Aspect | Detail |
|---|---|
| **Input** | The same `http.Handler` (mux) used by `main` |
| **Output** | `*http.Response` from test client calls |
| **Assertion targets** | `StatusCode`, `Body` bytes, `Content-Type` header |

## 6. Data Model

There is no persistent data. The system is stateless and stores nothing between requests.

| Entity | Fields | Storage | Justification |
|---|---|---|---|
| **HTTP Request** (transient) | Method `string`, URL.Path `string` | In-memory, per-request, owned by `net/http` | Standard library manages allocation and GC per connection. |
| **HTTP Response** (transient) | StatusCode `int` (200), Body `[]byte` ("ok\n"), Header `Content-Type` ("text/plain; charset=utf-8") | Written to TCP socket via `http.ResponseWriter` | No buffering or caching needed; response is 3 bytes. |

No database, no file I/O, no in-memory cache.

## 7. API Surface

### `GET /healthz`

| Field | Value |
|---|---|
| **Method** | GET |
| **Path** | `/healthz` |
| **Request headers** | None required |
| **Request body** | None |
| **Response status** | `200 OK` |
| **Response headers** | `Content-Type: text/plain; charset=utf-8` |
| **Response body** | `ok\n` (3 bytes: `0x6F 0x6B 0x0A`) |

**Error responses for `/healthz`:**

| Condition | Status | Body | Rationale |
|---|---|---|---|
| Non-GET method (POST, PUT, DELETE, etc.) on `/healthz` | `200 OK` | `ok\n` | See Decision D-002. The handler does not discriminate by method. This matches Go `http.ServeMux` behavior pre-1.22 and keeps the handler trivial. |

### `* /*` (any other path)

| Field | Value |
|---|---|
| **Method** | Any |
| **Path** | Anything other than `/healthz` |
| **Response status** | `404 Not Found` |
| **Response body** | `404 page not found\n` (Go default) |
| **Response headers** | `Content-Type: text/plain; charset=utf-8` |

No other endpoints exist.

## 8. Error Handling

### Error Classification

| Error | Source | Severity | Handling |
|---|---|---|---|
| **Port bind failure** | `http.ListenAndServe` returns `error` (e.g., `EADDRINUSE`, `EACCES`) | Fatal | `log.Fatal(err)` — prints to stderr, exits process with code 1. No retry; the operator must resolve the port conflict. |
| **Client disconnect mid-write** | `ResponseWriter.Write` returns `error` | Ignorable | The 3-byte write is atomic in practice. Even if the client disconnects, the goroutine completes and is reclaimed. No explicit handling needed. |
| **Panic in handler** | Programmer error (not possible in this handler, but for completeness) | Recoverable | Go's `net/http` server has a built-in recovery that logs the panic and keeps the server running. No custom middleware needed. |

### Retry Strategy

Not applicable. The server is stateless and unconditional. Callers (probes) implement their own retry/backoff; the server has no outbound calls to retry.

### User-Facing Error Contract

The only user-facing error is the 404 for unregistered paths, which uses Go's default response. There is no custom error JSON/body schema.

## 9. Key Design Decisions

### D-001: Explicit `http.ServeMux` vs. `http.DefaultServeMux`

| Aspect | Detail |
|---|---|
| **Context** | Go allows registering handlers on the package-level `http.DefaultServeMux` (via `http.HandleFunc`) or on an explicitly created `http.NewServeMux()`. |
| **Option A** | Use `http.DefaultServeMux` — fewer lines of code. |
| **Option B** | Create an explicit `mux := http.NewServeMux()` and pass it to `http.ListenAndServe`. |
| **Chosen** | **Option B** — explicit mux. |
| **Rationale** | An explicit mux is testable: the test file can call `newMux()` (a package-level function that builds and returns the mux) and pass it to `httptest`, without any global state leaking between test cases. Using `DefaultServeMux` would couple tests to global state and risk interference if the test binary ever includes other packages that register on the default mux. |
| **Trade-off** | Two extra lines of code. Acceptable. |

### D-002: No HTTP method restriction on `/healthz`

| Aspect | Detail |
|---|---|
| **Context** | The PRD specifies `GET /healthz`. Should the handler reject `POST /healthz` with 405? |
| **Option A** | Check `r.Method` and return 405 for non-GET. |
| **Option B** | Respond 200 to all methods on `/healthz`. |
| **Chosen** | **Option B** — respond 200 regardless of method. |
| **Rationale** | Health probes universally use GET. Adding method checking adds branching, a second test case, and no practical safety benefit for a side-effect-free endpoint. Go's `ServeMux` (pre-1.22) does not natively support method-based routing, so Option A requires manual `if` logic. |
| **Trade-off** | A `POST /healthz` returns 200, which is semantically imprecise but harmless for a read-only, side-effect-free endpoint. |

### D-003: Expose a `newMux()` helper function for testability

| Aspect | Detail |
|---|---|
| **Context** | The test file needs access to the same `http.Handler` that `main()` uses, without starting a real TCP listener. |
| **Option A** | Export the handler function and have the test build its own mux. |
| **Option B** | Define a package-level `newMux() *http.ServeMux` function that both `main()` and tests call. |
| **Option C** | Test by starting the real server on a random port and making HTTP calls. |
| **Chosen** | **Option B** — `newMux()` function. |
| **Rationale** | Single source of truth for route registration. `main()` calls `newMux()` and passes the result to `ListenAndServe`. Tests call `newMux()` and pass the result to `httptest.NewServer` or `httptest.NewRecorder`. Option C is flaky (port conflicts) and slow. Option A duplicates route wiring. |
| **Trade-off** | The handler function and `newMux` are unexported (lowercase), keeping the package surface minimal, but this means external packages cannot import them. This is intentional — the binary is not a library. |

### D-004: `log.Fatal` on bind failure vs. `os.Exit`

| Aspect | Detail |
|---|---|
| **Context** | When `ListenAndServe` returns a non-nil error, the process must terminate. |
| **Option A** | `log.Fatal(err)` — prints timestamped error to stderr, calls `os.Exit(1)`. |
| **Option B** | `fmt.Fprintf(os.Stderr, ...)` + `os.Exit(1)`. |
| **Chosen** | **Option A** — `log.Fatal`. |
| **Rationale** | Standard Go idiom for fatal startup errors. Includes timestamp. One line vs. two. |
| **Trade-off** | `log.Fatal` calls `os.Exit(1)` which does not run deferred functions. Acceptable because there are no deferred cleanup actions at the `main` scope. |

## 10. Open Questions

| # | Question | Impact | Recommended Resolution |
|---|---|---|---|
| **OQ-001** | No `go.mod` is visible in the repository tree. `go build ./cmd/healthz` requires a module. Must a `go.mod` be created? | Build will fail without it. | Create `go.mod` with `module github.com/<org>/<repo>` (or whatever the canonical module path is) and `go 1.20`. This is a prerequisite, not part of this architecture's file scope. Flag to the team lead for resolution before implementation begins. |
| **OQ-002** | The PRD lists creating `cmd/healthz/main_test.go` as a success criterion (#6) but also states "do not modify any other files." Does creating a *new* test file violate that constraint? | If tests are blocked, repository rule "write tests for all new code" is violated. | Interpret the constraint as "do not modify *existing* files." Creating new files in the target directory is permitted. The test file `cmd/healthz/main_test.go` is in scope. |