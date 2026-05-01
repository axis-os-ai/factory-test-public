import { describe, it, expect } from "vitest";
import {
  formatPrice,
  formatChange,
  formatPercent,
  directionArrow,
} from "./formatters";
import type { TickDirection } from "./formatters";

// ---------------------------------------------------------------------------
// formatPrice
// ---------------------------------------------------------------------------
describe("formatPrice", () => {
  it("formats a positive price with two decimal places and a dollar sign", () => {
    expect(formatPrice(142.57)).toBe("$142.57");
  });

  it("pads a whole number to two decimal places", () => {
    expect(formatPrice(100)).toBe("$100.00");
  });

  it("rounds to two decimal places", () => {
    expect(formatPrice(9.999)).toBe("$10.00");
  });

  it("formats a small positive price", () => {
    expect(formatPrice(0.01)).toBe("$0.01");
  });

  it("formats zero as $0.00", () => {
    expect(formatPrice(0)).toBe("$0.00");
  });

  it("formats a negative price (edge case — floor prevents this in production)", () => {
    expect(formatPrice(-1.5)).toBe("$-1.50");
  });

  it("returns em-dash for NaN", () => {
    expect(formatPrice(NaN)).toBe("—");
  });

  it("returns em-dash for positive Infinity", () => {
    expect(formatPrice(Infinity)).toBe("—");
  });

  it("returns em-dash for negative Infinity", () => {
    expect(formatPrice(-Infinity)).toBe("—");
  });
});

// ---------------------------------------------------------------------------
// formatChange
// ---------------------------------------------------------------------------
describe("formatChange", () => {
  it("prefixes a positive change with '+'", () => {
    expect(formatChange(1.23)).toBe("+1.23");
  });

  it("formats a negative change with the standard '-' sign", () => {
    expect(formatChange(-0.45)).toBe("-0.45");
  });

  it("formats zero as '+0.00'", () => {
    expect(formatChange(0)).toBe("+0.00");
  });

  it("rounds to two decimal places", () => {
    expect(formatChange(1.005)).toBe("+1.01");
  });

  it("formats a large positive change", () => {
    expect(formatChange(1000)).toBe("+1000.00");
  });

  it("formats a large negative change", () => {
    expect(formatChange(-999.99)).toBe("-999.99");
  });

  it("returns em-dash for NaN", () => {
    expect(formatChange(NaN)).toBe("—");
  });

  it("returns em-dash for positive Infinity", () => {
    expect(formatChange(Infinity)).toBe("—");
  });

  it("returns em-dash for negative Infinity", () => {
    expect(formatChange(-Infinity)).toBe("—");
  });
});

// ---------------------------------------------------------------------------
// formatPercent
// ---------------------------------------------------------------------------
describe("formatPercent", () => {
  it("prefixes a positive percent with '+' and appends '%'", () => {
    expect(formatPercent(0.35)).toBe("+0.35%");
  });

  it("formats a negative percent with '-' and appends '%'", () => {
    expect(formatPercent(-0.12)).toBe("-0.12%");
  });

  it("formats zero as '+0.00%'", () => {
    expect(formatPercent(0)).toBe("+0.00%");
  });

  it("rounds to two decimal places", () => {
    expect(formatPercent(1.005)).toBe("+1.01%");
  });

  it("formats a large positive percent", () => {
    expect(formatPercent(100)).toBe("+100.00%");
  });

  it("formats a large negative percent", () => {
    expect(formatPercent(-50.5)).toBe("-50.50%");
  });

  it("returns em-dash for NaN", () => {
    expect(formatPercent(NaN)).toBe("—");
  });

  it("returns em-dash for positive Infinity", () => {
    expect(formatPercent(Infinity)).toBe("—");
  });

  it("returns em-dash for negative Infinity", () => {
    expect(formatPercent(-Infinity)).toBe("—");
  });
});

// ---------------------------------------------------------------------------
// directionArrow
// ---------------------------------------------------------------------------
describe("directionArrow", () => {
  it("returns '▲' for 'up'", () => {
    const direction: TickDirection = "up";
    expect(directionArrow(direction)).toBe("▲");
  });

  it("returns '▼' for 'down'", () => {
    const direction: TickDirection = "down";
    expect(directionArrow(direction)).toBe("▼");
  });

  it("returns an empty string for 'neutral'", () => {
    const direction: TickDirection = "neutral";
    expect(directionArrow(direction)).toBe("");
  });
});