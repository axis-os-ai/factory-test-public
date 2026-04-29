import styles from './Display.module.css';
import type { CalculatorState } from '../state/types';

interface DisplayProps {
  displayExpression: CalculatorState['displayExpression'];
  displayResult: CalculatorState['displayResult'];
  mode: CalculatorState['mode'];
  angleMode: CalculatorState['angleMode'];
  memory: CalculatorState['memory'];
}

export function Display({
  displayExpression,
  displayResult,
  mode,
  angleMode,
  memory,
}: DisplayProps) {
  const isError = mode === 'error';

  return (
    <div
      role="region"
      aria-label="Calculator display"
      className={`${styles.display}${isError ? ` ${styles.displayError}` : ''}`}
    >
      {/* Top indicator row: angle mode + memory */}
      <div className={styles.indicators} aria-hidden="true">
        <span className={styles.angleMode}>{angleMode}</span>
        {memory !== 0 && (
          <span className={styles.memoryIndicator}>M</span>
        )}
      </div>

      {/* Expression row — polite live region so screen readers announce
          each token append without interrupting ongoing speech */}
      <div
        className={styles.expressionRow}
        aria-live="polite"
        aria-atomic="true"
        aria-label={`Expression: ${displayExpression || 'empty'}`}
      >
        {displayExpression || '\u00a0'}
      </div>

      {/* Result row — assertive live region so the evaluated result is
          announced immediately, overriding any queued speech */}
      <div
        className={styles.resultRow}
        aria-live="assertive"
        aria-atomic="true"
        aria-label={isError ? 'Error' : `Result: ${displayResult}`}
      >
        {isError ? 'Error' : displayResult}
      </div>
    </div>
  );
}