# Glossary

| Canonical Name | Definition | Aliases | Lifecycle | Where it lives in code |
|---|---|---|---|---|
| **Healthcheck Server** | A single-process Go HTTP server whose sole purpose is to expose a liveness endpoint for container orchestrators and load balancers. | healthz server | Starts on process launch; runs until terminated or a fatal startup error occurs. | `cmd/healthz/main.go` |
| **healthzHandler** | A stateless `http.HandlerFunc` that writes a fixed `200 ok\n` response to every request on the `/healthz` path. | healthz handler | Exists for the lifetime of the server; registered once at startup. | `cmd/healthz/main.go` — `healthzHandler` function |
| **`/healthz`** | The HTTP endpoint (path) used for liveness and readiness probes; returns `200 OK` with body `ok\n`. | healthz endpoint, health endpoint | Available once the server is listening. | Registered on the `ServeMux` in `cmd/healthz/main.go` |
| **ServeMux** | A Go `net/http.ServeMux` instance used as the explicit HTTP request router; avoids the global `DefaultServeMux` to prevent unintended route registration by imported packages. | mux, router | Created at startup; owned by the `http.Server`. | `cmd/healthz/main.go` — local variable `mux` |
