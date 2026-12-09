import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || '发生了意外错误',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Workbench ErrorBoundary caught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      let friendly = '工作台遇到了一点小问题，本地数据依然安全。';
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.operationType) {
          friendly = `云端同步权限或网络校验异常（${parsed.operationType} · ${parsed.path || 'Firestore'}），请检查登录状态后重试。`;
        }
      } catch {
        // standard runtime error
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--canvas)] text-[var(--ink)]">
          <div className="max-w-md w-full rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-7">
            <h1 className="font-serif-display text-xl font-bold mb-2">页面暂时中断</h1>
            <p className="text-sm text-[var(--soft-ink)] leading-relaxed mb-5">{friendly}</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-[var(--accent)] hover:opacity-90 transition-opacity"
              >
                重试恢复
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-[var(--line)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] transition-colors"
              >
                刷新工作台
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
