import { describe, it, expect } from 'vitest';
import { parse } from './parser';
import type { Token, ASTNode, BinaryNode } from './types';

// ─── Token builder helpers ────────────────────────────────────────────────────

const num = (value: string): Token => ({ type: 'number', value });
const op = (value: '+' | '-' | '×' | '÷' | '^'): Token => ({ type: 'operator', value });
const fn = (value: 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'log' | 'ln' | 'sqrt'): Token => ({
  type: 'function',
  value,
});
const postfix = (value: '!' | '²'): Token => ({ type: 'postfix', value });
const constant = (value: 'π' | 'e'): Token => ({ type: 'constant', value });
const lparen: Token = { type: 'paren', value: '(' };
const rparen: Token = { type: 'paren', value: ')' };

// ─── AST shape helpers ────────────────────────────────────────────────────────

function numNode(value: number): ASTNode {
  return { type: 'number', value };
}

function binNode(
  operator: '+' | '-' | '×' | '÷' | '^',
  left: ASTNode,
  right: ASTNode,
): ASTNode {
  return { type: 'binary', operator, left, right };
}

function unaryNode(operand: ASTNode): ASTNode {
  return { type: 'unary_prefix', operator: '-', operand };
}

function fnNode(name: string, argument: ASTNode): ASTNode {
  return { type: 'function_call', name, argument };
}

function postfixNode(operator: '!' | '²', operand: ASTNode): ASTNode {
  return { type: 'postfix', operator, operand };
}

function constNode(name: 'π' | 'e'): ASTNode {
  return { type: 'constant', name };
}

// ─── Empty expression ─────────────────────────────────────────────────────────

describe('parse — empty expression', () => {
  it('returns EMPTY_EXPRESSION for empty token list', () => {
    const result = parse([]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('EMPTY_EXPRESSION');
    }
  });
});

// ─── Single primary values ────────────────────────────────────────────────────

describe('parse — single primary values', () => {
  it('parses a single integer number', () => {
    const result = parse([num('42')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(numNode(42));
    }
  });

  it('parses a single decimal number', () => {
    const result = parse([num('3.14')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(numNode(3.14));
    }
  });

  it('parses the constant π', () => {
    const result = parse([constant('π')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(constNode('π'));
    }
  });

  it('parses the constant e', () => {
    const result = parse([constant('e')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(constNode('e'));
    }
  });
});

// ─── Unary prefix minus ───────────────────────────────────────────────────────

describe('parse — unary prefix minus', () => {
  it('parses -5 as unary_prefix node', () => {
    const result = parse([op('-'), num('5')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(unaryNode(numNode(5)));
    }
  });

  it('parses double negation --3', () => {
    const result = parse([op('-'), op('-'), num('3')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(unaryNode(unaryNode(numNode(3))));
    }
  });

  it('parses -π as unary_prefix of constant', () => {
    const result = parse([op('-'), constant('π')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(unaryNode(constNode('π')));
    }
  });
});

// ─── Binary operators ─────────────────────────────────────────────────────────

describe('parse — binary operators', () => {
  it('parses 2+3 as binary add', () => {
    const result = parse([num('2'), op('+'), num('3')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(binNode('+', numNode(2), numNode(3)));
    }
  });

  it('parses 10-4 as binary subtract', () => {
    const result = parse([num('10'), op('-'), num('4')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(binNode('-', numNode(10), numNode(4)));
    }
  });

  it('parses 6×7 as binary multiply', () => {
    const result = parse([num('6'), op('×'), num('7')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(binNode('×', numNode(6), numNode(7)));
    }
  });

  it('parses 8÷2 as binary divide', () => {
    const result = parse([num('8'), op('÷'), num('2')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(binNode('÷', numNode(8), numNode(2)));
    }
  });

  it('parses 2^10 as binary power', () => {
    const result = parse([num('2'), op('^'), num('10')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(binNode('^', numNode(2), numNode(10)));
    }
  });
});

// ─── Operator precedence ──────────────────────────────────────────────────────

describe('parse — operator precedence', () => {
  it('2+3×4: × binds tighter than +, so × is the inner (right) node', () => {
    // Expected: binary(+, 2, binary(×, 3, 4))
    const result = parse([num('2'), op('+'), num('3'), op('×'), num('4')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const ast = result.ast;
      expect(ast.type).toBe('binary');
      const bin = ast as BinaryNode;
      expect(bin.operator).toBe('+');
      expect(bin.left).toEqual(numNode(2));
      expect(bin.right).toEqual(binNode('×', numNode(3), numNode(4)));
    }
  });

  it('2×3+4: × binds tighter, so × is the inner (left) node', () => {
    // Expected: binary(+, binary(×, 2, 3), 4)
    const result = parse([num('2'), op('×'), num('3'), op('+'), num('4')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const ast = result.ast;
      expect(ast.type).toBe('binary');
      const bin = ast as BinaryNode;
      expect(bin.operator).toBe('+');
      expect(bin.left).toEqual(binNode('×', numNode(2), numNode(3)));
      expect(bin.right).toEqual(numNode(4));
    }
  });

  it('2+3×4^2: ^ binds tightest', () => {
    // Expected: binary(+, 2, binary(×, 3, binary(^, 4, 2)))
    const result = parse([
      num('2'), op('+'), num('3'), op('×'), num('4'), op('^'), num('2'),
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        binNode('+', numNode(2), binNode('×', numNode(3), binNode('^', numNode(4), numNode(2)))),
      );
    }
  });

  it('additive is left-associative: 1+2+3 → (1+2)+3', () => {
    const result = parse([num('1'), op('+'), num('2'), op('+'), num('3')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        binNode('+', binNode('+', numNode(1), numNode(2)), numNode(3)),
      );
    }
  });

  it('multiplicative is left-associative: 6÷3÷2 → (6÷3)÷2', () => {
    const result = parse([num('6'), op('÷'), num('3'), op('÷'), num('2')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        binNode('÷', binNode('÷', numNode(6), numNode(3)), numNode(2)),
      );
    }
  });

  it('power is right-associative: 2^3^4 → 2^(3^4)', () => {
    const result = parse([num('2'), op('^'), num('3'), op('^'), num('4')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        binNode('^', numNode(2), binNode('^', numNode(3), numNode(4))),
      );
    }
  });
});

// ─── Postfix operators ────────────────────────────────────────────────────────

describe('parse — postfix operators', () => {
  it('parses 5! as postfix factorial', () => {
    const result = parse([num('5'), postfix('!')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(postfixNode('!', numNode(5)));
    }
  });

  it('parses 3² as postfix square', () => {
    const result = parse([num('3'), postfix('²')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(postfixNode('²', numNode(3)));
    }
  });

  it('parses chained postfix: 3²! as (3²)!', () => {
    const result = parse([num('3'), postfix('²'), postfix('!')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        postfixNode('!', postfixNode('²', numNode(3))),
      );
    }
  });

  it('postfix binds tighter than unary: -5! → -(5!)', () => {
    // unary minus applies after postfix is resolved
    const result = parse([op('-'), num('5'), postfix('!')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(unaryNode(postfixNode('!', numNode(5))));
    }
  });
});

// ─── Prefix functions ─────────────────────────────────────────────────────────

describe('parse — prefix functions', () => {
  it('parses sin(0)', () => {
    const result = parse([fn('sin'), lparen, num('0'), rparen]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(fnNode('sin', numNode(0)));
    }
  });

  it('parses cos(π)', () => {
    const result = parse([fn('cos'), lparen, constant('π'), rparen]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(fnNode('cos', constNode('π')));
    }
  });

  it('parses ln(e)', () => {
    const result = parse([fn('ln'), lparen, constant('e'), rparen]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(fnNode('ln', constNode('e')));
    }
  });

  it('parses sqrt(9)', () => {
    const result = parse([fn('sqrt'), lparen, num('9'), rparen]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(fnNode('sqrt', numNode(9)));
    }
  });

  it('parses log(100)', () => {
    const result = parse([fn('log'), lparen, num('100'), rparen]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(fnNode('log', numNode(100)));
    }
  });

  it('parses nested function: sin(cos(0))', () => {
    const result = parse([
      fn('sin'), lparen,
        fn('cos'), lparen, num('0'), rparen,
      rparen,
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(fnNode('sin', fnNode('cos', numNode(0))));
    }
  });

  it('parses function with expression argument: sin(1+2)', () => {
    const result = parse([fn('sin'), lparen, num('1'), op('+'), num('2'), rparen]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(fnNode('sin', binNode('+', numNode(1), numNode(2))));
    }
  });
});

// ─── Parenthesized sub-expressions ───────────────────────────────────────────

describe('parse — parenthesized sub-expressions', () => {
  it('parses (2+3) as the inner binary node', () => {
    const result = parse([lparen, num('2'), op('+'), num('3'), rparen]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(binNode('+', numNode(2), numNode(3)));
    }
  });

  it('parses (2+3)×4: parens override precedence', () => {
    const result = parse([
      lparen, num('2'), op('+'), num('3'), rparen,
      op('×'), num('4'),
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        binNode('×', binNode('+', numNode(2), numNode(3)), numNode(4)),
      );
    }
  });

  it('parses nested parens: ((5))', () => {
    const result = parse([lparen, lparen, num('5'), rparen, rparen]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(numNode(5));
    }
  });
});

// ─── Complex expressions ──────────────────────────────────────────────────────

describe('parse — complex expressions', () => {
  it('parses sin(45)+log(100)×2', () => {
    // sin(45) + (log(100) × 2)
    const result = parse([
      fn('sin'), lparen, num('45'), rparen,
      op('+'),
      fn('log'), lparen, num('100'), rparen,
      op('×'), num('2'),
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        binNode(
          '+',
          fnNode('sin', numNode(45)),
          binNode('×', fnNode('log', numNode(100)), numNode(2)),
        ),
      );
    }
  });

  it('parses -sin(π÷2)', () => {
    const result = parse([
      op('-'), fn('sin'), lparen, constant('π'), op('÷'), num('2'), rparen,
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        unaryNode(fnNode('sin', binNode('÷', constNode('π'), numNode(2)))),
      );
    }
  });

  it('parses 2^3+4×5-1', () => {
    // (2^3) + (4×5) - 1  →  binary(-, binary(+, binary(^,2,3), binary(×,4,5)), 1)
    const result = parse([
      num('2'), op('^'), num('3'),
      op('+'),
      num('4'), op('×'), num('5'),
      op('-'), num('1'),
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        binNode(
          '-',
          binNode('+', binNode('^', numNode(2), numNode(3)), binNode('×', numNode(4), numNode(5))),
          numNode(1),
        ),
      );
    }
  });

  it('parses 5!+3²', () => {
    const result = parse([num('5'), postfix('!'), op('+'), num('3'), postfix('²')]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ast).toEqual(
        binNode('+', postfixNode('!', numNode(5)), postfixNode('²', numNode(3))),
      );
    }
  });
});

// ─── Error paths ──────────────────────────────────────────────────────────────

describe('parse — error paths', () => {
  it('returns UNEXPECTED_TOKEN for a lone operator', () => {
    const result = parse([op('+')]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_TOKEN');
    }
  });

  it('returns UNEXPECTED_TOKEN for operator at start (non-minus)', () => {
    const result = parse([op('×'), num('3')]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_TOKEN');
    }
  });

  it('returns UNEXPECTED_TOKEN for trailing operator: 2+', () => {
    const result = parse([num('2'), op('+')]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_TOKEN');
    }
  });

  it('returns UNBALANCED_PARENTHESES for missing close paren: (2+3', () => {
    const result = parse([lparen, num('2'), op('+'), num('3')]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNBALANCED_PARENTHESES');
    }
  });

  it('returns UNBALANCED_PARENTHESES for extra close paren: 2+3)', () => {
    const result = parse([num('2'), op('+'), num('3'), rparen]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNBALANCED_PARENTHESES');
    }
  });

  it('returns UNBALANCED_PARENTHESES for stray close paren: )', () => {
    const result = parse([rparen]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNBALANCED_PARENTHESES');
    }
  });

  it('returns UNBALANCED_PARENTHESES for function missing close paren: sin(0', () => {
    const result = parse([fn('sin'), lparen, num('0')]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNBALANCED_PARENTHESES');
    }
  });

  it('returns UNEXPECTED_TOKEN for function missing open paren: sin 0', () => {
    const result = parse([fn('sin'), num('0')]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_TOKEN');
    }
  });

  it('returns UNEXPECTED_TOKEN for two consecutive numbers: 2 3', () => {
    const result = parse([num('2'), num('3')]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_TOKEN');
    }
  });

  it('returns UNEXPECTED_TOKEN for postfix without operand: !', () => {
    const result = parse([postfix('!')]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_TOKEN');
    }
  });
});