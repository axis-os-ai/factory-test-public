import { describe, it, expect } from 'vitest';
import { tokenize } from './tokenizer';
import type { Token } from './types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function tok(input: string): Token[] {
  const result = tokenize(input);
  if (!result.ok) throw new Error(`Unexpected tokenize error: ${result.error.message}`);
  return result.tokens;
}

function num(value: string): Token {
  return { type: 'number', value };
}

function op(value: '+' | '-' | '×' | '÷' | '^'): Token {
  return { type: 'operator', value };
}

function fn(value: 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'log' | 'ln' | 'sqrt'): Token {
  return { type: 'function', value };
}

function post(value: '!' | '²'): Token {
  return { type: 'postfix', value };
}

function con(value: 'π' | 'e'): Token {
  return { type: 'constant', value };
}

function paren(value: '(' | ')'): Token {
  return { type: 'paren', value };
}

// ─── Empty input ──────────────────────────────────────────────────────────────

describe('empty input', () => {
  it('returns empty token list for empty string', () => {
    expect(tok('')).toEqual([]);
  });

  it('returns empty token list for whitespace-only string', () => {
    expect(tok('   ')).toEqual([]);
    expect(tok('\t\n')).toEqual([]);
  });
});

// ─── Number literals ──────────────────────────────────────────────────────────

describe('number literals', () => {
  it('tokenizes a single digit', () => {
    expect(tok('0')).toEqual([num('0')]);
    expect(tok('5')).toEqual([num('5')]);
    expect(tok('9')).toEqual([num('9')]);
  });

  it('tokenizes multi-digit integers', () => {
    expect(tok('42')).toEqual([num('42')]);
    expect(tok('1234567890')).toEqual([num('1234567890')]);
  });

  it('tokenizes decimal numbers', () => {
    expect(tok('3.14')).toEqual([num('3.14')]);
    expect(tok('0.5')).toEqual([num('0.5')]);
    expect(tok('100.001')).toEqual([num('100.001')]);
  });

  it('tokenizes a leading-decimal number', () => {
    // ".5" is a valid number token; the parser decides if it is valid syntax
    expect(tok('.5')).toEqual([num('.5')]);
  });

  it('stops at a second decimal point and emits two tokens', () => {
    // "1.2.3" → number("1.2") then the second "." starts a new number ".3"
    expect(tok('1.2.3')).toEqual([num('1.2'), num('.3')]);
  });
});

// ─── Operators ────────────────────────────────────────────────────────────────

describe('operators', () => {
  it('tokenizes +', () => expect(tok('+')).toEqual([op('+')]));
  it('tokenizes -', () => expect(tok('-')).toEqual([op('-')]));
  it('tokenizes ×', () => expect(tok('×')).toEqual([op('×')]));
  it('tokenizes ÷', () => expect(tok('÷')).toEqual([op('÷')]));
  it('tokenizes ^', () => expect(tok('^')).toEqual([op('^')]));

  it('maps ASCII * to ×', () => expect(tok('*')).toEqual([op('×')]));
  it('maps ASCII / to ÷', () => expect(tok('/')).toEqual([op('÷')]));
});

// ─── Functions ────────────────────────────────────────────────────────────────

describe('functions', () => {
  it('tokenizes sin', () => expect(tok('sin')).toEqual([fn('sin')]));
  it('tokenizes cos', () => expect(tok('cos')).toEqual([fn('cos')]));
  it('tokenizes tan', () => expect(tok('tan')).toEqual([fn('tan')]));
  it('tokenizes asin', () => expect(tok('asin')).toEqual([fn('asin')]));
  it('tokenizes acos', () => expect(tok('acos')).toEqual([fn('acos')]));
  it('tokenizes atan', () => expect(tok('atan')).toEqual([fn('atan')]));
  it('tokenizes log', () => expect(tok('log')).toEqual([fn('log')]));
  it('tokenizes ln', () => expect(tok('ln')).toEqual([fn('ln')]));
  it('tokenizes sqrt', () => expect(tok('sqrt')).toEqual([fn('sqrt')]));

  it('prefers asin over sin (greedy longest match)', () => {
    expect(tok('asin')).toEqual([fn('asin')]);
  });

  it('prefers acos over cos (greedy longest match)', () => {
    expect(tok('acos')).toEqual([fn('acos')]);
  });

  it('prefers atan over tan (greedy longest match)', () => {
    expect(tok('atan')).toEqual([fn('atan')]);
  });

  it('tokenizes function followed by open paren', () => {
    expect(tok('sin(')).toEqual([fn('sin'), paren('(')]);
  });

  it('tokenizes sqrt followed by open paren', () => {
    expect(tok('sqrt(')).toEqual([fn('sqrt'), paren('(')]);
  });
});

// ─── Postfix operators ────────────────────────────────────────────────────────

describe('postfix operators', () => {
  it('tokenizes !', () => expect(tok('!')).toEqual([post('!')]));
  it('tokenizes ²', () => expect(tok('²')).toEqual([post('²')]));

  it('tokenizes number followed by !', () => {
    expect(tok('5!')).toEqual([num('5'), post('!')]);
  });

  it('tokenizes number followed by ²', () => {
    expect(tok('3²')).toEqual([num('3'), post('²')]);
  });
});

// ─── Constants ────────────────────────────────────────────────────────────────

describe('constants', () => {
  it('tokenizes π', () => expect(tok('π')).toEqual([con('π')]));
  it('tokenizes e', () => expect(tok('e')).toEqual([con('e')]));

  it('tokenizes e followed by operator', () => {
    expect(tok('e+1')).toEqual([con('e'), op('+'), num('1')]);
  });

  it('tokenizes π followed by operator', () => {
    expect(tok('π×2')).toEqual([con('π'), op('×'), num('2')]);
  });
});

// ─── Parentheses ──────────────────────────────────────────────────────────────

describe('parentheses', () => {
  it('tokenizes (', () => expect(tok('(')).toEqual([paren('(')]));
  it('tokenizes )', () => expect(tok(')')).toEqual([paren(')')]));

  it('tokenizes matched parens', () => {
    expect(tok('()')).toEqual([paren('('), paren(')')]);
  });
});

// ─── Whitespace handling ──────────────────────────────────────────────────────

describe('whitespace', () => {
  it('ignores spaces between tokens', () => {
    expect(tok('1 + 2')).toEqual([num('1'), op('+'), num('2')]);
  });

  it('ignores tabs and newlines', () => {
    expect(tok('3\t×\n4')).toEqual([num('3'), op('×'), num('4')]);
  });
});

// ─── Mixed / integration expressions ─────────────────────────────────────────

describe('mixed expressions', () => {
  it('tokenizes 2+3×4', () => {
    expect(tok('2+3×4')).toEqual([num('2'), op('+'), num('3'), op('×'), num('4')]);
  });

  it('tokenizes sin(45)+log(100)×2', () => {
    expect(tok('sin(45)+log(100)×2')).toEqual([
      fn('sin'), paren('('), num('45'), paren(')'),
      op('+'),
      fn('log'), paren('('), num('100'), paren(')'),
      op('×'),
      num('2'),
    ]);
  });

  it('tokenizes asin(0.5)', () => {
    expect(tok('asin(0.5)')).toEqual([
      fn('asin'), paren('('), num('0.5'), paren(')'),
    ]);
  });

  it('tokenizes π×r²', () => {
    expect(tok('π×3²')).toEqual([con('π'), op('×'), num('3'), post('²')]);
  });

  it('tokenizes 5!+1', () => {
    expect(tok('5!+1')).toEqual([num('5'), post('!'), op('+'), num('1')]);
  });

  it('tokenizes (1+2)×(3-4)', () => {
    expect(tok('(1+2)×(3-4)')).toEqual([
      paren('('), num('1'), op('+'), num('2'), paren(')'),
      op('×'),
      paren('('), num('3'), op('-'), num('4'), paren(')'),
    ]);
  });

  it('tokenizes sqrt(2)^3', () => {
    expect(tok('sqrt(2)^3')).toEqual([
      fn('sqrt'), paren('('), num('2'), paren(')'),
      op('^'),
      num('3'),
    ]);
  });

  it('tokenizes ln(e)', () => {
    expect(tok('ln(e)')).toEqual([
      fn('ln'), paren('('), con('e'), paren(')'),
    ]);
  });

  it('tokenizes -3.14', () => {
    expect(tok('-3.14')).toEqual([op('-'), num('3.14')]);
  });

  it('tokenizes 2^(1÷3)', () => {
    expect(tok('2^(1÷3)')).toEqual([
      num('2'), op('^'),
      paren('('), num('1'), op('÷'), num('3'), paren(')'),
    ]);
  });
});

// ─── Error cases ──────────────────────────────────────────────────────────────

describe('error cases', () => {
  it('returns UNEXPECTED_CHARACTER for @', () => {
    const result = tokenize('@');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_CHARACTER');
      expect(result.error.message).toContain('@');
    }
  });

  it('returns UNEXPECTED_CHARACTER for #', () => {
    const result = tokenize('#');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_CHARACTER');
    }
  });

  it('returns UNEXPECTED_CHARACTER for unknown letter', () => {
    const result = tokenize('x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_CHARACTER');
      expect(result.error.message).toContain('x');
    }
  });

  it('returns UNEXPECTED_CHARACTER for unknown letter mid-expression', () => {
    const result = tokenize('1+x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_CHARACTER');
    }
  });

  it('includes position information in the error message', () => {
    const result = tokenize('1+@');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.message).toContain('2'); // position of '@'
    }
  });

  it('returns UNEXPECTED_CHARACTER for % symbol', () => {
    const result = tokenize('%');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_CHARACTER');
    }
  });

  it('stops at first unrecognized character and does not return partial tokens', () => {
    // "1@2" — should fail, not return [num('1')]
    const result = tokenize('1@2');
    expect(result.ok).toBe(false);
  });
});

// ─── Edge cases ───────────────────────────────────────────────────────────────

describe('edge cases', () => {
  it('tokenizes a standalone decimal point as a number token', () => {
    // The parser will reject this; the tokenizer just classifies it.
    expect(tok('.')).toEqual([num('.')]);
  });

  it('tokenizes consecutive operators', () => {
    // Syntactically invalid, but the tokenizer does not validate syntax.
    expect(tok('+-')).toEqual([op('+'), op('-')]);
  });

  it('tokenizes deeply nested parens', () => {
    expect(tok('((1))')).toEqual([
      paren('('), paren('('), num('1'), paren(')'), paren(')'),
    ]);
  });

  it('handles a long expression without error', () => {
    const input = 'sin(30)+cos(60)×tan(45)÷log(100)+ln(e)^2-sqrt(4)';
    const result = tokenize(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.tokens.length).toBeGreaterThan(0);
    }
  });

  it('tokenizes 0! correctly', () => {
    expect(tok('0!')).toEqual([num('0'), post('!')]);
  });

  it('tokenizes π+e', () => {
    expect(tok('π+e')).toEqual([con('π'), op('+'), con('e')]);
  });
});