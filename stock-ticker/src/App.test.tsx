import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { TickerState, StockTick } from "./use-ticker";

// ---------------------------------------------------------------------------
// Fixed TickerState fixture
// ---------------------------------------------------------------------------

const FIXED_DATE = new Date("2024-01-15T10:30:45.000Z");

const FIXED_STOCKS: StockTick[] = [
  {
    symbol: "AAPL",
    companyName: "Apple Inc.",
    currentPrice: 178.5,
    initialPrice: 175.0,
    sessionChange: 3.5,
    sessionChangePercent: 2.0,
    tickDirection: "up",
  },
  {
    symbol: "GOOGL",
    companyName: "Alphabet Inc.",
    currentPrice: 141.2,
    initialPrice: 140.0,
    sessionChange: 1.2,
    sessionChangePercent: 0.86,
    tickDirection: "up",
  },
];

const FIXED_STATE: TickerState = {
  stocks: FIXED_STOCKS,
  lastUpdated: FIXED_DATE,
};

// ---------------------------------------------------------------------------
// Mock useTicker before importing App so the module graph resolves correctly
// ---------------------------------------------------------------------------

vi.mock("./use-ticker", () => ({
  useTicker: vi.fn(() => FIXED_STATE),
}));

// Import App AFTER the mock is registered
// eslint-disable-next-line import/first
import App from "./App";

// ---------------------------------------------------------------------------
// Suppress console.error noise from ErrorBoundary / React internals
// ---------------------------------------------------------------------------

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

// ---------------------------------------------------------------------------
// Smoke tests
// ---------------------------------------------------------------------------

describe("App — smoke tests", () => {
  it("renders the Live Stock Ticker heading", () => {
    render(<App />);
    expect(
      screen.getByRole("heading", { name: /live stock ticker/i })
    ).toBeInTheDocument();
  });

  it("renders the last-updated timestamp in the aria-live region", () => {
    render(<App />);
    // The aria-live region contains "Last updated:" text
    expect(screen.getByText(/last updated:/i)).toBeInTheDocument();
  });

  it("renders the formatted time string derived from lastUpdated", () => {
    render(<App />);
    // FIXED_DATE formatted via toLocaleTimeString — we check the <time> element exists
    const timeEl = document.querySelector("time");
    expect(timeEl).not.toBeNull();
    // The dateTime attribute should be the ISO string of our fixed date
    expect(timeEl?.getAttribute("dateTime")).toBe(FIXED_DATE.toISOString());
  });

  it("renders the aria-live='polite' region", () => {
    render(<App />);
    const liveRegion = document.querySelector("[aria-live='polite']");
    expect(liveRegion).not.toBeNull();
  });

  it("renders a <table> element for the stock data", () => {
    render(<App />);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("renders a row for each stock in the fixed state", () => {
    render(<App />);
    // Each stock symbol should appear in the table
    expect(screen.getByText("AAPL")).toBeInTheDocument();
    expect(screen.getByText("GOOGL")).toBeInTheDocument();
  });

  it("renders the header element", () => {
    render(<App />);
    expect(document.querySelector("header")).not.toBeNull();
  });

  it("renders the main element wrapping the table", () => {
    render(<App />);
    expect(document.querySelector("main")).not.toBeNull();
  });
});