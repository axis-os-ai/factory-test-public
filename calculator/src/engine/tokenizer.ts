import type { Token, TokenizeResult } from './types';

// Function names ordered longest-first so greedy prefix matching works correctly
// (e.g. "asin" must be tried before "sin").
const FUNCTION_NAMES = [
  'asin',
  'acos',
  'atan',
  'sqrt',
  'sin',
  'cos',
  'tan',
  'log',
  'ln',
] as const;

type FunctionName = (typeof FUNCTION_NAMES)[number];

function isFunctionName(s: string): s is FunctionName {
  return (FUNCTION_NAMES as readonly string[]).includes(s);
}

/**
 * Tokenizes a raw expression string into a flat list of typed tokens.
 *
 * The tokenizer is intentionally simple: it does not perform any syntactic
 * validation (that is the parser's job). It only classifies character
 * sequences into token types and rejects characters it does not recognise.
 */
export function tokenize(input: string): TokenizeResult {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    // ── Skip whitespace ────────────────────────────────────────────────────
    if (input[i] === ' ' || input[i] === '\t' || input[i] === '\n') {
      i++;
      continue;
    }

    // ── Function names (greedy, longest-first) ─────────────────────────────
    let matchedFunction = false;
    for (const name of FUNCTION_NAMES) {
      if (input.startsWith(name, i)) {
        if (!isFunctionName(name)) break; // type narrowing guard (always true)
        tokens.push({ type: 'function', value: name });
        i += name.length;
        matchedFunction = true;
        break;
      }
    }
    if (matchedFunction) continue;

    // ── Number literals (digits and decimal point) ─────────────────────────
    // A number token is one or more digits, optionally containing a single
    // decimal point anywhere within the sequence.
    if (isDigit(input[i]) || input[i] === '.') {
      const start = i;
      let hasDecimal = false;

      while (i < input.length && (isDigit(input[i]) || input[i] === '.')) {
        if (input[i] === '.') {
          if (hasDecimal) {
            // Second decimal point — stop consuming; let the parser catch it.
            break;
          }
          hasDecimal = true;
        }
        i++;
      }

      tokens.push({ type: 'number', value: input.slice(start, i) });
      continue;
    }

    // ── Single-character tokens ────────────────────────────────────────────
    const ch = input[i];

    switch (ch) {
      // Operators
      case '+':
        tokens.push({ type: 'operator', value: '+' });
        i++;
        break;
      case '-':
        tokens.push({ type: 'operator', value: '-' });
        i++;
        break;
      case '×':
        tokens.push({ type: 'operator', value: '×' });
        i++;
        break;
      case '÷':
        tokens.push({ type: 'operator', value: '÷' });
        i++;
        break;
      case '^':
        tokens.push({ type: 'operator', value: '^' });
        i++;
        break;
      // ASCII multiplication/division aliases for keyboard convenience
      case '*':
        tokens.push({ type: 'operator', value: '×' });
        i++;
        break;
      case '/':
        tokens.push({ type: 'operator', value: '÷' });
        i++;
        break;

      // Postfix operators
      case '!':
        tokens.push({ type: 'postfix', value: '!' });
        i++;
        break;
      case '²':
        tokens.push({ type: 'postfix', value: '²' });
        i++;
        break;

      // Constants
      case 'π':
        tokens.push({ type: 'constant', value: 'π' });
        i++;
        break;
      case 'e':
        tokens.push({ type: 'constant', value: 'e' });
        i++;
        break;

      // Parentheses
      case '(':
        tokens.push({ type: 'paren', value: '(' });
        i++;
        break;
      case ')':
        tokens.push({ type: 'paren', value: ')' });
        i++;
        break;

      default:
        return {
          ok: false,
          error: {
            code: 'UNEXPECTED_CHARACTER',
            message: `Unexpected character '${ch}' at position ${i}`,
          },
        };
    }
  }

  return { ok: true, tokens };
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}