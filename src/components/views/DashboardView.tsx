import React, { useMemo } from 'react';
import type { StoreState } from '../../types';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  getCumulativeProfit,
  getDailyStats,
  toLocalDateStr,
} from '../../utils/helpers';

interface DashboardViewProps {
  state: StoreState;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ state }) => {
  const privacyClass = state.settings.privacy ? 'privacy-blur' : '';
  const cur = state.settings.primaryCurrency;
  const rate = state.settings.exchangeRate || 1;

  const stats = useMemo(() => {
    const todayStr = toLocalDateStr(Date.now());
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
      const iso = toLocalDateStr(Date.now() - i * 86400000);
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

    return {
      todayTotalRev,
      netProfit,
      activeRepairs,
      readyRepairs,
      lowStockItems,
      days,
      maxVal,
      topProducts,
    };
  }, [state]);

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
    </section>
  );
};
