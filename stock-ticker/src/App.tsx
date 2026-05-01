import React from "react";
import { useTicker } from "./use-ticker";
import ErrorBoundary from "./components/ErrorBoundary";
import { TickerTable } from "./components/TickerTable";
import styles from "./App.module.css";

function App() {
  const { stocks, lastUpdated } = useTicker();

  const timeString = lastUpdated.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <div className={styles.appShell}>
      <header className={styles.header}>
        <h1 className={styles.title}>Live Stock Ticker</h1>
        <div
          aria-live="polite"
          aria-atomic="true"
          className={styles.timestamp}
        >
          Last updated: <time dateTime={lastUpdated.toISOString()}>{timeString}</time>
        </div>
      </header>
      <main className={styles.main}>
        <ErrorBoundary>
          <TickerTable stocks={stocks} />
        </ErrorBoundary>
      </main>
    </div>
  );
}

export default App;