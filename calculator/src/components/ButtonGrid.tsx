import type { Dispatch } from 'react';
import type { CalculatorState } from '../state/types';
import type { CalculatorAction } from '../state/types';

interface ButtonGridProps {
  state: CalculatorState;
  dispatch: Dispatch<CalculatorAction>;
}

// Buttons that remain enabled even in error mode
const ALWAYS_ENABLED = new Set(['ALL_CLEAR', 'BACKSPACE']);

export function ButtonGrid({ state, dispatch }: ButtonGridProps) {
  const isError = state.mode === 'error';

  // Returns props for a button that should be disabled in error mode
  function disabledInError(action: CalculatorAction) {
    const disabled = isError && !ALWAYS_ENABLED.has(action.type);
    return {
      'aria-disabled': disabled ? ('true' as const) : undefined,
      onClick: disabled ? undefined : () => dispatch(action),
    };
  }

  return (
    <div className="button-grid" role="group" aria-label="Calculator buttons">
      {/* Row 1: Memory + angle mode */}
      <button
        className="btn btn--memory"
        aria-label="Memory Clear"
        {...disabledInError({ type: 'MEMORY_CLEAR' })}
      >
        MC
      </button>
      <button
        className="btn btn--memory"
        aria-label="Memory Recall"
        {...disabledInError({ type: 'MEMORY_RECALL' })}
      >
        MR
      </button>
      <button
        className="btn btn--memory"
        aria-label="Memory Add"
        {...disabledInError({ type: 'MEMORY_ADD' })}
      >
        M+
      </button>
      <button
        className="btn btn--memory"
        aria-label="Memory Subtract"
        {...disabledInError({ type: 'MEMORY_SUBTRACT' })}
      >
        M−
      </button>
      {/* DEG/RAD toggle — aria-pressed reflects current angle mode */}
      <button
        className="btn btn--angle"
        aria-label={`Angle mode: ${state.angleMode}. Press to switch to ${state.angleMode === 'DEG' ? 'RAD' : 'DEG'}`}
        aria-pressed={state.angleMode === 'RAD'}
        {...disabledInError({ type: 'TOGGLE_ANGLE_MODE' })}
      >
        {state.angleMode}
      </button>

      {/* Row 2: Inverse trig */}
      <button
        className="btn btn--function"
        aria-label="arcsine"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'asin' })}
      >
        sin⁻¹
      </button>
      <button
        className="btn btn--function"
        aria-label="arccosine"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'acos' })}
      >
        cos⁻¹
      </button>
      <button
        className="btn btn--function"
        aria-label="arctangent"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'atan' })}
      >
        tan⁻¹
      </button>
      <button
        className="btn btn--function"
        aria-label="natural logarithm"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'ln' })}
      >
        ln
      </button>
      <button
        className="btn btn--function"
        aria-label="log base 10"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'log' })}
      >
        log
      </button>

      {/* Row 3: Trig + sqrt */}
      <button
        className="btn btn--function"
        aria-label="sine"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'sin' })}
      >
        sin
      </button>
      <button
        className="btn btn--function"
        aria-label="cosine"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'cos' })}
      >
        cos
      </button>
      <button
        className="btn btn--function"
        aria-label="tangent"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'tan' })}
      >
        tan
      </button>
      <button
        className="btn btn--function"
        aria-label="square root"
        {...disabledInError({ type: 'APPEND_FUNCTION', name: 'sqrt' })}
      >
        √
      </button>
      <button
        className="btn btn--function"
        aria-label="x to the power of y"
        {...disabledInError({ type: 'APPEND_POWER' })}
      >
        xʸ
      </button>

      {/* Row 4: Constants + postfix + parens */}
      <button
        className="btn btn--function"
        aria-label="pi"
        {...disabledInError({ type: 'APPEND_CONSTANT', name: 'π' })}
      >
        π
      </button>
      <button
        className="btn btn--function"
        aria-label="Euler's number e"
        {...disabledInError({ type: 'APPEND_CONSTANT', name: 'e' })}
      >
        e
      </button>
      <button
        className="btn btn--function"
        aria-label="x squared"
        {...disabledInError({ type: 'APPEND_SQUARE' })}
      >
        x²
      </button>
      <button
        className="btn btn--function"
        aria-label="factorial"
        {...disabledInError({ type: 'APPEND_FACTORIAL' })}
      >
        n!
      </button>
      <button
        className="btn btn--function"
        aria-label="toggle sign"
        {...disabledInError({ type: 'TOGGLE_SIGN' })}
      >
        +/−
      </button>

      {/* Row 5: AC, backspace, parens, divide */}
      <button
        className="btn btn--clear"
        aria-label="All Clear"
        onClick={() => dispatch({ type: 'ALL_CLEAR' })}
      >
        AC
      </button>
      <button
        className="btn"
        aria-label="Backspace"
        onClick={() => dispatch({ type: 'BACKSPACE' })}
      >
        ⌫
      </button>
      <button
        className="btn btn--function"
        aria-label="open parenthesis"
        {...disabledInError({ type: 'APPEND_PAREN', paren: '(' })}
      >
        (
      </button>
      <button
        className="btn btn--function"
        aria-label="close parenthesis"
        {...disabledInError({ type: 'APPEND_PAREN', paren: ')' })}
      >
        )
      </button>
      <button
        className="btn btn--operator"
        aria-label="divide"
        {...disabledInError({ type: 'APPEND_OPERATOR', operator: '÷' })}
      >
        ÷
      </button>

      {/* Row 6: 7 8 9 × */}
      <button
        className="btn"
        aria-label="7"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '7' })}
      >
        7
      </button>
      <button
        className="btn"
        aria-label="8"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '8' })}
      >
        8
      </button>
      <button
        className="btn"
        aria-label="9"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '9' })}
      >
        9
      </button>
      <button
        className="btn btn--operator"
        aria-label="multiply"
        {...disabledInError({ type: 'APPEND_OPERATOR', operator: '×' })}
      >
        ×
      </button>

      {/* Row 6 col 5 + Row 7 col 5: equals spans 2 rows on mobile */}
      <button
        className="btn btn--equals"
        aria-label="equals"
        {...disabledInError({ type: 'EVALUATE' })}
      >
        =
      </button>

      {/* Row 7: 4 5 6 − */}
      <button
        className="btn"
        aria-label="4"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '4' })}
      >
        4
      </button>
      <button
        className="btn"
        aria-label="5"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '5' })}
      >
        5
      </button>
      <button
        className="btn"
        aria-label="6"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '6' })}
      >
        6
      </button>
      <button
        className="btn btn--operator"
        aria-label="subtract"
        {...disabledInError({ type: 'APPEND_OPERATOR', operator: '-' })}
      >
        −
      </button>

      {/* Row 8: 1 2 3 + */}
      <button
        className="btn"
        aria-label="1"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '1' })}
      >
        1
      </button>
      <button
        className="btn"
        aria-label="2"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '2' })}
      >
        2
      </button>
      <button
        className="btn"
        aria-label="3"
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '3' })}
      >
        3
      </button>
      <button
        className="btn btn--operator"
        aria-label="add"
        {...disabledInError({ type: 'APPEND_OPERATOR', operator: '+' })}
      >
        +
      </button>

      {/* Row 9: 0 . (equals already placed above) */}
      <button
        className="btn"
        aria-label="0"
        style={{ gridColumn: 'span 2' }}
        {...disabledInError({ type: 'APPEND_DIGIT', digit: '0' })}
      >
        0
      </button>
      <button
        className="btn"
        aria-label="decimal point"
        {...disabledInError({ type: 'APPEND_DECIMAL' })}
      >
        .
      </button>
      <button
        className="btn btn--operator"
        aria-label="subtract"
        style={{ visibility: 'hidden' }}
        aria-hidden="true"
        tabIndex={-1}
      >
        {/* placeholder to keep grid alignment when = spans 2 rows */}
      </button>
    </div>
  );
}