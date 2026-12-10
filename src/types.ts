export type TabId =
  | 'pos'
  | 'dashboard'
  | 'repairs'
  | 'inventory'
  | 'invoices'
  | 'customers'
  | 'purchases'
  | 'finance'
  | 'team'
  | 'settings';

export type StaffRole = 'admin' | 'cashier' | 'technician';

export type RepairStatus =
  | 'قيد الفحص'
  | 'بانتظار قطعة'
  | 'جاهز للتسليم'
  | 'تم التسليم'
  | 'ملغي';

export type CurrencyCode = 'SYP' | 'USD';
export type InvoiceCurrencyMode = 'syp' | 'usd' | 'both';
export type StickerPriceMode = 'both' | 'syp' | 'usd' | 'none';
export type ThermalLogoMode = 'grayscale' | 'crisp' | 'dither';

export interface StaffUser {
  uid: string;
  username?: string;
  email: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  inviteId: string;
}

export interface TeamInvite {
  id: string;
  email: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  createdByUid: string;
}

export interface Product {
  id: string;
  barcode: string;
  name: string;
  category: string;
  cost: number;
  price: number;
  stock: number;
}

export interface CartItem {
  id: string;
  name: string;
  price: number;
  cost: number;
  qty: number;
  isService: boolean;
  serial: string;
}

export interface RepairOrder {
  id: string;
  custName: string;
  custPhone: string;
  device: string;
  imei: string;
  issue: string;
  price: number;
  priceDisplayMode?: StickerPriceMode;
  depositUsd?: number;
  accessories?: string;
  conditionNote?: string;
  estimatedDelivery?: string;
  partId: string;
  partCost: number;
  passcode: string;
  pattern: string;
  checks: string[];
  status: RepairStatus;
  billedInvoiceId?: string;
  warrantyDays?: number;
  assignedTech?: string;
  createdByUid?: string;
  createdByName?: string;
  createdAt: number;
}

export interface Invoice {
  id: string;
  custName: string;
  custPhone: string;
  items: CartItem[];
  discount: number;
  discountPct?: number;
  totalUsd: number;
  payment: string;
  warrantyDays: number;
  currencyMode?: InvoiceCurrencyMode;
  exchangeRateAtSale?: number;
  repairId?: string;
  status?: 'active' | 'returned';
  returnReason?: string;
  returnedByUid?: string;
  returnedAtMs?: number;
  createdByUid?: string;
  createdByName?: string;
  createdAt: number;
}

export interface Expense {
  id: string;
  title: string;
  amount: number;
  createdByUid?: string;
  createdByName?: string;
  createdAt: number;
}

export interface DebtPayment {
  id: string;
  amountUsd: number;
  note: string;
  actorName: string;
  createdAt: number;
}

export interface Debt {
  id: string;
  name: string;
  phone: string;
  amount: number;
  paidAmount?: number;
  note: string;
  paid: boolean;
  payments?: DebtPayment[];
  invoiceId?: string;
  createdByUid?: string;
  createdAt: number;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  company?: string;
  address?: string;
  notes?: string;
  createdByUid?: string;
  createdAt: number;
}

export interface PurchaseItem {
  productId: string;
  barcode: string;
  name: string;
  qty: number;
  unitCostUsd: number;
  totalCostUsd: number;
}

export interface PurchasePayment {
  id: string;
  amountUsd: number;
  method: string;
  note: string;
  actorName: string;
  createdAt: number;
}

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierPhone?: string;
  invoiceNumber?: string;
  items: PurchaseItem[];
  totalUsd: number;
  paidUsd: number;
  paymentMethod: string;
  payments: PurchasePayment[];
  deductFromDrawer?: boolean;
  notes?: string;
  status: 'active' | 'cancelled';
  createdByUid?: string;
  createdByName?: string;
  createdAt: number;
}

export interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  notes?: string;
  vip?: boolean;
  updatedByUid?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AutoBackupSettings {
  enabled: boolean;
  intervalHours: 0 | 6 | 12 | 24;
  onShiftClose: boolean;
  lastBackupAt: number | null;
}

export interface ShiftRecord {
  id: string;
  openedByUid: string;
  openedByName: string;
  openingCashUsd: number;
  openedAtMs: number;
  closedByUid?: string;
  closedByName?: string;
  closingCashUsd?: number;
  expectedCashUsd?: number;
  closedAtMs?: number;
  notes?: string;
  status: 'open' | 'closed';
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: StaffRole;
  action: string;
  targetId?: string;
  summary: string;
  amountUsd?: number;
  createdAt: number;
}

export interface StoreSettings {
  exchangeRate: number;
  primaryCurrency: CurrencyCode;
  autoPrint: boolean;
  privacy: boolean;
}

export interface ReceiptConfig {
  shopName: string;
  shopSub: string;
  shopContact: string;
  footerNote: string;
  logoDataUrl: string;
  thermalLogoDataUrl: string;
  thermalLogoMode: ThermalLogoMode;
  thermalLogoWidthMm: number;
  thermalDarkness: number;
  showLogo: boolean;
  showCust: boolean;
  showPay: boolean;
  showSyp: boolean;
  showWarranty: boolean;
  showBarcode: boolean;
  showCustomQr: boolean;
  qrValue: string;
  qrLabel: string;
  borderStyle: 'classic' | 'boxed' | 'compact';
  fontSize: '11' | '12' | '13';
  stickerW: number;
  stickerH: number;
}

export interface StoreState {
  settings: StoreSettings;
  receiptCfg: ReceiptConfig;
  products: Product[];
  repairs: RepairOrder[];
  invoices: Invoice[];
  expenses: Expense[];
  debts: Debt[];
  suppliers: Supplier[];
  purchases: PurchaseOrder[];
  customers: CustomerProfile[];
}

export interface DailyStats {
  target: string;
  dayInvoices: Invoice[];
  returnedInvoicesCount: number;
  dayRepairs: RepairOrder[];
  dayExpenses: Expense[];
  cashSales: number;
  shamSales: number;
  mobileSales: number;
  debtSales: number;
  repairsTotal: number;
  debtCollectedToday: number;
  expTotal: number;
  netDrawerCash: number;
}
