# Master Test Plan

## Overview

This document defines the durable testing conventions, coverage targets, and tier structure for all pipelines in this repository. Per-feature assertions belong in per-pipeline validation reports, not here.

---

## Test Tiers

All pipelines are validated across four ordered tiers. A tier is marked **SKIPPED** (not FAILED) when the required tooling is unavailable in the execution environment.

| Tier | Name | Tooling (Node projects) |
|------|------|------------------------|
| 1 | Static Analysis | `npm run lint` |
| 2 | Automated Testing | `npm test` |
| 3 | Security Scanning | `npm audit` |
| 4 | Spec Compliance | Manual mapping of PRD functional requirements to implementation |

---

## Language & Runtime

- **Primary language**: TypeScript (Node ecosystem)
- **Package manager**: npm
- **Test runner**: determined per-pipeline (Vitest is the current default for Vite-based projects)

---

## Coverage Targets

- **Spec compliance (Tier 4)**: 100% of PRD functional requirements must be explicitly mapped and verified as COMPLIANT or documented with a justified exception.

---

## Mocking & Simulation Conventions

- Time-based side-effects (e.g., `setInterval`, `setTimeout`) must be controllable in tests (fake timers or dependency injection).
- Random number generation used in price simulation must be seeded or mockable so deterministic assertions can be made.

---

## Edge-Case Categories

The following edge-case categories have been identified as relevant across pipelines and must be considered during test design:

- **Boundary values**: numeric formatting at exactly two decimal places; delta constraints at ±0.5% limits.
- **State transitions**: price unchanged vs. increase vs. decrease (neutral / green / red styling paths).
- **Animation/flash lifecycle**: row highlight triggered on update and cleared after animation completes.
- **Empty / minimal data sets**: behavior when the stock seed list is at the minimum required size.

---

## Reporting Conventions

- Validation reports use **PASS**, **FAIL**, or **SKIPPED** as the only status values for each tier.
- A pipeline summary is **ALL LAYERS PASSED** only when every executed tier (non-SKIPPED) passes.
- SKIPPED tiers must include a brief reason (e.g., "tool not available").
