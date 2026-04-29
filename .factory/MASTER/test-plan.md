# Master Test Plan

## 1. Test Tiers

Every pipeline validation must attempt the following layers in order. A layer may be marked **SKIPPED** only when the required tooling is unavailable in the execution environment; the reason must be recorded.

| Layer | Command (Node/npm) | Pass Criteria |
|---|---|---|
| 1 – Static Analysis | `npm run lint` | Zero lint errors |
| 2 – Automated Tests | `npm test` | All test suites green |
| 3 – Security Scan | `npm audit` | No high/critical vulnerabilities |
| 4 – Spec Compliance | Manual / automated review | All applicable FRs and NFRs addressed |

---

## 2. Coverage Targets

### 2.1 Functional Requirements (FR)

All features must demonstrate coverage of the following categories. Individual pipelines add assertions within these categories; they do not add new categories to this master.

| Category | Requirement IDs | Notes |
|---|---|---|
| Display | FR-001 – FR-005 | Primary display, LCD font, 40-char expression support, 10 significant digits, error state clearable via Clear button |
| Basic Arithmetic | FR-006 – FR-009 | Four operations, operator precedence, negative numbers, decimal input |
| Trigonometry | FR-010 – FR-013 | sin/cos/tan, inverse functions, Degrees/Radians toggle (Degrees default) |
| Logarithms | FR-014 – FR-016 | log₁₀, ln, domain-error handling |
| Power / Root | FR-017 – FR-019 | √, xʸ, x², domain-error handling for √ |
| Factorial | FR-020 – FR-021 | n!, domain-error handling |
| Constants | FR-022 – FR-023 | π, e |
| Parentheses | FR-024 – FR-025 | Grouping, unbalanced-parentheses error |
| Memory | FR-026 – FR-031 | MS, MR, M+, M−, MC, visible non-zero indicator, zero on load |
| Controls | FR-032 – FR-036 | AC, backspace, equals, keyboard input, visual press feedback |
| Expression Evaluation | FR-037 – FR-038 | Full infix evaluation, correct behaviour after result is displayed |

### 2.2 Non-Functional Requirements (NFR)

| Category | Requirement IDs | Notes |
|---|---|---|
| Performance | NFR-001 | Keystroke-to-display latency |
| Accuracy | NFR-002 | Numeric precision |
| Page Load | NFR-003 | Initial load time |
| Bundle Size | NFR-004 | Total JS/CSS payload |
| Browser Compatibility | NFR-005 | Target browser matrix |
| Responsiveness | NFR-006 | Mobile and desktop layouts |
| Accessibility | NFR-007 | WCAG / ARIA compliance |
| Zero External Runtime Dependencies | NFR-008 | No third-party runtime libraries |
| Offline Capability | NFR-009 | App must function without network access |

---

## 3. Architectural Conventions Under Test

The following architectural decisions are load-bearing and must not be violated by any pipeline. Tests and spec-compliance checks must verify these properties.

| Convention | Detail |
|---|---|
| Expression model | Expressions are stored and evaluated as complete infix strings |
| Parser strategy | Recursive descent parser (no `eval` or third-party math library) |
| State management | React `useReducer`; no external state library |
| Build tool | Vite; output is static files only |
| Font strategy | Monospace / pixel-style font to emulate vintage LCD |
| Implicit multiplication | Parser inserts implicit multiplication where applicable (e.g., `2π`) |
| Zero external runtime deps | Verified at bundle level; `npm audit` and bundle inspection |
| Offline capability | All assets must be self-contained in the static build output |

---

## 4. Edge-Case Categories

Every pipeline that touches the engine or UI must include or preserve tests for the following edge-case categories.

| Category | Examples |
|---|---|
| Domain errors | √(negative), log(0), log(negative), 0! edge cases |
| Error-state clearing | Error displayed → user presses AC → display resets |
| Operator precedence | `2 + 3 × 4 = 14`, not `20` |
| Angle-mode sensitivity | sin(90°) = 1 in Degrees; sin(π/2) = 1 in Radians |
| Memory persistence | M+ accumulates; MC resets to zero; MR recalls correct value |
| Unbalanced parentheses | `(2 + 3` → error on evaluation |
| Significant-digit formatting | Results rounded/displayed to ≤ 10 significant digits |
| Post-result expression entry | After `=`, starting a new expression behaves correctly |
| Long expression handling | Expressions > 40 chars scroll or truncate with indicator |
| Negative number entry | Unary minus handled distinctly from binary subtraction |

---

## 5. Mocking Policy

| Concern | Policy |
|---|---|
| Math functions | Must **not** be mocked; use real implementations to validate numeric accuracy |
| DOM / browser APIs | May be mocked in unit tests via jsdom or equivalent |
| External network calls | N/A — application has zero external runtime dependencies |
| Timers | May be mocked only for animation/debounce tests; must not affect evaluation logic tests |

---

## 6. Definition of Done (per pipeline)

A pipeline passes validation when:

1. All available test tiers pass (SKIPPED tiers are documented with reason).
2. All applicable FR and NFR categories are addressed.
3. No architectural convention is violated.
4. All mandatory edge-case categories have at least one test or spec-compliance finding.
5. The spec-compliance layer concludes with **PASS**.
