import React from "react";
import type { StockTick } from "../use-ticker";
import { StockRow } from "./StockRow";
import styles from "./TickerTable.module.css";

interface TickerTableProps {
  stocks: StockTick[];
}

export function TickerTable({ stocks }: TickerTableProps) {
  return (
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <caption className={styles.caption}>Live Stock Ticker</caption>
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">Company</th>
            <th scope="col">Price</th>
            <th scope="col">Change</th>
            <th scope="col">% Change</th>
          </tr>
        </thead>
        <tbody>
          {stocks.length === 0 ? (
            <tr>
              <td colSpan={5} className={styles.emptyState}>
                No stocks to display.
              </td>
            </tr>
          ) : (
            stocks.map((stock) => (
              <StockRow key={stock.symbol} stock={stock} />
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}