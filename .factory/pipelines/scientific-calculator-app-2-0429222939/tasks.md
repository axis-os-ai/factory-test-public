# Task Breakdown: Scientific Calculator Web App

## Analysis

### Major Subsystems
1. **Project Scaffold** — Vite + React + TypeScript project structure, CSS reset, font bundling
2. **ExpressionEngine** — Tokenizer, Parser, Evaluator, Facade (pure TS, no React)
3. **CalculatorState** — Reducer, action types, state shape, formatResult utility
4. **UI Layer** — Display component, ButtonGrid component, App root wiring, keyboard handler, accessibility, Error Boundary

### Dependency Order
- Scaffold → ExpressionEngine (types first, then sub-modules) → CalculatorState (depends on engine types + facade) → UI components (depend on state) → Integration wiring → Accessibility/polish

### Vertical Slices
- WO-001: Scaffold (nothing depends on it being absent)
- WO-002: Shared types (Token, ASTNode, ExpressionError — depended on by all engine sub-modules)
- WO-003: Tokenizer
- WO-004: Parser
- WO-005: Evaluator
- WO-006: Engine Facade + formatResult
- WO-007: Reducer types + initial state
- WO-008: Reducer — digit/decimal/operator/constant/paren actions + implicit multiplication
- WO-009: Reducer — function/power/square/factorial/toggleSign/backspace/allClear actions
- WO-010: Reducer — evaluate/memory/angleMode actions
- WO-011: Display component
- WO-012: ButtonGrid component
- WO-013: App root — wiring useReducer + keyboard handler + Error Boundary
- WO-014: CSS — layout, theming, LCD font, responsive grid
- WO-015: Accessibility audit pass (aria attributes, aria-live, aria-disabled wiring)

---

## tasks.md

### Phase 1 — Foundation

#### WO-001: Project Scaffold
Set up the Vite + React + TypeScript project under `calculator/`. Configure `vite.config.ts`, `tsconfig.json`, `index.html`, and install dependencies. Establish the `src/` directory structure (`engine/`, `state/`, `components/`, `styles/`).

**Files**: `calculator/package.json`, `calculator/vite.config.ts`, `calculator/tsconfig.json`, `calculator/index.html`
**Verify**: `cd calculator && npm install && npm run build` exits 0; `dist/index.html` exists.

---

#### WO-002: Shared Types
Define all shared TypeScript types in a single module: `Token`, `ASTNode`, `ExpressionError`, `ExpressionErrorCode`, `AngleMode`, `TokenizeResult`, `ParseResult`, `EvalResult`, `EngineResult`.

**Files**: `calculator/src/engine/types.ts`, `calculator/src/engine/types.test.ts`
**Verify**: `npm run test -- types` passes; TypeScript compilation succeeds with zero errors.

---

### Phase 2 — Expression Engine

#### WO-003: Tokenizer
Implement `tokenize(input: string): TokenizeResult`. Handles digits, operators (`+`, `-`, `×`, `÷`, `^`), functions (`sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `log`, `ln`, `sqrt`), postfix operators (`!`, `²`), constants (`π`, `e`), and parentheses. Returns `UNEXPECTED_CHARACTER` on unknown input.

**Files**: `calculator/src/engine/tokenizer.ts`, `calculator/src/engine/tokenizer.test.ts`
**Verify**: `npm run test -- tokenizer` passes all cases including error paths.

---

#### WO-004: Parser
Implement `parse(tokens: Token[]): ParseResult` using recursive descent. Grammar covers binary operators with correct precedence (additive < multiplicative < power), unary prefix `-`, prefix functions, postfix operators, parenthesized sub-expressions, numbers, and constants. Returns `EMPTY_EXPRESSION`, `UNBALANCED_PARENTHESES`, or `UNEXPECTED_TOKEN` on failure.

**Files**: `calculator/src/engine/parser.ts`, `calculator/src/engine/parser.test.ts`
**Verify**: `npm run test -- parser` passes; precedence tests confirm `2+3×4` → AST with `×` as inner node.

---

#### WO-005: Evaluator
Implement `evaluate(ast: ASTNode, angleMode: AngleMode): EvalResult`. Handles all binary operators, unary minus, all nine functions (with DEG↔RAD conversion), postfix `!` and `²`, constants `π` and `e`. Returns typed errors for `DIVISION_BY_ZERO`, `DOMAIN_ERROR`, `OVERFLOW`, `FACTORIAL_DOMAIN`.

**Files**: `calculator/src/engine/evaluator.ts`, `calculator/src/engine/evaluator.test.ts`
**Verify**: `npm run test -- evaluator` passes; edge cases include `0!`, `170!`, `171!`, `log(0)`, `sqrt(-1)`, `(-2)^0.5`, `1/0`, `asin(2)`.

---

#### WO-006: Engine Facade + Result Formatter
Implement `evaluateExpression(tokens, angleMode): EngineResult` (calls parse then evaluate, propagates errors). Implement `formatResult(value: number): string` (≤10 significant digits, scientific notation for `|v| >= 1e10` or `|v| < 1e-6`, trims trailing zeros, `-0` → `"0"`).

**Files**: `calculator/src/engine/index.ts`, `calculator/src/engine/formatResult.ts`, `calculator/src/engine/formatResult.test.ts`
**Verify**: `npm run test -- formatResult` passes; integration smoke test: `evaluateExpression` on `[{type:'number',value:'2'},{type:'operator',value:'+'},{type:'number',value:'2'}]` returns `{ok:true,value:4}`.

---

### Phase 3 — Calculator State

#### WO-007: State Types + Initial State
Define `CalculatorState` interface, `CalculatorAction` discriminated union, `initialState` constant, and the `calculatorReducer` function signature (stub returning state unchanged). Export from `calculator/src/state/index.ts`.

**Files**: `calculator/src/state/types.ts`, `calculator/src/state/reducer.ts`, `calculator/src/state/index.ts`
**Verify**: TypeScript compiles with zero errors; `calculatorReducer(initialState, {type:'ALL_CLEAR'})` returns `initialState` shape.

---

#### WO-008: Reducer — Append Actions (digits, decimal, operators, constants, parens, implicit multiplication)
Implement `APPEND_DIGIT`, `APPEND_DECIMAL`, `APPEND_OPERATOR`, `APPEND_CONSTANT`, `APPEND_PAREN` action handlers. Include implicit `×` insertion logic (digit/constant/`)` followed by function/constant/`(`). Update `displayExpression` from token list on each transition.

**Files**: `calculator/src/state/reducer.ts`, `calculator/src/state/reducer.test.ts`
**Verify**: `npm run test -- reducer` covers: digit append, decimal guard (no double decimal), operator after operator (ignored), implicit `×` before `sin(`, `2π` → `[2, ×, π]`.

---

#### WO-009: Reducer — Function/Postfix/Sign/Edit Actions
Implement `APPEND_FUNCTION`, `APPEND_POWER`, `APPEND_SQUARE`, `APPEND_FACTORIAL`, `TOGGLE_SIGN`, `BACKSPACE`, `ALL_CLEAR` handlers. `BACKSPACE` removes the last token (restores expression in error mode). `ALL_CLEAR` resets to `initialState`.

**Files**: `calculator/src/state/reducer.ts`, `calculator/src/state/reducer.test.ts`
**Verify**: Tests cover: `BACKSPACE` on empty (no-op), `BACKSPACE` in error mode restores expression, `ALL_CLEAR` resets all fields, `TOGGLE_SIGN` on leading number token.

---

#### WO-010: Reducer — Evaluate + Memory + AngleMode Actions
Implement `EVALUATE` (calls `evaluateExpression`, transitions to `result` or `error` mode, formats result), `TOGGLE_ANGLE_MODE`, `MEMORY_ADD`, `MEMORY_SUBTRACT`, `MEMORY_RECALL`, `MEMORY_CLEAR`. Error mode action guard (all actions except `ALL_CLEAR` and `BACKSPACE` are no-ops in error mode).

**Files**: `calculator/src/state/reducer.ts`, `calculator/src/state/reducer.test.ts`
**Verify**: Tests cover: successful evaluate → result mode, parse error → error mode, eval error → error mode, memory round-trip (M+/MR/MC), angle mode toggle, error mode action guard.

---

### Phase 4 — UI Components

#### WO-011: Display Component
Implement `<Display>` React component. Renders expression row (`aria-live="polite"`) and result row (`aria-live="assertive"`). Applies error styling when `mode === 'error'`. Accepts `displayExpression`, `displayResult`, `mode`, `angleMode` as props.

**Files**: `calculator/src/components/Display.tsx`, `calculator/src/components/Display.module.css`
**Verify**: Render with `@testing-library/react`; assert aria-live attributes present, error class applied in error mode, result text renders correctly.

---

#### WO-012: ButtonGrid Component
Implement `<ButtonGrid>` React component. Renders all 30+ buttons with correct `aria-label` values. Buttons in error mode (except AC and ⌫) receive `aria-disabled="true"` and suppress their `onClick`. Accepts `state: CalculatorState` and `dispatch: Dispatch<CalculatorAction>` as props.

**Files**: `calculator/src/components/ButtonGrid.tsx`, `calculator/src/components/ButtonGrid.module.css`
**Verify**: Render test asserts: AC button always enabled, digit buttons disabled in error mode, DEG/RAD button aria-label reflects current angleMode.

---

#### WO-013: App Root — Wiring + Keyboard Handler + Error Boundary
Implement `<App>` component: `useReducer(calculatorReducer, initialState)`, passes state/dispatch to `<Display>` and `<ButtonGrid>`. Implement global `keydown` handler mapping keyboard keys to actions. Implement `<ErrorBoundary>` wrapping the app root with static fallback message.

**Files**: `calculator/src/App.tsx`, `calculator/src/main.tsx`, `calculator/src/ErrorBoundary.tsx`
**Verify**: `npm run build` succeeds; keyboard handler test: `Enter` key dispatches `EVALUATE`, `Backspace` dispatches `BACKSPACE`, digit keys dispatch `APPEND_DIGIT`.

---

### Phase 5 — Styling + Accessibility

#### WO-014: Global CSS — Layout, Theming, LCD Font, Responsive Grid
Implement global CSS: CSS custom properties for the green LCD color theme, `@font-face` for DSEG7 Classic WOFF2 with system monospace fallback, calculator body layout (centered, fixed width), button grid CSS Grid layout with `=` spanning 2 rows on ≤480px viewports, expression row `overflow-x: auto`.

**Files**: `calculator/src/styles/global.css`, `calculator/src/styles/variables.css`, `calculator/public/fonts/DSEG7Classic-Regular.woff2`
**Verify**: `npm run build` includes font file in `dist/`; visual check at 375px and 1024px viewports; Lighthouse performance score ≥ 90.

---

#### WO-015: Accessibility Audit + WCAG Compliance Pass
Add `role="region"` and `aria-label="Calculator display"` to the display wrapper. Verify all button `aria-label` values match the design spec. Add `aria-pressed` to the DEG/RAD toggle. Confirm `aria-disabled` wiring on error state. Add `<title>` to `index.html`. Run axe-core in tests.

**Files**: `calculator/src/components/Display.tsx`, `calculator/src/components/ButtonGrid.tsx`, `calculator/index.html`, `calculator/src/components/accessibility.test.tsx`
**Verify**: `npm run test -- accessibility` passes with zero axe violations; keyboard-only navigation reaches all enabled buttons.

---

```yaml:work-orders
- id: WO-001
  description: "Set up Vite + React + TypeScript project scaffold under calculator/. Configure vite.config.ts, tsconfig.json, index.html, package.json with React 18 and Vitest. Establish src/ directory structure: engine/, state/, components/, styles/."
  files:
    - "calculator/package.json"
    - "calculator/vite.config.ts"
    - "calculator/tsconfig.json"
    - "calculator/index.html"
  dependencies: []
  status: pending

- id: WO-002
  description: "Define all shared TypeScript types: Token, ASTNode, ExpressionError, ExpressionErrorCode, AngleMode, TokenizeResult, ParseResult, EvalResult, EngineResult. Include a trivial test file asserting type shapes compile correctly."
  files:
    - "calculator/src/engine/types.ts"
    - "calculator/src/engine/types.test.ts"
  dependencies:
    - WO-001
  status: pending

- id: WO-003
  description: "Implement tokenize(input: string): TokenizeResult. Handle digits/decimals, operators (+,-,×,÷,^), functions (sin/cos/tan/asin/acos/atan/log/ln/sqrt), postfix (!/²), constants (π/e), parentheses. Return UNEXPECTED_CHARACTER error for unrecognized input."
  files:
    - "calculator/src/engine/tokenizer.ts"
    - "calculator/src/engine/tokenizer.test.ts"
  dependencies:
    - WO-002
  status: pending

- id: WO-004
  description: "Implement parse(tokens: Token[]): ParseResult using recursive descent. Enforce operator precedence (additive < multiplicative < power), handle unary prefix minus, prefix functions, postfix operators, parenthesized sub-expressions, numbers, and constants. Return EMPTY_EXPRESSION, UNBALANCED_PARENTHESES, or UNEXPECTED_TOKEN on failure."
  files:
    - "calculator/src/engine/parser.ts"
    - "calculator/src/engine/parser.test.ts"
  dependencies:
    - WO-002
  status: pending

- id: WO-005
  description: "Implement evaluate(ast: ASTNode, angleMode: AngleMode): EvalResult. Handle all binary operators, unary minus, nine functions with DEG/RAD conversion, postfix ! and ², constants π and e. Return typed errors for DIVISION_BY_ZERO, DOMAIN_ERROR, OVERFLOW, FACTORIAL_DOMAIN. Check (-2)^0.5 → DOMAIN_ERROR."
  files:
    - "calculator/src/engine/evaluator.ts"
    - "calculator/src/engine/evaluator.test.ts"
  dependencies:
    - WO-002
    - WO-004
  status: pending

- id: WO-006
  description: "Implement evaluateExpression(tokens, angleMode): EngineResult facade (parse then evaluate, propagate errors). Implement formatResult(value: number): string with ≤10 significant digits, scientific notation for |v|>=1e10 or |v|<1e-6, trailing zero trimming, -0→'0'. Export both from src/engine/index.ts."
  files:
    - "calculator/src/engine/index.ts"
    - "calculator/src/engine/formatResult.ts"
    - "calculator/src/engine/formatResult.test.ts"
  dependencies:
    - WO-003
    - WO-004
    - WO-005
  status: pending

- id: WO-007
  description: "Define CalculatorState interface, CalculatorAction discriminated union (all 18 action types), initialState constant, and calculatorReducer stub (returns state unchanged for all actions). Export from src/state/index.ts."
  files:
    - "calculator/src/state/types.ts"
    - "calculator/src/state/reducer.ts"
    - "calculator/src/state/index.ts"
  dependencies:
    - WO-002
  status: pending

- id: WO-008
  description: "Implement APPEND_DIGIT, APPEND_DECIMAL, APPEND_OPERATOR, APPEND_CONSTANT, APPEND_PAREN action handlers in calculatorReducer. Include implicit × insertion (digit/constant/) followed by function/constant/open-paren). Derive displayExpression from token list via token-to-string map."
  files:
    - "calculator/src/state/reducer.ts"
    - "calculator/src/state/reducer.test.ts"
  dependencies:
    - WO-007
  status: pending

- id: WO-009
  description: "Implement APPEND_FUNCTION, APPEND_POWER, APPEND_SQUARE, APPEND_FACTORIAL, TOGGLE_SIGN, BACKSPACE, ALL_CLEAR action handlers in calculatorReducer. BACKSPACE removes last token and restores expression in error mode. ALL_CLEAR resets to initialState."
  files:
    - "calculator/src/state/reducer.ts"
    - "calculator/src/state/reducer.test.ts"
  dependencies:
    - WO-008
  status: pending

- id: WO-010
  description: "Implement EVALUATE (calls evaluateExpression, transitions to result/error mode, formats result with formatResult), TOGGLE_ANGLE_MODE, MEMORY_ADD, MEMORY_SUBTRACT, MEMORY_RECALL, MEMORY_CLEAR handlers. Add error mode action guard: all actions except ALL_CLEAR and BACKSPACE are no-ops in error mode."
  files:
    - "calculator/src/state/reducer.ts"
    - "calculator/src/state/reducer.test.ts"
  dependencies:
    - WO-006
    - WO-009
  status: pending

- id: WO-011
  description: "Implement <Display> React component. Renders expression row (aria-live='polite', aria-atomic='true') and result row (aria-live='assertive', aria-atomic='true') inside a role='region' aria-label='Calculator display' wrapper. Applies error CSS class when mode==='error'. Props: displayExpression, displayResult, mode, angleMode."
  files:
    - "calculator/src/components/Display.tsx"
    - "calculator/src/components/Display.module.css"
  dependencies:
    - WO-007
  status: pending

- id: WO-012
  description: "Implement <ButtonGrid> React component rendering all 30+ calculator buttons with correct aria-label values. Buttons in error mode (except AC and ⌫) receive aria-disabled='true' and their onClick is suppressed. DEG/RAD button aria-label reflects current angleMode. Props: state: CalculatorState, dispatch: Dispatch<CalculatorAction>."
  files:
    - "calculator/src/components/ButtonGrid.tsx"
    - "calculator/src/components/ButtonGrid.module.css"
  dependencies:
    - WO-007
  status: pending

- id: WO-013
  description: "Implement <App> root component wiring useReducer(calculatorReducer, initialState), passing state/dispatch to <Display> and <ButtonGrid>. Add global keydown handler mapping keyboard keys to actions (Enter→EVALUATE, Backspace→BACKSPACE, digits, operators, Escape→ALL_CLEAR). Implement <ErrorBoundary> with static fallback. Wire into src/main.tsx."
  files:
    - "calculator/src/App.tsx"
    - "calculator/src/main.tsx"
    - "calculator/src/ErrorBoundary.tsx"
  dependencies:
    - WO-010
    - WO-011
    - WO-012
  status: pending

- id: WO-014
  description: "Implement global CSS: CSS custom properties for green LCD color theme, @font-face for DSEG7 Classic WOFF2 with system monospace fallback, calculator body centering, button grid CSS Grid layout with = spanning 2 rows on <=480px, expression row overflow-x:auto. Place font file in public/fonts/."
  files:
    - "calculator/src/styles/global.css"
    - "calculator/src/styles/variables.css"
    - "calculator/public/fonts/DSEG7Classic-Regular.woff2"
    - "calculator/src/styles/layout.css"
  dependencies:
    - WO-013
  status: pending

- id: WO-015
  description: "Accessibility audit pass: verify role='region' and aria-label on display wrapper, add aria-pressed to DEG/RAD toggle button, confirm aria-disabled wiring in error state for all non-AC/backspace buttons, add <title> to index.html, add axe-core integration test asserting zero violations on initial render and error state render."
  files:
    - "calculator/src/components/Display.tsx"
    - "calculator/src/components/ButtonGrid.tsx"
    - "calculator/index.html"
    - "calculator/src/components/accessibility.test.tsx"
  dependencies:
    - WO-013
    - WO-014
  status: pending
```