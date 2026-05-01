import { describe, it, expect } from "vitest";
import { STOCK_SEEDS } from "./seed-data";

describe("STOCK_SEEDS", () => {
  it("contains at least 10 entries", () => {
    expect(STOCK_SEEDS.length).toBeGreaterThanOrEqual(10);
  });

  it("has unique symbols across all entries", () => {
    const symbols = STOCK_SEEDS.map((s) => s.symbol);
    const uniqueSymbols = new Set(symbols);
    expect(uniqueSymbols.size).toBe(symbols.length);
  });

  it("has non-empty string symbols for every entry", () => {
    for (const seed of STOCK_SEEDS) {
      expect(typeof seed.symbol).toBe("string");
      expect(seed.symbol.length).toBeGreaterThan(0);
    }
  });

  it("has initialPrice > 0 for every entry", () => {
    for (const seed of STOCK_SEEDS) {
      expect(seed.initialPrice).toBeGreaterThan(0);
    }
  });

  it("has finite initialPrice for every entry", () => {
    for (const seed of STOCK_SEEDS) {
      expect(Number.isFinite(seed.initialPrice)).toBe(true);
    }
  });
});