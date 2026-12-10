import type {
  AutoBackupSettings,
  Debt,
  Expense,
  Invoice,
  PurchaseOrder,
  RepairOrder,
  StoreState,
} from '../types';
import { getDebtPaidAmount, getDebtRemaining } from './helpers';

const AUTO_BACKUP_CONFIG_KEY = 'tzs_auto_backup_cfg_v1';
const DB_NAME = 'tzs_auto_backups_db';
const DB_VERSION = 1;
const STORE_NAME = 'snapshots';
const MAX_SNAPSHOTS = 15;

export interface AutoBackupSnapshot {
  id: string;
  createdAt: number;
  trigger: 'scheduled' | 'shift_close' | 'manual';
  summary: {
    products: number;
    invoices: number;
    repairs: number;
    purchases: number;
  };
  dataJson: string;
}

export function defaultAutoBackupConfig(): AutoBackupSettings {
  return {
    enabled: true,
    intervalHours: 12,
    onShiftClose: true,
    lastBackupAt: null,
  };
}

export function loadAutoBackupConfig(): AutoBackupSettings {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AutoBackupSettings>;
      const interval =
        parsed.intervalHours === 0 ||
        parsed.intervalHours === 6 ||
        parsed.intervalHours === 12 ||
        parsed.intervalHours === 24
          ? parsed.intervalHours
          : 12;
      return {
        enabled: parsed.enabled !== false,
        intervalHours: interval,
        onShiftClose: parsed.onShiftClose !== false,
        lastBackupAt: typeof parsed.lastBackupAt === 'number' ? parsed.lastBackupAt : null,
      };
    }
  } catch {
    // ignore
  }
  return defaultAutoBackupConfig();
}

export function saveAutoBackupConfig(cfg: AutoBackupSettings): void {
  try {
    localStorage.setItem(AUTO_BACKUP_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

function openBackupDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function listAutoBackupSnapshots(): Promise<AutoBackupSnapshot[]> {
  try {
    const db = await openBackupDb();
    return await new Promise<AutoBackupSnapshot[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (Array.isArray(req.result) ? req.result : []) as AutoBackupSnapshot[];
        resolve(list.sort((a, b) => b.createdAt - a.createdAt));
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}

export async function deleteAutoBackupSnapshot(id: string): Promise<void> {
  try {
    const db = await openBackupDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore
  }
}

export async function saveAutoBackupSnapshot(
  state: StoreState,
  trigger: 'scheduled' | 'shift_close' | 'manual'
): Promise<AutoBackupSnapshot | null> {
  const now = Date.now();
  const dataJson = JSON.stringify(state);
  const snapshot: AutoBackupSnapshot = {
    id: `BKP-${now}`,
    createdAt: now,
    trigger,
    summary: {
      products: state.products.length,
      invoices: state.invoices.length,
      repairs: state.repairs.length,
      purchases: state.purchases.length,
    },
    dataJson,
  };

  try {
    const db = await openBackupDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(snapshot);
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const list = ((Array.isArray(allReq.result) ? allReq.result : []) as AutoBackupSnapshot[]).sort(
          (a, b) => b.createdAt - a.createdAt
        );
        for (const extra of list.slice(MAX_SNAPSHOTS)) {
          store.delete(extra.id);
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // non-fatal if browser storage restricted
  }

  // Write native JSON file to userData/backups when running in Electron EXE
  try {
    const desktopApi = window.tzsDesktop;
    if (desktopApi?.saveAutoBackup) {
      const stamp = new Date(now).toISOString().replace(/[:.]/g, '-').slice(0, 19);
      await desktopApi.saveAutoBackup({
        filename: `TZS_AutoBackup_${trigger}_${stamp}.json`,
        jsonContent: dataJson,
      });
    }
  } catch {
    // ignore native backup failure
  }

  const cfg = loadAutoBackupConfig();
  saveAutoBackupConfig({ ...cfg, lastBackupAt: now });
  return snapshot;
}

export async function triggerAutoBackupIfDue(
  state: StoreState,
  forceShiftClose = false
): Promise<AutoBackupSnapshot | null> {
  const cfg = loadAutoBackupConfig();
  if (forceShiftClose) {
    if (!cfg.onShiftClose) return null;
    return saveAutoBackupSnapshot(state, 'shift_close');
  }
  if (!cfg.enabled || cfg.intervalHours <= 0) return null;
  const intervalMs = cfg.intervalHours * 3600 * 1000;
  const elapsed = cfg.lastBackupAt ? Date.now() - cfg.lastBackupAt : Infinity;
  if (elapsed >= intervalMs) {
    return saveAutoBackupSnapshot(state, 'scheduled');
  }
  return null;
}

function escapeCsvCell(val: string | number | boolean | undefined | null): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | undefined | null)[][]
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportInvoicesCsv(invoices: Invoice[], exchangeRate: number): void {
  const rate = exchangeRate || 14500;
  const headers = [
    'رقم الفاتورة',
    'التاريخ',
    'اسم الزبون',
    'الهاتف',
    'طريقة الدفع',
    'الأصناف',
    'الحسم ($)',
    'الإجمالي ($)',
    'المعادل (ل.س)',
    'أيام الضمان',
    'الحالة',
    'الموظف',
  ];
  const rows = invoices.map((inv) => [
    inv.id,
    new Date(inv.createdAt).toLocaleString('ar-SY'),
    inv.custName,
    inv.custPhone || '',
    inv.payment,
    inv.items.map((i) => `${i.name} ×${i.qty}`).join(' | '),
    inv.discount.toFixed(2),
    inv.totalUsd.toFixed(2),
    Math.round(inv.totalUsd * (inv.exchangeRateAtSale || rate)),
    inv.warrantyDays,
    inv.status === 'returned' ? `مرتجعة (${inv.returnReason || ''})` : 'فعالة',
    inv.createdByName || '',
  ]);
  downloadCsvFile(`TZS_Invoices_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportRepairsCsv(repairs: RepairOrder[], exchangeRate: number): void {
  const rate = exchangeRate || 14500;
  const headers = [
    'رقم الوصل',
    'التاريخ',
    'اسم الزبون',
    'الهاتف',
    'الجهاز',
    'IMEI / SN',
    'العطل',
    'التكلفة ($)',
    'المعادل (ل.س)',
    'العربون ($)',
    'الحالة',
    'الفني المسؤول',
    'رقم الفاتورة المرتبطة',
  ];
  const rows = repairs.map((r) => [
    r.id,
    new Date(r.createdAt).toLocaleString('ar-SY'),
    r.custName,
    r.custPhone || '',
    r.device,
    r.imei || '',
    r.issue,
    r.price.toFixed(2),
    Math.round(r.price * rate),
    (r.depositUsd || 0).toFixed(2),
    r.status,
    r.assignedTech || '',
    r.billedInvoiceId || '',
  ]);
  downloadCsvFile(`TZS_Repairs_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportPurchasesCsv(purchases: PurchaseOrder[], exchangeRate: number): void {
  const rate = exchangeRate || 14500;
  const headers = [
    'رقم الشراء',
    'التاريخ',
    'المورد',
    'هاتف المورد',
    'رقم فاتورة المورد',
    'الأصناف',
    'الإجمالي ($)',
    'المعادل (ل.س)',
    'المدفوع ($)',
    'المتبقي ($)',
    'طريقة الدفع',
    'الحالة',
  ];
  const rows = purchases.map((p) => {
    const rem = Math.max(0, p.totalUsd - p.paidUsd);
    return [
      p.id,
      new Date(p.createdAt).toLocaleString('ar-SY'),
      p.supplierName,
      p.supplierPhone || '',
      p.invoiceNumber || '',
      p.items.map((i) => `${i.name} ×${i.qty}`).join(' | '),
      p.totalUsd.toFixed(2),
      Math.round(p.totalUsd * rate),
      p.paidUsd.toFixed(2),
      rem.toFixed(2),
      p.paymentMethod,
      p.status === 'cancelled' ? 'ملغاة' : rem <= 0.005 ? 'مدفوعة بالكامل' : 'آجل / جزئي',
    ];
  });
  downloadCsvFile(`TZS_Purchases_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportExpensesCsv(expenses: Expense[], exchangeRate: number): void {
  const rate = exchangeRate || 14500;
  const headers = ['المعرف', 'التاريخ', 'البيان', 'المبلغ ($)', 'المعادل (ل.س)', 'بواسطة'];
  const rows = expenses.map((e) => [
    e.id,
    new Date(e.createdAt).toLocaleString('ar-SY'),
    e.title,
    e.amount.toFixed(2),
    Math.round(e.amount * rate),
    e.createdByName || '',
  ]);
  downloadCsvFile(`TZS_Expenses_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportDebtsCsv(debts: Debt[], exchangeRate: number): void {
  const rate = exchangeRate || 14500;
  const headers = [
    'المعرف',
    'التاريخ',
    'الاسم',
    'الهاتف',
    'البيان',
    'المبلغ الأصلي ($)',
    'المسدد ($)',
    'المتبقي ($)',
    'المتبقي (ل.س)',
    'الحالة',
  ];
  const rows = debts.map((d) => {
    const paid = getDebtPaidAmount(d);
    const rem = getDebtRemaining(d);
    return [
      d.id,
      new Date(d.createdAt).toLocaleString('ar-SY'),
      d.name,
      d.phone || '',
      d.note,
      d.amount.toFixed(2),
      paid.toFixed(2),
      rem.toFixed(2),
      Math.round(rem * rate),
      d.paid || rem <= 0.005 ? 'مسدد' : 'غير مسدد',
    ];
  });
  downloadCsvFile(`TZS_Debts_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}
