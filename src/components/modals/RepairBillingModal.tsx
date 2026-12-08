import React, { useEffect, useState } from 'react';
import { FileCheck, X } from 'lucide-react';
import type { CurrencyCode, InvoiceCurrencyMode, RepairOrder } from '../../types';
import { formatPrimaryMoney, formatSecondaryMoney } from '../../utils/helpers';

interface RepairBillingModalProps {
  repair: RepairOrder | null;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onConfirm: (params: {
    repair: RepairOrder;
    payment: string;
    warrantyDays: number;
    currencyMode: InvoiceCurrencyMode;
  }) => void;
}

export const RepairBillingModal: React.FC<RepairBillingModalProps> = ({
  repair,
  primaryCurrency,
  exchangeRate,
  onClose,
  onConfirm,
}) => {
  const [payment, setPayment] = useState('كاش');
  const [warrantyDays, setWarrantyDays] = useState(14);
  const [currencyMode, setCurrencyMode] = useState<InvoiceCurrencyMode>(
    primaryCurrency === 'SYP' ? 'syp' : 'both'
  );

  useEffect(() => {
    if (repair) {
      setPayment('كاش');
      setWarrantyDays(repair.warrantyDays ?? 14);
      setCurrencyMode(primaryCurrency === 'SYP' ? 'syp' : 'both');
    }
  }, [repair, primaryCurrency]);

  if (!repair) return null;

  const rate = exchangeRate || 1;
  const deposit = repair.depositUsd || 0;
  const dueAtPickup = Math.max(0, repair.price - deposit);

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
            <FileCheck className="w-4 h-4 text-purple-600" />
            <span>تسليم وإصدار فاتورة الصيانة</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">رقم الوصل:</span>
            <strong className="font-mono text-purple-700">{repair.id}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">الجهاز والزبون:</span>
            <strong className="text-[#151942]">
              {repair.device} · {repair.custName}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">إجمالي تكلفة الصيانة:</span>
            <strong className="tabular-nums">
              {formatPrimaryMoney(repair.price, primaryCurrency, rate)}
            </strong>
          </div>
          {deposit > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>العربون المستلم مسبقاً:</span>
              <strong className="tabular-nums">
                -{formatPrimaryMoney(deposit, primaryCurrency, rate)}
              </strong>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm">
            <span className="font-extrabold text-[#151942]">المطلوب تحصيله الآن:</span>
            <div className="text-left">
              <div className="font-black text-purple-700 tabular-nums">
                {formatPrimaryMoney(dueAtPickup, primaryCurrency, rate)}
              </div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                {formatSecondaryMoney(dueAtPickup, primaryCurrency, rate)}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-600">طريقة الدفع عند التسليم:</span>
            <select
              value={payment}
              onChange={(e) => setPayment(e.target.value)}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 font-bold bg-slate-50"
            >
              <option value="كاش">نقدي (كاش)</option>
              <option value="شام كاش">شام كاش</option>
              <option value="سيريتل/MTN كاش">سيريتل / MTN كاش</option>
              <option value="آجل (دين)">آجل (تسجيل دين على الزبون)</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-600">مدة ضمان الصيانة:</span>
            <select
              value={warrantyDays}
              onChange={(e) => setWarrantyDays(parseInt(e.target.value, 10) || 0)}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 font-bold bg-slate-50"
            >
              <option value={0}>بدون ضمان</option>
              <option value={7}>أسبوع (7 أيام)</option>
              <option value={14}>أسبوعين (14 يوم)</option>
              <option value={30}>شهر (30 يوم)</option>
              <option value={90}>3 أشهر</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-600">عملة طباعة الفاتورة:</span>
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              {(
                [
                  { id: 'syp', label: 'ل.س فقط' },
                  { id: 'usd', label: '$ فقط' },
                  { id: 'both', label: 'مزدوج' },
                ] as { id: InvoiceCurrencyMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCurrencyMode(m.id)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer ${
                    currencyMode === m.id ? 'bg-[#151942] text-white' : 'text-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onConfirm({ repair, payment, warrantyDays, currencyMode })}
          className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-extrabold rounded-xl text-xs cursor-pointer"
        >
          تأكيد التسليم وإصدار الفاتورة
        </button>
      </div>
    </div>
  );
};
