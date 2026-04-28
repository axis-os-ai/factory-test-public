# Glossary

| Canonical Name | Definition | Aliases | Lifecycle | Where it lives in code |
|---|---|---|---|---|
| **healthz endpoint** | The HTTP `GET /healthz` route that returns `200 OK` with body `ok\n`, used by automated health probes to confirm the service is running. | health check, liveness probe | Always available while the process is listening. | `cmd/healthz/main.go` — registered on the explicit `http.ServeMux` via `mux.HandleFunc("/healthz", healthzHandler)`. |
| **newMux** | A package-level factory function that constructs and returns the application's `*http.ServeMux` with all routes registered; serves as the single source of truth for route wiring shared by both `main()` and tests. | mux builder | Called once at startup and once per test setup. | `cmd/healthz/main.go` (definition), `cmd/healthz/main_test.go` (consumption via `httptest`). |
