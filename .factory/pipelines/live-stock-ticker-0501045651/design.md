# Design Specification: Live Stock Ticker Web App

---

## Information Architecture

- **App Shell**
  - App Header
    - App title ("Live Stock Ticker" or equivalent)
    - Last-updated timestamp (HH:MM:SS, local time zone)
  - Ticker Table
    - Table Header Row (column labels)
    - Stock Rows (one per symbol, 10+ entries)
      - Symbol cell
      - Company Name cell
      - Price cell
      - Change cell (absolute Δ + directional arrow)
      - % Change cell (formatted percent + directional arrow)
  - (No navigation, no sidebar, no modal flows — single surface)

---

## Screen Flow

### Screen: Ticker Table (the only screen)

**Entry point:**
User opens the app URL in a browser. No login, no onboarding, no configuration step. The app is immediately the ticker table.

**Primary action:**
None required from the user. The table self-updates on every tick (~1 s interval). The user's primary activity is passive observation — reading prices and direction indicators.

**Secondary actions:**
None in v1 scope. (See Open Questions for pause/resume and interval control.)

**Success state:**
- App header is visible with title and a timestamp that increments each second.
- Table displays 10+ rows, each with symbol, company name, price, change, and % change.
- On each tick, affected rows briefly flash/highlight (~300 ms), then settle to their green/red/neutral color state.
- Timestamp updates to reflect the most recent tick time.

**Error state:**
There are no external data sources, so network errors cannot occur. The only failure mode is a JavaScript runtime error crashing the React tree.
- The app SHALL render a visible, non-technical error boundary message in place of the table if an uncaught render error occurs.
- The error boundary message SHALL indicate the app encountered a problem and suggest a page refresh.
- Focus SHALL move to the error message container so screen readers announce it immediately.

**Loading state:**
Because all data is synchronous and local, the loading window is the browser's parse-and-render cycle (target ≤ 3 s per NFR-002).
- Before the first tick fires, the table SHALL render with the seeded initial prices already populated (no spinner required, no skeleton rows required — the initial data is available at mount time).
- If a skeleton/placeholder approach is chosen by the implementer for perceived performance, each row placeholder SHALL have an accessible label (e.g., `aria-label="Loading stock data"`) and SHALL be replaced by real rows before the first tick.

**Empty state:**
Not applicable in normal operation — the stock universe is hard-coded and always present. If the stock list were somehow empty (defensive case), the table body SHALL display a single full-width cell with a message indicating no data is available, rather than rendering an empty `<tbody>`.

---

## Key Interactions

### Interaction 1: Automatic Price Tick

**Trigger:** Internal `setInterval` fires at the configured cadence (default 1 s). No user gesture.

**Behavior:**
- All stock prices update simultaneously on each tick.
- Each row's Change and % Change values recalculate relative to the session-start price (not the previous tick).
- The directional arrow and color class update to reflect the new direction of the current tick's delta (up / down / unchanged).

**Optimistic vs. request-response:** Not applicable — all state is local. Updates are synchronous and immediate.

**Reversibility:** Not reversible. Price history is not stored; there is no undo. (Out of scope per PRD.)

**Loading state:** None — the update is synchronous. No spinner, no skeleton.

**Row flash on update:**
- On each tick, every row that receives a price change SHALL apply a brief highlight (approximately 300 ms).
- The highlight SHALL be implemented via a CSS class added at tick time and removed after the duration — not via inline style mutation on every render cycle.
- The flash color SHALL be visually distinct from both the green/red change indicators and the default row background, but need not carry semantic meaning (it signals "something changed here," not direction).
- The flash SHALL NOT be the sole indicator of change — the color and arrow already carry that information. The flash is an attention affordance only.
- For users who have enabled `prefers-reduced-motion`, the flash animation SHALL be suppressed entirely. The color and arrow indicators remain.

**Success feedback:** The timestamp in the header updates to the current HH:MM:SS. The row colors and arrows reflect the new direction. No toast, no notification.

**Failure feedback:** If the interval callback throws, the error boundary (described in Screen Flow) catches it.

---

### Interaction 2: Error Boundary Recovery

**Trigger:** Uncaught JavaScript error in the render tree.

**Behavior:**
- React error boundary replaces the table with an error message.
- The error message container receives programmatic focus so screen readers announce it.
- The user can recover by refreshing the page (a visible "Refresh" affordance SHALL be present).

**Reversibility:** Page refresh resets all state to initial seed values — effectively a full reset.

**Loading state:** Not applicable.

**Success/failure feedback:** After refresh, the app returns to its normal success state.

---

## Accessibility

### Keyboard Navigation Map

| Element | Tab stop? | Key behavior |
|---|---|---|
| App title / header | No (decorative landmark) | — |
| Timestamp | No (live region, not interactive) | — |
| Table | Yes — table is focusable as a landmark | Arrow keys navigate cells per standard grid pattern |
| Table header cells | Yes | `Tab` moves through column headers; `Enter` / `Space` have no action (columns are not sortable in v1) |
| Table data cells | Yes | Arrow keys move between cells; cells are read-only |
| Error boundary message | Yes — receives focus programmatically on mount | `Tab` reaches the "Refresh" affordance within the error container |
| "Refresh" affordance (error state) | Yes | `Enter` / `Space` triggers page reload |

**Tab order:** App header region → Table (header row → data rows, left to right, top to bottom) → Error boundary (if visible).

**No keyboard shortcuts** are defined for v1 (no pause, no interval control). If OQ-3 is resolved to include pause/resume, `Space` is the conventional shortcut for play/pause and SHALL be reserved for that purpose.

### Screen Reader Announcements

| Event | Announcement strategy |
|---|---|
| Page load | Page `<title>` announces app name. Table `<caption>` or `aria-label` announces "Live Stock Ticker — [N] stocks". |
| Timestamp update | The timestamp element SHALL be a `role="status"` live region with `aria-live="polite"` and `aria-atomic="true"`. It announces the updated time on each tick without interrupting the user. |
| Price row update | Individual row cells SHALL NOT be live regions — announcing every cell on every tick (10+ cells × 10+ rows × 1/s) would be an unusable flood of announcements. The timestamp live region is the sole "data is live" signal for screen reader users. |
| Error boundary | The error container SHALL use `role="alert"` (implicit `aria-live="assertive"`) so it interrupts and announces immediately. |
| Row flash | The flash is purely visual. No announcement. |

**Rationale for not making price cells live regions:** At 1 tick/second with 10+ stocks, live region verbosity would make the app unusable with a screen reader. The timestamp provides the "data is updating" signal; users who need individual price values can navigate to specific cells with arrow keys and read them on demand.

### Color Contrast Targets (WCAG 2.1 AA)

| Element | Minimum contrast ratio | Notes |
|---|---|---|
| Default body text on table background | 4.5 : 1 | Normal text |
| Column header text on header background | 4.5 : 1 | Normal text |
| Green change indicator text on row background | 4.5 : 1 | Must meet AA even for the green token; do not use a saturated green that fails against white |
| Red change indicator text on row background | 4.5 : 1 | Same constraint for red token |
| Directional arrow symbol (▲ ▼) | 4.5 : 1 | Arrow is part of the text run; inherits the green/red color |
| Row flash highlight background vs. row text | 4.5 : 1 | Flash background must not make text unreadable during the 300 ms window |
| Error boundary message text | 4.5 : 1 | — |
| Timestamp text | 4.5 : 1 | — |

**NFR-006 compliance:** Directional arrows (▲ ▼) are present on every change cell, satisfying WCAG 1.4.1 (Use of Color) — direction is never conveyed by color alone.

---

## Visual Language

No master design system file (`STYLE.md` or equivalent) exists in this repository. The following tokens are defined for this feature only and SHALL be used consistently throughout the component tree.

### Color Tokens

| Token name | Purpose | Constraint |
|---|---|---|
| `color-price-up` | Text color for positive change values and ▲ arrow | Must achieve 4.5 : 1 on the table row background |
| `color-price-down` | Text color for negative change values and ▼ arrow | Must achieve 4.5 : 1 on the table row background |
| `color-price-neutral` | Text color when delta is zero | Default text color; no special treatment needed |
| `color-row-flash` | Background applied to a row during the ~300 ms flash | Must not reduce text contrast below 4.5 : 1 |
| `color-table-header-bg` | Table header row background | — |
| `color-table-row-bg-even` | Alternating row background (even rows) | — |
| `color-table-row-bg-odd` | Alternating row background (odd rows) | — |
| `color-error-bg` | Error boundary container background | — |
| `color-error-text` | Error boundary message text | 4.5 : 1 on `color-error-bg` |

Implementers SHALL define these as CSS custom properties (variables) at the `:root` level so they can be overridden without touching component code.

### Typography Scale

| Level | Usage | Relative size |
|---|---|---|
| Display | App title / header | Largest — visually dominant |
| Label | Column header cells | Medium — slightly smaller than display, uppercase or bold |
| Body | Stock symbol, company name, price, change values | Base size — readable at a glance |
| Caption | Timestamp | Slightly smaller than body — secondary information |

Exact `rem` values are left to the implementer; the scale above defines the hierarchy. All sizes SHALL be expressed in relative units (`rem` or `em`) so the layout respects the user's browser font-size preference.

### Spacing System

Use a base-4 or base-8 spacing scale (e.g., 4 px, 8 px, 16 px, 24 px, 32 px). Table cell padding SHALL be generous enough that rows do not feel cramped on mobile (minimum 8 px vertical, 12 px horizontal per cell).

### Responsive Behavior

| Viewport width | Layout behavior |
|---|---|
| ≥ 768 px | All five columns visible in full, no horizontal scroll |
| 375 px – 767 px | Table is horizontally scrollable as a unit; no columns are hidden or collapsed. A visible scroll affordance (e.g., shadow or fade at the right edge) indicates overflow. |

The Company Name column is the most likely candidate for truncation with an ellipsis on narrow viewports, but the full name SHALL be accessible (e.g., via `title` attribute or equivalent) and SHALL NOT be hidden from the accessibility tree.

---

## Open Questions

The following gaps in the PRD are flagged here rather than resolved with invented requirements. The architecture and implementation stages should resolve these before finalizing component contracts.

| # | PRD Reference | Design Impact |
|---|---|---|
| OQ-1 | OQ-3 in PRD: Pause/resume ticker | If added, a toggle button must be placed in the header region. The `Space` keyboard shortcut should be reserved. The timestamp live region should announce "Ticker paused" / "Ticker resumed". The row flash should stop during pause. |
| OQ-2 | OQ-1 in PRD: Runtime-adjustable tick interval | If a slider or input is added, it must be keyboard-accessible, labeled, and placed in the header region. Its value change should debounce before resetting the interval to avoid rapid interval churn. |
| OQ-3 | Not in PRD: Column sorting | The PRD does not mention sortable columns. If added later, column headers become interactive buttons, `aria-sort` attributes are required, and the keyboard nav map changes significantly. This is flagged as a likely v2 request. |
| OQ-4 | Not in PRD: Row click / drill-down | No detail view is specified. If a user clicks a row expecting more information, they will find nothing. Consider whether a "no detail available" affordance is needed, or whether rows should be non-interactive (no pointer cursor, no focus ring on the row itself — only on cells). |
| OQ-5 | NFR-005: Horizontal scroll affordance | The PRD requires usability at 375 px but does not specify how overflow is communicated. The design assumes a visual fade/shadow at the scroll edge; this should be confirmed as acceptable before implementation. |
| OQ-6 | FR-011: Flash color choice | The PRD does not specify the flash color. The design defers the exact token value to the implementer, with the constraint that it must not reduce text contrast below 4.5 : 1. A neutral highlight (e.g., a light yellow or light blue) is conventional and avoids confusion with the green/red direction indicators. |