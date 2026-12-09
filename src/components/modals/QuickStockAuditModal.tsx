import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, RotateCcw, ScanBarcode, X } from 'lucide-react';
import type { CurrencyCode, Product, StaffRole } from '../../types';
import { formatPrimaryMoney, normalizeBarcode } from '../../utils/helpers';
import { playAccountingSound } from '../../utils/soundEngine';

interface QuickStockAuditModalProps {
  open: boolean;
  products: Product[];
  userRole: StaffRole;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onCommitAudit: (adjustments: { product: Product; nextStock: number }[]) => Promise<void>;
}

type AuditFilter = 'all' | 'scanned' | 'diff' | 'unscanned';

export const QuickStockAuditModal: React.FC<QuickStockAuditModalProps> = ({
  open,
  products,
  userRole,
  primaryCurrency,
  exchangeRate,
  onClose,
  onCommitAudit,
}) => {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [scannedIds, setScannedIds] = useState<Record<string, boolean>>({});
  const [scanInput, setScanInput] = useState('');
  const [lastScannedName, setLastScannedName] = useState('');
  const [unknownCode, setUnknownCode] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [submitting, setSubmitting] = useState(false);

  const scanRef = useRef<HTMLInputElement | null>(null);
  const isAdmin = userRole === 'admin';

  useEffect(() => {
    if (!open) return;
    const initial: Record<string, number> = {};
    products.forEach((p) => {
      initial[p.id] = p.stock;
    });
    setCounts(initial);
    setScannedIds({});
    setScanInput('');
    setLastScannedName('');
    setUnknownCode('');
    setSearch('');
    setFilter('all');
    window.setTimeout(() => scanRef.current?.focus(), 60);
  }, [open, products]);

  const handleScanCode = (raw: string) => {
    const code = normalizeBarcode(raw);
    if (!code) return;
    setUnknownCode('');

    const prod = products.find((p) => normalizeBarcode(p.barcode) === code);
    if (!prod) {
      playAccountingSound('scan_error');
      setUnknownCode(code);
      setLastScannedName('');
      return;
    }

    playAccountingSound('scan_ok');
    setScannedIds((prevScanned) => {
      const alreadyScanned = Boolean(prevScanned[prod.id]);
      setCounts((prevCounts) => ({
        ...prevCounts,
        [prod.id]: alreadyScanned ? (prevCounts[prod.id] ?? 0) + 1 : 1,
      }));
      return { ...prevScanned, [prod.id]: true };
    });
    setLastScannedName(prod.name);
  };

  const summary = useMemo(() => {
    let scannedCount = 0;
    let diffItems = 0;
    let surplusUnits = 0;
    let deficitUnits = 0;
    let netCostVarianceUsd = 0;

    for (const p of products) {
      if (scannedIds[p.id]) scannedCount += 1;
      const counted = counts[p.id] ?? p.stock;
      const diff = counted - p.stock;
      if (diff !== 0) {
        diffItems += 1;
        if (diff > 0) surplusUnits += diff;
        else deficitUnits += Math.abs(diff);
        netCostVarianceUsd += diff * (p.cost || 0);
      }
    }
    return {
      scannedCount,
      diffItems,
      surplusUnits,
      deficitUnits,
      netCostVarianceUsd,
    };
  }, [products, counts, scannedIds]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        const matchesQ =
          !q || p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q);
        if (!matchesQ) return false;
        const counted = counts[p.id] ?? p.stock;
        const diff = counted - p.stock;
        if (filter === 'scanned') return Boolean(scannedIds[p.id]);
        if (filter === 'diff') return diff !== 0;
        if (filter === 'unscanned') return !scannedIds[p.id];
        return true;
      })
      .sort((a, b) => {
        const aScanned = scannedIds[a.id] ? 1 : 0;
        const bScanned = scannedIds[b.id] ? 1 : 0;
        if (aScanned !== bScanned) return bScanned - aScanned;
        return a.name.localeCompare(b.name, 'ar');
      });
  }, [products, counts, scannedIds, search, filter]);

  if (!open) return null;

  const exportAuditCsv = () => {
    const csvRows = [['الباركود', 'اسم الصنف', 'المخزون بالنظام', 'الجرد الفعلي', 'الفارق']];
    products.forEach((p) => {
      const counted = counts[p.id] ?? p.stock;
      csvRows.push([
        p.barcode,
        `"${p.name.replace(/"/g, '""')}"`,
        String(p.stock),
        String(counted),
        String(counted - p.stock),
      ]);
    });
    const content = '\uFEFF' + csvRows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `TZS_Stock_Audit_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleApply = async () => {
    if (!isAdmin || submitting) return;
    const adjustments = products
      .map((p) => ({
        product: p,
        nextStock: Math.max(0, Math.round(counts[p.id] ?? p.stock)),
      }))
      .filter((a) => a.nextStock !== a.product.stock);
    if (adjustments.length === 0) return;

    setSubmitting(true);
    try {
      await onCommitAudit(adjustments);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
        <div className="bg-[#0B1026] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="font-black text-sm">جرد المستودع السريع بالباركود</h3>
              <p className="text-[11px] text-cyan-200/80">
                أول مسحة تبدأ العد الفعلي من 1، وكل مسحة إضافية تزيد +1 تلقائياً للمطابقة السريعة.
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

        <div className="p-4 space-y-3 border-b border-slate-200 bg-slate-50">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[240px]">
              <ScanBarcode className="w-4 h-4 text-purple-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={scanRef}
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleScanCode(scanInput);
                    setScanInput('');
                  }
                }}
                placeholder="وجّه قارئ الباركود هنا وامسح القطع واحدة تلو الأخرى..."
                className="w-full pr-10 pl-3 py-2.5 bg-white border-2 border-purple-300 focus:border-cyan-500 rounded-xl text-xs font-bold outline-none"
              />
            </div>

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="فلترة بالاسم أو الباركود..."
              className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-cyan-500"
            />
          </div>

          {lastScannedName && (
            <div className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>تم مسح وزيادة العداد: {lastScannedName}</span>
            </div>
          )}

          {unknownCode && (
            <div className="text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5">
              الباركود <span className="font-mono">{unknownCode}</span> غير موجود في قائمة الأصناف.
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
              <div className="text-[10px] text-slate-500 font-bold">تم مسحها الآن</div>
              <div className="font-black text-[#151942] tabular-nums">
                {summary.scannedCount} / {products.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
              <div className="text-[10px] text-slate-500 font-bold">أصناف فيها فارق</div>
              <div className="font-black text-purple-700 tabular-nums">{summary.diffItems}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
              <div className="text-[10px] text-slate-500 font-bold">زيادة (+)</div>
              <div className="font-black text-emerald-600 tabular-nums">+{summary.surplusUnits}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
              <div className="text-[10px] text-slate-500 font-bold">عجز / نقص (-)</div>
              <div className="font-black text-rose-600 tabular-nums">-{summary.deficitUnits}</div>
            </div>
            {isAdmin && (
              <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
                <div className="text-[10px] text-slate-500 font-bold">صافي فارق التكلفة</div>
                <div
                  className={`font-black tabular-nums ${
                    summary.netCostVarianceUsd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {summary.netCostVarianceUsd >= 0 ? '+' : ''}
                  {formatPrimaryMoney(summary.netCostVarianceUsd, primaryCurrency, exchangeRate)}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {(
              [
                ['all', 'كل الأصناف'],
                ['scanned', 'تم مسحها'],
                ['diff', 'بها فارق فقط'],
                ['unscanned', 'لم تُمسح بعد'],
              ] as [AuditFilter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`px-3 py-1 rounded-lg font-bold border cursor-pointer transition ${
                  filter === id
                    ? 'bg-[#151942] text-white border-[#151942]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
              <tr>
                <th className="p-2.5">الباركود</th>
                <th className="p-2.5">الصنف</th>
                <th className="p-2.5 text-center">الكمية بالنظام</th>
                <th className="p-2.5 text-center">العدّ الفعلي</th>
                <th className="p-2.5 text-center">الفارق</th>
                <th className="p-2.5 text-center">إعادة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => {
                const counted = counts[p.id] ?? p.stock;
                const diff = counted - p.stock;
                const isScanned = Boolean(scannedIds[p.id]);
                return (
                  <tr
                    key={p.id}
                    className={
                      isScanned
                        ? 'bg-cyan-50/45'
                        : diff !== 0
                        ? 'bg-amber-50/40'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="p-2.5 font-mono font-bold text-slate-600">{p.barcode}</td>
                    <td className="p-2.5 font-bold text-[#151942]">
                      {p.name}
                      {isScanned && (
                        <span className="mr-1.5 text-[10px] font-extrabold text-cyan-700">
                          • تم المسح
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 text-center font-bold tabular-nums text-slate-600">
                      {p.stock}
                    </td>
                    <td className="p-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setScannedIds((prev) => ({ ...prev, [p.id]: true }));
                            setCounts((prev) => ({
                              ...prev,
                              [p.id]: Math.max(0, (prev[p.id] ?? p.stock) - 1),
                            }));
                          }}
                          className="w-6 h-6 rounded border border-slate-300 bg-white hover:bg-slate-100 font-black cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={counted}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            setScannedIds((prev) => ({ ...prev, [p.id]: true }));
                            setCounts((prev) => ({ ...prev, [p.id]: val }));
                          }}
                          className="w-14 p-1 border border-slate-200 rounded text-center font-extrabold tabular-nums bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setScannedIds((prev) => ({ ...prev, [p.id]: true }));
                            setCounts((prev) => ({
                              ...prev,
                              [p.id]: (prev[p.id] ?? p.stock) + 1,
                            }));
                          }}
                          className="w-6 h-6 rounded border border-slate-300 bg-white hover:bg-slate-100 font-black cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td className="p-2.5 text-center font-black tabular-nums">
                      {diff === 0 ? (
                        <span className="text-emerald-700">مطابق</span>
                      ) : diff > 0 ? (
                        <span className="text-amber-700">+{diff}</span>
                      ) : (
                        <span className="text-rose-700">{diff}</span>
                      )}
                    </td>
                    <td className="p-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setCounts((prev) => ({ ...prev, [p.id]: p.stock }));
                          setScannedIds((prev) => {
                            const copy = { ...prev };
                            delete copy[p.id];
                            return copy;
                          });
                        }}
                        title="إرجاع للكمية الدفترية"
                        className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={exportAuditCsv}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير تقرير الجرد (Excel)</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer"
            >
              إغلاق
            </button>
            {isAdmin ? (
              <button
                type="button"
                disabled={summary.diffItems === 0 || submitting}
                onClick={() => void handleApply()}
                className="px-5 py-2 rounded-xl bg-[#151942] hover:bg-[#232966] disabled:opacity-45 text-white font-extrabold cursor-pointer"
              >
                {submitting
                  ? 'جاري الحفظ...'
                  : `اعتماد وتحديث (${summary.diffItems}) أصناف بالمستودع`}
              </button>
            ) : (
              <span className="text-[11px] font-bold text-amber-700">
                اعتماد تعديل الكميات متاح للمدير فقط — يمكنك تصدير التقرير للإدارة.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
