# Glossary

| Canonical Name | Definition | Aliases | Lifecycle | Where it lives in code |
|---|---|---|---|---|
| **Healthcheck Server** | A single-process Go HTTP server that exposes a health endpoint for infrastructure probes; built with zero third-party dependencies. | healthz server, health-check server | Starts on process launch, runs until fatal error or signal. | `cmd/healthz/main.go` |
| **`/healthz` endpoint** | The sole HTTP API route, responding to requests with status `200` and body `ok\n` to signal process liveness. | health endpoint, healthz route | Available once the server's listener is bound. | Handler registered on a dedicated `http.ServeMux` in `cmd/healthz/main.go` |
| **ServeMux (dedicated)** | A locally-constructed `http.NewServeMux()` used instead of Go's `DefaultServeMux` to keep the route table explicit and isolated from transitive imports. | local mux | Created at startup in `main()`, passed to `http.Server.Handler`. | `cmd/healthz/main.go` |
