import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'Unexpected application error';
    return { hasError: true, errorMessage: msg };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          data-testid="app-error-boundary"
          className="min-h-screen w-full bg-[#09101C] text-[#F4F7FA] flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full rounded-2xl border border-rose-500/45 bg-[#101A2C] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-bold text-[#F4F7FA]">
                  HendeseLab EDA — Kurtarma Modu / Recovery Mode
                </h1>
                <p className="text-xs text-slate-300 mt-1">
                  Beklenmeyen bir arayüz hatası yakalandı. Verileriniz korunmuştur; görünümü sıfırlayıp devam edebilirsiniz.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#09101C] border border-slate-700/70 font-mono text-xs text-rose-300 break-words">
              {this.state.errorMessage || 'Unknown rendering error'}
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                data-testid="error-boundary-recover-btn"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-600 bg-slate-800 text-xs font-semibold text-slate-100 hover:border-[#20B1C8]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Devam Et / Recover
              </button>
              <button
                type="button"
                data-testid="error-boundary-reload-btn"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#20B1C8] text-[#07101C] text-xs font-bold hover:brightness-110"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Yeniden Yükle / Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
