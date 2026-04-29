import { Dispatch } from 'react';

// Since the state module files aren't available yet, we define the types inline
// matching the architecture spec exactly. When WO-007/008/009/010 are committed,
// these imports will be replaced with:
//   import type { CalculatorState, CalculatorAction } from '../state';

export type AngleMode = 'DEG' | 'RAD';

export type ExpressionErrorCode =
  | 'DIVISION_BY_ZERO'
  | 'DOMAIN_ERROR'
  | 'OVERFLOW'
  | 'FACTORIAL_DOMAIN'
  | 'UNBALANCED_PARENTHESES'
  | 'UNEXPECTED_TOKEN'
  | 'UNEXPECTED_CHARACTER'
  | 'EMPTY_EXPRESSION';

export type Token =
  | { type: 'number'; value: string }
  | { type: 'operator'; value: '+' | '-' | '×' | '÷' | '^' }
  | { type: 'function'; value: 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'log' | 'ln' | 'sqrt' }
  | { type: 'postfix'; value: '!' | '²' }
  | { type: 'constant'; value: 'π' | 'e' }
  | { type: 'paren'; value: '(' | ')' };

export interface CalculatorState {
  tokens: Token[];
  displayExpression: string;
  displayResult: string;
  mode: 'input' | 'result' | 'error';
  angleMode: AngleMode;
  memory: number;
  errorCode: ExpressionErrorCode | null;
}

export type CalculatorAction =
  | { type: 'APPEND_DIGIT'; digit: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' }
  | { type: 'APPEND_DECIMAL' }
  | { type: 'APPEND_OPERATOR'; operator: '+' | '-' | '×' | '÷' }
  | { type: 'APPEND_FUNCTION'; name: 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'log' | 'ln' | 'sqrt' }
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

// Button variant controls visual styling
type ButtonVariant =
  | 'digit'
  | 'operator'
  | 'function'
  | 'equals'
  | 'clear'
  | 'memory'
  | 'special';

interface ButtonConfig {
  /** Text shown on the button face */
  label: string;
  /** Static aria-label; dynamic buttons compute this at render time */
  ariaLabel: string;
  /** CSS variant class */
  variant: ButtonVariant;
  /** Whether this button is exempt from the error-mode guard */
  errorExempt?: boolean;
  /** Action factory — receives current state to support dynamic actions */
  action: (state: CalculatorState) => CalculatorAction;
}

// Buttons that are always exempt from the error-mode guard
const ERROR_EXEMPT_LABELS = new Set(['AC', '⌫']);

function buildButtons(state: CalculatorState): ButtonConfig[] {
  const angleModeLabel = state.angleMode === 'DEG' ? 'DEG' : 'RAD';

  return [
    // Row 1 — Memory
    {
      label: 'MC',
      ariaLabel: 'Memory clear',
      variant: 'memory',
      action: () => ({ type: 'MEMORY_CLEAR' }),
    },
    {
      label: 'MR',
      ariaLabel: 'Memory recall',
      variant: 'memory',
      action: () => ({ type: 'MEMORY_RECALL' }),
    },
    {
      label: 'M+',
      ariaLabel: 'Memory add',
      variant: 'memory',
      action: () => ({ type: 'MEMORY_ADD' }),
    },
    {
      label: 'M−',
      ariaLabel: 'Memory subtract',
      variant: 'memory',
      action: () => ({ type: 'MEMORY_SUBTRACT' }),
    },
    {
      label: angleModeLabel,
      ariaLabel: `Angle mode: ${angleModeLabel}. Toggle to ${state.angleMode === 'DEG' ? 'RAD' : 'DEG'}`,
      variant: 'special',
      action: () => ({ type: 'TOGGLE_ANGLE_MODE' }),
    },

    // Row 2 — Scientific functions (trig)
    {
      label: 'sin',
      ariaLabel: 'Sine',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'sin' }),
    },
    {
      label: 'cos',
      ariaLabel: 'Cosine',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'cos' }),
    },
    {
      label: 'tan',
      ariaLabel: 'Tangent',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'tan' }),
    },
    {
      label: 'sin⁻¹',
      ariaLabel: 'Arcsine',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'asin' }),
    },
    {
      label: 'cos⁻¹',
      ariaLabel: 'Arccosine',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'acos' }),
    },

    // Row 3 — Scientific functions (log/exp/root)
    {
      label: 'tan⁻¹',
      ariaLabel: 'Arctangent',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'atan' }),
    },
    {
      label: 'log',
      ariaLabel: 'Base-10 logarithm',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'log' }),
    },
    {
      label: 'ln',
      ariaLabel: 'Natural logarithm',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'ln' }),
    },
    {
      label: '√',
      ariaLabel: 'Square root',
      variant: 'function',
      action: () => ({ type: 'APPEND_FUNCTION', name: 'sqrt' }),
    },
    {
      label: 'xʸ',
      ariaLabel: 'Raise to power',
      variant: 'function',
      action: () => ({ type: 'APPEND_POWER' }),
    },

    // Row 4 — Constants, postfix, parens, clear
    {
      label: 'π',
      ariaLabel: 'Pi',
      variant: 'special',
      action: () => ({ type: 'APPEND_CONSTANT', name: 'π' }),
    },
    {
      label: 'e',
      ariaLabel: "Euler's number",
      variant: 'special',
      action: () => ({ type: 'APPEND_CONSTANT', name: 'e' }),
    },
    {
      label: 'x²',
      ariaLabel: 'Square',
      variant: 'function',
      action: () => ({ type: 'APPEND_SQUARE' }),
    },
    {
      label: 'n!',
      ariaLabel: 'Factorial',
      variant: 'function',
      action: () => ({ type: 'APPEND_FACTORIAL' }),
    },
    {
      label: '+/−',
      ariaLabel: 'Toggle sign',
      variant: 'special',
      action: () => ({ type: 'TOGGLE_SIGN' }),
    },

    // Row 5 — Parens, AC, backspace, divide
    {
      label: '(',
      ariaLabel: 'Open parenthesis',
      variant: 'special',
      action: () => ({ type: 'APPEND_PAREN', paren: '(' }),
    },
    {
      label: ')',
      ariaLabel: 'Close parenthesis',
      variant: 'special',
      action: () => ({ type: 'APPEND_PAREN', paren: ')' }),
    },
    {
      label: 'AC',
      ariaLabel: 'All clear',
      variant: 'clear',
      errorExempt: true,
      action: () => ({ type: 'ALL_CLEAR' }),
    },
    {
      label: '⌫',
      ariaLabel: 'Backspace',
      variant: 'clear',
      errorExempt: true,
      action: () => ({ type: 'BACKSPACE' }),
    },
    {
      label: '÷',
      ariaLabel: 'Divide',
      variant: 'operator',
      action: () => ({ type: 'APPEND_OPERATOR', operator: '÷' }),
    },

    // Row 6 — Digits 7 8 9 and multiply
    {
      label: '7',
      ariaLabel: '7',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '7' }),
    },
    {
      label: '8',
      ariaLabel: '8',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '8' }),
    },
    {
      label: '9',
      ariaLabel: '9',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '9' }),
    },
    {
      label: '×',
      ariaLabel: 'Multiply',
      variant: 'operator',
      action: () => ({ type: 'APPEND_OPERATOR', operator: '×' }),
    },

    // Row 7 — Digits 4 5 6 and subtract
    {
      label: '4',
      ariaLabel: '4',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '4' }),
    },
    {
      label: '5',
      ariaLabel: '5',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '5' }),
    },
    {
      label: '6',
      ariaLabel: '6',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '6' }),
    },
    {
      label: '−',
      ariaLabel: 'Subtract',
      variant: 'operator',
      action: () => ({ type: 'APPEND_OPERATOR', operator: '-' }),
    },

    // Row 8 — Digits 1 2 3 and add
    {
      label: '1',
      ariaLabel: '1',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '1' }),
    },
    {
      label: '2',
      ariaLabel: '2',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '2' }),
    },
    {
      label: '3',
      ariaLabel: '3',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '3' }),
    },
    {
      label: '+',
      ariaLabel: 'Add',
      variant: 'operator',
      action: () => ({ type: 'APPEND_OPERATOR', operator: '+' }),
    },

    // Row 9 — 0, decimal, equals
    {
      label: '0',
      ariaLabel: '0',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DIGIT', digit: '0' }),
    },
    {
      label: '.',
      ariaLabel: 'Decimal point',
      variant: 'digit',
      action: () => ({ type: 'APPEND_DECIMAL' }),
    },
    {
      label: '=',
      ariaLabel: 'Equals',
      variant: 'equals',
      action: () => ({ type: 'EVALUATE' }),
    },
  ];
}

interface ButtonGridProps {
  state: CalculatorState;
  dispatch: Dispatch<CalculatorAction>;
}

export default function ButtonGrid({ state, dispatch }: ButtonGridProps) {
  const isError = state.mode === 'error';
  const buttons = buildButtons(state);

  return (
    <div className="buttonGrid" role="group" aria-label="Calculator buttons">
      {buttons.map((btn) => {
        const exempt = btn.errorExempt === true || ERROR_EXEMPT_LABELS.has(btn.label);
        const disabled = isError && !exempt;

        const handleClick = () => {
          if (disabled) return;
          dispatch(btn.action(state));
        };

        return (
          <button
            key={btn.label}
            className={[
              'calcButton',
              `calcButton--${btn.variant}`,
              disabled ? 'calcButton--disabled' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-label={btn.ariaLabel}
            aria-disabled={disabled ? 'true' : undefined}
            onClick={handleClick}
            // Keep buttons in the tab order even when aria-disabled so keyboard
            // users can discover them; the click handler is a no-op when disabled.
            tabIndex={0}
          >
            {btn.label}
          </button>
        );
      })}
    </div>
  );
}