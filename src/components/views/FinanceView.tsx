import React, { useMemo, useState } from 'react';
import { Check, Download, Edit3, Lock, Printer, Trash2, Unlock, Wallet, X } from 'lucide-react';
import type { Debt, Expense, ShiftRecord, StaffRole, StoreState } from '../../types';
import { exportDebtsCsv, exportExpensesCsv } from '../../utils/autoBackup';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  getCumulativeProfit,
  getDailyStats,
  getDebtPaidAmount,
  getDebtRemaining,
  toLocalDateStr,
} from '../../utils/helpers';

interface FinanceViewProps {
  state: StoreState;
  shifts: ShiftRecord[];
  userRole: StaffRole;
  onAddExpense: (title: string, amountUsd: number) => void;
  onUpdateExpense: (exp: Expense, title: string, amountUsd: number) => void;
  onDeleteExpense: (exp: Expense) => void;
  onDeleteDebt: (debt: Debt) => void;
  onOpenDebtPayment: (debt: Debt) => void;
  onPrintZReport: (dateStr: string) => void;
  onOpenShift: (openingCashUsd: number) => void;
  onRequestCloseShift: () => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  state,
  shifts,
  userRole,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onDeleteDebt,
  onOpenDebtPayment,
  onPrintZReport,
  onOpenShift,
  onRequestCloseShift,
}) => {
  const [zDate, setZDate] = useState(() => toLocalDateStr(Date.now()));
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [shiftCashInput, setShiftCashInput] = useState('');
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [editExpTitle, setEditExpTitle] = useState('');
  const [editExpAmount, setEditExpAmount] = useState('');

  const cur = state.settings.primaryCurrency;
  const rate = state.settings.exchangeRate || 1;
  const privacyClass = state.settings.privacy ? 'privacy-blur' : '';
  const isAdmin = userRole === 'admin';

  const z = useMemo(() => getDailyStats(state, zDate), [state, zDate]);
  const cumulative = useMemo(() => getCumulativeProfit(state), [state]);
  const activeShift = useMemo(() => shifts.find((s) => s.status === 'open') || null, [shifts]);

  const handleAddExp = () => {
    const raw = parseFloat(expAmount) || 0;
    if (!expTitle.trim() || raw <= 0) return;
    const amountUsd = cur === 'SYP' ? raw / rate : raw;
    onAddExpense(expTitle.trim(), amountUsd);
    setExpTitle('');
    setExpAmount('');
  };

  const handleOpenShiftSubmit = () => {
    const raw = parseFloat(shiftCashInput) || 0;
    const usd = Math.max(0, cur === 'SYP' ? raw / rate : raw);
    onOpenShift(usd);
    setShiftCashInput('');
  };

  const startEditExpense = (exp: Expense) => {
    setEditingExpId(exp.id);
    setEditExpTitle(exp.title);
    setEditExpAmount(
      cur === 'SYP' ? String(Math.round(exp.amount * rate)) : String(Number(exp.amount.toFixed(2)))
    );
  };

  const saveEditExpense = (exp: Expense) => {
    const raw = parseFloat(editExpAmount) || 0;
    if (!editExpTitle.trim() || raw <= 0) return;
    const usd = cur === 'SYP' ? raw / rate : raw;
    onUpdateExpense(exp, editExpTitle.trim(), usd);
    setEditingExpId(null);
  };

  return (
    <section className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-sm text-[#151942]">
            تقرير الجرد اليومي وإغلاق الصندوق (Z-Report)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            ملخص حركة اليوم الدقيقة بدون أي تكرار (كاش، شام كاش، سيريتل/MTN، تحصيلات الذمم، ومصاريف) مع الطباعة 80mm.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={zDate}
            onChange={(e) => setZDate(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white font-bold"
          />
          <button
            type="button"
            onClick={() => onPrintZReport(zDate)}
            className="bg-[#151942] hover:bg-[#232966] text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>طباعة تقرير الجرد 8 سم</span>
          </button>
        </div>
      </div>

      {/* Shift Open / Close Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-extrabold text-[#151942] flex items-center gap-1.5">
              {activeShift ? (
                <Unlock className="w-4 h-4 text-emerald-600" />
              ) : (
                <Lock className="w-4 h-4 text-amber-600" />
              )}
              <span>
                {activeShift
                  ? `وردية مفتوحة حالياً · بدأها: ${activeShift.openedByName}`
                  : 'الوردية مغلقة حالياً — افتح وردية لبدء البيع وحركات الصندوق'}
              </span>
            </div>
            {activeShift && (
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                الرصيد الافتتاحي: {formatPrimaryMoney(activeShift.openingCashUsd, cur, rate)} ·
                المتوقع الآن في الدرج:{' '}
                <strong className="text-[#151942]">
                  {formatPrimaryMoney(
                    Math.max(0, activeShift.openingCashUsd + z.netDrawerCash),
                    cur,
                    rate
                  )}
                </strong>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!activeShift ? (
              <>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={shiftCashInput}
                  onChange={(e) => setShiftCashInput(e.target.value)}
                  placeholder={`رصيد افتتاح الدرج (${cur === 'SYP' ? 'ل.س' : '$'})`}
                  className="w-44 px-3 py-1.5 border border-slate-200 rounded-lg tabular-nums outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  onClick={handleOpenShiftSubmit}
                  className="px-4 py-1.5 rounded-xl font-bold text-white cursor-pointer bg-emerald-600 hover:bg-emerald-700"
                >
                  فتح وردية
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onRequestCloseShift}
                className="px-4 py-2 rounded-xl font-bold text-white cursor-pointer bg-rose-600 hover:bg-rose-700"
              >
                إغلاق الوردية وإنهاء الدوام
              </button>
            )}
          </div>
        </div>

        {shifts.filter((s) => s.status === 'closed').length > 0 && (
          <div className="border-t border-slate-100 pt-2.5">
            <div className="text-[11px] font-bold text-slate-500 mb-1.5">آخر الورديات المغلقة:</div>
            <div className="flex flex-wrap gap-2">
              {shifts
                .filter((s) => s.status === 'closed')
                .slice(0, 4)
                .map((s) => (
                  <div
                    key={s.id}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11px] text-slate-700"
                  >
                    <span className="font-bold text-[#151942]">{s.openedByName}</span> ·{' '}
                    <span className="tabular-nums">
                      فعلي: {formatPrimaryMoney(s.closingCashUsd || 0, cur, rate)}
                    </span>
                    {s.closedAtMs && (
                      <span className="text-slate-400 mr-1.5 tabular-nums">
                        ({new Date(s.closedAtMs).toLocaleDateString('ar-SY')})
                      </span>
                    )}
                    {s.notes && <span className="text-purple-700 block text-[10px]">{s.notes}</span>}
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-500 font-bold">كاش اليوم</div>
          <div className="text-lg font-black text-emerald-700 tabular-nums mt-0.5">
            {formatPrimaryMoney(z.cashSales, cur, rate)}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums">
            {formatSecondaryMoney(z.cashSales, cur, rate)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-500 font-bold">شام كاش اليوم</div>
          <div className="text-lg font-black text-purple-700 tabular-nums mt-0.5">
            {formatPrimaryMoney(z.shamSales, cur, rate)}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums">
            {formatSecondaryMoney(z.shamSales, cur, rate)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-500 font-bold">سيريتل/MTN اليوم</div>
          <div className="text-lg font-black text-cyan-700 tabular-nums mt-0.5">
            {formatPrimaryMoney(z.mobileSales, cur, rate)}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums">
            {formatSecondaryMoney(z.mobileSales, cur, rate)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-500 font-bold">تحصيل ذمم اليوم</div>
          <div className="text-lg font-black text-amber-700 tabular-nums mt-0.5">
            {formatPrimaryMoney(z.debtCollectedToday, cur, rate)}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums">
            {formatSecondaryMoney(z.debtCollectedToday, cur, rate)}
          </div>
        </div>
        <div className="bg-gradient-to-l from-[#0B1026] to-[#2B1055] text-white rounded-2xl p-3.5">
          <div className="text-[11px] text-cyan-300 font-bold">صافي صندوق اليوم</div>
          <div className="text-lg font-black tabular-nums mt-0.5">
            {formatPrimaryMoney(z.netDrawerCash, cur, rate)}
          </div>
          <div className="text-[10px] text-amber-300 tabular-nums">
            {formatSecondaryMoney(z.netDrawerCash, cur, rate)}
          </div>
        </div>
      </div>

      {isAdmin && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-[11px] text-slate-500 font-bold">إجمالي المبيعات التراكمي</div>
            <div className="text-xl font-black text-purple-700 tabular-nums mt-0.5">
              {formatPrimaryMoney(cumulative.salesTotal, cur, rate)}
            </div>
            <div className="text-[10px] text-slate-400 tabular-nums">
              {formatSecondaryMoney(cumulative.salesTotal, cur, rate)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-[11px] text-slate-500 font-bold">إجمالي المصاريف</div>
            <div className="text-xl font-black text-rose-600 tabular-nums mt-0.5">
              {formatPrimaryMoney(cumulative.expTotal, cur, rate)}
            </div>
            <div className="text-[10px] text-slate-400 tabular-nums">
              {formatSecondaryMoney(cumulative.expTotal, cur, rate)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-[11px] text-slate-500 font-bold">ديون غير مسددة</div>
            <div className="text-xl font-black text-amber-600 tabular-nums mt-0.5">
              {formatPrimaryMoney(cumulative.unpaidDebts, cur, rate)}
            </div>
            <div className="text-[10px] text-slate-400 tabular-nums">
              {formatSecondaryMoney(cumulative.unpaidDebts, cur, rate)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-[11px] text-slate-500 font-bold">صافي الربح الفعلي</div>
            <div className={`text-xl font-black text-emerald-600 tabular-nums mt-0.5 ${privacyClass}`}>
              {formatPrimaryMoney(cumulative.netProfit, cur, rate)}
            </div>
            <div className={`text-[10px] text-slate-400 tabular-nums ${privacyClass}`}>
              {formatSecondaryMoney(cumulative.netProfit, cur, rate)}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-[#151942]">تسجيل مصروف يومي</h3>
            <button
              type="button"
              onClick={() => exportExpensesCsv(state.expenses, rate)}
              className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>تصدير Excel</span>
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="بيان المصروف (كهرباء، ضيافة، شحن...)"
              className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
            />
            <input
              type="number"
              step="any"
              min={0}
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder={cur === 'SYP' ? 'المبلغ (ل.س)' : 'المبلغ ($)'}
              className="w-28 px-3 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              onClick={handleAddExp}
              className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
            >
              إضافة
            </button>
          </div>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
            {state.expenses.length === 0 ? (
              <div className="py-6 text-center text-slate-400">لا توجد مصاريف مسجلة</div>
            ) : (
              state.expenses.map((e) => (
                <div key={e.id} className="py-2 flex items-center justify-between gap-2">
                  {editingExpId === e.id ? (
                    <div className="flex-1 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editExpTitle}
                        onChange={(ev) => setEditExpTitle(ev.target.value)}
                        className="flex-1 px-2 py-1 border border-cyan-500 rounded-lg text-xs outline-none"
                      />
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={editExpAmount}
                        onChange={(ev) => setEditExpAmount(ev.target.value)}
                        className="w-24 px-2 py-1 border border-cyan-500 rounded-lg text-xs tabular-nums outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => saveEditExpense(e)}
                        className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                        title="حفظ التعديل"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingExpId(null)}
                        className="p-1.5 rounded-lg bg-slate-200 text-slate-700 cursor-pointer"
                        title="إلغاء"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="font-bold text-[#151942]">{e.title}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(e.createdAt).toLocaleDateString('ar-SY')}
                          {e.createdByName ? ` · ${e.createdByName}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="text-left">
                          <span className="font-extrabold text-rose-600 tabular-nums">
                            -{formatPrimaryMoney(e.amount, cur, rate)}
                          </span>
                          <div className="text-[10px] text-slate-400 tabular-nums">
                            {formatSecondaryMoney(e.amount, cur, rate)}
                          </div>
                        </div>
                        {isAdmin && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditExpense(e)}
                              title="تعديل المصروف (للمدير)"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteExpense(e)}
                              title="حذف المصروف الخاطئ (للمدير)"
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-[#151942]">
              دفتر الذمم والديون الآجلة (يدعم الدفعات الجزئية)
            </h3>
            <button
              type="button"
              onClick={() => exportDebtsCsv(state.debts, rate)}
              className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Download className="w-3 h-3" />
              <span>تصدير Excel</span>
            </button>
          </div>
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto text-xs">
            {state.debts.length === 0 ? (
              <div className="py-6 text-center text-slate-400">لا توجد ديون مسجلة</div>
            ) : (
              state.debts.map((d) => {
                const paidAmt = getDebtPaidAmount(d);
                const remaining = getDebtRemaining(d);
                const isCleared = d.paid || remaining <= 0.005;
                return (
                  <div key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className={`font-bold ${
                          isCleared ? 'line-through text-slate-400' : 'text-[#151942]'
                        }`}
                      >
                        {d.name} ({d.phone || '-'})
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{d.note}</div>
                      {!isCleared && paidAmt > 0 && (
                        <div className="text-[10px] text-emerald-700 font-bold tabular-nums">
                          مسدد: {formatPrimaryMoney(paidAmt, cur, rate)} من{' '}
                          {formatPrimaryMoney(d.amount, cur, rate)}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-left">
                        <span
                          className={`font-black tabular-nums ${
                            isCleared ? 'text-emerald-600' : 'text-amber-700'
                          }`}
                        >
                          {formatPrimaryMoney(isCleared ? d.amount : remaining, cur, rate)}
                        </span>
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          {formatSecondaryMoney(isCleared ? d.amount : remaining, cur, rate)}
                        </div>
                      </div>
                      {isCleared ? (
                        <span className="px-2.5 py-1 rounded-lg font-bold bg-emerald-100 text-emerald-800">
                          مسدد
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenDebtPayment(d)}
                          className="px-2.5 py-1 rounded-lg font-bold bg-[#151942] hover:bg-[#232966] text-white flex items-center gap-1 cursor-pointer"
                        >
                          <Wallet className="w-3 h-3" />
                          <span>دفعة / تسديد</span>
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => onDeleteDebt(d)}
                          title="حذف سجل الدين الخاطئ (للمدير)"
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
