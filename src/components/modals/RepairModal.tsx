import React, { useEffect, useRef, useState } from 'react';
import { Gamepad2, Laptop, Smartphone, Undo2, Wrench, X } from 'lucide-react';
import type { CurrencyCode, Product, RepairOrder, StaffRole, StickerPriceMode } from '../../types';
import { formatPrimaryMoney } from '../../utils/helpers';
import { getPatternGridCoords } from '../../utils/patternLock';

type DeviceCategory = 'mobile' | 'console' | 'pc' | 'other';

interface DevicePreset {
  id: DeviceCategory;
  label: string;
  devicePlaceholder: string;
  serialPlaceholder: string;
  accessoriesPlaceholder: string;
  passcodePlaceholder: string;
  checks: string[];
  quickDevices: string[];
  showPatternByDefault: boolean;
}

const DEVICE_PRESETS: Record<DeviceCategory, DevicePreset> = {
  mobile: {
    id: 'mobile',
    label: 'موبايل / تابلت',
    devicePlaceholder: 'نوع الجهاز (مثلاً: iPhone 13 Pro) *',
    serialPlaceholder: 'IMEI / السيريال (اختياري)',
    accessoriesPlaceholder: 'الملحقات (كفر، شريحة، شاحن...)',
    passcodePlaceholder: 'رمز القفل (PIN)',
    checks: ['الشاشة سليمة', 'الشحن يعمل', 'الكاميرات سليمة', 'البصمة/FaceID', 'الصوت والسماعات'],
    quickDevices: [],
    showPatternByDefault: true,
  },
  console: {
    id: 'console',
    label: 'بلي ستيشن / ألعاب',
    devicePlaceholder: 'الجهاز (مثلاً: PlayStation 5 / يد تحكم) *',
    serialPlaceholder: 'السيريال SN / الموديل (مثلاً: CFI-1200)',
    accessoriesPlaceholder: 'الملحقات (يد تحكم، كابل HDMI، كهرباء، سيدي...)',
    passcodePlaceholder: 'رمز الحساب / القفل (اختياري)',
    checks: ['منفذ HDMI سليم', 'منفذ الطاقة سليم', 'قارئ الأقراص يعمل', 'الأيدي سليمة', 'صوت المروحة طبيعي'],
    quickDevices: ['PlayStation 5', 'PS4 Pro', 'PS4 Slim', 'يد تحكم DualSense', 'يد تحكم PS4', 'Xbox'],
    showPatternByDefault: false,
  },
  pc: {
    id: 'pc',
    label: 'كمبيوتر / لابتوب',
    devicePlaceholder: 'نوع الكمبيوتر / اللابتوب (مثلاً: Dell Latitude) *',
    serialPlaceholder: 'السيريال SN / رقم القطعة (اختياري)',
    accessoriesPlaceholder: 'الملحقات (شاحن، حقيبة، ماوس، فلاشة...)',
    passcodePlaceholder: 'كلمة مرور الويندوز / BIOS (اختياري)',
    checks: ['الشاشة سليمة', 'لوحة المفاتيح والتاتش', 'البطارية والشاحن', 'منافذ USB / HDMI', 'الأقراص والبيانات سليمة'],
    quickDevices: ['لابتوب', 'كمبيوتر مكتبي PC', 'شاشة كمبيوتر', 'كرت شاشة'],
    showPatternByDefault: false,
  },
  other: {
    id: 'other',
    label: 'أجهزة أخرى',
    devicePlaceholder: 'اسم ونوع الجهاز (راوتر، سماعة، ساعة، تلفاز...) *',
    serialPlaceholder: 'السيريال / الموديل (اختياري)',
    accessoriesPlaceholder: 'الملحقات (محول كهرباء، كابل، جهاز تحكم...)',
    passcodePlaceholder: 'رمز أو كلمة سر (اختياري)',
    checks: ['الهيكل سليم', 'التشغيل والكهرباء', 'المنافذ والأزرار سليمة', 'المرفقات كاملة'],
    quickDevices: [],
    showPatternByDefault: false,
  },
};

function inferCategoryFromRepair(rep: RepairOrder): DeviceCategory {
  const joined = `${rep.device} ${(rep.checks || []).join(' ')}`.toLowerCase();
  if (
    /playstation|ps4|ps5|xbox|nintendo|dualsense|dualshock|بلي|بلاي|ستيشن|سوني|يد تحكم|منفذ hdmi|قارئ الأقراص/.test(
      joined
    )
  ) {
    return 'console';
  }
  if (
    /laptop|desktop|pc|dell|hp|lenovo|asus|msi|acer|macbook|لابتوب|كمبيوتر|حاسب|لوحة المفاتيح|التاتش/.test(
      joined
    )
  ) {
    return 'pc';
  }
  if (rep.pattern || /iphone|samsung|xiaomi|redmi|oppo|huawei|honor|موبايل|البصمة|faceid|الشحن/.test(joined)) {
    return 'mobile';
  }
  return 'other';
}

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
    priceDisplayMode: StickerPriceMode;
    printSticker?: boolean;
  }) => void;
}

const REPAIR_PRICE_MODES: { id: StickerPriceMode; label: string }[] = [
  { id: 'both', label: 'دولار + سوري' },
  { id: 'syp', label: 'سوري فقط' },
  { id: 'usd', label: 'دولار فقط' },
  { id: 'none', label: 'اختياري / بدون سعر' },
];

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
  const [deviceCategory, setDeviceCategory] = useState<DeviceCategory>('mobile');
  const [showPatternPad, setShowPatternPad] = useState(true);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [device, setDevice] = useState('');
  const [imei, setImei] = useState('');
  const [issue, setIssue] = useState('');
  const [inputCurrency, setInputCurrency] = useState<CurrencyCode>(primaryCurrency);
  const [price, setPrice] = useState('');
  const [deposit, setDeposit] = useState('');
  const [priceDisplayMode, setPriceDisplayMode] = useState<StickerPriceMode>('both');
  const [accessories, setAccessories] = useState('');
  const [conditionNote, setConditionNote] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState('');
  const [assignedTech, setAssignedTech] = useState('');
  const [passcode, setPasscode] = useState('');
  const [partId, setPartId] = useState('');
  const [checks, setChecks] = useState<string[]>(DEVICE_PRESETS.mobile.checks);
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
    setInputCurrency(primaryCurrency);
    if (editingRepair) {
      const cat = inferCategoryFromRepair(editingRepair);
      setDeviceCategory(cat);
      setShowPatternPad(Boolean(editingRepair.pattern) || DEVICE_PRESETS[cat].showPatternByDefault);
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
      setPriceDisplayMode(editingRepair.priceDisplayMode || 'both');
      setAccessories(editingRepair.accessories || '');
      setConditionNote(editingRepair.conditionNote || '');
      setEstimatedDelivery(editingRepair.estimatedDelivery || '');
      setAssignedTech(editingRepair.assignedTech || '');
      setPasscode(editingRepair.passcode || '');
      setPartId(editingRepair.partId || '');
      setChecks(
        Array.isArray(editingRepair.checks) ? editingRepair.checks : DEVICE_PRESETS[cat].checks
      );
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
      setDeviceCategory('mobile');
      setShowPatternPad(true);
      setCustName('');
      setCustPhone('');
      setDevice('');
      setImei('');
      setIssue('');
      setPrice('');
      setDeposit('');
      setPriceDisplayMode('both');
      setAccessories('');
      setConditionNote('');
      setEstimatedDelivery('');
      setAssignedTech('');
      setPasscode('');
      setPartId('');
      setChecks(DEVICE_PRESETS.mobile.checks);
      setPattern([]);
      setIsDrawingPattern(false);
      setError('');
    }
  }, [open, editingRepair, primaryCurrency, isSyp, rate]);

  if (!open) return null;

  const preset = DEVICE_PRESETS[deviceCategory];
  const checkOptions = Array.from(new Set([...preset.checks, ...checks]));

  const handleCategoryChange = (nextCat: DeviceCategory) => {
    setDeviceCategory(nextCat);
    const nextPreset = DEVICE_PRESETS[nextCat];
    if (!editingRepair) {
      setChecks(nextPreset.checks);
    }
    setShowPatternPad(pattern.length > 0 || nextPreset.showPatternByDefault);
  };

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

  const switchCurrency = (next: CurrencyCode) => {
    if (next === inputCurrency) return;
    const pVal = parseFloat(price);
    const dVal = parseFloat(deposit);
    if (!Number.isNaN(pVal) && pVal > 0) {
      setPrice(
        next === 'SYP' ? String(Math.round(pVal * rate)) : String(Number((pVal / rate).toFixed(2)))
      );
    }
    if (!Number.isNaN(dVal) && dVal > 0) {
      setDeposit(
        next === 'SYP' ? String(Math.round(dVal * rate)) : String(Number((dVal / rate).toFixed(2)))
      );
    }
    setInputCurrency(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim() || !device.trim() || !issue.trim()) {
      setError('يرجى إدخال اسم الزبون ونوع الجهاز ووصف العطل.');
      return;
    }
    const rawPrice = parseFloat(price) || 0;
    const priceUsd =
      inputCurrency === 'SYP' ? Number((rawPrice / rate).toFixed(6)) : rawPrice;
    const rawDeposit = parseFloat(deposit) || 0;
    const depositUsd =
      inputCurrency === 'SYP' ? Number((rawDeposit / rate).toFixed(6)) : rawDeposit;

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
      pattern: showPatternPad || pattern.length > 0 ? pattern.join('→') : '',
      checks,
      priceDisplayMode,
      printSticker: !editingRepair && printSticker,
    });
    onClose();
  };

  const padCoords = getPatternGridCoords(100, 0.18);
  const padByNum = new Map(padCoords.map((c) => [c.num, c]));

  const categoryTabs: { id: DeviceCategory; icon: React.ReactNode; label: string }[] = [
    { id: 'mobile', icon: <Smartphone className="w-3.5 h-3.5" />, label: 'موبايل / تابلت' },
    { id: 'console', icon: <Gamepad2 className="w-3.5 h-3.5" />, label: 'بلي ستيشن / ألعاب' },
    { id: 'pc', icon: <Laptop className="w-3.5 h-3.5" />, label: 'كمبيوتر / لابتوب' },
    { id: 'other', icon: <Wrench className="w-3.5 h-3.5" />, label: 'أجهزة أخرى' },
  ];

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

        {/* Device Category Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
          {categoryTabs.map((tab) => {
            const active = deviceCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleCategoryChange(tab.id)}
                className={`py-2 px-2.5 rounded-xl font-extrabold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                  active
                    ? 'bg-[#151942] text-white border-[#151942] shadow-xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Quick presets for PlayStation / PC */}
        {preset.quickDevices.length > 0 && !editingRepair && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-bold text-slate-500">اختيار سريع:</span>
            {preset.quickDevices.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setDevice(name);
                  setError('');
                }}
                className={`px-2 py-0.5 rounded-lg border font-bold cursor-pointer transition ${
                  device === name
                    ? 'bg-purple-600 text-white border-purple-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-cyan-500'
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        )}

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
            placeholder={preset.devicePlaceholder}
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />
          <input
            type="text"
            value={imei}
            disabled={Boolean(editingRepair && isTech)}
            onChange={(e) => setImei(e.target.value)}
            placeholder={preset.serialPlaceholder}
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
            step="any"
            min={0}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={
              inputCurrency === 'SYP'
                ? 'التكلفة المتوقعة (ل.س - اختياري)'
                : 'التكلفة المتوقعة ($ - اختياري)'
            }
            className="p-2 border border-slate-200 rounded-lg tabular-nums outline-none focus:border-cyan-500"
          />
          <input
            type="number"
            step="any"
            min={0}
            disabled={Boolean(editingRepair && !isAdmin)}
            value={deposit}
            onChange={(e) => setDeposit(e.target.value)}
            placeholder={
              inputCurrency === 'SYP' ? 'عربون مدفوع مسبقاً (ل.س)' : 'عربون مدفوع مسبقاً ($)'
            }
            className="p-2 border border-slate-200 rounded-lg tabular-nums outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />
          <input
            type="text"
            value={accessories}
            onChange={(e) => setAccessories(e.target.value)}
            placeholder={preset.accessoriesPlaceholder}
            className="p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <input
            type="text"
            value={conditionNote}
            onChange={(e) => setConditionNote(e.target.value)}
            placeholder="الحالة الظاهرية (خدوش / كسر / مفكوك...)"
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
            placeholder={preset.passcodePlaceholder}
            className="p-2 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500 disabled:bg-slate-100"
          />

          <div className="col-span-2 sm:col-span-2">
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

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
            <span>طريقة عرض التكلفة في الوصل والبطاقة والواتساب:</span>
            <span className="text-purple-700 font-extrabold">
              إدخال الأرقام الآن: {inputCurrency === 'SYP' ? 'ل.س' : '$ دولار'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl">
            {REPAIR_PRICE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPriceDisplayMode(m.id)}
                className={`py-1.5 px-1 rounded-lg font-bold text-[11px] transition cursor-pointer ${
                  priceDisplayMode === m.id
                    ? 'bg-[#151942] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-600 text-[11px]">
              قائمة فحص ({preset.label}) عند الاستلام:
            </div>
            {(!editingRepair || isAdmin) && !preset.showPatternByDefault && (
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-purple-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPatternPad}
                  onChange={(e) => setShowPatternPad(e.target.checked)}
                  className="accent-purple-600"
                />
                <span>إضافة نقش قفل شاشة</span>
              </label>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            {checkOptions.map((chk) => (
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

        {(!editingRepair || isAdmin) && showPatternPad && (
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
