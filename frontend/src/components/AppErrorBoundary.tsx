import React from 'react';

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected application error',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[AppErrorBoundary]', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="app-fallback-screen">
        <div className="glass-card app-fallback-card">
          <div className="app-fallback-eyebrow">Application Error</div>
          <h1>Something went wrong</h1>
          <p className="text-muted">
            The app hit an unexpected frontend error. Reload to recover, or check the browser console if this keeps happening.
          </p>
          <div className="app-fallback-detail">{this.state.errorMessage}</div>
          <div className="app-fallback-actions">
            <button className="btn btn-primary" onClick={this.handleReload}>Reload App</button>
          </div>
        </div>
      </div>
    );
  }
}
