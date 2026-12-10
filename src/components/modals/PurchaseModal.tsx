import React, { useEffect, useMemo, useState } from 'react';
import { PackagePlus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CurrencyCode, Product, PurchaseItem, Supplier } from '../../types';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  normalizeBarcode,
} from '../../utils/helpers';

interface DraftPurchaseRow extends PurchaseItem {
  isNewProduct?: boolean;
  newCategory?: string;
  newSellPriceUsd?: number;
}

interface PurchaseModalProps {
  open: boolean;
  suppliers: Supplier[];
  products: Product[];
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onQuickAddSupplier: () => void;
  onSavePurchase: (params: {
    supplier: Supplier;
    invoiceNumber: string;
    items: PurchaseItem[];
    newProductsToCreate: Product[];
    updateProductCost: boolean;
    totalUsd: number;
    paidUsd: number;
    paymentMethod: string;
    deductFromDrawer: boolean;
    notes: string;
  }) => void;
}

export const PurchaseModal: React.FC<PurchaseModalProps> = ({
  open,
  suppliers,
  products,
  primaryCurrency,
  exchangeRate,
  onClose,
  onQuickAddSupplier,
  onSavePurchase,
}) => {
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [inputCurrency, setInputCurrency] = useState<CurrencyCode>(primaryCurrency);
  const [rows, setRows] = useState<DraftPurchaseRow[]>([]);
  const [searchProduct, setSearchProduct] = useState('');
  const [updateProductCost, setUpdateProductCost] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState('كاش');
  const [paidInput, setPaidInput] = useState('');
  const [deductFromDrawer, setDeductFromDrawer] = useState(true);
  const [error, setError] = useState('');

  // Quick inline new product drawer inside modal
  const [showNewProdForm, setShowNewProdForm] = useState(false);
  const [npBarcode, setNpBarcode] = useState('');
  const [npName, setNpName] = useState('');
  const [npCategory, setNpCategory] = useState('إكسسوارات');
  const [npCost, setNpCost] = useState('');
  const [npPrice, setNpPrice] = useState('');
  const [npQty, setNpQty] = useState('5');

  const rate = exchangeRate || 1;

  useEffect(() => {
    if (!open) return;
    setSupplierId((prev) => (prev && suppliers.some((s) => s.id === prev) ? prev : suppliers[0]?.id || ''));
    setInvoiceNumber('');
    setNotes('');
    setInputCurrency(primaryCurrency);
    setRows([]);
    setSearchProduct('');
    setUpdateProductCost(true);
    setPaymentMethod('كاش');
    setPaidInput('');
    setDeductFromDrawer(true);
    setShowNewProdForm(false);
    setNpBarcode('');
    setNpName('');
    setNpCategory('إكسسوارات');
    setNpCost('');
    setNpPrice('');
    setNpQty('5');
    setError('');
  }, [open, primaryCurrency, suppliers]);

  const matchingProducts = useMemo(() => {
    const q = searchProduct.trim().toLowerCase();
    const normQ = normalizeBarcode(searchProduct);
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (normQ && normalizeBarcode(p.barcode).includes(normQ))
      )
      .slice(0, 10);
  }, [products, searchProduct]);

  const totalUsd = useMemo(
    () => rows.reduce((s, r) => s + r.qty * r.unitCostUsd, 0),
    [rows]
  );

  if (!open) return null;

  const toUsd = (raw: number) => (inputCurrency === 'SYP' ? raw / rate : raw);
  const fromUsd = (usd: number) =>
    inputCurrency === 'SYP' ? Math.round(usd * rate) : Number(usd.toFixed(2));

  const switchCurrency = (next: CurrencyCode) => {
    if (next === inputCurrency) return;
    const paidVal = parseFloat(paidInput);
    if (!Number.isNaN(paidVal) && paidVal > 0) {
      setPaidInput(
        next === 'SYP'
          ? String(Math.round(paidVal * rate))
          : String(Number((paidVal / rate).toFixed(2)))
      );
    }
    const cVal = parseFloat(npCost);
    if (!Number.isNaN(cVal) && cVal > 0) {
      setNpCost(
        next === 'SYP' ? String(Math.round(cVal * rate)) : String(Number((cVal / rate).toFixed(2)))
      );
    }
    const pVal = parseFloat(npPrice);
    if (!Number.isNaN(pVal) && pVal > 0) {
      setNpPrice(
        next === 'SYP' ? String(Math.round(pVal * rate)) : String(Number((pVal / rate).toFixed(2)))
      );
    }
    setInputCurrency(next);
  };

  const addExistingProduct = (prod: Product) => {
    setError('');
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.productId === prod.id);
      if (idx !== -1) {
        return prev.map((r, i) =>
          i === idx
            ? {
                ...r,
                qty: r.qty + 1,
                totalCostUsd: Number(((r.qty + 1) * r.unitCostUsd).toFixed(4)),
              }
            : r
        );
      }
      const unitCostUsd = prod.cost || 0;
      return [
        ...prev,
        {
          productId: prod.id,
          barcode: prod.barcode,
          name: prod.name,
          qty: 1,
          unitCostUsd,
          totalCostUsd: unitCostUsd,
        },
      ];
    });
    setSearchProduct('');
  };

  const handleAddInlineNewProduct = () => {
    if (!npName.trim()) {
      setError('يرجى كتابة اسم الصنف الجديد.');
      return;
    }
    const qty = Math.max(1, parseInt(npQty, 10) || 1);
    const unitCostUsd = Math.max(0, toUsd(parseFloat(npCost) || 0));
    const sellPriceUsd = Math.max(0, toUsd(parseFloat(npPrice) || 0));
    const cleanBarcode =
      normalizeBarcode(npBarcode) || `TZS-${Math.floor(1000 + Math.random() * 9000)}`;
    const newId = `P${Date.now()}_${Math.floor(Math.random() * 900 + 100)}`;

    setRows((prev) => [
      ...prev,
      {
        productId: newId,
        barcode: cleanBarcode,
        name: npName.trim(),
        qty,
        unitCostUsd,
        totalCostUsd: Number((qty * unitCostUsd).toFixed(4)),
        isNewProduct: true,
        newCategory: npCategory.trim() || 'إكسسوارات',
        newSellPriceUsd: sellPriceUsd,
      },
    ]);
    setNpBarcode('');
    setNpName('');
    setNpCost('');
    setNpPrice('');
    setNpQty('5');
    setShowNewProdForm(false);
    setError('');
  };

  const updateRowQty = (idx: number, qty: number) => {
    const safeQty = Math.max(1, Math.round(qty) || 1);
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx
          ? { ...r, qty: safeQty, totalCostUsd: Number((safeQty * r.unitCostUsd).toFixed(4)) }
          : r
      )
    );
  };

  const updateRowUnitCost = (idx: number, rawInputVal: string) => {
    const raw = Math.max(0, parseFloat(rawInputVal) || 0);
    const unitCostUsd = toUsd(raw);
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx
          ? {
              ...r,
              unitCostUsd: Number(unitCostUsd.toFixed(6)),
              totalCostUsd: Number((r.qty * unitCostUsd).toFixed(4)),
            }
          : r
      )
    );
  };

  const removeRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const supplier = suppliers.find((s) => s.id === supplierId);
    if (!supplier) {
      setError('يرجى اختيار مورد أولاً (أو إضافة مورد جديد).');
      return;
    }
    if (rows.length === 0) {
      setError('يرجى إضافة صنف واحد على الأقل لفاتورة الشراء.');
      return;
    }

    const rawPaid = paidInput.trim() === '' ? (paymentMethod === 'آجل' ? 0 : totalUsd) : toUsd(parseFloat(paidInput) || 0);
    const paidUsd = Math.min(totalUsd, Math.max(0, Number(rawPaid.toFixed(4))));

    const items: PurchaseItem[] = rows.map((r) => ({
      productId: r.productId,
      barcode: r.barcode,
      name: r.name,
      qty: r.qty,
      unitCostUsd: Number(r.unitCostUsd.toFixed(6)),
      totalCostUsd: Number((r.qty * r.unitCostUsd).toFixed(4)),
    }));

    const newProductsToCreate: Product[] = rows
      .filter((r) => r.isNewProduct)
      .map((r) => ({
        id: r.productId,
        barcode: r.barcode,
        name: r.name,
        category: r.newCategory || 'إكسسوارات',
        cost: Number(r.unitCostUsd.toFixed(6)),
        price: Number((r.newSellPriceUsd ?? r.unitCostUsd * 1.25).toFixed(6)),
        stock: r.qty,
      }));

    onSavePurchase({
      supplier,
      invoiceNumber: invoiceNumber.trim(),
      items,
      newProductsToCreate,
      updateProductCost,
      totalUsd: Number(totalUsd.toFixed(4)),
      paidUsd,
      paymentMethod,
      deductFromDrawer: paidUsd > 0 && deductFromDrawer,
      notes: notes.trim(),
    });
    onClose();
  };

  const parsedPaidUsd =
    paidInput.trim() === ''
      ? paymentMethod === 'آجل'
        ? 0
        : totalUsd
      : Math.min(totalUsd, Math.max(0, toUsd(parseFloat(paidInput) || 0)));
  const remainingCreditUsd = Math.max(0, totalUsd - parsedPaidUsd);

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-3">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-3xl w-full p-5 space-y-3 max-h-[94vh] overflow-y-auto border border-slate-200 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
            <ShoppingBag className="w-4 h-4 text-purple-600" />
            <span>تسجيل فاتورة مشتريات وتوريد بضاعة للمستودع</span>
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

        {/* Supplier & Invoice Header */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-600">المورد *</label>
              <button
                type="button"
                onClick={onQuickAddSupplier}
                className="text-[11px] font-bold text-purple-700 hover:underline cursor-pointer"
              >
                + مورد جديد
              </button>
            </div>
            <select
              value={supplierId}
              onChange={(e) => {
                setSupplierId(e.target.value);
                setError('');
              }}
              className="w-full p-2 border border-slate-200 rounded-lg bg-slate-50 font-bold"
            >
              <option value="">-- اختر المورد --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.company ? `(${s.company})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-600 block mb-1">رقم فاتورة المورد (اختياري)</label>
            <input
              type="text"
              dir="ltr"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="SUP-INV-104"
              className="w-full p-2 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="font-bold text-slate-600 block mb-1">ملاحظات الشراء</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: بضاعة شواحن أصلية"
              className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Search Existing Product or Add New */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchProduct}
              onChange={(e) => setSearchProduct(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const norm = normalizeBarcode(searchProduct);
                  const exact = products.find(
                    (p) => normalizeBarcode(p.barcode) === norm || p.barcode === searchProduct.trim()
                  );
                  if (exact) {
                    addExistingProduct(exact);
                  } else if (matchingProducts.length === 1) {
                    addExistingProduct(matchingProducts[0]);
                  }
                }
              }}
              placeholder="ابحث أو امسح باركود الصنف لإضافته لفاتورة الشراء..."
              className="flex-1 min-w-[220px] p-2 border border-slate-200 rounded-lg bg-white outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              onClick={() => setShowNewProdForm((v) => !v)}
              className="px-3 py-2 rounded-lg bg-[#151942] hover:bg-[#232966] text-white font-bold flex items-center gap-1 cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>{showNewProdForm ? 'إخفاء نموذج الصنف' : '+ صنف جديد غير موجود'}</span>
            </button>
          </div>

          {searchProduct.trim() && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {matchingProducts.length === 0 ? (
                <span className="text-[11px] text-slate-500">
                  لا يوجد صنف مطابق — يمكنك إضافته عبر زر "+ صنف جديد".
                </span>
              ) : (
                matchingProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addExistingProduct(p)}
                    className="px-2.5 py-1 bg-white border border-slate-200 hover:border-cyan-500 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-emerald-600" />
                    <span>{p.name}</span>
                    <span className="text-slate-400 font-mono">({p.stock})</span>
                  </button>
                ))
              )}
            </div>
          )}

          {showNewProdForm && (
            <div className="bg-white border border-purple-200 rounded-xl p-3 space-y-2 mt-2">
              <div className="font-extrabold text-[#151942] text-[11px]">
                تعريف صنف جديد وتوريده مباشرة مع الفاتورة:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={npBarcode}
                  onChange={(e) => setNpBarcode(e.target.value)}
                  placeholder="الباركود (أو يولد تلقائياً)"
                  className="p-1.5 border border-slate-200 rounded-lg font-mono"
                />
                <input
                  type="text"
                  value={npName}
                  onChange={(e) => setNpName(e.target.value)}
                  placeholder="اسم الصنف *"
                  className="p-1.5 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={npCategory}
                  onChange={(e) => setNpCategory(e.target.value)}
                  placeholder="التصنيف"
                  className="p-1.5 border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={npCost}
                  onChange={(e) => setNpCost(e.target.value)}
                  placeholder={`سعر الشراء (${inputCurrency === 'SYP' ? 'ل.س' : '$'})`}
                  className="p-1.5 border border-slate-200 rounded-lg tabular-nums"
                />
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={npPrice}
                  onChange={(e) => setNpPrice(e.target.value)}
                  placeholder={`سعر المبيع المقترح (${inputCurrency === 'SYP' ? 'ل.س' : '$'})`}
                  className="p-1.5 border border-slate-200 rounded-lg tabular-nums"
                />
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    value={npQty}
                    onChange={(e) => setNpQty(e.target.value)}
                    placeholder="الكمية"
                    className="w-20 p-1.5 border border-slate-200 rounded-lg tabular-nums text-center"
                  />
                  <button
                    type="button"
                    onClick={handleAddInlineNewProduct}
                    className="flex-1 bg-purple-700 hover:bg-purple-800 text-white rounded-lg font-bold cursor-pointer"
                  >
                    إدراج
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Rows Table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
          <table className="w-full text-right">
            <thead className="bg-slate-100 text-slate-600 font-bold text-[11px]">
              <tr>
                <th className="p-2">الصنف</th>
                <th className="p-2 w-24 text-center">الكمية</th>
                <th className="p-2 w-32 text-center">
                  التكلفة ({inputCurrency === 'SYP' ? 'ل.س' : '$'})
                </th>
                <th className="p-2 text-left">الإجمالي</th>
                <th className="p-2 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    لم يتم إضافة أصناف بعد — ابحث عن صنف أو أضف صنفاً جديداً أعلاه.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => (
                  <tr key={r.productId}>
                    <td className="p-2">
                      <div className="font-bold text-[#151942]">
                        {r.name}
                        {r.isNewProduct && (
                          <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-bold">
                            صنف جديد
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                        {r.barcode}
                      </div>
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={1}
                        value={r.qty}
                        onChange={(e) => updateRowQty(idx, parseInt(e.target.value, 10) || 1)}
                        className="w-20 mx-auto block p-1 border border-slate-200 rounded text-center font-bold tabular-nums"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={fromUsd(r.unitCostUsd)}
                        onChange={(e) => updateRowUnitCost(idx, e.target.value)}
                        className="w-28 mx-auto block p-1 border border-slate-200 rounded text-center font-bold tabular-nums"
                      />
                    </td>
                    <td className="p-2 text-left font-black text-[#151942] tabular-nums">
                      {formatPrimaryMoney(r.totalCostUsd, primaryCurrency, rate)}
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Options & Payment Settlement */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
          <div className="space-y-2">
            <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={updateProductCost}
                onChange={(e) => setUpdateProductCost(e.target.checked)}
                className="accent-purple-600"
              />
              <span>تحديث سعر تكلفة الأصناف بالمستودع وفق الفاتورة</span>
            </label>
            <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={deductFromDrawer}
                onChange={(e) => setDeductFromDrawer(e.target.checked)}
                className="accent-purple-600"
              />
              <span>خصم المبلغ المدفوع الآن من صندوق اليوم كمصروف</span>
            </label>
            <div className="pt-1 flex items-center justify-between bg-white p-2 rounded-lg border border-slate-200">
              <span className="font-bold text-slate-600">إجمالي الفاتورة:</span>
              <div className="text-left tabular-nums">
                <div className="font-black text-base text-[#151942]">
                  {formatPrimaryMoney(totalUsd, primaryCurrency, rate)}
                </div>
                <div className="text-[10px] text-slate-400">
                  {formatSecondaryMoney(totalUsd, primaryCurrency, rate)}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-slate-600 block mb-1">طريقة الدفع:</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => {
                    const m = e.target.value;
                    setPaymentMethod(m);
                    if (m === 'آجل') {
                      setPaidInput('0');
                    } else if (paidInput === '0') {
                      setPaidInput('');
                    }
                  }}
                  className="w-full p-2 border border-slate-200 rounded-lg bg-white font-bold"
                >
                  <option value="كاش">نقدي (كاش)</option>
                  <option value="شام كاش">شام كاش</option>
                  <option value="سيريتل/MTN كاش">سيريتل / MTN كاش</option>
                  <option value="آجل">آجل (على الحساب)</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">
                  المدفوع الآن ({inputCurrency === 'SYP' ? 'ل.س' : '$'}):
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={paidInput}
                  onChange={(e) => setPaidInput(e.target.value)}
                  placeholder={String(fromUsd(totalUsd))}
                  className="w-full p-2 border border-slate-200 rounded-lg bg-white font-bold tabular-nums"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaidInput(String(fromUsd(totalUsd)))}
                  className="px-2 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 rounded font-bold text-[11px] cursor-pointer"
                >
                  دفع كامل
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('آجل');
                    setPaidInput('0');
                  }}
                  className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded font-bold text-[11px] cursor-pointer"
                >
                  على الحساب (0)
                </button>
              </div>
              <div className="text-[11px] font-bold text-amber-700 tabular-nums">
                متبقي آجل: {formatPrimaryMoney(remainingCreditUsd, primaryCurrency, rate)}
              </div>
            </div>
          </div>
        </div>

        {error && <div className="text-xs text-rose-600 font-bold">{error}</div>}

        <button
          type="submit"
          className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-extrabold rounded-xl text-xs cursor-pointer"
        >
          اعتماد فاتورة المشتريات وتحديث المستودع
        </button>
      </form>
    </div>
  );
};
