# Master Architecture Document

> This document captures **project-wide** architectural decisions, conventions, and cross-cutting concerns that apply to every feature pipeline. Feature-specific component wiring and data models live in each pipeline's own `architecture.md`.

---

## 1. Repository Layout

| Path | Purpose |
|---|---|
| `stock-ticker/` | Application source root (single-page React app) |
| `.factory/` | Pipeline definitions, design docs, and run configs |

All application source code, configuration, and tests reside under `stock-ticker/`.

---

## 2. Language & Toolchain

| Concern | Choice | Rationale |
|---|---|---|
| Language | **TypeScript** (strict mode) | Type safety, IDE support, self-documenting interfaces |
| UI Framework | **React** (functional components + hooks) | Component model, ecosystem, team familiarity |
| Bundler / Dev Server | **Vite** | Fast HMR, native ESM, minimal config, actively maintained (CRA is deprecated) |
| Test Runner | **Vitest** | Shares Vite's transform pipeline; zero additional Babel/TS config needed |
| Package Manager | **npm** | Zero-config startup: `npm install && npm start` |

---

## 3. Styling Strategy

- **CSS Modules** (`.module.css`) for component-scoped styles — zero runtime cost, supported by Vite out of the box.
- **CSS Custom Properties** defined at `:root` in a shared `variables.css` file for design tokens (colors, spacing, typography).
- No CSS-in-JS runtime. Dynamic styling is achieved exclusively through conditional CSS class names.

---

## 4. State Management Convention

- Prefer React's built-in primitives (`useState`, `useEffect`, `useRef`) over external state libraries.
- Introduce an external store (e.g., Zustand) only when state must be shared across unrelated component sub-trees or when middleware (persistence, devtools) is required. Any such introduction must be recorded as an ADR in the relevant pipeline.

---

## 5. Error Handling Pattern

| Layer | Strategy |
|---|---|
| **Pure logic functions** | Throw typed errors (`RangeError`, `TypeError`) on invariant violations. These are programming errors, not user-facing. |
| **React render tree** | A top-level `ErrorBoundary` (class component — React's only API for this) catches uncaught render errors and displays a recovery UI (`role="alert"`, focus management, "Refresh" button). |
| **Side-effect cleanup** | All `useEffect` hooks that create timers, subscriptions, or listeners must return a cleanup function. Tests verify cleanup by mounting/unmounting with fake timers. |
| **Logging** | `console.error` for caught exceptions. No external logging service unless a future pipeline introduces one. |

---

## 6. Testing Conventions

- **Pure functions** (data logic, formatters) are tested with plain unit tests — no DOM, no timers.
- **Hooks** are tested via `@testing-library/react` (`renderHook`) with `vi.useFakeTimers()`.
- **Components** are tested via `@testing-library/react` with queries based on accessible roles/labels, not implementation details.
- All new code must include tests before merge.

---

## 7. Accessibility Baseline

- Semantic HTML elements (`<table>`, `<thead>`, `<caption>`, `<th scope>`, etc.) over generic `<div>` layouts.
- Dynamic status updates use ARIA live regions (`aria-live="polite"`).
- Error states use `role="alert"` with programmatic focus.
- Motion/animation respects `prefers-reduced-motion` via CSS media query.

---

## 8. Performance Baseline

- Target: each render tick completes within a **16 ms frame budget** (60 fps).
- Use `React.memo` on leaf components whose props may be referentially stable across renders.
- Avoid runtime style serialization (no CSS-in-JS).
- Keep in-memory state bounded to O(n) where n = number of active domain entities.

---

## 9. Architectural Decision Records (Global)

### ADR-G1: Vite over Create React App

**Context:** Need a standard React toolchain with `npm install && npm start`.
**Decision:** Use Vite. CRA is officially deprecated (2023), has slow cold starts, and heavy Webpack config.
**Consequences:** Faster dev/build. Developers use `import.meta.env` instead of `process.env`.

### ADR-G2: Vitest as Test Runner

**Context:** Need a test runner compatible with TypeScript + JSX without extra transform config.
**Decision:** Use Vitest — shares Vite's transform pipeline, zero additional config.
**Consequences:** Tests run with the same module resolution as the app. Jest patterns (`describe`, `it`, `expect`) are preserved (Vitest is API-compatible).

### ADR-G3: CSS Modules + Custom Properties over CSS-in-JS

**Context:** Minimize runtime dependencies and style computation cost.
**Decision:** Plain CSS Modules + CSS custom properties at `:root`.
**Consequences:** No runtime style serialization. Dynamic styling limited to class-name toggling. Acceptable trade-off for this project's complexity level.
