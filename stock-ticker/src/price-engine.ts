export interface PriceUpdate {
  /** New price rounded to 2 decimal places, always ≥ 0.01 */
  newPrice: number;
  /** Signed delta: newPrice − currentPrice */
  tickDelta: number;
}

/**
 * Compute the next simulated price for a stock.
 *
 * Pure function — the caller supplies the random factor so tests remain
 * fully deterministic without any mocking.
 *
 * @param currentPrice - The stock's current price. Must be ≥ 0.01.
 * @param randomFactor - A value in [-1, 1] that scales the ±0.5% band.
 *   -1 → maximum downward move, +1 → maximum upward move, 0 → no change.
 * @returns PriceUpdate with the new price and the signed tick delta.
 * @throws {RangeError} if currentPrice < 0.01 or randomFactor ∉ [-1, 1].
 */
export function computeNextPrice(
  currentPrice: number,
  randomFactor: number
): PriceUpdate {
  if (currentPrice < 0.01) {
    throw new RangeError(
      `currentPrice must be ≥ 0.01, received ${currentPrice}`
    );
  }
  if (randomFactor < -1 || randomFactor > 1) {
    throw new RangeError(
      `randomFactor must be in [-1, 1], received ${randomFactor}`
    );
  }

  // Maximum move is ±0.5% of the current price; randomFactor scales within that band.
  const maxDelta = currentPrice * 0.005;
  const rawPrice = currentPrice + maxDelta * randomFactor;

  // Floor at $0.01 to prevent zero or negative prices.
  const floored = Math.max(0.01, rawPrice);

  const newPrice = Math.round(floored * 100) / 100;
  const tickDelta = Math.round((newPrice - currentPrice) * 100) / 100;

  return { newPrice, tickDelta };
}