import type {
  Token,
  ASTNode,
  ParseResult,
  ExpressionError,
} from './types';

// ─── Error helpers ────────────────────────────────────────────────────────────

function makeError(
  code: ExpressionError['code'],
  message: string,
): ParseResult {
  return { ok: false, error: { code, message } };
}

// ─── Parser state ─────────────────────────────────────────────────────────────

interface ParserState {
  tokens: Token[];
  pos: number;
}

function peek(state: ParserState): Token | undefined {
  return state.tokens[state.pos];
}

function consume(state: ParserState): Token | undefined {
  const token = state.tokens[state.pos];
  state.pos += 1;
  return token;
}

function isAtEnd(state: ParserState): boolean {
  return state.pos >= state.tokens.length;
}

// ─── Grammar ──────────────────────────────────────────────────────────────────
//
// expression   → additive
// additive     → multiplicative ( ('+' | '-') multiplicative )*
// multiplicative → power ( ('×' | '÷') power )*
// power        → unary ( '^' power )?          ← right-associative
// unary        → '-' unary | postfix
// postfix      → primary ( '!' | '²' )*
// primary      → NUMBER | CONSTANT | FUNCTION '(' expression ')' | '(' expression ')'

type ParseNodeResult =
  | { ok: true; node: ASTNode }
  | { ok: false; error: ExpressionError };

function nodeOk(node: ASTNode): ParseNodeResult {
  return { ok: true, node };
}

function nodeErr(
  code: ExpressionError['code'],
  message: string,
): ParseNodeResult {
  return { ok: false, error: { code, message } };
}

// ─── expression → additive ────────────────────────────────────────────────────

function parseExpression(state: ParserState): ParseNodeResult {
  return parseAdditive(state);
}

// ─── additive → multiplicative ( ('+' | '-') multiplicative )* ───────────────

function parseAdditive(state: ParserState): ParseNodeResult {
  const leftResult = parseMultiplicative(state);
  if (!leftResult.ok) return leftResult;

  let left = leftResult.node;

  while (true) {
    const token = peek(state);
    if (
      token === undefined ||
      token.type !== 'operator' ||
      (token.value !== '+' && token.value !== '-')
    ) {
      break;
    }
    const operator = token.value as '+' | '-';
    consume(state);

    const rightResult = parseMultiplicative(state);
    if (!rightResult.ok) return rightResult;

    left = {
      type: 'binary',
      operator,
      left,
      right: rightResult.node,
    };
  }

  return nodeOk(left);
}

// ─── multiplicative → power ( ('×' | '÷') power )* ──────────────────────────

function parseMultiplicative(state: ParserState): ParseNodeResult {
  const leftResult = parsePower(state);
  if (!leftResult.ok) return leftResult;

  let left = leftResult.node;

  while (true) {
    const token = peek(state);
    if (
      token === undefined ||
      token.type !== 'operator' ||
      (token.value !== '×' && token.value !== '÷')
    ) {
      break;
    }
    const operator = token.value as '×' | '÷';
    consume(state);

    const rightResult = parsePower(state);
    if (!rightResult.ok) return rightResult;

    left = {
      type: 'binary',
      operator,
      left,
      right: rightResult.node,
    };
  }

  return nodeOk(left);
}

// ─── power → unary ( '^' power )? (right-associative) ───────────────────────

function parsePower(state: ParserState): ParseNodeResult {
  const baseResult = parseUnary(state);
  if (!baseResult.ok) return baseResult;

  const token = peek(state);
  if (token !== undefined && token.type === 'operator' && token.value === '^') {
    consume(state);
    // Right-associative: recurse into parsePower (not parseUnary)
    const exponentResult = parsePower(state);
    if (!exponentResult.ok) return exponentResult;

    return nodeOk({
      type: 'binary',
      operator: '^',
      left: baseResult.node,
      right: exponentResult.node,
    });
  }

  return nodeOk(baseResult.node);
}

// ─── unary → '-' unary | postfix ─────────────────────────────────────────────

function parseUnary(state: ParserState): ParseNodeResult {
  const token = peek(state);
  if (token !== undefined && token.type === 'operator' && token.value === '-') {
    consume(state);
    const operandResult = parseUnary(state);
    if (!operandResult.ok) return operandResult;

    return nodeOk({
      type: 'unary_prefix',
      operator: '-',
      operand: operandResult.node,
    });
  }

  return parsePostfix(state);
}

// ─── postfix → primary ( '!' | '²' )* ───────────────────────────────────────

function parsePostfix(state: ParserState): ParseNodeResult {
  const primaryResult = parsePrimary(state);
  if (!primaryResult.ok) return primaryResult;

  let node = primaryResult.node;

  while (true) {
    const token = peek(state);
    if (token === undefined || token.type !== 'postfix') {
      break;
    }
    const operator = token.value as '!' | '²';
    consume(state);

    node = {
      type: 'postfix',
      operator,
      operand: node,
    };
  }

  return nodeOk(node);
}

// ─── primary ─────────────────────────────────────────────────────────────────

function parsePrimary(state: ParserState): ParseNodeResult {
  const token = peek(state);

  if (token === undefined) {
    return nodeErr('UNEXPECTED_TOKEN', 'Unexpected end of expression');
  }

  // Number literal
  if (token.type === 'number') {
    consume(state);
    const value = parseFloat(token.value);
    if (!isFinite(value)) {
      return nodeErr('UNEXPECTED_TOKEN', `Invalid number literal: ${token.value}`);
    }
    return nodeOk({ type: 'number', value });
  }

  // Constant (π or e)
  if (token.type === 'constant') {
    consume(state);
    return nodeOk({ type: 'constant', name: token.value });
  }

  // Prefix function: FUNCTION '(' expression ')'
  if (token.type === 'function') {
    const name = token.value;
    consume(state);

    const openParen = peek(state);
    if (openParen === undefined || openParen.type !== 'paren' || openParen.value !== '(') {
      return nodeErr(
        'UNEXPECTED_TOKEN',
        `Expected '(' after function '${name}'`,
      );
    }
    consume(state); // consume '('

    const argResult = parseExpression(state);
    if (!argResult.ok) return argResult;

    const closeParen = peek(state);
    if (closeParen === undefined || closeParen.type !== 'paren' || closeParen.value !== ')') {
      return nodeErr(
        'UNBALANCED_PARENTHESES',
        `Expected ')' to close function '${name}'`,
      );
    }
    consume(state); // consume ')'

    return nodeOk({
      type: 'function_call',
      name,
      argument: argResult.node,
    });
  }

  // Parenthesized sub-expression: '(' expression ')'
  if (token.type === 'paren' && token.value === '(') {
    consume(state); // consume '('

    const innerResult = parseExpression(state);
    if (!innerResult.ok) return innerResult;

    const closeParen = peek(state);
    if (closeParen === undefined || closeParen.type !== 'paren' || closeParen.value !== ')') {
      return nodeErr(
        'UNBALANCED_PARENTHESES',
        "Expected ')' to close parenthesized expression",
      );
    }
    consume(state); // consume ')'

    return nodeOk(innerResult.node);
  }

  // Stray closing paren
  if (token.type === 'paren' && token.value === ')') {
    return nodeErr('UNBALANCED_PARENTHESES', "Unexpected ')'");
  }

  // Anything else (operator in primary position, stray postfix, etc.)
  return nodeErr(
    'UNEXPECTED_TOKEN',
    `Unexpected token: ${JSON.stringify(token)}`,
  );
}

// ─── Public entry point ───────────────────────────────────────────────────────

export function parse(tokens: Token[]): ParseResult {
  if (tokens.length === 0) {
    return makeError('EMPTY_EXPRESSION', 'No tokens to parse');
  }

  const state: ParserState = { tokens, pos: 0 };

  const result = parseExpression(state);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  // If there are unconsumed tokens, the expression is malformed.
  if (!isAtEnd(state)) {
    const remaining = state.tokens[state.pos];
    // A stray ')' is an unbalanced parenthesis error.
    if (remaining.type === 'paren' && remaining.value === ')') {
      return makeError('UNBALANCED_PARENTHESES', "Unexpected ')' at end of expression");
    }
    return makeError(
      'UNEXPECTED_TOKEN',
      `Unexpected token after expression: ${JSON.stringify(remaining)}`,
    );
  }

  return { ok: true, ast: result.node };
}