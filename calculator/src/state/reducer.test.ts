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

// ─── APPEND_FUNCTION ──────────────────────────────────────────────────────────

describe('APPEND_FUNCTION', () => {
  it('appends a function token and open paren to an empty expression', () => {
    const state = dispatch([{ type: 'APPEND_FUNCTION', name: 'sin' }]);
    expect(state.tokens).toEqual([
      { type: 'function', value: 'sin' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('sin(');
  });

  it('inserts implicit × before a function after a digit', () => {
    const state = dispatch([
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

  it('inserts implicit × before a function after a constant', () => {
    const state = dispatch([
      { type: 'APPEND_CONSTANT', name: 'π' },
      { type: 'APPEND_FUNCTION', name: 'cos' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'constant', value: 'π' },
      { type: 'operator', value: '×' },
      { type: 'function', value: 'cos' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('π×cos(');
  });

  it('inserts implicit × before a function after a close paren', () => {
    const state = dispatch([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'APPEND_FUNCTION', name: 'ln' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '1' },
      { type: 'paren', value: ')' },
      { type: 'operator', value: '×' },
      { type: 'function', value: 'ln' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('(1)×ln(');
  });

  it('does NOT insert implicit × before a function after an operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_FUNCTION', name: 'log' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '2' },
      { type: 'operator', value: '+' },
      { type: 'function', value: 'log' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('2+log(');
  });

  it('starts a fresh expression after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '9',
    };
    const state = calculatorReducer(resultState, {
      type: 'APPEND_FUNCTION',
      name: 'sqrt',
    });
    expect(state.tokens).toEqual([
      { type: 'function', value: 'sqrt' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.mode).toBe('input');
    expect(state.displayExpression).toBe('sqrt(');
  });

  it('inserts implicit × before a function after a postfix token', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'APPEND_SQUARE' },
      { type: 'APPEND_FUNCTION', name: 'sin' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '4' },
      { type: 'postfix', value: '²' },
      { type: 'operator', value: '×' },
      { type: 'function', value: 'sin' },
      { type: 'paren', value: '(' },
    ]);
    expect(state.displayExpression).toBe('4²×sin(');
  });
});

// ─── APPEND_POWER ─────────────────────────────────────────────────────────────

describe('APPEND_POWER', () => {
  it('appends ^ after a number', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_POWER' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '2' },
      { type: 'operator', value: '^' },
    ]);
    expect(state.displayExpression).toBe('2^');
  });

  it('replaces a trailing operator with ^ when operator follows operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_POWER' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'operator', value: '^' },
    ]);
    expect(state.displayExpression).toBe('5^');
  });

  it('is a no-op on an empty expression', () => {
    const state = dispatch([{ type: 'APPEND_POWER' }]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('uses the result as the base after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '3',
    };
    const state = calculatorReducer(resultState, { type: 'APPEND_POWER' });
    expect(state.tokens).toEqual([
      { type: 'number', value: '3' },
      { type: 'operator', value: '^' },
    ]);
    expect(state.mode).toBe('input');
    expect(state.displayExpression).toBe('3^');
  });

  it('appends ^ after a close paren', () => {
    const state = dispatch([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'APPEND_POWER' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '2' },
      { type: 'paren', value: ')' },
      { type: 'operator', value: '^' },
    ]);
    expect(state.displayExpression).toBe('(2)^');
  });
});

// ─── APPEND_SQUARE ────────────────────────────────────────────────────────────

describe('APPEND_SQUARE', () => {
  it('appends ² after a number', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_SQUARE' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'postfix', value: '²' },
    ]);
    expect(state.displayExpression).toBe('5²');
  });

  it('appends ² after a constant', () => {
    const state = dispatch([
      { type: 'APPEND_CONSTANT', name: 'π' },
      { type: 'APPEND_SQUARE' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'constant', value: 'π' },
      { type: 'postfix', value: '²' },
    ]);
    expect(state.displayExpression).toBe('π²');
  });

  it('appends ² after a close paren', () => {
    const state = dispatch([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'APPEND_SQUARE' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '3' },
      { type: 'paren', value: ')' },
      { type: 'postfix', value: '²' },
    ]);
    expect(state.displayExpression).toBe('(3)²');
  });

  it('appends ² after another postfix token (e.g. chained)', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_SQUARE' },
      { type: 'APPEND_SQUARE' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '2' },
      { type: 'postfix', value: '²' },
      { type: 'postfix', value: '²' },
    ]);
    expect(state.displayExpression).toBe('2²²');
  });

  it('is a no-op on an empty expression', () => {
    const state = dispatch([{ type: 'APPEND_SQUARE' }]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('is a no-op after an operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_SQUARE' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '3' },
      { type: 'operator', value: '+' },
    ]);
    expect(state.displayExpression).toBe('3+');
  });

  it('squares the result after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '4',
    };
    const state = calculatorReducer(resultState, { type: 'APPEND_SQUARE' });
    expect(state.tokens).toEqual([
      { type: 'number', value: '4' },
      { type: 'postfix', value: '²' },
    ]);
    expect(state.mode).toBe('input');
    expect(state.displayExpression).toBe('4²');
  });
});

// ─── APPEND_FACTORIAL ─────────────────────────────────────────────────────────

describe('APPEND_FACTORIAL', () => {
  it('appends ! after a number', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '5' },
      { type: 'APPEND_FACTORIAL' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'postfix', value: '!' },
    ]);
    expect(state.displayExpression).toBe('5!');
  });

  it('appends ! after a constant', () => {
    const state = dispatch([
      { type: 'APPEND_CONSTANT', name: 'e' },
      { type: 'APPEND_FACTORIAL' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'constant', value: 'e' },
      { type: 'postfix', value: '!' },
    ]);
    expect(state.displayExpression).toBe('e!');
  });

  it('appends ! after a close paren', () => {
    const state = dispatch([
      { type: 'APPEND_PAREN', paren: '(' },
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_PAREN', paren: ')' },
      { type: 'APPEND_FACTORIAL' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'paren', value: '(' },
      { type: 'number', value: '3' },
      { type: 'paren', value: ')' },
      { type: 'postfix', value: '!' },
    ]);
    expect(state.displayExpression).toBe('(3)!');
  });

  it('is a no-op on an empty expression', () => {
    const state = dispatch([{ type: 'APPEND_FACTORIAL' }]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('is a no-op after an operator', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_FACTORIAL' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '3' },
      { type: 'operator', value: '+' },
    ]);
    expect(state.displayExpression).toBe('3+');
  });

  it('applies factorial to the result after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '5',
    };
    const state = calculatorReducer(resultState, { type: 'APPEND_FACTORIAL' });
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'postfix', value: '!' },
    ]);
    expect(state.mode).toBe('input');
    expect(state.displayExpression).toBe('5!');
  });
});

// ─── TOGGLE_SIGN ──────────────────────────────────────────────────────────────

describe('TOGGLE_SIGN', () => {
  it('is a no-op on an empty expression', () => {
    const state = dispatch([{ type: 'TOGGLE_SIGN' }]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('negates a positive leading number token', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '7' },
      { type: 'TOGGLE_SIGN' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '-7' }]);
    expect(state.displayExpression).toBe('-7');
  });

  it('un-negates a negative leading number token', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '7' },
      { type: 'TOGGLE_SIGN' },
      { type: 'TOGGLE_SIGN' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '7' }]);
    expect(state.displayExpression).toBe('7');
  });

  it('negates a multi-digit leading number', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'TOGGLE_SIGN' },
    ]);
    expect(state.tokens).toEqual([{ type: 'number', value: '-12' }]);
    expect(state.displayExpression).toBe('-12');
  });

  it('does not affect subsequent tokens when negating the first number', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'TOGGLE_SIGN' },
    ]);
    // TOGGLE_SIGN acts on the FIRST token (leading number)
    expect(state.tokens).toEqual([
      { type: 'number', value: '-3' },
      { type: 'operator', value: '+' },
      { type: 'number', value: '4' },
    ]);
    expect(state.displayExpression).toBe('-3+4');
  });

  it('removes a leading unary minus operator', () => {
    // Manually construct a state where the first token is a '-' operator
    const stateWithLeadingMinus: CalculatorState = {
      ...initialState,
      tokens: [
        { type: 'operator', value: '-' },
        { type: 'number', value: '5' },
      ],
      displayExpression: '-5',
    };
    const state = calculatorReducer(stateWithLeadingMinus, { type: 'TOGGLE_SIGN' });
    expect(state.tokens).toEqual([{ type: 'number', value: '5' }]);
    expect(state.displayExpression).toBe('5');
  });

  it('toggles the sign of the result value after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '42',
    };
    const state = calculatorReducer(resultState, { type: 'TOGGLE_SIGN' });
    expect(state.tokens).toEqual([{ type: 'number', value: '-42' }]);
    expect(state.mode).toBe('input');
    expect(state.displayExpression).toBe('-42');
  });

  it('un-negates a negative result value after result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '-8',
    };
    const state = calculatorReducer(resultState, { type: 'TOGGLE_SIGN' });
    expect(state.tokens).toEqual([{ type: 'number', value: '8' }]);
    expect(state.mode).toBe('input');
    expect(state.displayExpression).toBe('8');
  });
});

// ─── BACKSPACE ────────────────────────────────────────────────────────────────

describe('BACKSPACE', () => {
  it('is a no-op on an empty expression', () => {
    const state = dispatch([{ type: 'BACKSPACE' }]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('removes the last token', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '4' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'BACKSPACE' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '4' },
      { type: 'operator', value: '+' },
    ]);
    expect(state.displayExpression).toBe('4+');
  });

  it('removes the last digit from a multi-digit number token', () => {
    // The number token "123" is a single token; backspace removes the whole token.
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_DIGIT', digit: '3' },
      { type: 'BACKSPACE' },
    ]);
    // The entire number token is removed (token-level backspace per ADR-001).
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
  });

  it('removes both the function token and its auto-inserted open paren together', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '2' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_FUNCTION', name: 'sin' },
      { type: 'BACKSPACE' },
    ]);
    expect(state.tokens).toEqual([
      { type: 'number', value: '2' },
      { type: 'operator', value: '+' },
    ]);
    expect(state.displayExpression).toBe('2+');
  });

  it('restores expression in error mode and transitions to input mode', () => {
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
    const state = calculatorReducer(errorState, { type: 'BACKSPACE' });
    expect(state.mode).toBe('input');
    expect(state.errorCode).toBeNull();
    // Tokens are preserved so the user can edit the expression.
    expect(state.tokens).toEqual([
      { type: 'number', value: '1' },
      { type: 'operator', value: '÷' },
      { type: 'number', value: '0' },
    ]);
    expect(state.displayExpression).toBe('1÷0');
  });

  it('transitions from result mode to input mode without removing tokens', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '10',
      tokens: [
        { type: 'number', value: '5' },
        { type: 'operator', value: '+' },
        { type: 'number', value: '5' },
      ],
      displayExpression: '5+5',
    };
    const state = calculatorReducer(resultState, { type: 'BACKSPACE' });
    expect(state.mode).toBe('input');
    expect(state.displayResult).toBe('0');
    expect(state.tokens).toEqual([
      { type: 'number', value: '5' },
      { type: 'operator', value: '+' },
      { type: 'number', value: '5' },
    ]);
  });
});

// ─── ALL_CLEAR ────────────────────────────────────────────────────────────────

describe('ALL_CLEAR', () => {
  it('resets to initial state from input mode', () => {
    const state = dispatch([
      { type: 'APPEND_DIGIT', digit: '9' },
      { type: 'APPEND_OPERATOR', operator: '+' },
      { type: 'APPEND_DIGIT', digit: '1' },
      { type: 'ALL_CLEAR' },
    ]);
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
    expect(state.displayResult).toBe('0');
    expect(state.mode).toBe('input');
    expect(state.errorCode).toBeNull();
  });

  it('resets from error mode', () => {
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
    const state = calculatorReducer(errorState, { type: 'ALL_CLEAR' });
    expect(state.tokens).toEqual([]);
    expect(state.displayExpression).toBe('');
    expect(state.mode).toBe('input');
    expect(state.errorCode).toBeNull();
  });

  it('resets from result mode', () => {
    const resultState: CalculatorState = {
      ...initialState,
      mode: 'result',
      displayResult: '42',
      tokens: [{ type: 'number', value: '42' }],
    };
    const state = calculatorReducer(resultState, { type: 'ALL_CLEAR' });
    expect(state.tokens).toEqual([]);
    expect(state.displayResult).toBe('0');
    expect(state.mode).toBe('input');
  });

  it('preserves the memory register (FR-032: AC does NOT clear memory)', () => {
    const stateWithMemory: CalculatorState = {
      ...initialState,
      memory: 99,
      tokens: [{ type: 'number', value: '5' }],
      displayExpression: '5',
    };
    const state = calculatorReducer(stateWithMemory, { type: 'ALL_CLEAR' });
    expect(state.memory).toBe(99);
  });

  it('preserves the angle mode', () => {
    const stateWithRad: CalculatorState = {
      ...initialState,
      angleMode: 'RAD',
      tokens: [{ type: 'number', value: '1' }],
    };
    const state = calculatorReducer(stateWithRad, { type: 'ALL_CLEAR' });
    expect(state.angleMode).toBe('RAD');
  });
});