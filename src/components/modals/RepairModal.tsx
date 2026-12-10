import React, { useEffect, useRef, useState } from 'react';
import { Undo2, X } from 'lucide-react';
import type { CurrencyCode, Product, RepairOrder, StaffRole } from '../../types';
import { formatPrimaryMoney } from '../../utils/helpers';
import { getPatternGridCoords } from '../../utils/patternLock';

interface RepairModalProps {
  open: boolean;
  editingRepair?: RepairOrder | null;
  products: Product[];
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  userRole: StaffRole;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    custName: string;
    custPhone: string;
    device: string;
    imei: string;
    issue: string;
    price: number;
    depositUsd: number;
    accessories: string;
    conditionNote: string;
    estimatedDelivery: string;
    assignedTech: string;
    partId: string;
    passcode: string;
    pattern: string;
    checks: string[];
    printSticker?: boolean;
  }) => void;
}

const DEFAULT_CHECKS = ['الشاشة سليمة', 'الشحن يعمل', 'الكاميرات سليمة', 'البصمة/FaceID', 'الصوت والسماعات'];
const AUTO_STICKER_KEY = 'tzs_repair_auto_sticker_v1';

export const RepairModal: React.FC<RepairModalProps> = ({
  open,
  editingRepair,
  products,
  primaryCurrency,
  exchangeRate,
  userRole,
  onClose,
  onSave,
}) => {
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [device, setDevice] = useState('');
  const [imei, setImei] = useState('');
  const [issue, setIssue] = useState('');
  const [price, setPrice] = useState('');
  const [deposit, setDeposit] = useState('');
  const [accessories, setAccessories] = useState('');
  const [conditionNote, setConditionNote] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState('');
  const [assignedTech, setAssignedTech] = useState('');
  const [passcode, setPasscode] = useState('');
  const [partId, setPartId] = useState('');
  const [checks, setChecks] = useState<string[]>(DEFAULT_CHECKS);
  const [pattern, setPattern] = useState<number[]>([]);
  const [isDrawingPattern, setIsDrawingPattern] = useState(false);
  const [printSticker, setPrintSticker] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_STICKER_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [error, setError] = useState('');
  const padRef = useRef<HTMLDivElement | null>(null);

  const rate = exchangeRate || 1;
  const isSyp = primaryCurrency === 'SYP';
  const isAdmin = userRole === 'admin';
  const isTech = userRole === 'technician';

  useEffect(() => {
    if (!open) return;
    if (editingRepair) {
      setCustName(editingRepair.custName || '');
      setCustPhone(editingRepair.custPhone || '');
      setDevice(editingRepair.device || '');
      setImei(editingRepair.imei || '');
      setIssue(editingRepair.issue || '');
      setPrice(
        editingRepair.price
          ? isSyp
            ? String(Math.round(editingRepair.price * rate))
            : String(editingRepair.price)
          : ''
      );
      setDeposit(
        editingRepair.depositUsd
          ? isSyp
            ? String(Math.round(editingRepair.depositUsd * rate))
            : String(editingRepair.depositUsd)
          : ''
      );
      setAccessories(editingRepair.accessories || '');
      setConditionNote(editingRepair.conditionNote || '');
      setEstimatedDelivery(editingRepair.estimatedDelivery || '');
      setAssignedTech(editingRepair.assignedTech || '');
      setPasscode(editingRepair.passcode || '');
      setPartId(editingRepair.partId || '');
      setChecks(Array.isArray(editingRepair.checks) ? editingRepair.checks : DEFAULT_CHECKS);
      setPattern(
        editingRepair.pattern
          ? editingRepair.pattern
              .split('→')
              .map((n) => parseInt(n, 10))
              .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 9)
          : []
      );
      setIsDrawingPattern(false);
      setError('');
    } else {
      setCustName('');
      setCustPhone('');
      setDevice('');
      setImei('');
      setIssue('');
      setPrice('');
      setDeposit('');
      setAccessories('');
      setConditionNote('');
      setEstimatedDelivery('');
      setAssignedTech('');
      setPasscode('');
      setPartId('');
      setChecks(DEFAULT_CHECKS);
      setPattern([]);
      setIsDrawingPattern(false);
      setError('');
    }
  }, [open, editingRepair, isSyp, rate]);

  if (!open) return null;

  const toggleCheck = (val: string) => {
    setChecks((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
    );
  };

  const addDot = (num: number) => {
    setPattern((prev) => (prev.includes(num) ? prev : [...prev, num]));
  };

  const detectDotAtPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const relY = ((clientY - rect.top) / Math.max(1, rect.height)) * 100;
    const coords = getPatternGridCoords(100, 0.18);
    for (const pt of coords) {
      if (Math.hypot(relX - pt.x, relY - pt.y) <= 13) {
        addDot(pt.num);
        break;
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim() || !device.trim() || !issue.trim()) {
      setError('يرجى إدخال اسم الزبون ونوع الجهاز ووصف العطل.');
      return;
    }
    const rawPrice = parseFloat(price) || 0;
    const priceUsd = isSyp ? rawPrice / rate : rawPrice;
    const rawDeposit = parseFloat(deposit) || 0;
    const depositUsd = isSyp ? rawDeposit / rate : rawDeposit;

    onSave({
      id: editingRepair?.id,
      custName: custName.trim(),
      custPhone: custPhone.trim(),
      device: device.trim(),
      imei: imei.trim(),
      issue: issue.trim(),
      price: Math.max(0, priceUsd),
      depositUsd: Math.max(0, depositUsd),
      accessories: accessories.trim(),
      conditionNote: conditionNote.trim(),
      estimatedDelivery: estimatedDelivery.trim(),
      assignedTech: assignedTech.trim(),
      partId,
      passcode: passcode.trim(),
      pattern: pattern.join('→'),
      checks,
      printSticker: !editingRepair && printSticker,
    });
    onClose();
  };

  const padCoords = getPatternGridCoords(100, 0.18);
  const padByNum = new Map(padCoords.map((c) => [c.num, c]));

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-3">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-2.5 max-h-[94vh] overflow-y-auto border border-slate-200 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942]">
            {editingRepair
              ? `تعديل بطاقة الصيانة (${editingRepair.id})`
              : 'بطاقة استلام جهاز صيانة جديد'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
          <input
            type="text"
            value={custName}
            disabled={Boolean(editingRepair && isTech)}
            onChange={(e) => {
              setCustName(e.target.value);
              setError('');
            }}
            placeholder="اسم الزبون *"
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />
          <input
            type="text"
            value={custPhone}
            disabled={Boolean(editingRepair && isTech)}
            onChange={(e) => setCustPhone(e.target.value)}
            placeholder="رقم الواتساب"
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />
          <input
            type="text"
            value={device}
            disabled={Boolean(editingRepair && isTech)}
            onChange={(e) => {
              setDevice(e.target.value);
              setError('');
            }}
            placeholder="نوع الجهاز (مثلاً: iPhone 13 Pro) *"
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />
          <input
            type="text"
            value={imei}
            disabled={Boolean(editingRepair && isTech)}
            onChange={(e) => setImei(e.target.value)}
            placeholder="IMEI / السيريال (اختياري)"
            className="p-2 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />
          <input
            type="text"
            value={issue}
            onChange={(e) => {
              setIssue(e.target.value);
              setError('');
            }}
            placeholder="وصف العطل وتفاصيل الفحص *"
            className="p-2 border border-slate-200 rounded-lg col-span-2 sm:col-span-2 outline-none focus:border-cyan-500"
          />
          <input
            type="number"
            step={isSyp ? 1000 : 0.5}
            min={0}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={isSyp ? 'التكلفة المتوقعة (ل.س)' : 'التكلفة المتوقعة ($)'}
            className="p-2 border border-slate-200 rounded-lg tabular-nums outline-none focus:border-cyan-500"
          />
          <input
            type="number"
            step={isSyp ? 1000 : 0.5}
            min={0}
            disabled={Boolean(editingRepair && !isAdmin)}
            value={deposit}
            onChange={(e) => setDeposit(e.target.value)}
            placeholder={isSyp ? 'عربون مدفوع مسبقاً (ل.س)' : 'عربون مدفوع مسبقاً ($)'}
            className="p-2 border border-slate-200 rounded-lg tabular-nums outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />
          <input
            type="text"
            value={accessories}
            onChange={(e) => setAccessories(e.target.value)}
            placeholder="الملحقات (كفر، شريحة، شاحن...)"
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <input
            type="text"
            value={conditionNote}
            onChange={(e) => setConditionNote(e.target.value)}
            placeholder="الحالة الظاهرية (خدوش / كسر ظهر...)"
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <input
            type="text"
            value={estimatedDelivery}
            onChange={(e) => setEstimatedDelivery(e.target.value)}
            placeholder="موعد التسليم (مثلاً: غداً 5 مساءً)"
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <input
            type="text"
            value={assignedTech}
            onChange={(e) => setAssignedTech(e.target.value)}
            placeholder="اسم الفني المسؤول (اختياري)"
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <input
            type="text"
            value={passcode}
            disabled={Boolean(editingRepair && isTech)}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="رمز القفل (PIN)"
            className="p-2 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />

          <div className="col-span-2 sm:col-span-3">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              قطعة غيار من المستودع (تُخصم تلقائياً - اختياري):
            </label>
            <select
              value={partId}
              disabled={Boolean(editingRepair && editingRepair.partId && !isAdmin)}
              onChange={(e) => setPartId(e.target.value)}
              className="w-full p-2 border border-slate-200 rounded-lg bg-slate-50 disabled:bg-slate-100"
            >
              <option value="">-- بدون قطعة غيار من المستودع --</option>
              {products
                .filter((p) => p.stock > 0 || p.id === partId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (متوفر: {p.stock}
                    {isAdmin ? ` | تكلفة: ${formatPrimaryMoney(p.cost, primaryCurrency, rate)}` : ''})
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs">
          <div className="font-bold text-slate-600 text-[11px]">
            قائمة فحص الجهاز عند الاستلام (تُطبع على الوصل لحماية المحل):
          </div>
          <div className="flex flex-wrap gap-3">
            {DEFAULT_CHECKS.map((chk) => (
              <label key={chk} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checks.includes(chk)}
                  onChange={() => toggleCheck(chk)}
                  className="accent-purple-600"
                />
                <span>{chk}</span>
              </label>
            ))}
          </div>
        </div>

        {(!editingRepair || isAdmin) && (
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700">رسم نقش قفل الشاشة (اسحب أو اضغط على النقاط)</div>
              <div className="text-[11px] text-slate-500">
                الترتيب:{' '}
                <span className="font-mono font-bold text-purple-600" dir="ltr">
                  {pattern.length ? pattern.join('→') : '-'}
                </span>
              </div>
              <div className="flex items-center gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={() => setPattern((prev) => prev.slice(0, -1))}
                  disabled={pattern.length === 0}
                  className="text-[11px] font-bold text-slate-700 hover:text-[#151942] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  <Undo2 className="w-3 h-3" />
                  <span>تراجع نقطة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPattern([])}
                  className="text-[11px] font-bold text-rose-600 hover:text-rose-800 underline cursor-pointer"
                >
                  مسح النقش
                </button>
              </div>
            </div>

            <div
              ref={padRef}
              dir="ltr"
              style={{ width: 136, height: 136, flexShrink: 0 }}
              onPointerDown={(e) => {
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                setIsDrawingPattern(true);
                detectDotAtPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!isDrawingPattern) return;
                detectDotAtPointer(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                setIsDrawingPattern(false);
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // ignore
                }
              }}
              onPointerCancel={() => setIsDrawingPattern(false)}
              className="relative bg-white rounded-xl border-2 border-slate-300 select-none touch-none shadow-sm overflow-hidden"
            >
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none">
                {pattern.slice(0, -1).map((fromNum, idx) => {
                  const a = padByNum.get(fromNum);
                  const b = padByNum.get(pattern[idx + 1]);
                  if (!a || !b) return null;
                  const dx = b.x - a.x;
                  const dy = b.y - a.y;
                  const dist = Math.hypot(dx, dy);
                  const angle = Math.atan2(dy, dx);
                  const arrowLen = 8.5;
                  const tipOffset = Math.min(dist * 0.58, dist - 8);
                  const tipX = a.x + (dx / Math.max(1, dist)) * tipOffset;
                  const tipY = a.y + (dy / Math.max(1, dist)) * tipOffset;
                  const p1x = tipX - arrowLen * Math.cos(angle - 0.52);
                  const p1y = tipY - arrowLen * Math.sin(angle - 0.52);
                  const p2x = tipX - arrowLen * Math.cos(angle + 0.52);
                  const p2y = tipY - arrowLen * Math.sin(angle + 0.52);
                  return (
                    <g key={`${fromNum}-${pattern[idx + 1]}`}>
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="#7c3aed"
                        strokeWidth="3.8"
                        strokeLinecap="round"
                      />
                      {dist > 10 && (
                        <polygon
                          points={`${tipX},${tipY} ${p1x},${p1y} ${p2x},${p2y}`}
                          fill="#151942"
                        />
                      )}
                    </g>
                  );
                })}
              </svg>

              {padCoords.map((pt) => {
                const order = pattern.indexOf(pt.num);
                const isActive = order !== -1;
                const isStart = order === 0;
                return (
                  <button
                    key={pt.num}
                    type="button"
                    aria-label={`نقطة ${pt.num}`}
                    onClick={() => addDot(pt.num)}
                    style={{
                      left: `${pt.x}%`,
                      top: `${pt.y}%`,
                      width: 22,
                      height: 22,
                      transform: `translate(-50%, -50%) scale(${isActive ? 1.15 : 1})`,
                      backgroundColor: isActive ? '#7c3aed' : '#e2e8f0',
                      borderColor: isStart ? '#151942' : isActive ? '#ffffff' : '#64748b',
                      color: isActive ? '#ffffff' : '#475569',
                    }}
                    className="absolute rounded-full border-2 flex items-center justify-center text-[10px] font-black transition-transform cursor-pointer shadow-xs"
                  >
                    {isActive ? order + 1 : '•'}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!editingRepair && (
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-purple-50/70 border border-purple-200 rounded-xl px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={printSticker}
              onChange={(e) => {
                const val = e.target.checked;
                setPrintSticker(val);
                try {
                  localStorage.setItem(AUTO_STICKER_KEY, String(val));
                } catch {
                  // ignore
                }
              }}
              className="accent-purple-600"
            />
            <span>طباعة ستيكر الجهاز (Zebra 40×25mm) تلقائياً مع وصل الاستلام (Bixolon)</span>
          </label>
        )}

        {error && <div className="text-xs text-rose-600 font-bold">{error}</div>}

        <button
          type="submit"
          className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-extrabold rounded-xl text-xs cursor-pointer"
        >
          {editingRepair
            ? 'حفظ تعديلات الصيانة'
            : printSticker
            ? 'حفظ وطباعة الوصل + ستيكر الجهاز معاً'
            : 'حفظ وطباعة وصل الاستلام'}
        </button>
      </form>
    </div>
  );
};
