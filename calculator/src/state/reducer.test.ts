import { describe, it, expect } from 'vitest';
import { calculatorReducer, initialState } from './reducer';
import type { CalculatorState } from './types';
import type { Token } from '../engine/types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function applyActions(
  actions: Parameters<typeof calculatorReducer>[1][],
  state: CalculatorState = initialState,
): CalculatorState {
  return actions.reduce(
    (s, action) => calculatorReducer(s, action),
    state,
  );
}

// Build a state with a specific token list in input mode.
function stateWithTokens(tokens: Token[]): CalculatorState {
  const displayExpression = tokens
    .map((t) => {
      if (t.type === 'function') return t.value + '(';
      return t.value;
    })
    .join('');
  return { ...initialState, tokens, displayExpression };
}

// ─── Initial state ────────────────────────────────────────────────────────────

describe('initialState', () => {
  it('has the correct shape', () => {
    expect(initialState.tokens).toEqual([]);
    expect(initialState.displayExpression).toBe('');
    expect(initialState.displayResult).toBe('0');
    expect(initialState.mode).toBe('input');
    expect(initialState.angleMode).toBe('DEG');
    expect(initialState.memory).toBe(0);
    expect(initialState.errorCode).toBeNull();
  });
});

// ─── APPEND_DIGIT ─────────────────────────────────────────────────────────────

describe('APPEND_DIGIT', () => {
  it('appends a digit to an empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_DIGIT', digit: '5' });
    expect(state.tokens).toEqual([{ type: 'number', value: '5' }]);
    expect(state.displayExpression).toBe('5');
  });

  it('extends an existing number token', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_DIGIT', digit: '3' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '123' }]);
    expect(state.displayExpression).toBe('123');
  });

  it('prevents leading zeros: "0" + "5" → "5"', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'APPEND_DIGIT', digit: '5' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '5' }]);
  });

  it('allows "0." + digit (decimal already present)', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'APPEND_DECIMAL' },
      { type: 'APPEND_DIGIT', digit: '5' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '0.5' }]);
  });

  it('starts a new expression after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '42',
      tokens: [{ type: 'number', value: '42' }],
    };
    const state = calculatorReducer(resultState, { type: 'APPEND_DIGIT', digit: '7' });
    expect(state.mode).toBe('input');
    expect(state.tokens).toEqual([{ type: 'number', value: '7' }]);
    expect(state.displayResult).toBe('0');
  });

  it('starts a new number token after an operator', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DIGIT', digit: '4' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '3' },
      { type: 'operator', value: '+' },
      { type: 'number', value: '4' },
    ]);
  });
});

// ─── APPEND_DECIMAL ───────────────────────────────────────────────────────────

describe('APPEND_DECIMAL', () => {
  it('starts "0." on empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_DECIMAL' });
    expect(state.tokens).toEqual([{ type: 'number', value: '0.' }]);
  });

  it('appends decimal to existing number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_DECIMAL' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '3.' }]);
  });

  it('ignores second decimal in same number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_DECIMAL' },
      { type: 'APPEND_DECIMAL' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '3.' }]);
  });

  it('starts "0." after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '10',
    };
    const state = calculatorReducer(resultState, { type: 'APPEND_DECIMAL' });
    expect(state.mode).toBe('input');
    expect(state.tokens).toEqual([{ type: 'number', value: '0.' }]);
  });
});

// ─── APPEND_OPERATOR ──────────────────────────────────────────────────────────

describe('APPEND_OPERATOR', () => {
  it('is a no-op on empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_OPERATOR', operator: '+' });
    expect(state).toBe(initialState);
  });

  it('appends operator after a number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_OPERATOR', operator: '+' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'operator', value: '+' },
    ]);
  });

  it('replaces the last operator if already an operator', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_OPERATOR', operator: '×' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'operator', value: '×' },
    ]);
  });

  it('uses result as first operand after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '9',
      tokens: [{ type: 'number', value: '9' }],
    };
    const state = calculatorReducer(resultState, { type: 'APPEND_OPERATOR', operator: '+' });
    expect(state.mode).toBe('input');
    expect(state.tokens).toEqual([
      { type: 'number', value: '9' },
      { type: 'operator', value: '+' },
    ]);
  });
});

// ─── APPEND_CONSTANT ──────────────────────────────────────────────────────────

describe('APPEND_CONSTANT', () => {
  it('appends π to empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_CONSTANT', name: 'π' });
    expect(state.tokens).toEqual([{ type: 'constant', value: 'π' }]);
  });

  it('inserts implicit × before π after a number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_CONSTANT', name: 'π' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '2' },
      { type: 'operator', value: '×' },
      { type: 'constant', value: 'π' },
    ]);
    expect(state.displayExpression).toBe('2×π');
  });

  it('inserts implicit × before e after close-paren', () => {
    const tokens: Token[] = [
      { type: 'paren', value: ')' },
    ];
    const state = calculatorReducer(
      stateWithTokens(tokens),
      { type: 'APPEND_CONSTANT', name: 'e' },
    );
    expect(state.tokens).toEqual([
      { type: 'paren', value: ')' },
      { type: 'operator', value: '×' },
      { type: 'constant', value: 'e' },
    ]);
  });
});

// ─── APPEND_PAREN ─────────────────────────────────────────────────────────────

describe('APPEND_PAREN', () => {
  it('appends open paren to empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_PAREN', paren: '(' });
    expect(state.tokens).toEqual([{ type: 'paren', value: '(' }]);
  });

  it('inserts implicit × before open paren after a number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_PAREN', paren: '(' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '3' },
      { type: 'operator', value: '×' },
      { type: 'paren', value: '(' },
    ]);
  });

  it('ignores close paren when no unmatched open paren', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_PAREN', paren: ')' });
    expect(state).toBe(initialState);
  });

  it('appends close paren when there is an unmatched open paren', () => {
    const state = applyActions([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_PAREN', paren: ')' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '5' },
      { type: 'paren', value: ')' },
    ]);
  });
});

// ─── APPEND_FUNCTION ──────────────────────────────────────────────────────────

describe('APPEND_FUNCTION', () => {
  it('appends function + open paren to empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_FUNCTION', name: 'sin' });
    expect(state.tokens).toEqual([
      { type: 'function', value: 'sin' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('sin(');
  });

  it('inserts implicit × before function after a number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_FUNCTION', name: 'sin' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '3' },
      { type: 'operator', value: '×' },
      { type: 'function', value: 'sin' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('3×sin(');
  });
});

// ─── APPEND_POWER ─────────────────────────────────────────────────────────────

describe('APPEND_POWER', () => {
  it('is a no-op on empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_POWER' });
    expect(state).toBe(initialState);
  });

  it('appends ^ after a number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_POWER' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '2' },
      { type: 'operator', value: '^' },
    ]);
  });

  it('replaces existing operator with ^', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_POWER' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '2' },
      { type: 'operator', value: '^' },
    ]);
  });
});

// ─── APPEND_SQUARE ────────────────────────────────────────────────────────────

describe('APPEND_SQUARE', () => {
  it('is a no-op on empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_SQUARE' });
    expect(state).toBe(initialState);
  });

  it('appends ² after a number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'APPEND_SQUARE' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '4' },
      { type: 'postfix', value: '²' },
    ]);
  });

  it('is a no-op after an operator', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_SQUARE' },
    ]);
    // Last token is operator, so ² is ignored
    expect(state.tokens).toEqual([
      { type: 'number', value: '4' },
      { type: 'operator', value: '+' },
    ]);
  });
});

// ─── APPEND_FACTORIAL ─────────────────────────────────────────────────────────

describe('APPEND_FACTORIAL', () => {
  it('is a no-op on empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'APPEND_FACTORIAL' });
    expect(state).toBe(initialState);
  });

  it('appends ! after a number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_FACTORIAL' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'postfix', value: '!' },
    ]);
  });
});

// ─── TOGGLE_SIGN ──────────────────────────────────────────────────────────────

describe('TOGGLE_SIGN', () => {
  it('is a no-op on empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'TOGGLE_SIGN' });
    expect(state).toBe(initialState);
  });

  it('negates a positive leading number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'TOGGLE_SIGN' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '-5' }]);
    expect(state.displayExpression).toBe('-5');
  });

  it('un-negates a negative leading number', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'TOGGLE_SIGN' },
      { type: 'TOGGLE_SIGN' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '5' }]);
  });

  it('toggles sign of result', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '42',
    };
    const state = calculatorReducer(resultState, { type: 'TOGGLE_SIGN' });
    expect(state.mode).toBe('input');
    expect(state.tokens).toEqual([{ type: 'number', value: '-42' }]);
  });
});

// ─── BACKSPACE ────────────────────────────────────────────────────────────────

describe('BACKSPACE', () => {
  it('is a no-op on empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'BACKSPACE' });
    expect(state).toBe(initialState);
  });

  it('removes the last token', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'BACKSPACE' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '1' }]);
  });

  it('removes function and its auto-inserted open paren together', () => {
    const state = applyActions([
      { type: 'APPEND_FUNCTION', name: 'sin' },
      { type: 'BACKSPACE' },
    ]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('restores expression in error mode (returns to input mode)', () => {
    const errorState: CalculatorState = {
      ...initialState,
      mode: 'error',
      errorCode: 'DIVISION_BY_ZERO',
      displayResult: 'Error',
      tokens: [
        { type: 'number', value: '1' },
        { type: 'operator', value: '÷' },
        { type: 'number', value: '0' },
      ],
    };
    const state = calculatorReducer(errorState, { type: 'BACKSPACE' });
    expect(state.mode).toBe('input');
    expect(state.errorCode).toBeNull();
    expect(state.displayResult).toBe('0');
    // Tokens are preserved for editing
    expect(state.tokens).toEqual(errorState.tokens);
  });
});

// ─── ALL_CLEAR ────────────────────────────────────────────────────────────────

describe('ALL_CLEAR', () => {
  it('resets to initial state (preserving memory and angleMode)', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'MEMORY_ADD' },
      { type: 'TOGGLE_ANGLE_MODE' },
      { type: 'ALL_CLEAR' },
    ]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
    expect(state.displayResult).toBe('0');
    expect(state.mode).toBe('input');
    expect(state.errorCode).toBeNull();
    // Memory and angleMode are preserved
    expect(state.memory).toBe(50);
    expect(state.angleMode).toBe('RAD');
  });

  it('clears error state', () => {
    const errorState: CalculatorState = {
      ...initialState,
      mode: 'error',
      errorCode: 'DIVISION_BY_ZERO',
      displayResult: 'Error',
    };
    const state = calculatorReducer(errorState, { type: 'ALL_CLEAR' });
    expect(state.mode).toBe('input');
    expect(state.errorCode).toBeNull();
    expect(state.displayResult).toBe('0');
  });
});

// ─── EVALUATE ─────────────────────────────────────────────────────────────────

describe('EVALUATE', () => {
  it('transitions to result mode on successful evaluation', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('4');
    expect(state.errorCode).toBeNull();
  });

  it('evaluates 3 × 4 = 12', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_OPERATOR', operator: '×' },
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('12');
  });

  it('evaluates 10 ÷ 4 = 2.5', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'APPEND_OPERATOR', operator: '÷' },
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('2.5');
  });

  it('transitions to error mode on empty expression', () => {
    const state = calculatorReducer(initialState, { type: 'EVALUATE' });
    expect(state.mode).toBe('error');
    expect(state.errorCode).toBe('EMPTY_EXPRESSION');
    expect(state.displayResult).toBe('Error');
  });

  it('transitions to error mode on division by zero', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_OPERATOR', operator: '÷' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('error');
    expect(state.errorCode).toBe('DIVISION_BY_ZERO');
    expect(state.displayResult).toBe('Error');
  });

  it('transitions to error mode on domain error (sqrt of negative)', () => {
    const state = applyActions([
      { type: 'APPEND_FUNCTION', name: 'sqrt' },
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'TOGGLE_SIGN' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('error');
    expect(state.errorCode).toBe('DOMAIN_ERROR');
    expect(state.displayResult).toBe('Error');
  });

  it('transitions to error mode on unbalanced parentheses', () => {
    const state = applyActions([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('error');
    expect(state.errorCode).toBe('UNBALANCED_PARENTHESES');
    expect(state.displayResult).toBe('Error');
  });

  it('preserves tokens in error mode (for BACKSPACE recovery)', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_OPERATOR', operator: '÷' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('error');
    expect(state.tokens).toEqual([
      { type: 'number', value: '1' },
      { type: 'operator', value: '÷' },
      { type: 'number', value: '0' },
    ]);
  });

  it('formats result with scientific notation for large numbers', () => {
    // 1e10 should use scientific notation
    const tokens: Token[] = [{ type: 'number', value: '10000000000' }];
    const state = calculatorReducer(
      stateWithTokens(tokens),
      { type: 'EVALUATE' },
    );
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('1e10');
  });

  it('formats 1/3 with 10 significant digits', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_OPERATOR', operator: '÷' },
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('0.3333333333');
  });

  it('evaluates a single number token', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '7' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('7');
  });
});

// ─── TOGGLE_ANGLE_MODE ────────────────────────────────────────────────────────

describe('TOGGLE_ANGLE_MODE', () => {
  it('toggles from DEG to RAD', () => {
    const state = calculatorReducer(initialState, { type: 'TOGGLE_ANGLE_MODE' });
    expect(state.angleMode).toBe('RAD');
  });

  it('toggles from RAD back to DEG', () => {
    const state = applyActions([
      { type: 'TOGGLE_ANGLE_MODE' },
      { type: 'TOGGLE_ANGLE_MODE' },
    ]);
    expect(state.angleMode).toBe('DEG');
  });

  it('preserves all other state fields', () => {
    const withDigit = applyActions([
      { type: 'APPEND_DIGIT', digit: '3' },
    ]);
    const state = calculatorReducer(withDigit, { type: 'TOGGLE_ANGLE_MODE' });
    expect(state.tokens).toEqual(withDigit.tokens);
    expect(state.displayExpression).toBe(withDigit.displayExpression);
    expect(state.mode).toBe(withDigit.mode);
  });

  it('affects trig evaluation: sin(90) in DEG = 1', () => {
    const degState = applyActions([
      { type: 'APPEND_FUNCTION', name: 'sin' },
      { type: 'APPEND_DIGIT', digit: '9' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'EVALUATE' },
    ]);
    expect(degState.mode).toBe('result');
    expect(degState.displayResult).toBe('1');
  });

  it('affects trig evaluation: sin(90) in RAD ≠ 1', () => {
    const radState = applyActions([
      { type: 'TOGGLE_ANGLE_MODE' },
      { type: 'APPEND_FUNCTION', name: 'sin' },
      { type: 'APPEND_DIGIT', digit: '9' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'EVALUATE' },
    ]);
    expect(radState.mode).toBe('result');
    expect(radState.displayResult).not.toBe('1');
  });
});

// ─── MEMORY_ADD ───────────────────────────────────────────────────────────────

describe('MEMORY_ADD', () => {
  it('adds displayResult to memory (initially 0)', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '5',
    };
    const state = calculatorReducer(resultState, { type: 'MEMORY_ADD' });
    expect(state.memory).toBe(5);
  });

  it('accumulates multiple M+ presses', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'EVALUATE' },
      { type: 'MEMORY_ADD' },
      { type: 'ALL_CLEAR' },
      { type: 'APPEND_DIGIT', digit: '7' },
      { type: 'EVALUATE' },
      { type: 'MEMORY_ADD' },
    ]);
    expect(state.memory).toBe(10);
  });

  it('adds 0 when displayResult is "0"', () => {
    const state = calculatorReducer(initialState, { type: 'MEMORY_ADD' });
    expect(state.memory).toBe(0);
  });

  it('does not change other state fields', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '5',
    };
    const state = calculatorReducer(resultState, { type: 'MEMORY_ADD' });
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('5');
    expect(state.tokens).toEqual(resultState.tokens);
  });
});

// ─── MEMORY_SUBTRACT ──────────────────────────────────────────────────────────

describe('MEMORY_SUBTRACT', () => {
  it('subtracts displayResult from memory', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'EVALUATE' },
      { type: 'MEMORY_ADD' },
      { type: 'ALL_CLEAR' },
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'EVALUATE' },
      { type: 'MEMORY_SUBTRACT' },
    ]);
    expect(state.memory).toBe(7);
  });

  it('subtracts from zero memory (goes negative)', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '5',
    };
    const state = calculatorReducer(resultState, { type: 'MEMORY_SUBTRACT' });
    expect(state.memory).toBe(-5);
  });
});

// ─── MEMORY_RECALL ────────────────────────────────────────────────────────────

describe('MEMORY_RECALL', () => {
  it('inserts memory value as a number token in input mode', () => {
    const stateWithMemory: CalculatorState = {
      ...initialState,
      memory: 42,
    };
    const state = calculatorReducer(stateWithMemory, { type: 'MEMORY_RECALL' });
    expect(state.tokens).toEqual([{ type: 'number', value: '42' }]);
    expect(state.displayExpression).toBe('42');
  });

  it('inserts implicit × before memory value after a number', () => {
    const stateWithMemory: CalculatorState = {
      ...stateWithTokens([{ type: 'number', value: '2' }]),
      memory: 5,
    };
    const state = calculatorReducer(stateWithMemory, { type: 'MEMORY_RECALL' });
    expect(state.tokens).toEqual([
      { type: 'number', value: '2' },
      { type: 'operator', value: '×' },
      { type: 'number', value: '5' },
    ]);
  });

  it('starts new expression with memory value in result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '10',
      memory: 7,
    };
    const state = calculatorReducer(resultState, { type: 'MEMORY_RECALL' });
    expect(state.mode).toBe('input');
    expect(state.tokens).toEqual([{ type: 'number', value: '7' }]);
  });

  it('recalls 0 when memory is empty', () => {
    const state = calculatorReducer(initialState, { type: 'MEMORY_RECALL' });
    expect(state.tokens).toEqual([{ type: 'number', value: '0' }]);
  });

  it('full round-trip: M+, MR, evaluate', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'EVALUATE' },
      { type: 'MEMORY_ADD' },
      { type: 'ALL_CLEAR' },
      { type: 'MEMORY_RECALL' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('5');
  });
});

// ─── MEMORY_CLEAR ─────────────────────────────────────────────────────────────

describe('MEMORY_CLEAR', () => {
  it('resets memory to 0', () => {
    const stateWithMemory: CalculatorState = {
      ...initialState,
      memory: 99,
    };
    const state = calculatorReducer(stateWithMemory, { type: 'MEMORY_CLEAR' });
    expect(state.memory).toBe(0);
  });

  it('does not affect other state fields', () => {
    const stateWithMemory: CalculatorState = {
      ...stateWithTokens([{ type: 'number', value: '3' }]),
      memory: 99,
    };
    const state = calculatorReducer(stateWithMemory, { type: 'MEMORY_CLEAR' });
    expect(state.tokens).toEqual(stateWithMemory.tokens);
    expect(state.displayExpression).toBe(stateWithMemory.displayExpression);
    expect(state.mode).toBe('input');
  });

  it('is idempotent when memory is already 0', () => {
    const state = calculatorReducer(initialState, { type: 'MEMORY_CLEAR' });
    expect(state.memory).toBe(0);
  });
});

// ─── Error mode action guard ──────────────────────────────────────────────────

describe('Error mode action guard', () => {
  const errorState: CalculatorState = {
    ...initialState,
    mode: 'error',
    errorCode: 'DIVISION_BY_ZERO',
    displayResult: 'Error',
    tokens: [
      { type: 'number', value: '1' },
      { type: 'operator', value: '÷' },
      { type: 'number', value: '0' },
    ],
  };

  it('APPEND_DIGIT is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_DIGIT', digit: '5' });
    expect(state).toBe(errorState);
  });

  it('APPEND_DECIMAL is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_DECIMAL' });
    expect(state).toBe(errorState);
  });

  it('APPEND_OPERATOR is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_OPERATOR', operator: '+' });
    expect(state).toBe(errorState);
  });

  it('APPEND_FUNCTION is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_FUNCTION', name: 'sin' });
    expect(state).toBe(errorState);
  });

  it('APPEND_CONSTANT is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_CONSTANT', name: 'π' });
    expect(state).toBe(errorState);
  });

  it('APPEND_PAREN is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_PAREN', paren: '(' });
    expect(state).toBe(errorState);
  });

  it('APPEND_POWER is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_POWER' });
    expect(state).toBe(errorState);
  });

  it('APPEND_SQUARE is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_SQUARE' });
    expect(state).toBe(errorState);
  });

  it('APPEND_FACTORIAL is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_FACTORIAL' });
    expect(state).toBe(errorState);
  });

  it('TOGGLE_SIGN is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'TOGGLE_SIGN' });
    expect(state).toBe(errorState);
  });

  it('EVALUATE is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'EVALUATE' });
    expect(state).toBe(errorState);
  });

  it('TOGGLE_ANGLE_MODE is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'TOGGLE_ANGLE_MODE' });
    expect(state).toBe(errorState);
  });

  it('MEMORY_ADD is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'MEMORY_ADD' });
    expect(state).toBe(errorState);
  });

  it('MEMORY_SUBTRACT is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'MEMORY_SUBTRACT' });
    expect(state).toBe(errorState);
  });

  it('MEMORY_RECALL is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'MEMORY_RECALL' });
    expect(state).toBe(errorState);
  });

  it('MEMORY_CLEAR is a no-op in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'MEMORY_CLEAR' });
    expect(state).toBe(errorState);
  });

  it('ALL_CLEAR is allowed in error mode and resets state', () => {
    const state = calculatorReducer(errorState, { type: 'ALL_CLEAR' });
    expect(state.mode).toBe('input');
    expect(state.errorCode).toBeNull();
    expect(state.tokens).toEqual([]);
  });

  it('BACKSPACE is allowed in error mode and restores input mode', () => {
    const state = calculatorReducer(errorState, { type: 'BACKSPACE' });
    expect(state.mode).toBe('input');
    expect(state.errorCode).toBeNull();
    expect(state.tokens).toEqual(errorState.tokens);
  });
});

// ─── Integration: chained operations ─────────────────────────────────────────

describe('Integration: chained operations', () => {
  it('evaluates, then uses result as operand for next expression', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '6' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'EVALUATE' },
      // Result is 10; now multiply by 3
      { type: 'APPEND_OPERATOR', operator: '×' },
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('30');
  });

  it('memory round-trip: store, clear expression, recall, evaluate', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '8' },
      { type: 'EVALUATE' },
      { type: 'MEMORY_ADD' },
      { type: 'ALL_CLEAR' },
      { type: 'MEMORY_RECALL' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('10');
  });

  it('error recovery via BACKSPACE then re-evaluate', () => {
    const state = applyActions([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_OPERATOR', operator: '÷' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'EVALUATE' },
      // Now in error mode; BACKSPACE restores input mode
      { type: 'BACKSPACE' },
      // Edit: replace 0 with 2
      { type: 'BACKSPACE' }, // removes '0' token
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('0.5');
  });

  it('angle mode affects sin evaluation', () => {
    // sin(π/2) in RAD = 1
    const state = applyActions([
      { type: 'TOGGLE_ANGLE_MODE' }, // switch to RAD
      { type: 'APPEND_FUNCTION', name: 'sin' },
      { type: 'APPEND_CONSTANT', name: 'π' },
      { type: 'APPEND_OPERATOR', operator: '÷' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'EVALUATE' },
    ]);
    expect(state.mode).toBe('result');
    expect(state.displayResult).toBe('1');
  });
});