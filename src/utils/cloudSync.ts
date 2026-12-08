import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Debt,
  DebtPayment,
  Expense,
  Invoice,
  Product,
  ReceiptConfig,
  RepairOrder,
  ShiftRecord,
  StaffRole,
  StaffUser,
  StoreSettings,
  StoreState,
  TeamInvite,
} from '../types';
import { defaultReceiptCfg } from './storage';

export const OWNER_EMAIL = 'kremyseer360@gmail.com';
const MIGRATION_FLAG_PREFIX = 'tzs_cloud_migrated_v1_';

export function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  return cleaned || `ID-${Date.now()}`;
}

function clampStr(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

export function buildAuditPayload(params: {
  actorUid: string;
  actorName: string;
  actorRole: StaffRole;
  action: string;
  targetId?: string;
  summary: string;
  amountUsd?: number;
}) {
  const id = sanitizeDocId(`LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`);
  return {
    id,
    actorUid: clampStr(params.actorUid, 128),
    actorName: clampStr(params.actorName || 'موظف', 80),
    actorRole: params.actorRole,
    action: clampStr(params.action, 80),
    targetId: clampStr(params.targetId || '', 128),
    summary: clampStr(params.summary, 280),
    amountUsd: typeof params.amountUsd === 'number' ? Number(params.amountUsd) : 0,
    createdAtMs: Date.now(),
    serverCreatedAt: serverTimestamp(),
  };
}

export async function ensureStaffProfile(user: User): Promise<StaffUser | null> {
  const emailLower = (user.email || '').trim().toLowerCase();
  if (!user.emailVerified || !emailLower) return null;

  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as StaffUser;
      return data;
    }

    if (emailLower === OWNER_EMAIL) {
      const profile = {
        uid: user.uid,
        email: emailLower,
        displayName: clampStr(user.displayName || 'صاحب المحل', 80),
        role: 'admin' as StaffRole,
        active: true,
        inviteId: '',
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      };
      await setDoc(userRef, profile);
      return {
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        role: profile.role,
        active: profile.active,
        inviteId: '',
      };
    }

    // Query active invitation matching user's verified Google email
    const q = query(
      collection(db, 'teamInvites'),
      where('email', '==', emailLower),
      limit(5)
    );
    const invSnaps = await getDocs(q);
    const activeInvite = invSnaps.docs.find((d) => d.data().active === true);
    if (!activeInvite) return null;

    const invData = activeInvite.data() as TeamInvite;
    const staffProfile = {
      uid: user.uid,
      email: emailLower,
      displayName: clampStr(invData.displayName || user.displayName || emailLower.split('@')[0], 80),
      role: invData.role,
      active: true,
      inviteId: activeInvite.id,
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    };
    await setDoc(userRef, staffProfile);
    return {
      uid: staffProfile.uid,
      email: staffProfile.email,
      displayName: staffProfile.displayName,
      role: staffProfile.role,
      active: staffProfile.active,
      inviteId: staffProfile.inviteId,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export function buildShopConfigPayload(
  settings: StoreSettings,
  receiptCfg: ReceiptConfig,
  uid: string,
  migrationDone: boolean,
  isCreate: boolean
) {
  const def = defaultReceiptCfg();
  const base: Record<string, unknown> = {
    exchangeRate: Math.max(1, Number(settings.exchangeRate) || 14500),
    primaryCurrency: settings.primaryCurrency === 'USD' ? 'USD' : 'SYP',
    autoPrint: Boolean(settings.autoPrint),
    privacy: Boolean(settings.privacy),
    shopName: clampStr(receiptCfg.shopName || def.shopName, 80) || 'TZS',
    shopSub: clampStr(receiptCfg.shopSub ?? def.shopSub, 180),
    shopContact: clampStr(receiptCfg.shopContact ?? def.shopContact, 100),
    footerNote: clampStr(receiptCfg.footerNote ?? def.footerNote, 200),
    logoDataUrl: String(receiptCfg.logoDataUrl || '').slice(0, 250000),
    thermalLogoDataUrl: String(receiptCfg.thermalLogoDataUrl || '').slice(0, 250000),
    thermalLogoMode: receiptCfg.thermalLogoMode || 'crisp',
    thermalLogoWidthMm: Math.min(66, Math.max(40, Number(receiptCfg.thermalLogoWidthMm) || 54)),
    thermalDarkness: Math.min(180, Math.max(80, Number(receiptCfg.thermalDarkness) || 115)),
    showLogo: Boolean(receiptCfg.showLogo),
    showCust: Boolean(receiptCfg.showCust),
    showPay: Boolean(receiptCfg.showPay),
    showSyp: Boolean(receiptCfg.showSyp),
    showWarranty: Boolean(receiptCfg.showWarranty),
    showBarcode: Boolean(receiptCfg.showBarcode),
    showCustomQr: Boolean(receiptCfg.showCustomQr),
    qrValue: clampStr(receiptCfg.qrValue || '', 300),
    qrLabel: clampStr(receiptCfg.qrLabel || '', 120),
    borderStyle: receiptCfg.borderStyle || 'classic',
    fontSize: receiptCfg.fontSize || '12',
    stickerW: Math.min(120, Math.max(15, Number(receiptCfg.stickerW) || 40)),
    stickerH: Math.min(160, Math.max(15, Number(receiptCfg.stickerH) || 25)),
    migrationDone,
    updatedByUid: clampStr(uid, 128),
    serverUpdatedAt: serverTimestamp(),
  };
  if (isCreate) {
    base.serverCreatedAt = serverTimestamp();
  }
  return base;
}

export async function saveShopConfigCloud(
  settings: StoreSettings,
  receiptCfg: ReceiptConfig,
  uid: string,
  staff: StaffUser
): Promise<void> {
  const cfgRef = doc(db, 'shopConfig', 'main');
  try {
    const snap = await getDoc(cfgRef);
    const exists = snap.exists();
    const payload = buildShopConfigPayload(
      settings,
      receiptCfg,
      uid,
      Boolean(snap.data()?.migrationDone ?? true),
      !exists
    );
    if (exists) {
      await updateDoc(cfgRef, payload);
    } else {
      await setDoc(cfgRef, payload);
    }
    const logRef = doc(db, 'auditLogs', sanitizeDocId(`LOG-${Date.now()}`));
    await setDoc(
      logRef,
      buildAuditPayload({
        actorUid: uid,
        actorName: staff.displayName,
        actorRole: staff.role,
        action: 'UPDATE_CONFIG',
        targetId: 'main',
        summary: `تحديث الإعدادات وسعر الصرف (1$ = ${settings.exchangeRate} ل.س)`,
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'shopConfig/main');
  }
}

export async function migrateLocalStoreToFirestore(
  localState: StoreState,
  staff: StaffUser
): Promise<boolean> {
  if (staff.role !== 'admin') return false;
  const flagKey = `${MIGRATION_FLAG_PREFIX}${staff.uid}`;
  if (localStorage.getItem(flagKey) === 'done') return false;

  const cfgRef = doc(db, 'shopConfig', 'main');
  try {
    const cfgSnap = await getDoc(cfgRef);
    if (cfgSnap.exists() && cfgSnap.data()?.migrationDone === true) {
      localStorage.setItem(flagKey, 'done');
      return false;
    }

    const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];

    ops.push({
      ref: cfgRef,
      data: buildShopConfigPayload(
        localState.settings,
        localState.receiptCfg,
        staff.uid,
        true,
        !cfgSnap.exists()
      ),
    });

    for (const p of localState.products) {
      const id = sanitizeDocId(p.id);
      ops.push({
        ref: doc(db, 'products', id),
        data: {
          id,
          barcode: clampStr(p.barcode || id, 64),
          name: clampStr(p.name || 'صنف', 140),
          category: clampStr(p.category || 'عام', 60),
          cost: Math.max(0, Number(p.cost) || 0),
          price: Math.max(0, Number(p.price) || 0),
          stock: Math.max(0, Number(p.stock) || 0),
          updatedByUid: staff.uid,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const r of localState.repairs) {
      const id = sanitizeDocId(r.id);
      ops.push({
        ref: doc(db, 'repairs', id),
        data: {
          id,
          custName: clampStr(r.custName || 'زبون', 100),
          custPhone: clampStr(r.custPhone || '', 40),
          device: clampStr(r.device || 'جهاز', 120),
          imei: clampStr(r.imei || '', 64),
          issue: clampStr(r.issue || 'صيانة', 400),
          price: Math.max(0, Number(r.price) || 0),
          depositUsd: Math.max(0, Number(r.depositUsd) || 0),
          accessories: clampStr(r.accessories || '', 200),
          conditionNote: clampStr(r.conditionNote || '', 240),
          estimatedDelivery: clampStr(r.estimatedDelivery || '', 40),
          partId: clampStr(r.partId || '', 128),
          partCost: Math.max(0, Number(r.partCost) || 0),
          passcode: clampStr(r.passcode || '', 32),
          pattern: clampStr(r.pattern || '', 40),
          checks: Array.isArray(r.checks) ? r.checks.slice(0, 20).map((c) => clampStr(c, 60)) : [],
          status: r.status || 'قيد الفحص',
          billedInvoiceId: clampStr(r.billedInvoiceId || '', 128),
          warrantyDays: Math.max(0, Number(r.warrantyDays) || 14),
          assignedTech: clampStr(r.assignedTech || '', 80),
          createdByUid: staff.uid,
          createdByName: clampStr(staff.displayName, 80),
          createdAtMs: r.createdAt || Date.now(),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const inv of localState.invoices) {
      if (!inv.items || inv.items.length === 0) continue;
      const id = sanitizeDocId(inv.id);
      const sub = inv.items.reduce((s, it) => s + (it.price || 0) * (it.qty || 1), 0);
      const disc = Math.max(0, Number(inv.discount) || 0);
      const discPct = sub > 0 ? Math.min(100, Math.round((disc / sub) * 1000) / 10) : 0;
      ops.push({
        ref: doc(db, 'invoices', id),
        data: {
          id,
          custName: clampStr(inv.custName || 'زبون نقدي', 100),
          custPhone: clampStr(inv.custPhone || '', 40),
          items: inv.items.slice(0, 100),
          discount: disc,
          discountPct: discPct,
          totalUsd: Math.max(0, Number(inv.totalUsd) || 0),
          payment: clampStr(inv.payment || 'كاش', 60),
          warrantyDays: Math.max(0, Number(inv.warrantyDays) || 0),
          currencyMode: inv.currencyMode || 'both',
          exchangeRateAtSale: Math.max(1, Number(inv.exchangeRateAtSale) || localState.settings.exchangeRate || 14500),
          repairId: clampStr(inv.repairId || '', 128),
          status: inv.status === 'returned' ? 'returned' : 'active',
          returnReason: clampStr(inv.returnReason || '', 200),
          returnedByUid: clampStr(inv.returnedByUid || '', 128),
          returnedAtMs: Number(inv.returnedAtMs) || 0,
          createdByUid: staff.uid,
          createdByName: clampStr(staff.displayName, 80),
          createdAtMs: inv.createdAt || Date.now(),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const exp of localState.expenses) {
      const id = sanitizeDocId(exp.id);
      ops.push({
        ref: doc(db, 'expenses', id),
        data: {
          id,
          title: clampStr(exp.title || 'مصروف', 140),
          amount: Math.max(0.01, Number(exp.amount) || 0.01),
          createdByUid: staff.uid,
          createdByName: clampStr(staff.displayName, 80),
          createdAtMs: exp.createdAt || Date.now(),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const d of localState.debts) {
      const id = sanitizeDocId(d.id);
      const amt = Math.max(0, Number(d.amount) || 0);
      const paidAmt = d.paid ? amt : Math.min(amt, Math.max(0, Number(d.paidAmount) || 0));
      ops.push({
        ref: doc(db, 'debts', id),
        data: {
          id,
          name: clampStr(d.name || 'زبون', 100),
          phone: clampStr(d.phone || '', 40),
          amount: amt,
          paidAmount: paidAmt,
          note: clampStr(d.note || '', 240),
          paid: Boolean(d.paid || paidAmt >= amt),
          payments: Array.isArray(d.payments) ? d.payments.slice(0, 50) : [],
          invoiceId: clampStr(d.invoiceId || '', 128),
          createdByUid: staff.uid,
          createdAtMs: d.createdAt || Date.now(),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    // Commit in safe chunks <= 400
    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        batch.set(op.ref, op.data);
      }
      await batch.commit();
    }

    localStorage.setItem(flagKey, 'done');
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'migration');
  }
}

export async function upsertProductCloud(
  product: Product,
  isNew: boolean,
  staff: StaffUser
): Promise<void> {
  const id = sanitizeDocId(product.id);
  const ref = doc(db, 'products', id);
  try {
    if (isNew) {
      await setDoc(ref, {
        id,
        barcode: clampStr(product.barcode, 64),
        name: clampStr(product.name, 140),
        category: clampStr(product.category || 'إكسسوارات', 60),
        cost: Math.max(0, Number(product.cost) || 0),
        price: Math.max(0, Number(product.price) || 0),
        stock: Math.max(0, Number(product.stock) || 0),
        updatedByUid: staff.uid,
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        barcode: clampStr(product.barcode, 64),
        name: clampStr(product.name, 140),
        category: clampStr(product.category || 'إكسسوارات', 60),
        cost: Math.max(0, Number(product.cost) || 0),
        price: Math.max(0, Number(product.price) || 0),
        stock: Math.max(0, Number(product.stock) || 0),
        updatedByUid: staff.uid,
        serverUpdatedAt: serverTimestamp(),
      });
    }
    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: isNew ? 'CREATE_PRODUCT' : 'UPDATE_PRODUCT',
      targetId: id,
      summary: `${isNew ? 'إضافة صنف' : 'تعديل صنف'}: ${product.name} (سعر $${product.price.toFixed(2)} | كمية ${product.stock})`,
      amountUsd: product.price,
    });
    await setDoc(doc(db, 'auditLogs', logPayload.id), logPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${id}`);
  }
}

export async function deleteProductCloud(product: Product, staff: StaffUser): Promise<void> {
  const id = sanitizeDocId(product.id);
  try {
    await deleteDoc(doc(db, 'products', id));
    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'DELETE_PRODUCT',
      targetId: id,
      summary: `حذف الصنف من المستودع: ${product.name}`,
    });
    await setDoc(doc(db, 'auditLogs', logPayload.id), logPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${id}`);
  }
}

export async function checkoutSaleCloud(params: {
  invoice: Invoice;
  products: Product[];
  debt: Debt | null;
  staff: StaffUser;
}): Promise<void> {
  const { invoice, products, debt, staff } = params;
  const invId = sanitizeDocId(invoice.id);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'invoices', invId), {
      id: invId,
      custName: clampStr(invoice.custName, 100),
      custPhone: clampStr(invoice.custPhone || '', 40),
      items: invoice.items.slice(0, 100),
      discount: Math.max(0, invoice.discount),
      discountPct: Math.min(100, Math.max(0, invoice.discountPct || 0)),
      totalUsd: Math.max(0, invoice.totalUsd),
      payment: clampStr(invoice.payment, 60),
      warrantyDays: Math.max(0, invoice.warrantyDays),
      currencyMode: invoice.currencyMode || 'both',
      exchangeRateAtSale: Math.max(1, invoice.exchangeRateAtSale || 14500),
      repairId: clampStr(invoice.repairId || '', 128),
      status: 'active',
      returnReason: '',
      returnedByUid: '',
      returnedAtMs: 0,
      createdByUid: staff.uid,
      createdByName: clampStr(staff.displayName, 80),
      createdAtMs: invoice.createdAt,
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    for (const item of invoice.items) {
      if (item.isService) continue;
      const prod = products.find((p) => p.id === item.id);
      if (prod) {
        const nextStock = Math.max(0, prod.stock - item.qty);
        batch.update(doc(db, 'products', sanitizeDocId(prod.id)), {
          stock: nextStock,
          updatedByUid: staff.uid,
          serverUpdatedAt: serverTimestamp(),
        });
      }
    }

    if (debt) {
      const debtId = sanitizeDocId(debt.id);
      batch.set(doc(db, 'debts', debtId), {
        id: debtId,
        name: clampStr(debt.name, 100),
        phone: clampStr(debt.phone || '', 40),
        amount: Math.max(0, debt.amount),
        paidAmount: 0,
        note: clampStr(debt.note || '', 240),
        paid: false,
        payments: [],
        invoiceId: invId,
        createdByUid: staff.uid,
        createdAtMs: debt.createdAt,
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    }

    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'CREATE_INVOICE',
      targetId: invId,
      summary: `إصدار فاتورة ${invId} للزبون ${invoice.custName} (${invoice.payment})`,
      amountUsd: invoice.totalUsd,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invoices/${invId}`);
  }
}

export async function returnInvoiceCloud(params: {
  invoice: Invoice;
  reason: string;
  products: Product[];
  debts: Debt[];
  staff: StaffUser;
}): Promise<void> {
  const { invoice, reason, products, debts, staff } = params;
  const invId = sanitizeDocId(invoice.id);
  try {
    const batch = writeBatch(db);
    const now = Date.now();

    batch.update(doc(db, 'invoices', invId), {
      status: 'returned',
      returnReason: clampStr(reason || 'مرتجع عميل', 200),
      returnedByUid: staff.uid,
      returnedAtMs: now,
      serverUpdatedAt: serverTimestamp(),
    });

    // Restore stock for non-service items
    for (const item of invoice.items) {
      if (item.isService) continue;
      const prod = products.find((p) => p.id === item.id);
      if (prod) {
        batch.update(doc(db, 'products', sanitizeDocId(prod.id)), {
          stock: prod.stock + item.qty,
          updatedByUid: staff.uid,
          serverUpdatedAt: serverTimestamp(),
        });
      }
    }

    // Cancel linked debt if present
    const linkedDebt = debts.find((d) => d.invoiceId === invId || d.note.includes(invId));
    if (linkedDebt && !linkedDebt.paid) {
      batch.update(doc(db, 'debts', sanitizeDocId(linkedDebt.id)), {
        amount: 0,
        paidAmount: 0,
        paid: true,
        note: clampStr(`ملغاة بمرتجع ${invId}`, 240),
        serverUpdatedAt: serverTimestamp(),
      });
    }

    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'RETURN_INVOICE',
      targetId: invId,
      summary: `مرتجع فاتورة ${invId} — السبب: ${reason || 'مرتجع'}`,
      amountUsd: -invoice.totalUsd,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invoices/${invId}`);
  }
}

export async function createRepairCloud(params: {
  repair: RepairOrder;
  reservedPart: Product | null;
  staff: StaffUser;
}): Promise<void> {
  const { repair, reservedPart, staff } = params;
  const repId = sanitizeDocId(repair.id);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'repairs', repId), {
      id: repId,
      custName: clampStr(repair.custName, 100),
      custPhone: clampStr(repair.custPhone || '', 40),
      device: clampStr(repair.device, 120),
      imei: clampStr(repair.imei || '', 64),
      issue: clampStr(repair.issue, 400),
      price: Math.max(0, repair.price),
      depositUsd: Math.max(0, repair.depositUsd || 0),
      accessories: clampStr(repair.accessories || '', 200),
      conditionNote: clampStr(repair.conditionNote || '', 240),
      estimatedDelivery: clampStr(repair.estimatedDelivery || '', 40),
      partId: clampStr(repair.partId || '', 128),
      partCost: Math.max(0, repair.partCost || 0),
      passcode: clampStr(repair.passcode || '', 32),
      pattern: clampStr(repair.pattern || '', 40),
      checks: (repair.checks || []).slice(0, 20).map((c) => clampStr(c, 60)),
      status: repair.status,
      billedInvoiceId: '',
      warrantyDays: Math.max(0, repair.warrantyDays || 14),
      assignedTech: clampStr(repair.assignedTech || '', 80),
      createdByUid: staff.uid,
      createdByName: clampStr(staff.displayName, 80),
      createdAtMs: repair.createdAt,
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    if (reservedPart && reservedPart.stock > 0) {
      batch.update(doc(db, 'products', sanitizeDocId(reservedPart.id)), {
        stock: reservedPart.stock - 1,
        updatedByUid: staff.uid,
        serverUpdatedAt: serverTimestamp(),
      });
    }

    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'CREATE_REPAIR',
      targetId: repId,
      summary: `استلام جهاز صيانة ${repId}: ${repair.device} (${repair.custName})`,
      amountUsd: repair.depositUsd || 0,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `repairs/${repId}`);
  }
}

export async function updateRepairCloud(params: {
  prevRepair: RepairOrder;
  nextRepair: RepairOrder;
  products: Product[];
  staff: StaffUser;
  actionSummary: string;
}): Promise<void> {
  const { prevRepair, nextRepair, products, staff, actionSummary } = params;
  const repId = sanitizeDocId(nextRepair.id);
  try {
    const batch = writeBatch(db);
    const repRef = doc(db, 'repairs', repId);

    if (staff.role === 'cashier') {
      batch.update(repRef, {
        status: nextRepair.status,
        billedInvoiceId: clampStr(nextRepair.billedInvoiceId || '', 128),
        warrantyDays: Math.max(0, nextRepair.warrantyDays ?? 14),
        serverUpdatedAt: serverTimestamp(),
      });
    } else if (staff.role === 'technician') {
      batch.update(repRef, {
        status: nextRepair.status,
        issue: clampStr(nextRepair.issue, 400),
        price: Math.max(0, nextRepair.price),
        partId: clampStr(nextRepair.partId || '', 128),
        partCost: Math.max(0, nextRepair.partCost || 0),
        checks: (nextRepair.checks || []).slice(0, 20).map((c) => clampStr(c, 60)),
        accessories: clampStr(nextRepair.accessories || '', 200),
        conditionNote: clampStr(nextRepair.conditionNote || '', 240),
        estimatedDelivery: clampStr(nextRepair.estimatedDelivery || '', 40),
        assignedTech: clampStr(nextRepair.assignedTech || '', 80),
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      batch.update(repRef, {
        custName: clampStr(nextRepair.custName, 100),
        custPhone: clampStr(nextRepair.custPhone || '', 40),
        device: clampStr(nextRepair.device, 120),
        imei: clampStr(nextRepair.imei || '', 64),
        issue: clampStr(nextRepair.issue, 400),
        price: Math.max(0, nextRepair.price),
        depositUsd: Math.max(0, nextRepair.depositUsd || 0),
        accessories: clampStr(nextRepair.accessories || '', 200),
        conditionNote: clampStr(nextRepair.conditionNote || '', 240),
        estimatedDelivery: clampStr(nextRepair.estimatedDelivery || '', 40),
        partId: clampStr(nextRepair.partId || '', 128),
        partCost: Math.max(0, nextRepair.partCost || 0),
        passcode: clampStr(nextRepair.passcode || '', 32),
        pattern: clampStr(nextRepair.pattern || '', 40),
        checks: (nextRepair.checks || []).slice(0, 20).map((c) => clampStr(c, 60)),
        status: nextRepair.status,
        billedInvoiceId: clampStr(nextRepair.billedInvoiceId || '', 128),
        warrantyDays: Math.max(0, nextRepair.warrantyDays ?? 14),
        assignedTech: clampStr(nextRepair.assignedTech || '', 80),
        serverUpdatedAt: serverTimestamp(),
      });
    }

    // Handle spare part stock transitions safely
    const cancelledNow = prevRepair.status !== 'ملغي' && nextRepair.status === 'ملغي';
    if (cancelledNow && prevRepair.partId && staff.role === 'admin') {
      const oldPart = products.find((p) => p.id === prevRepair.partId);
      if (oldPart) {
        batch.update(doc(db, 'products', sanitizeDocId(oldPart.id)), {
          stock: oldPart.stock + 1,
          updatedByUid: staff.uid,
          serverUpdatedAt: serverTimestamp(),
        });
      }
    } else if (!cancelledNow && prevRepair.partId !== nextRepair.partId) {
      if (prevRepair.partId && staff.role === 'admin') {
        const oldPart = products.find((p) => p.id === prevRepair.partId);
        if (oldPart) {
          batch.update(doc(db, 'products', sanitizeDocId(oldPart.id)), {
            stock: oldPart.stock + 1,
            updatedByUid: staff.uid,
            serverUpdatedAt: serverTimestamp(),
          });
        }
      }
      if (nextRepair.partId) {
        const newPart = products.find((p) => p.id === nextRepair.partId);
        if (newPart && newPart.stock > 0) {
          batch.update(doc(db, 'products', sanitizeDocId(newPart.id)), {
            stock: newPart.stock - 1,
            updatedByUid: staff.uid,
            serverUpdatedAt: serverTimestamp(),
          });
        }
      }
    }

    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'UPDATE_REPAIR',
      targetId: repId,
      summary: actionSummary,
      amountUsd: nextRepair.price,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `repairs/${repId}`);
  }
}

export async function billRepairCloud(params: {
  repair: RepairOrder;
  invoice: Invoice;
  debt: Debt | null;
  staff: StaffUser;
}): Promise<void> {
  const { repair, invoice, debt, staff } = params;
  const repId = sanitizeDocId(repair.id);
  const invId = sanitizeDocId(invoice.id);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'invoices', invId), {
      id: invId,
      custName: clampStr(invoice.custName, 100),
      custPhone: clampStr(invoice.custPhone || '', 40),
      items: invoice.items.slice(0, 100),
      discount: Math.max(0, invoice.discount),
      discountPct: 0,
      totalUsd: Math.max(0, invoice.totalUsd),
      payment: clampStr(invoice.payment, 60),
      warrantyDays: Math.max(0, invoice.warrantyDays),
      currencyMode: invoice.currencyMode || 'both',
      exchangeRateAtSale: Math.max(1, invoice.exchangeRateAtSale || 14500),
      repairId: repId,
      status: 'active',
      returnReason: '',
      returnedByUid: '',
      returnedAtMs: 0,
      createdByUid: staff.uid,
      createdByName: clampStr(staff.displayName, 80),
      createdAtMs: invoice.createdAt,
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'repairs', repId), {
      status: 'تم التسليم',
      billedInvoiceId: invId,
      warrantyDays: Math.max(0, invoice.warrantyDays),
      serverUpdatedAt: serverTimestamp(),
    });

    if (debt) {
      const debtId = sanitizeDocId(debt.id);
      batch.set(doc(db, 'debts', debtId), {
        id: debtId,
        name: clampStr(debt.name, 100),
        phone: clampStr(debt.phone || '', 40),
        amount: Math.max(0, debt.amount),
        paidAmount: Math.max(0, debt.paidAmount || 0),
        note: clampStr(debt.note || '', 240),
        paid: Boolean(debt.paid),
        payments: [],
        invoiceId: invId,
        createdByUid: staff.uid,
        createdAtMs: debt.createdAt,
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    }

    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'BILL_REPAIR',
      targetId: invId,
      summary: `تسليم وفوترة صيانة ${repId} بفاتورة ${invId} (${invoice.payment})`,
      amountUsd: invoice.totalUsd,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `repairs/${repId}`);
  }
}

export async function addExpenseCloud(expense: Expense, staff: StaffUser): Promise<void> {
  const id = sanitizeDocId(expense.id);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'expenses', id), {
      id,
      title: clampStr(expense.title, 140),
      amount: Math.max(0.01, expense.amount),
      createdByUid: staff.uid,
      createdByName: clampStr(staff.displayName, 80),
      createdAtMs: expense.createdAt,
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });
    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'ADD_EXPENSE',
      targetId: id,
      summary: `مصروف: ${expense.title}`,
      amountUsd: -expense.amount,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `expenses/${id}`);
  }
}

export async function recordDebtPaymentCloud(params: {
  debt: Debt;
  paymentUsd: number;
  note: string;
  staff: StaffUser;
}): Promise<void> {
  const { debt, paymentUsd, note, staff } = params;
  const id = sanitizeDocId(debt.id);
  const prevPaid = typeof debt.paidAmount === 'number' ? debt.paidAmount : debt.paid ? debt.amount : 0;
  const nextPaid = Math.min(debt.amount, Number((prevPaid + paymentUsd).toFixed(4)));
  const isNowPaid = nextPaid >= debt.amount - 0.005;
  const finalPaid = isNowPaid ? debt.amount : nextPaid;

  const entry: DebtPayment = {
    id: sanitizeDocId(`DP-${Date.now()}`),
    amountUsd: Number(paymentUsd.toFixed(4)),
    note: clampStr(note || 'دفعة نقدية', 100),
    actorName: clampStr(staff.displayName, 80),
    createdAt: Date.now(),
  };
  const nextPayments = [...(debt.payments || []), entry].slice(-50);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'debts', id), {
      paidAmount: finalPaid,
      paid: isNowPaid,
      payments: nextPayments,
      serverUpdatedAt: serverTimestamp(),
    });
    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'DEBT_PAYMENT',
      targetId: id,
      summary: `تحصيل دفعة دين من ${debt.name}: $${paymentUsd.toFixed(2)}`,
      amountUsd: paymentUsd,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `debts/${id}`);
  }
}

export async function openShiftCloud(openingCashUsd: number, staff: StaffUser): Promise<void> {
  const id = sanitizeDocId(`SH-${Date.now()}`);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'shifts', id), {
      id,
      openedByUid: staff.uid,
      openedByName: clampStr(staff.displayName, 80),
      openingCashUsd: Math.max(0, openingCashUsd),
      openedAtMs: Date.now(),
      status: 'open',
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });
    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'OPEN_SHIFT',
      targetId: id,
      summary: `فتح وردية صندوق برصيد افتتاحي $${openingCashUsd.toFixed(2)}`,
      amountUsd: openingCashUsd,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shifts/${id}`);
  }
}

export async function closeShiftCloud(params: {
  shift: ShiftRecord;
  closingCashUsd: number;
  expectedCashUsd: number;
  notes: string;
  staff: StaffUser;
}): Promise<void> {
  const { shift, closingCashUsd, expectedCashUsd, notes, staff } = params;
  const id = sanitizeDocId(shift.id);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'shifts', id), {
      status: 'closed',
      closedByUid: staff.uid,
      closedByName: clampStr(staff.displayName, 80),
      closingCashUsd: Math.max(0, closingCashUsd),
      expectedCashUsd: Number(expectedCashUsd.toFixed(2)),
      closedAtMs: Date.now(),
      notes: clampStr(notes, 240),
      serverUpdatedAt: serverTimestamp(),
    });
    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: 'CLOSE_SHIFT',
      targetId: id,
      summary: `إغلاق وردية الصندوق (الفعلي $${closingCashUsd.toFixed(2)} | المتوقع $${expectedCashUsd.toFixed(2)})`,
      amountUsd: closingCashUsd,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `shifts/${id}`);
  }
}

export async function upsertTeamInviteCloud(params: {
  id?: string;
  email: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  admin: StaffUser;
}): Promise<void> {
  const id = sanitizeDocId(params.id || `INVITE-${Date.now()}`);
  const emailLower = params.email.trim().toLowerCase();
  try {
    if (params.id) {
      await updateDoc(doc(db, 'teamInvites', id), {
        email: clampStr(emailLower, 160),
        displayName: clampStr(params.displayName, 80),
        role: params.role,
        active: params.active,
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'teamInvites', id), {
        id,
        email: clampStr(emailLower, 160),
        displayName: clampStr(params.displayName, 80),
        role: params.role,
        active: params.active,
        createdByUid: params.admin.uid,
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    }
    const logPayload = buildAuditPayload({
      actorUid: params.admin.uid,
      actorName: params.admin.displayName,
      actorRole: params.admin.role,
      action: 'MANAGE_TEAM_INVITE',
      targetId: id,
      summary: `${params.id ? 'تعديل' : 'إضافة'} صلاحية موظف: ${params.displayName} (${emailLower}) - ${params.role}`,
    });
    await setDoc(doc(db, 'auditLogs', logPayload.id), logPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `teamInvites/${id}`);
  }
}

export async function updateStaffUserCloud(params: {
  user: StaffUser;
  role: StaffRole;
  active: boolean;
  admin: StaffUser;
}): Promise<void> {
  const id = sanitizeDocId(params.user.uid);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', id), {
      displayName: clampStr(params.user.displayName, 80),
      role: params.role,
      active: params.active,
      serverUpdatedAt: serverTimestamp(),
    });
    if (params.user.inviteId) {
      batch.update(doc(db, 'teamInvites', sanitizeDocId(params.user.inviteId)), {
        email: clampStr(params.user.email, 160),
        displayName: clampStr(params.user.displayName, 80),
        role: params.role,
        active: params.active,
        serverUpdatedAt: serverTimestamp(),
      });
    }
    const logPayload = buildAuditPayload({
      actorUid: params.admin.uid,
      actorName: params.admin.displayName,
      actorRole: params.admin.role,
      action: 'UPDATE_STAFF_ROLE',
      targetId: id,
      summary: `تحديث صلاحية ${params.user.displayName}: ${params.role} (${params.active ? 'مفعل' : 'موقوف'})`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${id}`);
  }
}

export async function deleteTeamInviteCloud(inviteId: string, admin: StaffUser): Promise<void> {
  const id = sanitizeDocId(inviteId);
  try {
    await deleteDoc(doc(db, 'teamInvites', id));
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'DELETE_TEAM_INVITE',
      targetId: id,
      summary: `حذف دعوة موظف (${id})`,
    });
    await setDoc(doc(db, 'auditLogs', logPayload.id), logPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `teamInvites/${id}`);
  }
}

export async function clearStoreCloud(params: {
  keepProducts: boolean;
  state: StoreState;
  admin: StaffUser;
}): Promise<void> {
  const { keepProducts, state, admin } = params;
  try {
    const refs: ReturnType<typeof doc>[] = [];
    for (const inv of state.invoices) refs.push(doc(db, 'invoices', sanitizeDocId(inv.id)));
    for (const rep of state.repairs) refs.push(doc(db, 'repairs', sanitizeDocId(rep.id)));
    for (const exp of state.expenses) refs.push(doc(db, 'expenses', sanitizeDocId(exp.id)));
    for (const d of state.debts) refs.push(doc(db, 'debts', sanitizeDocId(d.id)));
    if (!keepProducts) {
      for (const p of state.products) refs.push(doc(db, 'products', sanitizeDocId(p.id)));
    }

    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const r of refs.slice(i, i + 400)) {
        batch.delete(r);
      }
      await batch.commit();
    }

    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: keepProducts ? 'RESET_LEDGER' : 'RESET_ALL',
      targetId: 'store',
      summary: keepProducts
        ? 'تصفير الفواتير والصيانة والمالية مع الإبقاء على المستودع'
        : 'تصفير جميع بيانات المتجر بالكامل',
    });
    await setDoc(doc(db, 'auditLogs', logPayload.id), logPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'store/reset');
  }
}

export async function restoreBackupCloud(
  backup: StoreState,
  admin: StaffUser
): Promise<void> {
  try {
    const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
    const cfgRef = doc(db, 'shopConfig', 'main');
    const cfgSnap = await getDoc(cfgRef);
    ops.push({
      ref: cfgRef,
      data: buildShopConfigPayload(
        backup.settings,
        backup.receiptCfg,
        admin.uid,
        true,
        !cfgSnap.exists()
      ),
    });

    for (const p of backup.products) {
      const id = sanitizeDocId(p.id);
      ops.push({
        ref: doc(db, 'products', id),
        data: {
          id,
          barcode: clampStr(p.barcode || id, 64),
          name: clampStr(p.name || 'صنف', 140),
          category: clampStr(p.category || 'عام', 60),
          cost: Math.max(0, Number(p.cost) || 0),
          price: Math.max(0, Number(p.price) || 0),
          stock: Math.max(0, Number(p.stock) || 0),
          updatedByUid: admin.uid,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const r of backup.repairs) {
      const id = sanitizeDocId(r.id);
      ops.push({
        ref: doc(db, 'repairs', id),
        data: {
          id,
          custName: clampStr(r.custName || 'زبون', 100),
          custPhone: clampStr(r.custPhone || '', 40),
          device: clampStr(r.device || 'جهاز', 120),
          imei: clampStr(r.imei || '', 64),
          issue: clampStr(r.issue || 'صيانة', 400),
          price: Math.max(0, Number(r.price) || 0),
          depositUsd: Math.max(0, Number(r.depositUsd) || 0),
          accessories: clampStr(r.accessories || '', 200),
          conditionNote: clampStr(r.conditionNote || '', 240),
          estimatedDelivery: clampStr(r.estimatedDelivery || '', 40),
          partId: clampStr(r.partId || '', 128),
          partCost: Math.max(0, Number(r.partCost) || 0),
          passcode: clampStr(r.passcode || '', 32),
          pattern: clampStr(r.pattern || '', 40),
          checks: Array.isArray(r.checks) ? r.checks.slice(0, 20).map((c) => clampStr(c, 60)) : [],
          status: r.status || 'قيد الفحص',
          billedInvoiceId: clampStr(r.billedInvoiceId || '', 128),
          warrantyDays: Math.max(0, Number(r.warrantyDays) || 14),
          assignedTech: clampStr(r.assignedTech || '', 80),
          createdByUid: r.createdByUid || admin.uid,
          createdByName: clampStr(r.createdByName || admin.displayName, 80),
          createdAtMs: r.createdAt || Date.now(),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const inv of backup.invoices) {
      if (!inv.items || inv.items.length === 0) continue;
      const id = sanitizeDocId(inv.id);
      const sub = inv.items.reduce((s, it) => s + (it.price || 0) * (it.qty || 1), 0);
      const disc = Math.max(0, Number(inv.discount) || 0);
      const discPct = sub > 0 ? Math.min(100, Math.round((disc / sub) * 1000) / 10) : 0;
      ops.push({
        ref: doc(db, 'invoices', id),
        data: {
          id,
          custName: clampStr(inv.custName || 'زبون نقدي', 100),
          custPhone: clampStr(inv.custPhone || '', 40),
          items: inv.items.slice(0, 100),
          discount: disc,
          discountPct: discPct,
          totalUsd: Math.max(0, Number(inv.totalUsd) || 0),
          payment: clampStr(inv.payment || 'كاش', 60),
          warrantyDays: Math.max(0, Number(inv.warrantyDays) || 0),
          currencyMode: inv.currencyMode || 'both',
          exchangeRateAtSale: Math.max(
            1,
            Number(inv.exchangeRateAtSale) || backup.settings.exchangeRate || 14500
          ),
          repairId: clampStr(inv.repairId || '', 128),
          status: inv.status === 'returned' ? 'returned' : 'active',
          returnReason: clampStr(inv.returnReason || '', 200),
          returnedByUid: clampStr(inv.returnedByUid || '', 128),
          returnedAtMs: Number(inv.returnedAtMs) || 0,
          createdByUid: inv.createdByUid || admin.uid,
          createdByName: clampStr(inv.createdByName || admin.displayName, 80),
          createdAtMs: inv.createdAt || Date.now(),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const exp of backup.expenses) {
      const id = sanitizeDocId(exp.id);
      ops.push({
        ref: doc(db, 'expenses', id),
        data: {
          id,
          title: clampStr(exp.title || 'مصروف', 140),
          amount: Math.max(0.01, Number(exp.amount) || 0.01),
          createdByUid: exp.createdByUid || admin.uid,
          createdByName: clampStr(exp.createdByName || admin.displayName, 80),
          createdAtMs: exp.createdAt || Date.now(),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const d of backup.debts) {
      const id = sanitizeDocId(d.id);
      const amt = Math.max(0, Number(d.amount) || 0);
      const paidAmt = d.paid ? amt : Math.min(amt, Math.max(0, Number(d.paidAmount) || 0));
      ops.push({
        ref: doc(db, 'debts', id),
        data: {
          id,
          name: clampStr(d.name || 'زبون', 100),
          phone: clampStr(d.phone || '', 40),
          amount: amt,
          paidAmount: paidAmt,
          note: clampStr(d.note || '', 240),
          paid: Boolean(d.paid || paidAmt >= amt),
          payments: Array.isArray(d.payments) ? d.payments.slice(0, 50) : [],
          invoiceId: clampStr(d.invoiceId || '', 128),
          createdByUid: d.createdByUid || admin.uid,
          createdAtMs: d.createdAt || Date.now(),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 400)) {
        batch.set(op.ref, op.data);
      }
      await batch.commit();
    }

    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'RESTORE_BACKUP',
      targetId: 'store',
      summary: `استعادة نسخة احتياطية (${backup.products.length} صنف، ${backup.invoices.length} فاتورة)`,
    });
    await setDoc(doc(db, 'auditLogs', logPayload.id), logPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'store/restore');
  }
}
