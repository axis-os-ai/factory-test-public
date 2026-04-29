import { parse } from './parser';
import { evaluate } from './evaluator';
import type { Token, AngleMode, EngineResult } from './types';

export { formatResult } from './formatResult';
export type {
  Token,
  ASTNode,
  AngleMode,
  EngineResult,
  ExpressionError,
  ExpressionErrorCode,
  TokenizeResult,
  ParseResult,
  EvalResult,
} from './types';
export { tokenize } from './tokenizer';
export { parse } from './parser';
export { evaluate } from './evaluator';

/**
 * Facade that parses a token list and evaluates the resulting AST.
 *
 * This is the single entry point used by CalculatorState. The tokenizer is
 * invoked separately (incrementally, as the user types); by the time
 * evaluateExpression is called the token list is already validated.
 *
 * Error propagation:
 * - If parse() fails, the parse error is returned unchanged.
 * - If evaluate() fails, the eval error is returned unchanged.
 * - On success, { ok: true, value: number } is returned.
 */
export function evaluateExpression(
  tokens: Token[],
  angleMode: AngleMode,
): EngineResult {
  const parseResult = parse(tokens);
  if (!parseResult.ok) {
    return { ok: false, error: parseResult.error };
  }

  const evalResult = evaluate(parseResult.ast, angleMode);
  if (!evalResult.ok) {
    return { ok: false, error: evalResult.error };
  }

  return { ok: true, value: evalResult.value };
}