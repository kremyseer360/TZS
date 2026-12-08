import type { ReceiptConfig, StoreState } from '../types';

export const STORAGE_KEY = 'tech_zone_store_pos_v11';

export function defaultReceiptCfg(): ReceiptConfig {
  return {
    shopName: 'تك زون ستور — TZS',
    shopSub: 'TECH ZONE STORE • صيانة هواتف ولابتوب • إكسسوارات وألعاب • طباعة',
    shopContact: '0991134433',
    footerNote: 'يرجى إبراز الفاتورة عند مراجعة الكفالة - أهلاً وسهلاً بكم',
    logoDataUrl: '',
    thermalLogoDataUrl: '',
    thermalLogoMode: 'crisp',
    thermalLogoWidthMm: 54,
    thermalDarkness: 115,
    showLogo: true,
    showCust: true,
    showPay: true,
    showSyp: true,
    showWarranty: true,
    showBarcode: true,
    showCustomQr: true,
    qrValue: 'https://www.instagram.com/techzonetzs',
    qrLabel: 'امسح الكود لمتابعة عروض تك زون ستور',
    borderStyle: 'classic',
    fontSize: '12',
    stickerW: 40,
    stickerH: 25,
    supaUrl: '',
    supaKey: '',
    autoSync: false,
  };
}

export function createSeedState(): StoreState {
  const now = Date.now();
  return {
    settings: {
      exchangeRate: 14500,
      primaryCurrency: 'SYP',
      autoPrint: false,
      privacy: false,
    },
    receiptCfg: defaultReceiptCfg(),
    products: [
      { id: 'P1', barcode: 'TZS-1001', name: 'شاحن آيفون سريع 20W أصلي', category: 'شواحن وكابلات', cost: 8, price: 14, stock: 12 },
      { id: 'P2', barcode: 'TZS-1002', name: 'كابل تايب سي قماشي 2 متر', category: 'شواحن وكابلات', cost: 2.5, price: 5, stock: 25 },
      { id: 'P3', barcode: 'TZS-1003', name: 'سماعة بلوتوث AirPods Pro Copy', category: 'سماعات', cost: 11, price: 19, stock: 6 },
      { id: 'P4', barcode: 'TZS-1004', name: 'لزقة حماية سيراميك ضد الكسر', category: 'حماية وكفرات', cost: 0.8, price: 3, stock: 40 },
      { id: 'P5', barcode: 'TZS-1005', name: 'شاشة Samsung A52 OLED', category: 'قطع صيانة', cost: 38, price: 55, stock: 2 },
      { id: 'P6', barcode: 'TZS-1006', name: 'بطارية iPhone 11 عالية السعة', category: 'قطع صيانة', cost: 12, price: 22, stock: 3 },
    ],
    repairs: [
      {
        id: 'REP-201',
        custName: 'أحمد العلي',
        custPhone: '0933112233',
        device: 'iPhone 12 Pro',
        imei: '356789104432119',
        issue: 'تبديل فلاتة شحن وتنظيف سماعة',
        price: 25,
        partId: '',
        partCost: 0,
        passcode: '2580',
        pattern: '1→4→7→8→9',
        checks: ['الشاشة سليمة', 'الكاميرات سليمة'],
        status: 'جاهز للتسليم',
        createdAt: now - 86400000,
      },
    ],
    invoices: [
      {
        id: 'INV-5001',
        custName: 'محمود الخطيب',
        custPhone: '0955123456',
        items: [
          {
            id: 'P1',
            name: 'شاحن آيفون سريع 20W أصلي',
            qty: 1,
            price: 14,
            cost: 8,
            isService: false,
            serial: '',
          },
        ],
        discount: 0,
        totalUsd: 14,
        payment: 'كاش',
        warrantyDays: 30,
        currencyMode: 'both',
        exchangeRateAtSale: 14500,
        createdAt: now - 172800000,
      },
    ],
    expenses: [{ id: 'E1', title: 'اشتراك إنترنت المحل', amount: 15, createdAt: now - 43200000 }],
    debts: [
      {
        id: 'D1',
        name: 'رامي سليم',
        phone: '0999887766',
        amount: 18,
        note: 'باقي حساب صيانة شاشة',
        paid: false,
        createdAt: now - 86400000,
      },
    ],
  };
}

export function loadStoreState(): StoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      const seed = createSeedState();
      const mergedCfg = { ...defaultReceiptCfg(), ...(parsed.receiptCfg || {}) };
      // Upgrade legacy 'dither' or 'grayscale' default to crisp pure 3D B&W if no custom upload was stored
      if (
        !mergedCfg.logoDataUrl &&
        (mergedCfg.thermalLogoMode === 'dither' || mergedCfg.thermalLogoMode === 'grayscale')
      ) {
        mergedCfg.thermalLogoMode = 'crisp';
        mergedCfg.thermalLogoDataUrl = '';
      }
      if (!mergedCfg.thermalLogoWidthMm || mergedCfg.thermalLogoWidthMm >= 66) {
        mergedCfg.thermalLogoWidthMm = 54;
      }
      mergedCfg.thermalLogoWidthMm = Math.min(66, Math.max(40, mergedCfg.thermalLogoWidthMm));
      return {
        settings: { ...seed.settings, ...(parsed.settings || {}) },
        receiptCfg: mergedCfg,
        products: Array.isArray(parsed.products) ? parsed.products : seed.products,
        repairs: Array.isArray(parsed.repairs) ? parsed.repairs : seed.repairs,
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : seed.invoices,
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : seed.expenses,
        debts: Array.isArray(parsed.debts) ? parsed.debts : seed.debts,
      };
    }
  } catch {
    // Fall back to seed state if corrupted
  }
  const initial = createSeedState();
  saveStoreState(initial);
  return initial;
}

export function saveStoreState(state: StoreState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export async function pushStateToSupabase(state: StoreState): Promise<void> {
  const url = (state.receiptCfg.supaUrl || '').replace(/\/$/, '');
  const key = state.receiptCfg.supaKey || '';
  if (!url || !key) {
    throw new Error('MISSING_CREDENTIALS');
  }
  const checkRes = await fetch(`${url}/rest/v1/tzs_store_backups?id=eq.main_store`, {
    method: 'GET',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!checkRes.ok) throw new Error('HTTP ' + checkRes.status);
  const existing = (await checkRes.json()) as unknown[];
  const payload = { id: 'main_store', payload: state, updated_at: new Date().toISOString() };
  const writeRes = await fetch(
    existing && existing.length > 0
      ? `${url}/rest/v1/tzs_store_backups?id=eq.main_store`
      : `${url}/rest/v1/tzs_store_backups`,
    {
      method: existing && existing.length > 0 ? 'PATCH' : 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(payload),
    }
  );
  if (!writeRes.ok) throw new Error('HTTP ' + writeRes.status);
}

export async function pullStateFromSupabase(
  supaUrl: string,
  supaKey: string
): Promise<StoreState | null> {
  const url = (supaUrl || '').replace(/\/$/, '');
  const key = supaKey || '';
  if (!url || !key) throw new Error('MISSING_CREDENTIALS');
  const res = await fetch(`${url}/rest/v1/tzs_store_backups?id=eq.main_store&select=payload`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const rows = (await res.json()) as Array<{ payload?: StoreState }>;
  if (rows && rows.length > 0 && rows[0].payload) {
    return {
      ...createSeedState(),
      ...rows[0].payload,
      settings: { ...createSeedState().settings, ...(rows[0].payload.settings || {}) },
      receiptCfg: { ...defaultReceiptCfg(), ...(rows[0].payload.receiptCfg || {}) },
    };
  }
  return null;
}
