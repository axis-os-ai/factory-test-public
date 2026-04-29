import type { Token, AngleMode } from '../engine/types';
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

// ─── Display helpers ──────────────────────────────────────────────────────────

/**
 * Maps a single token to its human-readable display string.
 * Function tokens include the opening parenthesis as a unit (e.g. "sin(").
 */
function tokenToString(token: Token): string {
  switch (token.type) {
    case 'number':
      return token.value;
    case 'operator':
      return token.value;
    case 'function':
      return token.value + '(';
    case 'postfix':
      return token.value;
    case 'constant':
      return token.value;
    case 'paren':
      return token.value;
  }
}

/**
 * Derives the display expression string from the full token list.
 */
function tokensToDisplay(tokens: Token[]): string {
  return tokens.map(tokenToString).join('');
}

// ─── Implicit multiplication helpers ─────────────────────────────────────────

/**
 * Returns true when the last token in the list requires an implicit × to be
 * inserted before a function, constant, or open-parenthesis.
 *
 * Implicit × is needed after:
 *   - a number token
 *   - a constant token (π, e)
 *   - a close-parenthesis token
 *   - a postfix token (!, ²)
 */
function needsImplicitMultiply(tokens: Token[]): boolean {
  if (tokens.length === 0) return false;
  const last = tokens[tokens.length - 1];
  return (
    last.type === 'number' ||
    last.type === 'constant' ||
    (last.type === 'paren' && last.value === ')') ||
    last.type === 'postfix'
  );
}

/**
 * Returns a new token list with an implicit × appended, if needed.
 */
function withImplicitMultiply(tokens: Token[]): Token[] {
  if (!needsImplicitMultiply(tokens)) return tokens;
  const multiplyToken: Token = { type: 'operator', value: '×' };
  return [...tokens, multiplyToken];
}

// ─── Reducer ──────────────────────────────────────────────────────────────────

export function calculatorReducer(
  state: CalculatorState,
  action: CalculatorAction,
): CalculatorState {
  // In error mode only ALL_CLEAR and BACKSPACE are allowed (handled in later WOs).
  // All other actions are no-ops in error mode.
  if (state.mode === 'error') {
    if (action.type !== 'ALL_CLEAR' && action.type !== 'BACKSPACE') {
      return state;
    }
  }

  switch (action.type) {
    // ── APPEND_DIGIT ────────────────────────────────────────────────────────
    case 'APPEND_DIGIT': {
      const digit = action.digit;

      // After a successful evaluation, a new digit starts a fresh expression.
      if (state.mode === 'result') {
        const newToken: Token = { type: 'number', value: digit };
        const newTokens: Token[] = [newToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
          displayResult: '0',
          mode: 'input',
          errorCode: null,
        };
      }

      const tokens = state.tokens;

      // If the last token is a number, extend it in place.
      if (tokens.length > 0 && tokens[tokens.length - 1].type === 'number') {
        const last = tokens[tokens.length - 1] as Extract<Token, { type: 'number' }>;
        // Prevent leading zeros: "0" + digit → replace with digit (unless decimal present)
        const currentValue = last.value;
        const newValue =
          currentValue === '0' ? digit : currentValue + digit;
        const updatedToken: Token = { type: 'number', value: newValue };
        const newTokens: Token[] = [...tokens.slice(0, -1), updatedToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
        };
      }

      // Otherwise start a new number token.
      const newToken: Token = { type: 'number', value: digit };
      const newTokens: Token[] = [...tokens, newToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── APPEND_DECIMAL ──────────────────────────────────────────────────────
    case 'APPEND_DECIMAL': {
      // After a result, start a new number "0."
      if (state.mode === 'result') {
        const newToken: Token = { type: 'number', value: '0.' };
        const newTokens: Token[] = [newToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
          displayResult: '0',
          mode: 'input',
          errorCode: null,
        };
      }

      const tokens = state.tokens;

      // If the last token is a number that already contains a decimal, ignore.
      if (tokens.length > 0 && tokens[tokens.length - 1].type === 'number') {
        const last = tokens[tokens.length - 1] as Extract<Token, { type: 'number' }>;
        if (last.value.includes('.')) {
          return state;
        }
        // Append decimal to the existing number token.
        const updatedToken: Token = { type: 'number', value: last.value + '.' };
        const newTokens: Token[] = [...tokens.slice(0, -1), updatedToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
        };
      }

      // No current number token — start "0."
      const newToken: Token = { type: 'number', value: '0.' };
      const newTokens: Token[] = [...tokens, newToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── APPEND_OPERATOR ─────────────────────────────────────────────────────
    case 'APPEND_OPERATOR': {
      const op = action.operator;

      // After a result, the result becomes the first operand of a new expression.
      if (state.mode === 'result') {
        // Re-tokenize the result value as a number token so the expression is
        // well-formed (e.g. "42 +" rather than starting from empty).
        const resultToken: Token = { type: 'number', value: state.displayResult };
        const opToken: Token = { type: 'operator', value: op };
        const newTokens: Token[] = [resultToken, opToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
          displayResult: '0',
          mode: 'input',
          errorCode: null,
        };
      }

      const tokens = state.tokens;

      // If the expression is empty, only allow unary minus (treat as starting "-").
      // For other operators on an empty expression, ignore.
      if (tokens.length === 0) {
        if (op === '-') {
          // Insert a unary-minus-ready number token "0" then the operator,
          // so the parser can handle it. Actually, per architecture the reducer
          // appends tokens; unary minus is handled by TOGGLE_SIGN. For now,
          // ignore operator on empty expression (consistent with physical calculators).
          return state;
        }
        return state;
      }

      // If the last token is already an operator, replace it with the new one.
      const last = tokens[tokens.length - 1];
      if (last.type === 'operator') {
        const opToken: Token = { type: 'operator', value: op };
        const newTokens: Token[] = [...tokens.slice(0, -1), opToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
        };
      }

      // Normal case: append the operator token.
      const opToken: Token = { type: 'operator', value: op };
      const newTokens: Token[] = [...tokens, opToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── APPEND_CONSTANT ─────────────────────────────────────────────────────
    case 'APPEND_CONSTANT': {
      const constToken: Token = { type: 'constant', value: action.name };

      // After a result, start a new expression (possibly "π" or "e" alone).
      if (state.mode === 'result') {
        const newTokens: Token[] = [constToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
          displayResult: '0',
          mode: 'input',
          errorCode: null,
        };
      }

      // Insert implicit × if needed, then append the constant.
      const base = withImplicitMultiply(state.tokens);
      const newTokens: Token[] = [...base, constToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── APPEND_PAREN ────────────────────────────────────────────────────────
    case 'APPEND_PAREN': {
      const paren = action.paren;

      if (state.mode === 'result') {
        if (paren === '(') {
          // Start a new expression with an open paren.
          const parenToken: Token = { type: 'paren', value: '(' };
          const newTokens: Token[] = [parenToken];
          return {
            ...state,
            tokens: newTokens,
            displayExpression: tokensToDisplay(newTokens),
            displayResult: '0',
            mode: 'input',
            errorCode: null,
          };
        }
        // Close paren after a result is a no-op (nothing to close).
        return state;
      }

      if (paren === '(') {
        // Insert implicit × before open paren if needed.
        const base = withImplicitMultiply(state.tokens);
        const parenToken: Token = { type: 'paren', value: '(' };
        const newTokens: Token[] = [...base, parenToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
        };
      }

      // Close paren: only append if there is at least one unmatched open paren.
      const openCount = state.tokens.filter(
        (t) => t.type === 'paren' && t.value === '(',
      ).length;
      const closeCount = state.tokens.filter(
        (t) => t.type === 'paren' && t.value === ')',
      ).length;

      if (openCount <= closeCount) {
        // No unmatched open paren — ignore.
        return state;
      }

      const parenToken: Token = { type: 'paren', value: ')' };
      const newTokens: Token[] = [...state.tokens, parenToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── All other actions (stubs for later WOs) ─────────────────────────────
    default:
      return state;
  }
}