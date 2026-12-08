import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let msg = error.message || 'حدث خطأ غير متوقع في النظام.';
    if (msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED')) {
      msg = 'لا تملك صلاحية تنفيذ هذه العملية أو الوصول إلى هذه البيانات حسب قيود الحساب.';
    } else if (msg.startsWith('{') && msg.includes('operationType')) {
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed.error?.includes('permission')) {
          msg = 'تم رفض العملية من قواعد الأمان السحابية لأنها تتجاوز صلاحيات حسابك الحالي.';
        } else if (parsed.error) {
          msg = parsed.error;
        }
      } catch {
        // keep original msg
      }
    }
    return { hasError: true, message: msg };
  }

  componentDidCatch(error: Error): void {
    console.error('TZS ErrorBoundary:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="font-black text-base text-[#151942]">تنبيه النظام السحابي</h2>
            <p className="text-xs text-slate-600 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 bg-[#151942] hover:bg-[#232966] text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة تحميل النظام</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
