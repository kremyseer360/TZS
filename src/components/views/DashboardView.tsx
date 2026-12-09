import React, { useMemo, useState } from 'react';
import { Award, ShieldAlert, TrendingUp, Users } from 'lucide-react';
import type { Invoice, StoreState } from '../../types';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  getCumulativeProfit,
  getDailyStats,
  getWarrantyStatus,
  toLocalDateStr,
} from '../../utils/helpers';

interface DashboardViewProps {
  state: StoreState;
  onOpenInvoice?: (inv: Invoice) => void;
}

type AnalyticsPeriod = 'today' | '7d' | '30d' | 'all';

export const DashboardView: React.FC<DashboardViewProps> = ({ state, onOpenInvoice }) => {
  const [period, setPeriod] = useState<AnalyticsPeriod>('30d');
  const privacyClass = state.settings.privacy ? 'privacy-blur' : '';
  const cur = state.settings.primaryCurrency;
  const rate = state.settings.exchangeRate || 1;

  const stats = useMemo(() => {
    const now = Date.now();
    const todayStr = toLocalDateStr(now);
    const z = getDailyStats(state, todayStr);
    const { netProfit } = getCumulativeProfit(state);

    const activeRepairs = state.repairs.filter(
      (r) => r.status !== 'تم التسليم' && r.status !== 'ملغي'
    ).length;
    const readyRepairs = state.repairs.filter((r) => r.status === 'جاهز للتسليم').length;
    const lowStockItems = state.products.filter((p) => p.stock <= 3);
    const todayTotalRev =
      z.cashSales + z.shamSales + z.mobileSales + z.debtSales + z.repairsTotal;

    const days: { label: string; total: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const iso = toLocalDateStr(now - i * 86400000);
      const st = getDailyStats(state, iso);
      const total =
        st.cashSales + st.shamSales + st.mobileSales + st.debtSales + st.repairsTotal;
      days.push({ label: iso.slice(5), total });
    }
    const maxVal = Math.max(10, ...days.map((x) => x.total));

    const salesMap: Record<string, number> = {};
    state.invoices
      .filter((inv) => inv.status !== 'returned')
      .forEach((inv) => {
        inv.items.forEach((it) => {
          salesMap[it.name] = (salesMap[it.name] || 0) + it.qty;
        });
      });
    const topProducts = Object.entries(salesMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const inPeriod = (ts: number): boolean => {
      if (period === 'all') return true;
      if (period === 'today') return toLocalDateStr(ts) === todayStr;
      const daysCount = period === '7d' ? 7 : 30;
      return ts >= now - daysCount * 86400000;
    };

    // 1) Top-Profitable Products (net profit + margin %)
    const profitMap = new Map<
      string,
      { name: string; units: number; revenueUsd: number; costUsd: number; netProfitUsd: number }
    >();
    state.invoices
      .filter((inv) => inv.status !== 'returned' && inPeriod(inv.createdAt))
      .forEach((inv) => {
        const grossSub = inv.items.reduce((s, it) => s + (it.price || 0) * it.qty, 0);
        const netRatio = grossSub > 0 ? Math.max(0, inv.totalUsd / grossSub) : 1;
        inv.items.forEach((it) => {
          const lineRev = (it.price || 0) * it.qty * netRatio;
          const lineCost = (it.cost || 0) * it.qty;
          const prev = profitMap.get(it.name) || {
            name: it.name,
            units: 0,
            revenueUsd: 0,
            costUsd: 0,
            netProfitUsd: 0,
          };
          prev.units += it.qty;
          prev.revenueUsd += lineRev;
          prev.costUsd += lineCost;
          prev.netProfitUsd += lineRev - lineCost;
          profitMap.set(it.name, prev);
        });
      });
    const topProfitable = Array.from(profitMap.values())
      .sort((a, b) => b.netProfitUsd - a.netProfitUsd)
      .slice(0, 8);

    // 2) Staff Performance Breakdown
    const activeBilledRepairIds = new Set<string>();
    state.invoices.forEach((inv) => {
      if (inv.status !== 'returned' && inv.repairId) {
        activeBilledRepairIds.add(inv.repairId);
      }
    });

    const staffMap = new Map<
      string,
      {
        key: string;
        name: string;
        activeInvoices: number;
        returnsCount: number;
        repairsDelivered: number;
        salesUsd: number;
      }
    >();
    const ensureStaffRow = (uid?: string, name?: string) => {
      const cleanName = (name || '').trim() || 'غير محدد';
      const key = (uid || '').trim() || cleanName;
      let row = staffMap.get(key);
      if (!row) {
        row = {
          key,
          name: cleanName,
          activeInvoices: 0,
          returnsCount: 0,
          repairsDelivered: 0,
          salesUsd: 0,
        };
        staffMap.set(key, row);
      }
      return row;
    };

    state.invoices
      .filter((inv) => inPeriod(inv.createdAt))
      .forEach((inv) => {
        const row = ensureStaffRow(inv.createdByUid, inv.createdByName);
        if (inv.status === 'returned') {
          row.returnsCount += 1;
        } else {
          row.activeInvoices += 1;
          row.salesUsd += inv.totalUsd || 0;
        }
      });

    state.repairs
      .filter((r) => r.status === 'تم التسليم' && inPeriod(r.createdAt))
      .forEach((r) => {
        const row = ensureStaffRow(r.createdByUid, r.assignedTech || r.createdByName);
        row.repairsDelivered += 1;
        if (!r.billedInvoiceId && !activeBilledRepairIds.has(r.id)) {
          row.salesUsd += r.price || 0;
        }
      });

    const staffPerformance = Array.from(staffMap.values()).sort((a, b) => b.salesUsd - a.salesUsd);

    // 3) Warranty Expiry Radar
    let warrantyHealthyCount = 0;
    let warrantyExpiringSoonCount = 0;
    let warrantyRecentlyExpiredCount = 0;
    const warrantyAlerts: {
      invoice: Invoice;
      remaining: number;
      label: string;
      urgency: 'soon' | 'expired';
    }[] = [];

    state.invoices.forEach((inv) => {
      if (inv.status === 'returned' || !inv.warrantyDays || inv.warrantyDays <= 0) return;
      const w = getWarrantyStatus(inv);
      if (w.state === 'active') {
        if (w.remaining <= 7) {
          warrantyExpiringSoonCount += 1;
          warrantyAlerts.push({
            invoice: inv,
            remaining: w.remaining,
            label: w.label,
            urgency: 'soon',
          });
        } else {
          warrantyHealthyCount += 1;
        }
      } else if (w.state === 'expired' && w.remaining >= -7) {
        warrantyRecentlyExpiredCount += 1;
        warrantyAlerts.push({
          invoice: inv,
          remaining: w.remaining,
          label: w.label,
          urgency: 'expired',
        });
      }
    });

    warrantyAlerts.sort((a, b) => b.remaining - a.remaining);

    return {
      todayTotalRev,
      netProfit,
      activeRepairs,
      readyRepairs,
      lowStockItems,
      days,
      maxVal,
      topProducts,
      topProfitable,
      staffPerformance,
      warrantyHealthyCount,
      warrantyExpiringSoonCount,
      warrantyRecentlyExpiredCount,
      warrantyAlerts: warrantyAlerts.slice(0, 8),
    };
  }, [state, period]);

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-bold">إيرادات اليوم (مبيعات + صيانة)</div>
          <div className="text-2xl font-black text-[#151942] mt-1 tabular-nums">
            {formatPrimaryMoney(stats.todayTotalRev, cur, rate)}
          </div>
          <div className="text-[11px] text-cyan-700 font-bold mt-0.5 tabular-nums">
            {formatSecondaryMoney(stats.todayTotalRev, cur, rate)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-bold">صافي الربح التراكمي</div>
          <div className={`text-2xl font-black text-emerald-600 mt-1 tabular-nums ${privacyClass}`}>
            {formatPrimaryMoney(stats.netProfit, cur, rate)}
          </div>
          <div className={`text-[11px] text-slate-400 mt-0.5 tabular-nums ${privacyClass}`}>
            {formatSecondaryMoney(stats.netProfit, cur, rate)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-bold">أجهزة قيد الصيانة</div>
          <div className="text-2xl font-black text-purple-700 mt-1 tabular-nums">
            {stats.activeRepairs}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            جاهز للتسليم: {stats.readyRepairs}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-bold">نواقص المستودع (3 أو أقل)</div>
          <div className="text-2xl font-black text-rose-600 mt-1 tabular-nums">
            {stats.lowStockItems.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">أصناف تحتاج إعادة طلب</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="font-extrabold text-sm text-[#151942]">
              أداء المبيعات والصيانة (آخر 7 أيام)
            </h3>
            <span className="text-[11px] text-slate-500 font-semibold">
              {cur === 'SYP' ? 'بالليرة السورية (ل.س)' : 'بالدولار ($)'}
            </span>
          </div>
          <div className="h-56 flex items-end justify-between gap-3 pt-6 px-2">
            {stats.days.map((d) => {
              const pct = Math.max(8, Math.round((d.total / stats.maxVal) * 100));
              const label =
                cur === 'SYP'
                  ? `${Math.round((d.total * rate) / 1000)}k`
                  : `$${d.total.toFixed(0)}`;
              return (
                <div
                  key={d.label}
                  className="flex-1 flex flex-col items-center h-full justify-end group"
                >
                  <div className="text-[11px] font-extrabold text-[#151942] mb-1 tabular-nums">
                    {label}
                  </div>
                  <div
                    className="w-full max-w-[46px] rounded-t-xl bg-gradient-to-t from-[#0B1026] via-purple-600 to-cyan-400 transition-all duration-300 group-hover:brightness-110"
                    style={{ height: `${pct}%` }}
                  />
                  <div className="text-[10px] font-bold text-slate-500 mt-2 font-mono">
                    {d.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
          <div className="border-b border-slate-100 pb-2">
            <h3 className="font-extrabold text-sm text-[#151942]">
              الأكثر مبيعاً وتنبيهات النواقص
            </h3>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <div className="font-bold text-purple-800 mb-1.5">الأكثر طلباً</div>
              {stats.topProducts.length > 0 ? (
                stats.topProducts.map(([name, qty]) => (
                  <div key={name} className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="font-semibold text-slate-700 truncate pl-2">{name}</span>
                    <span className="font-black text-[#151942] whitespace-nowrap tabular-nums">
                      {qty} قطعة
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-slate-400">لا توجد مبيعات مسجلة بعد</div>
              )}
            </div>

            <div>
              <div className="font-bold text-rose-700 mb-1.5">تنبيهات النواقص</div>
              {stats.lowStockItems.length > 0 ? (
                stats.lowStockItems.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex justify-between py-1.5 border-b border-slate-100">
                    <span className="font-semibold text-slate-700 truncate pl-2">{p.name}</span>
                    <span className="font-bold text-rose-700 whitespace-nowrap tabular-nums">
                      باقي {p.stock}
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-emerald-600 font-bold">
                  جميع الأصناف متوفرة بكميات جيدة
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Period Filter Bar for Deep Analytics */}
      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-purple-700" />
          <span className="text-xs font-extrabold text-[#151942]">
            تحليلات الربحية وأداء الموظفين حسب الفترة:
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          {(
            [
              ['today', 'اليوم'],
              ['7d', 'آخر 7 أيام'],
              ['30d', 'آخر 30 يوم'],
              ['all', 'كل السجل'],
            ] as [AnalyticsPeriod, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriod(id)}
              className={`px-3 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                period === id
                  ? 'bg-[#151942] text-white border-[#151942]'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Top Profitable Products */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
              <Award className="w-4 h-4 text-emerald-600" />
              <span>الأصناف الأكثر ربحاً (صافي الربح)</span>
            </h3>
            <span className="text-[11px] text-slate-400 font-semibold">أعلى 8 أصناف</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pl-2 font-bold">الصنف</th>
                  <th className="py-2 px-2 text-center font-bold">الكمية</th>
                  <th className="py-2 px-2 font-bold">التكلفة</th>
                  <th className="py-2 px-2 font-bold">صافي الربح</th>
                  <th className="py-2 pr-2 text-left font-bold">الهامش</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.topProfitable.length > 0 ? (
                  stats.topProfitable.map((item) => {
                    const marginPct =
                      item.revenueUsd > 0 ? Math.round((item.netProfitUsd / item.revenueUsd) * 100) : 0;
                    return (
                      <tr key={item.name} className="hover:bg-slate-50">
                        <td className="py-2 pl-2 font-bold text-[#151942] max-w-[180px] truncate">
                          {item.name}
                        </td>
                        <td className="py-2 px-2 text-center font-bold tabular-nums text-slate-600">
                          {item.units}
                        </td>
                        <td className={`py-2 px-2 tabular-nums text-slate-500 ${privacyClass}`}>
                          {formatPrimaryMoney(item.costUsd, cur, rate)}
                        </td>
                        <td
                          className={`py-2 px-2 font-black tabular-nums ${
                            item.netProfitUsd >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          } ${privacyClass}`}
                        >
                          {formatPrimaryMoney(item.netProfitUsd, cur, rate)}
                        </td>
                        <td className={`py-2 pr-2 text-left font-extrabold tabular-nums ${privacyClass}`}>
                          <span
                            className={
                              marginPct >= 25
                                ? 'text-emerald-700'
                                : marginPct >= 10
                                ? 'text-cyan-700'
                                : 'text-amber-700'
                            }
                          >
                            {marginPct}%
                          </span>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      لا توجد مبيعات ضمن الفترة المحددة
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Staff Performance */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-purple-700" />
              <span>أداء الموظفين والمبيعات</span>
            </h3>
            <span className="text-[11px] text-slate-400 font-semibold">الفواتير والصيانة المسلّمة</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pl-2 font-bold">الموظف</th>
                  <th className="py-2 px-2 text-center font-bold">فواتير فعالة</th>
                  <th className="py-2 px-2 text-center font-bold">مرتجعات</th>
                  <th className="py-2 px-2 text-center font-bold">صيانة مسلّمة</th>
                  <th className="py-2 pr-2 text-left font-bold">إجمالي المبيعات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.staffPerformance.length > 0 ? (
                  stats.staffPerformance.map((st) => (
                    <tr key={st.key} className="hover:bg-slate-50">
                      <td className="py-2 pl-2 font-extrabold text-[#151942]">{st.name}</td>
                      <td className="py-2 px-2 text-center font-bold tabular-nums text-emerald-700">
                        {st.activeInvoices}
                      </td>
                      <td className="py-2 px-2 text-center font-bold tabular-nums text-rose-600">
                        {st.returnsCount}
                      </td>
                      <td className="py-2 px-2 text-center font-bold tabular-nums text-purple-700">
                        {st.repairsDelivered}
                      </td>
                      <td className="py-2 pr-2 text-left font-black tabular-nums text-[#151942]">
                        {formatPrimaryMoney(st.salesUsd, cur, rate)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      لا توجد حركات موظفين ضمن الفترة المحددة
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Warranty Expiry Radar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            <span>رادار متابعة الضمانات والكفالات</span>
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold tabular-nums">
            <span className="text-emerald-700">
              كفالات سارية (+7 أيام): {stats.warrantyHealthyCount}
            </span>
            <span className="text-amber-700">
              تنتهي خلال 7 أيام: {stats.warrantyExpiringSoonCount}
            </span>
            <span className="text-rose-700">
              منتهية حديثاً (آخر 7 أيام): {stats.warrantyRecentlyExpiredCount}
            </span>
          </div>
        </div>

        {stats.warrantyAlerts.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {stats.warrantyAlerts.map((item) => (
              <button
                key={item.invoice.id}
                type="button"
                onClick={() => onOpenInvoice?.(item.invoice)}
                className={`text-right p-3 rounded-xl border transition cursor-pointer ${
                  item.urgency === 'soon'
                    ? 'bg-amber-50/70 border-amber-200 hover:bg-amber-100/70'
                    : 'bg-rose-50/70 border-rose-200 hover:bg-rose-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-black text-[#151942]">{item.invoice.id}</span>
                  <span
                    className={`font-extrabold tabular-nums ${
                      item.urgency === 'soon' ? 'text-amber-800' : 'text-rose-800'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                <div className="font-bold text-slate-800 mt-1 truncate">
                  {item.invoice.custName}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 flex items-center justify-between">
                  <span dir="ltr">{item.invoice.custPhone || 'بدون هاتف'}</span>
                  <span className="font-bold text-[#151942] tabular-nums">
                    {formatPrimaryMoney(item.invoice.totalUsd, cur, rate)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="text-xs text-emerald-700 font-bold py-2">
            لا توجد كفالات تقترب من الانتهاء أو انتهت خلال الأسبوع الماضي.
          </div>
        )}
      </div>
    </section>
  );
};
