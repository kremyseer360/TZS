import React, { useMemo, useState } from 'react';
import {
  FileText,
  MessageCircle,
  Phone,
  Plus,
  Save,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type {
  CustomerProfile,
  Debt,
  Invoice,
  RepairOrder,
  StaffRole,
  StoreState,
} from '../../types';
import {
  formatPrimaryMoney,
  formatSecondaryMoney,
  getDebtRemaining,
  getWarrantyStatus,
  normalizeDigits,
  normalizePhoneForWhatsApp,
} from '../../utils/helpers';

interface AggregatedCustomer {
  key: string;
  profile: CustomerProfile | null;
  name: string;
  phone: string;
  vip: boolean;
  notes: string;
  invoices: Invoice[];
  repairs: RepairOrder[];
  debts: Debt[];
  totalSpentUsd: number;
  unpaidDebtUsd: number;
  activeWarrantiesCount: number;
  activeRepairsCount: number;
  lastActivityAt: number;
}

interface CustomersViewProps {
  state: StoreState;
  userRole: StaffRole;
  onUpsertCustomer: (customer: CustomerProfile, isNew: boolean) => Promise<void>;
  onDeleteCustomer: (customer: CustomerProfile) => void;
  onOpenInvoice: (inv: Invoice) => void;
  onOpenDebtPayment: (debt: Debt) => void;
  onJumpToRepair: (repairId: string) => void;
}

function buildCustomerKey(name: string, phone: string): string {
  const digits = normalizeDigits(phone || '').replace(/\D/g, '');
  if (digits.length >= 9) {
    return `ph:${digits.slice(-9)}`;
  }
  if (digits.length >= 4) {
    return `ph:${digits}`;
  }
  return `nm:${(name || 'زبون').trim().toLowerCase()}`;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  state,
  userRole,
  onUpsertCustomer,
  onDeleteCustomer,
  onOpenInvoice,
  onOpenDebtPayment,
  onJumpToRepair,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'debts' | 'warranty' | 'repairs' | 'vip'>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'invoices' | 'repairs' | 'debts'>('invoices');
  const [notesDraft, setNotesDraft] = useState('');
  const [vipDraft, setVipDraft] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [phoneDraft, setPhoneDraft] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Add new customer mini modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newVip, setNewVip] = useState(false);

  const cur = state.settings.primaryCurrency;
  const rate = state.settings.exchangeRate || 1;
  const isAdmin = userRole === 'admin';

  const aggregated = useMemo<AggregatedCustomer[]>(() => {
    const map = new Map<string, AggregatedCustomer>();

    const ensureEntry = (name: string, phone: string, ts: number): AggregatedCustomer => {
      const cleanName = (name || 'زبون').trim();
      const cleanPhone = (phone || '').trim();
      const key = buildCustomerKey(cleanName, cleanPhone);
      const existing = map.get(key);
      if (existing) {
        if ((!existing.phone || existing.phone === '-') && cleanPhone) existing.phone = cleanPhone;
        if (
          (!existing.name || existing.name === 'زبون نقدي' || existing.name === 'زبون') &&
          cleanName
        ) {
          existing.name = cleanName;
        }
        if (ts > existing.lastActivityAt) existing.lastActivityAt = ts;
        return existing;
      }
      const created: AggregatedCustomer = {
        key,
        profile: null,
        name: cleanName,
        phone: cleanPhone,
        vip: false,
        notes: '',
        invoices: [],
        repairs: [],
        debts: [],
        totalSpentUsd: 0,
        unpaidDebtUsd: 0,
        activeWarrantiesCount: 0,
        activeRepairsCount: 0,
        lastActivityAt: ts,
      };
      map.set(key, created);
      return created;
    };

    for (const p of state.customers) {
      const entry = ensureEntry(p.name, p.phone, p.updatedAt || p.createdAt);
      entry.profile = p;
      entry.name = p.name || entry.name;
      entry.phone = p.phone || entry.phone;
      entry.vip = Boolean(p.vip);
      entry.notes = p.notes || '';
    }

    for (const inv of state.invoices) {
      if (
        (!inv.custPhone || !inv.custPhone.trim()) &&
        (inv.custName === 'زبون نقدي' || !inv.custName.trim())
      ) {
        continue;
      }
      const entry = ensureEntry(inv.custName, inv.custPhone, inv.createdAt);
      entry.invoices.push(inv);
      if (inv.status !== 'returned') {
        entry.totalSpentUsd += inv.totalUsd;
        if (getWarrantyStatus(inv).state === 'active') {
          entry.activeWarrantiesCount += 1;
        }
      }
    }

    for (const rep of state.repairs) {
      const entry = ensureEntry(rep.custName, rep.custPhone, rep.createdAt);
      entry.repairs.push(rep);
      if (rep.status !== 'تم التسليم' && rep.status !== 'ملغي') {
        entry.activeRepairsCount += 1;
      }
    }

    for (const d of state.debts) {
      const entry = ensureEntry(d.name, d.phone, d.createdAt);
      entry.debts.push(d);
      const rem = getDebtRemaining(d);
      if (!d.paid && rem > 0.005) {
        entry.unpaidDebtUsd += rem;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  }, [state.customers, state.invoices, state.repairs, state.debts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return aggregated.filter((c) => {
      const matchFilter =
        filter === 'all' ||
        (filter === 'debts' && c.unpaidDebtUsd > 0.005) ||
        (filter === 'warranty' && c.activeWarrantiesCount > 0) ||
        (filter === 'repairs' && c.activeRepairsCount > 0) ||
        (filter === 'vip' && c.vip);
      const matchQ =
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.includes(q)) ||
        c.repairs.some((r) => r.device.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)) ||
        c.invoices.some((i) => i.id.toLowerCase().includes(q));
      return matchFilter && matchQ;
    });
  }, [aggregated, filter, search]);

  const selectedCustomer = useMemo(
    () => (selectedKey ? aggregated.find((c) => c.key === selectedKey) || null : null),
    [aggregated, selectedKey]
  );

  const openDetailModal = (c: AggregatedCustomer) => {
    setSelectedKey(c.key);
    setDetailTab(
      c.invoices.length > 0 ? 'invoices' : c.repairs.length > 0 ? 'repairs' : 'debts'
    );
    setNameDraft(c.name);
    setPhoneDraft(c.phone);
    setNotesDraft(c.notes);
    setVipDraft(c.vip);
  };

  const handleSaveProfile = async () => {
    if (!selectedCustomer || !nameDraft.trim()) return;
    setSavingProfile(true);
    try {
      const now = Date.now();
      const isNew = !selectedCustomer.profile;
      const profile: CustomerProfile = {
        id: selectedCustomer.profile?.id || `CUST-${now}`,
        name: nameDraft.trim(),
        phone: phoneDraft.trim(),
        notes: notesDraft.trim(),
        vip: vipDraft,
        createdAt: selectedCustomer.profile?.createdAt || now,
        updatedAt: now,
      };
      await onUpsertCustomer(profile, isNew);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateNewCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const now = Date.now();
    await onUpsertCustomer(
      {
        id: `CUST-${now}`,
        name: newName.trim(),
        phone: newPhone.trim(),
        notes: newNotes.trim(),
        vip: newVip,
        createdAt: now,
        updatedAt: now,
      },
      true
    );
    setNewName('');
    setNewPhone('');
    setNewNotes('');
    setNewVip(false);
    setAddOpen(false);
  };

  return (
    <section className="space-y-4">
      {/* Header & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-purple-600" />
              <span>ملف الزبائن الموحد (فواتير · ضمانات · صيانة · ذمم)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              يجمع تاريخ كل زبون بالاسم أو رقم الهاتف تلقائياً مع حفظ ملاحظات وعملاء VIP سحابياً.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم، الهاتف، الجهاز، الفاتورة..."
              className="min-w-[230px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="bg-gradient-to-l from-cyan-500 to-purple-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة زبون</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: 'all', label: `الكل (${aggregated.length})` },
              {
                id: 'debts',
                label: `عليهم ذمم (${aggregated.filter((c) => c.unpaidDebtUsd > 0.005).length})`,
              },
              {
                id: 'warranty',
                label: `ضمانات سارية (${aggregated.filter((c) => c.activeWarrantiesCount > 0).length})`,
              },
              {
                id: 'repairs',
                label: `صيانة نشطة (${aggregated.filter((c) => c.activeRepairsCount > 0).length})`,
              },
              {
                id: 'vip',
                label: `VIP (${aggregated.filter((c) => c.vip).length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition ${
                filter === f.id
                  ? 'bg-[#151942] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Customer Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          لا توجد ملفات زبائن مطابقة للفلتر الحالي.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <div
              key={c.key}
              onClick={() => openDetailModal(c)}
              className="bg-white border border-slate-200 hover:border-cyan-500 rounded-2xl p-4 space-y-2.5 cursor-pointer transition shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
                    <span>{c.name}</span>
                    {c.vip && (
                      <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded text-[10px] font-black inline-flex items-center gap-0.5">
                        <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                        VIP
                      </span>
                    )}
                  </div>
                  {c.phone && (
                    <div className="text-xs text-slate-500 font-mono flex items-center gap-1 mt-0.5" dir="ltr">
                      <Phone className="w-3 h-3" />
                      <span>{c.phone}</span>
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-slate-400">
                  {new Date(c.lastActivityAt).toLocaleDateString('ar-SY')}
                </span>
              </div>

              {c.notes && (
                <div className="text-[11px] bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5 text-slate-600 truncate">
                  {c.notes}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 text-center text-[11px] pt-1">
                <div className="bg-slate-50 rounded-xl p-1.5">
                  <div className="text-slate-500">الفواتير</div>
                  <div className="font-black text-[#151942] tabular-nums">{c.invoices.length}</div>
                </div>
                <div className="bg-slate-50 rounded-xl p-1.5">
                  <div className="text-slate-500">الصيانة</div>
                  <div className="font-black text-purple-700 tabular-nums">{c.repairs.length}</div>
                </div>
                <div className="bg-slate-50 rounded-xl p-1.5">
                  <div className="text-slate-500">الضمان الساري</div>
                  <div className="font-black text-emerald-700 tabular-nums">
                    {c.activeWarrantiesCount}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-2 flex items-center justify-between text-xs tabular-nums">
                <div>
                  <span className="text-slate-500">إجمالي المشتريات: </span>
                  <strong className="text-[#151942]">
                    {formatPrimaryMoney(c.totalSpentUsd, cur, rate)}
                  </strong>
                </div>
                {c.unpaidDebtUsd > 0.005 && (
                  <span className="text-amber-700 font-black">
                    ذمة: {formatPrimaryMoney(c.unpaidDebtUsd, cur, rate)}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add New Customer Modal */}
      {addOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateNewCustomer(e)}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 border border-slate-200 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-purple-600" />
                <span>إضافة ملف زبون جديد</span>
              </h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="اسم الزبون *"
                className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
              />
              <input
                type="text"
                dir="ltr"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="رقم الواتساب / الهاتف"
                className="w-full p-2 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500"
              />
              <textarea
                rows={2}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="ملاحظات عن الزبون أو أجهزته..."
                className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500 resize-none"
              />
              <label className="flex items-center gap-2 font-bold text-amber-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newVip}
                  onChange={(e) => setNewVip(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>تمييز كزبون دائم / VIP</span>
              </label>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-extrabold rounded-xl text-xs cursor-pointer"
            >
              حفظ ملف الزبون
            </button>
          </form>
        </div>
      )}

      {/* Customer Detail Modal */}
      {selectedCustomer && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-5 space-y-4 max-h-[92vh] overflow-y-auto border border-slate-200 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="font-extrabold text-base text-[#151942] flex items-center gap-2">
                  <span>{selectedCustomer.name}</span>
                  {vipDraft && (
                    <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded text-[11px] font-black">
                      VIP
                    </span>
                  )}
                </h3>
                {selectedCustomer.phone && (
                  <div className="text-xs text-slate-500 font-mono" dir="ltr">
                    {selectedCustomer.phone}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                {selectedCustomer.phone && (
                  <a
                    href={`https://wa.me/${normalizePhoneForWhatsApp(selectedCustomer.phone)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>واتساب</span>
                  </a>
                )}
                {isAdmin && selectedCustomer.profile && (
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedCustomer.profile) {
                        onDeleteCustomer(selectedCustomer.profile);
                        setSelectedKey(null);
                      }
                    }}
                    className="bg-rose-50 hover:bg-rose-100 text-rose-700 p-2 rounded-xl cursor-pointer"
                    title="حذف ملف الملاحظات المحفوظ"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedKey(null)}
                  className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Profile Notes & VIP Editor */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  placeholder="اسم الزبون"
                  className="p-2 border border-slate-200 rounded-lg bg-white font-bold"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={phoneDraft}
                  onChange={(e) => setPhoneDraft(e.target.value)}
                  placeholder="رقم الهاتف"
                  className="p-2 border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="ملاحظات دائمة (أجهزة الزبون، خصم خاص، تفضيلات...)"
                  className="flex-1 min-w-[200px] p-2 border border-slate-200 rounded-lg bg-white"
                />
                <label className="flex items-center gap-1.5 font-bold text-amber-800 px-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vipDraft}
                    onChange={(e) => setVipDraft(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>VIP</span>
                </label>
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={() => void handleSaveProfile()}
                  className="bg-[#151942] hover:bg-[#232966] disabled:opacity-50 text-white px-3.5 py-2 rounded-lg font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingProfile ? 'جاري الحفظ...' : 'حفظ الملاحظات'}</span>
                </button>
              </div>
            </div>

            {/* Summary Strip */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                <div className="text-[11px] text-slate-500">إجمالي المشتريات</div>
                <div className="font-black text-[#151942]">
                  {formatPrimaryMoney(selectedCustomer.totalSpentUsd, cur, rate)}
                </div>
                <div className="text-[10px] text-slate-400">
                  {formatSecondaryMoney(selectedCustomer.totalSpentUsd, cur, rate)}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                <div className="text-[11px] text-slate-500">سجل الصيانة</div>
                <div className="font-black text-purple-700">
                  {selectedCustomer.repairs.length} جهاز
                </div>
                <div className="text-[10px] text-slate-400">
                  نشط حالياً: {selectedCustomer.activeRepairsCount}
                </div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                <div className="text-[11px] text-amber-800">الذمة غير المسددة</div>
                <div className="font-black text-amber-700">
                  {formatPrimaryMoney(selectedCustomer.unpaidDebtUsd, cur, rate)}
                </div>
                <div className="text-[10px] text-amber-600">
                  {formatSecondaryMoney(selectedCustomer.unpaidDebtUsd, cur, rate)}
                </div>
              </div>
            </div>

            {/* Modal Subtabs */}
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setDetailTab('invoices')}
                className={`flex-1 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  detailTab === 'invoices' ? 'bg-[#151942] text-white' : 'text-slate-600'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>الفواتير والضمانات ({selectedCustomer.invoices.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('repairs')}
                className={`flex-1 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  detailTab === 'repairs' ? 'bg-[#151942] text-white' : 'text-slate-600'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>الصيانة ({selectedCustomer.repairs.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('debts')}
                className={`flex-1 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  detailTab === 'debts' ? 'bg-[#151942] text-white' : 'text-slate-600'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>الذمم ({selectedCustomer.debts.length})</span>
              </button>
            </div>

            {/* Tab Content */}
            <div className="max-h-64 overflow-y-auto space-y-2 text-xs">
              {detailTab === 'invoices' &&
                (selectedCustomer.invoices.length === 0 ? (
                  <div className="text-center py-6 text-slate-400">لا توجد فواتير لهذا الزبون.</div>
                ) : (
                  selectedCustomer.invoices.map((inv) => {
                    const w = getWarrantyStatus(inv);
                    return (
                      <div
                        key={inv.id}
                        className="border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                      >
                        <div>
                          <div className="font-bold text-[#151942]">
                            <span className="font-mono text-purple-700">{inv.id}</span> ·{' '}
                            {inv.items.map((i) => `${i.name} ×${i.qty}`).join('، ')}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span>{new Date(inv.createdAt).toLocaleDateString('ar-SY')}</span>
                            <span className="flex items-center gap-0.5 text-emerald-700 font-bold">
                              <ShieldCheck className="w-3 h-3" />
                              {w.label}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <strong className="tabular-nums">
                            {formatPrimaryMoney(inv.totalUsd, cur, rate)}
                          </strong>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedKey(null);
                              onOpenInvoice(inv);
                            }}
                            className="bg-[#151942] text-white px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                          >
                            عرض
                          </button>
                        </div>
                      </div>
                    );
                  })
                ))}

              {detailTab === 'repairs' &&
                (selectedCustomer.repairs.length === 0 ? (
                  <div className="text-center py-6 text-slate-400">لا توجد أجهزة صيانة لهذا الزبون.</div>
                ) : (
                  selectedCustomer.repairs.map((r) => (
                    <div
                      key={r.id}
                      className="border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                    >
                      <div>
                        <div className="font-bold text-[#151942]">
                          <span className="font-mono text-purple-700">{r.id}</span> · {r.device}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.issue} · <strong>{r.status}</strong> ·{' '}
                          {new Date(r.createdAt).toLocaleDateString('ar-SY')}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <strong className="tabular-nums">
                          {r.price > 0 ? formatPrimaryMoney(r.price, cur, rate) : 'حسب الفحص'}
                        </strong>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedKey(null);
                            onJumpToRepair(r.id);
                          }}
                          className="bg-purple-700 text-white px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                        >
                          فتح
                        </button>
                      </div>
                    </div>
                  ))
                ))}

              {detailTab === 'debts' &&
                (selectedCustomer.debts.length === 0 ? (
                  <div className="text-center py-6 text-slate-400">لا توجد ذمم مسجلة لهذا الزبون.</div>
                ) : (
                  selectedCustomer.debts.map((d) => {
                    const rem = getDebtRemaining(d);
                    const cleared = d.paid || rem <= 0.005;
                    return (
                      <div
                        key={d.id}
                        className="border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-[#151942]">{d.note}</div>
                          <div className="text-[11px] text-slate-500">
                            {new Date(d.createdAt).toLocaleDateString('ar-SY')}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <strong
                            className={`tabular-nums ${
                              cleared ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {formatPrimaryMoney(cleared ? d.amount : rem, cur, rate)}
                          </strong>
                          {cleared ? (
                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold">
                              مسدد
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedKey(null);
                                onOpenDebtPayment(d);
                              }}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                            >
                              تسديد دفعة
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
