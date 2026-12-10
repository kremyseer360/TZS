import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Printer,
  Redo2,
  ScanBarcode,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CurrencyCode, ShiftRecord, StaffRole, StaffUser, StoreState, TabId } from '../types';
import { getScreenLogoUrl } from '../utils/logoProcessor';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  state: StoreState;
  staff: StaffUser;
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  barcodeInputRef: React.RefObject<HTMLInputElement | null>;
  onBarcodeScan: (raw: string) => void;
  onExchangeRateChange: (rate: number) => void;
  onPrimaryCurrencyChange: (currency: CurrencyCode) => void;
  onAutoPrintToggle: (checked: boolean) => void;
  onTogglePrivacy: () => void;
  soundMuted: boolean;
  onToggleSound: () => void;
  onQuickLock: () => void;
  activeShift: ShiftRecord | null;
  onOpenShiftClick: () => void;
  onCloseShiftClick: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string;
  redoLabel: string;
  onUndo: () => void;
  onRedo: () => void;
  cloudStatus: string;
  lastSyncAt: number | null;
  onOpenCloudDiagnostics: () => void;
  unknownBarcode: string;
  onDismissUnknownBarcode: () => void;
  onRegisterUnknownBarcode: () => void;
}

const NAV_TABS: { id: TabId; label: string; roles: StaffRole[] }[] = [
  { id: 'pos', label: 'نقطة البيع والخدمات', roles: ['admin', 'cashier'] },
  { id: 'dashboard', label: 'لوحة المؤشرات', roles: ['admin'] },
  { id: 'repairs', label: 'مركز الصيانة', roles: ['admin', 'cashier', 'technician'] },
  { id: 'inventory', label: 'المستودع والباركود', roles: ['admin', 'cashier', 'technician'] },
  { id: 'invoices', label: 'الفواتير والضمانات', roles: ['admin', 'cashier'] },
  { id: 'customers', label: 'ملف الزبائن', roles: ['admin', 'cashier'] },
  { id: 'purchases', label: 'الموردون والمشتريات', roles: ['admin'] },
  { id: 'finance', label: 'الصندوق والجرد', roles: ['admin', 'cashier'] },
  { id: 'team', label: 'الموظفون والمراقبة', roles: ['admin'] },
  { id: 'settings', label: 'الهوية والطابعات والسحابة', roles: ['admin'] },
];

const ROLE_SHORT_LABEL: Record<StaffRole, string> = {
  admin: 'مدير',
  cashier: 'كاشير',
  technician: 'فني صيانة',
};

export const Header: React.FC<HeaderProps> = ({
  state,
  staff,
  activeTab,
  onSelectTab,
  barcodeInputRef,
  onBarcodeScan,
  onExchangeRateChange,
  onPrimaryCurrencyChange,
  onAutoPrintToggle,
  onTogglePrivacy,
  soundMuted,
  onToggleSound,
  onQuickLock,
  activeShift,
  onOpenShiftClick,
  onCloseShiftClick,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  cloudStatus,
  lastSyncAt,
  onOpenCloudDiagnostics,
  unknownBarcode,
  onDismissUnknownBarcode,
  onRegisterUnknownBarcode,
}) => {
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = barcodeInputRef || localInputRef;
  const [rateDraft, setRateDraft] = useState(String(state.settings.exchangeRate));

  useEffect(() => {
    setRateDraft(String(state.settings.exchangeRate));
  }, [state.settings.exchangeRate]);

  const commitRateDraft = () => {
    const parsed = parseFloat(rateDraft);
    if (Number.isFinite(parsed) && parsed >= 1) {
      if (parsed !== state.settings.exchangeRate) {
        onExchangeRateChange(parsed);
      }
    } else {
      setRateDraft(String(state.settings.exchangeRate));
    }
  };

  const logoUrl = getScreenLogoUrl(state.receiptCfg);
  const isAdmin = staff.role === 'admin';
  const activeRepairsCount = state.repairs.filter(
    (r) => r.status !== 'تم التسليم' && r.status !== 'ملغي'
  ).length;
  const lowStockCount = state.products.filter((p) => p.stock <= 3).length;
  const unpaidPurchasesCount = state.purchases.filter(
    (p) => p.status !== 'cancelled' && p.totalUsd - p.paidUsd > 0.005
  ).length;
  const visibleTabs = NAV_TABS.filter((t) => t.roles.includes(staff.role));

  return (
    <>
      <header className="bg-gradient-to-l from-[#0B1026] via-[#13193B] to-[#1B1246] text-white border-b border-cyan-500/25 sticky top-0 z-30 px-4 py-2.5 shadow-sm">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Transparent Cutout Brand Mark + Active Employee */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="h-14 flex items-center justify-center shrink-0">
              <img
                src={logoUrl}
                alt={state.receiptCfg.shopName}
                className="h-14 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0">
              <h1 className="font-black text-base leading-tight text-white whitespace-nowrap">
                {state.receiptCfg.shopName}
              </h1>
              <p className="text-[11px] text-cyan-200/85 font-semibold truncate max-w-[260px] sm:max-w-xs">
                {staff.displayName} · {ROLE_SHORT_LABEL[staff.role]}
                {staff.username ? ` · @${staff.username}` : ''}
              </p>
            </div>
          </div>

          {/* Smart Barcode Scanner Input */}
          <div className="flex-1 max-w-xl min-w-[220px]">
            <div className="relative flex items-center">
              <ScanBarcode className="w-4 h-4 text-cyan-300 absolute right-3 pointer-events-none" />
              <input
                ref={inputRef}
                id="globalBarcodeInput"
                type="text"
                autoComplete="off"
                placeholder="امسح الباركود أو IMEI هنا (F2): منتج، فاتورة، أو وصل صيانة..."
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const val = e.currentTarget.value;
                    if (val.trim()) {
                      onBarcodeScan(val);
                      e.currentTarget.value = '';
                    }
                  }
                }}
                className="w-full pr-10 pl-12 py-2 bg-white/10 border border-white/20 text-white placeholder:text-slate-300 focus:bg-white focus:text-slate-900 focus:placeholder:text-slate-400 focus:border-cyan-400 rounded-xl text-xs sm:text-sm font-semibold outline-none transition"
              />
              <span className="absolute left-2.5 text-[10px] font-mono text-cyan-300 font-bold select-none">
                F2
              </span>
            </div>
          </div>

          {/* Currency, Exchange Rate & Quick Controls */}
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {/* Primary Currency Segmented Switch (Admin editable, read-only display for staff) */}
            {isAdmin ? (
              <div className="flex items-center bg-white/10 p-0.5 rounded-xl border border-white/15 text-xs">
                <button
                  type="button"
                  onClick={() => onPrimaryCurrencyChange('SYP')}
                  className={`px-2.5 py-1 rounded-lg font-extrabold transition cursor-pointer whitespace-nowrap ${
                    state.settings.primaryCurrency === 'SYP'
                      ? 'bg-cyan-400 text-[#0B1026]'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  ل.س سوري
                </button>
                <button
                  type="button"
                  onClick={() => onPrimaryCurrencyChange('USD')}
                  className={`px-2.5 py-1 rounded-lg font-extrabold transition cursor-pointer whitespace-nowrap ${
                    state.settings.primaryCurrency === 'USD'
                      ? 'bg-cyan-400 text-[#0B1026]'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  $ دولار
                </button>
              </div>
            ) : (
              <div className="px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-extrabold text-cyan-200 whitespace-nowrap">
                {state.settings.primaryCurrency === 'SYP' ? 'ل.س سوري' : '$ دولار'}
              </div>
            )}

            <label className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1.5 rounded-xl border border-white/15 text-xs">
              <span className="text-cyan-200 font-bold whitespace-nowrap">1$ =</span>
              {isAdmin ? (
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={rateDraft}
                  onChange={(e) => setRateDraft(e.target.value)}
                  onBlur={commitRateDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitRateDraft();
                      e.currentTarget.blur();
                    }
                  }}
                  className="w-20 bg-white text-[#0B1026] rounded-md px-1.5 py-0.5 text-center font-extrabold tabular-nums outline-none"
                />
              ) : (
                <span className="font-extrabold tabular-nums text-white">
                  {state.settings.exchangeRate.toLocaleString('en-US')}
                </span>
              )}
              <span className="text-cyan-200 font-bold">ل.س</span>
            </label>

            {isAdmin && (
              <label
                className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1.5 rounded-xl border border-white/15 text-xs cursor-pointer select-none whitespace-nowrap"
                title="طباعة الفاتورة تلقائياً على Bixolon E300"
              >
                <input
                  type="checkbox"
                  checked={state.settings.autoPrint}
                  onChange={(e) => onAutoPrintToggle(e.target.checked)}
                  className="accent-cyan-400"
                />
                <Printer className="w-3.5 h-3.5 text-cyan-300" />
                <span className="font-bold text-slate-100">تلقائي</span>
              </label>
            )}

            <button
              type="button"
              onClick={onOpenCloudDiagnostics}
              title="المزامنة السحابية الحية — اضغط لعرض فحص السحابة"
              className="px-2.5 py-1.5 rounded-xl border border-emerald-400/35 bg-emerald-400/15 hover:bg-emerald-400/25 text-xs font-bold text-emerald-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <Cloud className="w-3.5 h-3.5" />
              <span>{cloudStatus}</span>
              {lastSyncAt && (
                <span className="font-mono text-[10px] text-emerald-100/90 tabular-nums" dir="ltr">
                  {new Date(lastSyncAt).toLocaleTimeString('en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              title={soundMuted ? 'تفعيل أصوات المحاسبة والباركود' : 'كتم أصوات المحاسبة'}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition ${
                soundMuted
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                  : 'border-white/15 bg-white/10 hover:bg-white/20 text-slate-100'
              }`}
            >
              {soundMuted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
              )}
              <span>{soundMuted ? 'صامت' : 'الأصوات'}</span>
            </button>

            <button
              type="button"
              onClick={onTogglePrivacy}
              title="إخفاء التكلفة والأرباح (F4)"
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition ${
                state.settings.privacy
                  ? 'border-purple-400 bg-purple-600/60 text-white'
                  : 'border-white/15 bg-white/10 hover:bg-white/20 text-slate-100'
              }`}
            >
              {state.settings.privacy ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span>الخصوصية</span>
            </button>

            {(isAdmin || canUndo || canRedo) && (
              <div className="flex items-center bg-white/10 rounded-xl border border-white/15 p-0.5 shrink-0">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={onUndo}
                  title={canUndo ? `تراجع: ${undoLabel} (Ctrl+Z)` : 'لا يوجد إجراء للتراجع (Ctrl+Z)'}
                  className="px-2 py-1 rounded-lg text-xs font-bold flex items-center gap-1 text-slate-100 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition"
                >
                  <Undo2 className="w-3.5 h-3.5 text-cyan-300" />
                  <span className="hidden xl:inline">تراجع</span>
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={onRedo}
                  title={canRedo ? `إعادة: ${redoLabel} (Ctrl+Y)` : 'لا يوجد إجراء للإعادة (Ctrl+Y)'}
                  className="px-2 py-1 rounded-lg text-xs font-bold flex items-center gap-1 text-slate-100 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition"
                >
                  <Redo2 className="w-3.5 h-3.5 text-cyan-300" />
                  <span className="hidden xl:inline">إعادة</span>
                </button>
              </div>
            )}

            {staff.role !== 'technician' &&
              (activeShift ? (
                <button
                  type="button"
                  onClick={onCloseShiftClick}
                  title={`وردية مفتوحة (${activeShift.openedByName}) — اضغط لإنهاء الدوام وإغلاق الوردية`}
                  className="px-2.5 py-1.5 rounded-xl border border-rose-400/50 bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-300" />
                  <span>إنهاء الدوام</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenShiftClick}
                  title="الوردية مغلقة — اضغط لفتح وردية الصندوق"
                  className="px-2.5 py-1.5 rounded-xl border border-amber-400/60 bg-amber-500/25 hover:bg-amber-500/40 text-amber-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition animate-pulse"
                >
                  <Unlock className="w-3.5 h-3.5 text-amber-300" />
                  <span>فتح وردية</span>
                </button>
              ))}

            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={onQuickLock}
              title="قفل الشاشة السريع أو تبديل الموظف"
              className="px-2.5 py-1.5 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Lock className="w-3.5 h-3.5 text-cyan-300" />
              <span>قفل</span>
            </button>
          </div>
        </div>

        {unknownBarcode && (
          <div className="max-w-[1440px] mx-auto mt-2.5 bg-rose-500/20 border border-rose-400/40 text-white px-4 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
            {/^(INV|REP)-?\d+/i.test(unknownBarcode) ? (
              <div>
                رقم الفاتورة / وصل الصيانة{' '}
                <strong className="font-mono bg-white text-rose-800 px-2 py-0.5 rounded" dir="ltr">
                  {unknownBarcode}
                </strong>{' '}
                غير موجود في السجلات الحالية (قد تكون فاتورة تجريبية أو محذوفة).
              </div>
            ) : (
              <div>
                الباركود{' '}
                <strong className="font-mono bg-white text-rose-800 px-2 py-0.5 rounded" dir="ltr">
                  {unknownBarcode}
                </strong>{' '}
                غير مسجل في المستودع أو الفواتير.
              </div>
            )}
            <div className="flex items-center gap-2">
              {!/^(INV|REP)-?\d+/i.test(unknownBarcode) && isAdmin && (
                <button
                  type="button"
                  onClick={onRegisterUnknownBarcode}
                  className="bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg font-bold whitespace-nowrap cursor-pointer"
                >
                  + تسجيل هذا الباركود كصنف جديد
                </button>
              )}
              <button
                type="button"
                onClick={onDismissUnknownBarcode}
                className="text-rose-200 hover:text-white font-bold px-2 py-1 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}
      </header>

      <nav className="bg-white border-b border-slate-200 px-4 py-2">
        <div className="max-w-[1440px] mx-auto flex items-center gap-1.5 overflow-x-auto">
          {visibleTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-gradient-to-l from-[#0B1026] to-[#311068] text-white shadow-sm border-b-2 border-cyan-400'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                {tab.id === 'repairs' && activeRepairsCount > 0 && (
                  <span
                    className={`font-mono tabular-nums text-[10px] font-extrabold px-1.5 py-0.2 rounded ${
                      isActive ? 'bg-white/20 text-white' : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    {activeRepairsCount}
                  </span>
                )}
                {tab.id === 'inventory' && lowStockCount > 0 && (
                  <span
                    className={`font-mono tabular-nums text-[10px] font-extrabold px-1.5 py-0.2 rounded ${
                      isActive ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {lowStockCount}
                  </span>
                )}
                {tab.id === 'purchases' && unpaidPurchasesCount > 0 && (
                  <span
                    className={`font-mono tabular-nums text-[10px] font-extrabold px-1.5 py-0.2 rounded ${
                      isActive ? 'bg-amber-400 text-[#0B1026]' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {unpaidPurchasesCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
