import { Component, type ReactNode } from 'react';
import { Failed } from './States.tsx';

interface State {
  error: string | null;
}

/** Keeps a crash inside one part of the page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <Failed
        error={`This part stopped working. ${error}`}
        onRetry={() => this.setState({ error: null })}
      />
    );
  }
}
