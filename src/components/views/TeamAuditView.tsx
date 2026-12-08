import React, { useState } from 'react';
import { ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import type { AuditLogEntry, CurrencyCode, StaffRole, StaffUser, TeamInvite } from '../../types';
import { formatPrimaryMoney } from '../../utils/helpers';

interface TeamAuditViewProps {
  currentUser: StaffUser;
  staffUsers: StaffUser[];
  teamInvites: TeamInvite[];
  auditLogs: AuditLogEntry[];
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onSaveInvite: (params: {
    email: string;
    displayName: string;
    role: StaffRole;
    active: boolean;
  }) => void;
  onUpdateStaff: (user: StaffUser, role: StaffRole, active: boolean) => void;
  onDeleteInvite: (inviteId: string) => void;
}

const ROLE_LABEL: Record<StaffRole, string> = {
  admin: 'مدير / صاحب المحل',
  cashier: 'كاشير / مبيعات',
  technician: 'فني صيانة',
};

export const TeamAuditView: React.FC<TeamAuditViewProps> = ({
  currentUser,
  staffUsers,
  teamInvites,
  auditLogs,
  primaryCurrency,
  exchangeRate,
  onSaveInvite,
  onUpdateStaff,
  onDeleteInvite,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<StaffRole>('cashier');
  const [logSearch, setLogSearch] = useState('');

  const handleAddInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !displayName.trim()) return;
    onSaveInvite({
      email: email.trim().toLowerCase(),
      displayName: displayName.trim(),
      role,
      active: true,
    });
    setEmail('');
    setDisplayName('');
    setRole('cashier');
  };

  const filteredLogs = auditLogs.filter((l) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      l.actorName.toLowerCase().includes(q) ||
      l.summary.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      (l.targetId && l.targetId.toLowerCase().includes(q))
    );
  });

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Invite & Staff Management */}
        <div className="lg:col-span-5 space-y-4">
          <form
            onSubmit={handleAddInvite}
            className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-purple-600" />
              <span>إضافة موظف جديد (حساب Google)</span>
            </h3>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              أدخل بريد Google الخاص بالموظف ودوره. عند دخوله بحسابه ستُفعّل صلاحياته تلقائياً.
            </p>
            <div className="space-y-2 text-xs">
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="اسم الموظف (مثلاً: أحمد - كاشير)"
                className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
                required
              />
              <input
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="employee@gmail.com"
                className="w-full p-2 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500"
                required
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
                className="w-full p-2 border border-slate-200 rounded-lg bg-slate-50 font-bold"
              >
                <option value="cashier">كاشير (بيع، خصم ≤5%، استلام صيانة، دفعات ديون)</option>
                <option value="technician">فني صيانة (فحص الأجهزة، تغيير الحالة، قطع غيار)</option>
                <option value="admin">مدير شريك (صلاحية كاملة)</option>
              </select>
              <button
                type="submit"
                className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-extrabold rounded-xl cursor-pointer"
              >
                تفعيل دعوة الموظف
              </button>
            </div>
          </form>

          {/* Active Registered Staff */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-cyan-600" />
              <span>حسابات الفريق المفعّلة ({staffUsers.length})</span>
            </h3>
            <div className="divide-y divide-slate-100 text-xs">
              {staffUsers.map((u) => {
                const isSelf = u.uid === currentUser.uid;
                return (
                  <div key={u.uid} className="py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#151942]">
                          {u.displayName} {isSelf ? '· (أنت)' : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono" dir="ltr">
                          {u.email}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold ${
                          u.active ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {u.active ? 'مفعّل' : 'موقوف'}
                      </span>
                    </div>
                    {!isSelf && (
                      <div className="flex items-center gap-2 pt-1">
                        <select
                          value={u.role}
                          onChange={(e) =>
                            onUpdateStaff(u, e.target.value as StaffRole, u.active)
                          }
                          className="border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold bg-slate-50"
                        >
                          <option value="cashier">كاشير</option>
                          <option value="technician">فني صيانة</option>
                          <option value="admin">مدير</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => onUpdateStaff(u, u.role, !u.active)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            u.active
                              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {u.active ? 'إيقاف الحساب' : 'إعادة تفعيل'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pending Invites */}
          {teamInvites.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <h3 className="font-extrabold text-xs text-slate-700">
                قائمة الإيميلات المصرح لها ({teamInvites.length})
              </h3>
              <div className="divide-y divide-slate-100 text-xs">
                {teamInvites.map((inv) => (
                  <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#151942] truncate">
                        {inv.displayName} · {ROLE_LABEL[inv.role]}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate" dir="ltr">
                        {inv.email}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteInvite(inv.id)}
                      className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                      title="حذف الدعوة"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Append-Only Audit Log */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>سجل مراقبة حركات الموظفين (غير قابل للحذف)</span>
            </h3>
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="بحث بالموظف أو العملية أو الفاتورة..."
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
            />
          </div>

          <div className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto text-xs">
            {filteredLogs.length === 0 ? (
              <div className="py-10 text-center text-slate-400">
                لا توجد حركات مسجلة مطابقة للبحث.
              </div>
            ) : (
              filteredLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold text-[#151942]">{log.summary}</div>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>{log.actorName}</span>
                      <span>·</span>
                      <span>{ROLE_LABEL[log.actorRole]}</span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {new Date(log.createdAt).toLocaleString('ar-SY')}
                      </span>
                    </div>
                  </div>
                  {typeof log.amountUsd === 'number' && log.amountUsd !== 0 && (
                    <div
                      className={`font-black tabular-nums whitespace-nowrap shrink-0 ${
                        log.amountUsd < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {log.amountUsd < 0 ? '-' : '+'}
                      {formatPrimaryMoney(Math.abs(log.amountUsd), primaryCurrency, exchangeRate)}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
