import React, { useEffect, useState } from 'react';
import { Wallet, X } from 'lucide-react';
import type { CurrencyCode, PurchaseOrder } from '../../types';
import { formatPrimaryMoney, formatSecondaryMoney } from '../../utils/helpers';

interface SupplierPaymentModalProps {
  purchase: PurchaseOrder | null;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onConfirmPayment: (params: {
    purchase: PurchaseOrder;
    paymentUsd: number;
    method: string;
    note: string;
    deductFromDrawer: boolean;
  }) => void;
}

export const SupplierPaymentModal: React.FC<SupplierPaymentModalProps> = ({
  purchase,
  primaryCurrency,
  exchangeRate,
  onClose,
  onConfirmPayment,
}) => {
  const [inputCurrency, setInputCurrency] = useState<CurrencyCode>(primaryCurrency);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState('كاش');
  const [note, setNote] = useState('دفعة لحساب المورد');
  const [deductFromDrawer, setDeductFromDrawer] = useState(true);
  const [error, setError] = useState('');

  const rate = exchangeRate || 1;
  const remaining = purchase ? Math.max(0, Number((purchase.totalUsd - purchase.paidUsd).toFixed(4))) : 0;

  useEffect(() => {
    if (!purchase) return;
    setInputCurrency(primaryCurrency);
    const rem = Math.max(0, purchase.totalUsd - purchase.paidUsd);
    setAmountInput(
      primaryCurrency === 'SYP' ? String(Math.round(rem * rate)) : rem.toFixed(2)
    );
    setMethod('كاش');
    setNote('دفعة لحساب المورد');
    setDeductFromDrawer(true);
    setError('');
  }, [purchase, primaryCurrency, rate]);

  if (!purchase) return null;

  const switchCurrency = (next: CurrencyCode) => {
    if (next === inputCurrency) return;
    const val = parseFloat(amountInput);
    if (!Number.isNaN(val) && val > 0) {
      setAmountInput(
        next === 'SYP' ? String(Math.round(val * rate)) : String(Number((val / rate).toFixed(2)))
      );
    }
    setInputCurrency(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = parseFloat(amountInput) || 0;
    const usd = inputCurrency === 'SYP' ? raw / rate : raw;
    if (usd <= 0) {
      setError('يرجى إدخال مبلغ أكبر من صفر.');
      return;
    }
    if (usd > remaining + 0.01) {
      setError('المبلغ المدخل أكبر من الرصيد المتبقي للمورد.');
      return;
    }
    onConfirmPayment({
      purchase,
      paymentUsd: Math.min(remaining, Number(usd.toFixed(6))),
      method,
      note: note.trim() || 'دفعة للمورد',
      deductFromDrawer,
    });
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
            <Wallet className="w-4 h-4 text-purple-600" />
            <span>تسديد دفعة للمورد ({purchase.id})</span>
          </h3>
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px]">
              <button
                type="button"
                onClick={() => switchCurrency('SYP')}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  inputCurrency === 'SYP' ? 'bg-[#151942] text-white' : 'text-slate-600'
                }`}
              >
                ل.س
              </button>
              <button
                type="button"
                onClick={() => switchCurrency('USD')}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  inputCurrency === 'USD' ? 'bg-[#151942] text-white' : 'text-slate-600'
                }`}
              >
                $
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-xs">
          <div className="font-extrabold text-[#151942]">
            {purchase.supplierName} {purchase.supplierPhone ? `(${purchase.supplierPhone})` : ''}
          </div>
          {purchase.invoiceNumber && (
            <div className="text-[11px] text-slate-500">فاتورة المورد: {purchase.invoiceNumber}</div>
          )}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 text-center tabular-nums">
            <div>
              <div className="text-[10px] text-slate-500">الإجمالي</div>
              <div className="font-bold text-slate-700">
                {formatPrimaryMoney(purchase.totalUsd, primaryCurrency, rate)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">المدفوع</div>
              <div className="font-bold text-emerald-700">
                {formatPrimaryMoney(purchase.paidUsd, primaryCurrency, rate)}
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
              مبلغ الدفعة ({inputCurrency === 'SYP' ? 'ل.س' : '$'}):
            </label>
            <input
              type="number"
              step="any"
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
                  setAmountInput(
                    inputCurrency === 'SYP' ? String(Math.round(half * rate)) : half.toFixed(2)
                  );
                }}
                className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-[11px] font-bold cursor-pointer"
              >
                نصف المتبقي
              </button>
              <button
                type="button"
                onClick={() => {
                  setAmountInput(
                    inputCurrency === 'SYP'
                      ? String(Math.round(remaining * rate))
                      : remaining.toFixed(2)
                  );
                }}
                className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded text-[11px] font-bold cursor-pointer"
              >
                كامل المتبقي ({formatSecondaryMoney(remaining, primaryCurrency, rate)})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold text-slate-600 block mb-1">طريقة الدفع:</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full p-2 border border-slate-200 rounded-lg bg-slate-50 font-bold"
              >
                <option value="كاش">نقدي (كاش)</option>
                <option value="شام كاش">شام كاش</option>
                <option value="سيريتل/MTN كاش">سيريتل / MTN كاش</option>
                <option value="تحويل">حوالة مالية</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-600 block mb-1">ملاحظة:</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 font-bold text-slate-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={deductFromDrawer}
              onChange={(e) => setDeductFromDrawer(e.target.checked)}
              className="accent-purple-600"
            />
            <span>خصم المبلغ من صندوق اليوم كمصروف مشتريات</span>
          </label>
        </div>

        {error && <div className="text-xs text-rose-600 font-bold">{error}</div>}

        <button
          type="submit"
          className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-extrabold rounded-xl text-xs cursor-pointer"
        >
          تأكيد تسديد الدفعة للمورد
        </button>
      </form>
    </div>
  );
};
