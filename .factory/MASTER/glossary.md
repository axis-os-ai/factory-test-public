# Glossary

## Token
**Definition**: A typed value object representing one lexical unit of a calculator expression (e.g., a number, operator, function name, constant, parenthesis, or postfix operator).
**Aliases**: —
**Lifecycle**: Created when the user presses a button; stored in the `CalculatorState.tokens` array; consumed by the Parser during evaluation; discarded on clear.
**Where it lives in code**: `calculator/` — ExpressionEngine module (`Token` discriminated union type).

## ASTNode
**Definition**: A transient value object representing one node in the abstract syntax tree produced by parsing a token list; variants include number, binary operation, unary prefix, function call, postfix operation, and constant.
**Aliases**: AST node
**Lifecycle**: Created during parsing; consumed and discarded during evaluation; never stored in application state.
**Where it lives in code**: `calculator/` — ExpressionEngine Parser/Evaluator modules.

## ExpressionError
**Definition**: A value object carrying a machine-readable `ExpressionErrorCode` and a human-readable message, returned when tokenization, parsing, or evaluation fails.
**Aliases**: —
**Lifecycle**: Created by the ExpressionEngine on failure; stored as `CalculatorState.errorCode` while the calculator is in error mode; cleared on AC or ⌫.
**Where it lives in code**: `calculator/` — ExpressionEngine module.

## ExpressionErrorCode
**Definition**: A string-literal union enumerating all possible expression-failure reasons: `DIVISION_BY_ZERO`, `DOMAIN_ERROR`, `OVERFLOW`, `FACTORIAL_DOMAIN`, `UNBALANCED_PARENTHESES`, `UNEXPECTED_TOKEN`, `UNEXPECTED_CHARACTER`, `EMPTY_EXPRESSION`.
**Aliases**: —
**Where it lives in code**: `calculator/` — ExpressionEngine module, referenced by `CalculatorState.errorCode`.

## CalculatorState
**Definition**: The aggregate-root state object for the calculator, containing the token list, display strings, FSM mode (`input` | `result` | `error`), angle mode, memory register, and current error code.
**Aliases**: —
**Lifecycle**: Initialised when the app mounts; updated via `calculatorReducer`; exists only in-memory (no persistence).
**Where it lives in code**: `calculator/` — CalculatorState module (React `useReducer`).

## CalculatorAction
**Definition**: A discriminated-union type representing every user-initiated event the calculator can process (e.g., `APPEND_DIGIT`, `EVALUATE`, `ALL_CLEAR`, `TOGGLE_ANGLE_MODE`, memory operations, etc.).
**Aliases**: —
**Where it lives in code**: `calculator/` — CalculatorState module (action types for `calculatorReducer`).

## AngleMode
**Definition**: A string-literal type (`'DEG'` | `'RAD'`) indicating the unit used for trigonometric function arguments and results.
**Aliases**: —
**Where it lives in code**: `calculator/` — shared type used by CalculatorState and ExpressionEngine Evaluator.

## ExpressionEngine
**Definition**: A pure-TypeScript module (no dependencies) comprising Tokenizer, Parser, and Evaluator sub-modules, exposed through a single `evaluateExpression` facade that converts a token list and angle mode into a numeric result or an `ExpressionError`.
**Aliases**: Engine
**Where it lives in code**: `calculator/` — ExpressionEngine module.

## Calculator FSM Modes
**Definition**: The three mutually exclusive states of the calculator's finite state machine — **input** (user is building an expression), **result** (evaluation succeeded, display shows answer), and **error** (evaluation failed, only AC/⌫ are active).
**Aliases**: mode
**Where it lives in code**: `calculator/` — `CalculatorState.mode` field.
