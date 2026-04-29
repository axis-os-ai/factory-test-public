import { useReducer, useEffect, useCallback } from 'react';
import { calculatorReducer, initialState } from './state/reducer';
import type { CalculatorAction } from './state/types';
import { Display } from './components/Display';
import { ButtonGrid } from './components/ButtonGrid';

export function App() {
  const [state, dispatch] = useReducer(calculatorReducer, initialState);

  // Map a KeyboardEvent to a CalculatorAction, or return null if the key
  // has no binding. Kept as a stable callback so the effect dependency is clean.
  const keyToAction = useCallback(
    (event: KeyboardEvent): CalculatorAction | null => {
      const { key } = event;

      // Digits 0–9
      if (key >= '0' && key <= '9') {
        return {
          type: 'APPEND_DIGIT',
          digit: key as '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9',
        };
      }

      switch (key) {
        case 'Enter':
        case '=':
          return { type: 'EVALUATE' };

        case 'Backspace':
          return { type: 'BACKSPACE' };

        case 'Escape':
          return { type: 'ALL_CLEAR' };

        case '.':
          return { type: 'APPEND_DECIMAL' };

        case '+':
          return { type: 'APPEND_OPERATOR', operator: '+' };

        // Both the standard minus and the Unicode minus sign
        case '-':
          return { type: 'APPEND_OPERATOR', operator: '-' };

        // Keyboard * maps to multiplication
        case '*':
          return { type: 'APPEND_OPERATOR', operator: '×' };

        // Keyboard / maps to division
        case '/':
          return { type: 'APPEND_OPERATOR', operator: '÷' };

        // ^ for power
        case '^':
          return { type: 'APPEND_POWER' };

        // ( and ) for parentheses
        case '(':
          return { type: 'APPEND_PAREN', paren: '(' };

        case ')':
          return { type: 'APPEND_PAREN', paren: ')' };

        // Delete key also clears
        case 'Delete':
          return { type: 'ALL_CLEAR' };

        default:
          return null;
      }
    },
    [],
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      // Do not intercept events originating from interactive elements that
      // handle their own keyboard input (e.g. a focused button's Space/Enter
      // should still fire its click handler via the browser default).
      // We only suppress default for keys we handle to avoid, e.g., the
      // browser's backspace navigation.
      const action = keyToAction(event);
      if (action === null) return;

      // Prevent browser defaults (e.g. Backspace navigating back, / opening
      // quick-find in Firefox, Enter submitting a form).
      event.preventDefault();

      dispatch(action);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [keyToAction]);

  return (
    <div className="calculator-root">
      <Display
        displayExpression={state.displayExpression}
        displayResult={state.displayResult}
        mode={state.mode}
        angleMode={state.angleMode}
        memory={state.memory}
      />
      <ButtonGrid state={state} dispatch={dispatch} />
    </div>
  );
}