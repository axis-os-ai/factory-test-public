import { describe, it, expect } from "vitest";
import { computeNextPrice } from "./price-engine";

describe("computeNextPrice", () => {
  // ── Normal delta computation ────────────────────────────────────────────

  it("returns the same price when randomFactor is 0", () => {
    const { newPrice, tickDelta } = computeNextPrice(100, 0);
    expect(newPrice).toBe(100);
    expect(tickDelta).toBe(0);
  });

  it("increases price when randomFactor is positive", () => {
    const { newPrice, tickDelta } = computeNextPrice(100, 0.5);
    // 100 + (100 * 0.005 * 0.5) = 100.25
    expect(newPrice).toBe(100.25);
    expect(tickDelta).toBe(0.25);
  });

  it("decreases price when randomFactor is negative", () => {
    const { newPrice, tickDelta } = computeNextPrice(100, -0.5);
    // 100 + (100 * 0.005 * -0.5) = 99.75
    expect(newPrice).toBe(99.75);
    expect(tickDelta).toBe(-0.25);
  });

  it("rounds result to exactly 2 decimal places", () => {
    // 10.01 * 0.005 * 0.3 = 0.015015 → raw = 10.025015 → rounds to 10.03
    const { newPrice } = computeNextPrice(10.01, 0.3);
    const decimals = newPrice.toString().split(".")[1] ?? "";
    expect(decimals.length).toBeLessThanOrEqual(2);
  });

  it("computes correct delta as newPrice minus currentPrice", () => {
    const currentPrice = 50;
    const { newPrice, tickDelta } = computeNextPrice(currentPrice, 1);
    expect(tickDelta).toBeCloseTo(newPrice - currentPrice, 10);
  });

  // ── Floor enforcement ───────────────────────────────────────────────────

  it("floors the result at $0.01 when the delta would push price below $0.01", () => {
    // currentPrice = 0.01, randomFactor = -1 → raw = 0.01 - 0.00005 = 0.00995 → floor to 0.01
    const { newPrice } = computeNextPrice(0.01, -1);
    expect(newPrice).toBe(0.01);
  });

  it("floors to $0.01 for a very small price with maximum downward move", () => {
    // currentPrice = 0.02, randomFactor = -1 → raw = 0.02 - 0.0001 = 0.0199 → rounds to 0.02
    // Use a price where the delta actually crosses the floor
    const { newPrice } = computeNextPrice(0.01, -1);
    expect(newPrice).toBeGreaterThanOrEqual(0.01);
  });

  // ── Boundary randomFactor values ────────────────────────────────────────

  it("applies maximum upward move when randomFactor is exactly +1", () => {
    const currentPrice = 200;
    const { newPrice } = computeNextPrice(currentPrice, 1);
    // 200 + (200 * 0.005 * 1) = 201
    expect(newPrice).toBe(201);
    expect(newPrice).toBeGreaterThan(currentPrice);
  });

  it("applies maximum downward move when randomFactor is exactly -1", () => {
    const currentPrice = 200;
    const { newPrice } = computeNextPrice(currentPrice, -1);
    // 200 + (200 * 0.005 * -1) = 199
    expect(newPrice).toBe(199);
    expect(newPrice).toBeLessThan(currentPrice);
  });

  it("accepts randomFactor of exactly 0 (boundary between up and down)", () => {
    expect(() => computeNextPrice(50, 0)).not.toThrow();
  });

  // ── RangeError: invalid currentPrice ───────────────────────────────────

  it("throws RangeError when currentPrice is below 0.01", () => {
    expect(() => computeNextPrice(0.009, 0)).toThrow(RangeError);
  });

  it("throws RangeError when currentPrice is 0", () => {
    expect(() => computeNextPrice(0, 0)).toThrow(RangeError);
  });

  it("throws RangeError when currentPrice is negative", () => {
    expect(() => computeNextPrice(-10, 0)).toThrow(RangeError);
  });

  it("includes the invalid value in the RangeError message for currentPrice", () => {
    expect(() => computeNextPrice(0.005, 0)).toThrow(/0\.005/);
  });

  // ── RangeError: invalid randomFactor ───────────────────────────────────

  it("throws RangeError when randomFactor is greater than 1", () => {
    expect(() => computeNextPrice(100, 1.001)).toThrow(RangeError);
  });

  it("throws RangeError when randomFactor is less than -1", () => {
    expect(() => computeNextPrice(100, -1.001)).toThrow(RangeError);
  });

  it("throws RangeError when randomFactor is 2", () => {
    expect(() => computeNextPrice(100, 2)).toThrow(RangeError);
  });

  it("includes the invalid value in the RangeError message for randomFactor", () => {
    expect(() => computeNextPrice(100, 1.5)).toThrow(/1\.5/);
  });

  // ── Valid boundary: currentPrice exactly at the minimum ─────────────────

  it("accepts currentPrice of exactly 0.01 without throwing", () => {
    expect(() => computeNextPrice(0.01, 0)).not.toThrow();
  });

  it("accepts randomFactor of exactly 1 without throwing", () => {
    expect(() => computeNextPrice(100, 1)).not.toThrow();
  });

  it("accepts randomFactor of exactly -1 without throwing", () => {
    expect(() => computeNextPrice(100, -1)).not.toThrow();
  });
});