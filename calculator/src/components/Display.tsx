import type { AngleMode } from '../engine/types';

interface DisplayProps {
  displayExpression: string;
  displayResult: string;
  mode: 'input' | 'result' | 'error';
  angleMode: AngleMode;
  memory: number;
}

export function Display({
  displayExpression,
  displayResult,
  mode,
  angleMode,
  memory,
}: DisplayProps) {
  const isError = mode === 'error';
  const hasMemory = memory !== 0;

  return (
    <div
      className={`display${isError ? ' display--error' : ''}`}
      role="region"
      aria-label="Calculator display"
    >
      {/* Status bar: angle mode indicator + memory indicator */}
      <div className="display__status" aria-hidden="true">
        <span
          className={`display__indicator${hasMemory ? ' display__indicator--visible' : ''}`}
        >
          M
        </span>
        <span className="display__indicator display__indicator--visible">
          {angleMode}
        </span>
      </div>

      {/* Expression row — announces changes politely (non-interruptive) */}
      <div
        className="display__expression"
        aria-live="polite"
        aria-atomic="true"
        aria-label={`Expression: ${displayExpression || 'empty'}`}
      >
        {displayExpression || '\u00a0'}
      </div>

      {/* Result row — announces changes assertively (interrupts if needed) */}
      <div
        className="display__result"
        aria-live="assertive"
        aria-atomic="true"
        aria-label={`Result: ${isError ? 'Error' : displayResult}`}
      >
        {isError ? 'Error' : displayResult}
      </div>
    </div>
  );
}