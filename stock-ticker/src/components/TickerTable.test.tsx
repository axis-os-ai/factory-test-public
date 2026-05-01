import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { TickerTable } from "./TickerTable";
import type { StockTick } from "../use-ticker";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeStock(overrides: Partial<StockTick> = {}): StockTick {
  return {
    symbol: "AAPL",
    companyName: "Apple Inc.",
    currentPrice: 178.5,
    initialPrice: 175.0,
    sessionChange: 3.5,
    sessionChangePercent: 2.0,
    tickDirection: "up",
    ...overrides,
  };
}

const SAMPLE_STOCKS: StockTick[] = [
  makeStock({ symbol: "AAPL", companyName: "Apple Inc." }),
  makeStock({ symbol: "GOOGL", companyName: "Alphabet Inc." }),
  makeStock({ symbol: "MSFT", companyName: "Microsoft Corp." }),
];

// ---------------------------------------------------------------------------
// Header columns
// ---------------------------------------------------------------------------

describe("TickerTable — header columns", () => {
  it("renders exactly five column headers", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    const headers = screen.getAllByRole("columnheader");
    expect(headers).toHaveLength(5);
  });

  it("renders the Symbol column header", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    expect(screen.getByRole("columnheader", { name: "Symbol" })).toBeInTheDocument();
  });

  it("renders the Company column header", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    expect(screen.getByRole("columnheader", { name: "Company" })).toBeInTheDocument();
  });

  it("renders the Price column header", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    expect(screen.getByRole("columnheader", { name: "Price" })).toBeInTheDocument();
  });

  it("renders the Change column header", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    expect(screen.getByRole("columnheader", { name: "Change" })).toBeInTheDocument();
  });

  it("renders the % Change column header", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    expect(screen.getByRole("columnheader", { name: "% Change" })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Row count
// ---------------------------------------------------------------------------

describe("TickerTable — row count", () => {
  it("renders one data row per stock", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    const tbody = document.querySelector("tbody")!;
    // Each StockRow renders a <tr>; count only tbody rows to exclude the header.
    const rows = within(tbody).getAllByRole("row");
    expect(rows).toHaveLength(SAMPLE_STOCKS.length);
  });

  it("renders the correct number of rows for a single stock", () => {
    render(<TickerTable stocks={[makeStock()]} />);
    const tbody = document.querySelector("tbody")!;
    const rows = within(tbody).getAllByRole("row");
    expect(rows).toHaveLength(1);
  });

  it("renders the correct number of rows for ten stocks", () => {
    const tenStocks = Array.from({ length: 10 }, (_, i) =>
      makeStock({ symbol: `SYM${i}`, companyName: `Company ${i}` })
    );
    render(<TickerTable stocks={tenStocks} />);
    const tbody = document.querySelector("tbody")!;
    const rows = within(tbody).getAllByRole("row");
    expect(rows).toHaveLength(10);
  });

  it("renders each stock's symbol in its row", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    expect(screen.getByText("AAPL")).toBeInTheDocument();
    expect(screen.getByText("GOOGL")).toBeInTheDocument();
    expect(screen.getByText("MSFT")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

describe("TickerTable — empty state", () => {
  it("renders the empty-state message when stocks array is empty", () => {
    render(<TickerTable stocks={[]} />);
    expect(screen.getByText("No stocks to display.")).toBeInTheDocument();
  });

  it("renders exactly one row in tbody when stocks array is empty", () => {
    render(<TickerTable stocks={[]} />);
    const tbody = document.querySelector("tbody")!;
    const rows = within(tbody).getAllByRole("row");
    expect(rows).toHaveLength(1);
  });

  it("does not render the empty-state message when stocks are present", () => {
    render(<TickerTable stocks={SAMPLE_STOCKS} />);
    expect(screen.queryByText("No stocks to display.")).not.toBeInTheDocument();
  });
});