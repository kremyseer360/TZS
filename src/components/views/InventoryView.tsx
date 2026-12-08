import React, { useMemo, useState } from 'react';
import { Download, Plus, Tag } from 'lucide-react';
import type { Product, StaffRole, StoreState } from '../../types';
import { formatPrimaryMoney, formatSecondaryMoney } from '../../utils/helpers';

interface InventoryViewProps {
  state: StoreState;
  userRole: StaffRole;
  onOpenProductModal: (prodId?: string) => void;
  onOpenBarcodeLabel: (prod: Product) => void;
  onDeleteProduct: (prod: Product) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  state,
  userRole,
  onOpenProductModal,
  onOpenBarcodeLabel,
  onDeleteProduct,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('الكل');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [sort, setSort] = useState<'name' | 'stock_asc' | 'stock_desc' | 'price_desc'>('name');

  const cur = state.settings.primaryCurrency;
  const rate = state.settings.exchangeRate || 1;
  const privacyClass = state.settings.privacy ? 'privacy-blur' : '';
  const isAdmin = userRole === 'admin';

  const categories = useMemo(
    () => ['الكل', ...Array.from(new Set(state.products.map((p) => p.category)))],
    [state.products]
  );

  const summary = useMemo(() => {
    const totalValueCost = state.products.reduce((s, p) => s + p.cost * p.stock, 0);
    const totalUnits = state.products.reduce((s, p) => s + p.stock, 0);
    const lowCount = state.products.filter((p) => p.stock <= 3).length;
    return { totalValueCost, totalUnits, lowCount };
  }, [state.products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.products.filter((p) => {
      const mCat = categoryFilter === 'الكل' || p.category === categoryFilter;
      const mQ =
        !q || p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q);
      const mSt =
        stockFilter === 'all' ||
        (stockFilter === 'low' && p.stock <= 3 && p.stock > 0) ||
        (stockFilter === 'out' && p.stock === 0);
      return mCat && mQ && mSt;
    });
    return [...list].sort((a, b) => {
      if (sort === 'stock_asc') return a.stock - b.stock;
      if (sort === 'stock_desc') return b.stock - a.stock;
      if (sort === 'price_desc') return b.price - a.price;
      return a.name.localeCompare(b.name, 'ar');
    });
  }, [state.products, search, categoryFilter, stockFilter, sort]);

  const exportCsv = () => {
    const rows = [
      isAdmin
        ? ['الباركود', 'اسم الصنف', 'التصنيف', 'التكلفة ($)', 'سعر المبيع ($)', 'سعر المبيع (ل.س)', 'الكمية']
        : ['الباركود', 'اسم الصنف', 'التصنيف', 'سعر المبيع ($)', 'سعر المبيع (ل.س)', 'الكمية'],
    ];
    state.products.forEach((p) =>
      rows.push(
        isAdmin
          ? [
              p.barcode,
              `"${p.name.replace(/"/g, '""')}"`,
              `"${p.category.replace(/"/g, '""')}"`,
              String(p.cost),
              String(p.price),
              String(Math.round(p.price * rate)),
              String(p.stock),
            ]
          : [
              p.barcode,
              `"${p.name.replace(/"/g, '""')}"`,
              `"${p.category.replace(/"/g, '""')}"`,
              String(p.price),
              String(Math.round(p.price * rate)),
              String(p.stock),
            ]
      )
    );
    const csvContent = '\uFEFF' + rows.map((e) => e.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `TZS_Inventory_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-500 font-bold">عدد الأصناف</div>
          <div className="text-xl font-black text-[#151942] mt-0.5 tabular-nums">
            {state.products.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-500 font-bold">إجمالي القطع بالمستودع</div>
          <div className="text-xl font-black text-cyan-600 mt-0.5 tabular-nums">
            {summary.totalUnits}
          </div>
        </div>
        {isAdmin && (
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-[11px] text-slate-500 font-bold">رأس مال البضاعة (تكلفة)</div>
            <div className={`text-xl font-black text-emerald-600 mt-0.5 tabular-nums ${privacyClass}`}>
              {formatPrimaryMoney(summary.totalValueCost, cur, rate)}
            </div>
            <div className={`text-[10px] text-slate-400 font-semibold tabular-nums ${privacyClass}`}>
              {formatSecondaryMoney(summary.totalValueCost, cur, rate)}
            </div>
          </div>
        )}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
          <div className="text-[11px] text-slate-500 font-bold">تنبيهات النواقص (3 أو أقل)</div>
          <div className="text-xl font-black text-rose-600 mt-0.5 tabular-nums">
            {summary.lowCount}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو الباركود..."
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold"
          >
            <option value="all">كل الحالات</option>
            <option value="low">نواقص (3 أو أقل)</option>
            <option value="out">نفد من المستودع (0)</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold"
          >
            <option value="name">ترتيب: الاسم</option>
            <option value="stock_asc">الكمية (الأقل أولاً)</option>
            <option value="stock_desc">الكمية (الأكثر أولاً)</option>
            <option value="price_desc">السعر (الأعلى أولاً)</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير Excel</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onOpenProductModal()}
              className="bg-[#151942] hover:bg-[#232966] text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة صنف للمستودع</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="p-3">الباركود</th>
              <th className="p-3">اسم الصنف</th>
              <th className="p-3">التصنيف</th>
              {isAdmin && <th className="p-3">التكلفة</th>}
              <th className="p-3">سعر المبيع</th>
              <th className="p-3">الكمية</th>
              <th className="p-3">طباعة ستيكر وإجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 7 : 6} className="p-8 text-center text-slate-400">
                  لا توجد أصناف مطابقة للفلتر الحالي.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/80">
                  <td className="p-3 font-mono font-bold text-slate-600">{p.barcode}</td>
                  <td className="p-3 font-bold text-[#151942]">{p.name}</td>
                  <td className="p-3 text-slate-600">{p.category}</td>
                  {isAdmin && (
                    <td className={`p-3 font-bold text-slate-500 tabular-nums ${privacyClass}`}>
                      <div>{formatPrimaryMoney(p.cost, cur, rate)}</div>
                      <div className="text-[10px] text-slate-400 font-normal">
                        {formatSecondaryMoney(p.cost, cur, rate)}
                      </div>
                    </td>
                  )}
                  <td className="p-3 font-extrabold text-purple-700 tabular-nums">
                    <div>{formatPrimaryMoney(p.price, cur, rate)}</div>
                    <div className="text-[10px] text-slate-400 font-normal">
                      {formatSecondaryMoney(p.price, cur, rate)}
                    </div>
                  </td>
                  <td className="p-3 tabular-nums">
                    <span
                      className={`font-extrabold ${
                        p.stock === 0
                          ? 'text-rose-600'
                          : p.stock <= 3
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {p.stock}
                    </span>
                  </td>
                  <td className="p-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenBarcodeLabel(p)}
                      className="bg-[#151942] hover:bg-[#232966] text-white px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <Tag className="w-3 h-3" />
                      <span>ستيكر Zebra</span>
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenProductModal(p.id)}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProduct(p)}
                          className="text-rose-600 hover:text-rose-800 px-2 py-1 font-bold cursor-pointer"
                        >
                          حذف
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
