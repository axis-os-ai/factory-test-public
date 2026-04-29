import type { CalculatorState, CalculatorAction } from './types';

// ─── Initial state ────────────────────────────────────────────────────────────

export const initialState: CalculatorState = {
  tokens: [],
  displayExpression: '',
  displayResult: '0',
  mode: 'input',
  angleMode: 'DEG',
  memory: 0,
  errorCode: null,
};

// ─── Reducer ──────────────────────────────────────────────────────────────────

export function calculatorReducer(
  state: CalculatorState,
  _action: CalculatorAction,
): CalculatorState {
  return state;
}