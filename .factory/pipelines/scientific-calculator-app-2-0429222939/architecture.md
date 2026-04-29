

# Architecture: Scientific Calculator Web App

## 1. Overview

A single-page, client-side-only scientific calculator built as a React application that compiles to static files (HTML, CSS, JS). The system is a single-process browser application with three internal modules: an expression engine (parsing and evaluation), a state manager (calculator state machine), and a UI layer (React components). Key quality attributes are correctness (IEEE 754 double-precision, 10 significant digits), performance (< 100ms evaluation, < 2s TTI on 3G), and accessibility (WCAG 2.1 Level A keyboard operability, aria-live announcements).

## 2. Target Directory

`calculator`

## 3. Language

TypeScript (React, compiled to static JS/CSS/HTML via Vite)

## 4. Components

### 4.1 ExpressionEngine

**Responsibility**: Parses an infix expression token list into an AST and evaluates it to a numeric result or a typed error.

**Technology**: Pure TypeScript module with no dependencies. Three sub-modules: Tokenizer, Parser, Evaluator.

**Rationale**: Separating expression evaluation from UI state allows unit testing of all mathematical behavior without rendering. A hand-written recursive-descent parser is chosen over `eval()` or a parser-generator library because: (a) `eval()` is a security anti-pattern and cannot enforce operator precedence rules or custom functions, (b) a parser-generator adds a build dependency and generated code that is harder to debug, (c) the grammar is small enough (~15 productions) that a hand-written parser is straightforward and produces better error messages.

### 4.2 CalculatorState

**Responsibility**: Manages the calculator's finite state machine (input mode, result mode, error mode) and all mutable state (expression token list, display strings, memory register, angle mode).

**Technology**: React `useReducer` hook with a pure reducer function and a typed action/state contract.

**Rationale**: A reducer-based state machine makes state transitions explicit and testable without rendering. The state machine has exactly three modes (Input, Result, Error) with well-defined transitions, which maps cleanly to a reducer pattern. Context or a global store is unnecessary — the entire app is a single component tree with one state root.

### 4.3 UI Layer (React Components)

**Responsibility**: Renders the calculator display, button grid, and status indicators, and translates user interactions (clicks, keyboard events) into CalculatorState actions.

**Technology**: React 18 with functional components, CSS Modules for scoped styling, bundled via Vite.

**Rationale**: React is chosen over vanilla JS because: (a) the aria-live region updates, conditional rendering of error/indicator states, and button grid with 30+ buttons benefit from declarative rendering, (b) React's synthetic event system simplifies cross-browser keyboard handling, (c) Vite produces optimized static output satisfying C-2 and C-3. Vanilla JS was considered but rejected because manual DOM diffing for the display's multiple live regions and conditional button states would be error-prone and harder to maintain. The total bundle (React 18 + this app) fits well within the 500 KB uncompressed budget (React 18 production is ~45 KB minified + gzip).

## 5. Interfaces

### 5.1 Tokenizer → Parser

```typescript
// Tokenizer input
type TokenizerInput = string; // raw expression string, e.g. "sin(45)+log(100)×2"

// Tokenizer output
type Token =
  | { type: 'number'; value: string }          // "45", "3.14", "-7"
  | { type: 'operator'; value: '+' | '-' | '×' | '÷' | '^' }
  | { type: 'function'; value: 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'log' | 'ln' | 'sqrt' }
  | { type: 'postfix'; value: '!' | '²' }
  | { type: 'constant'; value: 'π' | 'e' }
  | { type: 'paren'; value: '(' | ')' };

type TokenizeResult =
  | { ok: true; tokens: Token[] }
  | { ok: false; error: ExpressionError };

function tokenize(input: TokenizerInput): TokenizeResult;
```

**Error types**: `ExpressionError` with `code: 'UNEXPECTED_CHARACTER'`.

### 5.2 Parser → Evaluator

```typescript
// AST node types
type ASTNode =
  | { type: 'number'; value: number }
  | { type: 'binary'; operator: '+' | '-' | '×' | '÷' | '^'; left: ASTNode; right: ASTNode }
  | { type: 'unary_prefix'; operator: '-'; operand: ASTNode }
  | { type: 'function_call'; name: string; argument: ASTNode }
  | { type: 'postfix'; operator: '!' | '²'; operand: ASTNode }
  | { type: 'constant'; name: 'π' | 'e' };

type ParseResult =
  | { ok: true; ast: ASTNode }
  | { ok: false; error: ExpressionError };

function parse(tokens: Token[]): ParseResult;
```

**Error types**: `ExpressionError` with `code: 'UNBALANCED_PARENTHESES' | 'UNEXPECTED_TOKEN' | 'EMPTY_EXPRESSION'`.

### 5.3 Evaluator

```typescript
type AngleMode = 'DEG' | 'RAD';

type EvalResult =
  | { ok: true; value: number }
  | { ok: false; error: ExpressionError };

function evaluate(ast: ASTNode, angleMode: AngleMode): EvalResult;
```

**Error types**: `ExpressionError` with `code: 'DIVISION_BY_ZERO' | 'DOMAIN_ERROR' | 'OVERFLOW' | 'FACTORIAL_DOMAIN'`.

### 5.4 ExpressionEngine Facade

```typescript
// Single entry point used by CalculatorState
type EngineResult =
  | { ok: true; value: number }
  | { ok: false; error: ExpressionError };

function evaluateExpression(tokens: Token[], angleMode: AngleMode): EngineResult;
```

This facade calls `parse(tokens)` then `evaluate(ast, angleMode)` and propagates errors. The CalculatorState module maintains the token list directly (not a raw string), so the tokenizer is invoked incrementally as the user types — each button press appends a `Token` to the list. The facade receives the token list, not a string.

### 5.5 CalculatorState ↔ UI Layer

```typescript
// State shape
interface CalculatorState {
  tokens: Token[];                    // current expression as token list
  displayExpression: string;          // formatted string for expression row
  displayResult: string;              // formatted string for result row ("0" initially)
  mode: 'input' | 'result' | 'error'; // FSM state
  angleMode: AngleMode;              // 'DEG' | 'RAD'
  memory: number;                     // memory register, default 0
  errorCode: ExpressionErrorCode | null; // non-null only in error mode
}

// Actions (discriminated union)
type CalculatorAction =
  | { type: 'APPEND_DIGIT'; digit: '0'|'1'|'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9' }
  | { type: 'APPEND_DECIMAL' }
  | { type: 'APPEND_OPERATOR'; operator: '+' | '-' | '×' | '÷' }
  | { type: 'APPEND_FUNCTION'; name: 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'log' | 'ln' | 'sqrt' }
  | { type: 'APPEND_POWER' }          // xʸ → appends '^'
  | { type: 'APPEND_SQUARE' }         // x² → appends '²' postfix
  | { type: 'APPEND_FACTORIAL' }      // n! → appends '!' postfix
  | { type: 'APPEND_CONSTANT'; name: 'π' | 'e' }
  | { type: 'APPEND_PAREN'; paren: '(' | ')' }
  | { type: 'TOGGLE_SIGN' }           // +/−
  | { type: 'EVALUATE' }              // =
  | { type: 'ALL_CLEAR' }             // AC
  | { type: 'BACKSPACE' }             // ⌫
  | { type: 'TOGGLE_ANGLE_MODE' }     // DEG ↔ RAD
  | { type: 'MEMORY_ADD' }            // M+
  | { type: 'MEMORY_SUBTRACT' }       // M−
  | { type: 'MEMORY_RECALL' }         // MR
  | { type: 'MEMORY_CLEAR' };         // MC

function calculatorReducer(state: CalculatorState, action: CalculatorAction): CalculatorState;
```

**Error handling**: The reducer never throws. All error states are represented in `CalculatorState.mode === 'error'` with `errorCode` set. The UI reads `mode` to determine rendering behavior.

### 5.6 UI Layer → DOM (Accessibility Contract)

```typescript
// Not a code interface, but a contract the UI components must satisfy:

// Display region: role="region", aria-label="Calculator display"
// Result row: aria-live="assertive", aria-atomic="true"
// Expression row: aria-live="polite", aria-atomic="true"
// All buttons: aria-label as specified in design spec
// Error state: all buttons except AC and ⌫ get aria-disabled="true"
// DEG/RAD toggle: aria-label dynamically includes current state
```

## 6. Data Model

This application has no persistent storage. All state is in-memory within the browser tab and resets on page reload (per PRD scope: session-only memory, no localStorage, no IndexedDB).

### 6.1 Entities

#### Token (value object)

| Field | Type | Description |
|-------|------|-------------|
| type | `'number' \| 'operator' \| 'function' \| 'postfix' \| 'constant' \| 'paren'` | Discriminant for the token union |
| value | `string` | The token's string representation |

**Storage**: In-memory array (`Token[]`) within `CalculatorState.tokens`.

#### CalculatorState (aggregate root)

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| tokens | `Token[]` | `[]` | The current expression being built |
| displayExpression | `string` | `''` | Human-readable expression string for the display |
| displayResult | `string` | `'0'` | Current result or input display |
| mode | `'input' \| 'result' \| 'error'` | `'input'` | FSM state |
| angleMode | `'DEG' \| 'RAD'` | `'DEG'` | Trigonometric angle unit |
| memory | `number` | `0` | Memory register |
| errorCode | `ExpressionErrorCode \| null` | `null` | Error code when mode is 'error' |

**Storage**: React `useReducer` state. No serialization, no persistence.

#### ExpressionError (value object)

| Field | Type | Description |
|-------|------|-------------|
| code | `ExpressionErrorCode` | Machine-readable error identifier |
| message | `string` | Human-readable error description (for debugging, not displayed to user) |

```typescript
type ExpressionErrorCode =
  | 'DIVISION_BY_ZERO'
  | 'DOMAIN_ERROR'        // log of negative, sqrt of negative, asin/acos out of [-1,1]
  | 'OVERFLOW'            // result exceeds Number.MAX_VALUE
  | 'FACTORIAL_DOMAIN'    // negative, non-integer, or > 170
  | 'UNBALANCED_PARENTHESES'
  | 'UNEXPECTED_TOKEN'
  | 'UNEXPECTED_CHARACTER'
  | 'EMPTY_EXPRESSION';
```

**Storage**: Returned from ExpressionEngine functions, stored in `CalculatorState.errorCode` when in error mode.

#### ASTNode (value object, transient)

Exists only during expression evaluation. Not stored in state. Defined in section 5.2.

### 6.2 Relationships

```
CalculatorState --contains--> Token[] (0..n)
CalculatorState --contains--> ExpressionErrorCode (0..1, only when mode='error')
Token[] --parsed-into--> ASTNode (transient, during evaluation)
ASTNode --evaluated-to--> number | ExpressionError (transient)
```

### 6.3 Storage Decision

**Decision**: No persistent storage.

**Justification**: The PRD explicitly states memory is session-only (resets on page reload), calculation history is out of scope, and there are no user accounts. localStorage/IndexedDB would add complexity with zero user benefit. All state lives in the React component tree via `useReducer`.

**Rejected alternative**: localStorage for memory persistence across reloads — rejected because the PRD explicitly scopes memory as session-only.

## 7. API Surface

This application has no HTTP API (constraint C-1: no backend). The "API surface" is the public interface of the ExpressionEngine module, which is the only module boundary with a non-trivial contract.

### 7.1 ExpressionEngine Public API

#### `evaluateExpression(tokens: Token[], angleMode: AngleMode): EngineResult`

| Aspect | Detail |
|--------|--------|
| Input | `tokens: Token[]` — validated token list; `angleMode: 'DEG' \| 'RAD'` |
| Output (success) | `{ ok: true, value: number }` — IEEE 754 double |
| Output (error) | `{ ok: false, error: { code: ExpressionErrorCode, message: string } }` |
| Preconditions | `tokens` is non-empty. If empty, returns `EMPTY_EXPRESSION` error. |
| Performance | < 100ms for any supported expression (NFR-001) |

#### Error Response Mapping

| Error Code | Trigger Condition | User-Visible Display |
|------------|-------------------|---------------------|
| `DIVISION_BY_ZERO` | Denominator evaluates to 0 | "Error" |
| `DOMAIN_ERROR` | log/ln of ≤ 0, sqrt of < 0, asin/acos argument outside [-1,1], negative base with fractional exponent | "Error" |
| `OVERFLOW` | Result > `Number.MAX_VALUE` or `Infinity` | "Error" |
| `FACTORIAL_DOMAIN` | n! where n < 0, n is non-integer, or n > 170 | "Error" |
| `UNBALANCED_PARENTHESES` | Mismatched `(` and `)` count | "Error" |
| `UNEXPECTED_TOKEN` | Syntactically invalid token sequence | "Error" |
| `UNEXPECTED_CHARACTER` | Tokenizer encounters unrecognized character | "Error" |
| `EMPTY_EXPRESSION` | User presses = with no expression | "Error" |

**Design note**: All errors display as "Error" on the calculator display (matching physical calculator behavior and FR-005). The `code` field exists for testing and debugging, not for user-facing differentiation.

### 7.2 Result Formatting

```typescript
function formatResult(value: number): string;
```

| Aspect | Detail |
|--------|--------|
| Input | `value: number` — IEEE 754 double |
| Output | `string` — formatted to ≤ 10 significant digits, trailing zeros trimmed, scientific notation for values where `|value| >= 1e10` or `|value| < 1e-6` |
| Edge cases | `0` → `"0"`, `-0` → `"0"`, `NaN` → should never reach this function (caught by evaluator) |

## 8. Error Handling

### 8.1 Error Classification

| Category | Examples | Handling Strategy |
|----------|----------|-------------------|
| **Math domain errors** | Division by zero, log(0), sqrt(-1), asin(2), factorial(-1) | Detected during AST evaluation. Return `ExpressionError`. Calculator enters error mode. |
| **Syntax errors** | Unbalanced parentheses, consecutive operators without operand, empty expression | Detected during parsing. Return `ExpressionError`. Calculator enters error mode. |
| **Overflow** | 1e308 * 10, 171! | Detected during evaluation when result is `Infinity` or `NaN`. Return `ExpressionError`. |
| **Input validation** | Double decimal point, operator after operator | Prevented at the reducer level — the action is silently ignored (no error state, no token appended). This is not an error; it's input filtering. |
| **Rendering errors** | React component crash | Caught by a React Error Boundary at the app root. Displays a static "Calculator Error — please reload" message. This is a defensive measure; no rendering errors are expected in normal operation. |

### 8.2 Error State Machine

```
[input] --EVALUATE(parse error)--> [error]
[input] --EVALUATE(eval error)---> [error]
[input] --EVALUATE(success)------> [result]
[result] --APPEND_DIGIT----------> [input] (new expression starting with digit)
[result] --APPEND_OPERATOR-------> [input] (result becomes first operand)
[result] --EVALUATE--------------> [result] (re-evaluate, no-op if no new input)
[error] --ALL_CLEAR--------------> [input] (reset to initial)
[error] --BACKSPACE--------------> [input] (restore pre-evaluation expression)
[error] --any other action--------> [error] (ignored)
```

### 8.3 Retry Strategy

Not applicable. All operations are synchronous, deterministic, and local. There are no network calls, no I/O, and no non-deterministic operations. A failed evaluation will always fail with the same input. The user's recovery path is: (1) press AC to clear, or (2) press ⌫ to edit the expression.

### 8.4 User-Facing Error Contract

The display shows exactly the string `"Error"` for all error types. The expression row retains the expression that caused the error. The only actions available in error state are AC (full reset) and ⌫ (restore expression for editing). All other buttons are visually and functionally disabled (`aria-disabled="true"`, click/key handlers return early).

## 9. Key Design Decisions

### ADR-001: Expression Model — Token List vs. Raw String

**Context**: The calculator needs to represent the user's in-progress expression. Two approaches: maintain a raw string and re-tokenize on every evaluation, or maintain a structured token list and append typed tokens on each input.

**Options considered**:
1. **Raw string**: Simple to implement. Append characters to a string. Tokenize + parse on `=`.
2. **Token list**: Each button press appends a typed `Token` object. The display string is derived from the token list.

**Chosen option**: Token list (option 2).

**Consequences**:
- (+) Backspace removes a logical token (e.g., `sin(` as a unit), not a character — matches design spec requirement.
- (+) Input validation (e.g., preventing double decimal, inserting implicit multiplication before functions) operates on typed tokens, not string pattern matching.
- (+) No re-tokenization step; the token list is always ready for parsing.
- (-) Slightly more complex append logic (must construct Token objects, not concatenate characters).
- (-) Display string must be derived from token list (a simple `.map().join()` operation).

### ADR-002: Parser Strategy — Recursive Descent vs. Shunting-Yard vs. eval()

**Context**: Need to parse infix expressions with operator precedence, parentheses, prefix functions, and postfix operators.

**Options considered**:
1. **`eval()` / `Function()`**: Zero parsing code. Extremely dangerous (arbitrary code execution). Cannot handle custom functions or `×`/`÷` symbols.
2. **Shunting-yard algorithm**: Converts infix to postfix, then evaluates postfix. Well-known, compact. Harder to extend with prefix functions and postfix operators. Error messages are poor (errors detected late in the pipeline).
3. **Recursive descent parser**: Hand-written parser with one function per precedence level. Produces an AST. Easy to extend. Excellent error reporting (errors detected at the exact token).

**Chosen option**: Recursive descent parser (option 3).

**Consequences**:
- (+) Clear, debuggable code with one function per grammar rule.
- (+) AST enables future extensions (e.g., expression simplification) without rewriting.
- (+) Error messages can pinpoint the exact token that caused the failure.
- (-) More code than shunting-yard (~150 lines vs. ~80 lines). Acceptable for a single-developer project.

### ADR-003: State Management — useReducer vs. External State Library

**Context**: The calculator has ~7 state fields and ~18 action types. Need a state management approach.

**Options considered**:
1. **`useState` (multiple)**: Multiple independent state variables. Risk of inconsistent updates (e.g., updating `mode` without updating `errorCode`).
2. **`useReducer`**: Single state object, pure reducer function, atomic transitions. Testable without React.
3. **External library (Zustand, Redux, MobX)**: Adds a dependency. Overkill for a single-component-tree app with no async state.

**Chosen option**: `useReducer` (option 2).

**Consequences**:
- (+) All state transitions are in one pure function, testable with plain unit tests.
- (+) Atomic updates — impossible to have `mode === 'error'` with `errorCode === null`.
- (+) No additional dependency.
- (-) Slightly more boilerplate than `useState` for simple cases. Justified by the 18 action types and 3-mode FSM.

### ADR-004: Build Tool — Vite vs. Create React App vs. No Build

**Context**: Need to produce static files from TypeScript + React + CSS. Must satisfy C-2 (static output) and NFR-004 (≤ 500 KB).

**Options considered**:
1. **No build tool (vanilla JS)**: No TypeScript, no JSX. Eliminates build step entirely. Loses type safety and declarative rendering.
2. **Create React App (CRA)**: Webpack-based. Large default bundle, slow builds, effectively deprecated.
3. **Vite**: ESBuild for dev, Rollup for production. Fast builds, small output, tree-shaking, CSS modules support, active maintenance.

**Chosen option**: Vite (option 3).

**Consequences**:
- (+) Production build produces a `dist/` folder with `index.html`, one JS bundle, one CSS file — directly deployable to GitHub Pages.
- (+) Tree-shaking keeps bundle small. React 18 + this app will be well under 500 KB.
- (+) TypeScript and CSS Modules work out of the box.
- (-) Requires Node.js for development/build. Acceptable per C-2 ("a build step during development is acceptable").

### ADR-005: Font Strategy — Bundled WOFF2 vs. System Fallback

**Context**: The design spec calls for a pixel/LCD-style monospace font. NFR-008 and C-3 prohibit external font loading.

**Options considered**:
1. **Bundle a pixel font (e.g., DSEG7 Classic) as WOFF2**: Authentic LCD look. Adds ~20-40 KB to bundle.
2. **System monospace fallback only (`Courier New`, `monospace`)**: Zero additional bytes. Less authentic.

**Chosen option**: Bundle DSEG7 Classic (or similar open-source LCD font) as WOFF2 (option 1), with system monospace as fallback.

**Consequences**:
- (+) Achieves the retro LCD aesthetic required by SC-4.
- (+) WOFF2 compression keeps the font under 30 KB, well within the 500 KB budget.
- (-) Must verify the font license permits bundling (DSEG fonts are OFL-licensed, which permits this).
- Fallback ensures the app remains functional if the font fails to load.

### ADR-006: Implicit Multiplication Insertion

**Context**: The design spec states that pressing a function button after a digit should insert an implicit `×` (e.g., `3sin(` → `3×sin(`). This is a UX decision that affects the token list logic.

**Options considered**:
1. **Reject the input**: Ignore the function button press if preceded by a digit. Simpler but confusing to users.
2. **Insert implicit multiplication**: Automatically insert a `×` token before the function token. Matches physical calculator behavior.

**Chosen option**: Insert implicit multiplication (option 2).

**Consequences**:
- (+) Matches user expectations from physical calculators.
- (+) Also applies to constants (e.g., `2π` → `2×π`) and open parentheses (e.g., `3(` → `3×(`).
- (-) The reducer must check the last token type before appending certain token types. Adds ~15 lines of logic to the reducer.

## 10. Open Questions

| # | Question | Impact | Recommendation |
|---|----------|--------|----------------|
| OQ-1 | Should Gradians be supported? | Low. If yes, `AngleMode` becomes `'DEG' \| 'RAD' \| 'GRAD'` and the toggle cycles through three states. No architectural change. | Defer to v2. Design the toggle as a cycle button (not a binary toggle) to make future extension trivial. |
| OQ-2 | Green vs. amber color scheme — fixed or user-toggleable? | Low. The CSS custom property token system supports theming via a root class. If toggleable, add a single theme toggle button outside the calculator grid. | Ship green only. The token system supports amber as a future addition with zero refactoring. |
| OQ-3 | Keyboard shortcuts for scientific functions? | Low. The global keydown handler can be extended. Must avoid conflicts with digit/operator keys. | Defer. Document the extension point in the keyboard handler. |
| OQ-5 | Negative base with fractional exponent (e.g., `(-2)^0.5`)? | Medium. The evaluator must detect this case. `Math.pow(-2, 0.5)` returns `NaN` in JS. | Return `DOMAIN_ERROR`. The evaluator checks: if base < 0 and exponent is not an integer, return error. This is already covered by the error handling design. |
| OQ-6 | Expression overflow display strategy — scroll or truncate? | Medium. Affects CSS only. | Use CSS `overflow-x: auto` with `text-align: right` so the rightmost (most recent) tokens are always visible. The expression row scrolls left. A `…` indicator is not needed if the scroll position makes it obvious. Screen readers announce the full expression regardless. |
| OQ-7 | Minimum viewport height — what if the button grid doesn't fit? | Medium. Affects CSS layout. | Set a minimum body height. On viewports shorter than the minimum, allow vertical scroll on the page (not within the calculator). The calculator body does not internally scroll. This is the least-bad option given the 44px touch target floor. |
| OQ-NEW-1 | Which specific LCD font to bundle? | Low. DSEG7 Classic (OFL license) is the leading candidate. Alternatives: "Digital-7" (freeware, license ambiguous), "LCD" (various). | Use DSEG7 Classic Mini for the display. Verify OFL license text is included in the build output. If licensing is uncertain at implementation time, fall back to system monospace — the architecture does not depend on a specific font. |
| OQ-NEW-2 | Should the `=` button span 2 rows on mobile as suggested by the design spec? | Low. CSS grid layout decision. | Yes, implement it. The `=` button gets `grid-row: span 2` on viewports ≤ 480px. This is a CSS-only change with no architectural impact. |