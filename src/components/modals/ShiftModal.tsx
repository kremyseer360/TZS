import React, { useEffect, useState } from 'react';
import { Lock, LogOut, Printer, Unlock, Wallet } from 'lucide-react';
import type { CurrencyCode, DailyStats, ShiftRecord } from '../../types';
import { formatPrimaryMoney, formatSecondaryMoney } from '../../utils/helpers';

interface ShiftModalProps {
  open: boolean;
  mode: 'open' | 'close';
  blocking?: boolean;
  staffName: string;
  activeShift: ShiftRecord | null;
  todayStats: DailyStats;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose?: () => void;
  onLogout?: () => void;
  onConfirmOpen: (openingCashUsd: number) => Promise<void> | void;
  onConfirmClose: (params: {
    shift: ShiftRecord;
    closingCashUsd: number;
    expectedCashUsd: number;
    notes: string;
    printZReport: boolean;
    logoutAfter: boolean;
  }) => Promise<void> | void;
}

export const ShiftModal: React.FC<ShiftModalProps> = ({
  open,
  mode,
  blocking = false,
  staffName,
  activeShift,
  todayStats,
  primaryCurrency,
  exchangeRate,
  onClose,
  onLogout,
  onConfirmOpen,
  onConfirmClose,
}) => {
  const rate = exchangeRate || 1;
  const cur = primaryCurrency;

  const expectedCashUsd = activeShift
    ? Math.max(0, activeShift.openingCashUsd + todayStats.netDrawerCash)
    : 0;

  const [cashInput, setCashInput] = useState('0');
  const [notes, setNotes] = useState('');
  const [printZReport, setPrintZReport] = useState(true);
  const [logoutAfter, setLogoutAfter] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubmitting(false);
    setNotes('');
    if (mode === 'open') {
      setCashInput('0');
    } else if (activeShift) {
      const defVal =
        cur === 'SYP'
          ? Math.round(expectedCashUsd * rate)
          : Number(expectedCashUsd.toFixed(2));
      setCashInput(String(defVal));
      setPrintZReport(true);
      setLogoutAfter(true);
    }
  }, [open, mode, activeShift?.id, expectedCashUsd, cur, rate]);

  if (!open) return null;
  if (mode === 'close' && !activeShift) return null;

  const parsedInput = Math.max(0, parseFloat(cashInput) || 0);
  const enteredUsd = cur === 'SYP' ? parsedInput / rate : parsedInput;
  const varianceUsd = enteredUsd - expectedCashUsd;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      if (mode === 'open') {
        await onConfirmOpen(enteredUsd);
      } else if (activeShift) {
        await onConfirmClose({
          shift: activeShift,
          closingCashUsd: enteredUsd,
          expectedCashUsd,
          notes: notes.trim(),
          printZReport,
          logoutAfter,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center text-white ${
                mode === 'open'
                  ? 'bg-gradient-to-l from-emerald-500 to-teal-700'
                  : 'bg-gradient-to-l from-rose-600 to-purple-800'
              }`}
            >
              {mode === 'open' ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-black text-sm text-[#151942]">
                {mode === 'open' ? 'فتح وردية الصندوق وبدء الدوام' : 'إغلاق الوردية وانتهاء الدوام'}
              </h3>
              <p className="text-[11px] text-slate-500">الموظف الحالي: {staffName}</p>
            </div>
          </div>
          {!blocking && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer px-2 py-1"
            >
              إغلاق
            </button>
          )}
        </div>

        {mode === 'open' ? (
          <>
            {blocking && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 font-semibold leading-relaxed">
                لا يمكن استخدام نقطة البيع أو إجراء عمليات الصندوق قبل فتح وردية عمل جديدة. أدخل رصيد
                الافتتاح في الدرج للبدء.
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-[#151942]">
                رصيد افتتاح الدرج ({cur === 'SYP' ? 'ل.س' : '$'})
              </label>
              <div className="relative">
                <Wallet className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
                <input
                  type="number"
                  min={0}
                  step={cur === 'SYP' ? 5000 : 1}
                  autoFocus
                  value={cashInput}
                  onChange={(e) => setCashInput(e.target.value)}
                  className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-xl text-sm font-black tabular-nums outline-none focus:border-emerald-500"
                />
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                المعادل: {formatSecondaryMoney(enteredUsd, cur, rate)}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              {blocking && onLogout ? (
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>تسجيل خروج</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-700 hover:brightness-105 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
              >
                {submitting ? 'جاري فتح الوردية...' : 'فتح الوردية وبدء العمل'}
              </button>
            </div>
          </>
        ) : (
          activeShift && (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <div className="text-[10px] text-slate-500 font-bold">فتحها</div>
                  <div className="font-extrabold text-[#151942]">{activeShift.openedByName}</div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    {new Date(activeShift.openedAtMs).toLocaleTimeString('ar-SY', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-bold">الرصيد الافتتاحي</div>
                  <div className="font-extrabold text-[#151942] tabular-nums">
                    {formatPrimaryMoney(activeShift.openingCashUsd, cur, rate)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-bold">فواتير / مصاريف اليوم</div>
                  <div className="font-bold text-slate-700 tabular-nums">
                    {todayStats.dayInvoices.length} فاتورة · مصروف{' '}
                    {formatPrimaryMoney(todayStats.expTotal, cur, rate)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-bold">المتوقع في الصندوق</div>
                  <div className="font-black text-emerald-700 tabular-nums">
                    {formatPrimaryMoney(expectedCashUsd, cur, rate)}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-[#151942]">
                  المبلغ الفعلي المعدود في الدرج ({cur === 'SYP' ? 'ل.س' : '$'})
                </label>
                <input
                  type="number"
                  min={0}
                  step={cur === 'SYP' ? 5000 : 1}
                  autoFocus
                  value={cashInput}
                  onChange={(e) => setCashInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-black tabular-nums outline-none focus:border-purple-600"
                />
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-slate-500">
                    المعادل: {formatSecondaryMoney(enteredUsd, cur, rate)}
                  </span>
                  <span
                    className={`font-extrabold ${
                      Math.abs(varianceUsd) < 0.05
                        ? 'text-emerald-700'
                        : varianceUsd > 0
                        ? 'text-cyan-700'
                        : 'text-rose-600'
                    }`}
                  >
                    {Math.abs(varianceUsd) < 0.05
                      ? 'الدرج مطابق تماماً'
                      : varianceUsd > 0
                      ? `زيادة: +${formatPrimaryMoney(varianceUsd, cur, rate)}`
                      : `عجز: -${formatPrimaryMoney(Math.abs(varianceUsd), cur, rate)}`}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-600">
                  ملاحظات نهاية الدوام (اختياري)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: تم تسليم الدرج والمفاتيح..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-[#151942]">
                  <input
                    type="checkbox"
                    checked={printZReport}
                    onChange={(e) => setPrintZReport(e.target.checked)}
                    className="accent-purple-700"
                  />
                  <Printer className="w-3.5 h-3.5 text-purple-700" />
                  <span>طباعة تقرير الجرد (Z-Report) تلقائياً</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-bold text-rose-700">
                  <input
                    type="checkbox"
                    checked={logoutAfter}
                    onChange={(e) => setLogoutAfter(e.target.checked)}
                    className="accent-rose-600"
                  />
                  <LogOut className="w-3.5 h-3.5" />
                  <span>حفظ الحركات وتسجيل الخروج تلقائياً (انتهاء الدوام)</span>
                </label>
              </div>

              <div className="bg-cyan-50 border border-cyan-200 rounded-xl p-2.5 text-[11px] text-cyan-900 font-semibold">
                ملاحظة: في حال نسيان الإغلاق، يتم إغلاق الوردية تلقائياً بعد الساعة 12:00 ليلاً مع حفظ
                كامل الحركات.
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-l from-rose-600 to-purple-800 hover:brightness-105 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                >
                  {submitting
                    ? 'جاري الحفظ والإغلاق...'
                    : logoutAfter
                    ? 'حفظ وإغلاق الوردية + تسجيل خروج'
                    : 'حفظ وإغلاق الوردية'}
                </button>
              </div>
            </>
          )
        )}
      </form>
    </div>
  );
};
