import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, firebaseConfig, handleFirestoreError, OperationType } from '../firebase';
import type {
  AuditLogEntry,
  CustomerProfile,
  Debt,
  DebtPayment,
  Expense,
  Invoice,
  Product,
  PurchaseOrder,
  PurchasePayment,
  ReceiptConfig,
  RepairOrder,
  ShiftRecord,
  StaffRole,
  StaffUser,
  StickerPriceMode,
  StoreSettings,
  StoreState,
  Supplier,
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
    summary: clampStr(params.summary, 280) || 'عملية',
    amountUsd: typeof params.amountUsd === 'number' && Number.isFinite(params.amountUsd) ? Number(params.amountUsd) : 0,
    createdAtMs: Date.now(),
    serverCreatedAt: serverTimestamp(),
  };
}

export const STAFF_EMAIL_DOMAIN = 'tzs.store';

export interface CloudSyncReport {
  ok: boolean;
  projectId: string;
  databaseId: string;
  fromCache: boolean;
  latencyMs: number;
  checkedAt: number;
  counts: {
    products: number;
    invoices: number;
    repairs: number;
    expenses: number;
    debts: number;
    suppliers: number;
    purchases: number;
    customers: number;
    staff: number;
  };
  error?: string;
}

export function usernameToAuthEmail(rawInput: string): { username: string; email: string } {
  const trimmed = String(rawInput || '').trim().toLowerCase();
  if (!trimmed) {
    throw new Error('يرجى إدخال اسم المستخدم.');
  }
  if (trimmed.includes('@')) {
    const localPart = trimmed.split('@')[0] || trimmed;
    return { username: localPart.slice(0, 60), email: trimmed.slice(0, 160) };
  }
  if (!/^[a-z0-9._-]{3,32}$/.test(trimmed)) {
    throw new Error('اسم المستخدم يجب أن يتكون من 3 إلى 32 حرفاً أو رقماً بالإنجليزية فقط (مثل admin أو ahmed1).');
  }
  return {
    username: trimmed,
    email: `${trimmed}@${STAFF_EMAIL_DOMAIN}`,
  };
}

export async function checkAdminBootstrapOpen(): Promise<boolean> {
  try {
    const ref = doc(db, 'systemBootstrap', 'admin');
    try {
      const serverSnap = await getDocFromServer(ref);
      return !serverSnap.exists();
    } catch {
      const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseConfig.projectId
      )}/databases/${encodeURIComponent(
        firebaseConfig.firestoreDatabaseId
      )}/documents/systemBootstrap/admin?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
      const res = await fetch(restUrl, { method: 'GET' });
      if (res.status === 404) return true;
      if (res.ok) return false;
      const snap = await getDoc(ref);
      return !snap.exists();
    }
  } catch {
    return false;
  }
}

export async function loginWithUsernamePassword(
  usernameOrEmail: string,
  password: string
): Promise<void> {
  const { email } = usernameToAuthEmail(usernameOrEmail);
  if (!password) {
    throw new Error('يرجى إدخال كلمة المرور.');
  }
  await signInWithEmailAndPassword(auth, email, password);
}

export async function registerInitialAdminCloud(params: {
  displayName: string;
  username: string;
  password: string;
}): Promise<void> {
  const displayName = clampStr(params.displayName, 80);
  if (!displayName) {
    throw new Error('يرجى إدخال اسم المدير.');
  }
  const { username, email } = usernameToAuthEmail(params.username);
  if (email === OWNER_EMAIL) {
    throw new Error('يرجى اختيار اسم مستخدم خاص بالإدارة غير البريد الاحتياطي.');
  }
  if (!params.password || params.password.length < 6) {
    throw new Error('كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل.');
  }

  const isOpen = await checkAdminBootstrapOpen();
  if (!isOpen) {
    throw new Error('تم إعداد حساب المدير مسبقاً لهذا المتجر. سجّل الدخول باسم المستخدم وكلمة المرور.');
  }

  const cred = await createUserWithEmailAndPassword(auth, email, params.password);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', cred.user.uid), {
      uid: cred.user.uid,
      username,
      email,
      displayName,
      role: 'admin' as StaffRole,
      active: true,
      inviteId: '',
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'systemBootstrap', 'admin'), {
      claimed: true,
      serverCreatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    await signOut(auth).catch(() => {});
    throw err;
  }
}

export async function createStaffUserWithPasswordCloud(params: {
  displayName: string;
  username: string;
  password: string;
  role: StaffRole;
  admin: StaffUser;
}): Promise<StaffUser> {
  const displayName = clampStr(params.displayName, 80);
  if (!displayName) {
    throw new Error('يرجى إدخال اسم الموظف.');
  }
  const { username, email } = usernameToAuthEmail(params.username);
  if (!params.password || params.password.length < 6) {
    throw new Error('كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل.');
  }

  const secApp = initializeApp(
    firebaseConfig,
    `staffProv_${Date.now()}_${Math.floor(Math.random() * 10000)}`
  );
  const secAuth = getAuth(secApp);
  let newUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(secAuth, email, params.password);
    newUid = cred.user.uid;
    await signOut(secAuth);
  } finally {
    await deleteApp(secApp).catch(() => {});
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', newUid), {
      uid: newUid,
      username,
      email,
      displayName,
      role: params.role,
      active: true,
      inviteId: '',
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });
    const logPayload = buildAuditPayload({
      actorUid: params.admin.uid,
      actorName: params.admin.displayName,
      actorRole: params.admin.role,
      action: 'CREATE_STAFF_USER',
      targetId: newUid,
      summary: `إنشاء حساب موظف: ${displayName} (@${username}) - ${params.role}`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();

    return {
      uid: newUid,
      username,
      email,
      displayName,
      role: params.role,
      active: true,
      inviteId: '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${newUid}`);
  }
}

export async function verifyLiveCloudSync(): Promise<CloudSyncReport> {
  const started = performance.now();
  try {
    const [cfgSnap, prodCnt, invCnt, repCnt, expCnt, debtCnt, supCnt, purCnt, custCnt, staffCnt] =
      await Promise.all([
        getDocFromServer(doc(db, 'shopConfig', 'main')),
        getCountFromServer(collection(db, 'products')),
        getCountFromServer(collection(db, 'invoices')),
        getCountFromServer(collection(db, 'repairs')),
        getCountFromServer(collection(db, 'expenses')),
        getCountFromServer(collection(db, 'debts')),
        getCountFromServer(collection(db, 'suppliers')).catch(() => ({ data: () => ({ count: 0 }) })),
        getCountFromServer(collection(db, 'purchases')).catch(() => ({ data: () => ({ count: 0 }) })),
        getCountFromServer(collection(db, 'customers')).catch(() => ({ data: () => ({ count: 0 }) })),
        getCountFromServer(collection(db, 'users')),
      ]);
    return {
      ok: true,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      fromCache: cfgSnap.metadata.fromCache,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      checkedAt: Date.now(),
      counts: {
        products: prodCnt.data().count,
        invoices: invCnt.data().count,
        repairs: repCnt.data().count,
        expenses: expCnt.data().count,
        debts: debtCnt.data().count,
        suppliers: supCnt.data().count,
        purchases: purCnt.data().count,
        customers: custCnt.data().count,
        staff: staffCnt.data().count,
      },
    };
  } catch (err) {
    return {
      ok: false,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      fromCache: true,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      checkedAt: Date.now(),
      counts: {
        products: 0,
        invoices: 0,
        repairs: 0,
        expenses: 0,
        debts: 0,
        suppliers: 0,
        purchases: 0,
        customers: 0,
        staff: 0,
      },
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchAdminTeamAndAuditCloud(): Promise<{
  users: StaffUser[];
  invites: TeamInvite[];
  auditLogs: AuditLogEntry[];
}> {
  const [usersSnap, invSnap, logsSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), limit(100))),
    getDocs(query(collection(db, 'teamInvites'), limit(50))),
    getDocs(query(collection(db, 'auditLogs'), orderBy('createdAtMs', 'desc'), limit(80))),
  ]);

  const users = usersSnap.docs.map((d) => d.data() as StaffUser);
  const invites = invSnap.docs.map((d) => d.data() as TeamInvite);
  const auditLogs: AuditLogEntry[] = logsSnap.docs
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

  return { users, invites, auditLogs };
}

export async function ensureStaffProfile(user: User): Promise<StaffUser | null> {
  const emailLower = (user.email || '').trim().toLowerCase();
  if (!emailLower) return null;

  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as StaffUser;
    }

    // Verified Google Owner bootstrap
    if (user.emailVerified && emailLower === OWNER_EMAIL) {
      const profile = {
        uid: user.uid,
        username: 'owner',
        email: emailLower,
        displayName: clampStr(user.displayName || 'صاحب المحل', 80),
        role: 'admin' as StaffRole,
        active: true,
        inviteId: '',
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      };
      const bootRef = doc(db, 'systemBootstrap', 'admin');
      const bootSnap = await getDoc(bootRef);
      const batch = writeBatch(db);
      batch.set(userRef, profile);
      if (!bootSnap.exists()) {
        batch.set(bootRef, {
          claimed: true,
          serverCreatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return {
        uid: profile.uid,
        username: profile.username,
        email: profile.email,
        displayName: profile.displayName,
        role: profile.role,
        active: profile.active,
        inviteId: '',
      };
    }

    // Verified Google employee matching active invite
    if (!user.emailVerified) {
      return null;
    }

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
      username: clampStr(emailLower.split('@')[0], 60),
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
      username: staffProfile.username,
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
    thermalLogoMode: ['grayscale', 'crisp', 'dither'].includes(receiptCfg.thermalLogoMode)
      ? receiptCfg.thermalLogoMode
      : 'crisp',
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
    borderStyle: ['classic', 'boxed', 'compact'].includes(receiptCfg.borderStyle)
      ? receiptCfg.borderStyle
      : 'classic',
    fontSize: ['11', '12', '13'].includes(String(receiptCfg.fontSize))
      ? String(receiptCfg.fontSize)
      : '12',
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
        summary: `تحديث إعدادات المتجر والفاتورة (1$ = ${settings.exchangeRate} ل.س)`,
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'shopConfig/main');
  }
}

export async function updateShopPreferencesCloud(params: {
  patch: Partial<{
    exchangeRate: number;
    primaryCurrency: 'SYP' | 'USD';
    autoPrint: boolean;
    stickerW: number;
    stickerH: number;
  }>;
  fallbackSettings: StoreSettings;
  fallbackReceiptCfg: ReceiptConfig;
  staff: StaffUser;
  auditSummary?: string;
}): Promise<void> {
  const { patch, fallbackSettings, fallbackReceiptCfg, staff, auditSummary } = params;
  const cfgRef = doc(db, 'shopConfig', 'main');
  try {
    const updatePayload: Record<string, unknown> = {
      updatedByUid: clampStr(staff.uid, 128),
      serverUpdatedAt: serverTimestamp(),
    };
    if (typeof patch.exchangeRate === 'number') {
      updatePayload.exchangeRate = Math.max(1, Number(patch.exchangeRate) || 14500);
    }
    if (patch.primaryCurrency === 'USD' || patch.primaryCurrency === 'SYP') {
      updatePayload.primaryCurrency = patch.primaryCurrency;
    }
    if (typeof patch.autoPrint === 'boolean') {
      updatePayload.autoPrint = patch.autoPrint;
    }
    if (typeof patch.stickerW === 'number') {
      updatePayload.stickerW = Math.min(120, Math.max(15, patch.stickerW));
    }
    if (typeof patch.stickerH === 'number') {
      updatePayload.stickerH = Math.min(160, Math.max(15, patch.stickerH));
    }

    try {
      await updateDoc(cfgRef, updatePayload);
    } catch {
      const fullPayload = buildShopConfigPayload(
        fallbackSettings,
        fallbackReceiptCfg,
        staff.uid,
        true,
        true
      );
      await setDoc(cfgRef, fullPayload);
    }

    if (auditSummary) {
      const logPayload = buildAuditPayload({
        actorUid: staff.uid,
        actorName: staff.displayName,
        actorRole: staff.role,
        action: 'UPDATE_CONFIG',
        targetId: 'main',
        summary: auditSummary,
      });
      await setDoc(doc(db, 'auditLogs', logPayload.id), logPayload);
    }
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
    const validStatuses = ['قيد الفحص', 'بانتظار قطعة', 'جاهز للتسليم', 'تم التسليم', 'ملغي'];

    for (const p of localState.products) {
      const id = sanitizeDocId(p.id);
      ops.push({
        ref: doc(db, 'products', id),
        data: {
          id,
          barcode: clampStr(p.barcode, 64) || id,
          name: clampStr(p.name, 140) || 'صنف',
          category: clampStr(p.category, 60) || 'عام',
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
          custName: clampStr(r.custName, 100) || 'زبون',
          custPhone: clampStr(r.custPhone || '', 40),
          device: clampStr(r.device, 120) || 'جهاز',
          imei: clampStr(r.imei || '', 64),
          issue: clampStr(r.issue, 400) || 'صيانة',
          price: Math.max(0, Number(r.price) || 0),
          priceDisplayMode: (['both', 'syp', 'usd', 'none'].includes(String(r.priceDisplayMode))
            ? r.priceDisplayMode
            : 'both') as StickerPriceMode,
          depositUsd: Math.max(0, Number(r.depositUsd) || 0),
          accessories: clampStr(r.accessories || '', 200),
          conditionNote: clampStr(r.conditionNote || '', 240),
          estimatedDelivery: clampStr(r.estimatedDelivery || '', 40),
          partId: clampStr(r.partId || '', 128),
          partCost: Math.max(0, Number(r.partCost) || 0),
          passcode: clampStr(r.passcode || '', 32),
          pattern: clampStr(r.pattern || '', 40),
          checks: Array.isArray(r.checks)
            ? r.checks.slice(0, 20).map((c) => clampStr(c, 60)).filter(Boolean)
            : [],
          status: validStatuses.includes(r.status) ? r.status : 'قيد الفحص',
          billedInvoiceId: clampStr(r.billedInvoiceId || '', 128),
          warrantyDays: Math.max(0, Number(r.warrantyDays) || 14),
          assignedTech: clampStr(r.assignedTech || '', 80),
          createdByUid: staff.uid,
          createdByName: clampStr(staff.displayName, 80) || 'الإدارة',
          createdAtMs: Math.max(1, Number(r.createdAt) || Date.now()),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const inv of localState.invoices) {
      if (!Array.isArray(inv.items) || inv.items.length === 0) continue;
      const validItems = inv.items.filter((it) => it && typeof it === 'object').slice(0, 100);
      if (validItems.length === 0) continue;
      const id = sanitizeDocId(inv.id);
      const sub = validItems.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
      const disc = Math.max(0, Number(inv.discount) || 0);
      const discPct = sub > 0 ? Math.min(100, Math.round((disc / sub) * 1000) / 10) : 0;
      const cMode =
        inv.currencyMode === 'syp' || inv.currencyMode === 'usd' || inv.currencyMode === 'both'
          ? inv.currencyMode
          : 'both';
      ops.push({
        ref: doc(db, 'invoices', id),
        data: {
          id,
          custName: clampStr(inv.custName, 100) || 'زبون نقدي',
          custPhone: clampStr(inv.custPhone || '', 40),
          items: validItems,
          discount: disc,
          discountPct: discPct,
          totalUsd: Math.max(0, Number(inv.totalUsd) || 0),
          payment: clampStr(inv.payment, 60) || 'كاش',
          warrantyDays: Math.max(0, Number(inv.warrantyDays) || 0),
          currencyMode: cMode,
          exchangeRateAtSale: Math.max(1, Number(inv.exchangeRateAtSale) || localState.settings.exchangeRate || 14500),
          repairId: clampStr(inv.repairId || '', 128),
          status: inv.status === 'returned' ? 'returned' : 'active',
          returnReason: clampStr(inv.returnReason || '', 200),
          returnedByUid: clampStr(inv.returnedByUid || '', 128),
          returnedAtMs: Math.max(0, Number(inv.returnedAtMs) || 0),
          createdByUid: staff.uid,
          createdByName: clampStr(staff.displayName, 80) || 'الإدارة',
          createdAtMs: Math.max(1, Number(inv.createdAt) || Date.now()),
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
          title: clampStr(exp.title, 140) || 'مصروف',
          amount: Math.max(0.01, Number(exp.amount) || 0.01),
          createdByUid: staff.uid,
          createdByName: clampStr(staff.displayName, 80) || 'الإدارة',
          createdAtMs: Math.max(1, Number(exp.createdAt) || Date.now()),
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
          name: clampStr(d.name, 100) || 'زبون',
          phone: clampStr(d.phone || '', 40),
          amount: amt,
          paidAmount: paidAmt,
          note: clampStr(d.note || '', 240),
          paid: Boolean(d.paid || paidAmt >= amt),
          payments: Array.isArray(d.payments)
            ? d.payments.filter((p) => p && typeof p === 'object').slice(0, 50)
            : [],
          invoiceId: clampStr(d.invoiceId || '', 128),
          createdByUid: staff.uid,
          createdAtMs: Math.max(1, Number(d.createdAt) || Date.now()),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    // Commit data records in safe batches <= 10 so rules evaluation stays well within batch limits
    for (let i = 0; i < ops.length; i += 10) {
      const chunk = ops.slice(i, i + 10);
      const batch = writeBatch(db);
      for (const op of chunk) {
        batch.set(op.ref, op.data);
      }
      await batch.commit();
    }

    // Commit shopConfig/main with migrationDone=true last
    const cfgPayload = buildShopConfigPayload(
      localState.settings,
      localState.receiptCfg,
      staff.uid,
      true,
      !cfgSnap.exists()
    );
    if (cfgSnap.exists()) {
      await updateDoc(cfgRef, cfgPayload);
    } else {
      await setDoc(cfgRef, cfgPayload);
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
      priceDisplayMode: (['both', 'syp', 'usd', 'none'].includes(String(repair.priceDisplayMode))
        ? repair.priceDisplayMode
        : 'both') as StickerPriceMode,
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
        priceDisplayMode: (['both', 'syp', 'usd', 'none'].includes(String(nextRepair.priceDisplayMode))
          ? nextRepair.priceDisplayMode
          : 'both') as StickerPriceMode,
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
        priceDisplayMode: (['both', 'syp', 'usd', 'none'].includes(String(nextRepair.priceDisplayMode))
          ? nextRepair.priceDisplayMode
          : 'both') as StickerPriceMode,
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
      title: clampStr(expense.title, 140) || 'مصروف',
      amount: Math.max(0.01, expense.amount),
      createdByUid: staff.uid,
      createdByName: clampStr(staff.displayName, 80) || 'موظف',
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

export async function updateExpenseCloud(params: {
  expense: Expense;
  title: string;
  amount: number;
  admin: StaffUser;
}): Promise<void> {
  const id = sanitizeDocId(params.expense.id);
  const nextTitle = clampStr(params.title, 140) || 'مصروف';
  const nextAmount = Math.max(0.01, Number(params.amount) || 0.01);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'expenses', id), {
      title: nextTitle,
      amount: nextAmount,
      serverUpdatedAt: serverTimestamp(),
    });
    const logPayload = buildAuditPayload({
      actorUid: params.admin.uid,
      actorName: params.admin.displayName,
      actorRole: params.admin.role,
      action: 'UPDATE_EXPENSE',
      targetId: id,
      summary: `تعديل مصروف (${id}): ${nextTitle} ($${nextAmount.toFixed(2)})`,
      amountUsd: -nextAmount,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${id}`);
  }
}

export async function deleteExpenseCloud(expense: Expense, admin: StaffUser): Promise<void> {
  const id = sanitizeDocId(expense.id);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'expenses', id));
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'DELETE_EXPENSE',
      targetId: id,
      summary: `حذف مصروف خاطئ: ${expense.title} ($${expense.amount.toFixed(2)})`,
      amountUsd: expense.amount,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `expenses/${id}`);
  }
}

export async function deleteDebtCloud(debt: Debt, admin: StaffUser): Promise<void> {
  const id = sanitizeDocId(debt.id);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'debts', id));
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'DELETE_DEBT',
      targetId: id,
      summary: `حذف سجل دين خاطئ: ${debt.name} ($${debt.amount.toFixed(2)})`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `debts/${id}`);
  }
}

export async function deleteRepairCloud(repair: RepairOrder, admin: StaffUser): Promise<void> {
  const id = sanitizeDocId(repair.id);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'repairs', id));
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'DELETE_REPAIR',
      targetId: id,
      summary: `حذف بطاقة صيانة: ${repair.id} (${repair.device})`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `repairs/${id}`);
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
    for (const pur of state.purchases || []) refs.push(doc(db, 'purchases', sanitizeDocId(pur.id)));
    if (!keepProducts) {
      for (const p of state.products) refs.push(doc(db, 'products', sanitizeDocId(p.id)));
      for (const s of state.suppliers || []) refs.push(doc(db, 'suppliers', sanitizeDocId(s.id)));
      for (const c of state.customers || []) refs.push(doc(db, 'customers', sanitizeDocId(c.id)));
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
          priceDisplayMode: (['both', 'syp', 'usd', 'none'].includes(String(r.priceDisplayMode))
            ? r.priceDisplayMode
            : 'both') as StickerPriceMode,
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

    for (const sup of backup.suppliers || []) {
      const id = sanitizeDocId(sup.id);
      ops.push({
        ref: doc(db, 'suppliers', id),
        data: {
          id,
          name: clampStr(sup.name || 'مورد', 100),
          phone: clampStr(sup.phone || '', 40),
          company: clampStr(sup.company || '', 120),
          address: clampStr(sup.address || '', 180),
          notes: clampStr(sup.notes || '', 240),
          createdByUid: sup.createdByUid || admin.uid,
          createdAtMs: Math.max(1, Number(sup.createdAt) || Date.now()),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const pur of backup.purchases || []) {
      if (!Array.isArray(pur.items) || pur.items.length === 0) continue;
      const id = sanitizeDocId(pur.id);
      const total = Math.max(0, Number(pur.totalUsd) || 0);
      const paid = Math.min(total, Math.max(0, Number(pur.paidUsd) || 0));
      ops.push({
        ref: doc(db, 'purchases', id),
        data: {
          id,
          supplierId: sanitizeDocId(pur.supplierId || 'SUP-1'),
          supplierName: clampStr(pur.supplierName || 'مورد', 100),
          supplierPhone: clampStr(pur.supplierPhone || '', 40),
          invoiceNumber: clampStr(pur.invoiceNumber || '', 64),
          items: pur.items.slice(0, 100),
          totalUsd: total,
          paidUsd: paid,
          paymentMethod: clampStr(pur.paymentMethod || 'كاش', 60),
          payments: Array.isArray(pur.payments) ? pur.payments.slice(0, 50) : [],
          deductFromDrawer: Boolean(pur.deductFromDrawer),
          notes: clampStr(pur.notes || '', 240),
          status: pur.status === 'cancelled' ? 'cancelled' : 'active',
          createdByUid: pur.createdByUid || admin.uid,
          createdByName: clampStr(pur.createdByName || admin.displayName, 80),
          createdAtMs: Math.max(1, Number(pur.createdAt) || Date.now()),
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        },
      });
    }

    for (const cust of backup.customers || []) {
      const id = sanitizeDocId(cust.id);
      ops.push({
        ref: doc(db, 'customers', id),
        data: {
          id,
          name: clampStr(cust.name || 'زبون', 100),
          phone: clampStr(cust.phone || '', 40),
          notes: clampStr(cust.notes || '', 300),
          vip: Boolean(cust.vip),
          updatedByUid: cust.updatedByUid || admin.uid,
          createdAtMs: Math.max(1, Number(cust.createdAt) || Date.now()),
          updatedAtMs: Math.max(1, Number(cust.updatedAt) || Date.now()),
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

export async function batchAdjustStockCloud(params: {
  adjustments: { product: Product; nextStock: number }[];
  admin: StaffUser;
}): Promise<void> {
  const { adjustments, admin } = params;
  const changed = adjustments.filter((a) => a.nextStock !== a.product.stock);
  if (changed.length === 0) return;
  try {
    for (let i = 0; i < changed.length; i += 350) {
      const chunk = changed.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const id = sanitizeDocId(item.product.id);
        batch.update(doc(db, 'products', id), {
          stock: Math.max(0, Math.round(item.nextStock)),
          updatedByUid: admin.uid,
          serverUpdatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    const totalDelta = changed.reduce((s, c) => s + (c.nextStock - c.product.stock), 0);
    const netCostDelta = changed.reduce(
      (s, c) => s + (c.nextStock - c.product.stock) * (c.product.cost || 0),
      0
    );
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'BATCH_STOCK_AUDIT',
      targetId: 'inventory',
      summary: `اعتماد جرد سريع بالباركود (${changed.length} أصناف معدّلة، صافي فرق القطع: ${
        totalDelta >= 0 ? '+' : ''
      }${totalDelta})`,
      amountUsd: netCostDelta,
    });
    await setDoc(doc(db, 'auditLogs', logPayload.id), logPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'products/batch-audit');
  }
}

export async function upsertSupplierCloud(
  supplier: Supplier,
  isNew: boolean,
  admin: StaffUser
): Promise<void> {
  const id = sanitizeDocId(supplier.id);
  const ref = doc(db, 'suppliers', id);
  try {
    const batch = writeBatch(db);
    if (isNew) {
      batch.set(ref, {
        id,
        name: clampStr(supplier.name, 100) || 'مورد',
        phone: clampStr(supplier.phone || '', 40),
        company: clampStr(supplier.company || '', 120),
        address: clampStr(supplier.address || '', 180),
        notes: clampStr(supplier.notes || '', 240),
        createdByUid: admin.uid,
        createdAtMs: supplier.createdAt || Date.now(),
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        name: clampStr(supplier.name, 100) || 'مورد',
        phone: clampStr(supplier.phone || '', 40),
        company: clampStr(supplier.company || '', 120),
        address: clampStr(supplier.address || '', 180),
        notes: clampStr(supplier.notes || '', 240),
        serverUpdatedAt: serverTimestamp(),
      });
    }
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: isNew ? 'CREATE_SUPPLIER' : 'UPDATE_SUPPLIER',
      targetId: id,
      summary: `${isNew ? 'إضافة مورد' : 'تعديل بيانات مورد'}: ${supplier.name}`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `suppliers/${id}`);
  }
}

export async function deleteSupplierCloud(supplier: Supplier, admin: StaffUser): Promise<void> {
  const id = sanitizeDocId(supplier.id);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'suppliers', id));
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'DELETE_SUPPLIER',
      targetId: id,
      summary: `حذف مورد: ${supplier.name}`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `suppliers/${id}`);
  }
}

export async function createPurchaseCloud(params: {
  purchase: PurchaseOrder;
  existingProducts: Product[];
  newProductsToCreate: Product[];
  updateProductCost: boolean;
  expenseRecord: Expense | null;
  admin: StaffUser;
}): Promise<void> {
  const {
    purchase,
    existingProducts,
    newProductsToCreate,
    updateProductCost,
    expenseRecord,
    admin,
  } = params;
  const purId = sanitizeDocId(purchase.id);
  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'purchases', purId), {
      id: purId,
      supplierId: sanitizeDocId(purchase.supplierId),
      supplierName: clampStr(purchase.supplierName, 100) || 'مورد',
      supplierPhone: clampStr(purchase.supplierPhone || '', 40),
      invoiceNumber: clampStr(purchase.invoiceNumber || '', 64),
      items: purchase.items.slice(0, 100),
      totalUsd: Math.max(0, Number(purchase.totalUsd) || 0),
      paidUsd: Math.min(
        Math.max(0, Number(purchase.totalUsd) || 0),
        Math.max(0, Number(purchase.paidUsd) || 0)
      ),
      paymentMethod: clampStr(purchase.paymentMethod, 60) || 'كاش',
      payments: (purchase.payments || []).slice(0, 50),
      deductFromDrawer: Boolean(purchase.deductFromDrawer),
      notes: clampStr(purchase.notes || '', 240),
      status: 'active',
      createdByUid: admin.uid,
      createdByName: clampStr(admin.displayName, 80),
      createdAtMs: purchase.createdAt || Date.now(),
      serverCreatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    const newMap = new Map(newProductsToCreate.map((np) => [np.id, np]));
    const stockAddByProd = new Map<string, { qty: number; unitCostUsd: number }>();
    for (const item of purchase.items) {
      const prev = stockAddByProd.get(item.productId) || { qty: 0, unitCostUsd: item.unitCostUsd };
      stockAddByProd.set(item.productId, {
        qty: prev.qty + Math.max(0, item.qty),
        unitCostUsd: item.unitCostUsd,
      });
    }

    for (const [prodId, info] of stockAddByProd.entries()) {
      const np = newMap.get(prodId);
      const pid = sanitizeDocId(prodId);
      if (np) {
        batch.set(doc(db, 'products', pid), {
          id: pid,
          barcode: clampStr(np.barcode, 64) || pid,
          name: clampStr(np.name, 140) || 'صنف',
          category: clampStr(np.category || 'عام', 60),
          cost: Math.max(0, Number(info.unitCostUsd || np.cost) || 0),
          price: Math.max(0, Number(np.price) || 0),
          stock: Math.max(0, Math.round(info.qty)),
          updatedByUid: admin.uid,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      } else {
        const existing = existingProducts.find((p) => p.id === prodId);
        if (existing) {
          const updateFields: Record<string, unknown> = {
            stock: existing.stock + Math.max(0, Math.round(info.qty)),
            updatedByUid: admin.uid,
            serverUpdatedAt: serverTimestamp(),
          };
          if (updateProductCost && info.unitCostUsd > 0) {
            updateFields.cost = Number(info.unitCostUsd);
          }
          batch.update(doc(db, 'products', pid), updateFields);
        }
      }
    }

    if (expenseRecord && expenseRecord.amount > 0) {
      const expId = sanitizeDocId(expenseRecord.id);
      batch.set(doc(db, 'expenses', expId), {
        id: expId,
        title: clampStr(expenseRecord.title, 140),
        amount: Math.max(0.01, Number(expenseRecord.amount)),
        createdByUid: admin.uid,
        createdByName: clampStr(admin.displayName, 80),
        createdAtMs: expenseRecord.createdAt || Date.now(),
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    }

    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'CREATE_PURCHASE',
      targetId: purId,
      summary: `فاتورة شراء ${purId} من ${purchase.supplierName} (${purchase.items.length} أصناف) — المدفوع $${purchase.paidUsd.toFixed(2)} من $${purchase.totalUsd.toFixed(2)}`,
      amountUsd: -purchase.paidUsd,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchases/${purId}`);
  }
}

export async function recordPurchasePaymentCloud(params: {
  purchase: PurchaseOrder;
  paymentUsd: number;
  method: string;
  note: string;
  expenseRecord: Expense | null;
  admin: StaffUser;
}): Promise<void> {
  const { purchase, paymentUsd, method, note, expenseRecord, admin } = params;
  const purId = sanitizeDocId(purchase.id);
  const nextPaid = Math.min(purchase.totalUsd, Number((purchase.paidUsd + paymentUsd).toFixed(4)));
  const entry: PurchasePayment = {
    id: sanitizeDocId(`PP-${Date.now()}`),
    amountUsd: Number(paymentUsd.toFixed(4)),
    method: clampStr(method || 'كاش', 40),
    note: clampStr(note || 'دفعة للمورد', 100),
    actorName: clampStr(admin.displayName, 80),
    createdAt: Date.now(),
  };
  const nextPayments = [...(purchase.payments || []), entry].slice(-50);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'purchases', purId), {
      paidUsd: nextPaid,
      payments: nextPayments,
      serverUpdatedAt: serverTimestamp(),
    });
    if (expenseRecord && expenseRecord.amount > 0) {
      const expId = sanitizeDocId(expenseRecord.id);
      batch.set(doc(db, 'expenses', expId), {
        id: expId,
        title: clampStr(expenseRecord.title, 140),
        amount: Math.max(0.01, Number(expenseRecord.amount)),
        createdByUid: admin.uid,
        createdByName: clampStr(admin.displayName, 80),
        createdAtMs: expenseRecord.createdAt || Date.now(),
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    }
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'SUPPLIER_PAYMENT',
      targetId: purId,
      summary: `تسديد دفعة للمورد ${purchase.supplierName} (${purId}): $${paymentUsd.toFixed(2)}`,
      amountUsd: -paymentUsd,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `purchases/${purId}`);
  }
}

export async function cancelPurchaseCloud(params: {
  purchase: PurchaseOrder;
  products: Product[];
  admin: StaffUser;
}): Promise<void> {
  const { purchase, products, admin } = params;
  const purId = sanitizeDocId(purchase.id);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'purchases', purId), {
      status: 'cancelled',
      serverUpdatedAt: serverTimestamp(),
    });
    for (const item of purchase.items) {
      const prod = products.find((p) => p.id === item.productId);
      if (prod) {
        batch.update(doc(db, 'products', sanitizeDocId(prod.id)), {
          stock: Math.max(0, prod.stock - Math.max(0, item.qty)),
          updatedByUid: admin.uid,
          serverUpdatedAt: serverTimestamp(),
        });
      }
    }
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'CANCEL_PURCHASE',
      targetId: purId,
      summary: `إلغاء فاتورة شراء ${purId} من ${purchase.supplierName} وعكس الكميات`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `purchases/${purId}`);
  }
}

export async function upsertCustomerCloud(
  customer: CustomerProfile,
  isNew: boolean,
  staff: StaffUser
): Promise<void> {
  const id = sanitizeDocId(customer.id);
  const ref = doc(db, 'customers', id);
  try {
    const batch = writeBatch(db);
    if (isNew) {
      batch.set(ref, {
        id,
        name: clampStr(customer.name, 100) || 'زبون',
        phone: clampStr(customer.phone || '', 40),
        notes: clampStr(customer.notes || '', 300),
        vip: Boolean(customer.vip),
        updatedByUid: staff.uid,
        createdAtMs: customer.createdAt || Date.now(),
        updatedAtMs: customer.updatedAt || Date.now(),
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        name: clampStr(customer.name, 100) || 'زبون',
        phone: clampStr(customer.phone || '', 40),
        notes: clampStr(customer.notes || '', 300),
        vip: Boolean(customer.vip),
        updatedByUid: staff.uid,
        updatedAtMs: Date.now(),
        serverUpdatedAt: serverTimestamp(),
      });
    }
    const logPayload = buildAuditPayload({
      actorUid: staff.uid,
      actorName: staff.displayName,
      actorRole: staff.role,
      action: isNew ? 'CREATE_CUSTOMER' : 'UPDATE_CUSTOMER',
      targetId: id,
      summary: `${isNew ? 'إضافة ملف زبون' : 'تحديث ملف زبون'}: ${customer.name}`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customers/${id}`);
  }
}

export async function deleteCustomerCloud(
  customer: CustomerProfile,
  admin: StaffUser
): Promise<void> {
  const id = sanitizeDocId(customer.id);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'customers', id));
    const logPayload = buildAuditPayload({
      actorUid: admin.uid,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: 'DELETE_CUSTOMER',
      targetId: id,
      summary: `حذف ملف الزبون: ${customer.name}`,
    });
    batch.set(doc(db, 'auditLogs', logPayload.id), logPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `customers/${id}`);
  }
}
