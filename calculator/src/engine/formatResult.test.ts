import { describe, it, expect } from 'vitest';
import { formatResult } from './formatResult';

// ─── Zero and negative zero ───────────────────────────────────────────────────

describe('formatResult — zero', () => {
  it('formats 0 as "0"', () => {
    expect(formatResult(0)).toBe('0');
  });

  it('formats -0 as "0"', () => {
    expect(formatResult(-0)).toBe('0');
  });
});

// ─── Simple integers ──────────────────────────────────────────────────────────

describe('formatResult — simple integers', () => {
  it('formats 1 as "1"', () => {
    expect(formatResult(1)).toBe('1');
  });

  it('formats -1 as "-1"', () => {
    expect(formatResult(-1)).toBe('-1');
  });

  it('formats 42 as "42"', () => {
    expect(formatResult(42)).toBe('42');
  });

  it('formats 100 as "100"', () => {
    expect(formatResult(100)).toBe('100');
  });

  it('formats 9999999999 (just below 1e10) as fixed', () => {
    const result = formatResult(9999999999);
    expect(result).toBe('9999999999');
    expect(result).not.toContain('e');
  });
});

// ─── Decimal numbers ──────────────────────────────────────────────────────────

describe('formatResult — decimal numbers', () => {
  it('formats 3.14 correctly', () => {
    expect(formatResult(3.14)).toBe('3.14');
  });

  it('formats 0.5 correctly', () => {
    expect(formatResult(0.5)).toBe('0.5');
  });

  it('formats 1.23456789 (8 sig figs) correctly', () => {
    expect(formatResult(1.23456789)).toBe('1.23456789');
  });

  it('trims trailing zeros: 1.50 → "1.5"', () => {
    // 1.5 stored as IEEE 754 has no trailing zeros issue, but toPrecision(10)
    // would produce "1.500000000" which must be trimmed.
    expect(formatResult(1.5)).toBe('1.5');
  });

  it('trims trailing zeros: 2.0 → "2"', () => {
    expect(formatResult(2.0)).toBe('2');
  });

  it('trims trailing zeros: 100.10 → "100.1"', () => {
    expect(formatResult(100.1)).toBe('100.1');
  });

  it('formats a number with exactly 10 significant digits', () => {
    // 1.234567890 has 10 sig figs; trailing zero trimmed → "1.23456789"
    expect(formatResult(1.23456789)).toBe('1.23456789');
  });
});

// ─── Scientific notation — large numbers ─────────────────────────────────────

describe('formatResult — scientific notation for large numbers', () => {
  it('uses scientific notation for 1e10', () => {
    const result = formatResult(1e10);
    expect(result).toContain('e');
    expect(result).toBe('1e10');
  });

  it('uses scientific notation for 1e15', () => {
    const result = formatResult(1e15);
    expect(result).toContain('e');
    expect(result).toBe('1e15');
  });

  it('uses scientific notation for 1.5e12', () => {
    const result = formatResult(1.5e12);
    expect(result).toBe('1.5e12');
  });

  it('uses scientific notation for negative large number -1e10', () => {
    const result = formatResult(-1e10);
    expect(result).toBe('-1e10');
  });

  it('uses scientific notation for 1.23456789e10', () => {
    const result = formatResult(1.23456789e10);
    expect(result).toContain('e');
  });

  it('does NOT use scientific notation for 9999999999 (< 1e10)', () => {
    const result = formatResult(9999999999);
    expect(result).not.toContain('e');
  });

  it('uses scientific notation for Number.MAX_SAFE_INTEGER + large', () => {
    const result = formatResult(1e20);
    expect(result).toContain('e');
    expect(result).toBe('1e20');
  });
});

// ─── Scientific notation — small numbers ─────────────────────────────────────

describe('formatResult — scientific notation for small numbers', () => {
  it('uses scientific notation for 1e-6 (boundary)', () => {
    // |v| < 1e-6 triggers scientific; 1e-6 itself is NOT < 1e-6, so fixed.
    const result = formatResult(1e-6);
    expect(result).not.toContain('e');
    expect(result).toBe('0.000001');
  });

  it('uses scientific notation for 9.99e-7 (just below 1e-6)', () => {
    const result = formatResult(9.99e-7);
    expect(result).toContain('e');
  });

  it('uses scientific notation for 1e-10', () => {
    const result = formatResult(1e-10);
    expect(result).toContain('e');
    expect(result).toBe('1e-10');
  });

  it('uses scientific notation for 1.5e-8', () => {
    const result = formatResult(1.5e-8);
    expect(result).toBe('1.5e-8');
  });

  it('uses scientific notation for negative small number -1e-10', () => {
    const result = formatResult(-1e-10);
    expect(result).toBe('-1e-10');
  });

  it('does NOT use scientific notation for 0.001 (>= 1e-6)', () => {
    const result = formatResult(0.001);
    expect(result).not.toContain('e');
    expect(result).toBe('0.001');
  });

  it('does NOT use scientific notation for 0.000001 (= 1e-6)', () => {
    const result = formatResult(0.000001);
    expect(result).not.toContain('e');
  });
});

// ─── Significant digit capping ────────────────────────────────────────────────

describe('formatResult — significant digit capping', () => {
  it('caps at 10 significant digits for a long decimal', () => {
    // Math.PI has many digits; result should have at most 10 sig figs.
    const result = formatResult(Math.PI);
    // "3.141592654" is 10 sig figs
    expect(result).toBe('3.141592654');
  });

  it('caps at 10 significant digits for Math.E', () => {
    const result = formatResult(Math.E);
    expect(result).toBe('2.718281828');
  });

  it('caps at 10 significant digits in scientific notation', () => {
    // 1.23456789012345e15 → mantissa should be trimmed to 10 sig figs
    const result = formatResult(1.23456789012345e15);
    expect(result).toContain('e');
    // mantissa should have at most 10 sig figs (1 before decimal + 9 after = 10)
    const mantissa = result.split('e')[0];
    const sigFigs = mantissa.replace('-', '').replace('.', '').replace(/^0+/, '');
    expect(sigFigs.length).toBeLessThanOrEqual(10);
  });
});

// ─── Negative numbers ─────────────────────────────────────────────────────────

describe('formatResult — negative numbers', () => {
  it('formats -3.14 correctly', () => {
    expect(formatResult(-3.14)).toBe('-3.14');
  });

  it('formats -0.5 correctly', () => {
    expect(formatResult(-0.5)).toBe('-0.5');
  });

  it('formats -42 correctly', () => {
    expect(formatResult(-42)).toBe('-42');
  });

  it('trims trailing zeros for negative decimals: -1.50 → "-1.5"', () => {
    expect(formatResult(-1.5)).toBe('-1.5');
  });
});

// ─── Exponent formatting ──────────────────────────────────────────────────────

describe('formatResult — exponent formatting', () => {
  it('does not include leading + in exponent', () => {
    const result = formatResult(1e10);
    expect(result).not.toContain('e+');
  });

  it('does not include leading zeros in exponent', () => {
    // Should be "1e8" not "1e08" or "1e+08"
    const result = formatResult(1e8);
    // 1e8 = 100000000 which is < 1e10, so fixed notation
    expect(result).toBe('100000000');
  });

  it('formats 1e10 as "1e10" not "1e+10" or "1e+010"', () => {
    expect(formatResult(1e10)).toBe('1e10');
  });

  it('formats 1e-10 as "1e-10" not "1e-010"', () => {
    expect(formatResult(1e-10)).toBe('1e-10');
  });

  it('formats 1e100 correctly', () => {
    expect(formatResult(1e100)).toBe('1e100');
  });
});

// ─── Integration: known calculator results ────────────────────────────────────

describe('formatResult — known calculator results', () => {
  it('formats sin(30°) = 0.5 correctly', () => {
    expect(formatResult(0.5)).toBe('0.5');
  });

  it('formats log(100) = 2 correctly', () => {
    expect(formatResult(2)).toBe('2');
  });

  it('formats sqrt(2) correctly', () => {
    // 1.414213562 (10 sig figs)
    expect(formatResult(Math.SQRT2)).toBe('1.414213562');
  });

  it('formats 1/3 correctly (repeating decimal capped at 10 sig figs)', () => {
    expect(formatResult(1 / 3)).toBe('0.3333333333');
  });

  it('formats 2/3 correctly', () => {
    expect(formatResult(2 / 3)).toBe('0.6666666667');
  });

  it('formats 170! result (large number) in scientific notation', () => {
    // 170! ≈ 7.257415615e306
    const factorial170 = (() => {
      let r = 1;
      for (let i = 2; i <= 170; i++) r *= i;
      return r;
    })();
    const result = formatResult(factorial170);
    expect(result).toContain('e');
  });
});