

# Product Requirements Document: Scientific Calculator Web App

## 1. Overview

### Problem Statement
Users need a fully functional scientific calculator accessible via web browser that requires no installation, no backend services, and no account creation. Existing web calculators are either too simplistic (basic arithmetic only), overly complex (CAS systems), or laden with ads and external dependencies.

### Product Vision
A self-contained, statically-hosted scientific calculator web application with a retro 80s/90s aesthetic. The app delivers the full feature set of a classic scientific calculator (comparable to a Casio fx-991 or TI-30X) in a single-page web application that can be deployed to any static file host with zero server-side requirements.

### Scope Boundary
This is a **single-page, client-side-only web application**. All computation, rendering, and state management occur in the browser. The deliverable is a set of static files (HTML, CSS, JS) that can be opened directly in a browser or served from any static host. No build step is required to run the application, though a build step is acceptable if it produces static output (e.g., a React app built to static files).

---

## 2. User Personas and Goals

### Persona 1: Student (Primary)
- **Context**: Needs a quick scientific calculator while studying or doing homework; may not have a physical calculator handy.
- **Goals**: Perform trigonometric, logarithmic, and arithmetic calculations quickly and accurately. Understand order of operations through parenthesized expressions. Store intermediate results in memory.

### Persona 2: Professional / Developer (Secondary)
- **Context**: Needs a quick calculation during work without leaving the browser or installing software.
- **Goals**: Evaluate expressions involving exponents, logarithms, and constants without context-switching to a native app. Expects keyboard input to work.

### Persona 3: Retro Enthusiast (Tertiary)
- **Context**: Appreciates the nostalgic aesthetic of vintage calculators.
- **Goals**: Enjoy a visually authentic retro calculator experience in the browser.

---

## 3. Functional Requirements

### Display

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-001 | The app SHALL display a single primary display area showing the current input expression and/or result. | Explicit |
| FR-002 | The display SHALL render text in a monospace or pixel-style font to emulate a vintage LCD screen. | Explicit |
| FR-003 | The display SHALL support showing expressions of at least 40 characters, scrolling or truncating with an indicator if the expression exceeds the visible area. | Inferred |
| FR-004 | When a calculation is evaluated, the display SHALL show the numeric result. If the result is a decimal, it SHALL display up to 10 significant digits. | Inferred |
| FR-005 | The app SHALL display an error message (e.g., "Error") on the display when an operation produces an undefined or invalid result (division by zero, invalid domain for trig/log, overflow). The error state SHALL be clearable by pressing the clear button. | Inferred |

### Arithmetic Operations

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-006 | The app SHALL support addition (+), subtraction (−), multiplication (×), and division (÷) of real numbers. | Explicit |
| FR-007 | The app SHALL evaluate expressions respecting standard mathematical operator precedence (parentheses → functions → exponents → multiplication/division → addition/subtraction). | Inferred |
| FR-008 | The app SHALL support input of negative numbers via a sign-toggle (+/−) button. | Inferred |
| FR-009 | The app SHALL support decimal point input. Pressing the decimal button more than once within the same number token SHALL have no effect. | Inferred |

### Trigonometric Functions

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-010 | The app SHALL provide buttons for sin, cos, and tan functions. | Explicit |
| FR-011 | The app SHALL provide buttons for inverse trigonometric functions: sin⁻¹ (arcsin), cos⁻¹ (arccos), tan⁻¹ (arctan). | Explicit |
| FR-012 | The app SHALL support toggling between Degrees and Radians mode for all trigonometric calculations. The current mode SHALL be visibly indicated on the UI at all times. | Inferred |
| FR-013 | The default angle mode SHALL be Degrees. | Inferred |

### Logarithmic Functions

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-014 | The app SHALL provide a `log` button that computes the base-10 logarithm of the operand. | Explicit |
| FR-015 | The app SHALL provide an `ln` button that computes the natural logarithm (base e) of the operand. | Explicit |
| FR-016 | Applying log or ln to a non-positive number SHALL display an error (see FR-005). | Inferred |

### Exponents and Roots

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-017 | The app SHALL provide a square root (√) button. Applying square root to a negative number SHALL display an error. | Explicit |
| FR-018 | The app SHALL provide a power/exponent button (xʸ) allowing the user to raise any number to an arbitrary exponent. | Explicit |
| FR-019 | The app SHALL provide a square (x²) convenience button. | Inferred |

### Factorial

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-020 | The app SHALL provide a factorial (n!) button. | Explicit |
| FR-021 | Factorial SHALL be defined for non-negative integers only (0 through 170, since 171! exceeds IEEE 754 double-precision range). Applying factorial to a negative number, a non-integer, or a value > 170 SHALL display an error. | Inferred |

### Constants

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-022 | The app SHALL provide a π button that inserts the value of pi (3.14159265358979...) into the current expression. | Explicit |
| FR-023 | The app SHALL provide an `e` button that inserts the value of Euler's number (2.71828182845904...) into the current expression. | Explicit |

### Parentheses

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-024 | The app SHALL provide open `(` and close `)` parenthesis buttons for grouping sub-expressions. | Explicit |
| FR-025 | Evaluating an expression with unbalanced parentheses SHALL display an error. | Inferred |

### Memory Functions

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-026 | The app SHALL provide a Memory Add (M+) button that adds the current displayed value to the stored memory value. | Explicit |
| FR-027 | The app SHALL provide a Memory Subtract (M−) button that subtracts the current displayed value from the stored memory value. | Explicit |
| FR-028 | The app SHALL provide a Memory Recall (MR) button that inserts the stored memory value into the current expression/display. | Explicit |
| FR-029 | The app SHALL provide a Memory Clear (MC) button that resets the stored memory value to zero. | Explicit |
| FR-030 | When the memory contains a non-zero value, a visible indicator (e.g., "M" indicator on the display) SHALL be shown. | Inferred |
| FR-031 | The memory value SHALL default to zero on initial page load. | Inferred |

### Input and Interaction

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-032 | The app SHALL provide an All Clear (AC) button that resets the display, current expression, and pending operations (but NOT memory) to their initial state. | Inferred |
| FR-033 | The app SHALL provide a backspace/delete button that removes the last entered character or token from the current expression. | Inferred |
| FR-034 | The app SHALL provide an equals (=) button that evaluates the current expression and displays the result. | Inferred |
| FR-035 | The app SHALL support keyboard input: digits 0-9, operators (+, -, *, /), decimal point (.), Enter key (evaluate), Escape key (clear), and Backspace key (delete last). | Inferred |
| FR-036 | All calculator buttons SHALL provide visual feedback on press (e.g., depressed state, color change) to confirm input registration. | Inferred |

### Expression Evaluation

| ID | Requirement | Source |
|--------|-------------|--------|
| FR-037 | The app SHALL evaluate mathematical expressions as complete infix expressions (not immediate execution), allowing users to build multi-operator expressions before pressing equals. | Inferred |
| FR-038 | After pressing equals and obtaining a result, entering a new digit SHALL start a new expression. Entering an operator SHALL use the previous result as the first operand of a new expression. | Inferred |

---

## 4. Non-Functional Requirements

| ID | Requirement | Threshold |
|--------|-------------|-----------|
| NFR-001 | **Performance**: Expression evaluation SHALL complete and display the result within 100ms of pressing the equals button for any supported expression. | p99 < 100ms on a 2020-era mid-range device |
| NFR-002 | **Accuracy**: All arithmetic and function results SHALL be accurate to at least 10 significant digits, consistent with IEEE 754 double-precision floating-point. | ≤ 1 ULP error for basic operations; standard `Math` library precision for transcendentals |
| NFR-003 | **Page Load**: The application SHALL be fully interactive within 2 seconds on a 3G connection (simulated: 1.6 Mbps down, 750ms RTT). | Time-to-interactive < 2s |
| NFR-004 | **Bundle Size**: Total transferred size of all static assets SHALL not exceed 500 KB uncompressed. | ≤ 500 KB total |
| NFR-005 | **Browser Compatibility**: The app SHALL function correctly on the latest stable versions of Chrome, Firefox, Safari, and Edge. | No functional regressions on latest stable releases |
| NFR-006 | **Responsiveness**: The app layout SHALL be usable on viewports from 320px to 2560px wide. On mobile viewports (≤ 480px), buttons SHALL have a minimum touch target of 44×44 CSS pixels. | Minimum touch target 44×44px; no horizontal scroll on 320px viewport |
| NFR-007 | **Accessibility**: All buttons SHALL be focusable and operable via keyboard (Tab navigation, Enter/Space activation). All buttons SHALL have accessible labels (via `aria-label` or visible text). | WCAG 2.1 Level A for keyboard operability |
| NFR-008 | **Zero External Runtime Dependencies**: The app SHALL not load any resources from external domains at runtime. All fonts, styles, and scripts SHALL be bundled/inlined. | Zero network requests to third-party domains after initial page load |
| NFR-009 | **Offline Capability**: Once loaded, the app SHALL remain fully functional without a network connection. | All features work with network disabled after initial load |

---

## 5. Constraints and Dependencies

| # | Constraint |
|---|-----------|
| C-1 | **No backend**: The application must be purely client-side. No server-side computation, APIs, databases, or server-rendered content. |
| C-2 | **No build tools required at runtime**: The deployed artifact is static files servable by any HTTP file server (e.g., GitHub Pages, Netlify, S3). A build step during development (e.g., `npm run build`) is acceptable. |
| C-3 | **No external CDN dependencies at runtime**: All assets (fonts, CSS, JS) must be self-contained in the deployed artifact. Google Fonts, CDN-hosted libraries, etc. are not permitted at runtime. |
| C-4 | **Computation precision**: Limited to IEEE 754 double-precision floating-point (JavaScript `Number` type). Arbitrary-precision arithmetic is not required. |
| C-5 | **Static hosting deployment target**: The file structure must be compatible with GitHub Pages (serves from root or `/docs` folder, supports `index.html` as entry point). |

---

## 6. Out of Scope

The following are explicitly **NOT** part of this project:

- **Graphing capabilities** — no function plotting or visualization
- **Programmable/scriptable calculator modes** — no user-defined functions or variables
- **Complex number arithmetic** — results are real numbers only
- **Matrix or vector operations**
- **Unit conversions** (length, weight, temperature, etc.)
- **Calculation history panel** — no scrollable log of past calculations (the display shows only the current expression/result)
- **User accounts, cloud sync, or persistent storage** — memory (M+/M−/MR/MC) is session-only and resets on page reload
- **Internationalization / localization** — English only, period as decimal separator
- **Native mobile app** — web only
- **Progressive Web App (PWA) features** — no service worker, no install prompt (offline capability per NFR-009 is satisfied by the static nature of the assets once loaded)
- **Backend or API of any kind**
- **Automated CI/CD pipeline setup** — deployment instructions are sufficient

---

## 7. Success Criteria

| # | Criterion | Measurement |
|---|-----------|-------------|
| SC-1 | All 38 functional requirements pass acceptance testing. | Automated test suite with ≥ 1 test per FR, all green. |
| SC-2 | The app deploys to GitHub Pages (or equivalent static host) and is accessible via a public URL. | Manual verification: URL loads and app is functional. |
| SC-3 | A non-technical user can perform a multi-step scientific calculation (e.g., `sin(45) + log(100) * 2`) without consulting documentation. | Usability: button labels are self-explanatory; standard calculator conventions are followed. |
| SC-4 | The retro aesthetic is visually evident: LCD-style display, beveled/raised buttons, muted green or amber on dark background, monospace/pixel font. | Visual inspection against the style requirements. |
| SC-5 | All NFRs meet their stated thresholds. | Measured via Lighthouse (performance, accessibility), manual browser testing (compatibility), and network inspection (no external requests). |

---

## 8. Open Questions

| # | Question | Impact if Unresolved |
|---|----------|---------------------|
| OQ-1 | Should the angle mode toggle (Deg/Rad) also support Gradians? The input mentions only trig functions and inverses but does not specify angle units. PRD assumes Degrees/Radians only. | Low — Gradians can be added later without architectural change. |
| OQ-2 | Should the retro color scheme be green-on-dark (LCD style) or amber-on-dark (plasma/VFD style), or should the user be able to toggle between them? The input says "muted green/amber." | Low — cosmetic decision. PRD assumes green as default; amber as a stretch option. |
| OQ-3 | Should keyboard shortcuts be provided for scientific functions (e.g., `s` for sin, `l` for log)? FR-035 covers basic keyboard input; advanced shortcuts are not specified. | Low — can be added as enhancement. |
| OQ-4 | Is React the preferred framework, or is vanilla JS acceptable? The input suggests "no build tools required, or use React if it makes sense." | Medium — affects architecture. PRD leaves this as an implementation decision: either is acceptable provided C-2 and C-3 are met. |
| OQ-5 | Should the `x^y` button support fractional exponents (e.g., `8^(1/3)` for cube root)? Standard math says yes, but edge cases with negative bases and fractional exponents yield complex numbers (out of scope). | Medium — PRD assumes fractional exponents are supported for positive bases; negative base with fractional exponent displays an error. |