# Product Requirements Document — Master

---

## 1. Product Vision

A self-contained, client-side React web application that simulates real-time financial market data entirely in the browser. The app requires no paid API subscriptions, API keys, external data providers, or network connectivity — delivering a realistic "live market" experience powered by deterministic mock data generation.

---

## 2. User Personas and Jobs-to-be-Done

| Persona | Job to be Done |
|---|---|
| **Demo Presenter** | Display a realistic-looking live data feed without configuring external services or credentials. |
| **Frontend Developer** | Study, extend, or reference a well-structured, testable React codebase that simulates streaming/real-time data. |
| **Educator / Student** | Use a zero-setup application to teach or learn real-time data visualization, state management, and conditional styling. |

---

## 3. Cross-Cutting Functional Principles

| ID | Principle |
|---|---|
| **FP-01** | All displayed data MUST be generated from deterministic mock/simulated sources. No external API calls, WebSocket connections, or network requests for data. |
| **FP-02** | The application MUST function as a single-page, client-side app with no backend server, database, or server-side process. |
| **FP-03** | Data-generation logic MUST be implemented as pure functions (no side effects) to enable straightforward unit testing. |

---

## 4. Non-Functional Requirements

| ID | Attribute | Requirement |
|---|---|---|
| **NFR-01** | Performance | UI re-renders MUST complete within a 16 ms frame budget (60 fps) on a mid-range device for the expected data set size. |
| **NFR-02** | Startup | The app MUST be interactive within 3 seconds of page load on a broadband connection. |
| **NFR-03** | Stability | The app MUST run continuously for ≥ 60 minutes without memory leaks causing unresponsiveness (heap growth ≤ 10 MB). |
| **NFR-04** | Browser Support | Latest stable versions of Chrome, Firefox, Safari, and Edge — no layout or functional regressions. |
| **NFR-05** | Responsiveness | Usable on viewports from 375 px (mobile) to 1920 px (desktop). |
| **NFR-06** | Accessibility | WCAG 2.1 AA compliance; color MUST NOT be the sole means of conveying information (redundant non-color indicators required). |
| **NFR-07** | Testability | ≥ 90 % line coverage on data-generation and formatting modules; all pure-function modules testable in a Node.js runner without DOM dependencies. |

---

## 5. Constraints

| Category | Constraint |
|---|---|
| **Framework** | React (explicitly required). |
| **Data** | 100 % mock/simulated. No external data services. |
| **Build & Run** | Standard Node.js / npm tooling (`npm install && npm start`). No proprietary build systems. |
| **Dependencies** | Minimize third-party runtime dependencies. Utility CSS or CSS-in-JS acceptable; heavy component libraries should be avoided unless already present. |
| **Repository Layout** | Self-contained in a single directory within this repository. No mono-repo tooling changes. |

---

## 6. Out of Scope (Project-Wide)

The following are **not** part of this project unless a future pipeline explicitly re-scopes them:

- Real market data integration (any external financial API)
- Backend server or any server-side process
- User authentication or accounts
- Persistent storage (database, localStorage for historical data)
- Historical charts or advanced visualizations (candlestick, etc.)
- Portfolio tracking, watchlists, or personalization
- Trading or order-entry functionality
- Internationalization / localization

---

## 7. Success Criteria (Project-Level)

| # | Criterion |
|---|---|
| 1 | The app builds and starts with only `npm install && npm start` on a clean clone. |
| 2 | All unit tests pass (`npm test`) meeting the coverage threshold in NFR-07. |
| 3 | The app runs for 60 minutes without freezing, crashing, or becoming unresponsive. |
| 4 | The app renders correctly across all supported browsers (NFR-04) and viewport sizes (NFR-05). |
