import React, { useMemo, useState } from 'react';
import { LayoutGrid, List, Lock, Plus, ShoppingCart, Trash2, Zap } from 'lucide-react';
import type { CartItem, InvoiceCurrencyMode, Product, StaffRole, StoreState } from '../../types';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  formatSyp,
  formatUsd,
} from '../../utils/helpers';

interface PosViewProps {
  state: StoreState;
  userRole: StaffRole;
  cart: CartItem[];
  onAddProduct: (prodId: string) => void;
  onAddQuickService: (name: string, priceUsd: number) => void;
  onOpenCustomItemModal: () => void;
  onUpdateCartQty: (idx: number, delta: number) => void;
  onUpdateCartPrice: (idx: number, newUnitPriceUsd: number) => void;
  onUpdateCartSerial: (idx: number, serial: string) => void;
  onClearCart: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'warn') => void;
  onCheckout: (params: {
    custName: string;
    custPhone: string;
    warrantyDays: number;
    payment: string;
    discount: number;
    discountPct: number;
    currencyMode: InvoiceCurrencyMode;
  }) => void;
}

const QUICK_SERVICES = [
  { name: 'صور شخصية (6 صور)', priceUsd: 1.5, label: 'صور شخصية' },
  { name: 'تصوير وطباعة مستندات', priceUsd: 0.5, label: 'طباعة / تصوير' },
  { name: 'تسديد فاتورة / تحويل رصيد', priceUsd: 1, label: 'تسديد / رصيد' },
  { name: 'سوفت وير / تنزيل ألعاب وبرامج', priceUsd: 3, label: 'ألعاب / سوفت وير' },
];

export const PosView: React.FC<PosViewProps> = ({
  state,
  userRole,
  cart,
  onAddProduct,
  onAddQuickService,
  onOpenCustomItemModal,
  onUpdateCartQty,
  onUpdateCartPrice,
  onUpdateCartSerial,
  onClearCart,
  onNotify,
  onCheckout,
}) => {
  const [activeCategory, setActiveCategory] = useState('الكل');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'stock_desc' | 'price_asc' | 'price_desc' | 'name'>(
    'stock_desc'
  );
  const [compactView, setCompactView] = useState(false);

  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [warrantyDays, setWarrantyDays] = useState(30);
  const [payment, setPayment] = useState('كاش');
  const [discountInput, setDiscountInput] = useState('0');
  const [paidInput, setPaidInput] = useState('');
  const [invoiceCurrencyMode, setInvoiceCurrencyMode] = useState<InvoiceCurrencyMode>(
    state.settings.primaryCurrency === 'SYP' ? 'syp' : 'both'
  );

  const cur = state.settings.primaryCurrency;
  const rate = state.settings.exchangeRate || 1;
  const isAdmin = userRole === 'admin';
  const isCashier = userRole === 'cashier';

  const categories = useMemo(
    () => ['الكل', ...Array.from(new Set(state.products.map((p) => p.category)))],
    [state.products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.products.filter((p) => {
      const matchCat = activeCategory === 'الكل' || p.category === activeCategory;
      const matchQ =
        !q || p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
    return [...list].sort((a: Product, b: Product) => {
      if (sort === 'stock_desc') return b.stock - a.stock;
      if (sort === 'price_asc') return a.price - b.price;
      if (sort === 'price_desc') return b.price - a.price;
      return a.name.localeCompare(b.name, 'ar');
    });
  }, [state.products, activeCategory, search, sort]);

  const subtotalUsd = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cart]
  );

  const rawDiscount = Math.max(0, parseFloat(discountInput) || 0);
  const discountUsd = cur === 'SYP' ? rawDiscount / rate : rawDiscount;
  const maxCashierDiscountUsd = subtotalUsd * 0.05;
  const discountPct =
    subtotalUsd > 0 ? Math.min(100, Math.round((discountUsd / subtotalUsd) * 1000) / 10) : 0;
  const exceedsCashierLimit = isCashier && discountUsd > maxCashierDiscountUsd + 0.005;
  const totalUsd = Math.max(0, subtotalUsd - discountUsd);

  const rawPaid = parseFloat(paidInput) || 0;
  const paidUsd = cur === 'SYP' ? rawPaid / rate : rawPaid;
  const changeUsd = paidUsd > totalUsd ? paidUsd - totalUsd : 0;

  const handleCompleteSale = () => {
    if (exceedsCashierLimit) {
      onNotify('الحد الأقصى للخصم المسموح به للكاشير هو 5% فقط من قيمة الفاتورة.', 'warn');
      return;
    }
    onCheckout({
      custName: custName.trim() || 'زبون نقدي',
      custPhone: custPhone.trim(),
      warrantyDays,
      payment,
      discount: discountUsd,
      discountPct,
      currencyMode: invoiceCurrencyMode,
    });
    setCustName('');
    setCustPhone('');
    setDiscountInput('0');
    setPaidInput('');
  };

  const quickTenderValues =
    cur === 'SYP'
      ? [
          { label: 'بالضبط', val: Math.round(totalUsd * rate) },
          { label: '+50 ألف', val: Math.round(totalUsd * rate) + 50000 },
          { label: '+100 ألف', val: Math.round(totalUsd * rate) + 100000 },
        ]
      : [
          { label: 'بالضبط', val: Number(totalUsd.toFixed(2)) },
          { label: '+$10', val: Math.ceil(totalUsd) + 10 },
          { label: '+$50', val: Math.ceil(totalUsd) + 50 },
        ];

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <div className="lg:col-span-8 space-y-3">
        {/* Quick Services */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-extrabold text-[#151942] flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-purple-600" />
              خدمات سريعة:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {QUICK_SERVICES.map((srv) => (
                <button
                  key={srv.name}
                  type="button"
                  onClick={() => onAddQuickService(srv.name, srv.priceUsd)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-cyan-500 hover:bg-cyan-50/40 text-xs font-bold text-[#151942] transition whitespace-nowrap cursor-pointer tabular-nums"
                >
                  {srv.label} ({formatPrimaryMoney(srv.priceUsd, cur, rate)})
                </button>
              ))}
              {isAdmin && (
                <button
                  type="button"
                  onClick={onOpenCustomItemModal}
                  className="px-3 py-1.5 rounded-lg bg-[#151942] hover:bg-[#232966] text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>خدمة / جهاز مخصص</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  activeCategory === cat
                    ? 'bg-[#151942] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الكود..."
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
            />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold"
            >
              <option value="stock_desc">المتوفر أولاً</option>
              <option value="price_asc">الأقل سعراً</option>
              <option value="price_desc">الأعلى سعراً</option>
              <option value="name">الاسم (أ-ي)</option>
            </select>
            <button
              type="button"
              onClick={() => setCompactView((v) => !v)}
              className="p-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 cursor-pointer"
              title="تبديل طريقة العرض"
            >
              {compactView ? <LayoutGrid className="w-4 h-4" /> : <List className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Products */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
            لا توجد أصناف مطابقة للبحث في المستودع.
          </div>
        ) : compactView ? (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-2.5">الباركود</th>
                  <th className="p-2.5">الصنف</th>
                  <th className="p-2.5">المتوفر</th>
                  <th className="p-2.5">السعر ({cur === 'SYP' ? 'ل.س' : '$'})</th>
                  <th className="p-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-mono text-slate-500">{p.barcode}</td>
                    <td className="p-2.5 font-bold text-[#151942]">{p.name}</td>
                    <td className="p-2.5 tabular-nums font-semibold">{p.stock}</td>
                    <td className="p-2.5 font-extrabold text-purple-700 tabular-nums">
                      {formatPrimaryMoney(p.price, cur, rate)}
                    </td>
                    <td className="p-2.5 text-left">
                      <button
                        type="button"
                        disabled={p.stock <= 0}
                        onClick={() => onAddProduct(p.id)}
                        className="px-3 py-1 rounded-lg bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-bold disabled:opacity-40 cursor-pointer"
                      >
                        + أضف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={p.stock <= 0}
                onClick={() => onAddProduct(p.id)}
                className={`text-right bg-white border border-slate-200 rounded-2xl p-3 flex flex-col justify-between transition ${
                  p.stock > 0
                    ? 'cursor-pointer hover:border-purple-500 hover:shadow-sm'
                    : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <div className="w-full">
                  <div className="flex items-center justify-between text-[11px] mb-1.5 text-slate-500">
                    <span className="font-mono truncate">{p.barcode}</span>
                    <span
                      className={`font-bold tabular-nums ${
                        p.stock === 0
                          ? 'text-rose-600'
                          : p.stock <= 3
                          ? 'text-amber-700'
                          : 'text-cyan-700'
                      }`}
                    >
                      باقي {p.stock}
                    </span>
                  </div>
                  <div className="font-bold text-xs text-[#151942] line-clamp-2 leading-snug">
                    {p.name}
                  </div>
                </div>
                <div className="w-full mt-3 pt-2 border-t border-slate-100 flex items-baseline justify-between gap-1">
                  <span className="font-black text-sm text-purple-700 tabular-nums">
                    {formatPrimaryMoney(p.price, cur, rate)}
                  </span>
                  <span className="text-[10px] text-slate-400 font-semibold tabular-nums">
                    {formatSecondaryMoney(p.price, cur, rate)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sales Cart */}
      <div className="lg:col-span-4 bg-white border border-slate-200 border-t-4 border-t-purple-600 rounded-2xl p-4 flex flex-col justify-between sticky top-24">
        <div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 mb-3">
            <h2 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
              <ShoppingCart className="w-4 h-4 text-purple-600" />
              <span>فاتورة بيع جديدة</span>
            </h2>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearCart();
                  setDiscountInput('0');
                  setPaidInput('');
                }}
                className="text-xs text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>تفريغ</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 mb-3">
            <input
              type="text"
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              placeholder="اسم الزبون (اختياري)"
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:border-cyan-500 outline-none"
            />
            <input
              type="text"
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              placeholder="رقم الواتساب (09...)"
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:border-cyan-500 outline-none"
            />
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto mb-3">
            {cart.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400">
                السلة فارغة — امسح الباركود أو اضغط على أي صنف
              </div>
            ) : (
              cart.map((c, idx) => {
                const displayUnitPrice =
                  cur === 'SYP' ? Math.round(c.price * rate) : Number(c.price.toFixed(2));
                return (
                  <div
                    key={`${c.id}-${idx}`}
                    className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-[#151942] truncate">{c.name}</div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                          <span>سعر:</span>
                          {isAdmin ? (
                            <input
                              type="number"
                              min={0}
                              step={cur === 'SYP' ? 500 : 0.5}
                              value={displayUnitPrice}
                              onChange={(e) => {
                                const v = parseFloat(e.target.value) || 0;
                                const nextUsd = cur === 'SYP' ? v / rate : v;
                                onUpdateCartPrice(idx, Math.max(0, nextUsd));
                              }}
                              className="w-20 px-1.5 py-0.5 text-[11px] font-bold text-[#151942] bg-white border border-slate-200 rounded tabular-nums"
                            />
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 font-bold text-slate-700 tabular-nums"
                              title="تعديل السعر محصور بالمدير"
                            >
                              <Lock className="w-2.5 h-2.5 text-slate-400" />
                              {formatPrimaryMoney(c.price, cur, rate)}
                            </span>
                          )}
                          <span>× {c.qty}</span>
                          <strong className="text-purple-700 tabular-nums mr-auto">
                            {formatPrimaryMoney(c.price * c.qty, cur, rate)}
                          </strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateCartQty(idx, -1)}
                          className="w-6 h-6 rounded-lg bg-white border border-slate-200 font-bold cursor-pointer hover:bg-slate-100"
                        >
                          -
                        </button>
                        <span className="w-5 text-center font-bold tabular-nums">{c.qty}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateCartQty(idx, 1)}
                          className="w-6 h-6 rounded-lg bg-white border border-slate-200 font-bold cursor-pointer hover:bg-slate-100"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={c.serial}
                      onChange={(e) => onUpdateCartSerial(idx, e.target.value)}
                      placeholder="IMEI / السيريال للضمان (اختياري)..."
                      className="w-full px-2 py-1 text-[11px] font-mono bg-white border border-slate-200 rounded-md focus:border-cyan-500 outline-none"
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="border-t border-slate-200 pt-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-semibold">عملة الفاتورة:</span>
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              {(
                [
                  { id: 'syp', label: 'ل.س فقط' },
                  { id: 'usd', label: '$ فقط' },
                  { id: 'both', label: 'دولار + سوري' },
                ] as { id: InvoiceCurrencyMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setInvoiceCurrencyMode(m.id)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition ${
                    invoiceCurrencyMode === m.id
                      ? 'bg-[#151942] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-semibold">مدة الضمان:</span>
            <select
              value={warrantyDays}
              onChange={(e) => setWarrantyDays(parseInt(e.target.value, 10) || 0)}
              className="border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold bg-slate-50"
            >
              <option value={0}>بدون ضمان</option>
              <option value={7}>أسبوع (7 أيام)</option>
              <option value={14}>أسبوعين (14 يوم)</option>
              <option value={30}>شهر (30 يوم)</option>
              <option value={90}>3 أشهر (90 يوم)</option>
              <option value={365}>سنة كاملة</option>
            </select>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-semibold">طريقة الدفع:</span>
            <select
              value={payment}
              onChange={(e) => setPayment(e.target.value)}
              className="border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold bg-slate-50"
            >
              <option value="كاش">نقدي (كاش)</option>
              <option value="شام كاش">شام كاش</option>
              <option value="سيريتل/MTN كاش">سيريتل / MTN كاش</option>
              <option value="آجل (دين)">آجل (تسجيل دين)</option>
            </select>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 font-semibold">
                حسم ({cur === 'SYP' ? 'ل.س' : '$'}):
                {isCashier && <span className="text-[10px] text-slate-400 mr-1">(أقصى 5%)</span>}
              </span>
              <input
                type="number"
                min={0}
                step={cur === 'SYP' ? 1000 : 0.5}
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className={`w-24 text-left border rounded-lg px-2 py-1 text-xs font-bold tabular-nums ${
                  exceedsCashierLimit ? 'border-rose-500 text-rose-700' : 'border-slate-200'
                }`}
              />
            </div>
            {exceedsCashierLimit && (
              <div className="text-[10px] text-rose-600 font-bold">
                تجاوزت الحد المسموح للكاشير (5% ={' '}
                {formatPrimaryMoney(maxCashierDiscountUsd, cur, rate)})
              </div>
            )}
          </div>

          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-semibold">
                المقبوض ({cur === 'SYP' ? 'ل.س' : '$'}):
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step={cur === 'SYP' ? 5000 : 1}
                  placeholder="0"
                  value={paidInput}
                  onChange={(e) => setPaidInput(e.target.value)}
                  className="w-24 text-left border border-slate-300 bg-white rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums"
                />
                <span className="text-[11px] font-extrabold text-emerald-700 tabular-nums">
                  الباقي: {formatPrimaryMoney(changeUsd, cur, rate)}
                </span>
              </div>
            </div>
            {cart.length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                {quickTenderValues.map((qt) => (
                  <button
                    key={qt.label}
                    type="button"
                    onClick={() => setPaidInput(String(qt.val))}
                    className="px-2 py-0.5 rounded bg-white border border-slate-200 hover:border-cyan-500 text-[10px] font-bold text-slate-700 cursor-pointer"
                  >
                    {qt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-gradient-to-l from-[#0B1026] to-[#2B1055] text-white p-3.5 rounded-xl flex items-center justify-between border-b-4 border-cyan-400">
            <div>
              <div className="text-[11px] text-cyan-300 font-semibold">الإجمالي المطلوب</div>
              <div className="text-xs text-amber-300 font-extrabold tabular-nums">
                {cur === 'SYP' ? formatUsd(totalUsd) : formatSyp(totalUsd, rate)}
              </div>
            </div>
            <div className="text-2xl font-black tabular-nums">
              {cur === 'SYP' ? formatSyp(totalUsd, rate) : formatUsd(totalUsd)}
            </div>
          </div>

          <button
            id="posCheckoutBtn"
            type="button"
            onClick={handleCompleteSale}
            disabled={cart.length === 0 || exceedsCashierLimit}
            className="w-full py-3 bg-gradient-to-l from-cyan-500 to-purple-700 hover:brightness-105 disabled:opacity-45 text-white font-extrabold rounded-xl text-sm transition cursor-pointer"
          >
            إتمام البيع وإصدار الفاتورة (F9)
          </button>
        </div>
      </div>
    </section>
  );
};
