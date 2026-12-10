import React, { useEffect, useMemo, useState } from 'react';
import { Printer, Tag, X } from 'lucide-react';
import type { CurrencyCode, Product, StickerPriceMode } from '../../types';
import { formatPrimaryMoney } from '../../utils/helpers';
import { loadStickerPrefs, saveStickerPrefs } from './BarcodeLabelModal';

interface BatchBarcodePrintModalProps {
  open: boolean;
  products: Product[];
  initialSelectedIds: string[];
  defaultW: number;
  defaultH: number;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onPrintBatch: (params: {
    items: { product: Product; copies: number }[];
    wMm: number;
    hMm: number;
    priceMode: StickerPriceMode;
    showShop: boolean;
    showLogo: boolean;
  }) => void;
}

const PRICE_MODES: { id: StickerPriceMode; label: string }[] = [
  { id: 'both', label: 'دولار + سوري' },
  { id: 'syp', label: 'سوري فقط' },
  { id: 'usd', label: 'دولار فقط' },
  { id: 'none', label: 'بدون سعر' },
];

export const BatchBarcodePrintModal: React.FC<BatchBarcodePrintModalProps> = ({
  open,
  products,
  initialSelectedIds,
  defaultW,
  defaultH,
  primaryCurrency,
  exchangeRate,
  onClose,
  onPrintBatch,
}) => {
  const [copiesMap, setCopiesMap] = useState<Record<string, number>>({});
  const [search, setSearch] = useState('');
  const [wMm, setWMm] = useState(defaultW || 40);
  const [hMm, setHMm] = useState(defaultH || 25);
  const [priceMode, setPriceMode] = useState<StickerPriceMode>(() => loadStickerPrefs().priceMode);
  const [showShop, setShowShop] = useState<boolean>(() => loadStickerPrefs().showShop);
  const [showLogo, setShowLogo] = useState<boolean>(() => loadStickerPrefs().showLogo);

  useEffect(() => {
    if (!open) return;
    setWMm(defaultW || 40);
    setHMm(defaultH || 25);
    setSearch('');
    const init: Record<string, number> = {};
    const targetSet = new Set(initialSelectedIds);
    products.forEach((p) => {
      if (targetSet.size > 0) {
        init[p.id] = targetSet.has(p.id) ? 1 : 0;
      } else {
        init[p.id] = 0;
      }
    });
    setCopiesMap(init);
  }, [open, products, initialSelectedIds, defaultW, defaultH]);

  useEffect(() => {
    saveStickerPrefs({ priceMode, showShop, showLogo });
  }, [priceMode, showShop, showLogo]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q)
    );
  }, [products, search]);

  const totalStickers = useMemo(
    () => Object.values(copiesMap).reduce((s, n) => s + Math.max(0, n || 0), 0),
    [copiesMap]
  );

  const selectedItemsCount = useMemo(
    () => Object.values(copiesMap).filter((n) => (n || 0) > 0).length,
    [copiesMap]
  );

  if (!open) return null;

  const setAllVisibleCopies = (mode: 'stock' | 'one' | 'zero') => {
    setCopiesMap((prev) => {
      const next = { ...prev };
      filtered.forEach((p) => {
        if (mode === 'stock') next[p.id] = Math.max(1, p.stock || 0);
        else if (mode === 'one') next[p.id] = 1;
        else next[p.id] = 0;
      });
      return next;
    });
  };

  const handlePrint = () => {
    const items = products
      .map((p) => ({ product: p, copies: Math.max(0, Math.round(copiesMap[p.id] || 0)) }))
      .filter((it) => it.copies > 0);
    if (items.length === 0) return;
    onPrintBatch({
      items,
      wMm: Math.max(20, wMm || 40),
      hMm: Math.max(15, hMm || 25),
      priceMode,
      showShop,
      showLogo,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
        <div className="bg-[#0B1026] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="font-black text-sm">طباعة ستيكرات باركود دفعة واحدة (Zebra ZD220)</h3>
              <p className="text-[11px] text-cyan-200/80">
                اختر الأصناف وعدد الستيكرات لكل صنف لطباعتها متسلسلة دفعة واحدة بمقاس {wMm}×{hMm} مم Gap.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الباركود..."
              className="flex-1 min-w-[200px] px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:border-cyan-500"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAllVisibleCopies('stock')}
                className="px-3 py-1.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-800 hover:bg-purple-100 font-bold cursor-pointer"
              >
                تعيين النسخ = كمية المستودع
              </button>
              <button
                type="button"
                onClick={() => setAllVisibleCopies('one')}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-bold cursor-pointer"
              >
                1 لكل ظاهر
              </button>
              <button
                type="button"
                onClick={() => setAllVisibleCopies('zero')}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-bold text-rose-700 cursor-pointer"
              >
                تصفير الكل
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 font-bold text-slate-700">
                <span>العرض (مم):</span>
                <input
                  type="number"
                  min={20}
                  max={110}
                  value={wMm}
                  onChange={(e) => setWMm(parseFloat(e.target.value) || 40)}
                  className="w-16 p-1 border border-slate-200 rounded bg-white text-center tabular-nums"
                />
              </label>
              <label className="flex items-center gap-1.5 font-bold text-slate-700">
                <span>الارتفاع (مم):</span>
                <input
                  type="number"
                  min={15}
                  max={150}
                  value={hMm}
                  onChange={(e) => setHMm(parseFloat(e.target.value) || 25)}
                  className="w-16 p-1 border border-slate-200 rounded bg-white text-center tabular-nums"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex bg-slate-200/80 p-0.5 rounded-lg">
                {PRICE_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPriceMode(m.id)}
                    className={`px-2 py-1 rounded-md font-bold text-[11px] cursor-pointer transition ${
                      priceMode === m.id
                        ? 'bg-[#151942] text-white'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLogo}
                  onChange={(e) => setShowLogo(e.target.checked)}
                  className="accent-purple-600"
                />
                <span>اللوغو</span>
              </label>
              <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={showShop}
                  onChange={(e) => setShowShop(e.target.checked)}
                  className="accent-purple-600"
                />
                <span>اسم المحل</span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
              <tr>
                <th className="p-2.5">الباركود</th>
                <th className="p-2.5">الصنف</th>
                <th className="p-2.5">السعر</th>
                <th className="p-2.5 text-center">المتوفر</th>
                <th className="p-2.5 text-center">عدد الستيكرات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const qty = copiesMap[p.id] || 0;
                return (
                  <tr key={p.id} className={qty > 0 ? 'bg-purple-50/40' : 'hover:bg-slate-50'}>
                    <td className="p-2.5 font-mono font-bold text-slate-600">{p.barcode}</td>
                    <td className="p-2.5 font-bold text-[#151942]">{p.name}</td>
                    <td className="p-2.5 font-bold text-purple-700 tabular-nums">
                      {formatPrimaryMoney(p.price, primaryCurrency, exchangeRate)}
                    </td>
                    <td className="p-2.5 text-center font-bold tabular-nums text-slate-600">
                      {p.stock}
                    </td>
                    <td className="p-2.5 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCopiesMap((prev) => ({
                              ...prev,
                              [p.id]: Math.max(0, (prev[p.id] || 0) - 1),
                            }))
                          }
                          className="w-6 h-6 rounded border border-slate-300 bg-white hover:bg-slate-100 font-black cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={300}
                          value={qty}
                          onChange={(e) => {
                            const val = Math.min(300, Math.max(0, parseInt(e.target.value, 10) || 0));
                            setCopiesMap((prev) => ({ ...prev, [p.id]: val }));
                          }}
                          className="w-14 p-1 border border-slate-200 rounded text-center font-extrabold tabular-nums bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCopiesMap((prev) => ({
                              ...prev,
                              [p.id]: Math.min(300, (prev[p.id] || 0) + 1),
                            }))
                          }
                          className="w-6 h-6 rounded border border-slate-300 bg-white hover:bg-slate-100 font-black cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-extrabold text-[#151942] tabular-nums">
            الأصناف المحددة: <span className="text-purple-700">{selectedItemsCount}</span> · إجمالي الستيكرات للطباعة:{' '}
            <span className="text-cyan-700">{totalStickers}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={totalStickers === 0}
              onClick={handlePrint}
              className="px-5 py-2 rounded-xl bg-[#151942] hover:bg-[#232966] disabled:opacity-45 text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة {totalStickers} ستيكر على Zebra</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
