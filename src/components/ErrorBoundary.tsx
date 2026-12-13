import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CoursePace ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--cp-bg)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl p-6 space-y-4">
            <h1 className="text-xl font-semibold text-[var(--cp-text)]">Something went wrong</h1>
            <p className="text-sm text-[var(--cp-text-muted)] leading-relaxed">
              We hit an unexpected issue loading your study workspace. Reload the page to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-lg hover:bg-[var(--cp-accent-hover)] transition-colors whitespace-nowrap"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
