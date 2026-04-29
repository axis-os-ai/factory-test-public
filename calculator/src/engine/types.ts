// ─── Error codes ─────────────────────────────────────────────────────────────

export type ExpressionErrorCode =
  | 'DIVISION_BY_ZERO'
  | 'DOMAIN_ERROR'
  | 'OVERFLOW'
  | 'FACTORIAL_DOMAIN'
  | 'UNBALANCED_PARENTHESES'
  | 'UNEXPECTED_TOKEN'
  | 'UNEXPECTED_CHARACTER'
  | 'EMPTY_EXPRESSION';

export interface ExpressionError {
  code: ExpressionErrorCode;
  message: string;
}

// ─── Angle mode ───────────────────────────────────────────────────────────────

export type AngleMode = 'DEG' | 'RAD';

// ─── Tokens ───────────────────────────────────────────────────────────────────

export type NumberToken = { type: 'number'; value: string };
export type OperatorToken = { type: 'operator'; value: '+' | '-' | '×' | '÷' | '^' };
export type FunctionToken = {
  type: 'function';
  value: 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'log' | 'ln' | 'sqrt';
};
export type PostfixToken = { type: 'postfix'; value: '!' | '²' };
export type ConstantToken = { type: 'constant'; value: 'π' | 'e' };
export type ParenToken = { type: 'paren'; value: '(' | ')' };

export type Token =
  | NumberToken
  | OperatorToken
  | FunctionToken
  | PostfixToken
  | ConstantToken
  | ParenToken;

// ─── AST nodes ────────────────────────────────────────────────────────────────

export type NumberNode = { type: 'number'; value: number };
export type BinaryNode = {
  type: 'binary';
  operator: '+' | '-' | '×' | '÷' | '^';
  left: ASTNode;
  right: ASTNode;
};
export type UnaryPrefixNode = { type: 'unary_prefix'; operator: '-'; operand: ASTNode };
export type FunctionCallNode = { type: 'function_call'; name: string; argument: ASTNode };
export type PostfixNode = { type: 'postfix'; operator: '!' | '²'; operand: ASTNode };
export type ConstantNode = { type: 'constant'; name: 'π' | 'e' };

export type ASTNode =
  | NumberNode
  | BinaryNode
  | UnaryPrefixNode
  | FunctionCallNode
  | PostfixNode
  | ConstantNode;

// ─── Result types ─────────────────────────────────────────────────────────────

export type TokenizeResult =
  | { ok: true; tokens: Token[] }
  | { ok: false; error: ExpressionError };

export type ParseResult =
  | { ok: true; ast: ASTNode }
  | { ok: false; error: ExpressionError };

export type EvalResult =
  | { ok: true; value: number }
  | { ok: false; error: ExpressionError };

export type EngineResult =
  | { ok: true; value: number }
  | { ok: false; error: ExpressionError };