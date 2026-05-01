

# Architecture: Live Stock Ticker Web App

---

## 1. Overview

A single-page, client-side React application that renders a continuously self-updating table of simulated stock prices. All data generation, state management, and rendering occur in the browser with zero external dependencies for data. The key quality attributes are **render performance** (each tick must complete within a 16 ms frame budget), **testability** (all data logic is pure functions), and **zero-configuration startup** (`npm install && npm start`).

## 2. Target Directory

`stock-ticker`

## 3. Language

TypeScript (React + Vite)

---

## 4. Components

| Component | Responsibility | Technology | Rationale |
|---|---|---|---|
| **SeedData** | Provides the hard-coded initial stock universe (symbols, company names, starting prices) as a typed constant array. | TypeScript module (plain object export) | A static data file is the simplest artifact that satisfies FR-001/FR-006; no runtime logic needed. |
| **PriceEngine** | Computes the next price for a single stock given its current price, applying a constrained random delta (±0.5 %, floor $0.01). Pure function, no side effects. | TypeScript module (exported functions) | Isolating the math as a pure function satisfies NFR-007 and makes unit testing trivial without timers or DOM. |
| **TickOrchestrator** | Owns the `setInterval` lifecycle: starts the timer on mount, calls PriceEngine for every stock on each tick, and produces the next complete state snapshot. Exposes a custom React hook (`useTicker`). | React hook (`useEffect` + `useRef` + `useState`) | A hook encapsulates the timer side-effect and cleanup, preventing memory leaks (NFR-003). Keeps the interval logic out of UI components. |
| **Formatters** | Pure functions that format a number to a price string (`$142.57`), a signed percent string (`+0.35%`), and select a direction indicator (`▲`, `▼`, or empty string). | TypeScript module (exported functions) | Separating formatting from rendering enables unit testing without DOM (NFR-007) and reuse across cells. |
| **App** | Top-level React component. Renders the App Shell: header (title + timestamp), TickerTable, and wraps everything in the ErrorBoundary. | React functional component | Single entry point; composes all UI sub-trees. |
| **TickerTable** | Renders the `<table>` element with header row and one `StockRow` per stock. Receives the full stock state array as a prop. | React functional component | Owns table semantics (`<table>`, `<thead>`, `<tbody>`, `<caption>`) for accessibility. |
| **StockRow** | Renders a single `<tr>` with five cells (symbol, company name, price, change, % change). Applies color class and flash animation class based on tick direction. | React functional component + `React.memo` | `React.memo` prevents re-render when a row's data reference hasn't changed, supporting the 16 ms frame budget (NFR-001). |
| **ErrorBoundary** | Catches uncaught JavaScript errors in the React render tree and displays a recovery message with a Refresh button. Moves focus to the error container on mount. | React class component (error boundaries require `componentDidCatch`) | React has no hook-based error boundary API; a class component is the only option. |

---

## 5. Interfaces

### 5.1 SeedData → TickOrchestrator

```typescript
// seed-data.ts
export interface StockSeed {
  symbol: string;        // e.g. "AAPL"
  companyName: string;   // e.g. "Apple Inc."
  initialPrice: number;  // e.g. 178.50 — must be > 0
}

export const STOCK_SEEDS: readonly StockSeed[];
// Minimum 10 entries. Frozen at build time.
```

**Error type:** None — compile-time constant. If the array is empty, TickerTable renders the empty-state message (defensive).

### 5.2 PriceEngine — function contract

```typescript
// price-engine.ts

export interface PriceUpdate {
  newPrice: number;       // rounded to 2 decimal places, ≥ 0.01
  tickDelta: number;      // newPrice − previousPrice (signed)
}

/**
 * Compute the next price for a stock.
 * Pure function — no side effects, no randomness source of its own.
 * The caller supplies the random factor so tests can be deterministic.
 *
 * @param currentPrice  must be ≥ 0.01
 * @param randomFactor  a number in the range [-1, 1], representing the
 *                      direction and magnitude within the ±0.5 % band
 * @returns PriceUpdate
 * @throws RangeError if currentPrice < 0.01 or randomFactor outside [-1, 1]
 */
export function computeNextPrice(
  currentPrice: number,
  randomFactor: number
): PriceUpdate;
```

**Error type:** `RangeError` for invalid inputs. TickOrchestrator is the only caller and always supplies valid inputs, so this is a defensive guard, not a user-facing error.

### 5.3 TickOrchestrator → UI components (useTicker hook)

```typescript
// use-ticker.ts

export type TickDirection = "up" | "down" | "neutral";

export interface StockTick {
  symbol: string;
  companyName: string;
  currentPrice: number;       // latest price after this tick
  initialPrice: number;       // session-start price (never changes)
  sessionChange: number;      // currentPrice − initialPrice
  sessionChangePercent: number; // (sessionChange / initialPrice) * 100
  tickDirection: TickDirection; // direction of THIS tick's delta
}

export interface TickerState {
  stocks: StockTick[];
  lastUpdated: Date;          // timestamp of most recent tick
}

export function useTicker(intervalMs?: number): TickerState;
// Default intervalMs = 1000. Returns a new TickerState reference on every tick.
```

**Error type:** If PriceEngine throws (should never happen in production), the error propagates to the React render cycle and is caught by ErrorBoundary.

### 5.4 Formatters — function contracts

```typescript
// formatters.ts

/** "$142.57" */
export function formatPrice(price: number): string;

/** "+1.23" or "−0.45" or "0.00" */
export function formatChange(change: number): string;

/** "+0.35%" or "−0.12%" or "0.00%" */
export function formatPercent(percent: number): string;

/** "▲" | "▼" | "" */
export function directionArrow(direction: TickDirection): string;
```

**Error type:** None — these are total functions over `number` and `TickDirection`. Non-finite inputs (`NaN`, `Infinity`) return `"—"` as a safe fallback.

### 5.5 App → ErrorBoundary

```typescript
// ErrorBoundary.tsx

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}
```

ErrorBoundary wraps the entire App content. On error, it renders a recovery UI with a "Refresh" button that calls `window.location.reload()`. Focus is moved to the error container via a `ref` + `componentDidMount`/`componentDidUpdate`.

---

## 6. Data Model

There is no persistent storage. All state lives in React component state within the browser tab's memory.

### 6.1 Entities

```
StockSeed (static, immutable)
├── symbol: string (PK — unique identifier)
├── companyName: string
└── initialPrice: number (> 0, 2 decimal places)

StockTick (derived each tick, held in useState)
├── symbol: string (FK → StockSeed.symbol)
├── companyName: string
├── currentPrice: number
├── initialPrice: number
├── sessionChange: number
├── sessionChangePercent: number
└── tickDirection: TickDirection
```

### 6.2 Relationships

- `StockSeed` 1 → 1 `StockTick` — each seed produces exactly one live tick entry. The mapping is by `symbol`.
- There is no historical price array. Only the current tick and the session-start price are retained. This bounds memory to O(n) where n = number of stocks (satisfies NFR-003).

### 6.3 Storage Decision

**In-memory React state only.** Justification: the PRD explicitly excludes persistent storage, and the data set is small (10–20 objects × ~7 fields). `useState` in the `useTicker` hook is sufficient. No `useReducer` is needed because the state transition is a single operation (replace the entire array on each tick) — there are no independent actions to dispatch.

---

## 7. API Surface

There is no backend. The "API surface" is the set of props and hooks that compose the component tree, already defined in Section 5. The only external surface is the HTTP server that Vite's dev server provides:

| Method | Path | Response | Notes |
|---|---|---|---|
| GET | `/` | `index.html` (SPA entry point) | Served by Vite dev server or any static file host |
| GET | `/assets/*` | JS/CSS bundles | Vite build output |

No custom API endpoints exist.

---

## 8. Error Handling

### 8.1 Error Classification

| Category | Source | Severity | Example |
|---|---|---|---|
| **Data invariant violation** | PriceEngine receives `currentPrice < 0.01` or `randomFactor` outside `[-1, 1]` | Bug (should never happen) | Programming error in TickOrchestrator |
| **Render error** | Any uncaught exception during React render | Fatal to the component tree | Accessing property of `undefined` due to unexpected state shape |
| **Interval leak** | `setInterval` not cleared on unmount | Degradation (memory/CPU) | Missing cleanup in `useEffect` |

### 8.2 Handling Strategy

| Category | Strategy |
|---|---|
| Data invariant violation | `RangeError` thrown by PriceEngine. Propagates to React render cycle → caught by ErrorBoundary. In tests, caught by test assertions. |
| Render error | ErrorBoundary catches via `componentDidCatch`. Renders recovery UI with "Refresh" button. Logs `error` and `errorInfo` to `console.error` (no external logging service). Focus moves to error container (`role="alert"`). |
| Interval leak | `useTicker` hook returns a cleanup function from `useEffect` that calls `clearInterval`. This is the standard React pattern and is verified by a test that mounts/unmounts the hook and asserts no lingering timers (using `jest.useFakeTimers`). |

### 8.3 User-Facing Error Contract

Only one error state is possible from the user's perspective:

```
┌─────────────────────────────────────────────┐
│  Something went wrong.                      │
│  The ticker encountered an unexpected error.│
│                                             │
│  [ Refresh Page ]                           │
└─────────────────────────────────────────────┘
```

- Container: `role="alert"`, receives programmatic focus.
- "Refresh Page" button: `<button onClick={() => window.location.reload()}>`.
- No error codes, no stack traces exposed to the user.

---

## 9. Key Design Decisions

### ADR-1: Vite over Create React App

**Context:** The PRD requires standard `npm install && npm start` tooling. CRA and Vite both satisfy this.

**Options considered:**
1. **Create React App** — widely known, but officially deprecated by the React team (2023), slow cold starts, heavy Webpack config.
2. **Vite** — fast HMR, native ESM, actively maintained, lighter output.

**Chosen:** Vite.

**Consequences:** Faster dev startup and build times. Vite's config file (`vite.config.ts`) is minimal for a vanilla React app. Trade-off: developers unfamiliar with Vite must learn its conventions (e.g., `import.meta.env` instead of `process.env`), but this app uses no environment variables.

---

### ADR-2: Single `useState` array vs. `useReducer` vs. external state library

**Context:** Each tick replaces all stock prices simultaneously. The state shape is a flat array of `StockTick` objects.

**Options considered:**
1. **`useReducer`** — useful when multiple distinct actions mutate state. Here there is exactly one action ("tick"), so the reducer would be a single-case switch — unnecessary ceremony.
2. **External state library (Zustand, Redux)** — adds a dependency for a problem that doesn't exist. There is one consumer of the state (the table), no cross-component sharing, no middleware needs.
3. **`useState` with full array replacement** — simplest model. On each tick, produce a new array. React's reconciliation + `React.memo` on `StockRow` ensures only changed rows re-render.

**Chosen:** `useState` with full array replacement.

**Consequences:** Minimal code, no new dependency. Trade-off: if the stock universe grew to thousands, the full-array replacement would create GC pressure. For 10–20 stocks this is negligible. The design can be revisited if the universe grows.

---

### ADR-3: Pure `computeNextPrice` with injected randomness vs. internal `Math.random`

**Context:** NFR-007 requires data-generation functions to be pure and testable without DOM or timer dependencies.

**Options considered:**
1. **Call `Math.random()` inside `computeNextPrice`** — simpler call site, but the function is impure and tests must mock `Math.random` globally.
2. **Accept a `randomFactor` parameter** — caller generates the random number; the function is pure. Tests pass deterministic values.

**Chosen:** Injected `randomFactor` parameter.

**Consequences:** Every call site must generate and pass a random number. In practice there is exactly one call site (`useTicker`), so the overhead is one `Math.random()` call per stock per tick — trivial. Trade-off: slightly more verbose call site. Gain: fully deterministic unit tests with no mocking.

---

### ADR-4: CSS custom properties + plain CSS modules vs. CSS-in-JS

**Context:** The PRD says to minimize runtime dependencies. The design spec defines color tokens as CSS custom properties.

**Options considered:**
1. **CSS-in-JS (styled-components, Emotion)** — adds a runtime dependency, increases bundle size, and introduces a style serialization cost on every render (conflicts with NFR-001 frame budget).
2. **Tailwind CSS** — utility-first, but adds a build dependency and a learning curve for token-based design. Overkill for a single-table UI.
3. **Plain CSS Modules (`.module.css` files) + CSS custom properties at `:root`** — zero runtime cost, native browser support, Vite supports CSS Modules out of the box.

**Chosen:** CSS Modules + CSS custom properties.

**Consequences:** No runtime style computation. Tokens are defined once in a `variables.css` file imported at the root. Trade-off: no dynamic style composition at the JS level — but the only dynamic styling is adding/removing a class name (`up` / `down` / `neutral` / `flash`), which is trivially handled by conditional `className` strings.

---

### ADR-5: Row flash via CSS class toggle + `setTimeout` vs. CSS `animation`

**Context:** FR-011 requires a ~300 ms flash on each tick. The design spec says to use a CSS class, not inline style mutation.

**Options considered:**
1. **CSS `@keyframes` animation triggered by re-adding a class** — requires removing and re-adding the class on each tick to restart the animation. This means a `useEffect` per row that toggles the class, or a key-change trick.
2. **Add class on tick, remove via `setTimeout(300)`** — straightforward, but `setTimeout` per row per tick (10–20 timers/second) could accumulate if cleanup is missed.
3. **CSS `animation` with `animation-iteration-count: 1` + a unique key per tick** — React re-mounts the element when the key changes, restarting the animation. But re-mounting destroys DOM nodes unnecessarily.
4. **`onAnimationEnd` event to remove the class** — add the flash class on tick; when the browser fires `animationend`, remove it. No `setTimeout`, no timer leak, browser-native timing.

**Chosen:** Option 4 — CSS `@keyframes` animation + `onAnimationEnd` callback to remove the class.

**Consequences:** Zero `setTimeout` timers for flash management. The browser's animation system handles timing. `prefers-reduced-motion` is handled by a media query that sets `animation: none`, so the `animationend` event fires immediately (or the class is simply never visually animated). Trade-off: requires a small `onAnimationEnd` handler on each row, but this is a single event listener per row, not per tick.

---

## 10. Open Questions

| # | Question | Architecture Impact | Recommendation |
|---|---|---|---|
| 1 | **Pause/resume (PRD OQ-3):** Should the ticker support pause/resume? | If yes: `useTicker` must expose `pause()` / `resume()` functions; a toggle button is added to the header; the timestamp live region announces state changes. The hook's `setInterval` is replaced with a start/stop pattern. | Defer to v2. The current architecture can accommodate this by extending `useTicker`'s return type without breaking existing consumers. |
| 2 | **Runtime interval control (PRD OQ-1):** Should the user adjust tick speed? | If yes: `useTicker` accepts a reactive `intervalMs` parameter; a slider/input is added to the header; the hook must `clearInterval` and `setInterval` when the value changes (debounced). | Defer to v2. The hook already accepts `intervalMs` as a parameter; making it reactive requires one additional `useEffect` dependency. |
| 3 | **Exact flash color (Design OQ-6):** What color for the row flash? | Purely visual; no architectural impact. | Use a light yellow (`#fff9c4` or similar) — neutral, high contrast with dark text, conventional "highlight" color. Confirm during implementation with a contrast check. |
| 4 | **Horizontal scroll affordance (Design OQ-5):** Fade, shadow, or other indicator for mobile overflow? | Minor CSS-only concern. No component or data model impact. | Use a CSS `box-shadow` inset on the right edge of the scroll container when `overflow-x: auto` is active. Implementable with a pseudo-element; no JS needed. |
| 5 | **Test runner choice:** Vitest (Vite-native) or Jest? | Affects `package.json` dev dependencies and test config. | Use **Vitest** — it shares Vite's transform pipeline, requires zero additional config for TypeScript/JSX, and is faster for this project size. Jest would require separate Babel/TS config. |