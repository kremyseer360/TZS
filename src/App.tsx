import { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { AuthGate } from './components/AuthGate';
import { Header } from './components/Header';
import { OfflineIndicator } from './components/OfflineIndicator';
import { BarcodeLabelModal } from './components/modals/BarcodeLabelModal';
import { BatchBarcodePrintModal } from './components/modals/BatchBarcodePrintModal';
import { ConfirmModal } from './components/modals/ConfirmModal';
import { CustomItemModal } from './components/modals/CustomItemModal';
import { DebtPaymentModal } from './components/modals/DebtPaymentModal';
import { InvoiceModal } from './components/modals/InvoiceModal';
import { ProductModal } from './components/modals/ProductModal';
import { PurchaseModal } from './components/modals/PurchaseModal';
import { QuickStockAuditModal } from './components/modals/QuickStockAuditModal';
import { RepairBillingModal } from './components/modals/RepairBillingModal';
import { RepairModal } from './components/modals/RepairModal';
import { ReturnInvoiceModal } from './components/modals/ReturnInvoiceModal';
import { ShiftModal } from './components/modals/ShiftModal';
import { SupplierModal } from './components/modals/SupplierModal';
import { SupplierPaymentModal } from './components/modals/SupplierPaymentModal';
import { CustomersView } from './components/views/CustomersView';
import { DashboardView } from './components/views/DashboardView';
import { FinanceView } from './components/views/FinanceView';
import { InventoryView } from './components/views/InventoryView';
import { InvoicesView } from './components/views/InvoicesView';
import { PosView } from './components/views/PosView';
import { PurchasesView } from './components/views/PurchasesView';
import { RepairsView } from './components/views/RepairsView';
import { SettingsView } from './components/views/SettingsView';
import { TeamAuditView } from './components/views/TeamAuditView';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  AuditLogEntry,
  CartItem,
  CurrencyCode,
  CustomerProfile,
  Debt,
  Expense,
  Invoice,
  InvoiceCurrencyMode,
  Product,
  PurchaseItem,
  PurchaseOrder,
  ReceiptConfig,
  RepairOrder,
  RepairStatus,
  ShiftRecord,
  StaffRole,
  StaffUser,
  StickerPriceMode,
  StoreState,
  Supplier,
  TabId,
  TeamInvite,
} from './types';
import { triggerAutoBackupIfDue } from './utils/autoBackup';
import {
  addExpenseCloud,
  batchAdjustStockCloud,
  billRepairCloud,
  cancelPurchaseCloud,
  checkAdminBootstrapOpen,
  checkoutSaleCloud,
  clearStoreCloud,
  closeShiftCloud,
  createPurchaseCloud,
  createRepairCloud,
  createStaffUserWithPasswordCloud,
  deleteCustomerCloud,
  deleteDebtCloud,
  deleteExpenseCloud,
  deleteProductCloud,
  deleteRepairCloud,
  deleteSupplierCloud,
  deleteTeamInviteCloud,
  ensureStaffProfile,
  fetchAdminTeamAndAuditCloud,
  loginWithUsernamePassword,
  migrateLocalStoreToFirestore,
  openShiftCloud,
  recordDebtPaymentCloud,
  recordPurchasePaymentCloud,
  registerInitialAdminCloud,
  restoreBackupCloud,
  returnInvoiceCloud,
  saveShopConfigCloud,
  updateExpenseCloud,
  updateRepairCloud,
  updateShopPreferencesCloud,
  updateStaffUserCloud,
  upsertCustomerCloud,
  upsertProductCloud,
  upsertSupplierCloud,
  verifyLiveCloudSync,
  type CloudSyncReport,
} from './utils/cloudSync';
import {
  getDailyStats,
  isRepairAlreadyBilled,
  nextSequentialId,
  normalizeBarcode,
  toLocalDateStr,
} from './utils/helpers';
import { isDesktopExeApp } from './utils/printerBridge';
import {
  smartPrintBatchStickers,
  smartPrintDeviceSticker,
  smartPrintProductStickers,
  smartPrintReceipt,
  smartPrintRepairTicket,
  smartPrintZReport,
  type SmartPrintResult,
} from './utils/printEngine';
import { isSoundMuted, playAccountingSound, setSoundMuted } from './utils/soundEngine';
import { defaultReceiptCfg, loadStoreState, saveStoreState } from './utils/storage';

const TAB_ROLES: Record<TabId, StaffRole[]> = {
  pos: ['admin', 'cashier'],
  dashboard: ['admin'],
  repairs: ['admin', 'cashier', 'technician'],
  inventory: ['admin', 'cashier', 'technician'],
  invoices: ['admin', 'cashier'],
  customers: ['admin', 'cashier'],
  purchases: ['admin'],
  finance: ['admin', 'cashier'],
  team: ['admin'],
  settings: ['admin'],
};

interface AdminUndoEntry {
  label: string;
  undo: () => Promise<void>;
  redo: (() => Promise<void>) | null;
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [bootstrapOpen, setBootstrapOpen] = useState(false);
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [locked, setLocked] = useState(false);
  const [authError, setAuthError] = useState('');
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [state, setState] = useState<StoreState>(() => loadStoreState());
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [shiftsLoaded, setShiftsLoaded] = useState(false);
  const [ledgerLoaded, setLedgerLoaded] = useState({
    invoices: false,
    expenses: false,
    debts: false,
    repairs: false,
  });
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [teamInvites, setTeamInvites] = useState<TeamInvite[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingTeamAudit, setLoadingTeamAudit] = useState(false);

  const [activeTab, setActiveTab] = useState<TabId>('pos');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartHistory, setCartHistory] = useState<CartItem[][]>([]);
  const [cartFuture, setCartFuture] = useState<CartItem[][]>([]);
  const [adminHistory, setAdminHistory] = useState<AdminUndoEntry[]>([]);
  const [adminFuture, setAdminFuture] = useState<AdminUndoEntry[]>([]);

  const [repairSearch, setRepairSearch] = useState('');
  const [unknownBarcode, setUnknownBarcode] = useState('');
  const [cloudStatus, setCloudStatus] = useState('جاري الاتصال...');
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [syncReport, setSyncReport] = useState<CloudSyncReport | null>(null);
  const [checkingSync, setCheckingSync] = useState(false);
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);

  // Modal States
  const [shiftModalState, setShiftModalState] = useState<{
    open: boolean;
    mode: 'open' | 'close';
  }>({ open: false, mode: 'open' });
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
  const [quickAuditOpen, setQuickAuditOpen] = useState(false);
  const [batchPrintIds, setBatchPrintIds] = useState<string[] | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleteExpenseTarget, setDeleteExpenseTarget] = useState<Expense | null>(null);
  const [deleteDebtTarget, setDeleteDebtTarget] = useState<Debt | null>(null);
  const [deleteRepairTarget, setDeleteRepairTarget] = useState<RepairOrder | null>(null);
  const [supplierModalState, setSupplierModalState] = useState<{
    open: boolean;
    editing: Supplier | null;
  }>({ open: false, editing: null });
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [purchasePaymentTarget, setPurchasePaymentTarget] = useState<PurchaseOrder | null>(null);
  const [deleteSupplierTarget, setDeleteSupplierTarget] = useState<Supplier | null>(null);
  const [cancelPurchaseTarget, setCancelPurchaseTarget] = useState<PurchaseOrder | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const autoClosingShiftIdRef = useRef<string | null>(null);
  const undoBusyRef = useRef(false);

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

  const handlePrintFeedback = useCallback(
    (res: SmartPrintResult) => {
      if (res.route === 'bridge') {
        notify(`تمت الطباعة صامتاً على ${res.printer}`);
      } else if (res.route === 'browser-fallback') {
        notify(
          isDesktopExeApp()
            ? `تعذّرت الطباعة الصامتة (${res.error || 'تحقق من الطابعة'}) — تم الفتح بنافذة الطباعة`
            : 'جسر الطباعة المحلي غير متصل — تم التحويل لطباعة المتصفح',
          'warn'
        );
      }
    },
    [notify]
  );

  // Firebase Auth listener + bootstrap status + profile provisioning + 1-time migration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setFirebaseEmail(null);
        setStaff(null);
        setLocked(false);
        setShifts([]);
        setShiftsLoaded(false);
        setLedgerLoaded({ invoices: false, expenses: false, debts: false, repairs: false });
        setCart([]);
        setCartHistory([]);
        setCartFuture([]);
        setAdminHistory([]);
        setAdminFuture([]);
        autoClosingShiftIdRef.current = null;
        setStaffUsers([]);
        setTeamInvites([]);
        setAuditLogs([]);
        checkAdminBootstrapOpen().then((open) => setBootstrapOpen(open));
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
            try {
              const localSnapshot = loadStoreState();
              const migrated = await migrateLocalStoreToFirestore(localSnapshot, profile);
              if (migrated) {
                notify('تم ترحيل بيانات المتصفح المحلية إلى السحابة تلقائياً');
              }
            } catch (migErr) {
              console.warn('Non-fatal migration issue:', migErr);
            }
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('client is offline') || msg.includes('unavailable')) {
          setAuthError('تعذّر الوصول إلى قاعدة البيانات السحابية حالياً. تحقق من اتصال الإنترنت أو VPN ثم حدّث الصفحة.');
        } else {
          setFatalError(err instanceof Error ? err : new Error(msg));
        }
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

    const handleSnapError = (err: unknown, path: string, op: OperationType = OperationType.LIST) => {
      try {
        handleFirestoreError(err, op, path);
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
          setCloudStatus('متزامن سحابياً');
          setLastSyncAt(Date.now());
        },
        (err) => handleSnapError(err, 'shopConfig/main', OperationType.GET)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'products'), limit(1500)),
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
          setLastSyncAt(Date.now());
        },
        (err) => handleSnapError(err, 'products')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'repairs'), orderBy('createdAtMs', 'desc'), limit(200)),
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
                priceDisplayMode: (x.priceDisplayMode as StickerPriceMode) || 'both',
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
          setLedgerLoaded((prev) => (prev.repairs ? prev : { ...prev, repairs: true }));
        },
        (err) => handleSnapError(err, 'repairs')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'invoices'), orderBy('createdAtMs', 'desc'), limit(200)),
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
          setLedgerLoaded((prev) => (prev.invoices ? prev : { ...prev, invoices: true }));
        },
        (err) => handleSnapError(err, 'invoices')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'expenses'), orderBy('createdAtMs', 'desc'), limit(150)),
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
          setLedgerLoaded((prev) => (prev.expenses ? prev : { ...prev, expenses: true }));
        },
        (err) => handleSnapError(err, 'expenses')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'debts'), orderBy('createdAtMs', 'desc'), limit(200)),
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
          setLedgerLoaded((prev) => (prev.debts ? prev : { ...prev, debts: true }));
        },
        (err) => handleSnapError(err, 'debts')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'shifts'), orderBy('openedAtMs', 'desc'), limit(15)),
        (snap) => {
          const list: ShiftRecord[] = snap.docs
            .map((d) => d.data() as ShiftRecord)
            .sort((a, b) => (b.openedAtMs || 0) - (a.openedAtMs || 0));
          setShifts(list);
          setShiftsLoaded(true);
        },
        (err) => handleSnapError(err, 'shifts')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'customers'), limit(500)),
        (snap) => {
          const list: CustomerProfile[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: x.id || d.id,
                name: x.name || '',
                phone: x.phone || '',
                notes: x.notes || '',
                vip: Boolean(x.vip),
                updatedByUid: x.updatedByUid || '',
                createdAt: Number(x.createdAtMs) || Date.now(),
                updatedAt: Number(x.updatedAtMs) || Date.now(),
              };
            })
            .sort((a, b) => b.updatedAt - a.updatedAt);
          setState((prev) => ({ ...prev, customers: list }));
        },
        (err) => handleSnapError(err, 'customers')
      )
    );

    if (staff.role === 'admin') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'suppliers'), limit(300)),
          (snap) => {
            const list: Supplier[] = snap.docs
              .map((d) => {
                const x = d.data();
                return {
                  id: x.id || d.id,
                  name: x.name || '',
                  phone: x.phone || '',
                  company: x.company || '',
                  address: x.address || '',
                  notes: x.notes || '',
                  createdByUid: x.createdByUid || '',
                  createdAt: Number(x.createdAtMs) || Date.now(),
                };
              })
              .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
            setState((prev) => ({ ...prev, suppliers: list }));
          },
          (err) => handleSnapError(err, 'suppliers')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'purchases'), orderBy('createdAtMs', 'desc'), limit(200)),
          (snap) => {
            const list: PurchaseOrder[] = snap.docs
              .map((d) => {
                const x = d.data();
                return {
                  id: x.id || d.id,
                  supplierId: x.supplierId || '',
                  supplierName: x.supplierName || '',
                  supplierPhone: x.supplierPhone || '',
                  invoiceNumber: x.invoiceNumber || '',
                  items: Array.isArray(x.items) ? x.items : [],
                  totalUsd: Number(x.totalUsd) || 0,
                  paidUsd: Number(x.paidUsd) || 0,
                  paymentMethod: x.paymentMethod || 'كاش',
                  payments: Array.isArray(x.payments) ? x.payments : [],
                  deductFromDrawer: Boolean(x.deductFromDrawer),
                  notes: x.notes || '',
                  status: x.status === 'cancelled' ? ('cancelled' as const) : ('active' as const),
                  createdByUid: x.createdByUid || '',
                  createdByName: x.createdByName || '',
                  createdAt: Number(x.createdAtMs) || Date.now(),
                };
              })
              .sort((a, b) => b.createdAt - a.createdAt);
            setState((prev) => ({ ...prev, purchases: list }));
          },
          (err) => handleSnapError(err, 'purchases')
        )
      );
    }

    return () => {
      setShiftsLoaded(false);
      setLedgerLoaded({ invoices: false, expenses: false, debts: false, repairs: false });
      unsubs.forEach((u) => u());
    };
  }, [staff?.uid, staff?.active, staff?.role]);

  const refreshTeamAndAudit = useCallback(async () => {
    if (!staff || !staff.active || staff.role !== 'admin') return;
    setLoadingTeamAudit(true);
    try {
      const { users, invites, auditLogs: logs } = await fetchAdminTeamAndAuditCloud();
      setStaffUsers(users);
      setTeamInvites(invites);
      setAuditLogs(logs);
    } catch (err) {
      reportError(err, 'تعذر تحميل قائمة الفريق وسجل العمليات.');
    } finally {
      setLoadingTeamAudit(false);
    }
  }, [staff, reportError]);

  useEffect(() => {
    if (staff?.active && staff.role === 'admin' && activeTab === 'team') {
      void refreshTeamAndAudit();
    }
  }, [staff?.uid, staff?.active, staff?.role, activeTab, refreshTeamAndAudit]);

  // Keep local mirror synced for instant backup/offline fallback
  useEffect(() => {
    if (staff && staff.active) {
      saveStoreState(state);
    }
  }, [state, staff]);

  const activeShift = shifts.find((s) => s.status === 'open') || null;
  const allLedgerLoaded =
    shiftsLoaded &&
    ledgerLoaded.invoices &&
    ledgerLoaded.expenses &&
    ledgerLoaded.debts &&
    ledgerLoaded.repairs;

  const pushAdminUndo = useCallback((entry: AdminUndoEntry) => {
    setAdminHistory((prev) => [...prev.slice(-24), entry]);
    setAdminFuture([]);
  }, []);

  const commitCartChange = useCallback(
    (nextCart: CartItem[]) => {
      setCartHistory((h) => [...h.slice(-29), cart]);
      setCartFuture([]);
      setCart(nextCart);
    },
    [cart]
  );

  const handleOpenShift = useCallback(
    async (openingCashUsd: number) => {
      if (!staff || staff.role === 'technician') return;
      try {
        await openShiftCloud(openingCashUsd, staff);
        setShiftModalState({ open: false, mode: 'open' });
        playAccountingSound('payment_ok');
        notify('تم فتح وردية الصندوق بنجاح — يمكنك البدء بالعمل الآن');
      } catch (err) {
        reportError(err, 'تعذر فتح الوردية.');
      }
    },
    [staff, notify, reportError]
  );

  const handleConfirmCloseShift = useCallback(
    async (params: {
      shift: ShiftRecord;
      closingCashUsd: number;
      expectedCashUsd: number;
      notes: string;
      printZReport: boolean;
      logoutAfter: boolean;
    }) => {
      if (!staff || staff.role === 'technician') return;
      const { shift, closingCashUsd, expectedCashUsd, notes, printZReport, logoutAfter } = params;
      try {
        await closeShiftCloud({ shift, closingCashUsd, expectedCashUsd, notes, staff });
        setShiftModalState({ open: false, mode: 'close' });
        void triggerAutoBackupIfDue(state, true);
        if (printZReport) {
          const z = getDailyStats(state, toLocalDateStr(shift.openedAtMs || Date.now()));
          void smartPrintZReport(z, state).then(handlePrintFeedback);
        }
        playAccountingSound('lock');
        notify(
          logoutAfter
            ? 'تم إغلاق الوردية وحفظ جميع الحركات — جاري تسجيل الخروج...'
            : 'تم إغلاق الوردية وحفظ جميع الحركات بنجاح'
        );
        if (logoutAfter) {
          setLocked(false);
          setCart([]);
          setCartHistory([]);
          setCartFuture([]);
          setAdminHistory([]);
          setAdminFuture([]);
          await signOut(auth);
        }
      } catch (err) {
        reportError(err, 'تعذر إغلاق الوردية.');
      }
    },
    [staff, state, notify, reportError, handlePrintFeedback]
  );

  // Auto-close shift after midnight (12:00 AM) with full movement calculation & logout
  useEffect(() => {
    if (!staff || !staff.active || staff.role === 'technician') return;
    if (!allLedgerLoaded || !activeShift) return;

    const checkMidnightAutoClose = async () => {
      if (!activeShift || autoClosingShiftIdRef.current === activeShift.id) return;
      const shiftDateStr = toLocalDateStr(activeShift.openedAtMs || Date.now());
      const todayStr = toLocalDateStr(Date.now());
      if (shiftDateStr === todayStr) return;

      autoClosingShiftIdRef.current = activeShift.id;
      const dayStats = getDailyStats(state, shiftDateStr);
      const expectedCashUsd = Math.max(0, activeShift.openingCashUsd + dayStats.netDrawerCash);
      try {
        await closeShiftCloud({
          shift: activeShift,
          closingCashUsd: expectedCashUsd,
          expectedCashUsd,
          notes: 'إغلاق تلقائي بعد الساعة 12:00 ليلاً — تم حفظ جميع الحركات',
          staff,
        });
        playAccountingSound('lock');
        notify('تم تجاوز الساعة 12:00 ليلاً — تم إغلاق الوردية تلقائياً وحفظ الحركات وتسجيل الخروج', 'warn');
        setShiftModalState({ open: false, mode: 'close' });
        setLocked(false);
        setCart([]);
        setCartHistory([]);
        setCartFuture([]);
        setAdminHistory([]);
        setAdminFuture([]);
        window.setTimeout(() => {
          void signOut(auth);
        }, 900);
      } catch (err) {
        autoClosingShiftIdRef.current = null;
        reportError(err, 'تعذر الإغلاق التلقائي للوردية بعد منتصف الليل.');
      }
    };

    void checkMidnightAutoClose();
    const timer = window.setInterval(() => {
      void checkMidnightAutoClose();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [staff, allLedgerLoaded, activeShift, state, notify, reportError]);

  // Scheduled auto-backup check (IndexedDB + Electron EXE disk backups folder)
  useEffect(() => {
    if (!staff || !staff.active || staff.role !== 'admin' || !allLedgerLoaded) return;
    void triggerAutoBackupIfDue(state, false);
    const timer = window.setInterval(() => {
      void triggerAutoBackupIfDue(state, false);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [staff?.uid, staff?.active, staff?.role, allLedgerLoaded, state]);

  const isAdmin = staff?.role === 'admin';
  const canUndoCart = activeTab === 'pos' && cartHistory.length > 0;
  const canUndoAdmin = Boolean(isAdmin && adminHistory.length > 0);
  const canUndo = canUndoCart || canUndoAdmin;
  const undoLabel = canUndoCart
    ? 'تعديل السلة'
    : canUndoAdmin
    ? adminHistory[adminHistory.length - 1].label
    : '';

  const canRedoCart = activeTab === 'pos' && cartFuture.length > 0;
  const canRedoAdmin = Boolean(isAdmin && adminFuture.length > 0);
  const canRedo = canRedoCart || canRedoAdmin;
  const redoLabel = canRedoCart
    ? 'تعديل السلة'
    : canRedoAdmin
    ? adminFuture[adminFuture.length - 1].label
    : '';

  const handleUndo = useCallback(async () => {
    if (!staff || !staff.active || locked || undoBusyRef.current) return;
    if (activeTab === 'pos' && cartHistory.length > 0) {
      const prevCart = cartHistory[cartHistory.length - 1];
      setCartHistory((h) => h.slice(0, -1));
      setCartFuture((f) => [...f.slice(-29), cart]);
      setCart(prevCart);
      playAccountingSound('return_void');
      notify('تم التراجع عن آخر تعديل في السلة (Ctrl+Z)');
      return;
    }
    if (staff.role === 'admin' && adminHistory.length > 0) {
      const entry = adminHistory[adminHistory.length - 1];
      undoBusyRef.current = true;
      try {
        await entry.undo();
        setAdminHistory((h) => h.slice(0, -1));
        if (entry.redo) {
          setAdminFuture((f) => [...f.slice(-24), entry]);
        }
        playAccountingSound('return_void');
        notify(`تم التراجع: ${entry.label}`);
      } catch (err) {
        reportError(err, `تعذر التراجع عن: ${entry.label}`);
      } finally {
        undoBusyRef.current = false;
      }
    }
  }, [staff, locked, activeTab, cartHistory, cart, adminHistory, notify, reportError]);

  const handleRedo = useCallback(async () => {
    if (!staff || !staff.active || locked || undoBusyRef.current) return;
    if (activeTab === 'pos' && cartFuture.length > 0) {
      const nextCart = cartFuture[cartFuture.length - 1];
      setCartFuture((f) => f.slice(0, -1));
      setCartHistory((h) => [...h.slice(-29), cart]);
      setCart(nextCart);
      playAccountingSound('cart_add');
      notify('تمت إعادة تعديل السلة (Ctrl+Y)');
      return;
    }
    if (staff.role === 'admin' && adminFuture.length > 0) {
      const entry = adminFuture[adminFuture.length - 1];
      if (!entry.redo) return;
      undoBusyRef.current = true;
      try {
        await entry.redo();
        setAdminFuture((f) => f.slice(0, -1));
        setAdminHistory((h) => [...h.slice(-24), entry]);
        playAccountingSound('payment_ok');
        notify(`تمت الإعادة: ${entry.label}`);
      } catch (err) {
        reportError(err, `تعذر إعادة: ${entry.label}`);
      } finally {
        undoBusyRef.current = false;
      }
    }
  }, [staff, locked, activeTab, cartFuture, cart, adminFuture, notify, reportError]);

  // Global keyboard shortcuts (F2 = focus barcode, F4 = toggle privacy, F9 = checkout, Ctrl+Z / Ctrl+Y = Undo / Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!staff || !staff.active || locked) return;
      if (e.key === 'F2') {
        e.preventDefault();
        barcodeInputRef.current?.focus();
        barcodeInputRef.current?.select();
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          settings: { ...prev.settings, privacy: !prev.settings.privacy },
        }));
        return;
      }
      if (e.key === 'F9' && activeTab === 'pos') {
        e.preventDefault();
        document.getElementById('posCheckoutBtn')?.click();
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        const isTextInput =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          Boolean(target?.isContentEditable);
        if (isTextInput) return;

        if (e.code === 'KeyZ' && !e.shiftKey) {
          if (canUndo) {
            e.preventDefault();
            void handleUndo();
          }
        } else if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) {
          if (canRedo) {
            e.preventDefault();
            void handleRedo();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [staff, locked, activeTab, canUndo, canRedo, handleUndo, handleRedo]);

  const translateFirebaseAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('operation-not-allowed')) {
      return 'يرجى تفعيل خيار Email/Password داخل Firebase Console (Authentication → Sign-in method) أولاً.';
    }
    if (
      msg.includes('invalid-credential') ||
      msg.includes('wrong-password') ||
      msg.includes('user-not-found')
    ) {
      return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
    }
    if (msg.includes('email-already-in-use')) {
      return 'اسم المستخدم مسجل مسبقاً، اختر اسماً آخر.';
    }
    if (msg.includes('too-many-requests')) {
      return 'تم حظر المحاولات مؤقتاً لكثرة الإدخال الخاطئ. انتظر دقيقة وحاول مجدداً.';
    }
    if (msg.includes('network-request-failed')) {
      return 'تحقق من اتصال الإنترنت ثم أعد المحاولة.';
    }
    if (err instanceof Error && err.message && !err.message.includes('Firebase:')) {
      return err.message;
    }
    return 'تعذّر إتمام تسجيل الدخول. تأكد من البيانات أو تفعيل Email/Password في Firebase.';
  };

  const handleUsernameLogin = async (username: string, password: string) => {
    setAuthError('');
    try {
      await loginWithUsernamePassword(username, password);
    } catch (err) {
      const friendly = translateFirebaseAuthError(err);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const handleClaimInitialAdmin = async (params: {
    displayName: string;
    username: string;
    password: string;
  }) => {
    setAuthError('');
    try {
      await registerInitialAdminCloud(params);
      setBootstrapOpen(false);
    } catch (err) {
      const friendly = translateFirebaseAuthError(err);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const handleVerifyCloudSync = async () => {
    setCheckingSync(true);
    try {
      const report = await verifyLiveCloudSync();
      setSyncReport(report);
      if (report.ok) {
        setLastSyncAt(report.checkedAt);
        setCloudStatus('متزامن سحابياً');
        playAccountingSound('payment_ok');
        notify(`تم التحقق من السحابة بنجاح (${report.latencyMs}ms)`);
      } else {
        setCloudStatus('تعذّر الاتصال');
        playAccountingSound('scan_error');
        notify('تعذّر التحقق من السحابة حالياً', 'warn');
      }
    } finally {
      setCheckingSync(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) return;
      setAuthError('تعذّر إتمام تسجيل الدخول عبر Google. تأكد من السماح بالنوافذ المنبثقة وإضافة الدومين في Firebase.');
    }
  };

  const handleLogout = async () => {
    playAccountingSound('lock');
    setLocked(false);
    setCart([]);
    setCartHistory([]);
    setCartFuture([]);
    setAdminHistory([]);
    setAdminFuture([]);
    setShiftModalState({ open: false, mode: 'open' });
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

      const existing = cart.find((c) => c.id === prodId);
      if (existing && existing.qty >= prod.stock) {
        notify('الكمية المطلوبة تتجاوز المتوفر في المستودع.', 'warn');
        playAccountingSound('scan_error');
        return;
      }
      const nextCart = existing
        ? cart.map((c) => (c.id === prodId ? { ...c, qty: c.qty + 1 } : c))
        : [
            ...cart,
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
      commitCartChange(nextCart);
      playAccountingSound('cart_add');
    },
    [state.products, staff, cart, commitCartChange, notify]
  );

  const handleBarcodeScan = useCallback(
    (rawInput: string) => {
      const code = normalizeBarcode(rawInput);
      if (!code || !staff) return;
      const codeNoDash = code.replace(/-/g, '');
      const matchesCode = (candidate?: string) => {
        if (!candidate) return false;
        const norm = normalizeBarcode(candidate);
        return norm === code || norm.replace(/-/g, '') === codeNoDash;
      };
      setUnknownBarcode('');

      const prod = state.products.find((p) => matchesCode(p.barcode));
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
        (i) => matchesCode(i.id) || i.items.some((it) => Boolean(it.serial) && matchesCode(it.serial))
      );
      if (inv) {
        playAccountingSound('scan_ok');
        if (staff.role !== 'technician') {
          setActiveInvoice(inv);
        } else {
          notify(`تم العثور على الفاتورة ${inv.id} — عرض تفاصيل الفواتير متاح للكاشير والمدير.`);
        }
        return;
      }

      const rep = state.repairs.find((r) => matchesCode(r.id) || matchesCode(r.imei));
      if (rep) {
        playAccountingSound('scan_ok');
        setActiveTab('repairs');
        setRepairSearch(rep.id);
        return;
      }

      playAccountingSound('scan_error');
      setUnknownBarcode(code);
    },
    [state.products, state.invoices, state.repairs, staff, handleAddToCart, notify]
  );

  const handleAddQuickService = (name: string, price: number) => {
    const srvId = `SRV-${name}`;
    const existing = cart.find((c) => c.id === srvId);
    const nextCart = existing
      ? cart.map((c) => (c.id === srvId ? { ...c, qty: c.qty + 1 } : c))
      : [...cart, { id: srvId, name, price, cost: 0, qty: 1, isService: true, serial: '' }];
    commitCartChange(nextCart);
    playAccountingSound('cart_add');
  };

  const handleUpdateCartQty = (idx: number, delta: number) => {
    const item = cart[idx];
    if (!item) return;
    const nextQty = item.qty + delta;
    if (nextQty <= 0) {
      commitCartChange(cart.filter((_, i) => i !== idx));
      return;
    }
    if (!item.isService) {
      const prod = state.products.find((p) => p.id === item.id);
      if (prod && nextQty > prod.stock) {
        notify('الكمية المطلوبة تتجاوز المتوفر في المستودع.', 'warn');
        playAccountingSound('scan_error');
        return;
      }
    }
    commitCartChange(cart.map((c, i) => (i === idx ? { ...c, qty: nextQty } : c)));
  };

  const handleUpdateCartPrice = (idx: number, newUnitPriceUsd: number) => {
    if (staff?.role !== 'admin') return;
    commitCartChange(cart.map((c, i) => (i === idx ? { ...c, price: newUnitPriceUsd } : c)));
  };

  const handleUpdateCartSerial = (idx: number, serial: string) => {
    commitCartChange(cart.map((c, i) => (i === idx ? { ...c, serial: serial.trim() } : c)));
  };

  const printThermalInvoice = useCallback(
    async (inv: Invoice, customState?: StoreState) => {
      const targetState = customState || state;
      const res = await smartPrintReceipt(inv, targetState);
      handlePrintFeedback(res);
    },
    [state, handlePrintFeedback]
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
    if (!activeShift) {
      setShiftModalState({ open: true, mode: 'open' });
      notify('يرجى فتح وردية الصندوق أولاً قبل إصدار الفاتورة.', 'warn');
      playAccountingSound('scan_error');
      return;
    }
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
      setCartHistory([]);
      setCartFuture([]);
      setActiveInvoice(newInv);
      notify(`تم إصدار الفاتورة ${invId} بنجاح`);

      if (staff.role === 'admin') {
        const snapshotProducts = state.products;
        const snapshotDebts = debtObj ? [...state.debts, debtObj] : state.debts;
        pushAdminUndo({
          label: `إصدار فاتورة ${invId}`,
          undo: async () => {
            await returnInvoiceCloud({
              invoice: newInv,
              reason: 'تراجع سريع من المدير (Ctrl+Z)',
              products: snapshotProducts,
              debts: snapshotDebts,
              staff,
            });
          },
          redo: null,
        });
      }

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
    if (!activeShift) {
      setBillingRepair(null);
      setShiftModalState({ open: true, mode: 'open' });
      notify('يرجى فتح وردية الصندوق أولاً قبل تسليم وفوترة الصيانة.', 'warn');
      playAccountingSound('scan_error');
      return;
    }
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
    priceDisplayMode: StickerPriceMode;
    printSticker?: boolean;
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
        priceDisplayMode: data.priceDisplayMode,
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
        if (staff.role === 'admin') {
          const snapProducts = state.products;
          pushAdminUndo({
            label: `تعديل صيانة ${prevRepair.id}`,
            undo: async () => {
              await updateRepairCloud({
                prevRepair: nextRepair,
                nextRepair: prevRepair,
                products: snapProducts,
                staff,
                actionSummary: `تراجع عن تعديل صيانة ${prevRepair.id}`,
              });
            },
            redo: async () => {
              await updateRepairCloud({
                prevRepair,
                nextRepair,
                products: snapProducts,
                staff,
                actionSummary: `إعادة تعديل صيانة ${prevRepair.id}`,
              });
            },
          });
        }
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
      priceDisplayMode: data.priceDisplayMode,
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
      void smartPrintRepairTicket(repObj, state).then(handlePrintFeedback);
      if (data.printSticker) {
        const wMm = state.receiptCfg.stickerW || 40;
        const hMm = state.receiptCfg.stickerH || 25;
        setTimeout(() => {
          void smartPrintDeviceSticker(repObj, wMm, hMm, state.receiptCfg).then(handlePrintFeedback);
        }, 220);
      }
    } catch (err) {
      reportError(err, 'تعذر حفظ بطاقة استلام الصيانة.');
    }
  };

  const handleUpdateRepairStatus = async (rep: RepairOrder, nextStatus: RepairStatus) => {
    if (!staff) return;
    if (rep.status === nextStatus) return;
    const nextRepair: RepairOrder = { ...rep, status: nextStatus };
    try {
      await updateRepairCloud({
        prevRepair: rep,
        nextRepair,
        products: state.products,
        staff,
        actionSummary: `تغيير حالة الصيانة ${rep.id} إلى "${nextStatus}"`,
      });
      if (staff.role === 'admin') {
        const snapProducts = state.products;
        pushAdminUndo({
          label: `حالة صيانة ${rep.id} → ${nextStatus}`,
          undo: async () => {
            await updateRepairCloud({
              prevRepair: nextRepair,
              nextRepair: rep,
              products: snapProducts,
              staff,
              actionSummary: `تراجع عن تغيير حالة الصيانة ${rep.id}`,
            });
          },
          redo: async () => {
            await updateRepairCloud({
              prevRepair: rep,
              nextRepair,
              products: snapProducts,
              staff,
              actionSummary: `إعادة تغيير حالة الصيانة ${rep.id}`,
            });
          },
        });
      }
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
    const cancelledRepair: RepairOrder = { ...rep, status: 'ملغي' };
    try {
      await updateRepairCloud({
        prevRepair: rep,
        nextRepair: cancelledRepair,
        products: state.products,
        staff,
        actionSummary: `إلغاء أمر الصيانة ${rep.id}${rep.partId ? ' وإرجاع القطعة للمستودع' : ''}`,
      });
      const snapProducts = state.products;
      pushAdminUndo({
        label: `إلغاء صيانة ${rep.id}`,
        undo: async () => {
          await updateRepairCloud({
            prevRepair: cancelledRepair,
            nextRepair: rep,
            products: snapProducts,
            staff,
            actionSummary: `تراجع عن إلغاء الصيانة ${rep.id}`,
          });
        },
        redo: async () => {
          await updateRepairCloud({
            prevRepair: rep,
            nextRepair: cancelledRepair,
            products: snapProducts,
            staff,
            actionSummary: `إعادة إلغاء الصيانة ${rep.id}`,
          });
        },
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
    const prevProd = data.id ? state.products.find((p) => p.id === data.id) || null : null;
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
      pushAdminUndo({
        label: isNew ? `إضافة صنف ${prodObj.name}` : `تعديل صنف ${prodObj.name}`,
        undo: async () => {
          if (isNew || !prevProd) {
            await deleteProductCloud(prodObj, staff);
          } else {
            await upsertProductCloud(prevProd, false, staff);
          }
        },
        redo: async () => {
          await upsertProductCloud(prodObj, isNew, staff);
        },
      });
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

  const handleRestoreBackupJson = async (jsonStr: string) => {
    if (!staff || staff.role !== 'admin') return;
    try {
      const data = JSON.parse(jsonStr) as Partial<StoreState>;
      if (data && Array.isArray(data.products)) {
        const restored: StoreState = {
          ...state,
          ...data,
          suppliers: Array.isArray(data.suppliers) ? data.suppliers : [],
          purchases: Array.isArray(data.purchases) ? data.purchases : [],
          customers: Array.isArray(data.customers) ? data.customers : [],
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

  const handleImportBackup = (file: File) => {
    if (!staff || staff.role !== 'admin') return;
    const reader = new FileReader();
    reader.onload = (e) => {
      void handleRestoreBackupJson(String(e.target?.result || ''));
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
    void printThermalInvoice(sampleInv, testState);
  };

  const handlePrintTestSticker = (cfg: ReceiptConfig) => {
    const sampleProd: Product = state.products[0] || {
      id: 'TZS-TEST',
      barcode: 'TZS-4025',
      name: 'شاحن سريع TZS 20W',
      category: 'إكسسوارات',
      cost: 6,
      price: 12,
      stock: 10,
    };
    void smartPrintProductStickers({
      product: sampleProd,
      wMm: cfg.stickerW || 40,
      hMm: cfg.stickerH || 25,
      copies: 1,
      priceMode: 'both' as StickerPriceMode,
      showShop: true,
      showLogo: cfg.showLogo !== false,
      receiptCfg: cfg,
      exchangeRate: state.settings.exchangeRate,
      primaryCurrency: state.settings.primaryCurrency,
    }).then(handlePrintFeedback);
  };

  // Auth / Invite / Quick-Lock Gate
  if (authLoading || !firebaseEmail || !staff || !staff.active || locked) {
    return (
      <AuthGate
        loading={authLoading}
        bootstrapOpen={bootstrapOpen}
        firebaseEmail={firebaseEmail}
        staff={staff}
        locked={locked}
        authError={authError}
        onUsernameLogin={handleUsernameLogin}
        onClaimInitialAdmin={handleClaimInitialAdmin}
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

  const cashierBlockingShift = staff.role === 'cashier' && shiftsLoaded && !activeShift;
  const todayStatsForShift = getDailyStats(
    state,
    toLocalDateStr(activeShift?.openedAtMs || Date.now())
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header
        state={state}
        staff={staff}
        activeTab={allowedTab}
        onSelectTab={setActiveTab}
        barcodeInputRef={barcodeInputRef}
        onBarcodeScan={handleBarcodeScan}
        onExchangeRateChange={async (rate) => {
          if (rate === state.settings.exchangeRate) return;
          const next = { ...state.settings, exchangeRate: rate };
          setState((prev) => ({ ...prev, settings: next }));
          try {
            await updateShopPreferencesCloud({
              patch: { exchangeRate: rate },
              fallbackSettings: next,
              fallbackReceiptCfg: state.receiptCfg,
              staff,
              auditSummary: `تحديث سعر الصرف (1$ = ${rate} ل.س)`,
            });
            playAccountingSound('payment_ok');
            notify('تم تحديث سعر الصرف');
          } catch (err) {
            reportError(err, 'تعذر تحديث سعر الصرف.');
          }
        }}
        onPrimaryCurrencyChange={async (currency: CurrencyCode) => {
          if (currency === state.settings.primaryCurrency) return;
          const next = { ...state.settings, primaryCurrency: currency };
          setState((prev) => ({ ...prev, settings: next }));
          try {
            await updateShopPreferencesCloud({
              patch: { primaryCurrency: currency },
              fallbackSettings: next,
              fallbackReceiptCfg: state.receiptCfg,
              staff,
              auditSummary: `تغيير العملة الأساسية إلى ${currency}`,
            });
            playAccountingSound('payment_ok');
            notify('تم تغيير العملة الأساسية');
          } catch (err) {
            reportError(err, 'تعذر تغيير العملة الأساسية.');
          }
        }}
        onAutoPrintToggle={async (checked) => {
          if (checked === state.settings.autoPrint) return;
          const next = { ...state.settings, autoPrint: checked };
          setState((prev) => ({ ...prev, settings: next }));
          try {
            await updateShopPreferencesCloud({
              patch: { autoPrint: checked },
              fallbackSettings: next,
              fallbackReceiptCfg: state.receiptCfg,
              staff,
            });
            playAccountingSound('payment_ok');
            notify('تم تحديث خيار الطباعة التلقائية');
          } catch (err) {
            reportError(err, 'تعذر تحديث خيار الطباعة التلقائية.');
          }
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
        activeShift={activeShift}
        onOpenShiftClick={() => setShiftModalState({ open: true, mode: 'open' })}
        onCloseShiftClick={() => setShiftModalState({ open: true, mode: 'close' })}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={undoLabel}
        redoLabel={redoLabel}
        onUndo={() => void handleUndo()}
        onRedo={() => void handleRedo()}
        cloudStatus={cloudStatus}
        lastSyncAt={lastSyncAt}
        onOpenCloudDiagnostics={() => {
          if (staff.role === 'admin') {
            setActiveTab('settings');
            handleVerifyCloudSync();
          } else {
            notify(
              lastSyncAt
                ? `متصل ومتزامن سحابياً — آخر تحديث ${new Date(lastSyncAt).toLocaleTimeString('ar-SY')}`
                : 'متصل ومتزامن سحابياً'
            );
          }
        }}
        unknownBarcode={unknownBarcode}
        onDismissUnknownBarcode={() => setUnknownBarcode('')}
        onRegisterUnknownBarcode={() => {
          const code = unknownBarcode;
          setUnknownBarcode('');
          setProductModalState({ open: true, editing: null, initialBarcode: code });
        }}
      />

      <OfflineIndicator />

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
        {shiftsLoaded && !activeShift && staff.role === 'admin' && allowedTab === 'pos' && (
          <div className="mb-3 bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-bold text-amber-950">
              الوردية مغلقة حالياً — يجب فتح وردية الصندوق أولاً قبل إصدار فواتير البيع.
            </div>
            <button
              type="button"
              onClick={() => setShiftModalState({ open: true, mode: 'open' })}
              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
            >
              فتح وردية الصندوق الآن
            </button>
          </div>
        )}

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
            onClearCart={() => commitCartChange([])}
            onNotify={notify}
            onCheckout={handleCheckout}
          />
        )}

        {allowedTab === 'dashboard' && staff.role === 'admin' && (
          <DashboardView state={state} onOpenInvoice={(inv) => setActiveInvoice(inv)} />
        )}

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
            onDeleteRepair={(rep) => {
              if (staff.role === 'admin') setDeleteRepairTarget(rep);
            }}
            onBillRepair={(rep) => setBillingRepair(rep)}
            onPrintTicket={(rep) => {
              void smartPrintRepairTicket(rep, state).then(handlePrintFeedback);
            }}
            onPrintSticker={(rep) => {
              const wMm = state.receiptCfg.stickerW || 40;
              const hMm = state.receiptCfg.stickerH || 25;
              void smartPrintDeviceSticker(rep, wMm, hMm, state.receiptCfg).then(handlePrintFeedback);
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
            onOpenQuickAudit={() => setQuickAuditOpen(true)}
            onOpenBatchPrint={(ids) => setBatchPrintIds(ids)}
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

        {allowedTab === 'customers' && (staff.role === 'admin' || staff.role === 'cashier') && (
          <CustomersView
            state={state}
            userRole={staff.role}
            onUpsertCustomer={async (customer, isNew) => {
              try {
                await upsertCustomerCloud(customer, isNew, staff);
                playAccountingSound('payment_ok');
                notify('تم حفظ ملف الزبون سحابياً');
              } catch (err) {
                reportError(err, 'تعذر حفظ ملف الزبون.');
              }
            }}
            onDeleteCustomer={async (customer) => {
              if (staff.role !== 'admin') return;
              try {
                await deleteCustomerCloud(customer, staff);
                playAccountingSound('return_void');
                notify('تم حذف ملف الزبون');
              } catch (err) {
                reportError(err, 'تعذر حذف ملف الزبون.');
              }
            }}
            onOpenInvoice={(inv) => setActiveInvoice(inv)}
            onOpenDebtPayment={(debt) => {
              if (!activeShift) {
                setShiftModalState({ open: true, mode: 'open' });
                notify('يرجى فتح وردية الصندوق أولاً قبل تحصيل أي دفعة.', 'warn');
                playAccountingSound('scan_error');
                return;
              }
              setDebtPaymentTarget(debt);
            }}
            onJumpToRepair={(repairId) => {
              setRepairSearch(repairId);
              setActiveTab('repairs');
            }}
          />
        )}

        {allowedTab === 'purchases' && staff.role === 'admin' && (
          <PurchasesView
            state={state}
            onOpenNewPurchase={() => setPurchaseModalOpen(true)}
            onOpenSupplierModal={(sup) => setSupplierModalState({ open: true, editing: sup })}
            onOpenPaymentModal={(pur) => setPurchasePaymentTarget(pur)}
            onCancelPurchase={(pur) => setCancelPurchaseTarget(pur)}
            onDeleteSupplier={(sup) => setDeleteSupplierTarget(sup)}
          />
        )}

        {allowedTab === 'finance' && (
          <FinanceView
            state={state}
            shifts={shifts}
            userRole={staff.role}
            onAddExpense={async (title, amount) => {
              if (!activeShift) {
                setShiftModalState({ open: true, mode: 'open' });
                notify('يرجى فتح وردية الصندوق أولاً قبل تسجيل أي مصروف.', 'warn');
                playAccountingSound('scan_error');
                return;
              }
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
                if (staff.role === 'admin') {
                  pushAdminUndo({
                    label: `إضافة مصروف: ${title}`,
                    undo: async () => {
                      await deleteExpenseCloud(exp, staff);
                    },
                    redo: async () => {
                      await addExpenseCloud(exp, staff);
                    },
                  });
                }
                playAccountingSound('expense_added');
                notify('تم تسجيل المصروف');
              } catch (err) {
                reportError(err, 'تعذر تسجيل المصروف.');
              }
            }}
            onUpdateExpense={async (exp, nextTitle, nextAmount) => {
              if (staff.role !== 'admin') return;
              try {
                await updateExpenseCloud({
                  expense: exp,
                  title: nextTitle,
                  amount: nextAmount,
                  admin: staff,
                });
                pushAdminUndo({
                  label: `تعديل مصروف: ${nextTitle}`,
                  undo: async () => {
                    await updateExpenseCloud({
                      expense: exp,
                      title: exp.title,
                      amount: exp.amount,
                      admin: staff,
                    });
                  },
                  redo: async () => {
                    await updateExpenseCloud({
                      expense: exp,
                      title: nextTitle,
                      amount: nextAmount,
                      admin: staff,
                    });
                  },
                });
                playAccountingSound('payment_ok');
                notify('تم تعديل المصروف بنجاح');
              } catch (err) {
                reportError(err, 'تعذر تعديل المصروف.');
              }
            }}
            onDeleteExpense={(exp) => {
              if (staff.role === 'admin') setDeleteExpenseTarget(exp);
            }}
            onDeleteDebt={(debt) => {
              if (staff.role === 'admin') setDeleteDebtTarget(debt);
            }}
            onOpenDebtPayment={(debt) => {
              if (!activeShift) {
                setShiftModalState({ open: true, mode: 'open' });
                notify('يرجى فتح وردية الصندوق أولاً قبل تحصيل أي دفعة.', 'warn');
                playAccountingSound('scan_error');
                return;
              }
              setDebtPaymentTarget(debt);
            }}
            onPrintZReport={(dateStr) => {
              const z = getDailyStats(state, dateStr);
              void smartPrintZReport(z, state).then(handlePrintFeedback);
            }}
            onOpenShift={handleOpenShift}
            onRequestCloseShift={() => setShiftModalState({ open: true, mode: 'close' })}
          />
        )}

        {allowedTab === 'team' && staff.role === 'admin' && (
          <TeamAuditView
            currentUser={staff}
            staffUsers={staffUsers}
            teamInvites={teamInvites}
            auditLogs={auditLogs}
            loadingTeamAudit={loadingTeamAudit}
            onRefreshTeamAudit={refreshTeamAndAudit}
            primaryCurrency={state.settings.primaryCurrency}
            exchangeRate={state.settings.exchangeRate}
            onCreateStaffAccount={async (params) => {
              try {
                await createStaffUserWithPasswordCloud({ ...params, admin: staff });
                playAccountingSound('payment_ok');
                notify(`تم إنشاء حساب الموظف ${params.displayName} (@${params.username})`);
                void refreshTeamAndAudit();
                return true;
              } catch (err) {
                const friendly = translateFirebaseAuthError(err);
                notify(friendly, 'warn');
                playAccountingSound('scan_error');
                return false;
              }
            }}
            onUpdateStaff={async (user, role, active) => {
              try {
                await updateStaffUserCloud({ user, role, active, admin: staff });
                playAccountingSound('payment_ok');
                notify(`تم تحديث صلاحية ${user.displayName}`);
                void refreshTeamAndAudit();
              } catch (err) {
                reportError(err, 'تعذر تحديث صلاحية الموظف.');
              }
            }}
            onDeleteInvite={async (inviteId) => {
              try {
                await deleteTeamInviteCloud(inviteId, staff);
                playAccountingSound('return_void');
                notify('تم حذف الدعوة');
                void refreshTeamAndAudit();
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
            lastSyncAt={lastSyncAt}
            syncReport={syncReport}
            checkingSync={checkingSync}
            onVerifyCloudSync={handleVerifyCloudSync}
            onSaveReceiptCfg={(cfg) => {
              setState((prev) => ({ ...prev, receiptCfg: cfg }));
              handleSaveShopSettings(state.settings, cfg, 'تم حفظ إعدادات الفاتورة والطابعة');
            }}
            onPrintTestReceipt={handlePrintTestReceipt}
            onPrintTestSticker={handlePrintTestSticker}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onRestoreBackupJson={handleRestoreBackupJson}
            onRequestResetDemo={() => setResetConfirmOpen(true)}
            onNotify={notify}
          />
        )}
      </main>

      {/* Modals */}
      <ShiftModal
        open={cashierBlockingShift || shiftModalState.open}
        mode={cashierBlockingShift ? 'open' : shiftModalState.mode}
        blocking={cashierBlockingShift}
        staffName={staff.displayName}
        activeShift={activeShift}
        todayStats={todayStatsForShift}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setShiftModalState({ open: false, mode: 'open' })}
        onLogout={handleLogout}
        onConfirmOpen={handleOpenShift}
        onConfirmClose={handleConfirmCloseShift}
      />

      <CustomItemModal
        open={customItemOpen}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setCustomItemOpen(false)}
        onConfirm={(name, price, serial) => {
          commitCartChange([
            ...cart,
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
        receiptCfg={state.receiptCfg}
        defaultW={state.receiptCfg.stickerW}
        defaultH={state.receiptCfg.stickerH}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setLabelProduct(null)}
        onPrintStickers={({ product, wMm, hMm, copies, priceMode, showShop, showLogo }) => {
          if (
            staff.role === 'admin' &&
            (wMm !== state.receiptCfg.stickerW || hMm !== state.receiptCfg.stickerH)
          ) {
            const nextCfg = { ...state.receiptCfg, stickerW: wMm, stickerH: hMm };
            setState((prev) => ({ ...prev, receiptCfg: nextCfg }));
            updateShopPreferencesCloud({
              patch: { stickerW: wMm, stickerH: hMm },
              fallbackSettings: state.settings,
              fallbackReceiptCfg: nextCfg,
              staff,
            }).catch(() => {});
          }
          void smartPrintProductStickers({
            product,
            wMm,
            hMm,
            copies,
            priceMode,
            showShop,
            showLogo,
            receiptCfg: state.receiptCfg,
            exchangeRate: state.settings.exchangeRate,
            primaryCurrency: state.settings.primaryCurrency,
          }).then(handlePrintFeedback);
        }}
      />

      <QuickStockAuditModal
        open={quickAuditOpen}
        products={state.products}
        userRole={staff.role}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setQuickAuditOpen(false)}
        onCommitAudit={async (adjustments) => {
          try {
            await batchAdjustStockCloud({ adjustments, admin: staff });
            if (staff.role === 'admin') {
              const undoAdjustments = adjustments.map((a) => ({
                product: { ...a.product, stock: a.nextStock },
                nextStock: a.product.stock,
              }));
              pushAdminUndo({
                label: `جرد مستودع (${adjustments.length} أصناف)`,
                undo: async () => {
                  await batchAdjustStockCloud({ adjustments: undoAdjustments, admin: staff });
                },
                redo: async () => {
                  await batchAdjustStockCloud({ adjustments, admin: staff });
                },
              });
            }
            playAccountingSound('payment_ok');
            notify(`تم اعتماد الجرد وتحديث ${adjustments.length} أصناف بالمستودع`);
          } catch (err) {
            reportError(err, 'تعذر حفظ تعديلات الجرد السريع.');
          }
        }}
      />

      <BatchBarcodePrintModal
        open={batchPrintIds !== null}
        products={state.products}
        initialSelectedIds={batchPrintIds || []}
        defaultW={state.receiptCfg.stickerW}
        defaultH={state.receiptCfg.stickerH}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setBatchPrintIds(null)}
        onPrintBatch={({ items, wMm, hMm, priceMode, showShop, showLogo }) => {
          void smartPrintBatchStickers({
            items,
            wMm,
            hMm,
            priceMode,
            showShop,
            showLogo,
            receiptCfg: state.receiptCfg,
            exchangeRate: state.settings.exchangeRate,
            primaryCurrency: state.settings.primaryCurrency,
          }).then(handlePrintFeedback);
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
            const removed = deleteTarget;
            try {
              await deleteProductCloud(removed, staff);
              if (staff.role === 'admin') {
                pushAdminUndo({
                  label: `حذف صنف ${removed.name}`,
                  undo: async () => {
                    await upsertProductCloud(removed, true, staff);
                  },
                  redo: async () => {
                    await deleteProductCloud(removed, staff);
                  },
                });
              }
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
        open={!!deleteExpenseTarget}
        title="حذف مصروف خاطئ"
        message={`هل تريد حذف المصروف "${deleteExpenseTarget?.title || ''}"؟ سيتم تحديث صندوق اليوم وسجل الرقابة تلقائياً.`}
        confirmLabel="نعم، حذف المصروف"
        onCancel={() => setDeleteExpenseTarget(null)}
        onConfirm={async () => {
          if (deleteExpenseTarget) {
            const removed = deleteExpenseTarget;
            try {
              await deleteExpenseCloud(removed, staff);
              if (staff.role === 'admin') {
                pushAdminUndo({
                  label: `حذف مصروف: ${removed.title}`,
                  undo: async () => {
                    await addExpenseCloud(removed, staff);
                  },
                  redo: async () => {
                    await deleteExpenseCloud(removed, staff);
                  },
                });
              }
              playAccountingSound('return_void');
              notify('تم حذف المصروف بنجاح');
            } catch (err) {
              reportError(err, 'تعذر حذف المصروف.');
            }
          }
          setDeleteExpenseTarget(null);
        }}
      />

      <ConfirmModal
        open={!!deleteDebtTarget}
        title="حذف سجل دين"
        message={`هل تريد حذف سجل ذمة "${deleteDebtTarget?.name || ''}" نهائياً؟ (يفضّل تسوية الفاتورة كمرتجع إذا كانت ناتجة عن فاتورة بيع خاطئة).`}
        confirmLabel="نعم، حذف السجل"
        onCancel={() => setDeleteDebtTarget(null)}
        onConfirm={async () => {
          if (deleteDebtTarget) {
            try {
              await deleteDebtCloud(deleteDebtTarget, staff);
              playAccountingSound('return_void');
              notify('تم حذف سجل الدين');
            } catch (err) {
              reportError(err, 'تعذر حذف سجل الدين.');
            }
          }
          setDeleteDebtTarget(null);
        }}
      />

      <ConfirmModal
        open={!!deleteRepairTarget}
        title="حذف بطاقة صيانة"
        message={`هل تريد حذف بطاقة صيانة ${deleteRepairTarget?.id || ''} (${deleteRepairTarget?.device || ''})؟${
          deleteRepairTarget?.partId && deleteRepairTarget?.status !== 'ملغي'
            ? ' ملاحظة: يفضّل الضغط على "إلغاء الصيانة" أولاً إذا أردت إرجاع قطعة الغيار المحجوزة للمستودع.'
            : ''
        }`}
        confirmLabel="نعم، حذف نهائي"
        onCancel={() => setDeleteRepairTarget(null)}
        onConfirm={async () => {
          if (deleteRepairTarget) {
            const removed = deleteRepairTarget;
            try {
              await deleteRepairCloud(removed, staff);
              if (staff.role === 'admin') {
                pushAdminUndo({
                  label: `حذف صيانة ${removed.id}`,
                  undo: async () => {
                    await createRepairCloud({ repair: removed, reservedPart: null, staff });
                  },
                  redo: async () => {
                    await deleteRepairCloud(removed, staff);
                  },
                });
              }
              playAccountingSound('return_void');
              notify(`تم حذف بطاقة الصيانة ${removed.id}`);
            } catch (err) {
              reportError(err, 'تعذر حذف بطاقة الصيانة.');
            }
          }
          setDeleteRepairTarget(null);
        }}
      />

      <SupplierModal
        open={supplierModalState.open}
        editingSupplier={supplierModalState.editing}
        onClose={() => setSupplierModalState({ open: false, editing: null })}
        onSave={async (data) => {
          if (staff.role !== 'admin') return;
          const isNew = !data.id;
          const sup: Supplier = {
            id: data.id || `SUP-${Date.now()}`,
            name: data.name,
            phone: data.phone,
            company: data.company,
            address: data.address,
            notes: data.notes,
            createdByUid: staff.uid,
            createdAt:
              (data.id && state.suppliers.find((s) => s.id === data.id)?.createdAt) || Date.now(),
          };
          try {
            await upsertSupplierCloud(sup, isNew, staff);
            playAccountingSound('payment_ok');
            notify(isNew ? `تم إضافة المورد ${sup.name}` : `تم تحديث بيانات المورد ${sup.name}`);
          } catch (err) {
            reportError(err, 'تعذر حفظ بيانات المورد.');
          }
        }}
      />

      <PurchaseModal
        open={purchaseModalOpen}
        suppliers={state.suppliers}
        products={state.products}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setPurchaseModalOpen(false)}
        onQuickAddSupplier={() => setSupplierModalState({ open: true, editing: null })}
        onSavePurchase={async ({
          supplier,
          invoiceNumber,
          items,
          newProductsToCreate,
          updateProductCost,
          totalUsd,
          paidUsd,
          paymentMethod,
          deductFromDrawer,
          notes,
        }: {
          supplier: Supplier;
          invoiceNumber: string;
          items: PurchaseItem[];
          newProductsToCreate: Product[];
          updateProductCost: boolean;
          totalUsd: number;
          paidUsd: number;
          paymentMethod: string;
          deductFromDrawer: boolean;
          notes: string;
        }) => {
          if (staff.role !== 'admin') return;
          const purId = nextSequentialId(state.purchases, 'PUR-', 1001);
          const now = Date.now();
          const initialPayments =
            paidUsd > 0
              ? [
                  {
                    id: `PP-${now}`,
                    amountUsd: paidUsd,
                    method: paymentMethod,
                    note: 'دفعة أولية مع الفاتورة',
                    actorName: staff.displayName,
                    createdAt: now,
                  },
                ]
              : [];
          const purchase: PurchaseOrder = {
            id: purId,
            supplierId: supplier.id,
            supplierName: supplier.name,
            supplierPhone: supplier.phone || '',
            invoiceNumber,
            items,
            totalUsd,
            paidUsd,
            paymentMethod,
            payments: initialPayments,
            deductFromDrawer,
            notes,
            status: 'active',
            createdByUid: staff.uid,
            createdByName: staff.displayName,
            createdAt: now,
          };
          const expenseRecord: Expense | null =
            deductFromDrawer && paidUsd > 0
              ? {
                  id: `E${now}`,
                  title: `مشتريات بضاعة من ${supplier.name} (${purId})`,
                  amount: paidUsd,
                  createdByUid: staff.uid,
                  createdByName: staff.displayName,
                  createdAt: now,
                }
              : null;
          try {
            await createPurchaseCloud({
              purchase,
              existingProducts: state.products,
              newProductsToCreate,
              updateProductCost,
              expenseRecord,
              admin: staff,
            });
            playAccountingSound('payment_ok');
            notify(`تم اعتماد فاتورة المشتريات ${purId} وتوريد البضاعة للمستودع`);
          } catch (err) {
            reportError(err, 'تعذر حفظ فاتورة المشتريات.');
          }
        }}
      />

      <SupplierPaymentModal
        purchase={purchasePaymentTarget}
        primaryCurrency={state.settings.primaryCurrency}
        exchangeRate={state.settings.exchangeRate}
        onClose={() => setPurchasePaymentTarget(null)}
        onConfirmPayment={async ({ purchase, paymentUsd, method, note, deductFromDrawer }) => {
          if (staff.role !== 'admin') return;
          const now = Date.now();
          const expenseRecord: Expense | null =
            deductFromDrawer && paymentUsd > 0
              ? {
                  id: `E${now}`,
                  title: `دفعة مورد: ${purchase.supplierName} (${purchase.id})`,
                  amount: paymentUsd,
                  createdByUid: staff.uid,
                  createdByName: staff.displayName,
                  createdAt: now,
                }
              : null;
          try {
            await recordPurchasePaymentCloud({
              purchase,
              paymentUsd,
              method,
              note,
              expenseRecord,
              admin: staff,
            });
            playAccountingSound('payment_ok');
            notify(`تم تسجيل دفعة للمورد ${purchase.supplierName}`);
          } catch (err) {
            reportError(err, 'تعذر تسجيل دفعة المورد.');
          }
        }}
      />

      <ConfirmModal
        open={!!deleteSupplierTarget}
        title="حذف مورد"
        message={`هل تريد حذف المورد "${deleteSupplierTarget?.name || ''}" من الدليل؟`}
        confirmLabel="نعم، حذف"
        onCancel={() => setDeleteSupplierTarget(null)}
        onConfirm={async () => {
          if (deleteSupplierTarget) {
            try {
              await deleteSupplierCloud(deleteSupplierTarget, staff);
              playAccountingSound('return_void');
              notify('تم حذف المورد بنجاح');
            } catch (err) {
              reportError(err, 'تعذر حذف المورد.');
            }
          }
          setDeleteSupplierTarget(null);
        }}
      />

      <ConfirmModal
        open={!!cancelPurchaseTarget}
        title="إلغاء فاتورة مشتريات"
        message={`هل تريد إلغاء فاتورة الشراء ${cancelPurchaseTarget?.id || ''} وعكس كمياتها من المستودع؟`}
        confirmLabel="نعم، إلغاء الفاتورة"
        onCancel={() => setCancelPurchaseTarget(null)}
        onConfirm={async () => {
          if (cancelPurchaseTarget) {
            try {
              await cancelPurchaseCloud({
                purchase: cancelPurchaseTarget,
                products: state.products,
                admin: staff,
              });
              playAccountingSound('return_void');
              notify(`تم إلغاء فاتورة المشتريات ${cancelPurchaseTarget.id}`);
            } catch (err) {
              reportError(err, 'تعذر إلغاء فاتورة المشتريات.');
            }
          }
          setCancelPurchaseTarget(null);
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
