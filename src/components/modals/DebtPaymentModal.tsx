import React, { useEffect, useState } from 'react';
import { Wallet, X } from 'lucide-react';
import type { CurrencyCode, Debt } from '../../types';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  getDebtPaidAmount,
  getDebtRemaining,
} from '../../utils/helpers';

interface DebtPaymentModalProps {
  debt: Debt | null;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onConfirmPayment: (debt: Debt, paymentUsd: number, note: string) => void;
}

export const DebtPaymentModal: React.FC<DebtPaymentModalProps> = ({
  debt,
  primaryCurrency,
  exchangeRate,
  onClose,
  onConfirmPayment,
}) => {
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('دفعة نقدية');
  const [error, setError] = useState('');

  const rate = exchangeRate || 1;
  const isSyp = primaryCurrency === 'SYP';

  useEffect(() => {
    if (!debt) return;
    const rem = getDebtRemaining(debt);
    setAmountInput(isSyp ? String(Math.round(rem * rate)) : rem.toFixed(2));
    setNoteInput('دفعة نقدية');
    setError('');
  }, [debt, isSyp, rate]);

  if (!debt) return null;

  const paid = getDebtPaidAmount(debt);
  const remaining = getDebtRemaining(debt);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = parseFloat(amountInput) || 0;
    const usd = isSyp ? raw / rate : raw;
    if (usd <= 0) {
      setError('يرجى إدخال مبلغ أكبر من صفر.');
      return;
    }
    if (usd > remaining + 0.01) {
      setError('المبلغ المدخل أكبر من الرصيد المتبقي على الزبون.');
      return;
    }
    onConfirmPayment(debt, Math.min(remaining, usd), noteInput.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-emerald-600" />
            <span>تسديد دفعة من ذمة الزبون</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-xs">
          <div className="font-extrabold text-[#151942]">
            {debt.name} ({debt.phone || '-'})
          </div>
          <div className="text-[11px] text-slate-500">{debt.note}</div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 text-center tabular-nums">
            <div>
              <div className="text-[10px] text-slate-500">الأصلي</div>
              <div className="font-bold text-slate-700">
                {formatPrimaryMoney(debt.amount, primaryCurrency, rate)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">المسدد</div>
              <div className="font-bold text-emerald-700">
                {formatPrimaryMoney(paid, primaryCurrency, rate)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">المتبقي</div>
              <div className="font-black text-amber-700">
                {formatPrimaryMoney(remaining, primaryCurrency, rate)}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <label className="font-bold text-slate-600 block mb-1">
              مبلغ الدفعة ({isSyp ? 'ل.س' : '$'}):
            </label>
            <input
              type="number"
              step={isSyp ? 1000 : 0.5}
              min={0}
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                setError('');
              }}
              className="w-full p-2 border border-slate-200 rounded-lg font-extrabold tabular-nums outline-none focus:border-cyan-500"
            />
            <div className="flex gap-1.5 mt-1.5">
              <button
                type="button"
                onClick={() => {
                  const half = remaining / 2;
                  setAmountInput(isSyp ? String(Math.round(half * rate)) : half.toFixed(2));
                }}
                className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-[11px] font-bold cursor-pointer"
              >
                نصف المبلغ
              </button>
              <button
                type="button"
                onClick={() => {
                  setAmountInput(
                    isSyp ? String(Math.round(remaining * rate)) : remaining.toFixed(2)
                  );
                }}
                className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded text-[11px] font-bold cursor-pointer"
              >
                كامل المتبقي ({formatSecondaryMoney(remaining, primaryCurrency, rate)})
              </button>
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-600 block mb-1">ملاحظة الدفعة:</label>
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="دفعة نقدية / شام كاش..."
              className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {debt.payments && debt.payments.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1 max-h-28 overflow-y-auto text-[11px]">
            <div className="font-bold text-slate-500">الدفعات السابقة:</div>
            {debt.payments.map((p) => (
              <div key={p.id} className="flex justify-between text-slate-600 tabular-nums">
                <span>
                  {new Date(p.createdAt).toLocaleDateString('ar-SY')} · {p.actorName} ({p.note})
                </span>
                <strong className="text-emerald-700">
                  +{formatPrimaryMoney(p.amountUsd, primaryCurrency, rate)}
                </strong>
              </div>
            ))}
          </div>
        )}

        {error && <div className="text-xs text-rose-600 font-bold">{error}</div>}

        <button
          type="submit"
          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs cursor-pointer"
        >
          تأكيد استلام الدفعة
        </button>
      </form>
    </div>
  );
};
