import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  FileSpreadsheet,
  FolderOpen,
  MonitorDown,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  Upload,
  Volume2,
  Wifi,
} from 'lucide-react';
import type { AutoBackupSettings, ReceiptConfig, StaffUser, StoreState, ThermalLogoMode } from '../../types';
import {
  deleteAutoBackupSnapshot,
  exportDebtsCsv,
  exportExpensesCsv,
  exportInvoicesCsv,
  exportPurchasesCsv,
  exportRepairsCsv,
  listAutoBackupSnapshots,
  loadAutoBackupConfig,
  saveAutoBackupConfig,
  saveAutoBackupSnapshot,
  type AutoBackupSnapshot,
} from '../../utils/autoBackup';
import type { CloudSyncReport } from '../../utils/cloudSync';
import {
  getScreenLogoUrl,
  getThermalLogoUrl,
  processLogoForThermal,
  processUploadedLogoTransparent,
  TZS_TRANSPARENT_LOGO,
} from '../../utils/logoProcessor';
import { buildCustomReceiptHtml, calibrateZebraPrinter } from '../../utils/printEngine';
import {
  checkPrinterBridgeHealth,
  downloadWindowsPrintBridge,
  isDesktopExeApp,
  loadPrinterBridgeConfig,
  savePrinterBridgeConfig,
  type BridgeHealthResponse,
  type LocalPrinterBridgeConfig,
} from '../../utils/printerBridge';
import { playAccountingSound } from '../../utils/soundEngine';
import { PWAInstallButton } from '../PWAInstallButton';

interface SettingsViewProps {
  state: StoreState;
  staff: StaffUser;
  cloudStatus: string;
  lastSyncAt: number | null;
  syncReport: CloudSyncReport | null;
  checkingSync: boolean;
  onVerifyCloudSync: () => Promise<void>;
  onSaveReceiptCfg: (cfg: ReceiptConfig) => void;
  onPrintTestReceipt: (cfg: ReceiptConfig) => void;
  onPrintTestSticker: (cfg: ReceiptConfig) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onRestoreBackupJson: (jsonStr: string) => Promise<void>;
  onRequestResetDemo: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'warn') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  staff,
  cloudStatus,
  lastSyncAt,
  syncReport,
  checkingSync,
  onVerifyCloudSync,
  onSaveReceiptCfg,
  onPrintTestReceipt,
  onPrintTestSticker,
  onExportBackup,
  onImportBackup,
  onRestoreBackupJson,
  onRequestResetDemo,
  onNotify,
}) => {
  const [cfg, setCfg] = useState<ReceiptConfig>(state.receiptCfg);
  const [previewHtml, setPreviewHtml] = useState('');
  const [bridgeCfg, setBridgeCfg] = useState<LocalPrinterBridgeConfig>(() =>
    loadPrinterBridgeConfig()
  );
  const [bridgeStatus, setBridgeStatus] = useState<BridgeHealthResponse | null>(null);
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [calibratingZebra, setCalibratingZebra] = useState(false);
  const [zebraFeedback, setZebraFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [autoBackupCfg, setAutoBackupCfg] = useState<AutoBackupSettings>(() =>
    loadAutoBackupConfig()
  );
  const [snapshots, setSnapshots] = useState<AutoBackupSnapshot[]>([]);
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);
  const isDesktopExe = isDesktopExeApp();

  const refreshSnapshots = useCallback(async () => {
    const list = await listAutoBackupSnapshots();
    setSnapshots(list);
    setAutoBackupCfg(loadAutoBackupConfig());
  }, []);

  useEffect(() => {
    void refreshSnapshots();
  }, [refreshSnapshots]);

  useEffect(() => {
    setCfg(state.receiptCfg);
  }, [state.receiptCfg]);

  const handleCheckBridge = async (urlOverride?: string) => {
    setCheckingBridge(true);
    try {
      const res = await checkPrinterBridgeHealth(urlOverride || bridgeCfg.bridgeUrl);
      setBridgeStatus(res);
    } finally {
      setCheckingBridge(false);
    }
  };

  useEffect(() => {
    void handleCheckBridge();
  }, []);

  const updateBridgeCfg = (patch: Partial<LocalPrinterBridgeConfig>) => {
    setBridgeCfg((prev) => {
      const next = { ...prev, ...patch };
      savePrinterBridgeConfig(next);
      return next;
    });
  };

  const updateAutoBackupCfg = (patch: Partial<AutoBackupSettings>) => {
    setAutoBackupCfg((prev) => {
      const next = { ...prev, ...patch };
      saveAutoBackupConfig(next);
      return next;
    });
  };

  const handleManualSnapshot = async () => {
    setCreatingSnapshot(true);
    try {
      await saveAutoBackupSnapshot(state, 'manual');
      await refreshSnapshots();
      playAccountingSound('payment_ok');
      onNotify('تم حفظ نسخة احتياطية فورية محلياً بنجاح');
    } finally {
      setCreatingSnapshot(false);
    }
  };

  const handleDownloadSnapshot = (snap: AutoBackupSnapshot) => {
    const blob = new Blob([snap.dataJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TZS_Backup_${new Date(snap.createdAt).toISOString().slice(0, 16).replace(':', '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCalibrateZebra = async () => {
    setCalibratingZebra(true);
    setZebraFeedback(null);
    try {
      const res = await calibrateZebraPrinter(cfg.stickerW || 40, cfg.stickerH || 25);
      if (res.ok) {
        playAccountingSound('payment_ok');
        setZebraFeedback({
          ok: true,
          text: 'تم إرسال أمر معايرة الفجوة (~JC) وحفظ المقاس. ستُخرج Zebra ملصقين لضبط البداية ثم تطبع بالملي.',
        });
      } else {
        playAccountingSound('scan_error');
        setZebraFeedback({
          ok: false,
          text: res.error || 'تعذر إرسال أمر المعايرة — تأكد من اختيار طابعة Zebra وتشغيل الجسر أو نسخة EXE.',
        });
      }
    } finally {
      setCalibratingZebra(false);
    }
  };

  useEffect(() => {
    let active = true;
    const sampleInv = state.invoices[0] || {
      id: 'INV-5001',
      custName: 'زبون تجريبي',
      custPhone: '0991134433',
      items: [
        { id: 'P1', name: 'شاحن سريع 20W', qty: 1, price: 14, cost: 8, isService: false, serial: '' },
        { id: 'P2', name: 'كابل تايب سي', qty: 2, price: 5, cost: 2.5, isService: false, serial: '' },
      ],
      discount: 0,
      totalUsd: 24,
      payment: 'كاش',
      warrantyDays: 30,
      createdAt: Date.now(),
    };
    const previewState: StoreState = { ...state, receiptCfg: cfg };
    buildCustomReceiptHtml(sampleInv, previewState, true).then((html) => {
      if (active) setPreviewHtml(html);
    });
    return () => {
      active = false;
    };
  }, [cfg, state]);

  const handleThermalModeChange = async (mode: ThermalLogoMode) => {
    const src = cfg.logoDataUrl || TZS_TRANSPARENT_LOGO;
    let thermalData = '';
    if (cfg.logoDataUrl || mode !== 'crisp') {
      thermalData = await processLogoForThermal(src, mode, 576);
    }
    const updated = { ...cfg, thermalLogoMode: mode, thermalLogoDataUrl: thermalData };
    setCfg(updated);
    onSaveReceiptCfg(updated);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const transparentUrl = await processUploadedLogoTransparent(file);
    const thermalUrl = await processLogoForThermal(transparentUrl, cfg.thermalLogoMode, 576);
    const updated = {
      ...cfg,
      logoDataUrl: transparentUrl,
      thermalLogoDataUrl: thermalUrl,
    };
    setCfg(updated);
    onSaveReceiptCfg(updated);
    e.target.value = '';
  };

  const handleResetDefaultLogo = () => {
    const updated = {
      ...cfg,
      logoDataUrl: '',
      thermalLogoDataUrl: '',
      thermalLogoMode: 'crisp' as ThermalLogoMode,
      thermalLogoWidthMm: 54,
      thermalDarkness: 115,
    };
    setCfg(updated);
    onSaveReceiptCfg(updated);
  };

  const applyStickerPreset = (val: string) => {
    if (val === 'custom') return;
    const [w, h] = val.split('x').map((n) => parseFloat(n));
    if (w && h) setCfg((prev) => ({ ...prev, stickerW: w, stickerH: h }));
  };

  const stickerPresetValue = `${cfg.stickerW}x${cfg.stickerH}`;
  const isPreset = ['40x25', '50x25', '50x30', '60x40'].includes(stickerPresetValue);

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Configuration Controls */}
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="font-extrabold text-base text-[#151942]">
              تخصيص شكل الفاتورة والهوية (Bixolon 80mm)
            </h3>
            <button
              type="button"
              onClick={() => onSaveReceiptCfg(cfg)}
              className="bg-gradient-to-l from-cyan-500 to-purple-700 text-white px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>حفظ التعديلات</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-600 block mb-1">اسم المحل في الفاتورة:</label>
              <input
                type="text"
                value={cfg.shopName}
                onChange={(e) => setCfg({ ...cfg, shopName: e.target.value })}
                className="w-full p-2 border border-slate-200 rounded-lg font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600 block mb-1">الوصف / السطر الفرعي:</label>
              <input
                type="text"
                value={cfg.shopSub}
                onChange={(e) => setCfg({ ...cfg, shopSub: e.target.value })}
                className="w-full p-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600 block mb-1">أرقام الهاتف والعنوان:</label>
              <input
                type="text"
                value={cfg.shopContact}
                onChange={(e) => setCfg({ ...cfg, shopContact: e.target.value })}
                className="w-full p-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600 block mb-1">
                عبارة التذييل أسفل الفاتورة:
              </label>
              <input
                type="text"
                value={cfg.footerNote}
                onChange={(e) => setCfg({ ...cfg, footerNote: e.target.value })}
                className="w-full p-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Transparent & Thermal Logo Management */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-14 px-2.5 rounded-xl bg-gradient-to-l from-[#0B1026] to-[#1B1246] flex items-center justify-center shrink-0">
                  <img
                    src={getScreenLogoUrl(cfg)}
                    alt="شعار مفرغ"
                    className="h-12 w-auto object-contain"
                  />
                </div>
                <div>
                  <div className="font-bold text-[#151942]">
                    شعار TZS المفرغ + نسخة حرارية 3D أصلية صافية
                  </div>
                  <div className="text-[11px] text-slate-500">
                    تم إزالة السواد بين الحروف وضبط المقاس المتوازن (54mm) مع باركود فيكتور فائق القراءة
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="bg-[#151942] hover:bg-[#232966] text-white px-3 py-1.5 rounded-lg font-bold cursor-pointer flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" />
                  <span>رفع شعار مخصص</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                </label>
                <button
                  type="button"
                  onClick={handleResetDefaultLogo}
                  className="bg-white border border-slate-200 hover:bg-slate-100 px-2.5 py-1.5 rounded-lg font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>شعار TZS الأساسي</span>
                </button>
              </div>
            </div>

            {/* Thermal Resolution, Width & Darkness Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2.5 border-t border-slate-200">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  نمط معالجة الشعار للطابعة:
                </label>
                <select
                  value={cfg.thermalLogoMode}
                  onChange={(e) => handleThermalModeChange(e.target.value as ThermalLogoMode)}
                  className="w-full p-2 border border-slate-200 rounded-lg bg-white font-bold"
                >
                  <option value="crisp">3D نقي أبيض وأسود بدون نقط (موصى به)</option>
                  <option value="grayscale">رمادي متدرج (Grayscale)</option>
                  <option value="dither">دقة نقطية (Dithered)</option>
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">عرض الشعار:</label>
                  <span className="font-mono font-extrabold text-purple-700 tabular-nums">
                    {Math.min(66, cfg.thermalLogoWidthMm || 54)}mm
                  </span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={66}
                  step={2}
                  value={Math.min(66, cfg.thermalLogoWidthMm || 54)}
                  onChange={(e) =>
                    setCfg({ ...cfg, thermalLogoWidthMm: parseInt(e.target.value, 10) || 54 })
                  }
                  className="w-full accent-purple-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>40mm</span>
                  <span>كامل العرض الآمن (66mm)</span>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">وضوح وسواد الطباعة:</label>
                  <span className="font-mono font-extrabold text-cyan-700 tabular-nums">
                    {cfg.thermalDarkness || 115}%
                  </span>
                </div>
                <input
                  type="range"
                  min={85}
                  max={155}
                  step={5}
                  value={cfg.thermalDarkness || 115}
                  onChange={(e) =>
                    setCfg({ ...cfg, thermalDarkness: parseInt(e.target.value, 10) || 115 })
                  }
                  className="w-full accent-cyan-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>فاتح 85%</span>
                  <span>داكن 155%</span>
                </div>
              </div>
            </div>

            {/* Thermal Thumbnail Verification */}
            <div className="flex items-center justify-between bg-white border border-slate-200 rounded-lg p-2">
              <span className="text-[11px] font-bold text-slate-600">
                معاينة نسخة الطباعة الحرارية (576px نقي 3D بدون هوامش):
              </span>
              <img
                src={getThermalLogoUrl(cfg)}
                alt="Thermal preview"
                style={{ filter: `contrast(${cfg.thermalDarkness || 115}%)` }}
                className="h-12 w-auto object-contain border border-slate-100"
              />
            </div>
          </div>

          {/* QR Code Settings */}
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-[#151942]">
                كود QR مخصص أسفل الفاتورة (إنستغرام / واتساب / رابط):
              </span>
              <label className="flex items-center gap-1.5 font-bold text-purple-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showCustomQr}
                  onChange={(e) => setCfg({ ...cfg, showCustomQr: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>تفعيل الـ QR</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                dir="ltr"
                value={cfg.qrValue}
                onChange={(e) => setCfg({ ...cfg, qrValue: e.target.value })}
                placeholder="https://www.instagram.com/techzonetzs"
                className="p-2 border border-slate-200 rounded-lg bg-white font-mono text-[11px]"
              />
              <input
                type="text"
                value={cfg.qrLabel}
                onChange={(e) => setCfg({ ...cfg, qrLabel: e.target.value })}
                placeholder="النص تحت الـ QR"
                className="p-2 border border-slate-200 rounded-lg bg-white"
              />
            </div>
          </div>

          {/* Receipt Elements */}
          <div className="space-y-2 text-xs">
            <div className="font-bold text-slate-700">العناصر الظاهرة وشكل الإيصال:</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showLogo}
                  onChange={(e) => setCfg({ ...cfg, showLogo: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>إظهار الشعار (Logo)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showCust}
                  onChange={(e) => setCfg({ ...cfg, showCust: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>بيانات الزبون</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showPay}
                  onChange={(e) => setCfg({ ...cfg, showPay: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>طريقة الدفع</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showSyp}
                  onChange={(e) => setCfg({ ...cfg, showSyp: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>المعادل بالليرة</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showWarranty}
                  onChange={(e) => setCfg({ ...cfg, showWarranty: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>مربع الضمان</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showBarcode}
                  onChange={(e) => setCfg({ ...cfg, showBarcode: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>باركود الفاتورة</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="font-bold text-slate-600">نمط الإطار:</span>
              <select
                value={cfg.borderStyle}
                onChange={(e) =>
                  setCfg({ ...cfg, borderStyle: e.target.value as ReceiptConfig['borderStyle'] })
                }
                className="border border-slate-200 rounded-lg px-2.5 py-1 bg-white font-bold"
              >
                <option value="classic">كلاسيكي (خطوط فاصلة)</option>
                <option value="boxed">مؤطّر بالكامل (جداول محددة)</option>
                <option value="compact">مضغوط (لتوفير الورق)</option>
              </select>
              <span className="font-bold text-slate-600">حجم الخط:</span>
              <select
                value={cfg.fontSize}
                onChange={(e) =>
                  setCfg({ ...cfg, fontSize: e.target.value as ReceiptConfig['fontSize'] })
                }
                className="border border-slate-200 rounded-lg px-2.5 py-1 bg-white font-bold"
              >
                <option value="11">صغير (11px)</option>
                <option value="12">متوسط (12px)</option>
                <option value="13">كبير واضح (13px)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Firebase Live Cloud Sync & Free GitHub Pages Hosting */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold text-base text-[#151942] flex items-center gap-1.5">
              <Cloud className="w-4 h-4 text-cyan-600" />
              <span>تأكيد المزامنة السحابية الحية (Firebase Spark مجاني 100%)</span>
            </h3>
            <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>{cloudStatus}</span>
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            جميع الفواتير، أجهزة الصيانة، المستودع، الديون، وسجل الموظفين تُحفظ وتُزامن تلقائياً عبر جميع الأجهزة المتصلة بحساب الإدارة (
            <span className="font-mono font-bold" dir="ltr">
              {staff.username ? `@${staff.username}` : staff.email}
            </span>
            ){lastSyncAt ? ` · آخر مزامنة: ${new Date(lastSyncAt).toLocaleTimeString('ar-SY')}` : ''}.
          </p>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold text-[#151942] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-emerald-600" />
                <span>فحص الاتصال المباشر بقاعدة البيانات على السحابة</span>
              </div>
              <button
                type="button"
                disabled={checkingSync}
                onClick={onVerifyCloudSync}
                className="bg-[#151942] hover:bg-[#232966] disabled:opacity-60 text-white px-3.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingSync ? 'animate-spin' : ''}`} />
                <span>{checkingSync ? 'جاري الفحص...' : 'فحص المزامنة الحية الآن'}</span>
              </button>
            </div>

            {syncReport && (
              <div
                className={`p-3 rounded-xl border space-y-2 ${
                  syncReport.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-extrabold">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {syncReport.ok
                        ? 'مؤكد 100%: البيانات محفوظة ومتزامنة مباشرة مع السيرفر السحابي'
                        : `تعذّر الوصول للسيرفر السحابي: ${syncReport.error || 'تحقق من الإنترنت'}`}
                    </span>
                  </span>
                  {syncReport.ok && (
                    <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-emerald-200 tabular-nums" dir="ltr">
                      {syncReport.latencyMs} ms · {syncReport.fromCache ? 'cache' : 'live-server'}
                    </span>
                  )}
                </div>

                {syncReport.ok && (
                  <>
                    <div className="text-[11px] text-slate-700 font-mono" dir="ltr">
                      Project: {syncReport.projectId} | DB: {syncReport.databaseId}
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-1 text-center">
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">الأصناف</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.products}</div>
                      </div>
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">الفواتير</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.invoices}</div>
                      </div>
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">الصيانة</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.repairs}</div>
                      </div>
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">المصاريف</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.expenses}</div>
                      </div>
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">الديون</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.debts}</div>
                      </div>
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">الموردون</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.suppliers}</div>
                      </div>
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">المشتريات</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.purchases}</div>
                      </div>
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">الزبائن</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.customers}</div>
                      </div>
                      <div className="bg-white rounded-lg p-1.5 border border-emerald-200/70">
                        <div className="text-[10px] text-slate-500">الموظفون</div>
                        <div className="font-black text-[#151942] tabular-nums">{syncReport.counts.staff}</div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="bg-cyan-50/70 border border-cyan-200/80 rounded-xl p-2.5 text-[11px] text-slate-700 leading-relaxed">
              <strong className="text-[#151942]">سعة الخطة المجانية (Firebase Spark):</strong>{' '}
              تتسع لـ <strong>1 غيغابايت</strong> تخزين (نحو <strong>500,000+</strong> صنف وفاتورة)، وحصة يومية مجانية تصل إلى{' '}
              <strong>50,000 قراءة</strong> و<strong>40,000 كتابة</strong> تتجدد يومياً — مع تفعيل الكاش المحلي وضغط الشعارات لتقليل الاستهلاك لأدنى حد.
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
            <div className="font-extrabold text-[#151942] flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-purple-600" />
              <span>تجربة أصوات المحاسبة السريعة (نمط الأمين):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => playAccountingSound('invoice_issued')}
                className="px-2.5 py-1 bg-white border border-slate-200 hover:border-cyan-500 rounded-lg font-bold cursor-pointer"
              >
                رنة إصدار فاتورة
              </button>
              <button
                type="button"
                onClick={() => playAccountingSound('scan_ok')}
                className="px-2.5 py-1 bg-white border border-slate-200 hover:border-cyan-500 rounded-lg font-bold cursor-pointer"
              >
                قراءة باركود
              </button>
              <button
                type="button"
                onClick={() => playAccountingSound('repair_intake')}
                className="px-2.5 py-1 bg-white border border-slate-200 hover:border-cyan-500 rounded-lg font-bold cursor-pointer"
              >
                استلام صيانة
              </button>
              <button
                type="button"
                onClick={() => playAccountingSound('payment_ok')}
                className="px-2.5 py-1 bg-white border border-slate-200 hover:border-cyan-500 rounded-lg font-bold cursor-pointer"
              >
                قبض ذمة / صندوق
              </button>
              <button
                type="button"
                onClick={() => playAccountingSound('return_void')}
                className="px-2.5 py-1 bg-white border border-slate-200 hover:border-rose-400 rounded-lg font-bold cursor-pointer"
              >
                مرتجع / تنبيه
              </button>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-[11px] text-slate-600 leading-relaxed">
            <div className="font-extrabold text-[#151942]">
              نشر المتجر مجاناً على GitHub Pages للوصول إليه من أي مكان:
            </div>
            <div>
              1. ارفع المشروع إلى مستودع GitHub على فرع <code className="font-mono bg-white px-1 border border-slate-200 rounded" dir="ltr">main</code> — ملف النشر التلقائي <code className="font-mono bg-white px-1 border border-slate-200 rounded" dir="ltr">.github/workflows/deploy.yml</code> جاهز ومرفق.
            </div>
            <div>
              2. في إعدادات GitHub: ادخل إلى <strong>Settings → Pages → Source: GitHub Actions</strong> وسيصدر رابط موقعك الدائم مجاناً.
            </div>
            <div>
              3. في Firebase Console: فعّل <strong>Authentication → Sign-in method → Email/Password</strong> وأضف رابط <code className="font-mono bg-white px-1 border border-slate-200 rounded" dir="ltr">username.github.io</code> داخل <strong>Authorized domains</strong>.
            </div>
          </div>
        </div>

        {/* Desktop EXE / PWA + Silent Dual-Printer Bridge + Zebra ZD220 Calibration */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="font-extrabold text-base text-[#151942] flex items-center gap-1.5">
                <MonitorDown className="w-4 h-4 text-purple-600" />
                <span>تطبيق سطح المكتب وفصل الطابعتين (Bixolon + Zebra ZD220)</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isDesktopExe
                  ? 'أنت تعمل الآن على نسخة الكمبيوتر الكاملة (.exe) — الطباعة الصامتة مدمجة ومفصولة تلقائياً بين الطابعتين بدون نوافذ متصفح.'
                  : 'إعدادات محلية خاصة بهذا الكمبيوتر لتوجيه الفواتير لطابعة Bixolon والستيكرات لطابعة Zebra صامتاً بدون نافذة المتصفح.'}
              </p>
            </div>
            {isDesktopExe ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>نسخة ويندوز الكاملة EXE</span>
              </span>
            ) : (
              <PWAInstallButton variant="card" />
            )}
          </div>

          {/* Windows Silent Print Bridge / Native Desktop Status */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wifi
                  className={`w-4 h-4 ${
                    bridgeStatus?.ok ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                />
                <div>
                  <div className="font-extrabold text-[#151942]">
                    {isDesktopExe ? 'حالة الطابعات المباشرة بالنظام:' : 'حالة جسر الطباعة المحلي لويندوز:'}{' '}
                    <span
                      className={
                        bridgeStatus?.ok ? 'text-emerald-700' : 'text-amber-700'
                      }
                    >
                      {bridgeStatus?.ok
                        ? isDesktopExe
                          ? `متصل مباشرة (${bridgeStatus.printers.length} طابعة ويندوز مكتشفة)`
                          : `متصل وجاهز (${bridgeStatus.printers.length} طابعة مكتشفة)`
                        : 'غير مشغّل على هذا الجهاز (سيُستخدم المتصفح احتياطياً)'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCheckBridge()}
                  disabled={checkingBridge}
                  className="bg-white border border-slate-200 hover:bg-slate-100 px-3 py-1.5 rounded-lg font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${checkingBridge ? 'animate-spin' : ''}`} />
                  <span>تحديث الطابعات</span>
                </button>
                {!isDesktopExe && (
                  <button
                    type="button"
                    onClick={downloadWindowsPrintBridge}
                    className="bg-[#151942] hover:bg-[#232966] text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>تحميل مشغّل ويندوز (.cmd)</span>
                  </button>
                )}
              </div>
            </div>

            {!isDesktopExe && (
              <div className="text-[11px] text-slate-600 leading-relaxed bg-white border border-slate-200 rounded-lg p-2.5">
                <strong>لأفضل أداء بدون متصفح:</strong> يمكنك تحميل تطبيق الكمبيوتر الكامل (<strong>Setup.exe</strong> أو <strong>Portable.exe</strong>) من تبويب <strong>Actions ← Build Windows Desktop App (.exe)</strong> على GitHub، أو استخدام الجسر السريع <code className="font-mono bg-slate-100 px-1 rounded" dir="ltr">TZS-PrintBridge.cmd</code> عند العمل من المتصفح.
              </div>
            )}

            <label className="flex items-center gap-2 font-extrabold text-[#151942] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={bridgeCfg.enabled}
                onChange={(e) => updateBridgeCfg({ enabled: e.target.checked })}
                className="accent-purple-600"
              />
              <span>تفعيل التوجيه التلقائي الصامت للطابعتين (بدون أي نافذة طباعة)</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="font-bold text-slate-700 block">
                  طابعة الفواتير والورشة (80mm — Bixolon E300):
                </label>
                {bridgeStatus?.printers && bridgeStatus.printers.length > 0 ? (
                  <select
                    value={bridgeCfg.receiptPrinterName}
                    onChange={(e) => updateBridgeCfg({ receiptPrinterName: e.target.value })}
                    className="w-full p-2 border border-slate-200 rounded-lg bg-white font-bold"
                    dir="ltr"
                  >
                    <option value="">-- اختر طابعة الفواتير --</option>
                    {bridgeStatus.printers.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    dir="ltr"
                    value={bridgeCfg.receiptPrinterName}
                    onChange={(e) => updateBridgeCfg({ receiptPrinterName: e.target.value })}
                    placeholder="BIXOLON SRP-E300"
                    className="w-full p-2 border border-slate-200 rounded-lg bg-white font-mono text-[11px]"
                  />
                )}
                {isDesktopExe && (
                  <div className="grid grid-cols-1 gap-1.5">
                    <select
                      value={bridgeCfg.receiptMode}
                      onChange={(e) =>
                        updateBridgeCfg({
                          receiptMode: e.target.value as LocalPrinterBridgeConfig['receiptMode'],
                        })
                      }
                      className="w-full p-1.5 border border-slate-200 rounded-lg bg-white font-bold text-[11px] text-slate-700"
                    >
                      <option value="escpos">إرسال ESC/POS مباشر (المعتمد لـ BIXOLON + قص تلقائي)</option>
                      <option value="driver">تعريف ويندوز القياسي (للطابعات المكتبية A4)</option>
                    </select>
                    <select
                      value={bridgeCfg.receiptWidthPx}
                      onChange={(e) =>
                        updateBridgeCfg({
                          receiptWidthPx: parseInt(e.target.value, 10) === 576 ? 576 : 512,
                          receiptWidthMigratedV2: true,
                        })
                      }
                      className="w-full p-1.5 border border-slate-200 rounded-lg bg-white font-bold text-[11px] text-slate-700"
                    >
                      <option value={512}>عرض الطباعة: 64mm / 512px (بدون قص يمين لـ BIXOLON — موصى به)</option>
                      <option value={576}>عرض الطباعة: 72mm / 576px (كامل العرض)</option>
                    </select>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onPrintTestReceipt(cfg)}
                  className="w-full py-1.5 px-3 rounded-lg bg-[#151942] hover:bg-[#232966] text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3 h-3" />
                  <span>تجربة فاتورة على طابعة الفواتير (Bixolon)</span>
                </button>
              </div>

              <div className="space-y-2">
                <label className="font-bold text-slate-700 block">
                  طابعة الستيكرات (40×25mm — Zebra ZD220):
                </label>
                {bridgeStatus?.printers && bridgeStatus.printers.length > 0 ? (
                  <select
                    value={bridgeCfg.stickerPrinterName}
                    onChange={(e) => updateBridgeCfg({ stickerPrinterName: e.target.value })}
                    className="w-full p-2 border border-slate-200 rounded-lg bg-white font-bold"
                    dir="ltr"
                  >
                    <option value="">-- اختر طابعة الستيكرات --</option>
                    {bridgeStatus.printers.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    dir="ltr"
                    value={bridgeCfg.stickerPrinterName}
                    onChange={(e) => updateBridgeCfg({ stickerPrinterName: e.target.value })}
                    placeholder="ZDesigner ZD220-203dpi ZPL"
                    className="w-full p-2 border border-slate-200 rounded-lg bg-white font-mono text-[11px]"
                  />
                )}
                {isDesktopExe && (
                  <select
                    value={bridgeCfg.zebraMode}
                    onChange={(e) =>
                      updateBridgeCfg({
                        zebraMode: e.target.value as LocalPrinterBridgeConfig['zebraMode'],
                      })
                    }
                    className="w-full p-1.5 border border-slate-200 rounded-lg bg-white font-bold text-[11px] text-slate-700"
                  >
                    <option value="zpl">ZPL II خام (موصى به — يطبع بالملي بدقة تامة)</option>
                    <option value="driver">طباعة صامتة عبر التعريف (40×25mm بدون هوامش)</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Zebra ZD220 Physical Calibration & Size */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold text-[#151942] flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-cyan-600" />
                <span>ضبط مقاس ومعايرة Zebra ZD220 (حل الطباعة بين ستيكرين)</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCalibrateZebra()}
                  disabled={calibratingZebra}
                  className="bg-cyan-700 hover:bg-cyan-800 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${calibratingZebra ? 'animate-spin' : ''}`} />
                  <span>معايرة حساس الفجوة (~JC)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPrintTestSticker(cfg)}
                  className="bg-purple-700 hover:bg-purple-800 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3 h-3" />
                  <span>ستيكر تجربة ({cfg.stickerW}×{cfg.stickerH}mm)</span>
                </button>
              </div>
            </div>

            {zebraFeedback && (
              <div
                className={`p-2.5 rounded-lg border font-bold text-[11px] ${
                  zebraFeedback.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {zebraFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div>
                <label className="font-bold text-slate-600 block mb-1">مقاسات جاهزة:</label>
                <select
                  value={isPreset ? stickerPresetValue : 'custom'}
                  onChange={(e) => applyStickerPreset(e.target.value)}
                  className="w-full p-2 border border-slate-200 rounded-lg font-bold bg-white"
                >
                  <option value="40x25">40 × 25 مم (صف واحد Gap)</option>
                  <option value="50x25">50 × 25 مم</option>
                  <option value="50x30">50 × 30 مم</option>
                  <option value="60x40">60 × 40 مم</option>
                  <option value="custom">مقاس مخصص...</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">العرض (مم):</label>
                <input
                  type="number"
                  min={20}
                  max={110}
                  value={cfg.stickerW}
                  onChange={(e) => setCfg({ ...cfg, stickerW: parseFloat(e.target.value) || 40 })}
                  className="w-full p-2 border border-slate-200 rounded-lg font-bold text-center tabular-nums bg-white"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">الارتفاع (مم):</label>
                <input
                  type="number"
                  min={15}
                  max={150}
                  value={cfg.stickerH}
                  onChange={(e) => setCfg({ ...cfg, stickerH: parseFloat(e.target.value) || 25 })}
                  className="w-full p-2 border border-slate-200 rounded-lg font-bold text-center tabular-nums bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200">
              <div>
                <label className="font-bold text-slate-600 block mb-1">حساس الرول:</label>
                <select
                  value={bridgeCfg.zebraSensor}
                  onChange={(e) =>
                    updateBridgeCfg({
                      zebraSensor: e.target.value as LocalPrinterBridgeConfig['zebraSensor'],
                    })
                  }
                  className="w-full p-2 border border-slate-200 rounded-lg font-bold bg-white"
                >
                  <option value="gap">فجوة Gap (المعتمد)</option>
                  <option value="continuous">ورق مستمر</option>
                  <option value="mark">علامة سوداء Mark</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">إزاحة أفقية (مم):</label>
                <input
                  type="number"
                  step="any"
                  min={-6}
                  max={6}
                  value={bridgeCfg.zebraOffsetXmm}
                  onChange={(e) =>
                    updateBridgeCfg({ zebraOffsetXmm: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full p-2 border border-slate-200 rounded-lg font-bold text-center tabular-nums bg-white"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">إزاحة عمودية (مم):</label>
                <input
                  type="number"
                  step="any"
                  min={-6}
                  max={6}
                  value={bridgeCfg.zebraOffsetYmm}
                  onChange={(e) =>
                    updateBridgeCfg({ zebraOffsetYmm: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full p-2 border border-slate-200 rounded-lg font-bold text-center tabular-nums bg-white"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">سواد ZPL (8-30):</label>
                <input
                  type="number"
                  min={8}
                  max={30}
                  value={bridgeCfg.zebraDarkness}
                  onChange={(e) =>
                    updateBridgeCfg({
                      zebraDarkness: Math.min(30, Math.max(8, parseInt(e.target.value, 10) || 20)),
                    })
                  }
                  className="w-full p-2 border border-slate-200 rounded-lg font-bold text-center tabular-nums bg-white"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 text-xs">
            <button
              type="button"
              onClick={() => onSaveReceiptCfg(cfg)}
              className="bg-[#151942] text-white px-4 py-2 rounded-xl font-bold cursor-pointer"
            >
              حفظ مقاس الستيكر
            </button>
            <button
              type="button"
              onClick={onExportBackup}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>نسخة احتياطية (JSON)</span>
            </button>
            <label className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2 rounded-xl font-bold cursor-pointer flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              <span>استعادة نسخة</span>
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportBackup(f);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={onRequestResetDemo}
              className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>تصفير البيانات وبدء العمل الفعلي</span>
            </button>
          </div>
        </div>

        {/* Scheduled Auto-Backup & Comprehensive CSV/Excel Exports */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="font-extrabold text-base text-[#151942] flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-600" />
                <span>النسخ الاحتياطي المجدول وتصدير تقارير Excel (CSV)</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isDesktopExe
                  ? 'تحفظ اللقطات تلقائياً داخل المتصفح وفي مجلد backups على جهاز الكمبيوتر لضمان عدم ضياع أي بيانات.'
                  : 'يحفظ النظام لقطات مجدولة داخل المتصفح تلقائياً مع إمكانية التنزيل والاستعادة الفورية.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isDesktopExe && (
                <button
                  type="button"
                  onClick={() => void window.tzsDesktop?.openBackupsFolder?.()}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>فتح مجلد النسخ الاحتياطي</span>
                </button>
              )}
              <button
                type="button"
                disabled={creatingSnapshot}
                onClick={() => void handleManualSnapshot()}
                className="bg-[#151942] hover:bg-[#232966] disabled:opacity-50 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{creatingSnapshot ? 'جاري الحفظ...' : 'أخذ نسخة فورية الآن'}</span>
              </button>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <label className="flex items-center gap-2 font-bold text-[#151942] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoBackupCfg.enabled}
                  onChange={(e) => updateAutoBackupCfg({ enabled: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>تفعيل النسخ التلقائي الدوري</span>
              </label>

              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-600 whitespace-nowrap">التكرار:</span>
                <select
                  value={autoBackupCfg.intervalHours}
                  disabled={!autoBackupCfg.enabled}
                  onChange={(e) =>
                    updateAutoBackupCfg({
                      intervalHours: (parseInt(e.target.value, 10) || 12) as AutoBackupSettings['intervalHours'],
                    })
                  }
                  className="flex-1 p-1.5 border border-slate-200 rounded-lg bg-white font-bold disabled:opacity-50"
                >
                  <option value={6}>كل 6 ساعات</option>
                  <option value={12}>كل 12 ساعة</option>
                  <option value={24}>يومياً (كل 24 ساعة)</option>
                  <option value={0}>إيقاف المؤقت الدوري</option>
                </select>
              </div>

              <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoBackupCfg.onShiftClose}
                  onChange={(e) => updateAutoBackupCfg({ onShiftClose: e.target.checked })}
                  className="accent-purple-600"
                />
                <span>نسخة تلقائية عند إغلاق الوردية</span>
              </label>
            </div>

            {autoBackupCfg.lastBackupAt && (
              <div className="text-[11px] text-emerald-700 font-bold">
                آخر نسخة تلقائية محفوظة:{' '}
                {new Date(autoBackupCfg.lastBackupAt).toLocaleString('ar-SY')}
              </div>
            )}

            <div className="space-y-1.5 max-h-48 overflow-y-auto pt-1">
              {snapshots.length === 0 ? (
                <div className="text-center py-4 text-slate-400">
                  لا توجد لقطات محفوظة محلياً بعد — اضغط "أخذ نسخة فورية الآن" لإنشاء أول لقطة.
                </div>
              ) : (
                snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-[#151942] flex items-center gap-2">
                        <span>{new Date(snap.createdAt).toLocaleString('ar-SY')}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-extrabold">
                          {snap.trigger === 'shift_close'
                            ? 'إغلاق وردية'
                            : snap.trigger === 'manual'
                            ? 'يدوية'
                            : 'مجدولة'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {snap.summary.products} صنف · {snap.summary.invoices} فاتورة ·{' '}
                        {snap.summary.repairs} صيانة · {snap.summary.purchases} شراء
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadSnapshot(snap)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>تنزيل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onRestoreBackupJson(snap.dataJson)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] cursor-pointer"
                      >
                        استعادة
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void deleteAutoBackupSnapshot(snap.id).then(() => refreshSnapshots());
                        }}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        title="حذف اللقطة"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Comprehensive CSV Exports */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
            <div className="font-extrabold text-[#151942] flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>تصدير جداول البيانات الشاملة إلى Excel (CSV UTF-8):</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => exportInvoicesCsv(state.invoices, state.settings.exchangeRate)}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:border-cyan-500 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-purple-700" />
                <span>الفواتير ({state.invoices.length})</span>
              </button>
              <button
                type="button"
                onClick={() => exportRepairsCsv(state.repairs, state.settings.exchangeRate)}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:border-cyan-500 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-cyan-700" />
                <span>الصيانة ({state.repairs.length})</span>
              </button>
              <button
                type="button"
                onClick={() => exportPurchasesCsv(state.purchases, state.settings.exchangeRate)}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:border-cyan-500 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>المشتريات ({state.purchases.length})</span>
              </button>
              <button
                type="button"
                onClick={() => exportExpensesCsv(state.expenses, state.settings.exchangeRate)}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:border-cyan-500 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-rose-600" />
                <span>المصاريف ({state.expenses.length})</span>
              </button>
              <button
                type="button"
                onClick={() => exportDebtsCsv(state.debts, state.settings.exchangeRate)}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:border-cyan-500 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-amber-700" />
                <span>الديون ({state.debts.length})</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live Thermal 80mm Receipt Preview */}
      <div className="lg:col-span-5">
        <div className="bg-white border border-slate-200 border-t-4 border-t-[#151942] rounded-2xl p-4 sticky top-24 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="font-extrabold text-xs text-[#151942]">
              معاينة حية للفاتورة الحرارية (عرض 8 سم / 66mm آمن بدون قص)
            </span>
            <button
              type="button"
              onClick={() => onPrintTestReceipt(cfg)}
              className="bg-[#151942] hover:bg-[#232966] text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة تجريبية</span>
            </button>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-[11px] text-slate-600 font-semibold">
            لتقليل الفراغ العلوي على الورق الحراري: اضبط الهوامش (Margins) على <strong>بلا / None</strong> وألغِ الرأس والتذييل في نافذة الطباعة.
          </div>

          <div className="bg-slate-200/80 p-4 rounded-xl flex justify-center overflow-y-auto max-h-[75vh]">
            <div
              className="bg-white text-black shadow-md p-2.5"
              style={{ width: '302px' }}
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
