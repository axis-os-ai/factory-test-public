import { describe, it, expect } from 'vitest';
import type {
  Token,
  ASTNode,
  ExpressionError,
  ExpressionErrorCode,
  AngleMode,
  TokenizeResult,
  ParseResult,
  EvalResult,
  EngineResult,
} from './types';

// ─── Compile-time shape checks via satisfies ──────────────────────────────────
// These assignments verify that the types accept the expected shapes.
// If any type definition is wrong, TypeScript will reject this file.

const _errorCode: ExpressionErrorCode = 'DIVISION_BY_ZERO';
const _angleMode: AngleMode = 'DEG';

const _error: ExpressionError = {
  code: 'DOMAIN_ERROR',
  message: 'argument out of domain',
};

const _numberToken: Token = { type: 'number', value: '42' };
const _operatorToken: Token = { type: 'operator', value: '+' };
const _functionToken: Token = { type: 'function', value: 'sin' };
const _postfixToken: Token = { type: 'postfix', value: '!' };
const _constantToken: Token = { type: 'constant', value: 'π' };
const _parenToken: Token = { type: 'paren', value: '(' };

const _numberNode: ASTNode = { type: 'number', value: 3.14 };
const _binaryNode: ASTNode = {
  type: 'binary',
  operator: '+',
  left: { type: 'number', value: 1 },
  right: { type: 'number', value: 2 },
};
const _unaryNode: ASTNode = {
  type: 'unary_prefix',
  operator: '-',
  operand: { type: 'number', value: 5 },
};
const _functionCallNode: ASTNode = {
  type: 'function_call',
  name: 'sin',
  argument: { type: 'number', value: 0 },
};
const _postfixNode: ASTNode = {
  type: 'postfix',
  operator: '!',
  operand: { type: 'number', value: 5 },
};
const _constantNode: ASTNode = { type: 'constant', name: 'π' };

const _tokenizeOk: TokenizeResult = { ok: true, tokens: [_numberToken] };
const _tokenizeErr: TokenizeResult = { ok: false, error: _error };

const _parseOk: ParseResult = { ok: true, ast: _numberNode };
const _parseErr: ParseResult = { ok: false, error: _error };

const _evalOk: EvalResult = { ok: true, value: 42 };
const _evalErr: EvalResult = { ok: false, error: _error };

const _engineOk: EngineResult = { ok: true, value: 42 };
const _engineErr: EngineResult = { ok: false, error: _error };

// Suppress "declared but never read" errors from the compiler-check variables.
void [
  _errorCode, _angleMode, _error,
  _numberToken, _operatorToken, _functionToken, _postfixToken, _constantToken, _parenToken,
  _numberNode, _binaryNode, _unaryNode, _functionCallNode, _postfixNode, _constantNode,
  _tokenizeOk, _tokenizeErr, _parseOk, _parseErr, _evalOk, _evalErr, _engineOk, _engineErr,
];

// ─── Runtime narrowing tests ──────────────────────────────────────────────────

describe('TokenizeResult', () => {
  it('narrows to tokens array on ok: true', () => {
    const result: TokenizeResult = { ok: true, tokens: [{ type: 'number', value: '1' }] };
    if (result.ok) {
      expect(result.tokens).toHaveLength(1);
      expect(result.tokens[0].type).toBe('number');
    }
  });

  it('narrows to error on ok: false', () => {
    const result: TokenizeResult = {
      ok: false,
      error: { code: 'UNEXPECTED_CHARACTER', message: 'bad char' },
    };
    if (!result.ok) {
      expect(result.error.code).toBe('UNEXPECTED_CHARACTER');
    }
  });
});

describe('ParseResult', () => {
  it('narrows to ast on ok: true', () => {
    const result: ParseResult = { ok: true, ast: { type: 'number', value: 7 } };
    if (result.ok) {
      expect(result.ast.type).toBe('number');
    }
  });

  it('narrows to error on ok: false', () => {
    const result: ParseResult = {
      ok: false,
      error: { code: 'EMPTY_EXPRESSION', message: 'empty' },
    };
    if (!result.ok) {
      expect(result.error.code).toBe('EMPTY_EXPRESSION');
    }
  });
});

describe('EvalResult', () => {
  it('narrows to value on ok: true', () => {
    const result: EvalResult = { ok: true, value: 0 };
    if (result.ok) {
      expect(result.value).toBe(0);
    }
  });

  it('narrows to error on ok: false', () => {
    const result: EvalResult = {
      ok: false,
      error: { code: 'DIVISION_BY_ZERO', message: 'div by zero' },
    };
    if (!result.ok) {
      expect(result.error.code).toBe('DIVISION_BY_ZERO');
    }
  });
});

describe('EngineResult', () => {
  it('narrows to value on ok: true', () => {
    const result: EngineResult = { ok: true, value: 100 };
    if (result.ok) {
      expect(result.value).toBe(100);
    }
  });

  it('narrows to error on ok: false', () => {
    const result: EngineResult = {
      ok: false,
      error: { code: 'OVERFLOW', message: 'overflow' },
    };
    if (!result.ok) {
      expect(result.error.code).toBe('OVERFLOW');
    }
  });
});

describe('Token discriminated union', () => {
  it('narrows number token correctly', () => {
    const token: Token = { type: 'number', value: '3.14' };
    expect(token.type).toBe('number');
    if (token.type === 'number') {
      expect(token.value).toBe('3.14');
    }
  });

  it('narrows operator token correctly', () => {
    const token: Token = { type: 'operator', value: '×' };
    expect(token.type).toBe('operator');
    if (token.type === 'operator') {
      expect(token.value).toBe('×');
    }
  });

  it('narrows function token correctly', () => {
    const token: Token = { type: 'function', value: 'cos' };
    if (token.type === 'function') {
      expect(token.value).toBe('cos');
    }
  });

  it('narrows constant token correctly', () => {
    const token: Token = { type: 'constant', value: 'e' };
    if (token.type === 'constant') {
      expect(token.value).toBe('e');
    }
  });
});

describe('ASTNode discriminated union', () => {
  it('narrows binary node correctly', () => {
    const node: ASTNode = {
      type: 'binary',
      operator: '÷',
      left: { type: 'number', value: 10 },
      right: { type: 'number', value: 2 },
    };
    if (node.type === 'binary') {
      expect(node.operator).toBe('÷');
      expect(node.left.type).toBe('number');
      expect(node.right.type).toBe('number');
    }
  });

  it('narrows constant node correctly', () => {
    const node: ASTNode = { type: 'constant', name: 'e' };
    if (node.type === 'constant') {
      expect(node.name).toBe('e');
    }
  });

  it('narrows function_call node correctly', () => {
    const node: ASTNode = {
      type: 'function_call',
      name: 'ln',
      argument: { type: 'constant', name: 'e' },
    };
    if (node.type === 'function_call') {
      expect(node.name).toBe('ln');
    }
  });
});

describe('AngleMode', () => {
  it('accepts DEG', () => {
    const mode: AngleMode = 'DEG';
    expect(mode).toBe('DEG');
  });

  it('accepts RAD', () => {
    const mode: AngleMode = 'RAD';
    expect(mode).toBe('RAD');
  });
});

describe('ExpressionErrorCode', () => {
  const allCodes: ExpressionErrorCode[] = [
    'DIVISION_BY_ZERO',
    'DOMAIN_ERROR',
    'OVERFLOW',
    'FACTORIAL_DOMAIN',
    'UNBALANCED_PARENTHESES',
    'UNEXPECTED_TOKEN',
    'UNEXPECTED_CHARACTER',
    'EMPTY_EXPRESSION',
  ];

  it('contains all 8 error codes', () => {
    expect(allCodes).toHaveLength(8);
  });

  it('each code is a non-empty string', () => {
    for (const code of allCodes) {
      expect(typeof code).toBe('string');
      expect(code.length).toBeGreaterThan(0);
    }
  });
});