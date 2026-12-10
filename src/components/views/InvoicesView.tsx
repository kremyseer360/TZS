import React, { useMemo, useState } from 'react';
import { Download, RotateCcw, ShieldCheck } from 'lucide-react';
import type { Invoice, StaffRole, StoreState } from '../../types';
import { exportInvoicesCsv } from '../../utils/autoBackup';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  formatSyp,
  formatUsd,
  getWarrantyStatus,
  normalizeBarcode,
} from '../../utils/helpers';

interface InvoicesViewProps {
  state: StoreState;
  userRole: StaffRole;
  onOpenInvoice: (inv: Invoice) => void;
  onRequestReturnInvoice: (inv: Invoice) => void;
}

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  state,
  userRole,
  onOpenInvoice,
  onRequestReturnInvoice,
}) => {
  const [search, setSearch] = useState('');
  const [warrantyFilter, setWarrantyFilter] = useState<
    'all' | 'active' | 'expired' | 'none' | 'returned'
  >('all');
  const cur = state.settings.primaryCurrency;
  const fallbackRate = state.settings.exchangeRate || 1;
  const isAdmin = userRole === 'admin';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const normQ = normalizeBarcode(search);
    return state.invoices.filter((inv) => {
      const w = getWarrantyStatus(inv);
      const isReturned = inv.status === 'returned';
      const mW =
        warrantyFilter === 'all' ||
        (warrantyFilter === 'returned' ? isReturned : !isReturned && w.state === warrantyFilter);
      const mQ =
        !q ||
        inv.id.toLowerCase().includes(q) ||
        (normQ && normalizeBarcode(inv.id).includes(normQ)) ||
        inv.custName.toLowerCase().includes(q) ||
        (inv.custPhone && inv.custPhone.includes(q)) ||
        inv.items.some(
          (it) =>
            it.serial &&
            (it.serial.toLowerCase().includes(q) ||
              (normQ && normalizeBarcode(it.serial).includes(normQ)))
        );
      return mW && mQ;
    });
  }, [state.invoices, search, warrantyFilter]);

  return (
    <section className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap flex-1">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الفاتورة، الزبون، الهاتف، أو الرقم التسلسلي IMEI..."
            className="flex-1 min-w-[260px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <select
            value={warrantyFilter}
            onChange={(e) => setWarrantyFilter(e.target.value as typeof warrantyFilter)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold"
          >
            <option value="all">كل الفواتير</option>
            <option value="active">ضمان ساري المفعول</option>
            <option value="expired">ضمان منتهي</option>
            <option value="none">بدون ضمان</option>
            <option value="returned">فواتير مرتجعة</option>
          </select>
          <button
            type="button"
            onClick={() => exportInvoicesCsv(filtered, fallbackRate)}
            className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير Excel</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          لا توجد فواتير مطابقة للبحث.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((inv) => {
            const w = getWarrantyStatus(inv);
            const isReturned = inv.status === 'returned';
            const invRate = inv.exchangeRateAtSale || fallbackRate;
            const mainTotal =
              inv.currencyMode === 'syp'
                ? formatSyp(inv.totalUsd, invRate)
                : inv.currencyMode === 'usd'
                ? formatUsd(inv.totalUsd)
                : formatPrimaryMoney(inv.totalUsd, cur, invRate);
            const subTotal =
              inv.currencyMode === 'syp'
                ? formatUsd(inv.totalUsd)
                : inv.currencyMode === 'usd'
                ? formatSyp(inv.totalUsd, invRate)
                : formatSecondaryMoney(inv.totalUsd, cur, invRate);
            const wColor = isReturned
              ? 'text-rose-600'
              : w.state === 'active'
              ? 'text-emerald-700'
              : w.state === 'expired'
              ? 'text-rose-600'
              : 'text-slate-500';
            return (
              <div
                key={inv.id}
                className={`bg-white border rounded-2xl p-4 space-y-2.5 flex flex-col justify-between ${
                  isReturned ? 'border-rose-200 bg-rose-50/30 opacity-85' : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-extrabold text-xs text-purple-700">
                      {inv.id}
                      {inv.repairId && (
                        <span className="text-[10px] text-slate-400 mr-1">· {inv.repairId}</span>
                      )}
                    </span>
                    <span className={`text-[11px] font-bold flex items-center gap-1 ${wColor}`}>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{w.label}</span>
                    </span>
                  </div>
                  <div className="font-extrabold text-sm mt-1 text-[#151942]">
                    {inv.custName}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      {inv.custPhone || ''}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(inv.createdAt).toLocaleString('ar-SY')}
                    {inv.createdByName ? ` · ${inv.createdByName}` : ''}
                  </div>
                  {isReturned && inv.returnReason && (
                    <div className="text-[11px] text-rose-700 font-bold mt-1">
                      سبب المرتجع: {inv.returnReason}
                    </div>
                  )}
                  <div className="text-xs text-slate-600 mt-2 bg-slate-50 p-2.5 rounded-xl space-y-1">
                    {inv.items.map((i, idx) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-1">
                        <span>
                          {i.name} (×{i.qty})
                        </span>
                        {i.serial && (
                          <span className="font-mono text-[10px] bg-white px-1.5 py-0.5 border border-slate-200 rounded text-purple-700">
                            SN: {i.serial}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div
                      className={`font-black text-sm tabular-nums ${
                        isReturned ? 'line-through text-rose-600' : 'text-[#151942]'
                      }`}
                    >
                      {mainTotal}
                    </div>
                    <div className="text-[10px] text-slate-400 font-semibold tabular-nums">
                      {subTotal}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isAdmin && !isReturned && (
                      <button
                        type="button"
                        onClick={() => onRequestReturnInvoice(inv)}
                        className="bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>مرتجع</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenInvoice(inv)}
                      className="bg-[#151942] hover:bg-[#232966] text-white px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      عرض / طباعة
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
