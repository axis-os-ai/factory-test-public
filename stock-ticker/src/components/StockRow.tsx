import React, { useRef, useState, useEffect } from "react";
import type { StockTick } from "../use-ticker";
import { formatPrice, formatChange, formatPercent, directionArrow } from "../formatters";
import styles from "./StockRow.module.css";

interface StockRowProps {
  stock: StockTick;
}

function StockRowInner({ stock }: StockRowProps) {
  const {
    symbol,
    companyName,
    currentPrice,
    sessionChange,
    sessionChangePercent,
    tickDirection,
  } = stock;

  // Track the previous tickDirection so we can detect changes and re-trigger flash.
  const prevDirectionRef = useRef<string | null>(null);

  // Flash is active on the very first render and whenever tickDirection changes.
  const [isFlashing, setIsFlashing] = useState(true);

  useEffect(() => {
    if (prevDirectionRef.current !== tickDirection) {
      prevDirectionRef.current = tickDirection;
      setIsFlashing(true);
    }
  });

  const directionClass =
    tickDirection === "up"
      ? styles.up
      : tickDirection === "down"
      ? styles.down
      : styles.neutral;

  const rowClassName = [
    directionClass,
    isFlashing ? styles.flash : "",
  ]
    .filter(Boolean)
    .join(" ");

  function handleAnimationEnd() {
    setIsFlashing(false);
  }

  return (
    <tr className={rowClassName} onAnimationEnd={handleAnimationEnd}>
      <td>{symbol}</td>
      <td>{companyName}</td>
      <td>{formatPrice(currentPrice)}</td>
      <td>
        {directionArrow(tickDirection)} {formatChange(sessionChange)}
      </td>
      <td>{formatPercent(sessionChangePercent)}</td>
    </tr>
  );
}

export const StockRow = React.memo(StockRowInner);