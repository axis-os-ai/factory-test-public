# Master Architecture

## 1. Overview

This repository hosts a suite of browser-based tools built as static, client-side-only applications. There is no backend server; every application compiles to static files (HTML, CSS, JS) suitable for deployment to any static host (e.g., GitHub Pages). All applications are written in **TypeScript**, use **React 18** for UI, and are bundled with **Vite**.

## 2. Global Constraints

| ID | Constraint |
|----|-----------|
| GC-1 | **No backend.** All applications run entirely in the browser. No server-side code, no API calls to first-party services. |
| GC-2 | **Static output.** Each application's build produces a self-contained directory of static assets (`index.html`, JS, CSS, fonts/images). A build step during development is acceptable. |
| GC-3 | **No external runtime dependencies at page load.** No CDN-loaded scripts, fonts, or stylesheets. All assets are bundled. |
| GC-4 | **Bundle budget.** Each application's production build must be ≤ 500 KB uncompressed (total JS + CSS + fonts). |

## 3. Technology Defaults

| Concern | Choice | Rationale |
|---------|--------|-----------|
| Language | TypeScript (strict mode) | Type safety across expression engines, state machines, and UI components. |
| UI framework | React 18 (functional components, hooks) | Declarative rendering, synthetic event system, broad ecosystem. |
| Bundler | Vite (ESBuild dev / Rollup prod) | Fast builds, tree-shaking, CSS Modules, TypeScript out of the box. |
| Styling | CSS Modules (scoped) | Avoids class-name collisions across components without a CSS-in-JS runtime. |
| State management | `useReducer` (React built-in) | Sufficient for single-component-tree apps; no external state library unless justified. |
| Testing | Vitest + React Testing Library | Aligned with Vite toolchain; unit tests for pure logic, component tests for UI. |

## 4. Repository Layout

Each application lives in its own top-level directory containing its source, tests, and Vite config. Shared code (if any emerges) would live in a `shared/` directory; none exists yet.

```
<app-directory>/
  src/
  public/
  tests/
  vite.config.ts
  tsconfig.json
  package.json
```

## 5. Applications

| Directory | Description | Key Subsystems |
|-----------|-------------|----------------|
| `calculator` | Scientific calculator SPA | ExpressionEngine (tokenizer → parser → evaluator), CalculatorState (useReducer FSM), UI layer (React components) |

## 6. Cross-Cutting Concerns

### 6.1 Accessibility

All applications target **WCAG 2.1 Level A** at minimum. Specific requirements:
- Keyboard operability for all interactive elements.
- `aria-live` regions for dynamic content updates.
- Minimum 44 × 44 px touch targets on mobile.

### 6.2 Error Handling

- Pure-logic modules return typed `Result` objects (`{ ok: true, value } | { ok: false, error }`) — they never throw.
- UI trees are wrapped in a React Error Boundary at the app root as a defensive fallback.
- There are no network calls and therefore no retry strategies.

### 6.3 Persistence

By default, applications hold state in-memory only (React component tree). Persistent storage (localStorage, IndexedDB) is introduced per-application only when the PRD explicitly requires it.

## 7. Deployment

Each application is deployed independently. The Vite production build outputs a `dist/` folder that can be served by any static file host. No server-side rendering, no serverless functions.
