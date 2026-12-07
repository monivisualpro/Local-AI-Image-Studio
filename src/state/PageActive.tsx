import React, { createContext, useContext } from 'react';

/** Pages that keep their work while hidden are told here whether they are the visible one (so hidden pages ignore the keyboard). */
const PageActiveContext = createContext(true);
export const PageActiveProvider = PageActiveContext.Provider;
export const useIsActive = () => useContext(PageActiveContext);

/** A crash in one page must not blank the whole app or throw away the other pages' work. */
export class PageErrorBoundary extends React.Component<{ name: string; children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: React.ErrorInfo) { console.error(`[${this.props.name}] page crashed:`, error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" data-testid="page-crashed" className="h-full flex items-center justify-center p-6">
        <div className="max-w-md rounded-[16px] border border-line bg-panel p-5 space-y-3 text-xs text-dim">
          <div className="text-sm font-semibold text-ink">{this.props.name} hit a problem</div>
          <div>The other tabs and their work are untouched. Details: <span className="font-mono text-ink break-words">{this.state.error.message}</span></div>
          <button className="px-3 py-1.5 rounded-[10px] bg-accent text-base font-semibold" onClick={() => this.setState({ error: null })}>Try again</button>
        </div>
      </div>
    );
  }
}
