import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Desi Muchads ERP ErrorBoundary:', error);
  }

  private handleResetBoundary = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleClearLocalCacheAndReload = () => {
    try {
      window.localStorage.removeItem('meridian_erp_workspace_v4');
      window.localStorage.removeItem('meridian_erp_sandbox_v3');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      let displayDetail = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.error) {
          displayDetail = `${parsed.error} (${parsed.operationType} on ${parsed.path ?? 'database'})`;
        }
      } catch {
        // plain error string
      }

      return (
        <div className="min-h-screen studio-grid-bg flex items-center justify-center p-4 sm:p-6 text-[#14121E]">
          <div className="max-w-lg w-full studio-card p-6 sm:p-8 space-y-5 bg-white">
            <div className="flex items-start gap-3">
              <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#14121E] bg-[#FFE4E6] text-[#E11D48] shadow-[2px_2px_0_#14121E]">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-xl font-extrabold text-[#14121E]">
                  Workspace Recovery Mode
                </h1>
                <p className="text-xs sm:text-sm text-[#58546B] mt-1 leading-relaxed">
                  Desi Muchads ERP caught an unexpected rendering or sync error. Your cloud records
                  in Firebase remain safe.
                </p>
              </div>
            </div>

            <div className="rounded-xl border-2 border-[#14121E]/20 bg-[#F5F2EB] p-3 text-xs font-mono text-[#14121E] break-words">
              {displayDetail}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={this.handleResetBoundary}
                className="studio-btn-primary px-4 py-2 text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="studio-btn-outline px-4 py-2 text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reload App
              </button>
              <button
                type="button"
                onClick={this.handleClearLocalCacheAndReload}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#14121E] bg-[#FFF1F2] px-3.5 py-2 text-xs font-bold text-[#9F1239] hover:bg-[#FFE4E6] transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Local Cache
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
