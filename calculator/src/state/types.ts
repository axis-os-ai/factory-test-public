import type { Token, AngleMode, ExpressionErrorCode } from '../engine/types';

// ─── State shape ──────────────────────────────────────────────────────────────

export interface CalculatorState {
  /** The current expression as a structured token list. */
  tokens: Token[];
  /** Human-readable expression string derived from the token list. */
  displayExpression: string;
  /** Formatted result string shown on the result row ("0" initially). */
  displayResult: string;
  /** FSM mode: building input, showing a result, or showing an error. */
  mode: 'input' | 'result' | 'error';
  /** Trigonometric angle unit. */
  angleMode: AngleMode;
  /** In-session memory register; resets to 0 on page load. */
  memory: number;
  /** Non-null only when mode === 'error'. */
  errorCode: ExpressionErrorCode | null;
}

// ─── Action discriminated union ───────────────────────────────────────────────

export type CalculatorAction =
  | { type: 'APPEND_DIGIT'; digit: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' }
  | { type: 'APPEND_DECIMAL' }
  | { type: 'APPEND_OPERATOR'; operator: '+' | '-' | '×' | '÷' }
  | {
      type: 'APPEND_FUNCTION';
      name: 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'log' | 'ln' | 'sqrt';
    }
  | { type: 'APPEND_POWER' }
  | { type: 'APPEND_SQUARE' }
  | { type: 'APPEND_FACTORIAL' }
  | { type: 'APPEND_CONSTANT'; name: 'π' | 'e' }
  | { type: 'APPEND_PAREN'; paren: '(' | ')' }
  | { type: 'TOGGLE_SIGN' }
  | { type: 'EVALUATE' }
  | { type: 'ALL_CLEAR' }
  | { type: 'BACKSPACE' }
  | { type: 'TOGGLE_ANGLE_MODE' }
  | { type: 'MEMORY_ADD' }
  | { type: 'MEMORY_SUBTRACT' }
  | { type: 'MEMORY_RECALL' }
  | { type: 'MEMORY_CLEAR' };