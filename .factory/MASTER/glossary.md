# Glossary

> Canonical domain terms used across pipelines. Each entry gives a short definition, optional aliases, lifecycle notes, and where the concept lives in code.

---

### StockSeed
**Definition:** An immutable record describing one stock's identity and session-start price (symbol, company name, initial price).
**Aliases:** seed entry, seed record
**Lifecycle:** Created at build time as a static constant; never mutated at runtime.
**Where it lives in code:** `stock-ticker/src/seed-data.ts` — exported as `STOCK_SEEDS: readonly StockSeed[]`.

---

### StockTick
**Definition:** A derived, per-tick snapshot of a single stock's current price, session-level change, and most-recent tick direction.
**Aliases:** tick entry, stock state
**Lifecycle:** Recomputed every tick interval; held in React component state (`useState`). No historical ticks are retained.
**Where it lives in code:** `stock-ticker/src/use-ticker.ts` — element type of the `TickerState.stocks` array.

---

### TickDirection
**Definition:** A discriminated string union (`"up" | "down" | "neutral"`) indicating whether the most recent tick's price moved up, down, or stayed the same.
**Aliases:** direction
**Lifecycle:** Recomputed each tick as part of `StockTick`.
**Where it lives in code:** `stock-ticker/src/use-ticker.ts`.

---

### PriceUpdate
**Definition:** The return type of the price-computation function, containing the new price and the signed delta from the previous price.
**Aliases:** —
**Lifecycle:** Ephemeral; produced by `computeNextPrice` and consumed immediately by the tick orchestrator.
**Where it lives in code:** `stock-ticker/src/price-engine.ts`.

---

### PriceEngine
**Definition:** A pure-function module that computes the next price for a stock given its current price and an externally supplied random factor (±0.5 % band, floor $0.01).
**Aliases:** —
**Lifecycle:** Stateless; invoked once per stock per tick.
**Where it lives in code:** `stock-ticker/src/price-engine.ts` — exports `computeNextPrice()`.

---

### TickOrchestrator
**Definition:** The component (exposed as the `useTicker` React hook) that owns the `setInterval` lifecycle, drives the PriceEngine for every stock on each tick, and produces the authoritative `TickerState` consumed by UI components.
**Aliases:** `useTicker` hook
**Lifecycle:** Active while the host component is mounted; cleans up the interval on unmount.
**Where it lives in code:** `stock-ticker/src/use-ticker.ts` — exports `useTicker()`.

---

### TickerState
**Definition:** The top-level state object returned by `useTicker`, containing the full array of `StockTick` entries and a `lastUpdated` timestamp.
**Aliases:** ticker snapshot
**Lifecycle:** Replaced (immutable swap) on every tick interval.
**Where it lives in code:** `stock-ticker/src/use-ticker.ts`.

---

### ErrorBoundary
**Definition:** A React class component that catches uncaught render-phase errors in the component tree and displays a recovery UI with a "Refresh Page" button.
**Aliases:** —
**Lifecycle:** Mounted once at the application root; activates only on error.
**Where it lives in code:** `stock-ticker/src/ErrorBoundary.tsx`.
