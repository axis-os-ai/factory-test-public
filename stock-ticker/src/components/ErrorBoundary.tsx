import React from "react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  private errorContainerRef: React.RefObject<HTMLDivElement>;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
    this.errorContainerRef = React.createRef<HTMLDivElement>();
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error ? error.message : "An unexpected error occurred.";
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  componentDidUpdate(_prevProps: ErrorBoundaryProps, prevState: ErrorBoundaryState): void {
    // Move focus to the error container when the error state first becomes true
    if (!prevState.hasError && this.state.hasError) {
      this.errorContainerRef.current?.focus();
    }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          ref={this.errorContainerRef}
          tabIndex={-1}
          style={{ padding: "2rem", textAlign: "center" }}
        >
          <h2>Something went wrong.</h2>
          <p>
            {this.state.errorMessage ??
              "The ticker encountered an unexpected error."}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
          >
            Refresh Page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;