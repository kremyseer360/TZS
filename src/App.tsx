import { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import { AuthGate } from './components/AuthGate';
import { Header } from './components/Header';
import { BarcodeLabelModal } from './components/modals/BarcodeLabelModal';
import { ConfirmModal } from './components/modals/ConfirmModal';
import { CustomItemModal } from './components/modals/CustomItemModal';
import { DebtPaymentModal } from './components/modals/DebtPaymentModal';
import { InvoiceModal } from './components/modals/InvoiceModal';
import { ProductModal } from './components/modals/ProductModal';
import { RepairBillingModal } from './components/modals/RepairBillingModal';
import { RepairModal } from './components/modals/RepairModal';
import { ReturnInvoiceModal } from './components/modals/ReturnInvoiceModal';
import { DashboardView } from './components/views/DashboardView';
import { FinanceView } from './components/views/FinanceView';
import { InventoryView } from './components/views/InventoryView';
import { InvoicesView } from './components/views/InvoicesView';
import { PosView } from './components/views/PosView';
import { RepairsView } from './components/views/RepairsView';
import { SettingsView } from './components/views/SettingsView';
import { TeamAuditView } from './components/views/TeamAuditView';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  AuditLogEntry,
  CartItem,
  CurrencyCode,
  Debt,
  Expense,
  Invoice,
  InvoiceCurrencyMode,
  Product,
  ReceiptConfig,
  RepairOrder,
  RepairStatus,
  ShiftRecord,
  StaffRole,
  StaffUser,
  StoreState,
  TabId,
  TeamInvite,
} from './types';
import {
  addExpenseCloud,
  billRepairCloud,
  checkoutSaleCloud,
  clearStoreCloud,
  closeShiftCloud,
  createRepairCloud,
  deleteProductCloud,
  deleteTeamInviteCloud,
  ensureStaffProfile,
  migrateLocalStoreToFirestore,
  openShiftCloud,
  recordDebtPaymentCloud,
  restoreBackupCloud,
  returnInvoiceCloud,
  saveShopConfigCloud,
  updateRepairCloud,
  updateStaffUserCloud,
  upsertProductCloud,
  upsertTeamInviteCloud,
} from './utils/cloudSync';
import {
  getDailyStats,
  isRepairAlreadyBilled,
  nextSequentialId,
  normalizeBarcode,
} from './utils/helpers';
import {
  buildCustomReceiptHtml,
  buildRepairTicketHtml,
  buildZebraDeviceStickerHtml,
  buildZebraStickersHtml,
  buildZReportHtml,
  triggerPrintWithSize,
} from './utils/printEngine';
import { isSoundMuted, playAccountingSound, setSoundMuted } from './utils/soundEngine';
import { defaultReceiptCfg, loadStoreState, saveStoreState } from './utils/storage';

const TAB_ROLES: Record<TabId, StaffRole[]> = {
  pos: ['admin', 'cashier'],
  dashboard: ['admin'],
  repairs: ['admin', 'cashier', 'technician'],
  inventory: ['admin', 'cashier', 'technician'],
  invoices: ['admin', 'cashier'],
  finance: ['admin', 'cashier'],
  team: ['admin'],
  settings: ['admin'],
};

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [locked, setLocked] = useState(false);
  const [authError, setAuthError] = useState('');
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [state, setState] = useState<StoreState>(() => loadStoreState());
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [teamInvites, setTeamInvites] = useState<TeamInvite[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [activeTab, setActiveTab] = useState<TabId>('pos');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [repairSearch, setRepairSearch] = useState('');
  const [unknownBarcode, setUnknownBarcode] = useState('');
  const [cloudStatus, setCloudStatus] = useState('جاري الاتصال...');
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);

  // Modal States
  const [customItemOpen, setCustomItemOpen] = useState(false);
  const [repairModalState, setRepairModalState] = useState<{
    open: boolean;
    editing: RepairOrder | null;
  }>({ open: false, editing: null });
  const [billingRepair, setBillingRepair] = useState<RepairOrder | null>(null);
  const [productModalState, setProductModalState] = useState<{
    open: boolean;
    editing: Product | null;
    initialBarcode: string;
  }>({ open: false, editing: null, initialBarcode: '' });
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);
  const [returnTargetInvoice, setReturnTargetInvoice] = useState<Invoice | null>(null);
  const [debtPaymentTarget, setDebtPaymentTarget] = useState<Debt | null>(null);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const notify = useCallback((text: string, tone: 'ok' | 'warn' = 'ok') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const reportError = useCallback(
    (err: unknown, fallbackMsg: string) => {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('permission') || raw.includes('PERMISSION_DENIED')) {
        notify('تم رفض العملية حسب صلاحيات حسابك.', 'warn');
        playAccountingSound('scan_error');
        return;
      }
      notify(fallbackMsg, 'warn');
      playAccountingSound('scan_error');
    },
    [notify]
  );

  // Firebase Google Auth listener + profile provisioning + 1-time migration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setFirebaseEmail(null);
        setStaff(null);
        setLocked(false);
        setShifts([]);
        setStaffUsers([]);
        setTeamInvites([]);
        setAuditLogs([]);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      setAuthError('');
      setFirebaseEmail(user.email || '');
      try {
        const profile = await ensureStaffProfile(user);
        setStaff(profile);
        if (profile && profile.active) {
          setActiveTab((prev) =>
            TAB_ROLES[prev].includes(profile.role)
              ? prev
              : profile.role === 'technician'
              ? 'repairs'
              : 'pos'
          );
          if (profile.role === 'admin') {
            const localSnapshot = loadStoreState();
            const migrated = await migrateLocalStoreToFirestore(localSnapshot, profile);
            if (migrated) {
              notify('تم ترحيل بيانات المتصفح المحلية إلى السحابة تلقائياً');
            }
          }
        }
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, [notify]);

  // Real-time Firestore listeners gated on verified active staff profile
  useEffect(() => {
    if (!staff || !staff.active) return;
    setCloudStatus('متزامن سحابياً');

    const handleSnapError = (err: unknown, path: string) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    };

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'shopConfig', 'main'),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          const defCfg = defaultReceiptCfg();
          setState((prev) => ({
            ...prev,
            settings: {
              exchangeRate: Number(d.exchangeRate) || prev.settings.exchangeRate,
              primaryCurrency: d.primaryCurrency === 'USD' ? 'USD' : 'SYP',
              autoPrint: Boolean(d.autoPrint),
              privacy: prev.settings.privacy,
            },
            receiptCfg: {
              ...defCfg,
              shopName: d.shopName ?? defCfg.shopName,
              shopSub: d.shopSub ?? defCfg.shopSub,
              shopContact: d.shopContact ?? defCfg.shopContact,
              footerNote: d.footerNote ?? defCfg.footerNote,
              logoDataUrl: d.logoDataUrl ?? '',
              thermalLogoDataUrl: d.thermalLogoDataUrl ?? '',
              thermalLogoMode: d.thermalLogoMode || 'crisp',
              thermalLogoWidthMm: Number(d.thermalLogoWidthMm) || 54,
              thermalDarkness: Number(d.thermalDarkness) || 115,
              showLogo: d.showLogo ?? true,
              showCust: d.showCust ?? true,
              showPay: d.showPay ?? true,
              showSyp: d.showSyp ?? true,
              showWarranty: d.showWarranty ?? true,
              showBarcode: d.showBarcode ?? true,
              showCustomQr: d.showCustomQr ?? true,
              qrValue: d.qrValue ?? defCfg.qrValue,
              qrLabel: d.qrLabel ?? defCfg.qrLabel,
              borderStyle: d.borderStyle || 'classic',
              fontSize: d.fontSize || '12',
              stickerW: Number(d.stickerW) || 40,
              stickerH: Number(d.stickerH) || 25,
            },
          }));
        },
        (err) => handleSnapError(err, 'shopConfig/main')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'products'), limit(500)),
        (snap) => {
          const list: Product[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: x.id || d.id,
                barcode: x.barcode || '',
                name: x.name || '',
                category: x.category || 'عام',
                cost: Number(x.cost) || 0,
                price: Number(x.price) || 0,
                stock: Number(x.stock) || 0,
              };
            })
            .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
          setState((prev) => ({ ...prev, products: list }));
          setCloudStatus('متزامن سحابياً');
        },
        (err) => handleSnapError(err, 'products')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'repairs'), limit(300)),
        (snap) => {
          const list: RepairOrder[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: x.id || d.id,
                custName: x.custName || '',
                custPhone: x.custPhone || '',
                device: x.device || '',
                imei: x.imei || '',
                issue: x.issue || '',
                price: Number(x.price) || 0,
                depositUsd: Number(x.depositUsd) || 0,
                accessories: x.accessories || '',
                conditionNote: x.conditionNote || '',
                estimatedDelivery: x.estimatedDelivery || '',
                partId: x.partId || '',
                partCost: Number(x.partCost) || 0,
                passcode: x.passcode || '',
                pattern: x.pattern || '',
                checks: Array.isArray(x.checks) ? x.checks : [],
                status: (x.status as RepairStatus) || 'قيد الفحص',
                billedInvoiceId: x.billedInvoiceId || '',
                warrantyDays: typeof x.warrantyDays === 'number' ? x.warrantyDays : 14,
                assignedTech: x.assignedTech || '',
                createdByUid: x.createdByUid || '',
                createdByName: x.createdByName || '',
                createdAt: Number(x.createdAtMs) || Date.now(),
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);
          setState((prev) => ({ ...prev, repairs: list }));
        },
        (err) => handleSnapError(err, 'repairs')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'invoices'), limit(300)),
        (snap) => {
          const list: Invoice[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: x.id || d.id,
                custName: x.custName || 'زبون نقدي',
                custPhone: x.custPhone || '',
                items: Array.isArray(x.items) ? x.items : [],
                discount: Number(x.discount) || 0,
                discountPct: Number(x.discountPct) || 0,
                totalUsd: Number(x.totalUsd) || 0,
                payment: x.payment || 'كاش',
                warrantyDays: Number(x.warrantyDays) || 0,
                currencyMode: x.currencyMode || 'both',
                exchangeRateAtSale: Number(x.exchangeRateAtSale) || 14500,
                repairId: x.repairId || '',
                status: x.status === 'returned' ? ('returned' as const) : ('active' as const),
                returnReason: x.returnReason || '',
                returnedByUid: x.returnedByUid || '',
                returnedAtMs: Number(x.returnedAtMs) || 0,
                createdByUid: x.createdByUid || '',
                createdByName: x.createdByName || '',
                createdAt: Number(x.createdAtMs) || Date.now(),
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);
          setState((prev) => ({ ...prev, invoices: list }));
        },
        (err) => handleSnapError(err, 'invoices')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'expenses'), limit(300)),
        (snap) => {
          const list: Expense[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: x.id || d.id,
                title: x.title || '',
                amount: Number(x.amount) || 0,
                createdByUid: x.createdByUid || '',
                createdByName: x.createdByName || '',
                createdAt: Number(x.createdAtMs) || Date.now(),
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);
          setState((prev) => ({ ...prev, expenses: list }));
        },
        (err) => handleSnapError(err, 'expenses')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'debts'), limit(300)),
        (snap) => {
          const list: Debt[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: x.id || d.id,
                name: x.name || '',
                phone: x.phone || '',
                amount: Number(x.amount) || 0,
                paidAmount: typeof x.paidAmount === 'number' ? x.paidAmount : undefined,
                note: x.note || '',
                paid: Boolean(x.paid),
                payments: Array.isArray(x.payments) ? x.payments : [],
                invoiceId: x.invoiceId || '',
                createdByUid: x.createdByUid || '',
                createdAt: Number(x.createdAtMs) || Date.now(),
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);
          setState((prev) => ({ ...prev, debts: list }));
        },
        (err) => handleSnapError(err, 'debts')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'shifts'), limit(50)),
        (snap) => {
          const list: ShiftRecord[] = snap.docs
            .map((d) => d.data() as ShiftRecord)
            .sort((a, b) => (b.openedAtMs || 0) - (a.openedAtMs || 0));
          setShifts(list);
        },
        (err) => handleSnapError(err, 'shifts')
      )
    );

    if (staff.role === 'admin') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(100)),
          (snap) => {
            setStaffUsers(snap.docs.map((d) => d.data() as StaffUser));
          },
          (err) => handleSnapError(err, 'users')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'teamInvites'), limit(100)),
          (snap) => {
            setTeamInvites(snap.docs.map((d) => d.data() as TeamInvite));
          },
          (err) => handleSnapError(err, 'teamInvites')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), limit(200)),
          (snap) => {
            const logs: AuditLogEntry[] = snap.docs
              .map((d) => {
                const x = d.data();
                return {
                  id: x.id || d.id,
                  actorUid: x.actorUid || '',
                  actorName: x.actorName || '',
                  actorRole: (x.actorRole as StaffRole) || 'cashier',
                  action: x.action || '',
                  targetId: x.targetId || '',
                  summary: x.summary || '',
                  amountUsd: Number(x.amountUsd) || 0,
                  createdAt: Number(x.createdAtMs) || Date.now(),
                };
              })
              .sort((a, b) => b.createdAt - a.createdAt);
            setAuditLogs(logs);
          },
          (err) => handleSnapError(err, 'auditLogs')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [staff]);

  // Keep local mirror synced for instant backup/offline fallback
  useEffect(() => {
    if (staff && staff.active) {
      saveStoreState(state);
    }
  }, [state, staff]);

  // Global keyboard shortcuts (F2 = focus barcode, F4 = toggle privacy)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!staff || !staff.active || locked) return;
      if (e.key === 'F2') {
        e.preventDefault();
        barcodeInputRef.current?.focus();
        barcodeInputRef.current?.select();
      } else if (e.key === 'F4') {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          settings: { ...prev.settings, privacy: !prev.settings.privacy },
        }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [staff, locked]);

  const handleGoogleLogin = async () => {
    setAuthError('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) return;
      setAuthError('تعذّر إتمام تسجيل الدخول عبر Google. تأكد من السماح بالنوافذ المنبثقة.');
    }
  };

  const handleLogout = async () => {
    playAccountingSound('lock');
    setLocked(false);
    setCart([]);
    await signOut(auth);
  };

  const handleToggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setSoundMutedState(next);
    if (!next) {
      playAccountingSound('cart_add');
    }
  };

  const handleAddToCart = useCallback(
    (prodId: string) => {
      if (!staff || staff.role === 'technician') return;
      const prod = state.products.find((p) => p.id === prodId);
      if (!prod || prod.stock <= 0) return;

      let addedOk = true;
      setCart((prev) => {
        const existing = prev.find((c) => c.id === prodId);
        if (existing) {
          if (existing.qty >= prod.stock) {
            addedOk = false;
            return prev;
          }
          return prev.map((c) => (c.id === prodId ? { ...c, qty: c.qty + 1 } : c));
        }
        return [
          ...prev,
          {
            id: prod.id,
            name: prod.name,
            price: prod.price,
            cost: prod.cost,
            qty: 1,
            isService: false,
            serial: '',
          },
        ];
      });

      if (!addedOk) {
        notify('الكمية المطلوبة تتجاوز المتوفر في المستودع.', 'warn');
        playAccountingSound('scan_error');
      } else {
        playAccountingSound('cart_add');
      }
    },
    [state.products, staff, notify]
  );

  const handleBarcodeScan = useCallback(
    (rawInput: string) => {
      const code = normalizeBarcode(rawInput);
      if (!code || !staff) return;
      setUnknownBarcode('');

      const prod = state.products.find((p) => normalizeBarcode(p.barcode) === code);
      if (prod) {
        playAccountingSound('scan_ok');
        if (staff.role !== 'technician') {
          setActiveTab('pos');
          handleAddToCart(prod.id);
        } else {
          setActiveTab('inventory');
        }
        return;
      }

      const inv = state.invoices.find(
        (i) =>
          normalizeBarcode(i.id) === code ||
          i.items.some((it) => it.serial && normalizeBarcode(it.serial) === code)
      );
      if (inv && staff.role !== 'technician') {
        playAccountingSound('scan_ok');
        setActiveInvoice(inv);
        return;
      }

      const rep = state.repairs.find(
        (r) =>
          normalizeBarcode(r.id) === code ||
          (r.imei && normalizeBarcode(r.imei) === code)
      );
      if (rep) {
        playAccountingSound('scan_ok');
        setActiveTab('repairs');
        setRepairSearch(rep.id);
        return;
      }

      playAccountingSound('scan_error');
      setUnknownBarcode(code);
    },
    [state.products, state.invoices, state.repairs, staff, handleAddToCart]
  );

  const handleAddQuickService = (name: string, price: number) => {
    const srvId = `SRV-${name}`;
    setCart((prev) => {
      const existing = prev.find((c) => c.id === srvId);
      if (existing) {
        return prev.map((c) => (c.id === srvId ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { id: srvId, name, price, cost: 0, qty: 1, isService: true, serial: '' }];
    });
    playAccountingSound('cart_add');
  };

  const handleUpdateCartQty = (idx: number, delta: number) => {
    setCart((prev) => {
      const item = prev[idx];
      if (!item) return prev;
      const nextQty = item.qty + delta;
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      if (!item.isService) {
        const prod = state.products.find((p) => p.id === item.id);
        if (prod && nextQty > prod.stock) {
          notify('الكمية المطلوبة تتجاوز المتوفر في المستودع.', 'warn');
          playAccountingSound('scan_error');
          return prev;
        }
      }
      return prev.map((c, i) => (i === idx ? { ...c, qty: nextQty } : c));
    });
  };

  const handleUpdateCartPrice = (idx: number, newUnitPriceUsd: number) => {
    if (staff?.role !== 'admin') return;
    setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, price: newUnitPriceUsd } : c)));
  };

  const handleUpdateCartSerial = (idx: number, serial: string) => {
    setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, serial: serial.trim() } : c)));
  };

  const printThermalInvoice = useCallback(
    async (inv: Invoice, customState?: StoreState) => {
      const targetState = customState || state;
      const html = await buildCustomReceiptHtml(inv, targetState, false);
      await triggerPrintWithSize(html, '80mm auto', '66mm');
    },
    [state]
  );

  const handleCheckout = async (params: {
    custName: string;
    custPhone: string;
    warrantyDays: number;
    payment: string;
    discount: number;
    discountPct: number;
    currencyMode: InvoiceCurrencyMode;
  }) => {
    if (!staff || staff.role === 'technician') return;
    if (cart.length === 0) {
      notify('يرجى إضافة صنف واحد على الأقل للفاتورة.', 'warn');
      playAccountingSound('scan_error');
      return;
    }

    if (staff.role === 'cashier' && params.discountPct > 5.01) {
      notify('الحد الأقصى للخصم المسموح به للكاشير هو 5%.', 'warn');
      playAccountingSound('scan_error');
      return;
    }

    for (const item of cart) {
      if (!item.isService) {
        const prod = state.products.find((p) => p.id === item.id);
        if (!prod || prod.stock < item.qty) {
          notify(`المخزون غير كافٍ للصنف: ${item.name}`, 'warn');
          playAccountingSound('scan_error');
          return;
        }
      }
    }

    const subtotal = cart.reduce((s, c) => s + c.price * c.qty, 0);
    const totalUsd = Math.max(0, subtotal - params.discount);
    const invId = nextSequentialId(state.invoices, 'INV-', 5001);
    const now = Date.now();

    const newInv: Invoice = {
      id: invId,
      custName: params.custName,
      custPhone: params.custPhone,
      items: JSON.parse(JSON.stringify(cart)),
      discount: params.discount,
      discountPct: params.discountPct,
      totalUsd,
      payment: params.payment,
      warrantyDays: params.warrantyDays,
      currencyMode: params.currencyMode,
      exchangeRateAtSale: state.settings.exchangeRate,
      status: 'active',
      createdByUid: staff.uid,
      createdByName: staff.displayName,
      createdAt: now,
    };

    const debtObj: Debt | null = params.payment.includes('آجل')
      ? {
          id: `D-${now}`,
          name: params.custName,
          phone: params.custPhone,
          amount: totalUsd,
          paidAmount: 0,
          note: `فاتورة مبيعات آجلة رقم ${invId}`,
          paid: false,
          payments: [],
          invoiceId: invId,
          createdByUid: staff.uid,
          createdAt: now,
        }
      : null;

    try {
      await checkoutSaleCloud({
        invoice: newInv,
        products: state.products,
        debt: debtObj,
        staff,
      });
      playAccountingSound('invoice_issued');
      setCart([]);
      setActiveInvoice(newInv);
      notify(`تم إصدار الفاتورة ${invId} بنجاح`);

      if (state.settings.autoPrint) {
        setTimeout(() => {
          printThermalInvoice(newInv);
        }, 150);
      }
    } catch (err) {
      reportError(err, 'تعذر حفظ الفاتورة على السحابة.');
    }
  };

  const handleConfirmRepairBilling = async (params: {
    repair: RepairOrder;
    payment: string;
    warrantyDays: number;
    currencyMode: InvoiceCurrencyMode;
  }) => {
    if (!staff || staff.role === 'technician') return;
    const { repair, payment, warrantyDays, currencyMode } = params;
    if (isRepairAlreadyBilled(repair, state.invoices)) {
      notify('تم إصدار فاتورة لهذا الجهاز مسبقاً!', 'warn');
      playAccountingSound('scan_error');
      setBillingRepair(null);
      return;
    }

    const invId = nextSequentialId(state.invoices, 'INV-', 5001);
    const now = Date.now();
    const deposit = repair.depositUsd || 0;
    const dueUsd = Math.max(0, repair.price - deposit);

    const newInv: Invoice = {
      id: invId,
      custName: repair.custName || 'زبون صيانة',
      custPhone: repair.custPhone || '',
      items: [
        {
          id: repair.id,
          name: `صيانة: ${repair.device} (${repair.issue})`,
          price: repair.price,
          cost: repair.partCost || 0,
          qty: 1,
          isService: true,
          serial: repair.imei || '',
        },
      ],
      discount: deposit,
      discountPct: 0,
      totalUsd: dueUsd,
      payment,
      warrantyDays,
      currencyMode,
      exchangeRateAtSale: state.settings.exchangeRate,
      repairId: repair.id,
      status: 'active',
      createdByUid: staff.uid,
      createdByName: staff.displayName,
      createdAt: now,
    };

    const debtObj: Debt | null =
      payment.includes('آجل') && dueUsd > 0
        ? {
            id: `D-${now}`,
            name: repair.custName || 'زبون صيانة',
            phone: repair.custPhone || '',
            amount: dueUsd,
            paidAmount: 0,
            note: `صيانة آجل — وصل ${repair.id} / فاتورة ${invId}`,
            paid: false,
            payments: [],
            invoiceId: invId,
            createdByUid: staff.uid,
            createdAt: now,
          }
        : null;

    try {
      await billRepairCloud({ repair, invoice: newInv, debt: debtObj, staff });
      playAccountingSound('invoice_issued');
      setBillingRepair(null);
      setActiveInvoice(newInv);
      notify(`تم تسليم الجهاز وإصدار الفاتورة ${invId}`);

      if (state.settings.autoPrint) {
        setTimeout(() => {
          printThermalInvoice(newInv);
        }, 150);
      }
    } catch (err) {
      reportError(err, 'تعذر فوترة جهاز الصيانة.');
    }
  };

  const handleSaveRepair = async (data: {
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
  }) => {
    if (!staff) return;

    if (data.id) {
      const prevRepair = state.repairs.find((r) => r.id === data.id);
      if (!prevRepair) return;
      let nextPartCost = prevRepair.partCost || 0;
      if (data.partId !== prevRepair.partId) {
        const part = state.products.find((p) => p.id === data.partId);
        nextPartCost = part ? part.cost : 0;
      }
      const nextRepair: RepairOrder = {
        ...prevRepair,
        custName: data.custName,
        custPhone: data.custPhone,
        device: data.device,
        imei: data.imei,
        issue: data.issue,
        price: data.price,
        depositUsd: data.depositUsd,
        accessories: data.accessories,
        conditionNote: data.conditionNote,
        estimatedDelivery: data.estimatedDelivery,
        assignedTech: data.assignedTech,
        partId: data.partId,
        partCost: nextPartCost,
        passcode: data.passcode,
        pattern: data.pattern,
        checks: data.checks,
      };
      try {
        await updateRepairCloud({
          prevRepair,
          nextRepair,
          products: state.products,
          staff,
          actionSummary: `تعديل بطاقة صيانة ${prevRepair.id} (${nextRepair.device})`,
        });
        playAccountingSound('payment_ok');
        notify(`تم تحديث بيانات الصيانة ${prevRepair.id}`);
      } catch (err) {
        reportError(err, 'تعذر تعديل بطاقة الصيانة.');
      }
      return;
    }

    const repId = nextSequentialId(state.repairs, 'REP-', 201);
    const part = data.partId ? state.products.find((p) => p.id === data.partId) || null : null;
    const partCost = part && part.stock > 0 ? part.cost : 0;

    const repObj: RepairOrder = {
      id: repId,
      custName: data.custName,
      custPhone: data.custPhone,
      device: data.device,
      imei: data.imei,
      issue: data.issue,
      price: data.price,
      depositUsd: data.depositUsd,
      accessories: data.accessories,
      conditionNote: data.conditionNote,
      estimatedDelivery: data.estimatedDelivery,
      assignedTech: data.assignedTech,
      partId: part && part.stock > 0 ? part.id : '',
      partCost,
      passcode: data.passcode,
      pattern: data.pattern,
      checks: data.checks,
      status: 'قيد الفحص',
      warrantyDays: 14,
      createdByUid: staff.uid,
      createdByName: staff.displayName,
      createdAt: Date.now(),
    };

    try {
      await createRepairCloud({
        repair: repObj,
        reservedPart: part && part.stock > 0 ? part : null,
        staff,
      });
      playAccountingSound('repair_intake');
      notify(`تم استلام الجهاز ${repId}`);
      const html = buildRepairTicketHtml(repObj, state);
      triggerPrintWithSize(html, '80mm auto', '66mm');
    } catch (err) {
      reportError(err, 'تعذر حفظ بطاقة استلام الصيانة.');
    }
  };

  const handleUpdateRepairStatus = async (rep: RepairOrder, nextStatus: RepairStatus) => {
    if (!staff) return;
    if (rep.status === nextStatus) return;
    try {
      await updateRepairCloud({
        prevRepair: rep,
        nextRepair: { ...rep, status: nextStatus },
        products: state.products,
        staff,
        actionSummary: `تغيير حالة الصيانة ${rep.id} إلى "${nextStatus}"`,
      });
      if (nextStatus === 'جاهز للتسليم') {
        playAccountingSound('repair_ready');
      } else {
        playAccountingSound('cart_add');
      }
      notify(`تم تحديث حالة ${rep.id} إلى ${nextStatus}`);
    } catch (err) {
      reportError(err, 'تعذر تحديث حالة الصيانة.');
    }
  };

  const handleCancelRepair = async (rep: RepairOrder) => {
    if (!staff || staff.role !== 'admin') return;
    try {
      await updateRepairCloud({
        prevRepair: rep,
        nextRepair: { ...rep, status: 'ملغي' },
        products: state.products,
        staff,
        actionSummary: `إلغاء أمر الصيانة ${rep.id}${rep.partId ? ' وإرجاع القطعة للمستودع' : ''}`,
      });
      playAccountingSound('return_void');
      notify(`تم إلغاء الصيانة ${rep.id}`);
    } catch (err) {
      reportError(err, 'تعذر إلغاء الصيانة.');
    }
  };

  const handleSaveProduct = async (data: {
    id?: string;
    barcode: string;
    name: string;
    category: string;
    cost: number;
    price: number;
    stock: number;
  }) => {
    if (!staff || staff.role !== 'admin') return;
    const isNew = !data.id;
    const prodObj: Product = {
      id: data.id || `P${Date.now()}`,
      barcode: data.barcode,
      name: data.name,
      category: data.category,
      cost: data.cost,
      price: data.price,
      stock: data.stock,
    };
    try {
      await upsertProductCloud(prodObj, isNew, staff);
      playAccountingSound('payment_ok');
      notify('تم حفظ بيانات الصنف في المستودع');
    } catch (err) {
      reportError(err, 'تعذر حفظ الصنف في المستودع.');
    }
  };

  const handleSaveShopSettings = async (
    nextSettings = state.settings,
    nextReceiptCfg = state.receiptCfg,
    successMsg = 'تم حفظ الإعدادات سحابياً'
  ) => {
    if (!staff || staff.role !== 'admin') return;
    try {
      await saveShopConfigCloud(nextSettings, nextReceiptCfg, staff.uid, staff);
      playAccountingSound('payment_ok');
      notify(successMsg);
    } catch (err) {
      reportError(err, 'تعذر حفظ الإعدادات على السحابة.');
    }
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `TZS_TechZoneStore_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleImportBackup = (file: File) => {
    if (!staff || staff.role !== 'admin') return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(String(e.target?.result || '')) as Partial<StoreState>;
        if (data && Array.isArray(data.products)) {
          const restored: StoreState = {
            ...state,
            ...data,
            receiptCfg: { ...defaultReceiptCfg(), ...(data.receiptCfg || {}) },
          };
          await restoreBackupCloud(restored, staff);
          playAccountingSound('payment_ok');
          notify('تم استعادة النسخة الاحتياطية ومزامنتها سحابياً');
        } else {
          notify('ملف النسخة الاحتياطية غير صالح.', 'warn');
          playAccountingSound('scan_error');
        }
      } catch {
        notify('ملف النسخة الاحتياطية غير صالح.', 'warn');
        playAccountingSound('scan_error');
      }
    };
    reader.readAsText(file);
  };

  const handlePrintTestReceipt = (cfg: ReceiptConfig) => {
    const testState: StoreState = { ...state, receiptCfg: cfg };
    const sampleInv: Invoice = state.invoices[0] || {
      id: 'INV-5001',
      custName: 'زبون تجريبي',
      custPhone: '0991134433',
      items: [
        { id: 'P1', name: 'شاحن سريع 20W', qty: 1, price: 14, cost: 8, isService: false, serial: '' },
      ],
      discount: 0,
      totalUsd: 14,
      payment: 'كاش',
      warrantyDays: 30,
      createdAt: Date.now(),
    };
    printThermalInvoice(sampleInv, testState);
  };

  // Auth / Invite / Quick-Lock Gate
  if (authLoading || !firebaseEmail || !staff || !staff.active || locked) {
    return (
      <AuthGate
        loading={authLoading}
        firebaseEmail={firebaseEmail}
        staff={staff}
        locked={locked}
        authError={authError}
        onGoogleLogin={handleGoogleLogin}
        onLogout={handleLogout}
        onUnlock={() => {
          playAccountingSound('lock');
          setLocked(false);
        }}
      />
    );
  }

  const allowedTab: TabId = TAB_ROLES[activeTab].includes(staff.role)
    ? activeTab
    : staff.role === 'technician'
    ? 'repairs'
    : 'pos';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        state={state}
        staff={staff}
        activeTab={allowedTab}
        onSelectTab={setActiveTab}
        barcodeInputRef={barcodeInputRef}
        onBarcodeScan={handleBarcodeScan}
        onExchangeRateChange={(rate) => {
          const next = { ...state.settings, exchangeRate: rate };
          setState((prev) => ({ ...prev, settings: next }));
          handleSaveShopSettings(next, state.receiptCfg, 'تم تحديث سعر الصرف');
        }}
        onPrimaryCurrencyChange={(currency: CurrencyCode) => {
          const next = { ...state.settings, primaryCurrency: currency };
          setState((prev) => ({ ...prev, settings: next }));
          handleSaveShopSettings(next, state.receiptCfg, 'تم تغيير العملة الأساسية');
        }}
        onAutoPrintToggle={(checked) => {
          const next = { ...state.settings, autoPrint: checked };
          setState((prev) => ({ ...prev, settings: next }));
          handleSaveShopSettings(next, state.receiptCfg, 'تم تحديث خيار الطباعة التلقائية');
        }}
        onTogglePrivacy={() =>
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, privacy: !prev.settings.privacy },
          }))
        }
        soundMuted={soundMuted}
        onToggleSound={handleToggleSound}
        onQuickLock={() => {
          playAccountingSound('lock');
          setLocked(true);
        }}
        cloudStatus={cloudStatus}
        unknownBarcode={unknownBarcode}
        onDismissUnknownBarcode={() => setUnknownBarcode('')}
        onRegisterUnknownBarcode={() => {
          const code = unknownBarcode;
          setUnknownBarcode('');
          setProductModalState({ open: true, editing: null, initialBarcode: code });
        }}
      />

      {toast && (
        <div className="fixed bottom-5 left-5 z-50">
          <div
            className={`px-4 py-2.5 rounded-xl text-xs font-bold shadow-lg border ${
              toast.tone === 'warn'
                ? 'bg-rose-600 text-white border-rose-700'
                : 'bg-[#0B1026] text-white border-cyan-400/40'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4">
        {allowedTab === 'pos' && (
          <PosView
            state={state}
            userRole={staff.role}
            cart={cart}
            onAddProduct={handleAddToCart}
            onAddQuickService={handleAddQuickService}
            onOpenCustomItemModal={() => setCustomItemOpen(true)}
            onUpdateCartQty={handleUpdateCartQty}
            onUpdateCartPrice={handleUpdateCartPrice}
            onUpdateCartSerial={handleUpdateCartSerial}
            onClearCart={() => setCart([])}
            onNotify={notify}
            onCheckout={handleCheckout}
          />
        )}

        {allowedTab === 'dashboard' && staff.role === 'admin' && <DashboardView state={state} />}

        {allowedTab === 'repairs' && (
          <RepairsView
            state={state}
            userRole={staff.role}
            searchQuery={repairSearch}
            onSearchChange={setRepairSearch}
            onOpenNewRepair={() => setRepairModalState({ open: true, editing: null })}
            onEditRepair={(rep) => setRepairModalState({ open: true, editing: rep })}
            onUpdateStatus={handleUpdateRepairStatus}
            onCancelRepair={handleCancelRepair}
            onBillRepair={(rep) => setBillingRepair(rep)}
            onPrintTicket={(rep) => {
              const html = buildRepairTicketHtml(rep, state);
              triggerPrintWithSize(html, '80mm auto', '66mm');
            }}
            onPrintSticker={(rep) => {
              const wMm = state.receiptCfg.stickerW || 40;
              const hMm = state.receiptCfg.stickerH || 25;
              const html = buildZebraDeviceStickerHtml(rep, wMm, hMm);
              triggerPrintWithSize(html, `${wMm}mm ${hMm}mm`, `${wMm}mm`);
            }}
            onNotify={(msg) => notify(msg, 'warn')}
          />
        )}

        {allowedTab === 'inventory' && (
          <InventoryView
            state={state}
            userRole={staff.role}
            onOpenProductModal={(prodId) => {
              if (staff.role !== 'admin') return;
              const found = prodId
                ? state.products.find((p) => p.id === prodId) || null
                : null;
              setProductModalState({ open: true, editing: found, initialBarcode: '' });
            }}
            onOpenBarcodeLabel={(prod) => setLabelProduct(prod)}
            onDeleteProduct={(prod) => {
              if (staff.role === 'admin') setDeleteTarget(prod);
            }}
          />
        )}

        {allowedTab === 'invoices' && (
          <InvoicesView
            state={state}
            userRole={staff.role}
            onOpenInvoice={(inv) => setActiveInvoice(inv)}
            onRequestReturnInvoice={(inv) => {
              if (staff.role === 'admin') setReturnTargetInvoice(inv);
            }}
          />
        )}

        {allowedTab === 'finance' && (
          <FinanceView
            state={state}
            shifts={shifts}
            userRole={staff.role}
            onAddExpense={async (title, amount) => {
              const exp: Expense = {
                id: `E${Date.now()}`,
                title,
                amount,
                createdByUid: staff.uid,
                createdByName: staff.displayName,
                createdAt: Date.now(),
              };
              try {
                await addExpenseCloud(exp, staff);
                playAccountingSound('expense_added');
                notify('تم تسجيل المصروف');
              } catch (err) {
                reportError(err, 'تعذر تسجيل المصروف.');
              }
            }}
            onOpenDebtPayment={(debt) => setDebtPaymentTarget(debt)}
            onPrintZReport={(dateStr) => {
              const z = getDailyStats(state, dateStr);
              const html = buildZReportHtml(z, state);
              triggerPrintWithSize(html, '80mm auto', '66mm');
            }}
            onOpenShift={async (openingCashUsd) => {
              try {
                await openShiftCloud(openingCashUsd, staff);
                playAccountingSound('payment_ok');
                notify('تم فتح وردية الصندوق بنجاح');
              } catch (err) {
                reportError(err, 'تعذر فتح الوردية.');
              }
            }}
            onCloseShift={async (shift, closingCashUsd, expectedCashUsd, notes) => {
              try {
                await closeShiftCloud({ shift, closingCashUsd, expectedCashUsd, notes, staff });
                playAccountingSound('payment_ok');
                notify('تم إغلاق الوردية وتسجيل الجرد');
              } catch (err) {
                reportError(err, 'تعذر إغلاق الوردية.');
              }
            }}
          />
        )}

        {allowedTab === 'team' && staff.role === 'admin' && (
          <TeamAuditView
            currentUser={staff}
            staffUsers={staffUsers}
            teamInvites={teamInvites}
            auditLogs={auditLogs}
            primaryCurrency={state.settings.primaryCurrency}
            exchangeRate={state.settings.exchangeRate}
            onSaveInvite={async (params) => {
              try {
                await upsertTeamInviteCloud({ ...params, admin: staff });
                playAccountingSound('payment_ok');
                notify(`تم تفعيل دعوة الموظف ${params.displayName}`);
              } catch (err) {
                reportError(err, 'تعذر حفظ دعوة الموظف.');
              }
            }}
            onUpdateStaff={async (user, role, active) => {
              try {
                await updateStaffUserCloud({ user, role, active, admin: staff });
                playAccountingSound('payment_ok');
                notify(`تم تحديث صلاحية ${user.displayName}`);
              } catch (err) {
                reportError(err, 'تعذر تحديث صلاحية الموظف.');
              }
            }}
            onDeleteInvite={async (inviteId) => {
              try {
                await deleteTeamInviteCloud(inviteId, staff);
                playAccountingSound('return_void');
                notify('تم حذف الدعوة');
              } catch (err) {
                reportError(err, 'تعذر حذف الدعوة.');
              }
            }}
          />
        )}

        {allowedTab === 'settings' && staff.role === 'admin' && (
          <SettingsView
            state={state}
            staff={staff}
            cloudStatus={cloudStatus}
            onSaveReceiptCfg={(cfg) => {
              setState((prev) => ({ ...prev, receiptCfg: cfg }));
              handleSaveShopSettings(state.settings, cfg, 'تم حفظ إعدادات الفاتورة والطابعة');
            }}
            onPrintTestReceipt={handlePrintTestReceipt}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onRequestResetDemo={() => setResetConfirmOpen(true)}
          />
        )}
      </main>

      {/* Modals */}
      <CustomItemModal
        open={customItemOpen}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setCustomItemOpen(false)}
        onConfirm={(name, price, serial) => {
          setCart((prev) => [
            ...prev,
            { id: `SRV-${Date.now()}`, name, price, cost: 0, qty: 1, isService: true, serial },
          ]);
          playAccountingSound('cart_add');
        }}
      />

      <RepairModal
        open={repairModalState.open}
        editingRepair={repairModalState.editing}
        products={state.products}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        userRole={staff.role}
        onClose={() => setRepairModalState({ open: false, editing: null })}
        onSave={handleSaveRepair}
      />

      <RepairBillingModal
        repair={billingRepair}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setBillingRepair(null)}
        onConfirm={handleConfirmRepairBilling}
      />

      <ProductModal
        open={productModalState.open}
        editingProduct={productModalState.editing}
        initialBarcode={productModalState.initialBarcode}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setProductModalState({ open: false, editing: null, initialBarcode: '' })}
        onSave={handleSaveProduct}
      />

      <InvoiceModal
        invoice={activeInvoice}
        state={state}
        onClose={() => setActiveInvoice(null)}
        onPrintThermal={(inv) => printThermalInvoice(inv)}
      />

      <ReturnInvoiceModal
        invoice={returnTargetInvoice}
        onClose={() => setReturnTargetInvoice(null)}
        onConfirmReturn={async (inv, reason) => {
          try {
            await returnInvoiceCloud({
              invoice: inv,
              reason,
              products: state.products,
              debts: state.debts,
              staff,
            });
            playAccountingSound('return_void');
            notify(`تم إرجاع الفاتورة ${inv.id} وإعادة القطع للمستودع`);
          } catch (err) {
            reportError(err, 'تعذر عمل مرتجع للفاتورة.');
          }
        }}
      />

      <DebtPaymentModal
        debt={debtPaymentTarget}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setDebtPaymentTarget(null)}
        onConfirmPayment={async (debt, paymentUsd, note) => {
          try {
            await recordDebtPaymentCloud({ debt, paymentUsd, note, staff });
            playAccountingSound('payment_ok');
            notify(`تم تسجيل دفعة على ذمة ${debt.name}`);
          } catch (err) {
            reportError(err, 'تعذر تسجيل الدفعة.');
          }
        }}
      />

      <BarcodeLabelModal
        product={labelProduct}
        defaultW={state.receiptCfg.stickerW}
        defaultH={state.receiptCfg.stickerH}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setLabelProduct(null)}
        onPrintStickers={({ product, wMm, hMm, copies, showPrice, showShop }) => {
          if (staff.role === 'admin') {
            const nextCfg = { ...state.receiptCfg, stickerW: wMm, stickerH: hMm };
            setState((prev) => ({ ...prev, receiptCfg: nextCfg }));
            saveShopConfigCloud(state.settings, nextCfg, staff.uid, staff).catch(() => {});
          }
          const html = buildZebraStickersHtml(
            product,
            wMm,
            hMm,
            copies,
            showPrice,
            showShop,
            state.settings.exchangeRate,
            state.settings.primaryCurrency
          );
          triggerPrintWithSize(html, `${wMm}mm ${hMm}mm`, `${wMm}mm`);
        }}
      />

      <ConfirmModal
        open={!!deleteTarget}
        title="حذف صنف من المستودع"
        message={`هل تريد حذف "${deleteTarget?.name || ''}" من المستودع نهائياً؟`}
        confirmLabel="نعم، حذف"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              await deleteProductCloud(deleteTarget, staff);
              playAccountingSound('return_void');
              notify('تم حذف الصنف من المستودع');
            } catch (err) {
              reportError(err, 'تعذر حذف الصنف.');
            }
          }
          setDeleteTarget(null);
        }}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        title="تصفير البيانات وبدء العمل الفعلي"
        message="سيتم مسح جميع الفواتير، أجهزة الصيانة، المصاريف، والديون التجريبية من السحابة. اختر هل تريد الإبقاء على أصناف المستودع الحالية أم مسح كل شيء."
        confirmLabel="مسح كل شيء بالكامل"
        secondaryLabel="إبقاء أصناف المستودع وتصفير المبيعات فقط"
        onCancel={() => setResetConfirmOpen(false)}
        onSecondary={async () => {
          setResetConfirmOpen(false);
          try {
            await clearStoreCloud({ keepProducts: true, state, admin: staff });
            playAccountingSound('return_void');
            notify('تم تصفير الفواتير والصيانة والمالية مع الإبقاء على المستودع');
          } catch (err) {
            reportError(err, 'تعذر تصفير البيانات.');
          }
        }}
        onConfirm={async () => {
          setResetConfirmOpen(false);
          try {
            await clearStoreCloud({ keepProducts: false, state, admin: staff });
            playAccountingSound('return_void');
            notify('تم تصفير جميع البيانات بنجاح! النظام جاهز للعمل الفعلي');
          } catch (err) {
            reportError(err, 'تعذر تصفير البيانات.');
          }
        }}
      />
    </div>
  );
}
