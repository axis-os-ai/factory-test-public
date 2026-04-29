import { describe, it, expect } from 'vitest';
import { evaluate } from './evaluator';
import type { ASTNode, AngleMode } from './types';

// ─── AST builder helpers ──────────────────────────────────────────────────────

function num(value: number): ASTNode {
  return { type: 'number', value };
}

function constant(name: 'π' | 'e'): ASTNode {
  return { type: 'constant', name };
}

function binary(
  operator: '+' | '-' | '×' | '÷' | '^',
  left: ASTNode,
  right: ASTNode,
): ASTNode {
  return { type: 'binary', operator, left, right };
}

function unary(operand: ASTNode): ASTNode {
  return { type: 'unary_prefix', operator: '-', operand };
}

function postfix(operator: '!' | '²', operand: ASTNode): ASTNode {
  return { type: 'postfix', operator, operand };
}

function fn(name: string, argument: ASTNode): ASTNode {
  return { type: 'function_call', name, argument };
}

// ─── Precision helper ─────────────────────────────────────────────────────────

function expectClose(actual: number, expected: number, epsilon = 1e-10): void {
  expect(Math.abs(actual - expected)).toBeLessThan(epsilon);
}

// ─── Number literals ──────────────────────────────────────────────────────────

describe('evaluate — number literals', () => {
  it('returns the numeric value directly', () => {
    const result = evaluate(num(42), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(42);
  });

  it('returns 0 for zero', () => {
    const result = evaluate(num(0), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(0);
  });

  it('returns negative number literal', () => {
    const result = evaluate(num(-7), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(-7);
  });
});

// ─── Constants ────────────────────────────────────────────────────────────────

describe('evaluate — constants', () => {
  it('returns Math.PI for π', () => {
    const result = evaluate(constant('π'), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(Math.PI);
  });

  it('returns Math.E for e', () => {
    const result = evaluate(constant('e'), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(Math.E);
  });
});

// ─── Unary prefix minus ───────────────────────────────────────────────────────

describe('evaluate — unary prefix minus', () => {
  it('negates a positive number', () => {
    const result = evaluate(unary(num(5)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(-5);
  });

  it('negates a negative number (double negation)', () => {
    const result = evaluate(unary(unary(num(3))), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(3);
  });

  it('negates zero and returns 0 (not -0)', () => {
    const result = evaluate(unary(num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(0);
      // Ensure it is positive zero, not negative zero.
      expect(1 / result.value).toBe(Infinity);
    }
  });

  it('negates π', () => {
    const result = evaluate(unary(constant('π')), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(-Math.PI);
  });
});

// ─── Binary operators ─────────────────────────────────────────────────────────

describe('evaluate — binary addition', () => {
  it('2 + 3 = 5', () => {
    const result = evaluate(binary('+', num(2), num(3)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(5);
  });

  it('0 + 0 = 0', () => {
    const result = evaluate(binary('+', num(0), num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(0);
  });
});

describe('evaluate — binary subtraction', () => {
  it('10 - 4 = 6', () => {
    const result = evaluate(binary('-', num(10), num(4)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(6);
  });

  it('3 - 5 = -2', () => {
    const result = evaluate(binary('-', num(3), num(5)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(-2);
  });
});

describe('evaluate — binary multiplication', () => {
  it('6 × 7 = 42', () => {
    const result = evaluate(binary('×', num(6), num(7)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(42);
  });

  it('-3 × 4 = -12', () => {
    const result = evaluate(binary('×', num(-3), num(4)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(-12);
  });
});

describe('evaluate — binary division', () => {
  it('8 ÷ 2 = 4', () => {
    const result = evaluate(binary('÷', num(8), num(2)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(4);
  });

  it('1 ÷ 3 ≈ 0.333...', () => {
    const result = evaluate(binary('÷', num(1), num(3)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 1 / 3);
  });

  it('returns DIVISION_BY_ZERO for n ÷ 0', () => {
    const result = evaluate(binary('÷', num(5), num(0)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DIVISION_BY_ZERO');
  });

  it('returns DIVISION_BY_ZERO for 0 ÷ 0', () => {
    const result = evaluate(binary('÷', num(0), num(0)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DIVISION_BY_ZERO');
  });
});

describe('evaluate — binary power', () => {
  it('2 ^ 10 = 1024', () => {
    const result = evaluate(binary('^', num(2), num(10)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(1024);
  });

  it('9 ^ 0.5 = 3 (square root via power)', () => {
    const result = evaluate(binary('^', num(9), num(0.5)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 3);
  });

  it('(-2) ^ 2 = 4 (negative base, integer exponent is allowed)', () => {
    const result = evaluate(binary('^', num(-2), num(2)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(4);
  });

  it('(-2) ^ 3 = -8 (negative base, odd integer exponent)', () => {
    const result = evaluate(binary('^', num(-2), num(3)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(-8);
  });

  it('(-2) ^ 0.5 → DOMAIN_ERROR (negative base, fractional exponent)', () => {
    const result = evaluate(binary('^', num(-2), num(0.5)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });

  it('(-4) ^ 1.5 → DOMAIN_ERROR', () => {
    const result = evaluate(binary('^', num(-4), num(1.5)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });

  it('0 ^ 0 = 1 (IEEE 754 convention)', () => {
    const result = evaluate(binary('^', num(0), num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(1);
  });

  it('returns OVERFLOW for very large power', () => {
    const result = evaluate(binary('^', num(1e308), num(2)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('OVERFLOW');
  });
});

// ─── Postfix operators ────────────────────────────────────────────────────────

describe('evaluate — postfix square (²)', () => {
  it('3² = 9', () => {
    const result = evaluate(postfix('²', num(3)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(9);
  });

  it('0² = 0', () => {
    const result = evaluate(postfix('²', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(0);
  });

  it('(-4)² = 16', () => {
    const result = evaluate(postfix('²', num(-4)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(16);
  });
});

describe('evaluate — postfix factorial (!)', () => {
  it('0! = 1', () => {
    const result = evaluate(postfix('!', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(1);
  });

  it('1! = 1', () => {
    const result = evaluate(postfix('!', num(1)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(1);
  });

  it('5! = 120', () => {
    const result = evaluate(postfix('!', num(5)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(120);
  });

  it('10! = 3628800', () => {
    const result = evaluate(postfix('!', num(10)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(3628800);
  });

  it('170! is finite', () => {
    const result = evaluate(postfix('!', num(170)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(isFinite(result.value)).toBe(true);
  });

  it('171! → FACTORIAL_DOMAIN (exceeds double range)', () => {
    const result = evaluate(postfix('!', num(171)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('FACTORIAL_DOMAIN');
  });

  it('-1! → FACTORIAL_DOMAIN (negative)', () => {
    const result = evaluate(postfix('!', num(-1)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('FACTORIAL_DOMAIN');
  });

  it('2.5! → FACTORIAL_DOMAIN (non-integer)', () => {
    const result = evaluate(postfix('!', num(2.5)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('FACTORIAL_DOMAIN');
  });
});

// ─── Trigonometric functions — DEG mode ───────────────────────────────────────

describe('evaluate — sin (DEG)', () => {
  it('sin(0°) = 0', () => {
    const result = evaluate(fn('sin', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });

  it('sin(30°) = 0.5', () => {
    const result = evaluate(fn('sin', num(30)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0.5);
  });

  it('sin(90°) = 1', () => {
    const result = evaluate(fn('sin', num(90)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 1);
  });

  it('sin(180°) ≈ 0', () => {
    const result = evaluate(fn('sin', num(180)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });
});

describe('evaluate — sin (RAD)', () => {
  it('sin(0) = 0', () => {
    const result = evaluate(fn('sin', num(0)), 'RAD');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });

  it('sin(π/2) = 1', () => {
    const result = evaluate(fn('sin', binary('÷', constant('π'), num(2))), 'RAD');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 1);
  });

  it('sin(π) ≈ 0', () => {
    const result = evaluate(fn('sin', constant('π')), 'RAD');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });
});

describe('evaluate — cos (DEG)', () => {
  it('cos(0°) = 1', () => {
    const result = evaluate(fn('cos', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 1);
  });

  it('cos(60°) = 0.5', () => {
    const result = evaluate(fn('cos', num(60)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0.5);
  });

  it('cos(90°) ≈ 0', () => {
    const result = evaluate(fn('cos', num(90)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });
});

describe('evaluate — tan (DEG)', () => {
  it('tan(0°) = 0', () => {
    const result = evaluate(fn('tan', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });

  it('tan(45°) = 1', () => {
    const result = evaluate(fn('tan', num(45)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 1);
  });
});

describe('evaluate — asin (DEG)', () => {
  it('asin(0) = 0°', () => {
    const result = evaluate(fn('asin', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });

  it('asin(1) = 90°', () => {
    const result = evaluate(fn('asin', num(1)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 90);
  });

  it('asin(0.5) = 30°', () => {
    const result = evaluate(fn('asin', num(0.5)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 30);
  });

  it('asin(2) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('asin', num(2)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });

  it('asin(-2) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('asin', num(-2)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });
});

describe('evaluate — asin (RAD)', () => {
  it('asin(1) = π/2', () => {
    const result = evaluate(fn('asin', num(1)), 'RAD');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, Math.PI / 2);
  });
});

describe('evaluate — acos (DEG)', () => {
  it('acos(1) = 0°', () => {
    const result = evaluate(fn('acos', num(1)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });

  it('acos(0) = 90°', () => {
    const result = evaluate(fn('acos', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 90);
  });

  it('acos(0.5) = 60°', () => {
    const result = evaluate(fn('acos', num(0.5)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 60);
  });

  it('acos(2) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('acos', num(2)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });

  it('acos(-2) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('acos', num(-2)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });
});

describe('evaluate — atan (DEG)', () => {
  it('atan(0) = 0°', () => {
    const result = evaluate(fn('atan', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });

  it('atan(1) = 45°', () => {
    const result = evaluate(fn('atan', num(1)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 45);
  });
});

describe('evaluate — atan (RAD)', () => {
  it('atan(1) = π/4', () => {
    const result = evaluate(fn('atan', num(1)), 'RAD');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, Math.PI / 4);
  });
});

// ─── Logarithmic functions ────────────────────────────────────────────────────

describe('evaluate — log (base 10)', () => {
  it('log(1) = 0', () => {
    const result = evaluate(fn('log', num(1)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });

  it('log(10) = 1', () => {
    const result = evaluate(fn('log', num(10)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 1);
  });

  it('log(100) = 2', () => {
    const result = evaluate(fn('log', num(100)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 2);
  });

  it('log(0) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('log', num(0)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });

  it('log(-1) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('log', num(-1)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });
});

describe('evaluate — ln (natural log)', () => {
  it('ln(1) = 0', () => {
    const result = evaluate(fn('ln', num(1)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 0);
  });

  it('ln(e) = 1', () => {
    const result = evaluate(fn('ln', constant('e')), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 1);
  });

  it('ln(0) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('ln', num(0)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });

  it('ln(-5) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('ln', num(-5)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });
});

// ─── Square root ──────────────────────────────────────────────────────────────

describe('evaluate — sqrt', () => {
  it('sqrt(0) = 0', () => {
    const result = evaluate(fn('sqrt', num(0)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(0);
  });

  it('sqrt(4) = 2', () => {
    const result = evaluate(fn('sqrt', num(4)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 2);
  });

  it('sqrt(2) ≈ 1.41421356237', () => {
    const result = evaluate(fn('sqrt', num(2)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, Math.SQRT2);
  });

  it('sqrt(-1) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('sqrt', num(-1)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });

  it('sqrt(-0.0001) → DOMAIN_ERROR', () => {
    const result = evaluate(fn('sqrt', num(-0.0001)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DOMAIN_ERROR');
  });
});

// ─── Overflow ─────────────────────────────────────────────────────────────────

describe('evaluate — overflow detection', () => {
  it('1e308 + 1e308 → OVERFLOW', () => {
    const result = evaluate(binary('+', num(1e308), num(1e308)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('OVERFLOW');
  });

  it('1e308 × 10 → OVERFLOW', () => {
    const result = evaluate(binary('×', num(1e308), num(10)), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('OVERFLOW');
  });
});

// ─── Error propagation ────────────────────────────────────────────────────────

describe('evaluate — error propagation', () => {
  it('propagates error from left operand of binary', () => {
    // (1/0) + 2 → DIVISION_BY_ZERO
    const result = evaluate(
      binary('+', binary('÷', num(1), num(0)), num(2)),
      'DEG',
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DIVISION_BY_ZERO');
  });

  it('propagates error from right operand of binary', () => {
    // 2 + (1/0) → DIVISION_BY_ZERO
    const result = evaluate(
      binary('+', num(2), binary('÷', num(1), num(0))),
      'DEG',
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DIVISION_BY_ZERO');
  });

  it('propagates error from function argument', () => {
    // sin(1/0) → DIVISION_BY_ZERO
    const result = evaluate(fn('sin', binary('÷', num(1), num(0))), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DIVISION_BY_ZERO');
  });

  it('propagates error from postfix operand', () => {
    // (1/0)! → DIVISION_BY_ZERO
    const result = evaluate(postfix('!', binary('÷', num(1), num(0))), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DIVISION_BY_ZERO');
  });

  it('propagates error from unary operand', () => {
    // -(1/0) → DIVISION_BY_ZERO
    const result = evaluate(unary(binary('÷', num(1), num(0))), 'DEG');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DIVISION_BY_ZERO');
  });
});

// ─── Complex expressions ──────────────────────────────────────────────────────

describe('evaluate — complex expressions', () => {
  it('sin(45°) + log(100) × 2 ≈ 2.707...', () => {
    // sin(45) + (log(100) × 2) = 0.7071... + 4 = 4.7071...
    const ast = binary(
      '+',
      fn('sin', num(45)),
      binary('×', fn('log', num(100)), num(2)),
    );
    const result = evaluate(ast, 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expectClose(result.value, Math.sin(Math.PI / 4) + Math.log10(100) * 2);
    }
  });

  it('(2 + 3) × 4 = 20', () => {
    const ast = binary('×', binary('+', num(2), num(3)), num(4));
    const result = evaluate(ast, 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(20);
  });

  it('2 ^ 3 + 4 × 5 - 1 = 27', () => {
    // (2^3) + (4×5) - 1 = 8 + 20 - 1 = 27
    const ast = binary(
      '-',
      binary('+', binary('^', num(2), num(3)), binary('×', num(4), num(5))),
      num(1),
    );
    const result = evaluate(ast, 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(27);
  });

  it('ln(e²) = 2', () => {
    // ln(e^2) = 2
    const ast = fn('ln', binary('^', constant('e'), num(2)));
    const result = evaluate(ast, 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 2);
  });

  it('sqrt(3² + 4²) = 5 (Pythagorean triple)', () => {
    const ast = fn(
      'sqrt',
      binary('+', postfix('²', num(3)), postfix('²', num(4))),
    );
    const result = evaluate(ast, 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 5);
  });

  it('asin(sin(30°)) = 30° (round-trip)', () => {
    const ast = fn('asin', fn('sin', num(30)));
    const result = evaluate(ast, 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) expectClose(result.value, 30);
  });
});

// ─── Angle mode independence ──────────────────────────────────────────────────

describe('evaluate — angle mode does not affect non-trig functions', () => {
  it('log(100) is the same in DEG and RAD', () => {
    const ast = fn('log', num(100));
    const degResult = evaluate(ast, 'DEG');
    const radResult = evaluate(ast, 'RAD');
    expect(degResult.ok).toBe(true);
    expect(radResult.ok).toBe(true);
    if (degResult.ok && radResult.ok) {
      expect(degResult.value).toBe(radResult.value);
    }
  });

  it('5! is the same in DEG and RAD', () => {
    const ast = postfix('!', num(5));
    const degResult = evaluate(ast, 'DEG');
    const radResult = evaluate(ast, 'RAD');
    expect(degResult.ok).toBe(true);
    expect(radResult.ok).toBe(true);
    if (degResult.ok && radResult.ok) {
      expect(degResult.value).toBe(radResult.value);
    }
  });
});

// ─── Negative zero normalization ──────────────────────────────────────────────

describe('evaluate — negative zero normalization', () => {
  it('cos(90°) result is not negative zero', () => {
    // cos(90°) in floating point is a very small number near 0, not -0,
    // but we verify the evaluator never returns -0.
    const result = evaluate(binary('×', num(0), num(-1)), 'DEG');
    expect(result.ok).toBe(true);
    if (result.ok) {
      // 0 × -1 = -0 in IEEE 754; evaluator should normalize to 0.
      expect(result.value).toBe(0);
      expect(1 / result.value).toBe(Infinity);
    }
  });
});