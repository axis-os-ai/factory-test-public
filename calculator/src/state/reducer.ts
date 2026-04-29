import { evaluateExpression, formatResult } from '../engine/index';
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
  // In error mode only ALL_CLEAR and BACKSPACE are allowed.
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

      // Operator on empty expression is a no-op.
      if (tokens.length === 0) {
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

      // After a result, start a new expression.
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
        // Close paren after a result is a no-op.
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

    // ── APPEND_FUNCTION ─────────────────────────────────────────────────────
    case 'APPEND_FUNCTION': {
      const funcToken: Token = { type: 'function', value: action.name };

      // After a result, start a fresh expression with the function.
      if (state.mode === 'result') {
        // A function after a result starts a new expression; no implicit ×
        // because the result is discarded (user is starting fresh).
        const openParen: Token = { type: 'paren', value: '(' };
        const newTokens: Token[] = [funcToken, openParen];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
          displayResult: '0',
          mode: 'input',
          errorCode: null,
        };
      }

      // Insert implicit × if needed (e.g. "3sin(" → "3×sin(").
      const base = withImplicitMultiply(state.tokens);
      // Append the function token; the opening paren is part of the function's
      // display string (tokenToString adds it), but we also need an actual
      // paren token so the parser sees balanced parens.
      const openParen: Token = { type: 'paren', value: '(' };
      const newTokens: Token[] = [...base, funcToken, openParen];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── APPEND_POWER ────────────────────────────────────────────────────────
    case 'APPEND_POWER': {
      // xʸ appends a '^' operator token. Behaves like APPEND_OPERATOR but
      // specifically for the power operator which is not in the operator union
      // of APPEND_OPERATOR (that covers +, -, ×, ÷ only).

      // After a result, use the result as the base.
      if (state.mode === 'result') {
        const resultToken: Token = { type: 'number', value: state.displayResult };
        const powToken: Token = { type: 'operator', value: '^' };
        const newTokens: Token[] = [resultToken, powToken];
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

      // No-op on empty expression.
      if (tokens.length === 0) return state;

      // If the last token is already an operator (including '^'), replace it.
      const last = tokens[tokens.length - 1];
      if (last.type === 'operator') {
        const powToken: Token = { type: 'operator', value: '^' };
        const newTokens: Token[] = [...tokens.slice(0, -1), powToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
        };
      }

      const powToken: Token = { type: 'operator', value: '^' };
      const newTokens: Token[] = [...tokens, powToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── APPEND_SQUARE ────────────────────────────────────────────────────────
    case 'APPEND_SQUARE': {
      // x² appends a '²' postfix token. Only valid after a number, constant,
      // close-paren, or another postfix token. Ignored otherwise.

      if (state.mode === 'result') {
        // Square the result: treat displayResult as a number token then apply ².
        const resultToken: Token = { type: 'number', value: state.displayResult };
        const squareToken: Token = { type: 'postfix', value: '²' };
        const newTokens: Token[] = [resultToken, squareToken];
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
      if (tokens.length === 0) return state;

      const last = tokens[tokens.length - 1];
      // Only append ² after something that produces a value.
      const canSquare =
        last.type === 'number' ||
        last.type === 'constant' ||
        (last.type === 'paren' && last.value === ')') ||
        last.type === 'postfix';

      if (!canSquare) return state;

      const squareToken: Token = { type: 'postfix', value: '²' };
      const newTokens: Token[] = [...tokens, squareToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── APPEND_FACTORIAL ─────────────────────────────────────────────────────
    case 'APPEND_FACTORIAL': {
      // n! appends a '!' postfix token. Only valid after a number, constant,
      // close-paren, or another postfix token. Ignored otherwise.

      if (state.mode === 'result') {
        const resultToken: Token = { type: 'number', value: state.displayResult };
        const factToken: Token = { type: 'postfix', value: '!' };
        const newTokens: Token[] = [resultToken, factToken];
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
      if (tokens.length === 0) return state;

      const last = tokens[tokens.length - 1];
      const canFactorial =
        last.type === 'number' ||
        last.type === 'constant' ||
        (last.type === 'paren' && last.value === ')') ||
        last.type === 'postfix';

      if (!canFactorial) return state;

      const factToken: Token = { type: 'postfix', value: '!' };
      const newTokens: Token[] = [...tokens, factToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── TOGGLE_SIGN ──────────────────────────────────────────────────────────
    case 'TOGGLE_SIGN': {
      // Negate the leading number token in the expression, or the result value.
      // Strategy: if the first token is a number, toggle its sign by prepending
      // or removing a '-'. If the expression starts with a unary-minus operator
      // followed by a number, remove the operator. Otherwise wrap the whole
      // expression in (0-...) is complex; instead we only handle the simple
      // leading-number case, which covers the primary use case.

      if (state.mode === 'result') {
        const val = state.displayResult;
        // Toggle the sign of the result string.
        const toggled = val.startsWith('-') ? val.slice(1) : '-' + val;
        // Represent as a number token so the user can continue editing.
        const newToken: Token = { type: 'number', value: toggled };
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
      if (tokens.length === 0) return state;

      const first = tokens[0];

      // Case 1: expression starts with a number token — toggle its sign.
      if (first.type === 'number') {
        const currentValue = first.value;
        const newValue = currentValue.startsWith('-')
          ? currentValue.slice(1)
          : '-' + currentValue;
        const updatedToken: Token = { type: 'number', value: newValue };
        const newTokens: Token[] = [updatedToken, ...tokens.slice(1)];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
        };
      }

      // Case 2: expression starts with a unary '-' operator followed by more
      // tokens — remove the leading '-' operator to un-negate.
      if (
        first.type === 'operator' &&
        first.value === '-' &&
        tokens.length > 1
      ) {
        const newTokens: Token[] = tokens.slice(1);
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
        };
      }

      // For all other cases (e.g. expression starts with a function or paren),
      // prepend a '-' operator to negate the whole expression.
      const negToken: Token = { type: 'operator', value: '-' };
      const newTokens: Token[] = [negToken, ...tokens];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── BACKSPACE ────────────────────────────────────────────────────────────
    case 'BACKSPACE': {
      // In error mode: restore the expression that caused the error (the tokens
      // are still in state) and return to input mode.
      if (state.mode === 'error') {
        return {
          ...state,
          mode: 'input',
          errorCode: null,
          displayResult: '0',
        };
      }

      // In result mode: clear the result and return to input mode with the
      // original expression intact (allows editing after seeing a result).
      if (state.mode === 'result') {
        return {
          ...state,
          mode: 'input',
          displayResult: '0',
          errorCode: null,
        };
      }

      // In input mode: remove the last token.
      const tokens = state.tokens;
      if (tokens.length === 0) return state;

      // If the last token is a function, also remove the auto-inserted open paren
      // that immediately follows it (they were inserted together in APPEND_FUNCTION).
      // The open paren is the token just before the end if the last token is a paren
      // — but actually in APPEND_FUNCTION we push [funcToken, openParen], so the
      // paren is the LAST token and the function is second-to-last.
      // So when backspacing a '(' that was auto-inserted by a function, we should
      // also remove the function token.
      const last = tokens[tokens.length - 1];
      if (
        last.type === 'paren' &&
        last.value === '(' &&
        tokens.length >= 2 &&
        tokens[tokens.length - 2].type === 'function'
      ) {
        // Remove both the open paren and the function token together.
        const newTokens = tokens.slice(0, -2);
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
        };
      }

      const newTokens = tokens.slice(0, -1);
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
      };
    }

    // ── ALL_CLEAR ────────────────────────────────────────────────────────────
    case 'ALL_CLEAR': {
      // Reset everything except memory (per FR-032: AC does NOT clear memory).
      return {
        ...initialState,
        memory: state.memory,
        angleMode: state.angleMode,
      };
    }

    // ── EVALUATE ─────────────────────────────────────────────────────────────
    case 'EVALUATE': {
      // Empty expression → error.
      if (state.tokens.length === 0) {
        return {
          ...state,
          mode: 'error',
          errorCode: 'EMPTY_EXPRESSION',
          displayResult: 'Error',
        };
      }

      const result = evaluateExpression(state.tokens, state.angleMode);

      if (!result.ok) {
        return {
          ...state,
          mode: 'error',
          errorCode: result.error.code,
          displayResult: 'Error',
        };
      }

      const formatted = formatResult(result.value);
      return {
        ...state,
        mode: 'result',
        errorCode: null,
        displayResult: formatted,
      };
    }

    // ── TOGGLE_ANGLE_MODE ─────────────────────────────────────────────────────
    case 'TOGGLE_ANGLE_MODE': {
      const newAngleMode: AngleMode = state.angleMode === 'DEG' ? 'RAD' : 'DEG';
      return {
        ...state,
        angleMode: newAngleMode,
      };
    }

    // ── MEMORY_ADD ────────────────────────────────────────────────────────────
    case 'MEMORY_ADD': {
      // Add the current numeric display value to memory.
      // In result mode, displayResult holds the formatted result.
      // In input mode, displayResult is '0' unless a prior evaluation occurred.
      // We use parseFloat which handles both integer and scientific notation strings.
      const currentValue = parseFloat(state.displayResult);
      const newMemory = state.memory + (isNaN(currentValue) ? 0 : currentValue);
      return {
        ...state,
        memory: newMemory,
      };
    }

    // ── MEMORY_SUBTRACT ───────────────────────────────────────────────────────
    case 'MEMORY_SUBTRACT': {
      const currentValue = parseFloat(state.displayResult);
      const newMemory = state.memory - (isNaN(currentValue) ? 0 : currentValue);
      return {
        ...state,
        memory: newMemory,
      };
    }

    // ── MEMORY_RECALL ─────────────────────────────────────────────────────────
    case 'MEMORY_RECALL': {
      // Insert the memory value as a number token into the current expression.
      // Uses formatResult to produce a clean string representation.
      const memStr = formatResult(state.memory);
      const memToken: Token = { type: 'number', value: memStr };

      // After a result, start a new expression with the memory value.
      if (state.mode === 'result') {
        const newTokens: Token[] = [memToken];
        return {
          ...state,
          tokens: newTokens,
          displayExpression: tokensToDisplay(newTokens),
          displayResult: '0',
          mode: 'input',
          errorCode: null,
        };
      }

      // Insert implicit × if needed (e.g. after a number or close-paren).
      const base = withImplicitMultiply(state.tokens);
      const newTokens: Token[] = [...base, memToken];
      return {
        ...state,
        tokens: newTokens,
        displayExpression: tokensToDisplay(newTokens),
        mode: 'input',
        errorCode: null,
      };
    }

    // ── MEMORY_CLEAR ──────────────────────────────────────────────────────────
    case 'MEMORY_CLEAR': {
      return {
        ...state,
        memory: 0,
      };
    }
  }
}