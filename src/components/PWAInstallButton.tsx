import React, { useState } from 'react';
import { CheckCircle2, MonitorDown, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isDesktopExeApp } from '../utils/printerBridge';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isDesktopExeApp()) {
    return null;
  }

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>يعمل الآن كتطبيق سطح مكتب مستقل</span>
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="تثبيت نظام TZS كتطبيق كمبيوتر على سطح المكتب"
        className={
          variant === 'card'
            ? 'px-4 py-2 rounded-xl bg-[#151942] hover:bg-[#232966] text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition'
            : 'px-2.5 py-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition'
        }
      >
        <MonitorDown className="w-3.5 h-3.5 text-cyan-300" />
        <span>تثبيت التطبيق</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        title="طريقة تثبيت التطبيق على سطح المكتب أو الهاتف"
        className={
          variant === 'card'
            ? 'px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition'
            : 'px-2.5 py-1.5 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition'
        }
      >
        {isIOS ? (
          <Smartphone className="w-3.5 h-3.5 text-cyan-300" />
        ) : (
          <MonitorDown className="w-3.5 h-3.5 text-cyan-300" />
        )}
        <span>تثبيت على الجهاز</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 border border-slate-200 shadow-xl text-right">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-extrabold text-sm text-[#151942]">
                تثبيت نظام TZS كتطبيق كمبيوتر مستقل
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <div className="text-xs text-slate-700 space-y-2 leading-relaxed">
                <p>1. اضغط على زر <strong>المشاركة (Share)</strong> أسفل متصفح Safari.</p>
                <p>2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</p>
              </div>
            ) : (
              <div className="text-xs text-slate-700 space-y-2 leading-relaxed">
                <p>
                  في متصفح <strong>Google Chrome</strong> أو <strong>Microsoft Edge</strong> على ويندوز:
                </p>
                <p>
                  1. اضغط على أيقونة التثبيت في شريط العنوان بالأعلى أو قائمة المتصفح (<strong>⋮</strong> ← <strong>التطبيقات / Apps</strong> ← <strong>تثبيت هذا الموقع كتطبيق</strong>).
                </p>
                <p>
                  2. سيظهر اختصار <strong>TZS Store</strong> مباشرة على سطح المكتب وشريط المهام بدون أشرطة المتصفح، وسيحتفظ بتسجيل الدخول خلال الدوام.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 rounded-xl bg-[#151942] hover:bg-[#232966] text-white text-xs font-extrabold cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};
