# Master Product Requirements Document — Software Factory Project

## 1. Vision

Provide a collection of minimal, production-quality Go services and tools that are easy to build, deploy, and operate. Every component should be self-contained, require zero mandatory configuration for local use, and rely exclusively on the Go standard library unless a third-party dependency is explicitly justified.

## 2. User Personas (Jobs-to-be-Done)

| Persona | Job |
|---|---|
| **Infrastructure Operator** | Deploy, monitor, and maintain running services with standard cloud-native tooling (container orchestrators, load balancers, probes). |
| **Developer** | Clone the repo, run `go build`/`go run`, and have a working component immediately — no external toolchains or services required. |

## 3. Functional Requirements (Cross-Feature)

| ID | Requirement |
|---|---|
| **MFR-001** | Each runnable component SHALL be placed under `cmd/<name>/main.go` with `package main` and a `func main` entry point. |
| **MFR-002** | Components SHALL compile and run with `go build ./cmd/<name>` and `go run ./cmd/<name>` respectively. |
| **MFR-003** | Components SHALL operate correctly with sensible hard-coded defaults and no mandatory configuration (flags, env vars, or config files). |

## 4. Non-Functional Requirements (Cross-Feature)

| ID | Requirement | Threshold / Policy |
|---|---|---|
| **MNFR-001** | **Standard library only** — No third-party Go modules unless a written justification is accepted. | 0 external dependencies by default |
| **MNFR-002** | **Static compilation** — All binaries SHALL build with `CGO_ENABLED=0`. | Default `go build` succeeds without CGO |
| **MNFR-003** | **Tests required** — Every new package or command SHALL include corresponding `_test.go` files. | All new code has test coverage |
| **MNFR-004** | **No unnecessary file churn** — A pipeline SHALL only create or modify files within its stated scope. | Enforced per-pipeline |

## 5. Conventions

- **Language:** Go (≥ 1.18, or whichever version the repository's `go.mod` specifies).
- **Project layout:** Executable entry points in `cmd/<name>/`; shared library packages (when needed) in top-level directories.
- **Error handling, logging, configuration:** Follow patterns already established in the repository; do not introduce new frameworks.

## 6. Out of Scope (Global)

- GUI or front-end applications (unless a dedicated pipeline explicitly adds one).
- Runtime dependency on external services (databases, caches, message brokers) for core health or liveness.
- Vendored or committed dependency trees (`vendor/` directory).
