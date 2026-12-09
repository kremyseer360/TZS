import React, { useEffect, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserPlus,
} from 'lucide-react';
import type { StaffUser } from '../types';
import { TZS_TRANSPARENT_LOGO } from '../utils/logoProcessor';

interface AuthGateProps {
  loading: boolean;
  bootstrapOpen: boolean;
  firebaseEmail: string | null;
  staff: StaffUser | null;
  locked: boolean;
  authError: string;
  onUsernameLogin: (username: string, password: string) => Promise<void>;
  onClaimInitialAdmin: (params: {
    displayName: string;
    username: string;
    password: string;
  }) => Promise<void>;
  onGoogleLogin: () => void;
  onLogout: () => void;
  onUnlock: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  loading,
  bootstrapOpen,
  firebaseEmail,
  staff,
  locked,
  authError,
  onUsernameLogin,
  onClaimInitialAdmin,
  onGoogleLogin,
  onLogout,
  onUnlock,
}) => {
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<'login' | 'setup'>(bootstrapOpen ? 'setup' : 'login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('صاحب المحل');
  const [showPass, setShowPass] = useState(false);
  const [localError, setLocalError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (bootstrapOpen) {
      setMode('setup');
    } else {
      setMode('login');
    }
  }, [bootstrapOpen]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setBusy(true);
    try {
      await onUsernameLogin(username, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'تعذّر تسجيل الدخول.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (password !== confirmPassword) {
      setLocalError('كلمتا المرور غير متطابقتين.');
      return;
    }
    setBusy(true);
    try {
      await onClaimInitialAdmin({ displayName, username, password });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'تعذّر إنشاء حساب المدير.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B1026] flex items-center justify-center p-4" dir="rtl">
        <div className="text-center space-y-3">
          <img
            src={TZS_TRANSPARENT_LOGO}
            alt="TZS"
            className="h-16 w-auto mx-auto object-contain"
          />
          <div className="text-xs font-bold text-cyan-200">
            جاري الاتصال بالسحابة والتحقق من الحساب...
          </div>
        </div>
      </div>
    );
  }

  // Signed-out gate
  if (!firebaseEmail) {
    const shownError = localError || authError;
    return (
      <div
        className="min-h-screen bg-gradient-to-br from-[#0B1026] via-[#13193B] to-[#1B1246] flex items-center justify-center p-4"
        dir="rtl"
      >
        <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
          <div className="bg-gradient-to-l from-[#0B1026] to-[#1B1246] rounded-xl p-4 flex flex-col items-center gap-2 text-center">
            <img
              src={TZS_TRANSPARENT_LOGO}
              alt="تك زون ستور — TZS"
              className="h-16 w-auto object-contain"
            />
            <div className="text-white font-black text-base">تك زون ستور — TZS</div>
            <div className="text-[11px] text-cyan-200/85 font-semibold">
              نظام نقاط البيع وإدارة الصيانة السحابي
            </div>
          </div>

          {bootstrapOpen && (
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => {
                  setLocalError('');
                  setMode('setup');
                }}
                className={`py-2 rounded-lg font-extrabold cursor-pointer transition ${
                  mode === 'setup'
                    ? 'bg-[#151942] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                تجهيز المدير الأول
              </button>
              <button
                type="button"
                onClick={() => {
                  setLocalError('');
                  setMode('login');
                }}
                className={`py-2 rounded-lg font-extrabold cursor-pointer transition ${
                  mode === 'login'
                    ? 'bg-[#151942] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                لدي حساب مسبقاً
              </button>
            </div>
          )}

          {shownError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl p-3 leading-relaxed">
              {shownError}
            </div>
          )}

          {mode === 'setup' && bootstrapOpen ? (
            <form onSubmit={handleSetupSubmit} className="space-y-3 text-xs">
              <div className="bg-cyan-50 border border-cyan-200 text-[#151942] rounded-xl p-3 leading-relaxed">
                <div className="font-extrabold flex items-center gap-1.5 mb-1">
                  <ShieldCheck className="w-4 h-4 text-cyan-700" />
                  <span>التشغيل الأول: إنشاء حساب المدير العام</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  اختر اسم مستخدم وكلمة مرور للإدارة. ستتمكن بعدها من إضافة حسابات الكاشير والفنيين من داخل النظام.
                </p>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">اسم المدير الظاهر:</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="صاحب المحل"
                  className="w-full p-2.5 border border-slate-200 rounded-xl outline-none focus:border-cyan-500 font-bold"
                  required
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  اسم المستخدم (بالإنجليزية بدون مسافات):
                </label>
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full p-2.5 border border-slate-200 rounded-xl font-mono outline-none focus:border-cyan-500"
                  required
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  كلمة المرور (6 أحرف أو أرقام على الأقل):
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showPass ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full p-2.5 pl-10 border border-slate-200 rounded-xl font-mono outline-none focus:border-cyan-500"
                    required
                    minLength={6}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute left-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="إظهار أو إخفاء كلمة المرور"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">تأكيد كلمة المرور:</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full p-2.5 border border-slate-200 rounded-xl font-mono outline-none focus:border-cyan-500"
                  required
                  minLength={6}
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 bg-gradient-to-l from-cyan-500 to-purple-700 hover:brightness-105 disabled:opacity-60 text-white font-extrabold rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <UserPlus className="w-4 h-4" />
                <span>{busy ? 'جاري إنشاء الحساب...' : 'حفظ حساب المدير والدخول'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-3 text-xs">
              <div className="text-center space-y-1">
                <h2 className="font-black text-sm text-[#151942]">تسجيل دخول الموظفين والإدارة</h2>
                <p className="text-[11px] text-slate-500">
                  أدخل اسم المستخدم وكلمة المرور للوصول إلى السحابة حسب صلاحيات دورك.
                </p>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">اسم المستخدم:</label>
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin أو ahmed1"
                  className="w-full p-2.5 border border-slate-200 rounded-xl font-mono outline-none focus:border-cyan-500"
                  required
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">كلمة المرور:</label>
                <div className="relative flex items-center">
                  <input
                    type={showPass ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full p-2.5 pl-10 border border-slate-200 rounded-xl font-mono outline-none focus:border-cyan-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute left-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="إظهار أو إخفاء كلمة المرور"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 bg-gradient-to-l from-cyan-500 to-purple-700 hover:brightness-105 disabled:opacity-60 text-white font-extrabold rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <KeyRound className="w-4 h-4" />
                <span>{busy ? 'جاري التحقق...' : 'دخول باسم المستخدم'}</span>
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <button
              type="button"
              onClick={onGoogleLogin}
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-[#151942] font-bold rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>أو الدخول السريع بحساب Google المالك</span>
            </button>

            <div className="text-[11px] text-slate-400 text-center">
              محمي بقواعد صلاحيات السيرفر وسجل مراقبة العمليات
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Signed-in but not yet authorized / suspended
  if (!staff || !staff.active) {
    return (
      <div
        className="min-h-screen bg-gradient-to-br from-[#0B1026] via-[#13193B] to-[#1B1246] flex items-center justify-center p-4"
        dir="rtl"
      >
        <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="font-black text-base text-[#151942]">
            {staff && !staff.active
              ? 'تم إيقاف هذا الحساب مؤقتاً'
              : 'الحساب بانتظار تفعيل الصلاحية من المدير'}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {staff && !staff.active
              ? 'يرجى مراجعة مدير متجر تك زون ستور لإعادة تفعيل حسابك.'
              : 'هذا الحساب غير مسجل في قائمة الموظفين المفعّلين حالياً:'}
          </p>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="font-mono font-bold text-[#151942] truncate" dir="ltr">
              {firebaseEmail}
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(firebaseEmail).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Copy className="w-3 h-3" />
              <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 py-2.5 bg-[#151942] hover:bg-[#232966] text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              تحديث الحالة
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تبديل الحساب</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Quick Counter Lock overlay
  if (locked) {
    return (
      <div
        className="fixed inset-0 bg-[#0B1026]/95 backdrop-blur-md z-50 flex items-center justify-center p-4"
        dir="rtl"
      >
        <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 border border-purple-200 text-purple-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-black text-base text-[#151942]">الشاشة مقفلة مؤقتاً</h3>
            <p className="text-xs text-slate-500 mt-1">
              الحساب النشط: <strong>{staff.displayName}</strong> ·{' '}
              <span className="font-mono" dir="ltr">
                {staff.username ? `@${staff.username}` : staff.email}
              </span>
            </p>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={onUnlock}
              className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>فتح القفل والمتابعة ({staff.displayName})</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تسجيل خروج لتبديل الموظف</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
