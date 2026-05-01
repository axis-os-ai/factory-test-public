# Task Breakdown: Live Stock Ticker Web App

## Analysis

### Major Subsystems
1. **Project Scaffold** — Vite + React + TypeScript + Vitest setup
2. **Data Layer** — SeedData, PriceEngine, Formatters (pure modules)
3. **State Layer** — useTicker hook (TickOrchestrator)
4. **UI Layer** — ErrorBoundary, StockRow, TickerTable, App
5. **Styling** — CSS variables, CSS Modules per component
6. **Integration** — Wiring all components together in App

### Dependency Order
```
Scaffold → SeedData → PriceEngine → Formatters → useTicker
                                                      ↓
                    ErrorBoundary → StockRow → TickerTable → App → Integration
                                      ↓
                                   Styling
```

---

## Tasks

### WO-001: Project Scaffold
Initialize the Vite + React + TypeScript project with Vitest configured. Produces a runnable `npm start` and `npm test` baseline.

**Files:** `stock-ticker/package.json`, `stock-ticker/vite.config.ts`, `stock-ticker/tsconfig.json`, `stock-ticker/index.html`

**Verification:** `npm install && npm start` serves a page; `npm test` runs with zero tests passing (no failures).

---

### WO-002: Entry Point and Root Mount
Create the React entry point (`main.tsx`) and a stub `App.tsx` that renders a `<div>` with a placeholder string.

**Files:** `stock-ticker/src/main.tsx`, `stock-ticker/src/App.tsx`

**Verification:** `npm start` renders "Stock Ticker" text in the browser.

---

### WO-003: SeedData Module
Implement `seed-data.ts` with the `StockSeed` interface and `STOCK_SEEDS` constant array (≥10 entries). Write unit tests asserting the array has ≥10 entries, all symbols are unique, and all `initialPrice` values are > 0.

**Files:** `stock-ticker/src/seed-data.ts`, `stock-ticker/src/seed-data.test.ts`

**Verification:** `npm test` passes all seed-data assertions.

---

### WO-004: PriceEngine Module
Implement `price-engine.ts` with `computeNextPrice(currentPrice, randomFactor): PriceUpdate`. Enforce `RangeError` guards. Write unit tests covering: normal delta, floor at $0.01, boundary `randomFactor` values (±1), and `RangeError` throws.

**Files:** `stock-ticker/src/price-engine.ts`, `stock-ticker/src/price-engine.test.ts`

**Verification:** `npm test` passes all price-engine assertions including error cases.

---

### WO-005: Formatters Module
Implement `formatters.ts` with `formatPrice`, `formatChange`, `formatPercent`, and `directionArrow`. Handle non-finite inputs with `"—"` fallback. Write unit tests for each function covering positive, negative, zero, and non-finite inputs.

**Files:** `stock-ticker/src/formatters.ts`, `stock-ticker/src/formatters.test.ts`

**Verification:** `npm test` passes all formatter assertions.

---

### WO-006: useTicker Hook
Implement `use-ticker.ts` exporting `useTicker(intervalMs?)`. Initializes state from `STOCK_SEEDS`, calls `computeNextPrice` per stock per tick, computes `sessionChange`, `sessionChangePercent`, `tickDirection`, and `lastUpdated`. Cleans up interval on unmount. Write tests using Vitest fake timers: initial state shape, state update after one tick, and interval cleanup on unmount.

**Files:** `stock-ticker/src/use-ticker.ts`, `stock-ticker/src/use-ticker.test.ts`

**Verification:** `npm test` passes all hook assertions including cleanup.

---

### WO-007: CSS Variables and Global Styles
Create `variables.css` (color tokens, typography tokens) and `global.css` (reset, base body styles, `prefers-reduced-motion` media query). Import both in `main.tsx`.

**Files:** `stock-ticker/src/styles/variables.css`, `stock-ticker/src/styles/global.css`

**Verification:** `npm start` — browser DevTools shows CSS custom properties on `:root`; no layout shift from missing base styles.

---

### WO-008: ErrorBoundary Component
Implement `ErrorBoundary.tsx` as a class component with `componentDidCatch`, recovery UI (`role="alert"`, "Refresh Page" button), and programmatic focus on error. Write a unit test that renders a throwing child and asserts the recovery UI appears.

**Files:** `stock-ticker/src/components/ErrorBoundary.tsx`, `stock-ticker/src/components/ErrorBoundary.test.tsx`

**Verification:** `npm test` passes; manually triggering an error in the browser shows the recovery UI.

---

### WO-009: StockRow Component and Styles
Implement `StockRow.tsx` wrapped in `React.memo`. Renders five cells using Formatters. Applies `up`/`down`/`neutral` color class and `flash` animation class on tick; removes `flash` via `onAnimationEnd`. Write unit tests asserting correct cell content, color class application, and `flash` class removal after `animationend`.

**Files:** `stock-ticker/src/components/StockRow.tsx`, `stock-ticker/src/components/StockRow.module.css`, `stock-ticker/src/components/StockRow.test.tsx`

**Verification:** `npm test` passes all StockRow assertions.

---

### WO-010: TickerTable Component and Styles
Implement `TickerTable.tsx` rendering `<table>` with `<caption>`, `<thead>`, `<tbody>`, and one `StockRow` per stock. Renders an empty-state message when the stocks array is empty. Write unit tests asserting header columns render, correct row count, and empty-state message.

**Files:** `stock-ticker/src/components/TickerTable.tsx`, `stock-ticker/src/components/TickerTable.module.css`, `stock-ticker/src/components/TickerTable.test.tsx`

**Verification:** `npm test` passes all TickerTable assertions.

---

### WO-011: App Component and Styles
Implement `App.tsx` fully: renders header (title + `lastUpdated` timestamp as a live region), wraps content in `ErrorBoundary`, and renders `TickerTable` with data from `useTicker`. Write a smoke test asserting the header title and table are present in the rendered output.

**Files:** `stock-ticker/src/App.tsx`, `stock-ticker/src/App.module.css`, `stock-ticker/src/App.test.tsx`

**Verification:** `npm test` passes; `npm start` shows a live-updating table.

---

### WO-012: Integration Wiring and Final Validation
Wire `main.tsx` to import global styles and mount `App`. Perform end-to-end manual verification checklist: ticker updates every second, row colors change, flash animation fires and clears, ErrorBoundary recovers from injected error, `npm run build` produces a clean dist. Add a `README.md` with setup instructions.

**Files:** `stock-ticker/src/main.tsx`, `stock-ticker/README.md`

**Verification:** `npm test` (full suite, zero failures); `npm run build` exits 0; manual browser checklist passes.

---

```yaml:work-orders
- id: WO-001
  description: "Initialize Vite + React + TypeScript project scaffold with Vitest configured. Creates package.json with all dev dependencies, vite.config.ts with vitest config block, tsconfig.json with strict settings, and index.html entry point. Running npm install && npm start must serve a page; npm test must run without configuration errors."
  files:
    - "stock-ticker/package.json"
    - "stock-ticker/vite.config.ts"
    - "stock-ticker/tsconfig.json"
    - "stock-ticker/index.html"
  dependencies: []
  status: pending

- id: WO-002
  description: "Create the React entry point main.tsx that mounts the App component into #root, and a stub App.tsx that renders a single div with the text 'Stock Ticker'. Verifies the project renders in the browser after npm start."
  files:
    - "stock-ticker/src/main.tsx"
    - "stock-ticker/src/App.tsx"
  dependencies:
    - WO-001
  status: pending

- id: WO-003
  description: "Implement seed-data.ts exporting the StockSeed interface and STOCK_SEEDS readonly constant array with at least 10 entries (symbol, companyName, initialPrice). Write seed-data.test.ts asserting: array length >= 10, all symbols are unique strings, all initialPrice values are > 0 and finite."
  files:
    - "stock-ticker/src/seed-data.ts"
    - "stock-ticker/src/seed-data.test.ts"
  dependencies:
    - WO-001
  status: pending

- id: WO-004
  description: "Implement price-engine.ts exporting the PriceUpdate interface and computeNextPrice(currentPrice, randomFactor) pure function. Apply ±0.5% delta, floor result at $0.01, round to 2 decimal places. Throw RangeError if currentPrice < 0.01 or randomFactor outside [-1, 1]. Write price-engine.test.ts covering: normal delta computation, floor enforcement, boundary randomFactor values, and RangeError throws for both invalid inputs."
  files:
    - "stock-ticker/src/price-engine.ts"
    - "stock-ticker/src/price-engine.test.ts"
  dependencies:
    - WO-001
  status: pending

- id: WO-005
  description: "Implement formatters.ts exporting formatPrice (e.g. '$142.57'), formatChange (signed, e.g. '+1.23' or '-0.45'), formatPercent (signed with % suffix), and directionArrow ('▲'|'▼'|''). Non-finite inputs return '—'. Write formatters.test.ts covering positive, negative, zero, NaN, and Infinity inputs for each function, plus all three TickDirection values for directionArrow."
  files:
    - "stock-ticker/src/formatters.ts"
    - "stock-ticker/src/formatters.test.ts"
  dependencies:
    - WO-001
  status: pending

- id: WO-006
  description: "Implement use-ticker.ts exporting the TickDirection type, StockTick interface, TickerState interface, and useTicker(intervalMs?) hook. Initialize StockTick array from STOCK_SEEDS. On each interval tick, call computeNextPrice with Math.random()*2-1 per stock, compute sessionChange, sessionChangePercent, tickDirection, and update lastUpdated. Return cleanup from useEffect to clearInterval. Write use-ticker.test.ts using Vitest fake timers: assert initial state shape matches seeds, state updates after one tick advance, and interval is cleared on unmount (no lingering timers)."
  files:
    - "stock-ticker/src/use-ticker.ts"
    - "stock-ticker/src/use-ticker.test.ts"
  dependencies:
    - WO-003
    - WO-004
  status: pending

- id: WO-007
  description: "Create src/styles/variables.css defining CSS custom properties at :root for color tokens (up-color, down-color, neutral-color, flash-color, background, surface, text-primary, text-secondary) and typography tokens (font-family, font-size-base, font-size-sm). Create src/styles/global.css with box-sizing reset, body base styles, and a prefers-reduced-motion media query setting animation: none. Import both files in main.tsx."
  files:
    - "stock-ticker/src/styles/variables.css"
    - "stock-ticker/src/styles/global.css"
  dependencies:
    - WO-002
  status: pending

- id: WO-008
  description: "Implement ErrorBoundary.tsx as a React class component with ErrorBoundaryProps and ErrorBoundaryState interfaces. Implement componentDidCatch to log to console.error. On error, render a div with role='alert' containing an error message and a Refresh Page button calling window.location.reload(). Move focus to the error container via ref in componentDidUpdate. Write ErrorBoundary.test.tsx rendering a child that throws and asserting: recovery UI is visible, role='alert' is present, Refresh button is present."
  files:
    - "stock-ticker/src/components/ErrorBoundary.tsx"
    - "stock-ticker/src/components/ErrorBoundary.test.tsx"
  dependencies:
    - WO-001
  status: pending

- id: WO-009
  description: "Implement StockRow.tsx as a React.memo functional component accepting a StockTick prop. Render a <tr> with five <td> cells: symbol, companyName, formatPrice(currentPrice), formatChange(sessionChange), formatPercent(sessionChangePercent). Apply CSS module class for up/down/neutral direction. Add flash CSS class on each render when tickDirection changes; remove it via onAnimationEnd handler. Write StockRow.test.tsx asserting: correct cell text content, correct direction class applied, flash class present after tick and removed after animationend event."
  files:
    - "stock-ticker/src/components/StockRow.tsx"
    - "stock-ticker/src/components/StockRow.module.css"
    - "stock-ticker/src/components/StockRow.test.tsx"
  dependencies:
    - WO-005
    - WO-007
  status: pending

- id: WO-010
  description: "Implement TickerTable.tsx accepting a stocks: StockTick[] prop. Render a <table> with <caption>, <thead> with five column headers (Symbol, Company, Price, Change, % Change), and <tbody> with one StockRow per stock keyed by symbol. When stocks array is empty, render an empty-state message inside tbody. Write TickerTable.test.tsx asserting: five header columns present, correct number of rows for a given stocks array, empty-state message when array is empty."
  files:
    - "stock-ticker/src/components/TickerTable.tsx"
    - "stock-ticker/src/components/TickerTable.module.css"
    - "stock-ticker/src/components/TickerTable.test.tsx"
  dependencies:
    - WO-009
  status: pending

- id: WO-011
  description: "Implement App.tsx fully: call useTicker() to get TickerState, render a <header> with the app title and lastUpdated timestamp in an aria-live='polite' region, wrap the body in ErrorBoundary, and render TickerTable with the stocks array. Create App.module.css with layout styles. Write App.test.tsx as a smoke test: mock useTicker to return a fixed TickerState, assert the header title is present, the timestamp is rendered, and the table element is present."
  files:
    - "stock-ticker/src/App.tsx"
    - "stock-ticker/src/App.module.css"
    - "stock-ticker/src/App.test.tsx"
  dependencies:
    - WO-006
    - WO-008
    - WO-010
  status: pending

- id: WO-012
  description: "Wire main.tsx to import global styles before mounting App, ensuring styles load before first render. Write README.md with setup instructions (prerequisites, npm install, npm start, npm test, npm run build). Verify full test suite passes with npm test, npm run build exits 0, and perform manual browser checklist: ticker updates each second, row colors reflect direction, flash animation fires and clears via animationend, ErrorBoundary recovery UI appears when a render error is injected."
  files:
    - "stock-ticker/src/main.tsx"
    - "stock-ticker/README.md"
  dependencies:
    - WO-007
    - WO-011
  status: pending
```