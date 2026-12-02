import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { getReadableErrorMessage } from '../firebase/firestoreError';
import { Button } from './Button';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const readableMessage = getReadableErrorMessage(
        this.state.error,
        'A rendering or database permission error occurred.'
      );
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-xl border border-slate-200 bg-white p-8">
            <div className="flex items-center gap-3 text-red-700">
              <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
              <h1 className="text-lg font-semibold text-slate-900">Workspace Interrupted</h1>
            </div>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">{readableMessage}</p>
            <div className="mt-6 flex items-center gap-3">
              <Button
                variant="primary"
                leftIcon={<RotateCcw className="h-4 w-4" />}
                onClick={() => window.location.reload()}
              >
                Reload Application
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
