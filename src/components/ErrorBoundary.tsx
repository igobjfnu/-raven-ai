import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RavenLogo } from './RavenLogo';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع في التطبيق.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-dvh w-full bg-[#050811] text-slate-100 flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-[#0B1221] border border-[#1E2D4A] rounded-2xl p-8 text-center space-y-5">
            <div className="flex justify-center">
              <RavenLogo size={56} />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-xl font-bold text-white">
                حدث تعذر مؤقت في الجلسة
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                واجهت واجهة RAVEN خطأً غير متوقع أثناء المزامنة. يمكنك إعادة تحميل الجلسة للمتابعة.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full py-2.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
