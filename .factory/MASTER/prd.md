# Master Product Requirements Document

## 1. Product Vision

A self-contained, statically-hosted scientific calculator web application with a retro 80s/90s aesthetic. The app delivers the full feature set of a classic scientific calculator (comparable to a Casio fx-991 or TI-30X) in a single-page web application that can be deployed to any static file host with zero server-side requirements.

All computation, rendering, and state management occur in the browser. The deliverable is a set of static files (HTML, CSS, JS) that can be opened directly in a browser or served from any static host.

---

## 2. User Personas and Jobs-to-be-Done

| Persona | Context | Job |
|---------|---------|-----|
| **Student** (Primary) | Needs a quick scientific calculator while studying; may not have a physical calculator. | Perform trigonometric, logarithmic, and arithmetic calculations quickly and accurately; understand order of operations; store intermediate results in memory. |
| **Professional / Developer** (Secondary) | Needs a quick calculation during work without leaving the browser or installing software. | Evaluate expressions involving exponents, logarithms, and constants without context-switching. Expects keyboard input. |
| **Retro Enthusiast** (Tertiary) | Appreciates the nostalgic aesthetic of vintage calculators. | Enjoy a visually authentic retro calculator experience in the browser. |

---

## 3. High-Level Functional Capabilities

The application must support, at minimum, the following capability areas. Detailed functional requirements are specified in per-pipeline PRDs.

1. **Display** — LCD-style primary display showing the current expression and/or result, with error states.
2. **Arithmetic** — Addition, subtraction, multiplication, division with standard operator precedence and parentheses.
3. **Trigonometry** — sin, cos, tan and their inverses; Degrees/Radians mode toggle.
4. **Logarithms** — Base-10 (log) and natural (ln) logarithms.
5. **Exponents & Roots** — Arbitrary exponentiation (xʸ), square (x²), square root (√).
6. **Factorial** — n! for non-negative integers within IEEE 754 range.
7. **Constants** — π and e insertion.
8. **Memory** — M+, M−, MR, MC (session-only; resets on page reload).
9. **Expression Evaluation** — Full infix expression entry evaluated on equals.
10. **Keyboard Input** — Digits, basic operators, Enter, Escape, Backspace.

---

## 4. Non-Functional Requirements

| ID | Requirement | Threshold |
|--------|-------------|-----------|
| NFR-001 | **Performance** | Expression evaluation p99 < 100 ms on a 2020-era mid-range device. |
| NFR-002 | **Accuracy** | IEEE 754 double-precision; ≤ 1 ULP for basic ops; standard `Math` library precision for transcendentals. |
| NFR-003 | **Page Load** | Time-to-interactive < 2 s on simulated 3G (1.6 Mbps, 750 ms RTT). |
| NFR-004 | **Bundle Size** | Total static assets ≤ 500 KB uncompressed. |
| NFR-005 | **Browser Compatibility** | Latest stable Chrome, Firefox, Safari, Edge — no functional regressions. |
| NFR-006 | **Responsiveness** | Usable 320 px – 2560 px; ≥ 44 × 44 CSS px touch targets on mobile (≤ 480 px); no horizontal scroll at 320 px. |
| NFR-007 | **Accessibility** | WCAG 2.1 Level A keyboard operability; all buttons focusable with accessible labels. |
| NFR-008 | **Zero External Runtime Dependencies** | No network requests to third-party domains after initial page load. All fonts, styles, scripts bundled/inlined. |
| NFR-009 | **Offline Capability** | Fully functional without network once loaded (satisfied by static asset nature). |

---

## 5. Constraints

| # | Constraint |
|---|-----------|
| C-1 | **No backend.** Purely client-side; no server-side computation, APIs, databases, or server-rendered content. |
| C-2 | **No build tools required at runtime.** Deployed artifact is static files servable by any HTTP file server. A development-time build step is acceptable. |
| C-3 | **No external CDN dependencies at runtime.** All assets self-contained in the deployed artifact. |
| C-4 | **IEEE 754 double-precision only.** Arbitrary-precision arithmetic is not required. |
| C-5 | **Static hosting target.** File structure compatible with GitHub Pages (root or `/docs`, `index.html` entry point). |

---

## 6. Out of Scope

The following are explicitly excluded from the project:

- Graphing / function plotting
- Programmable or scriptable calculator modes; user-defined functions or variables
- Complex number arithmetic (results are real numbers only)
- Matrix or vector operations
- Unit conversions
- Scrollable calculation history panel
- User accounts, cloud sync, or persistent storage beyond session memory
- Internationalization / localization (English only; period as decimal separator)
- Native mobile app
- Progressive Web App features (service worker, install prompt)
- Backend or API of any kind
- Automated CI/CD pipeline setup (deployment instructions suffice)

---

## 7. Success Criteria

| # | Criterion | Measurement |
|---|-----------|-------------|
| SC-1 | All functional requirements (per-pipeline) pass acceptance testing. | Automated test suite, all green. |
| SC-2 | Deploys to GitHub Pages (or equivalent) and is accessible via public URL. | Manual verification. |
| SC-3 | A non-technical user can perform a multi-step scientific calculation without documentation. | Usability: self-explanatory labels, standard calculator conventions. |
| SC-4 | Retro aesthetic is visually evident (LCD-style display, beveled buttons, muted green/amber palette, monospace/pixel font). | Visual inspection. |
| SC-5 | All NFRs meet stated thresholds. | Lighthouse, manual browser testing, network inspection. |
