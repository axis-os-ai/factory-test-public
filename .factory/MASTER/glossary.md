# Glossary

| Canonical Name | Definition | Aliases | Lifecycle | Where it lives in code |
|---|---|---|---|---|
| **Healthz Server** | A single-file, stateless Go HTTP server that exposes a health-check endpoint for infrastructure probes (e.g., Kubernetes liveness probes). | healthcheck server, health server | Runs for the lifetime of the process; exits on fatal port-bind failure. | `cmd/healthz/main.go` |
| **`/healthz` endpoint** | The HTTP `GET` route that returns `200 OK` with body `ok\n`, used by orchestrators and load balancers to determine process liveness. | health-check route, healthz route | Available as soon as `ListenAndServe` succeeds; unavailable only when the process is not running. | Registered on `http.ServeMux` in `cmd/healthz/main.go` |
| **ADR (Architecture Decision Record)** | A numbered record (e.g., ADR-001) capturing the context, options considered, chosen option, and consequences of a significant design decision. ADR numbers are scoped per-pipeline architecture document. | — | Immutable once accepted; superseded by a later ADR if reversed. | `architecture.md` files within `.factory/pipelines/` |
