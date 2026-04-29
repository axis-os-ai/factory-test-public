import { describe, it, expect } from 'vitest';
import { calculatorReducer, initialState } from './reducer';
import type { CalculatorState, CalculatorAction } from './types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Dispatch a sequence of actions from initialState and return the final state. */
function dispatch(actions: CalculatorAction[]): CalculatorState {
  return actions.reduce(
    (state, action) => calculatorReducer(state, action),
    initialState,
  );
}

// ─── APPEND_DIGIT ─────────────────────────────────────────────────────────────

describe('APPEND_DIGIT', () => {
  it('appends a digit to an empty expression', () => {
    const state = dispatch([{ type: 'APPEND_DIGIT', digit: '5' }]);
    expect(state.tokens).toEqual([{ type: 'number', value: '5' }]);
    expect(state.displayExpression).toBe('5');
    expect(state.mode).toBe('input');
  });

  it('extends an existing number token', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_DIGIT', digit: '3' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '123' }]);
    expect(state.displayExpression).toBe('123');
  });

  it('starts a new number token after an operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DIGIT', digit: '7' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '4' },
      { type: 'operator', value: '+' },
      { type: 'number', value: '7' },
    ]);
    expect(state.displayExpression).toBe('4+7');
  });

  it('replaces a lone "0" with the new digit (no leading zeros)', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'APPEND_DIGIT', digit: '5' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '5' }]);
    expect(state.displayExpression).toBe('5');
  });

  it('allows "0" to be followed by "." (decimal case handled separately)', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'APPEND_DECIMAL' },
      { type: 'APPEND_DIGIT', digit: '5' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '0.5' }]);
    expect(state.displayExpression).toBe('0.5');
  });

  it('starts a fresh expression after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '42',
      tokens: [{ type: 'number', value: '42' }],
    };
    const state = calculatorReducer(resultState, { type: 'APPEND_DIGIT', digit: '9' });
    expect(state.tokens).toEqual([{ type: 'number', value: '9' }]);
    expect(state.mode).toBe('input');
    expect(state.displayResult).toBe('0');
  });
});

// ─── APPEND_DECIMAL ───────────────────────────────────────────────────────────

describe('APPEND_DECIMAL', () => {
  it('starts "0." when expression is empty', () => {
    const state = dispatch([{ type: 'APPEND_DECIMAL' }]);
    expect(state.tokens).toEqual([{ type: 'number', value: '0.' }]);
    expect(state.displayExpression).toBe('0.');
  });

  it('appends decimal to an existing number token', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_DECIMAL' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '3.' }]);
    expect(state.displayExpression).toBe('3.');
  });

  it('ignores a second decimal within the same number token', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_DECIMAL' },
      { type: 'APPEND_DECIMAL' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '3.' }]);
  });

  it('allows a decimal in a new number token after an operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DECIMAL' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '1' },
      { type: 'operator', value: '+' },
      { type: 'number', value: '0.' },
    ]);
    expect(state.displayExpression).toBe('1+0.');
  });

  it('starts "0." after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '10',
    };
    const state = calculatorReducer(resultState, { type: 'APPEND_DECIMAL' });
    expect(state.tokens).toEqual([{ type: 'number', value: '0.' }]);
    expect(state.mode).toBe('input');
  });
});

// ─── APPEND_OPERATOR ──────────────────────────────────────────────────────────

describe('APPEND_OPERATOR', () => {
  it('appends an operator after a number', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_OPERATOR', operator: '×' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'operator', value: '×' },
    ]);
    expect(state.displayExpression).toBe('5×');
  });

  it('replaces the last operator when operator follows operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_OPERATOR', operator: '÷' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'operator', value: '÷' },
    ]);
    expect(state.displayExpression).toBe('5÷');
  });

  it('is a no-op on an empty expression', () => {
    const state = dispatch([{ type: 'APPEND_OPERATOR', operator: '+' }]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('uses the result as the first operand after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '7',
    };
    const state = calculatorReducer(resultState, {
      type: 'APPEND_OPERATOR',
      operator: '-',
    });
    expect(state.tokens).toEqual([
      { type: 'number', value: '7' },
      { type: 'operator', value: '-' },
    ]);
    expect(state.mode).toBe('input');
    expect(state.displayExpression).toBe('7-');
  });

  it('appends operator after a close paren', () => {
    const state = dispatch([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'APPEND_OPERATOR', operator: '+' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '2' },
      { type: 'paren', value: ')' },
      { type: 'operator', value: '+' },
    ]);
    expect(state.displayExpression).toBe('(2)+');
  });
});

// ─── APPEND_CONSTANT ──────────────────────────────────────────────────────────

describe('APPEND_CONSTANT', () => {
  it('appends π to an empty expression', () => {
    const state = dispatch([{ type: 'APPEND_CONSTANT', name: 'π' }]);
    expect(state.tokens).toEqual([{ type: 'constant', value: 'π' }]);
    expect(state.displayExpression).toBe('π');
  });

  it('inserts implicit × before π after a digit', () => {
    const state = dispatch([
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

  it('inserts implicit × before e after a constant', () => {
    const state = dispatch([
      { type: 'APPEND_CONSTANT', name: 'π' },
      { type: 'APPEND_CONSTANT', name: 'e' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'constant', value: 'π' },
      { type: 'operator', value: '×' },
      { type: 'constant', value: 'e' },
    ]);
    expect(state.displayExpression).toBe('π×e');
  });

  it('inserts implicit × before π after a close paren', () => {
    const state = dispatch([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'APPEND_CONSTANT', name: 'π' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '1' },
      { type: 'paren', value: ')' },
      { type: 'operator', value: '×' },
      { type: 'constant', value: 'π' },
    ]);
    expect(state.displayExpression).toBe('(1)×π');
  });

  it('does NOT insert implicit × after an operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_CONSTANT', name: 'e' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '3' },
      { type: 'operator', value: '+' },
      { type: 'constant', value: 'e' },
    ]);
    expect(state.displayExpression).toBe('3+e');
  });

  it('starts a fresh expression after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '5',
    };
    const state = calculatorReducer(resultState, {
      type: 'APPEND_CONSTANT',
      name: 'π',
    });
    expect(state.tokens).toEqual([{ type: 'constant', value: 'π' }]);
    expect(state.mode).toBe('input');
  });
});

// ─── APPEND_PAREN ─────────────────────────────────────────────────────────────

describe('APPEND_PAREN', () => {
  it('appends an open paren to an empty expression', () => {
    const state = dispatch([{ type: 'APPEND_PAREN', paren: '(' }]);
    expect(state.tokens).toEqual([{ type: 'paren', value: '(' }]);
    expect(state.displayExpression).toBe('(');
  });

  it('ignores a close paren when there is no unmatched open paren', () => {
    const state = dispatch([{ type: 'APPEND_PAREN', paren: ')' }]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('appends a close paren when there is an unmatched open paren', () => {
    const state = dispatch([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_PAREN', paren: ')' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '3' },
      { type: 'paren', value: ')' },
    ]);
    expect(state.displayExpression).toBe('(3)');
  });

  it('inserts implicit × before open paren after a digit', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_PAREN', paren: '(' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '3' },
      { type: 'operator', value: '×' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('3×(');
  });

  it('inserts implicit × before open paren after a constant', () => {
    const state = dispatch([
      { type: 'APPEND_CONSTANT', name: 'π' },
      { type: 'APPEND_PAREN', paren: '(' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'constant', value: 'π' },
      { type: 'operator', value: '×' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('π×(');
  });

  it('inserts implicit × before open paren after a close paren', () => {
    const state = dispatch([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'APPEND_PAREN', paren: '(' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '2' },
      { type: 'paren', value: ')' },
      { type: 'operator', value: '×' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('(2)×(');
  });

  it('does NOT insert implicit × before open paren after an operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_PAREN', paren: '(' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'operator', value: '+' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('5+(');
  });

  it('starts a fresh expression with open paren after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '9',
    };
    const state = calculatorReducer(resultState, {
      type: 'APPEND_PAREN',
      paren: '(',
    });
    expect(state.tokens).toEqual([{ type: 'paren', value: '(' }]);
    expect(state.mode).toBe('input');
  });

  it('ignores close paren after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '9',
    };
    const state = calculatorReducer(resultState, {
      type: 'APPEND_PAREN',
      paren: ')',
    });
    expect(state.mode).toBe('result');
    expect(state.tokens).toEqual([]);
  });
});

// ─── displayExpression derivation ────────────────────────────────────────────

describe('displayExpression derivation', () => {
  it('renders a complex expression correctly', () => {
    // Build: 2×π+(3)
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_CONSTANT', name: 'π' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_PAREN', paren: ')' },
    ]);
    expect(state.displayExpression).toBe('2×π+(3)');
  });

  it('renders a multi-digit number correctly', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_DIGIT', digit: '0' },
      { type: 'APPEND_DIGIT', digit: '0' },
    ]);
    expect(state.displayExpression).toBe('100');
  });

  it('renders a decimal number correctly', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_DECIMAL' },
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_DIGIT', digit: '4' },
    ]);
    expect(state.displayExpression).toBe('3.14');
  });
});

// ─── Error mode guard ─────────────────────────────────────────────────────────

describe('error mode guard', () => {
  const errorState: CalculatorState = {
    ...initialState,
    mode: 'error',
    errorCode: 'DIVISION_BY_ZERO',
    tokens: [
      { type: 'number', value: '1' },
      { type: 'operator', value: '÷' },
      { type: 'number', value: '0' },
    ],
    displayExpression: '1÷0',
  };

  it('ignores APPEND_DIGIT in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_DIGIT', digit: '5' });
    expect(state).toBe(errorState);
  });

  it('ignores APPEND_DECIMAL in error mode', () => {
    const state = calculatorReducer(errorState, { type: 'APPEND_DECIMAL' });
    expect(state).toBe(errorState);
  });

  it('ignores APPEND_OPERATOR in error mode', () => {
    const state = calculatorReducer(errorState, {
      type: 'APPEND_OPERATOR',
      operator: '+',
    });
    expect(state).toBe(errorState);
  });

  it('ignores APPEND_CONSTANT in error mode', () => {
    const state = calculatorReducer(errorState, {
      type: 'APPEND_CONSTANT',
      name: 'π',
    });
    expect(state).toBe(errorState);
  });

  it('ignores APPEND_PAREN in error mode', () => {
    const state = calculatorReducer(errorState, {
      type: 'APPEND_PAREN',
      paren: '(',
    });
    expect(state).toBe(errorState);
  });
});