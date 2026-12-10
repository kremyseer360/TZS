import React, { useMemo, useState } from 'react';
import { Download, Edit3, FileCheck, MessageCircle, Plus, Printer, Tag, Trash2, XCircle } from 'lucide-react';
import type { RepairOrder, RepairStatus, StaffRole, StoreState } from '../../types';
import { exportRepairsCsv } from '../../utils/autoBackup';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  formatSyp,
  formatUsd,
  isRepairAlreadyBilled,
  normalizePhoneForWhatsApp,
} from '../../utils/helpers';
import { buildPatternLockSvg, parsePatternPoints } from '../../utils/patternLock';

interface RepairsViewProps {
  state: StoreState;
  userRole: StaffRole;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenNewRepair: () => void;
  onEditRepair: (rep: RepairOrder) => void;
  onUpdateStatus: (rep: RepairOrder, status: RepairStatus) => void;
  onCancelRepair: (rep: RepairOrder) => void;
  onDeleteRepair: (rep: RepairOrder) => void;
  onBillRepair: (rep: RepairOrder) => void;
  onPrintTicket: (rep: RepairOrder) => void;
  onPrintSticker: (rep: RepairOrder) => void;
  onNotify: (msg: string) => void;
}

const STATUS_TABS: ('الكل' | RepairStatus)[] = [
  'الكل',
  'قيد الفحص',
  'بانتظار قطعة',
  'جاهز للتسليم',
  'تم التسليم',
  'ملغي',
];

const STATUS_TEXT_COLOR: Record<RepairStatus, string> = {
  'قيد الفحص': 'text-amber-700',
  'بانتظار قطعة': 'text-purple-700',
  'جاهز للتسليم': 'text-emerald-700',
  'تم التسليم': 'text-slate-500',
  'ملغي': 'text-rose-600',
};

export const RepairsView: React.FC<RepairsViewProps> = ({
  state,
  userRole,
  searchQuery,
  onSearchChange,
  onOpenNewRepair,
  onEditRepair,
  onUpdateStatus,
  onCancelRepair,
  onDeleteRepair,
  onBillRepair,
  onPrintTicket,
  onPrintSticker,
  onNotify,
}) => {
  const [activeStatus, setActiveStatus] = useState<'الكل' | RepairStatus>('الكل');
  const cur = state.settings.primaryCurrency;
  const rate = state.settings.exchangeRate || 1;
  const isAdmin = userRole === 'admin';
  const isTech = userRole === 'technician';

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.repairs.filter((r) => {
      const matchSt = activeStatus === 'الكل' || r.status === activeStatus;
      const matchQ =
        !q ||
        r.custName.toLowerCase().includes(q) ||
        r.device.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        (r.custPhone && r.custPhone.includes(q)) ||
        (r.imei && r.imei.toLowerCase().includes(q));
      return matchSt && matchQ;
    });
  }, [state.repairs, activeStatus, searchQuery]);

  const formatRepairPriceByMode = (r: RepairOrder, usd: number) => {
    const mode = r.priceDisplayMode || 'both';
    if (mode === 'syp') return formatSyp(usd, rate);
    if (mode === 'usd') return formatUsd(usd);
    return `${formatPrimaryMoney(usd, cur, rate)} (${formatSecondaryMoney(usd, cur, rate)})`;
  };

  const sendWhatsApp = (r: RepairOrder) => {
    if (!r.custPhone) {
      onNotify('لا يوجد رقم هاتف مسجل لهذا الزبون.');
      return;
    }
    const phone = normalizePhoneForWhatsApp(r.custPhone);
    const deposit = r.depositUsd || 0;
    const remaining = Math.max(0, r.price - deposit);
    const mode = r.priceDisplayMode || 'both';
    const costLine =
      mode === 'none' || r.price <= 0
        ? 'التكلفة: تُحدد بعد الفحص\n'
        : `التكلفة: ${formatRepairPriceByMode(r, r.price)}\n`;
    const depositLine =
      deposit > 0
        ? mode === 'none' || r.price <= 0
          ? `العربون المدفوع: ${formatPrimaryMoney(deposit, cur, rate)}\n`
          : `العربون المدفوع: ${formatRepairPriceByMode(r, deposit)} | المتبقي: ${formatRepairPriceByMode(r, remaining)}\n`
        : '';
    const msg =
      `مرحباً ${r.custName}، معك مركز *${state.receiptCfg.shopName}*.\n` +
      `بخصوص جهازك: *${r.device}*\n` +
      `رقم الوصل: ${r.id}\n` +
      `الحالة الحالية: *${r.status}*\n` +
      costLine +
      depositLine +
      `أهلاً وسهلاً بك!`;
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <section className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_TABS.map((st) => {
            const cnt =
              st === 'الكل'
                ? state.repairs.length
                : state.repairs.filter((r) => r.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setActiveStatus(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                  activeStatus === st
                    ? 'bg-[#151942] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st} <span className="tabular-nums">({cnt})</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="بحث باسم الزبون، الجهاز، IMEI..."
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <button
            type="button"
            onClick={() => exportRepairsCsv(filtered, rate)}
            className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير Excel</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewRepair}
            className="bg-gradient-to-l from-cyan-500 to-purple-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>استلام جهاز صيانة</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          لا توجد أجهزة صيانة مطابقة للفلتر الحالي.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((r) => {
            const billed = isRepairAlreadyBilled(r, state.invoices);
            const deposit = r.depositUsd || 0;
            const remaining = Math.max(0, r.price - deposit);
            const isTerminal = r.status === 'تم التسليم' || r.status === 'ملغي';

            return (
              <div
                key={r.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-extrabold text-purple-700">
                      {r.id}
                      {r.billedInvoiceId && (
                        <span className="text-[10px] text-slate-400 mr-1.5">
                          · {r.billedInvoiceId}
                        </span>
                      )}
                    </span>
                    <span className={`text-[11px] font-extrabold ${STATUS_TEXT_COLOR[r.status]}`}>
                      {r.status}
                    </span>
                  </div>
                  <div className="font-extrabold text-sm text-[#151942] mt-1">{r.device}</div>
                  {r.imei && (
                    <div className="text-[11px] font-mono text-slate-500" dir="ltr">SN / IMEI: {r.imei}</div>
                  )}
                  <div className="text-xs text-slate-600 mt-0.5">
                    الزبون: <strong>{r.custName}</strong> ({r.custPhone || '-'})
                    {r.assignedTech ? ` · الفني: ${r.assignedTech}` : ''}
                  </div>
                  <div className="text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100 mt-2 text-slate-700 space-y-1">
                    <div>العطل: {r.issue}</div>
                    {r.accessories && (
                      <div className="text-[11px] text-slate-500">الملحقات: {r.accessories}</div>
                    )}
                    {r.conditionNote && (
                      <div className="text-[11px] text-slate-500">
                        الحالة الظاهرية: {r.conditionNote}
                      </div>
                    )}
                    {r.estimatedDelivery && (
                      <div className="text-[11px] text-purple-700 font-semibold">
                        موعد التسليم المتوقع: {r.estimatedDelivery}
                      </div>
                    )}
                  </div>

                  {r.checks && r.checks.length > 0 && (
                    <div className="mt-2 text-[11px] text-slate-500 leading-relaxed">
                      <span className="font-bold text-slate-600">فحص الاستلام: </span>
                      {r.checks.join(' · ')}
                    </div>
                  )}

                  {(r.passcode || r.pattern) && (
                    <div className="flex items-center justify-between gap-2 mt-1.5 bg-slate-50/70 border border-slate-100 rounded-lg px-2 py-1.5 text-[11px] text-slate-600">
                      <div className="flex flex-wrap items-center gap-2">
                        {r.passcode && (
                          <span>
                            PIN: <strong className="font-mono text-[#151942]">{r.passcode}</strong>
                          </span>
                        )}
                        {r.passcode && r.pattern && <span className="text-slate-300">·</span>}
                        {r.pattern && (
                          <span>
                            نقش: <strong className="font-mono text-purple-700" dir="ltr">{r.pattern}</strong>
                          </span>
                        )}
                      </div>
                      {parsePatternPoints(r.pattern).length > 0 && (
                        <div
                          className="shrink-0 rounded overflow-hidden"
                          dangerouslySetInnerHTML={{
                            __html: buildPatternLockSvg(r.pattern, 38, '#151942'),
                          }}
                        />
                      )}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div>
                      {(() => {
                        const mode = r.priceDisplayMode || 'both';
                        if (mode === 'none') {
                          return (
                            <div className="font-black text-slate-600">
                              {r.price > 0
                                ? `حسب الفحص (داخلي: ${formatPrimaryMoney(r.price, cur, rate)})`
                                : 'التكلفة: حسب الفحص'}
                            </div>
                          );
                        }
                        if (mode === 'syp') {
                          return (
                            <div className="font-black text-[#151942] tabular-nums">
                              {r.price > 0 ? formatSyp(r.price, rate) : 'تُحدد بعد الفحص'}
                            </div>
                          );
                        }
                        if (mode === 'usd') {
                          return (
                            <div className="font-black text-[#151942] tabular-nums">
                              {r.price > 0 ? formatUsd(r.price) : 'تُحدد بعد الفحص'}
                            </div>
                          );
                        }
                        return (
                          <div className="font-black text-[#151942] tabular-nums">
                            {r.price > 0 ? (
                              <>
                                {formatPrimaryMoney(r.price, cur, rate)}{' '}
                                <span className="text-[10px] font-normal text-slate-500">
                                  ({formatSecondaryMoney(r.price, cur, rate)})
                                </span>
                              </>
                            ) : (
                              'تُحدد بعد الفحص'
                            )}
                          </div>
                        );
                      })()}
                      {deposit > 0 && (
                        <div className="text-[10px] text-emerald-700 font-bold tabular-nums">
                          عربون: {formatPrimaryMoney(deposit, cur, rate)}
                          {r.price > 0 ? ` · متبقي: ${formatPrimaryMoney(remaining, cur, rate)}` : ''}
                        </div>
                      )}
                    </div>
                    <select
                      value={r.status}
                      disabled={isTerminal && !isAdmin}
                      onChange={(e) => onUpdateStatus(r, e.target.value as RepairStatus)}
                      className="border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold bg-slate-50 disabled:opacity-60"
                    >
                      {(
                        ['قيد الفحص', 'بانتظار قطعة', 'جاهز للتسليم', 'تم التسليم'] as RepairStatus[]
                      )
                        .filter((s) => !(isTech && s === 'تم التسليم'))
                        .map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      {r.status === 'ملغي' && <option value="ملغي">ملغي</option>}
                    </select>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onPrintTicket(r)}
                      className="bg-[#151942] hover:bg-[#232966] text-white py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      <span>وصل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrintSticker(r)}
                      className="bg-slate-100 hover:bg-slate-200 text-[#151942] py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Tag className="w-3 h-3" />
                      <span>ستيكر</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => sendWhatsApp(r)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>واتس</span>
                    </button>
                    <button
                      type="button"
                      disabled={billed || r.status === 'ملغي' || isTech}
                      onClick={() => onBillRepair(r)}
                      className="bg-gradient-to-l from-cyan-500 to-purple-700 disabled:opacity-40 text-white py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                      title={billed ? 'تم إصدار فاتورة مسبقاً' : 'تحصيل وإصدار فاتورة رسمية'}
                    >
                      <FileCheck className="w-3 h-3" />
                      <span>{billed ? 'مفوتر' : 'فاتورة'}</span>
                    </button>
                  </div>

                  {(!isTerminal || isAdmin) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                      {(!isTerminal || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => onEditRepair(r)}
                          className="text-slate-600 hover:text-[#151942] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>تعديل التفاصيل / القطعة</span>
                        </button>
                      )}
                      <div className="flex items-center gap-2.5">
                        {isAdmin && r.status !== 'ملغي' && !billed && (
                          <button
                            type="button"
                            onClick={() => onCancelRepair(r)}
                            className="text-rose-600 hover:text-rose-800 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>إلغاء الصيانة</span>
                          </button>
                        )}
                        {isAdmin && !billed && (
                          <button
                            type="button"
                            onClick={() => onDeleteRepair(r)}
                            className="text-rose-700 hover:text-rose-900 font-bold flex items-center gap-1 cursor-pointer"
                            title="حذف بطاقة الصيانة الخاطئة نهائياً"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
