import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <Card className="p-6 max-w-xl mx-auto my-8 border-[var(--border-accent)] space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[var(--accent-bad-soft)] text-[var(--accent-bad)] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                View failed to render
              </h2>
              <p className="text-xs font-mono-num text-[var(--accent-bad)] break-words">
                {this.state.error?.message || 'Unexpected UI error'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                this.setState({ error: null });
                this.props.onReset?.();
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload View
            </Button>
          </div>
        </Card>
      );
    }
    return this.props.children;
  }
}
