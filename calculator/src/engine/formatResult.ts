import type { } from './types'; // no types needed directly, but keeps import style consistent

/**
 * Formats a numeric result for display on the calculator.
 *
 * Rules:
 * - `-0` is rendered as `"0"`.
 * - `|v| >= 1e10` or (`|v| < 1e-6` and `v !== 0`) → scientific notation.
 * - All other values → up to 10 significant digits, fixed notation.
 * - Trailing zeros after the decimal point are trimmed.
 * - The exponent in scientific notation is rendered without a leading `+`
 *   and without leading zeros (e.g. `1.5e8`, not `1.5e+08`).
 */
export function formatResult(value: number): string {
  // Guard: -0 → "0"
  if (value === 0) {
    return '0';
  }

  const abs = Math.abs(value);

  // Decide whether to use scientific notation.
  const useScientific = abs >= 1e10 || abs < 1e-6;

  if (useScientific) {
    return formatScientific(value);
  }

  return formatFixed(value);
}

// ─── Fixed notation ───────────────────────────────────────────────────────────

function formatFixed(value: number): string {
  // toPrecision gives us exactly 10 significant digits, then we trim trailing
  // zeros (and a trailing decimal point if all fractional digits were zero).
  const raw = value.toPrecision(10);

  // toPrecision can itself switch to exponential for very large/small values;
  // if that happens, delegate to the scientific formatter.
  if (raw.includes('e') || raw.includes('E')) {
    return formatScientific(value);
  }

  return trimTrailingZeros(raw);
}

// ─── Scientific notation ──────────────────────────────────────────────────────

function formatScientific(value: number): string {
  // toExponential(9) gives 9 decimal places in the mantissa → 10 sig figs.
  const raw = value.toExponential(9);

  // raw looks like "1.234567890e+8" or "1.234567890e-12"
  const eIndex = raw.indexOf('e');
  const mantissaRaw = raw.slice(0, eIndex);
  const exponentRaw = raw.slice(eIndex + 1); // e.g. "+8" or "-12"

  const mantissa = trimTrailingZeros(mantissaRaw);

  // Normalise exponent: remove leading '+' and leading zeros.
  const expSign = exponentRaw[0] === '-' ? '-' : '';
  const expDigits = exponentRaw.replace(/^[+-]0*/, '');
  const exponent = expSign + (expDigits === '' ? '0' : expDigits);

  return `${mantissa}e${exponent}`;
}

// ─── Utility ──────────────────────────────────────────────────────────────────

/**
 * Removes trailing zeros after the decimal point, and removes the decimal
 * point itself if no fractional digits remain.
 *
 * Examples:
 *   "3.1400000000" → "3.14"
 *   "3.0000000000" → "3"
 *   "3"            → "3"   (no decimal point, unchanged)
 */
function trimTrailingZeros(s: string): string {
  if (!s.includes('.')) {
    return s;
  }
  // Remove trailing zeros
  let end = s.length;
  while (end > 0 && s[end - 1] === '0') {
    end--;
  }
  // Remove trailing decimal point
  if (s[end - 1] === '.') {
    end--;
  }
  return s.slice(0, end);
}