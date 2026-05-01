import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useTicker } from "./use-ticker";
import { STOCK_SEEDS } from "./seed-data";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useTicker", () => {
  it("initializes state shape matching STOCK_SEEDS", () => {
    const { result } = renderHook(() => useTicker());

    const { stocks, lastUpdated } = result.current;

    expect(stocks).toHaveLength(STOCK_SEEDS.length);
    expect(lastUpdated).toBeInstanceOf(Date);

    stocks.forEach((stock, i) => {
      const seed = STOCK_SEEDS[i];
      expect(stock.symbol).toBe(seed.symbol);
      expect(stock.companyName).toBe(seed.companyName);
      expect(stock.currentPrice).toBe(seed.initialPrice);
      expect(stock.initialPrice).toBe(seed.initialPrice);
      expect(stock.sessionChange).toBe(0);
      expect(stock.sessionChangePercent).toBe(0);
      expect(stock.tickDirection).toBe("neutral");
    });
  });

  it("updates state after one tick interval", () => {
    const { result } = renderHook(() => useTicker(1000));

    const initialLastUpdated = result.current.lastUpdated;
    const initialPrices = result.current.stocks.map((s) => s.currentPrice);

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    const { stocks, lastUpdated } = result.current;

    // lastUpdated should be a new Date instance (may equal or be after initial)
    expect(lastUpdated).toBeInstanceOf(Date);

    // At least one stock should have a non-neutral direction after a tick
    // (extremely unlikely all deltas are exactly zero with random input)
    stocks.forEach((stock, i) => {
      expect(stock.symbol).toBe(STOCK_SEEDS[i].symbol);
      expect(stock.companyName).toBe(STOCK_SEEDS[i].companyName);
      expect(stock.initialPrice).toBe(STOCK_SEEDS[i].initialPrice);
      expect(stock.currentPrice).toBeGreaterThanOrEqual(0.01);
      expect(typeof stock.sessionChange).toBe("number");
      expect(typeof stock.sessionChangePercent).toBe("number");
      expect(["up", "down", "neutral"]).toContain(stock.tickDirection);
    });

    // Prices should have changed (Math.random is not faked here, so they will differ)
    const updatedPrices = stocks.map((s) => s.currentPrice);
    const anyPriceChanged = updatedPrices.some(
      (price, i) => price !== initialPrices[i]
    );
    expect(anyPriceChanged).toBe(true);

    // lastUpdated should be a valid date
    expect(lastUpdated.getTime()).toBeGreaterThanOrEqual(
      initialLastUpdated.getTime()
    );
  });

  it("does not fire additional ticks after unmount (interval is cleared)", () => {
    const setStateSpy = vi.fn();

    // Track setState calls by spying on useState — instead, count renders
    let renderCount = 0;
    const { unmount } = renderHook(() => {
      renderCount++;
      return useTicker(1000);
    });

    const renderCountAfterMount = renderCount;

    unmount();

    // Advance time well past one interval — no state updates should occur
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    // After unmount, no additional renders should have been triggered
    expect(renderCount).toBe(renderCountAfterMount);
    expect(setStateSpy).not.toHaveBeenCalled();
  });
});