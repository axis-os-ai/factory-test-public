# Design Specification: Scientific Calculator Web App

## Information Architecture

- **Application Shell** (single page, no routing)
  - **Calculator Body** (the physical calculator metaphor)
    - **Status Bar** (top of display bezel)
      - Angle mode indicator (DEG / RAD)
      - Memory indicator (M)
    - **Display Panel**
      - Expression row (secondary, smaller — shows what the user is building)
      - Result / active input row (primary, larger — shows current number or evaluated result)
      - Error overlay (replaces result row content on error)
    - **Button Grid**
      - Row 0 — Mode & Memory controls: DEG/RAD toggle, MC, MR, M+, M−
      - Row 1 — Scientific functions (primary): sin, cos, tan, log, ln
      - Row 2 — Scientific functions (inverse/power): sin⁻¹, cos⁻¹, tan⁻¹, xʸ, √
      - Row 3 — Constants & grouping: π, e, (, ), x²
      - Row 4 — Clear & factorial: AC, ⌫ (backspace), n!, ÷
      - Row 5 — Digit row: 7, 8, 9, ×
      - Row 6 — Digit row: 4, 5, 6, −
      - Row 7 — Digit row: 1, 2, 3, +
      - Row 8 — Digit row: +/−, 0, ., =

> **Layout rationale**: Memory and mode controls are separated from arithmetic to match the physical mental model of a Casio/TI device. Scientific functions occupy the top rows (shift-key territory on physical calculators). The digit grid follows the standard telephone/calculator layout (7–8–9 on top).

---

## Screen Flow

### Screen: Calculator (sole screen)

**Entry point**: User opens the URL. The page loads with no prior state. No authentication, no splash screen, no onboarding modal.

**Primary action**: Build and evaluate a mathematical expression.

**Secondary actions**:
- Toggle angle mode (DEG ↔ RAD)
- Store / recall / clear memory
- Delete last token (backspace)
- All-clear (reset expression)

**Success state**:
After pressing = (or Enter), the expression row shows the expression that was evaluated (e.g., `sin(45)+log(100)×2`), and the result row shows the numeric result (e.g., `4.7071...`). The result row is visually emphasized. The cursor is implicitly positioned after the result; the next digit press starts a new expression, the next operator press appends to the result.

**Error state**:
The result row displays `Error` in the same monospace/LCD font. The expression row retains the expression that caused the error so the user can see what went wrong. The error is cleared only by pressing AC or ⌫ (backspace clears the error and restores the expression for editing). No other button press is accepted while in error state except AC and ⌫.

**Empty state** (initial load / after AC):
- Expression row: blank (or a blinking cursor indicator)
- Result row: `0`
- Memory indicator: hidden
- Angle mode indicator: `DEG`

---

## Key Interactions

### 1. Digit / Operator Entry

**Trigger**: Button click or keyboard key (0–9, +, −, ×, ÷, ., (, ))

**Behavior**: Request-response (synchronous, no network). The character or token is appended to the expression string immediately. The display updates on the same frame.

**Optimistic vs. request-response**: Fully synchronous — no loading state needed.

**Reversibility**: Reversible via ⌫ (backspace removes the last token).

**Loading state**: None — update is instantaneous.

**Success feedback**: The expression row updates immediately. No animation needed beyond the character appearing.

**Failure feedback**: If the user attempts to enter a second decimal point within the same number token, the press is silently ignored (no error, no sound). The button does not visually depress in a "rejected" way — it simply has no effect on the expression.

---

### 2. Evaluate Expression (= / Enter)

**Trigger**: = button click or Enter key.

**Behavior**: The expression string is parsed and evaluated synchronously in the browser. Given NFR-001 (< 100ms), no async behavior is needed.

**Optimistic vs. request-response**: Synchronous. Result appears immediately.

**Reversibility**: Not reversible (no undo after =). The expression that produced the result remains visible in the expression row so the user can reconstruct it.

**Loading state**: None required (< 100ms evaluation time). If a future implementation detects evaluation taking > 50ms, a brief display flicker (inverting the display colors for one frame) can signal processing — but this is not expected to be needed.

**Success feedback**:
- Expression row: shows the evaluated expression (read-only, dimmed slightly relative to result row)
- Result row: shows the numeric result, formatted to up to 10 significant digits, trimming trailing zeros after the decimal point
- A brief "flash" transition on the result row (the display momentarily brightens, then settles) reinforces the LCD aesthetic and confirms evaluation

**Failure feedback**:
- Result row: `Error`
- Expression row: retains the offending expression
- The display flash still occurs (same timing) so the user gets consistent feedback that = was registered

---

### 3. Scientific Function Entry (sin, cos, tan, log, ln, √, x², xʸ, n!, sin⁻¹, cos⁻¹, tan⁻¹)

**Trigger**: Button click or (if keyboard shortcuts are implemented per OQ-3) a designated key.

**Behavior**: Pressing a prefix function button (sin, cos, tan, log, ln, √, sin⁻¹, cos⁻¹, tan⁻¹) appends the function token and an opening parenthesis to the expression (e.g., `sin(`). The user then enters the argument and closes with `)`. Pressing x² appends `²` as a postfix token to the current number or closes a sub-expression. Pressing xʸ appends the `^` operator. Pressing n! appends `!` as a postfix token.

**Optimistic vs. request-response**: Synchronous token append.

**Reversibility**: Reversible via ⌫ (removes the last appended token, including the auto-inserted `(`).

**Loading state**: None.

**Success feedback**: Expression row updates immediately showing the new token.

**Failure feedback**: If a function is pressed when the expression is in a state where appending it would be syntactically nonsensical (e.g., pressing sin immediately after a digit without an operator), the calculator inserts an implicit multiplication operator first (e.g., `3sin(` becomes `3×sin(`), matching physical calculator conventions.

---

### 4. Angle Mode Toggle (DEG / RAD)

**Trigger**: DEG/RAD toggle button click.

**Behavior**: Toggles the global angle mode state. All subsequent trig evaluations use the new mode.

**Optimistic vs. request-response**: Synchronous state flip.

**Reversibility**: Reversible by pressing the toggle again.

**Loading state**: None.

**Success feedback**: The status bar indicator updates immediately (e.g., `DEG` → `RAD`). The indicator uses a visually distinct active state (e.g., the active mode label is lit/highlighted; the inactive mode is dimmed). If an expression is currently displayed, it is not re-evaluated — the mode change takes effect on the next = press.

**Failure feedback**: N/A — toggle cannot fail.

---

### 5. Memory Operations (M+, M−, MR, MC)

**Trigger**: Button click.

**M+ behavior**: Adds the current result row value to the stored memory value. If the display is in error state, M+ is ignored.

**M− behavior**: Subtracts the current result row value from the stored memory value. Same error-state guard.

**MR behavior**: Inserts the stored memory value as a numeric token into the current expression at the current cursor position (end of expression). If memory is zero, inserts `0`.

**MC behavior**: Resets stored memory to zero. The M indicator in the status bar disappears.

**Reversibility**: M+ and M− are not individually reversible (no undo stack for memory). MC is not reversible. MR is reversible via ⌫.

**Loading state**: None.

**Success feedback**:
- M+ / M−: The M indicator appears in the status bar (if not already visible). A brief highlight on the M indicator confirms the operation.
- MR: The memory value appears in the expression row as a token.
- MC: The M indicator disappears from the status bar.

**Failure feedback**: If M+ or M− is pressed while in error state, the button visually depresses (normal press feedback) but the memory value does not change. No additional error message is shown — the existing `Error` on the display is sufficient context.

---

### 6. All Clear (AC)

**Trigger**: AC button click or Escape key.

**Behavior**: Resets expression, result display, and error state to initial values. Memory is NOT cleared.

**Reversibility**: Not reversible.

**Loading state**: None.

**Success feedback**: Display returns to empty state (expression row blank, result row shows `0`). The transition is immediate. The M indicator remains if memory is non-zero.

**Failure feedback**: N/A — AC cannot fail.

---

### 7. Backspace (⌫)

**Trigger**: ⌫ button click or Backspace key.

**Behavior**:
- In normal expression-building mode: removes the last token from the expression. A token is the last logical unit — a multi-character function name like `sin(` is removed as a unit (both the function name and its auto-inserted `(` are removed together), not character by character.
- In error state: clears the error and restores the expression to its pre-evaluation state for editing.
- If the expression is empty: no effect (button depresses but nothing changes).

**Reversibility**: Not reversible (no redo).

**Loading state**: None.

**Success feedback**: Expression row updates immediately.

---

### 8. Sign Toggle (+/−)

**Trigger**: +/− button click.

**Behavior**: If the current token being entered is a number, prepends or removes a unary minus. If the result of a previous evaluation is displayed, wraps it in a negation (e.g., result `42` becomes `-42` as the start of a new expression).

**Reversibility**: Reversible by pressing +/− again.

**Loading state**: None.

**Success feedback**: Expression row updates immediately.

---

## Accessibility

### Keyboard Navigation Map

| Key | Action |
|-----|--------|
| Tab / Shift+Tab | Move focus between all interactive buttons in DOM order (left-to-right, top-to-bottom within the button grid) |
| Enter or Space | Activate the focused button |
| 0–9 | Enter digit (regardless of focus position — global key listener) |
| + | Addition operator |
| − | Subtraction operator |
| * | Multiplication operator |
| / | Division operator |
| . | Decimal point |
| ( | Open parenthesis |
| ) | Close parenthesis |
| Enter | Evaluate expression (= equivalent) |
| Escape | All clear (AC equivalent) |
| Backspace | Delete last token |

> **Focus management**: On page load, focus is placed on the = button (the most common terminal action). Tab order follows the visual layout order. The DEG/RAD toggle is reachable via Tab and activatable via Enter/Space.

> **Keyboard vs. focus**: The digit and operator keys (0–9, +, −, etc.) are handled by a global `keydown` listener and do not require the corresponding button to be focused. This matches the expectation of a user who wants to type an expression without clicking. The focused button's visual state is independent of which key was pressed globally.

### Screen Reader Announcements

| Event | Announcement |
|-------|-------------|
| Page load | "Scientific Calculator. Angle mode: Degrees. Memory: empty." |
| Digit / operator entered | The expression row content is announced via an `aria-live="polite"` region. Announcement: the full current expression string (e.g., "sin open-paren 45 close-paren plus"). |
| = pressed, success | `aria-live="assertive"` region announces: "Result: [value]" |
| = pressed, error | `aria-live="assertive"` region announces: "Error. Press All Clear or Backspace to continue." |
| Angle mode toggled | `aria-live="polite"` announces: "Angle mode: Radians" (or Degrees) |
| M+ pressed | `aria-live="polite"` announces: "Memory updated. Memory value: [new value]" |
| M− pressed | `aria-live="polite"` announces: "Memory updated. Memory value: [new value]" |
| MR pressed | `aria-live="polite"` announces: "Memory recalled: [value] inserted into expression" |
| MC pressed | `aria-live="polite"` announces: "Memory cleared" |
| AC pressed | `aria-live="polite"` announces: "Cleared" |
| Backspace pressed | `aria-live="polite"` announces the updated expression, or "Expression empty" if nothing remains |

**Button labels**: Every button must have an accessible name. Buttons whose visible label is a symbol must have an explicit `aria-label`:

| Visible label | `aria-label` |
|---------------|-------------|
| ÷ | "Divide" |
| × | "Multiply" |
| − | "Subtract" |
| + | "Add" |
| = | "Equals" |
| ⌫ | "Backspace, delete last entry" |
| √ | "Square root" |
| xʸ | "x to the power of y" |
| x² | "x squared" |
| n! | "Factorial" |
| π | "Pi" |
| e | "Euler's number" |
| +/− | "Toggle sign" |
| sin⁻¹ | "Arcsine" |
| cos⁻¹ | "Arccosine" |
| tan⁻¹ | "Arctangent" |
| M+ | "Memory add" |
| M− | "Memory subtract" |
| MR | "Memory recall" |
| MC | "Memory clear" |
| AC | "All clear" |
| DEG/RAD | "Toggle angle mode, currently [Degrees/Radians]" (dynamic) |

**Display region**: The display panel as a whole should have `role="region"` and `aria-label="Calculator display"`. The result row should have `aria-live="assertive"` and `aria-atomic="true"`. The expression row should have `aria-live="polite"` and `aria-atomic="true"`. These are separate live regions so that result announcements interrupt politely-queued expression updates.

**Error state**: When in error state, the result row content changes to "Error". The `aria-live="assertive"` region will announce this immediately. Buttons that are disabled in error state (all except AC and ⌫) should have `aria-disabled="true"` and should not receive keyboard activation (though they remain focusable so Tab navigation is not disrupted).

### Color Contrast Targets (WCAG 2.1 AA)

| Element | Minimum contrast ratio |
|---------|----------------------|
| Display text (result row) on display background | 4.5:1 (normal text) — target ≥ 7:1 given the LCD aesthetic uses high-contrast green/amber on near-black |
| Display text (expression row, dimmed) on display background | 4.5:1 minimum — the dimmed expression row must not fall below this even when styled as secondary |
| Button label text on button face | 4.5:1 |
| Status bar indicators (DEG, RAD, M) on status bar background | 4.5:1 |
| Focused button outline against adjacent background | 3:1 (UI component boundary, per WCAG 2.1 SC 1.4.11) — the focus ring must be clearly visible against both the button face and the surrounding bezel |
| Error text ("Error") on display background | 4.5:1 — must not rely on red color alone to convey error; the word "Error" itself is the primary signal |

> **Color-alone rule**: The memory indicator (M) and angle mode indicator must not rely solely on color to convey state. The indicator should be visibly present/absent (appearing and disappearing) rather than changing only in hue.

---

## Visual Language

The PRD specifies a retro 80s/90s aesthetic explicitly (SC-4). No existing design system is present in this repository. The following tokens are defined for this feature.

### Color Tokens

| Token | Value | Usage |
|-------|-------|-------|
| `--color-display-bg` | Near-black with a slight green tint (e.g., `#0d1a0d`) | Display panel background |
| `--color-display-text-primary` | Phosphor green (e.g., `#39ff14` or a slightly muted `#7cfc00`) | Result row text |
| `--color-display-text-secondary` | Dimmed phosphor green (60–70% opacity of primary, or a darker green) | Expression row text |
| `--color-display-indicator` | Same as primary text | DEG/RAD and M indicators |
| `--color-bezel-bg` | Dark charcoal or near-black plastic (e.g., `#1a1a1a`) | Calculator body / bezel |
| `--color-btn-scientific-face` | Dark slate (e.g., `#2a2a3a`) | Scientific function button faces |
| `--color-btn-scientific-label` | Light blue-grey or white | Scientific function button labels |
| `--color-btn-digit-face` | Medium grey (e.g., `#3a3a3a`) | Digit button faces |
| `--color-btn-digit-label` | Off-white | Digit button labels |
| `--color-btn-operator-face` | Dark teal or dark orange (distinct from digit buttons) | Operator button faces (+, −, ×, ÷, =) |
| `--color-btn-operator-label` | White or bright accent | Operator button labels |
| `--color-btn-memory-face` | Dark purple-grey | Memory button faces |
| `--color-btn-clear-face` | Dark red-grey | AC button face (distinct, signals destructive) |
| `--color-btn-pressed` | Lighter version of the button face color | Active/pressed state |
| `--color-focus-ring` | Bright phosphor green (matches display text) | Keyboard focus outline |
| `--color-error-text` | Same as `--color-display-text-primary` | "Error" text — no red, word conveys meaning |

> **Amber variant** (OQ-2): If an amber mode is added, a parallel token set replaces green values with amber (`#ffb000` range). The architecture should accept a theme class on the root element.

### Typography

| Token | Value | Usage |
|-------|-------|-------|
| `--font-display` | A pixel/LCD-style monospace font (e.g., "Digital-7", "DSEG7 Classic", or a system monospace fallback: `'Courier New', Courier, monospace`) | All display panel text |
| `--font-ui` | System sans-serif stack (`system-ui, -apple-system, sans-serif`) | Button labels (the physical calculator aesthetic uses sans-serif labels on keys) |
| `--font-size-result` | `clamp(1.8rem, 5vw, 2.8rem)` | Result row — scales with viewport |
| `--font-size-expression` | `clamp(0.9rem, 2.5vw, 1.2rem)` | Expression row |
| `--font-size-btn-scientific` | `clamp(0.65rem, 1.8vw, 0.85rem)` | Scientific function button labels (smaller, more text) |
| `--font-size-btn-digit` | `clamp(0.9rem, 2.5vw, 1.1rem)` | Digit and operator button labels |
| `--font-size-indicator` | `0.7rem` | DEG/RAD and M status indicators |

> **Font loading**: Per NFR-008 and C-3, any pixel/LCD font must be bundled as a local asset (WOFF2), not loaded from Google Fonts or any CDN. If no suitable font is bundled, the system monospace fallback must still satisfy the contrast and readability requirements.

### Spacing System

| Token | Value | Usage |
|-------|-------|-------|
| `--space-1` | `4px` | Minimum gap between buttons |
| `--space-2` | `8px` | Standard button gap |
| `--space-3` | `12px` | Display padding (horizontal) |
| `--space-4` | `16px` | Display padding (vertical), section separation |
| `--space-6` | `24px` | Bezel padding around button grid |
| `--space-8` | `32px` | Bezel padding around display |

### Button Sizing

| Viewport | Minimum button size | Touch target |
|----------|--------------------|----|
| ≤ 480px (mobile) | 44×44 CSS px | 44×44 CSS px (NFR-006) |
| 481–768px (tablet) | 48×48 CSS px | 48×48 CSS px |
| > 768px (desktop) | 52×40 CSS px (wider than tall acceptable) | N/A (pointer device) |

The = button spans 2 rows in height on mobile to give it prominence and a larger touch target, matching physical calculator conventions.

### Elevation / Depth

Buttons use a beveled appearance (CSS `box-shadow` with a lighter top-left edge and darker bottom-right edge) to simulate physical key depth. On press, the shadow inverts and the button translates down by 1–2px to simulate physical depression. This is the primary press feedback (FR-036).

The calculator body itself has a subtle outer shadow to lift it off the page background.

### Layout Constraints

- The calculator body has a maximum width (e.g., `420px` on desktop) and is centered horizontally.
- On viewports ≤ 480px, the calculator body fills the full viewport width with the bezel padding reduced.
- The button grid uses CSS Grid with fixed column counts (5 columns for the top rows, 4 columns for the digit/operator rows) to maintain the physical calculator proportions.
- No horizontal scrolling at 320px viewport width (NFR-006).

---

## References

- **PRD**: `.factory/pipelines/scientific-calculator-app-2-0429222939/prd.md` — all functional requirements, NFRs, and constraints referenced above derive from this document.
- **Physical calculator reference**: Casio fx-991 and TI-30X button layouts inform the grouping of scientific functions above the digit grid and the memory row at the top.
- **WCAG 2.1 AA**: https://www.w3.org/TR/WCAG21/ — contrast ratios (SC 1.4.3, SC 1.4.11), keyboard operability (SC 2.1.1), focus visible (SC 2.4.7), name/role/value (SC 4.1.2).
- **`aria-live` regions**: ARIA spec §6.1 — `assertive` for result/error announcements, `polite` for expression updates and status changes.
- **NFR-006**: 44×44px minimum touch target aligns with Apple HIG and WCAG 2.5.5 (AAA target; AA does not mandate a specific size but 44px is the de facto standard).

---

## Open Questions

| # | Question | Design Impact |
|---|----------|--------------|
| OQ-1 | Gradians support? | If added, the DEG/RAD toggle becomes a 3-state cycle (DEG → RAD → GRAD → DEG). The status bar indicator must accommodate a 4-character label (`GRAD`). No other layout change needed. |
| OQ-2 | Green vs. amber color scheme, or user-toggleable? | If user-toggleable, a theme switch button must be added to the UI (location TBD — likely a small icon in the bezel corner, outside the button grid). The token system above is designed to support this via a root-level theme class. |
| OQ-3 | Keyboard shortcuts for scientific functions (e.g., `s` for sin)? | If added, each shortcut must be documented in an accessible tooltip or help overlay (not currently designed). The global key listener architecture must be extended. Shortcuts must not conflict with expression entry keys. |
| OQ-4 | Framework choice (React vs. vanilla JS)? | No design impact — the component structure described here maps to either. The live region and focus management requirements are the same regardless of framework. |
| OQ-5 | Fractional exponents with negative bases? | The error state design already handles this (display `Error`, retain expression). No new design work needed — confirm the error message is sufficient or whether a more specific message (e.g., "Complex result") is warranted. The PRD says display `Error`; this spec follows that. |
| OQ-6 | What happens when the expression row text exceeds the display width? | FR-003 says "scrolling or truncating with an indicator." This spec defers the choice to architecture/implementation but requires: (a) the full expression remains in memory even if not fully visible, (b) a visual indicator (e.g., a `…` or `◀` arrow) appears when content is clipped, and (c) the screen reader always announces the full expression string regardless of visual truncation. |
| OQ-7 | Is there a maximum calculator body height on mobile? | On very short viewports (e.g., landscape phone at 320px height), the full button grid may not fit without scrolling. The design intent is no scrolling — the button grid should scale down uniformly. The minimum viable button size (44px touch target) sets the floor. If the grid cannot fit at 44px buttons, the layout must scroll vertically as a last resort, which conflicts with the physical calculator metaphor. This needs a breakpoint decision from the implementation team. |