/**
 * Accessibility integration tests using axe-core.
 *
 * These tests render the full <App> component tree and assert that
 * axe-core reports zero violations in both the initial (idle) state
 * and the error state (after evaluating an invalid expression).
 */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { expect, describe, it, beforeAll } from 'vitest';
import { App } from '../App';

// Extend vitest's expect with the jest-axe matcher
expect.extend(toHaveNoViolations);

// jest-axe uses a jest-compatible API; vitest is compatible here because
// vitest's expect is a superset of jest's expect for custom matchers.

describe('Accessibility — axe-core', () => {
  beforeAll(() => {
    // Suppress React act() warnings that can appear in test output when
    // aria-live regions update asynchronously.
    // This is a test-environment concern only.
  });

  it('has no axe violations on initial render', async () => {
    const { container } = render(<App />);

    // Allow any pending state updates to flush
    await act(async () => {});

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('has no axe violations in error state', async () => {
    const { container } = render(<App />);

    // Drive the calculator into error state by pressing = with no expression.
    // The EVALUATE action on an empty token list produces EMPTY_EXPRESSION error.
    await act(async () => {
      const equalsButton = screen.getByRole('button', { name: /equals/i });
      fireEvent.click(equalsButton);
    });

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('has no axe violations after a successful evaluation', async () => {
    const { container } = render(<App />);

    await act(async () => {
      // Enter "2 + 2"
      fireEvent.click(screen.getByRole('button', { name: /^2$/ }));
      fireEvent.click(screen.getByRole('button', { name: /^add$/i }));
      fireEvent.click(screen.getByRole('button', { name: /^2$/ }));
      fireEvent.click(screen.getByRole('button', { name: /equals/i }));
    });

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('display region has correct role and aria-label', async () => {
    render(<App />);

    await act(async () => {});

    const displayRegion = screen.getByRole('region', {
      name: 'Calculator display',
    });
    expect(displayRegion).toBeDefined();
  });

  it('DEG/RAD toggle has aria-pressed attribute', async () => {
    render(<App />);

    await act(async () => {});

    // Default angle mode is DEG, so aria-pressed should be false (RAD is not active)
    const angleButton = screen.getByRole('button', {
      name: /angle mode/i,
    });
    expect(angleButton).toBeDefined();
    // aria-pressed="false" when in DEG mode (RAD is not pressed)
    expect(angleButton.getAttribute('aria-pressed')).toBe('false');

    // Toggle to RAD
    await act(async () => {
      fireEvent.click(angleButton);
    });

    expect(angleButton.getAttribute('aria-pressed')).toBe('true');
  });

  it('non-AC/backspace buttons are aria-disabled in error state', async () => {
    render(<App />);

    // Enter error state
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /equals/i }));
    });

    // Digit buttons should be aria-disabled
    const btn1 = screen.getByRole('button', { name: /^1$/ });
    expect(btn1.getAttribute('aria-disabled')).toBe('true');

    // AC button must NOT be aria-disabled
    const acButton = screen.getByRole('button', { name: /all clear/i });
    expect(acButton.getAttribute('aria-disabled')).toBeNull();

    // Backspace button must NOT be aria-disabled
    const backspaceButton = screen.getByRole('button', { name: /backspace/i });
    expect(backspaceButton.getAttribute('aria-disabled')).toBeNull();
  });

  it('has no axe violations after toggling angle mode', async () => {
    const { container } = render(<App />);

    await act(async () => {
      const angleButton = screen.getByRole('button', { name: /angle mode/i });
      fireEvent.click(angleButton);
    });

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});