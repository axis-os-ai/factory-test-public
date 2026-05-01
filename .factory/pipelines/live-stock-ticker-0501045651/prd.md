

# Product Requirements Document: Live Stock Ticker Web App

---

## 1. Overview

### Problem Statement
Developers, educators, and demo teams need a self-contained stock ticker application that simulates real-time market data without requiring paid API subscriptions, API keys, or network connectivity to external data providers. No such standalone, mock-data-driven ticker exists in this repository today.

### Product Vision
A single-page React web application that displays a continuously updating table of stock prices driven entirely by deterministic mock data generation. The app provides a realistic "live market" experience — prices fluctuate, visual indicators communicate direction, and the UI updates automatically — all without any external service dependency.

### Scope Boundary
This is a **standalone, client-side web application**. All data generation, state management, and rendering happen in the browser. There is no backend server, no database, no authentication, and no real market data integration.

---

## 2. User Personas and Goals

| Persona | Description | Primary Goal |
|---|---|---|
| **Demo Presenter** | Someone showcasing a product, dashboard, or design system | Embed or display a realistic-looking live ticker without configuring external APIs |
| **Frontend Developer** | Engineer building or learning React patterns for real-time UIs | Study or extend a well-structured, testable codebase that simulates streaming data |
| **Educator / Student** | Teacher or learner exploring real-time data visualization concepts | Use a zero-setup app that illustrates price feeds, state updates, and conditional styling |

---

## 3. Functional Requirements

### Stock Universe

| ID | Requirement | Source |
|---|---|---|
| **FR-001** | The app SHALL display a pre-defined set of at least 10 distinct stock symbols (e.g., AAPL, GOOGL, MSFT, AMZN, TSLA, META, NFLX, NVDA, JPM, V). | Inferred — a ticker needs a meaningful number of instruments to look realistic |
| **FR-002** | Each stock entry SHALL display: **symbol**, **company name**, **current price**, **price change (absolute)**, and **percent change** since the session started. | Explicit |

### Mock Data Generation

| ID | Requirement | Source |
|---|---|---|
| **FR-003** | The app SHALL generate simulated price updates automatically without any user action after initial page load. | Explicit ("update automatically") |
| **FR-004** | Price updates SHALL occur at a fixed interval between 1 and 2 seconds per tick (configurable as a constant in code, default 1 second). | Inferred — "real-time simulated" needs a defined cadence |
| **FR-005** | Each tick SHALL update the price of every stock by applying a random delta constrained to ±0.5 % of the stock's current price, ensuring prices never fall below $0.01. | Inferred — unbounded random walks produce unrealistic values; constraint keeps prices plausible |
| **FR-006** | Initial prices for each stock SHALL be seeded from a hard-coded dataset so the app produces a consistent starting state on every load. | Inferred — deterministic start enables testing |

### Visual Indicators

| ID | Requirement | Source |
|---|---|---|
| **FR-007** | When a stock's price increases on a tick, the price change and percent change fields SHALL be styled with a **green** color indicator. | Explicit ("visual indicators — up/down") |
| **FR-008** | When a stock's price decreases on a tick, the price change and percent change fields SHALL be styled with a **red** color indicator. | Explicit |
| **FR-009** | When a stock's price is unchanged on a tick, the fields SHALL be styled with a **neutral/default** color (neither green nor red). | Inferred — need to handle the zero-delta case |
| **FR-010** | Each price change SHALL display a directional arrow or equivalent symbol (▲ for up, ▼ for down) adjacent to the change value. | Explicit ("up/down" indicators) |
| **FR-011** | When a stock's price updates, the row SHALL briefly flash or highlight (for approximately 300 ms) to draw attention to the change. | Inferred — standard ticker UX; improves scannability |

### Layout and Interaction

| ID | Requirement | Source |
|---|---|---|
| **FR-012** | The app SHALL render stocks in a tabular list with columns: Symbol, Company Name, Price, Change, % Change. | Explicit (implied by "display … stock prices … price changes") |
| **FR-013** | Prices SHALL be formatted to exactly two decimal places with a leading dollar sign (e.g., `$142.57`). | Inferred — standard financial formatting |
| **FR-014** | Percent change SHALL be formatted to two decimal places followed by a `%` sign, with a `+` prefix for positive values (e.g., `+0.35%`, `-0.12%`). | Inferred |
| **FR-015** | The app SHALL include a visible header or title identifying it as a "Live Stock Ticker" or equivalent. | Inferred — basic usability |
| **FR-016** | The app SHALL include a visible timestamp showing the time of the most recent tick update, formatted in the user's local time zone (HH:MM:SS). | Inferred — users need to confirm data is "live" |

---

## 4. Non-Functional Requirements

| ID | Attribute | Requirement | Threshold |
|---|---|---|---|
| **NFR-001** | Performance | UI re-render per tick SHALL complete without dropped frames on a mid-range device. | Frame budget: each tick render ≤ 16 ms (60 fps) for a list of 10–20 stocks |
| **NFR-002** | Startup Time | The app SHALL be interactive (first tick visible) within 3 seconds of page load on a broadband connection. | Time-to-interactive ≤ 3 s |
| **NFR-003** | Stability | The app SHALL run continuously for at least 60 minutes without memory leaks causing page unresponsiveness. | Heap growth ≤ 10 MB over 60 min of continuous ticking |
| **NFR-004** | Browser Support | The app SHALL function correctly on the latest stable versions of Chrome, Firefox, Safari, and Edge. | No layout or functional regressions across these four browsers |
| **NFR-005** | Responsiveness | The layout SHALL be usable on viewports from 375 px (mobile) to 1920 px (desktop) wide. | All columns visible or horizontally scrollable; no content clipping |
| **NFR-006** | Accessibility | Color indicators SHALL NOT be the sole means of conveying direction; directional symbols (FR-010) provide a redundant non-color channel. | WCAG 2.1 AA: 1.4.1 Use of Color |
| **NFR-007** | Testability | All mock data generation logic SHALL be pure functions (no side effects) so they can be unit-tested without DOM or timer dependencies. | 100 % of data-generation functions callable in a Node.js test runner |

---

## 5. Constraints and Dependencies

| Category | Constraint |
|---|---|
| **Framework** | Frontend MUST use React (explicitly requested). |
| **Data** | All market data MUST be mock/simulated. No external API calls, WebSocket connections, or network requests for price data. |
| **Deployment** | The app MUST be buildable and runnable with standard Node.js/npm tooling (`npm install && npm start`). No proprietary build systems. |
| **Dependencies** | Minimize third-party runtime dependencies. A CSS-in-JS library or utility CSS framework is acceptable; a full component library (e.g., Material UI) is not required and should be avoided unless already in the repo. |
| **Repository** | The app lives in this repository. No mono-repo tooling changes; the app should be self-contained in a single directory (e.g., `/stock-ticker`). |

---

## 6. Out of Scope

The following are explicitly **not** part of this project:

- Real market data integration (APIs such as Alpha Vantage, IEX, Yahoo Finance)
- Backend server, WebSocket server, or any server-side process
- User authentication or user accounts
- Persistent storage (database, localStorage for historical data)
- Historical price charts or candlestick graphs
- Portfolio tracking, watchlists, or personalization
- Search or filtering of stocks
- Trading or order-entry functionality
- Dark mode / theme switching (unless trivially achievable)
- Internationalization / localization

---

## 7. Success Criteria

| # | Observable Outcome | Measurement |
|---|---|---|
| 1 | A user opens the app and sees 10+ stock symbols with prices within 3 seconds. | Manual verification; automated integration test |
| 2 | Prices visibly change every ~1 second without user interaction. | Observe for 30 seconds; confirm ≥ 25 ticks occurred |
| 3 | Green/red coloring and directional arrows correctly reflect the direction of each tick's price movement. | Automated unit tests on indicator logic; visual spot-check |
| 4 | The app runs for 60 minutes without freezing, crashing, or becoming unresponsive. | Soak test in Chrome with Performance Monitor open |
| 5 | All unit tests pass (`npm test`) with ≥ 90 % line coverage on data-generation and formatting modules. | CI test run |
| 6 | The app builds and starts with only `npm install && npm start` on a clean checkout. | Verified on a fresh clone |

---

## 8. Open Questions

| # | Question | Impact if Unresolved |
|---|---|---|
| OQ-1 | Should the tick interval be user-adjustable at runtime (e.g., a slider), or is a code-level constant sufficient? | Determines whether a settings UI is needed. **Current assumption: code-level constant only.** |
| OQ-2 | Is there a preferred set of stock symbols beyond the 10 suggested, or should the list be arbitrarily chosen? | Affects seed data file. **Current assumption: author's discretion, minimum 10.** |
| OQ-3 | Should the app support pausing and resuming the ticker? | Adds interaction complexity. **Current assumption: not required (out of scope) unless explicitly requested.** |
| OQ-4 | Is there a preferred React bootstrapping tool (Create React App, Vite, Next.js static export)? | Affects project scaffolding. **Current assumption: Vite (modern default), but any standard tool is acceptable.** |