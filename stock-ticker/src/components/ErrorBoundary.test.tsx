import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ErrorBoundary from "./ErrorBoundary";

// A component that unconditionally throws during render
function ThrowingChild(): React.ReactElement {
  throw new Error("Test render error");
}

describe("ErrorBoundary", () => {
  // Suppress the expected console.error output from React and ErrorBoundary
  // so test output stays clean
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("renders children when there is no error", () => {
    render(
      <ErrorBoundary>
        <p>Normal content</p>
      </ErrorBoundary>
    );
    expect(screen.getByText("Normal content")).toBeInTheDocument();
  });

  it("renders the recovery UI when a child throws", () => {
    render(
      <ErrorBoundary>
        <ThrowingChild />
      </ErrorBoundary>
    );

    // The recovery container must be present
    const alertContainer = screen.getByRole("alert");
    expect(alertContainer).toBeInTheDocument();
  });

  it("displays an error message when a child throws", () => {
    render(
      <ErrorBoundary>
        <ThrowingChild />
      </ErrorBoundary>
    );

    // The error message from the thrown Error should appear
    expect(screen.getByText("Test render error")).toBeInTheDocument();
  });

  it("renders a Refresh Page button when a child throws", () => {
    render(
      <ErrorBoundary>
        <ThrowingChild />
      </ErrorBoundary>
    );

    const refreshButton = screen.getByRole("button", { name: /refresh page/i });
    expect(refreshButton).toBeInTheDocument();
  });

  it("logs the error to console.error via componentDidCatch", () => {
    render(
      <ErrorBoundary>
        <ThrowingChild />
      </ErrorBoundary>
    );

    // At least one call should include our sentinel message
    const calls = consoleErrorSpy.mock.calls;
    const caught = calls.some((args) =>
      String(args[0]).includes("ErrorBoundary caught an error")
    );
    expect(caught).toBe(true);
  });
});