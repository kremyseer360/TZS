import React, { useMemo, useState } from 'react';
import {
  Building2,
  Download,
  Edit3,
  MessageCircle,
  Phone,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { PurchaseOrder, StoreState, Supplier } from '../../types';
import { exportPurchasesCsv } from '../../utils/autoBackup';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  normalizePhoneForWhatsApp,
} from '../../utils/helpers';

interface PurchasesViewProps {
  state: StoreState;
  onOpenNewPurchase: () => void;
  onOpenSupplierModal: (sup: Supplier | null) => void;
  onOpenPaymentModal: (pur: PurchaseOrder) => void;
  onCancelPurchase: (pur: PurchaseOrder) => void;
  onDeleteSupplier: (sup: Supplier) => void;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  state,
  onOpenNewPurchase,
  onOpenSupplierModal,
  onOpenPaymentModal,
  onCancelPurchase,
  onDeleteSupplier,
}) => {
  const [subTab, setSubTab] = useState<'invoices' | 'suppliers'>('invoices');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid' | 'cancelled'>('all');

  const cur = state.settings.primaryCurrency;
  const rate = state.settings.exchangeRate || 1;

  const stats = useMemo(() => {
    const active = state.purchases.filter((p) => p.status !== 'cancelled');
    const totalPurchased = active.reduce((s, p) => s + p.totalUsd, 0);
    const totalPaid = active.reduce((s, p) => s + p.paidUsd, 0);
    const totalOwed = Math.max(0, totalPurchased - totalPaid);
    return {
      totalPurchased,
      totalPaid,
      totalOwed,
      suppliersCount: state.suppliers.length,
    };
  }, [state.purchases, state.suppliers]);

  const supplierTotals = useMemo(() => {
    const map = new Map<string, { bought: number; paid: number; count: number }>();
    for (const p of state.purchases) {
      if (p.status === 'cancelled') continue;
      const prev = map.get(p.supplierId) || { bought: 0, paid: 0, count: 0 };
      map.set(p.supplierId, {
        bought: prev.bought + p.totalUsd,
        paid: prev.paid + p.paidUsd,
        count: prev.count + 1,
      });
    }
    return map;
  }, [state.purchases]);

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.purchases.filter((p) => {
      const rem = Math.max(0, p.totalUsd - p.paidUsd);
      const isCancelled = p.status === 'cancelled';
      const matchFilter =
        statusFilter === 'all' ||
        (statusFilter === 'cancelled'
          ? isCancelled
          : statusFilter === 'unpaid'
          ? !isCancelled && rem > 0.005
          : !isCancelled && rem <= 0.005);
      const matchQ =
        !q ||
        p.id.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        (p.invoiceNumber && p.invoiceNumber.toLowerCase().includes(q)) ||
        p.items.some((i) => i.name.toLowerCase().includes(q) || i.barcode.toLowerCase().includes(q));
      return matchFilter && matchQ;
    });
  }, [state.purchases, search, statusFilter]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.suppliers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.company && s.company.toLowerCase().includes(q)) ||
        (s.phone && s.phone.includes(q))
    );
  }, [state.suppliers, search]);

  return (
    <section className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-slate-500">إجمالي المشتريات الفعالة</div>
          <div className="text-lg font-black text-[#151942] tabular-nums mt-0.5">
            {formatPrimaryMoney(stats.totalPurchased, cur, rate)}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums">
            {formatSecondaryMoney(stats.totalPurchased, cur, rate)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-slate-500">إجمالي المدفوع للموردين</div>
          <div className="text-lg font-black text-emerald-700 tabular-nums mt-0.5">
            {formatPrimaryMoney(stats.totalPaid, cur, rate)}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums">
            {formatSecondaryMoney(stats.totalPaid, cur, rate)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-slate-500">ذمم ومستحقات الموردين (آجل)</div>
          <div className="text-lg font-black text-amber-700 tabular-nums mt-0.5">
            {formatPrimaryMoney(stats.totalOwed, cur, rate)}
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums">
            {formatSecondaryMoney(stats.totalOwed, cur, rate)}
          </div>
        </div>
        <div className="bg-gradient-to-l from-[#0B1026] to-[#2B1055] text-white rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-cyan-300">عدد الموردين المسجلين</div>
          <div className="text-2xl font-black tabular-nums mt-0.5">{stats.suppliersCount}</div>
          <div className="text-[10px] text-slate-300">مورّدي الجملة والقطع</div>
        </div>
      </div>

      {/* Top Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('invoices')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition ${
              subTab === 'invoices' ? 'bg-[#151942] text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>فواتير المشتريات ({state.purchases.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('suppliers')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition ${
              subTab === 'suppliers' ? 'bg-[#151942] text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>دليل الموردين ({state.suppliers.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              subTab === 'invoices'
                ? 'بحث برقم الشراء، المورد، فاتورة المورد، أو الصنف...'
                : 'بحث باسم المورد، الشركة، أو الهاتف...'
            }
            className="min-w-[210px] flex-1 max-w-xs px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          {subTab === 'invoices' && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-bold"
              >
                <option value="all">كل الفواتير</option>
                <option value="unpaid">آجل / غير مسددة بالكامل</option>
                <option value="paid">مدفوعة بالكامل</option>
                <option value="cancelled">ملغاة</option>
              </select>
              <button
                type="button"
                onClick={() => exportPurchasesCsv(filteredPurchases, rate)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير Excel</span>
              </button>
              <button
                type="button"
                onClick={onOpenNewPurchase}
                className="bg-gradient-to-l from-cyan-500 to-purple-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>فاتورة شراء جديدة</span>
              </button>
            </>
          )}
          {subTab === 'suppliers' && (
            <button
              type="button"
              onClick={() => onOpenSupplierModal(null)}
              className="bg-gradient-to-l from-cyan-500 to-purple-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة مورد جديد</span>
            </button>
          )}
        </div>
      </div>

      {/* Purchase Invoices Tab */}
      {subTab === 'invoices' && (
        <>
          {filteredPurchases.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
              لا توجد فواتير مشتريات مطابقة — ابدأ بتسجيل فاتورة شراء لتوريد البضاعة للمستودع تلقائياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPurchases.map((p) => {
                const rem = Math.max(0, Number((p.totalUsd - p.paidUsd).toFixed(4)));
                const isCancelled = p.status === 'cancelled';
                const isSettled = !isCancelled && rem <= 0.005;
                return (
                  <div
                    key={p.id}
                    className={`bg-white border rounded-2xl p-4 space-y-2.5 flex flex-col justify-between ${
                      isCancelled ? 'border-rose-200 bg-rose-50/30 opacity-80' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-extrabold text-xs text-purple-700">
                          {p.id}
                          {p.invoiceNumber && (
                            <span className="text-[10px] text-slate-400 mr-1.5">
                              · #{p.invoiceNumber}
                            </span>
                          )}
                        </span>
                        <span
                          className={`text-[11px] font-extrabold px-2 py-0.5 rounded-lg ${
                            isCancelled
                              ? 'bg-rose-100 text-rose-700'
                              : isSettled
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isCancelled ? 'ملغاة' : isSettled ? 'مدفوعة' : 'مستحقة للمورد'}
                        </span>
                      </div>

                      <div className="font-extrabold text-sm text-[#151942] mt-1">
                        {p.supplierName}{' '}
                        {p.supplierPhone && (
                          <span className="text-xs font-normal text-slate-500" dir="ltr">
                            ({p.supplierPhone})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(p.createdAt).toLocaleString('ar-SY')} · {p.paymentMethod}
                      </div>
                      {p.notes && (
                        <div className="text-[11px] text-slate-600 mt-1">{p.notes}</div>
                      )}

                      <div className="text-xs text-slate-700 mt-2 bg-slate-50 p-2.5 rounded-xl space-y-1 max-h-32 overflow-y-auto">
                        {p.items.map((it, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2">
                            <span className="truncate">
                              {it.name} (×{it.qty})
                            </span>
                            <span className="font-bold tabular-nums shrink-0">
                              {formatPrimaryMoney(it.totalCostUsd, cur, rate)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="border-t border-slate-100 pt-2.5 space-y-2">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <div>
                          <div className="font-black text-[#151942]">
                            الإجمالي: {formatPrimaryMoney(p.totalUsd, cur, rate)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {formatSecondaryMoney(p.totalUsd, cur, rate)}
                          </div>
                        </div>
                        <div className="text-left">
                          <div className="text-emerald-700 font-bold">
                            مدفوع: {formatPrimaryMoney(p.paidUsd, cur, rate)}
                          </div>
                          {!isCancelled && rem > 0.005 && (
                            <div className="text-amber-700 font-black">
                              متبقي: {formatPrimaryMoney(rem, cur, rate)}
                            </div>
                          )}
                        </div>
                      </div>

                      {!isCancelled && (
                        <div className="flex items-center gap-1.5 pt-1">
                          {rem > 0.005 && (
                            <button
                              type="button"
                              onClick={() => onOpenPaymentModal(p)}
                              className="flex-1 bg-[#151942] hover:bg-[#232966] text-white py-1.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>دفعة للمورد</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onCancelPurchase(p)}
                            className="bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 py-1.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>إلغاء</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Suppliers Directory Tab */}
      {subTab === 'suppliers' && (
        <>
          {filteredSuppliers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
              لا يوجد موردون مسجلون بعد — أضف موردي الجملة والقطع لمتابعة الفواتير والذمم.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSuppliers.map((sup) => {
                const agg = supplierTotals.get(sup.id) || { bought: 0, paid: 0, count: 0 };
                const owed = Math.max(0, agg.bought - agg.paid);
                return (
                  <div
                    key={sup.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-extrabold text-sm text-[#151942]">{sup.name}</div>
                          {sup.company && (
                            <div className="text-xs text-purple-700 font-bold flex items-center gap-1 mt-0.5">
                              <Building2 className="w-3 h-3" />
                              <span>{sup.company}</span>
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-lg">
                          {agg.count} فواتير
                        </span>
                      </div>

                      {sup.phone && (
                        <div className="text-xs text-slate-600 flex items-center gap-1.5 mt-1.5">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span className="font-mono" dir="ltr">
                            {sup.phone}
                          </span>
                        </div>
                      )}
                      {sup.address && (
                        <div className="text-[11px] text-slate-500 mt-1">{sup.address}</div>
                      )}
                      {sup.notes && (
                        <div className="text-[11px] bg-slate-50 border border-slate-100 rounded-lg p-2 mt-2 text-slate-600">
                          {sup.notes}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-slate-100 pt-2.5 space-y-2">
                      <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                        <div className="bg-slate-50 rounded-lg p-2">
                          <div className="text-[10px] text-slate-500">إجمالي التوريد</div>
                          <div className="font-black text-[#151942]">
                            {formatPrimaryMoney(agg.bought, cur, rate)}
                          </div>
                        </div>
                        <div className="bg-amber-50 rounded-lg p-2">
                          <div className="text-[10px] text-amber-800">المتبقي له</div>
                          <div className="font-black text-amber-700">
                            {formatPrimaryMoney(owed, cur, rate)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs">
                        {sup.phone ? (
                          <a
                            href={`https://wa.me/${normalizePhoneForWhatsApp(sup.phone)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>واتساب</span>
                          </a>
                        ) : (
                          <span />
                        )}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenSupplierModal(sup)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            title="تعديل المورد"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSupplier(sup)}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                            title="حذف المورد"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
};
