import { useState, useEffect } from "react";
import { STOCK_SEEDS } from "./seed-data";
import { computeNextPrice } from "./price-engine";

export type TickDirection = "up" | "down" | "neutral";

export interface StockTick {
  symbol: string;
  companyName: string;
  currentPrice: number;
  initialPrice: number;
  sessionChange: number;
  sessionChangePercent: number;
  tickDirection: TickDirection;
}

export interface TickerState {
  stocks: StockTick[];
  lastUpdated: Date;
}

function seedsToInitialTicks(): StockTick[] {
  return STOCK_SEEDS.map((seed) => ({
    symbol: seed.symbol,
    companyName: seed.companyName,
    currentPrice: seed.initialPrice,
    initialPrice: seed.initialPrice,
    sessionChange: 0,
    sessionChangePercent: 0,
    tickDirection: "neutral" as TickDirection,
  }));
}

export function useTicker(intervalMs: number = 1000): TickerState {
  const [state, setState] = useState<TickerState>(() => ({
    stocks: seedsToInitialTicks(),
    lastUpdated: new Date(),
  }));

  useEffect(() => {
    const id = setInterval(() => {
      setState((prev) => {
        const nextStocks: StockTick[] = prev.stocks.map((stock) => {
          const randomFactor = Math.random() * 2 - 1;
          const { newPrice, tickDelta } = computeNextPrice(
            stock.currentPrice,
            randomFactor
          );
          const sessionChange =
            Math.round((newPrice - stock.initialPrice) * 100) / 100;
          const sessionChangePercent =
            Math.round(
              ((newPrice - stock.initialPrice) / stock.initialPrice) * 100 * 100
            ) / 100;
          let tickDirection: TickDirection;
          if (tickDelta > 0) {
            tickDirection = "up";
          } else if (tickDelta < 0) {
            tickDirection = "down";
          } else {
            tickDirection = "neutral";
          }
          return {
            ...stock,
            currentPrice: newPrice,
            sessionChange,
            sessionChangePercent,
            tickDirection,
          };
        });
        return {
          stocks: nextStocks,
          lastUpdated: new Date(),
        };
      });
    }, intervalMs);

    return () => {
      clearInterval(id);
    };
  }, [intervalMs]);

  return state;
}