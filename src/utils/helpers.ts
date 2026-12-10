import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import type {
  CurrencyCode,
  DailyStats,
  Debt,
  Invoice,
  InvoiceCurrencyMode,
  RepairOrder,
  StoreState,
} from '../types';
import { playAccountingSound } from './soundEngine';

const AR_TO_EN_MAP: Record<string, string> = {
  // Unshifted Arabic 101/102 QWERTY keys
  'ض': 'Q', 'ص': 'W', 'ث': 'E', 'ق': 'R', 'ف': 'T', 'غ': 'Y', 'ع': 'U', 'ه': 'I', 'خ': 'O', 'ح': 'P',
  'ش': 'A', 'س': 'S', 'ي': 'D', 'ب': 'F', 'ل': 'G', 'ا': 'H', 'ت': 'J', 'ن': 'K', 'م': 'L',
  'ئ': 'Z', 'ء': 'X', 'ؤ': 'C', 'ر': 'V', 'ى': 'N', 'ة': 'M',
  // Shifted Arabic 101/102 keys (what USB scanners emit for uppercase ASCII letters when Windows is on Arabic)
  '\u064e': 'Q', // َ
  '\u064b': 'W', // ً
  '\u064f': 'E', // ُ
  '\u064c': 'R', // ٌ
  'إ': 'Y',
  '‘': 'U',
  '÷': 'I',
  '×': 'O',
  '؛': 'P',
  '\u0650': 'A', // ِ
  '\u064d': 'S', // ٍ
  ']': 'D',
  '[': 'F',
  'أ': 'H',
  'ـ': 'J',
  '،': 'K',
  '~': 'Z',
  '\u0652': 'X', // ْ
  '}': 'C',
  '{': 'V',
  'آ': 'N',
  '’': 'M',
  // Arabic & Persian digits
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

const AR_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

export function normalizeDigits(raw: string): string {
  return raw.replace(/[٠-٩۰-۹]/g, (ch) => AR_DIGITS[ch] ?? ch);
}

export function normalizeBarcode(raw: string): string {
  if (!raw) return '';
  let cleaned = raw
    .replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '')
    .trim();
  const hasArabicContext = /[\u0600-\u06FF÷×؛،‘’]/.test(cleaned);
  // Replace two-char Arabic keyboard ligatures before single-char mapping
  cleaned = cleaned
    .replace(/لإ/g, 'T')
    .replace(/لأ/g, 'G')
    .replace(/لآ/g, 'B')
    .replace(/لا/g, 'B');

  let out = '';
  for (const ch of cleaned) {
    if (hasArabicContext && ch === '/') {
      out += 'L';
    } else {
      out += AR_TO_EN_MAP[ch] !== undefined ? AR_TO_EN_MAP[ch] : ch;
    }
  }
  return out.toUpperCase().replace(/\s+/g, '');
}

export function normalizePhoneForWhatsApp(raw: string): string {
  let phone = normalizeDigits(raw || '').replace(/\D/g, '');
  if (phone.startsWith('09')) {
    phone = '963' + phone.slice(1);
  } else if (phone.startsWith('00')) {
    phone = phone.slice(2);
  }
  return phone;
}

export function toLocalDateStr(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function escHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeSafeImageSrc(src: unknown, fallback = ''): string {
  const raw = String(src ?? '').trim();
  if (!raw) return fallback;
  if (/^(\.\/|\/)?assets\/[a-zA-Z0-9._\-\/]+$/.test(raw)) {
    return raw;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);(base64|charset=utf-8),/i.test(raw)) {
    return raw;
  }
  return fallback;
}

export function formatUsd(usd: number): string {
  return '$' + Number(usd || 0).toFixed(2);
}

export function formatSyp(usd: number, exchangeRate: number): string {
  return Math.round((usd || 0) * (exchangeRate || 1)).toLocaleString('en-US') + ' ل.س';
}

export function formatPrimaryMoney(
  usd: number,
  currency: CurrencyCode,
  exchangeRate: number
): string {
  return currency === 'SYP' ? formatSyp(usd, exchangeRate) : formatUsd(usd);
}

export function formatSecondaryMoney(
  usd: number,
  currency: CurrencyCode,
  exchangeRate: number
): string {
  return currency === 'SYP' ? formatUsd(usd) : formatSyp(usd, exchangeRate);
}

export function formatInvoiceLinePrice(
  usd: number,
  mode: InvoiceCurrencyMode,
  exchangeRate: number
): string {
  if (mode === 'syp') return formatSyp(usd, exchangeRate);
  if (mode === 'usd') return formatUsd(usd);
  return `${formatUsd(usd)} (${formatSyp(usd, exchangeRate)})`;
}

export function playBeep(freq = 920, duration = 0.08): void {
  if (freq < 400 || duration >= 0.18) {
    playAccountingSound('scan_error');
  } else {
    playAccountingSound('scan_ok');
  }
}

export function getDebtPaidAmount(d: Debt): number {
  if (typeof d.paidAmount === 'number' && !Number.isNaN(d.paidAmount)) {
    return Math.min(d.amount, Math.max(0, d.paidAmount));
  }
  return d.paid ? d.amount : 0;
}

export function getDebtRemaining(d: Debt): number {
  return Math.max(0, Number((d.amount - getDebtPaidAmount(d)).toFixed(4)));
}

export function isRepairAlreadyBilled(rep: RepairOrder, invoices: Invoice[]): boolean {
  if (rep.billedInvoiceId) {
    const linked = invoices.find((i) => i.id === rep.billedInvoiceId);
    if (!linked || linked.status !== 'returned') return true;
  }
  return invoices.some((i) => i.status !== 'returned' && i.repairId === rep.id);
}

export function getWarrantyStatus(inv: Invoice): {
  state: 'none' | 'active' | 'expired';
  label: string;
  remaining: number;
} {
  if (inv.status === 'returned') {
    return { state: 'none', label: 'فاتورة مرتجعة', remaining: 0 };
  }
  if (!inv.warrantyDays || inv.warrantyDays <= 0) {
    return { state: 'none', label: 'بدون ضمان', remaining: 0 };
  }
  const end = inv.createdAt + inv.warrantyDays * 86400000;
  const rem = Math.ceil((end - Date.now()) / 86400000);
  if (rem > 0) {
    return { state: 'active', label: `ساري (متبقي ${rem} يوم)`, remaining: rem };
  }
  return { state: 'expired', label: `منتهي منذ ${Math.abs(rem)} يوم`, remaining: rem };
}

/**
 * Computes accurate daily Z-Report financials without double-counting billed repairs
 * and excluding returned invoices.
 */
export function getDailyStats(state: StoreState, dateStr?: string): DailyStats {
  const target = dateStr || toLocalDateStr(Date.now());
  const sameDay = (ts: number) => toLocalDateStr(ts) === target;

  const allDayInvoices = state.invoices.filter((i) => sameDay(i.createdAt));
  const dayInvoices = allDayInvoices.filter((i) => i.status !== 'returned');
  const returnedInvoicesCount = allDayInvoices.filter((i) => i.status === 'returned').length;

  const activeBilledRepairIds = new Set<string>();
  for (const inv of state.invoices) {
    if (inv.status !== 'returned' && inv.repairId) {
      activeBilledRepairIds.add(inv.repairId);
    }
  }

  // Only count delivered repairs that were NOT billed via an Invoice (prevents double counting!)
  const dayRepairs = state.repairs.filter(
    (r) =>
      r.status === 'تم التسليم' &&
      !r.billedInvoiceId &&
      !activeBilledRepairIds.has(r.id) &&
      sameDay(r.createdAt)
  );
  const dayExpenses = state.expenses.filter((e) => sameDay(e.createdAt));

  const cashSales = dayInvoices
    .filter((i) => i.payment === 'كاش')
    .reduce((s, i) => s + i.totalUsd, 0);
  const shamSales = dayInvoices
    .filter((i) => i.payment === 'شام كاش')
    .reduce((s, i) => s + i.totalUsd, 0);
  const mobileSales = dayInvoices
    .filter((i) => i.payment.includes('سيريتل'))
    .reduce((s, i) => s + i.totalUsd, 0);
  const debtSales = dayInvoices
    .filter((i) => i.payment.includes('آجل'))
    .reduce((s, i) => s + i.totalUsd, 0);

  const repairsTotal = dayRepairs.reduce((s, r) => s + r.price, 0);

  let debtCollectedToday = 0;
  for (const d of state.debts) {
    if (Array.isArray(d.payments)) {
      for (const p of d.payments) {
        if (sameDay(p.createdAt)) {
          debtCollectedToday += p.amountUsd || 0;
        }
      }
    }
  }

  const expTotal = dayExpenses.reduce((s, e) => s + e.amount, 0);
  const netDrawerCash = cashSales + repairsTotal + debtCollectedToday - expTotal;

  return {
    target,
    dayInvoices,
    returnedInvoicesCount,
    dayRepairs,
    dayExpenses,
    cashSales,
    shamSales,
    mobileSales,
    debtSales,
    repairsTotal,
    debtCollectedToday,
    expTotal,
    netDrawerCash,
  };
}

export function getCumulativeProfit(state: StoreState): {
  salesTotal: number;
  salesProfit: number;
  unbilledRepairProfit: number;
  expTotal: number;
  netProfit: number;
  unpaidDebts: number;
} {
  const activeInvoices = state.invoices.filter((i) => i.status !== 'returned');
  const activeBilledRepairIds = new Set<string>();
  for (const inv of activeInvoices) {
    if (inv.repairId) activeBilledRepairIds.add(inv.repairId);
  }

  const salesTotal = activeInvoices.reduce((s, i) => s + i.totalUsd, 0);
  const salesProfit = activeInvoices.reduce((s, i) => {
    const cost = i.items.reduce((cs, it) => cs + (it.cost || 0) * it.qty, 0);
    return s + (i.totalUsd - cost);
  }, 0);

  // Only include delivered repairs that do NOT already have an active invoice
  const unbilledRepairProfit = state.repairs
    .filter(
      (r) =>
        r.status === 'تم التسليم' &&
        !r.billedInvoiceId &&
        !activeBilledRepairIds.has(r.id)
    )
    .reduce((s, r) => s + (r.price - (r.partCost || 0)), 0);

  const expTotal = state.expenses.reduce((s, e) => s + e.amount, 0);
  const netProfit = salesProfit + unbilledRepairProfit - expTotal;
  const unpaidDebts = state.debts.reduce((s, d) => s + getDebtRemaining(d), 0);

  return {
    salesTotal,
    salesProfit,
    unbilledRepairProfit,
    expTotal,
    netProfit,
    unpaidDebts,
  };
}

export function nextSequentialId(
  items: { id: string }[],
  prefix: string,
  startNum: number
): string {
  let max = startNum - 1;
  for (const item of items) {
    if (item.id.startsWith(prefix)) {
      const n = parseInt(item.id.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > max) max = n;
    }
  }
  return `${prefix}${max + 1}`;
}

export function generateCrispBarcodeDataUrl(
  code: string,
  opts: { width?: number; height?: number; fontSize?: number; margin?: number } = {}
): string {
  const canvas = document.createElement('canvas');
  try {
    JsBarcode(canvas, code || 'TZS-0000', {
      format: 'CODE128',
      width: opts.width ?? 2,
      height: opts.height ?? 48,
      fontSize: opts.fontSize ?? 12,
      margin: opts.margin !== undefined ? opts.margin : 14,
      background: '#ffffff',
      lineColor: '#000000',
    });
    const ctx = canvas.getContext('2d');
    if (ctx && canvas.width > 0 && canvas.height > 0) {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const v = lum < 140 ? 0 : 255;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);
    }
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export function generateThermalBarcodeDataUrl(
  code: string,
  opts: { width?: number; height?: number; fontSize?: number; margin?: number } = {}
): string {
  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(svg, code || 'TZS-0000', {
      format: 'CODE128',
      width: opts.width ?? 2,
      height: opts.height ?? 52,
      fontSize: opts.fontSize ?? 13,
      textMargin: 3,
      margin: opts.margin !== undefined ? opts.margin : 16,
      background: '#ffffff',
      lineColor: '#000000',
    });
    svg.setAttribute('shape-rendering', 'crispEdges');
    const xml = new XMLSerializer().serializeToString(svg);
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  } catch {
    return generateCrispBarcodeDataUrl(code, opts);
  }
}

export async function generateQrDataUrl(text: string, size = 76): Promise<string> {
  if (!text) return '';
  try {
    return await QRCode.toDataURL(text, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  } catch {
    return '';
  }
}
