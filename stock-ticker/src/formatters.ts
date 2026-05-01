/**
 * Formatters — pure display-formatting functions for the stock ticker UI.
 *
 * All numeric functions return "—" for non-finite inputs (NaN, ±Infinity)
 * so the UI never renders garbage values.
 */

// TickDirection is defined here so formatters.ts has no circular dependency
// on use-ticker.ts. use-ticker.ts re-exports this type as the canonical source.
export type TickDirection = "up" | "down" | "neutral";

const EM_DASH = "—";

/**
 * Format a price as a USD dollar string with exactly two decimal places.
 * Example: 142.5 → "$142.50"
 */
export function formatPrice(price: number): string {
  if (!isFinite(price)) return EM_DASH;
  return "$" + price.toFixed(2);
}

/**
 * Format an absolute price change as a signed string with two decimal places.
 * Positive values receive a "+" prefix; negative values use the standard "-".
 * Example: 1.23 → "+1.23", -0.45 → "-0.45", 0 → "+0.00"
 */
export function formatChange(change: number): string {
  if (!isFinite(change)) return EM_DASH;
  const fixed = change.toFixed(2);
  // toFixed on a negative number already includes the "-" sign.
  return change >= 0 ? "+" + fixed : fixed;
}

/**
 * Format a percent change as a signed string with two decimal places and a
 * "%" suffix.
 * Example: 0.35 → "+0.35%", -0.12 → "-0.12%", 0 → "+0.00%"
 */
export function formatPercent(percent: number): string {
  if (!isFinite(percent)) return EM_DASH;
  const fixed = percent.toFixed(2);
  return (percent >= 0 ? "+" + fixed : fixed) + "%";
}

/**
 * Return the directional arrow character for a given tick direction.
 * "up"      → "▲"
 * "down"    → "▼"
 * "neutral" → ""
 */
export function directionArrow(direction: TickDirection): string {
  switch (direction) {
    case "up":
      return "▲";
    case "down":
      return "▼";
    case "neutral":
      return "";
  }
}