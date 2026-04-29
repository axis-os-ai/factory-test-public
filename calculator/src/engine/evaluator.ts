import type { ASTNode, AngleMode, EvalResult, ExpressionError } from './types';

// ─── Error helpers ────────────────────────────────────────────────────────────

function err(
  code: ExpressionError['code'],
  message: string,
): EvalResult {
  return { ok: false, error: { code, message } };
}

function ok(value: number): EvalResult {
  return { ok: true, value };
}

// ─── Angle conversion ─────────────────────────────────────────────────────────

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function fromRadians(radians: number): number {
  return (radians * 180) / Math.PI;
}

// ─── Factorial ────────────────────────────────────────────────────────────────

// Precomputed table for 0! through 170! to avoid repeated multiplication.
const FACTORIAL_TABLE: number[] = (() => {
  const table: number[] = new Array(171);
  table[0] = 1;
  for (let i = 1; i <= 170; i++) {
    table[i] = table[i - 1] * i;
  }
  return table;
})();

function factorial(n: number): EvalResult {
  if (n < 0 || !Number.isInteger(n)) {
    return err(
      'FACTORIAL_DOMAIN',
      `Factorial is only defined for non-negative integers; got ${n}`,
    );
  }
  if (n > 170) {
    return err(
      'FACTORIAL_DOMAIN',
      `Factorial of ${n} exceeds IEEE 754 double-precision range (max is 170!)`,
    );
  }
  return ok(FACTORIAL_TABLE[n]);
}

// ─── Overflow guard ───────────────────────────────────────────────────────────

function guardOverflow(value: number): EvalResult {
  if (!isFinite(value)) {
    return err('OVERFLOW', `Result is ${value} (overflow)`);
  }
  // Collapse -0 to 0 at the boundary so callers never see negative zero.
  return ok(value === 0 ? 0 : value);
}

// ─── Main evaluator ───────────────────────────────────────────────────────────

export function evaluate(ast: ASTNode, angleMode: AngleMode): EvalResult {
  switch (ast.type) {
    // ── Number literal ────────────────────────────────────────────────────────
    case 'number': {
      return ok(ast.value);
    }

    // ── Constant ──────────────────────────────────────────────────────────────
    case 'constant': {
      if (ast.name === 'π') return ok(Math.PI);
      if (ast.name === 'e') return ok(Math.E);
      // TypeScript exhaustiveness: should never reach here.
      return err('UNEXPECTED_TOKEN', `Unknown constant: ${(ast as { name: string }).name}`);
    }

    // ── Unary prefix minus ────────────────────────────────────────────────────
    case 'unary_prefix': {
      const operandResult = evaluate(ast.operand, angleMode);
      if (!operandResult.ok) return operandResult;
      const negated = -operandResult.value;
      // -0 → 0
      return ok(negated === 0 ? 0 : negated);
    }

    // ── Binary operators ──────────────────────────────────────────────────────
    case 'binary': {
      const leftResult = evaluate(ast.left, angleMode);
      if (!leftResult.ok) return leftResult;

      const rightResult = evaluate(ast.right, angleMode);
      if (!rightResult.ok) return rightResult;

      const l = leftResult.value;
      const r = rightResult.value;

      switch (ast.operator) {
        case '+':
          return guardOverflow(l + r);

        case '-':
          return guardOverflow(l - r);

        case '×':
          return guardOverflow(l * r);

        case '÷': {
          if (r === 0) {
            return err('DIVISION_BY_ZERO', 'Division by zero');
          }
          return guardOverflow(l / r);
        }

        case '^': {
          // Negative base with a non-integer exponent produces a complex result,
          // which is out of scope (real numbers only).
          if (l < 0 && !Number.isInteger(r)) {
            return err(
              'DOMAIN_ERROR',
              `Cannot raise a negative base (${l}) to a non-integer exponent (${r}); result would be complex`,
            );
          }
          const result = Math.pow(l, r);
          return guardOverflow(result);
        }

        default: {
          // TypeScript exhaustiveness guard.
          const _never: never = ast.operator;
          return err('UNEXPECTED_TOKEN', `Unknown operator: ${_never}`);
        }
      }
    }

    // ── Postfix operators ─────────────────────────────────────────────────────
    case 'postfix': {
      const operandResult = evaluate(ast.operand, angleMode);
      if (!operandResult.ok) return operandResult;
      const v = operandResult.value;

      switch (ast.operator) {
        case '!':
          return factorial(v);

        case '²':
          return guardOverflow(v * v);

        default: {
          const _never: never = ast.operator;
          return err('UNEXPECTED_TOKEN', `Unknown postfix operator: ${_never}`);
        }
      }
    }

    // ── Function calls ────────────────────────────────────────────────────────
    case 'function_call': {
      const argResult = evaluate(ast.argument, angleMode);
      if (!argResult.ok) return argResult;
      const arg = argResult.value;

      switch (ast.name) {
        case 'sin': {
          const radians = angleMode === 'DEG' ? toRadians(arg) : arg;
          return guardOverflow(Math.sin(radians));
        }

        case 'cos': {
          const radians = angleMode === 'DEG' ? toRadians(arg) : arg;
          return guardOverflow(Math.cos(radians));
        }

        case 'tan': {
          const radians = angleMode === 'DEG' ? toRadians(arg) : arg;
          const result = Math.tan(radians);
          // tan(90°), tan(270°), etc. produce ±Infinity in floating point;
          // treat those as overflow rather than a domain error.
          return guardOverflow(result);
        }

        case 'asin': {
          if (arg < -1 || arg > 1) {
            return err(
              'DOMAIN_ERROR',
              `asin argument ${arg} is outside the domain [-1, 1]`,
            );
          }
          const radResult = Math.asin(arg);
          const output = angleMode === 'DEG' ? fromRadians(radResult) : radResult;
          return guardOverflow(output);
        }

        case 'acos': {
          if (arg < -1 || arg > 1) {
            return err(
              'DOMAIN_ERROR',
              `acos argument ${arg} is outside the domain [-1, 1]`,
            );
          }
          const radResult = Math.acos(arg);
          const output = angleMode === 'DEG' ? fromRadians(radResult) : radResult;
          return guardOverflow(output);
        }

        case 'atan': {
          const radResult = Math.atan(arg);
          const output = angleMode === 'DEG' ? fromRadians(radResult) : radResult;
          return guardOverflow(output);
        }

        case 'log': {
          if (arg <= 0) {
            return err(
              'DOMAIN_ERROR',
              `log argument must be positive; got ${arg}`,
            );
          }
          return guardOverflow(Math.log10(arg));
        }

        case 'ln': {
          if (arg <= 0) {
            return err(
              'DOMAIN_ERROR',
              `ln argument must be positive; got ${arg}`,
            );
          }
          return guardOverflow(Math.log(arg));
        }

        case 'sqrt': {
          if (arg < 0) {
            return err(
              'DOMAIN_ERROR',
              `sqrt argument must be non-negative; got ${arg}`,
            );
          }
          return guardOverflow(Math.sqrt(arg));
        }

        default:
          return err('UNEXPECTED_TOKEN', `Unknown function: ${ast.name}`);
      }
    }

    default: {
      // TypeScript exhaustiveness guard.
      const _never: never = ast;
      return err('UNEXPECTED_TOKEN', `Unknown AST node type: ${JSON.stringify(_never)}`);
    }
  }
}