import React from 'react';
import { WarningIcon, RefreshIcon } from './Icons.tsx';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'An unexpected error occurred.' };
  }

  componentDidCatch() {
    // Error captured for fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F3EF] dark:bg-[#0E0E0D] px-6 py-12">
          <div className="max-w-md w-full border border-[#111110] dark:border-[#F2F1EC] bg-white dark:bg-[#171715] p-8">
            <WarningIcon className="w-6 h-6 text-[#FF4F17] mb-4" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-[#111110] dark:text-[#F2F1EC]">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#5A5852] dark:text-[#9A988F] leading-relaxed">
              Quick Link encountered an unexpected view error. Your files were not cached or uploaded.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center gap-2 bg-[#111110] dark:bg-[#F2F1EC] px-5 py-2.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[44px]"
            >
              <RefreshIcon className="w-3.5 h-3.5" aria-hidden="true" />
              Reload Quick Link
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
