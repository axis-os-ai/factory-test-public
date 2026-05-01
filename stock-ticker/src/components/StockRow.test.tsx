import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { StockRow } from "./StockRow";
import type { StockTick } from "../use-ticker";

// Helper to build a StockTick fixture with overrides.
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

// Render a single StockRow inside a <table><tbody> so the DOM is valid.
function renderRow(stock: StockTick) {
  return render(
    <table>
      <tbody>
        <StockRow stock={stock} />
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// Cell content
// ---------------------------------------------------------------------------
describe("StockRow — cell content", () => {
  it("renders the stock symbol in the first cell", () => {
    renderRow(makeStock({ symbol: "GOOGL" }));
    expect(screen.getByText("GOOGL")).toBeInTheDocument();
  });

  it("renders the company name in the second cell", () => {
    renderRow(makeStock({ companyName: "Alphabet Inc." }));
    expect(screen.getByText("Alphabet Inc.")).toBeInTheDocument();
  });

  it("renders the formatted current price in the third cell", () => {
    renderRow(makeStock({ currentPrice: 142.57 }));
    expect(screen.getByText("$142.57")).toBeInTheDocument();
  });

  it("renders the formatted session change with arrow in the fourth cell", () => {
    renderRow(makeStock({ sessionChange: 3.5, tickDirection: "up" }));
    // The cell contains "▲ +3.50"
    expect(screen.getByText(/▲/)).toBeInTheDocument();
    expect(screen.getByText(/\+3\.50/)).toBeInTheDocument();
  });

  it("renders the formatted percent change in the fifth cell", () => {
    renderRow(makeStock({ sessionChangePercent: 2.0 }));
    expect(screen.getByText("+2.00%")).toBeInTheDocument();
  });

  it("renders a down arrow for a negative session change", () => {
    renderRow(
      makeStock({ sessionChange: -1.25, tickDirection: "down" })
    );
    expect(screen.getByText(/▼/)).toBeInTheDocument();
    expect(screen.getByText(/-1\.25/)).toBeInTheDocument();
  });

  it("renders no arrow for a neutral tick", () => {
    renderRow(
      makeStock({ sessionChange: 0, tickDirection: "neutral" })
    );
    // directionArrow("neutral") returns "" so no arrow character should appear
    const cells = document.querySelectorAll("td");
    expect(cells[3].textContent?.trim()).toBe("+0.00");
  });
});

// ---------------------------------------------------------------------------
// Direction CSS class
// ---------------------------------------------------------------------------
describe("StockRow — direction class", () => {
  it("applies the 'up' class when tickDirection is 'up'", () => {
    renderRow(makeStock({ tickDirection: "up" }));
    const row = document.querySelector("tr")!;
    expect(row.className).toMatch(/up/);
  });

  it("applies the 'down' class when tickDirection is 'down'", () => {
    renderRow(makeStock({ tickDirection: "down" }));
    const row = document.querySelector("tr")!;
    expect(row.className).toMatch(/down/);
  });

  it("applies the 'neutral' class when tickDirection is 'neutral'", () => {
    renderRow(makeStock({ tickDirection: "neutral" }));
    const row = document.querySelector("tr")!;
    expect(row.className).toMatch(/neutral/);
  });
});

// ---------------------------------------------------------------------------
// Flash class
// ---------------------------------------------------------------------------
describe("StockRow — flash class", () => {
  it("applies the flash class on initial render", () => {
    renderRow(makeStock());
    const row = document.querySelector("tr")!;
    expect(row.className).toMatch(/flash/);
  });

  it("removes the flash class after the animationend event fires", () => {
    renderRow(makeStock());
    const row = document.querySelector("tr")!;
    expect(row.className).toMatch(/flash/);

    fireEvent.animationEnd(row);

    expect(row.className).not.toMatch(/flash/);
  });

  it("re-applies the flash class when tickDirection changes", () => {
    const { rerender } = renderRow(makeStock({ tickDirection: "up" }));
    const row = document.querySelector("tr")!;

    // Clear the initial flash
    fireEvent.animationEnd(row);
    expect(row.className).not.toMatch(/flash/);

    // Re-render with a new tickDirection
    rerender(
      <table>
        <tbody>
          <StockRow stock={makeStock({ tickDirection: "down" })} />
        </tbody>
      </table>
    );

    expect(row.className).toMatch(/flash/);
  });

  it("does not re-apply flash when tickDirection stays the same", () => {
    const { rerender } = renderRow(makeStock({ tickDirection: "up" }));
    const row = document.querySelector("tr")!;

    // Clear the initial flash
    fireEvent.animationEnd(row);
    expect(row.className).not.toMatch(/flash/);

    // Re-render with the same tickDirection but a different price
    rerender(
      <table>
        <tbody>
          <StockRow
            stock={makeStock({ tickDirection: "up", currentPrice: 180.0 })}
          />
        </tbody>
      </table>
    );

    expect(row.className).not.toMatch(/flash/);
  });
});