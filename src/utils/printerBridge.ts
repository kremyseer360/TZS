import { toCanvas } from 'html-to-image';
import type { CurrencyCode, Product, RepairOrder } from '../types';
import { formatPrimaryMoney, formatSecondaryMoney } from './helpers';

export const PRINTER_BRIDGE_STORAGE_KEY = 'tzs_local_printer_bridge_v1';

export interface TzsDesktopApi {
  isDesktopApp: boolean;
  platform: string;
  appVersion?: string;
  getPrinters: () => Promise<string[]>;
  printRaw: (params: {
    printerName: string;
    base64Data: string;
    jobName: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  printSilentHtml: (params: {
    printerName: string;
    html: string;
    mode: 'receipt80mm' | 'sticker';
    wMm?: number;
    hMm?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
}

declare global {
  interface Window {
    tzsDesktop?: TzsDesktopApi;
  }
}

export function isDesktopExeApp(): boolean {
  return Boolean(typeof window !== 'undefined' && window.tzsDesktop?.isDesktopApp);
}

export interface LocalPrinterBridgeConfig {
  enabled: boolean;
  bridgeUrl: string;
  receiptPrinterName: string;
  stickerPrinterName: string;
  receiptMode: 'driver' | 'escpos';
  zebraMode: 'zpl' | 'driver';
  zebraDpi: 203 | 300;
  zebraSensor: 'gap' | 'continuous' | 'mark';
  zebraOffsetXmm: number;
  zebraOffsetYmm: number;
  zebraDarkness: number;
  receiptWidthPx: 576 | 512;
}

export function defaultPrinterBridgeConfig(): LocalPrinterBridgeConfig {
  return {
    enabled: isDesktopExeApp(),
    bridgeUrl: 'http://127.0.0.1:19100',
    receiptPrinterName: '',
    stickerPrinterName: '',
    receiptMode: isDesktopExeApp() ? 'driver' : 'escpos',
    zebraMode: 'zpl',
    zebraDpi: 203,
    zebraSensor: 'gap',
    zebraOffsetXmm: 0,
    zebraOffsetYmm: 0,
    zebraDarkness: 20,
    receiptWidthPx: 576,
  };
}

export function loadPrinterBridgeConfig(): LocalPrinterBridgeConfig {
  const defaults = defaultPrinterBridgeConfig();
  try {
    const raw = localStorage.getItem(PRINTER_BRIDGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalPrinterBridgeConfig>;
      return {
        ...defaults,
        ...parsed,
        enabled: isDesktopExeApp() ? parsed.enabled ?? true : Boolean(parsed.enabled),
        receiptMode: parsed.receiptMode === 'escpos' ? 'escpos' : defaults.receiptMode,
        zebraMode: parsed.zebraMode === 'driver' ? 'driver' : 'zpl',
        zebraDpi: parsed.zebraDpi === 300 ? 300 : 203,
        zebraSensor:
          parsed.zebraSensor === 'continuous' || parsed.zebraSensor === 'mark'
            ? parsed.zebraSensor
            : 'gap',
        zebraOffsetXmm: Number(parsed.zebraOffsetXmm) || 0,
        zebraOffsetYmm: Number(parsed.zebraOffsetYmm) || 0,
        zebraDarkness: Math.min(30, Math.max(8, Number(parsed.zebraDarkness) || 20)),
        receiptWidthPx: parsed.receiptWidthPx === 512 ? 512 : 576,
      };
    }
  } catch {
    // ignore corrupt localStorage
  }
  return defaults;
}

export function savePrinterBridgeConfig(cfg: LocalPrinterBridgeConfig): void {
  localStorage.setItem(PRINTER_BRIDGE_STORAGE_KEY, JSON.stringify(cfg));
}

export interface BridgeHealthResponse {
  ok: boolean;
  mode?: 'desktop-exe' | 'local-bridge';
  version?: string;
  printers: string[];
  error?: string;
}

function normalizeBridgeUrl(url: string): string {
  const cleaned = (url || 'http://127.0.0.1:19100').trim().replace(/\/+$/, '');
  return cleaned || 'http://127.0.0.1:19100';
}

export async function checkPrinterBridgeHealth(
  bridgeUrl?: string
): Promise<BridgeHealthResponse> {
  if (isDesktopExeApp() && window.tzsDesktop) {
    try {
      const printers = await window.tzsDesktop.getPrinters();
      return {
        ok: true,
        mode: 'desktop-exe',
        version: window.tzsDesktop.appVersion || 'EXE',
        printers: Array.isArray(printers) ? printers : [],
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'desktop-exe',
        printers: [],
        error: err instanceof Error ? err.message : 'Desktop printer check failed',
      };
    }
  }

  const base = normalizeBridgeUrl(bridgeUrl || loadPrinterBridgeConfig().bridgeUrl);
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${base}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, mode: 'local-bridge', printers: [], error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      version?: string;
      printers?: string[];
    };
    return {
      ok: Boolean(data.ok),
      mode: 'local-bridge',
      version: data.version,
      printers: Array.isArray(data.printers) ? data.printers : [],
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'local-bridge',
      printers: [],
      error: err instanceof Error ? err.message : 'Bridge offline',
    };
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function sendRawToBridge(params: {
  printerName: string;
  rawBytes: Uint8Array;
  jobName: string;
  bridgeUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!params.printerName) {
    return { ok: false, error: 'لم يتم تحديد اسم الطابعة.' };
  }

  const base64Data = bytesToBase64(params.rawBytes);
  if (isDesktopExeApp() && window.tzsDesktop) {
    return window.tzsDesktop.printRaw({
      printerName: params.printerName,
      base64Data,
      jobName: params.jobName,
    });
  }

  const cfg = loadPrinterBridgeConfig();
  const base = normalizeBridgeUrl(params.bridgeUrl || cfg.bridgeUrl);
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${base}/print-raw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        printerName: params.printerName,
        base64Data,
        jobName: params.jobName,
      }),
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !body.ok) {
      return { ok: false, error: body.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بجسر الطباعة المحلي.',
    };
  }
}

export async function sendSilentHtmlToDesktop(params: {
  printerName: string;
  html: string;
  mode: 'receipt80mm' | 'sticker';
  wMm?: number;
  hMm?: number;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isDesktopExeApp() || !window.tzsDesktop) {
    return { ok: false, error: 'Desktop EXE API unavailable' };
  }
  if (!params.printerName) {
    return { ok: false, error: 'لم يتم تحديد اسم الطابعة.' };
  }
  return window.tzsDesktop.printSilentHtml(params);
}

/**
 * Converts a monochrome canvas into ZPL ^GFA Graphic Field command string.
 */
function canvasToZplGfa(canvas: HTMLCanvasElement, x: number, y: number, lumCutoff = 165): string {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return '';
  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h).data;
  const bytesPerRow = Math.ceil(w / 8);
  const totalBytes = bytesPerRow * h;
  const hexParts: string[] = [];

  for (let row = 0; row < h; row++) {
    for (let byteIdx = 0; byteIdx < bytesPerRow; byteIdx++) {
      let byteVal = 0;
      for (let bit = 0; bit < 8; bit++) {
        const px = byteIdx * 8 + bit;
        if (px < w) {
          const offset = (row * w + px) * 4;
          const a = img[offset + 3];
          const lum = 0.299 * img[offset] + 0.587 * img[offset + 1] + 0.114 * img[offset + 2];
          if (a > 80 && lum < lumCutoff) {
            byteVal |= 1 << (7 - bit);
          }
        }
      }
      hexParts.push(byteVal.toString(16).toUpperCase().padStart(2, '0'));
    }
  }

  return `^FO${x},${y}^GFA,${totalBytes},${totalBytes},${bytesPerRow},${hexParts.join('')}^FS`;
}

function renderTextBannerCanvas(params: {
  width: number;
  height: number;
  lines: { text: string; fontSize: number; bold?: boolean }[];
}): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, params.width, params.height);
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const count = params.lines.length;
  const slotH = params.height / Math.max(1, count);

  params.lines.forEach((line, idx) => {
    let fSize = line.fontSize;
    const weight = line.bold ? '800' : '700';
    ctx.font = `${weight} ${fSize}px "Cairo", "Segoe UI", Tahoma, Arial, sans-serif`;
    while (fSize > 11 && ctx.measureText(line.text).width > params.width - 12) {
      fSize -= 1;
      ctx.font = `${weight} ${fSize}px "Cairo", "Segoe UI", Tahoma, Arial, sans-serif`;
    }
    const yCenter = Math.round(slotH * idx + slotH / 2);
    ctx.fillText(line.text, Math.round(params.width / 2), yCenter, params.width - 8);
  });

  return canvas;
}

function zplHeaderBlock(wMm: number, hMm: number, cfg: LocalPrinterBridgeConfig): {
  wDots: number;
  hDots: number;
  header: string;
} {
  const dotsPerMm = cfg.zebraDpi === 300 ? 11.811 : 8;
  const wDots = Math.max(120, Math.round(wMm * dotsPerMm));
  const hDots = Math.max(80, Math.round(hMm * dotsPerMm));
  const xDots = Math.round((cfg.zebraOffsetXmm || 0) * dotsPerMm);
  const yDots = Math.max(-120, Math.min(120, Math.round((cfg.zebraOffsetYmm || 0) * dotsPerMm)));
  const mediaTrack =
    cfg.zebraSensor === 'continuous' ? '^MNN' : cfg.zebraSensor === 'mark' ? '^MNM' : '^MNY';
  const darkness = Math.min(30, Math.max(8, Math.round(cfg.zebraDarkness || 20)));

  const header = [
    '^XA',
    '^CI28',
    `~SD${darkness}`,
    '^PR3,3',
    mediaTrack,
    '^MMT',
    `^PW${wDots}`,
    `^LL${hDots}`,
    '^LH0,0',
    `^LS${xDots}`,
    `^LT${yDots}`,
  ].join('\n');

  return { wDots, hDots, header };
}

/**
 * Sends Zebra ZD220 hardware gap-sensor calibration (~JC) and saves 40x25mm Gap settings (^JUS).
 */
export function buildZebraCalibrateZpl(
  wMm: number,
  hMm: number,
  cfg: LocalPrinterBridgeConfig = loadPrinterBridgeConfig()
): string {
  const dotsPerMm = cfg.zebraDpi === 300 ? 11.811 : 8;
  const wDots = Math.max(120, Math.round(wMm * dotsPerMm));
  const hDots = Math.max(80, Math.round(hMm * dotsPerMm));
  const mediaTrack =
    cfg.zebraSensor === 'continuous' ? '^MNN' : cfg.zebraSensor === 'mark' ? '^MNM' : '^MNY';

  return [
    '~JC',
    '^XA',
    mediaTrack,
    '^MMT',
    `^PW${wDots}`,
    `^LL${hDots}`,
    '^JUS',
    '^XZ',
  ].join('\n');
}

/**
 * Generates exact native ZPL II payload for Zebra ZD220 (default 40x25mm Gap)
 * combining ^GFA crisp Arabic header/price bitmaps + hardware-sharp ^BC Code128 barcode.
 */
export function buildZebraProductZpl(params: {
  product: Product;
  wMm: number;
  hMm: number;
  copies: number;
  showPrice: boolean;
  showShop: boolean;
  exchangeRate: number;
  primaryCurrency: CurrencyCode;
  bridgeCfg?: LocalPrinterBridgeConfig;
}): string {
  const cfg = params.bridgeCfg || loadPrinterBridgeConfig();
  const { wDots, hDots, header } = zplHeaderBlock(params.wMm, params.hMm, cfg);

  const scale = cfg.zebraDpi === 300 ? 1.48 : 1;
  const topLines: { text: string; fontSize: number; bold?: boolean }[] = [];
  if (params.showShop) {
    topLines.push({ text: 'TZS - TECH ZONE STORE', fontSize: Math.round(13 * scale), bold: true });
  }
  topLines.push({
    text: params.product.name,
    fontSize: Math.round((params.showShop ? 17 : 20) * scale),
    bold: true,
  });

  const topH = Math.round(hDots * (params.showShop ? 0.27 : 0.22));
  const topCanvas = renderTextBannerCanvas({
    width: wDots - 12,
    height: topH,
    lines: topLines,
  });
  const topGfa = canvasToZplGfa(topCanvas, 6, Math.round(4 * scale));

  // Bottom price graphic
  const botH = params.showPrice ? Math.round(hDots * 0.2) : 0;
  let botGfa = '';
  if (params.showPrice) {
    const priceText = `${formatPrimaryMoney(
      params.product.price,
      params.primaryCurrency,
      params.exchangeRate
    )} | ${formatSecondaryMoney(
      params.product.price,
      params.primaryCurrency,
      params.exchangeRate
    )}`;
    const botCanvas = renderTextBannerCanvas({
      width: wDots - 12,
      height: botH,
      lines: [{ text: priceText, fontSize: Math.round(16 * scale), bold: true }],
    });
    botGfa = canvasToZplGfa(botCanvas, 6, hDots - botH - Math.round(4 * scale));
  }

  // Native Code128 Barcode calibrated to fit comfortably inside 40mm (320 dots)
  const cleanCode = (params.product.barcode || params.product.id || 'TZS-1000')
    .replace(/[\r\n^~]/g, '')
    .trim();
  const estModules = cleanCode.length * 11 + 35;
  const maxAllowedModulesWidth = wDots - 28;
  const moduleWidth =
    estModules * 2 <= maxAllowedModulesWidth ? (cfg.zebraDpi === 300 ? 3 : 2) : 1;
  const estBarcodeWidth = estModules * moduleWidth;
  const barcodeX = Math.max(10, Math.round((wDots - estBarcodeWidth) / 2));
  const barcodeY = topH + Math.round(7 * scale);
  const availBarcodeH = Math.max(
    Math.round(36 * scale),
    hDots - topH - botH - Math.round(28 * scale)
  );
  const hrFontSize = Math.round(16 * scale);

  const qty = Math.max(1, Math.min(500, Math.round(params.copies || 1)));

  const parts = [
    header,
    topGfa,
    `^A0N,${hrFontSize},${hrFontSize}`,
    `^BY${moduleWidth},2,${availBarcodeH}`,
    `^FO${barcodeX},${barcodeY}^BCN,${availBarcodeH},Y,N,N^FD${cleanCode}^FS`,
  ];
  if (botGfa) parts.push(botGfa);
  parts.push(`^PQ${qty},0,1,Y`);
  parts.push('^XZ');

  return parts.join('\n');
}

export function buildZebraBatchZpl(params: {
  items: { product: Product; copies: number }[];
  wMm: number;
  hMm: number;
  showPrice: boolean;
  showShop: boolean;
  exchangeRate: number;
  primaryCurrency: CurrencyCode;
  bridgeCfg?: LocalPrinterBridgeConfig;
}): string {
  return params.items
    .filter((it) => it.copies > 0)
    .map((it) =>
      buildZebraProductZpl({
        product: it.product,
        wMm: params.wMm,
        hMm: params.hMm,
        copies: it.copies,
        showPrice: params.showPrice,
        showShop: params.showShop,
        exchangeRate: params.exchangeRate,
        primaryCurrency: params.primaryCurrency,
        bridgeCfg: params.bridgeCfg,
      })
    )
    .join('\n');
}

/**
 * Generates native ZPL II bitmap sticker for Repair Workshop Devices (40x25mm).
 */
export function buildZebraDeviceZpl(params: {
  repair: RepairOrder;
  wMm: number;
  hMm: number;
  bridgeCfg?: LocalPrinterBridgeConfig;
}): string {
  const cfg = params.bridgeCfg || loadPrinterBridgeConfig();
  const { wDots, hDots, header } = zplHeaderBlock(params.wMm, params.hMm, cfg);
  const scale = cfg.zebraDpi === 300 ? 1.48 : 1;

  const canvas = document.createElement('canvas');
  canvas.width = wDots - 12;
  canvas.height = hDots - 12;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(2, Math.round(2 * scale));
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';
    ctx.font = `900 ${Math.round(17 * scale)}px "Cairo", Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(params.repair.id, 10, 8);
    ctx.textAlign = 'right';
    ctx.fillText(params.repair.custName, canvas.width - 10, 8, canvas.width * 0.58);

    ctx.fillRect(4, Math.round(32 * scale), canvas.width - 8, Math.max(1, Math.round(1.5 * scale)));

    ctx.textAlign = 'right';
    ctx.font = `800 ${Math.round(19 * scale)}px "Cairo", Arial, sans-serif`;
    ctx.fillText(params.repair.device, canvas.width - 10, Math.round(38 * scale), canvas.width - 20);

    ctx.font = `700 ${Math.round(15 * scale)}px "Cairo", Arial, sans-serif`;
    ctx.fillText(params.repair.issue, canvas.width - 10, Math.round(68 * scale), canvas.width - 20);

    const lockStr = `${params.repair.passcode ? `PIN: ${params.repair.passcode}` : ''} ${
      params.repair.pattern ? `نقش: ${params.repair.pattern}` : ''
    }`.trim();
    ctx.font = `900 ${Math.round(16 * scale)}px "Cairo", Arial, sans-serif`;
    ctx.fillText(lockStr || 'بدون قفل', canvas.width - 10, canvas.height - Math.round(28 * scale), canvas.width - 20);
  }

  const gfa = canvasToZplGfa(canvas, 6, 6);
  return [header, gfa, '^PQ1,0,1,Y', '^XZ'].join('\n');
}

/**
 * Renders thermal receipt HTML at 576px (or 512px) and packs it into standard ESC/POS GS v 0
 * raster bit-image slices with auto paper cut for Bixolon SRP-E300.
 */
export async function htmlToEscPosBytes(
  html: string,
  paperWidthPx: 576 | 512 = 576
): Promise<Uint8Array> {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${paperWidthPx}px`;
  host.style.background = '#ffffff';
  host.style.color = '#000000';
  host.style.direction = 'rtl';
  host.style.padding = '8px 12px';
  host.style.boxSizing = 'border-box';
  host.style.zIndex = '-1';
  host.innerHTML = `<div style="width:100%; background:#fff; color:#000; font-family:'Cairo',sans-serif; zoom:2.1;">${html}</div>`;
  document.body.appendChild(host);

  try {
    const imgs = Array.from(host.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) {
          return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
        });
      })
    );

    const canvas = await toCanvas(host, {
      pixelRatio: 1,
      backgroundColor: '#ffffff',
      width: paperWidthPx,
      cacheBust: false,
    });

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas context unavailable');
    }

    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const bytesPerRow = Math.ceil(w / 8);

    const chunks: number[] = [];
    // ESC @ (Initialize printer)
    chunks.push(0x1b, 0x40);

    const sliceHeight = 256;
    for (let yStart = 0; yStart < h; yStart += sliceHeight) {
      const sliceH = Math.min(sliceHeight, h - yStart);
      const xL = bytesPerRow & 0xff;
      const xH = (bytesPerRow >> 8) & 0xff;
      const yL = sliceH & 0xff;
      const yH = (sliceH >> 8) & 0xff;

      // GS v 0 m xL xH yL yH (Raster bit image, m=0 normal)
      chunks.push(0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH);

      for (let row = 0; row < sliceH; row++) {
        const y = yStart + row;
        for (let b = 0; b < bytesPerRow; b++) {
          let byteVal = 0;
          for (let bit = 0; bit < 8; bit++) {
            const x = b * 8 + bit;
            if (x < w) {
              const offset = (y * w + x) * 4;
              const a = imgData[offset + 3];
              const lum =
                0.299 * imgData[offset] +
                0.587 * imgData[offset + 1] +
                0.114 * imgData[offset + 2];
              if (a > 80 && lum < 165) {
                byteVal |= 1 << (7 - bit);
              }
            }
          }
          chunks.push(byteVal);
        }
      }
    }

    // Feed 5 lines + Partial/Full Paper Cut (GS V 66 0)
    chunks.push(0x1b, 0x64, 0x05);
    chunks.push(0x1d, 0x56, 0x42, 0x00);

    return new Uint8Array(chunks);
  } finally {
    document.body.removeChild(host);
  }
}

/**
 * Generates a self-contained Windows .cmd silent print bridge (zero external dependencies)
 * that exposes http://127.0.0.1:19100 for RAW printing to Bixolon E300 & Zebra ZD220.
 */
export function generateWindowsPrintBridgeCmd(): string {
  return [
    '@echo off',
    'title TZS Silent Print Bridge (Bixolon E300 + Zebra ZD220)',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$raw = [System.IO.File]::ReadAllText(\'%~f0\', [System.Text.Encoding]::UTF8); $parts = $raw -split \'#__TZS_PS_START__\', 2; Invoke-Expression $parts[1]"',
    'pause',
    'exit /b',
    '',
    '#__TZS_PS_START__',
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.Drawing',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public class TzsRawPrinter {',
    '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]',
    '  public class DOCINFOW {',
    '    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;',
    '    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;',
    '    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;',
    '  }',
    '  [DllImport("winspool.Drv", EntryPoint="OpenPrinterW", SetLastError=true, CharSet=CharSet.Unicode)]',
    '  public static extern bool OpenPrinter(string src, out IntPtr hPrinter, IntPtr pd);',
    '  [DllImport("winspool.Drv", SetLastError=true)]',
    '  public static extern bool ClosePrinter(IntPtr hPrinter);',
    '  [DllImport("winspool.Drv", EntryPoint="StartDocPrinterW", SetLastError=true, CharSet=CharSet.Unicode)]',
    '  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOW di);',
    '  [DllImport("winspool.Drv", SetLastError=true)]',
    '  public static extern bool EndDocPrinter(IntPtr hPrinter);',
    '  [DllImport("winspool.Drv", SetLastError=true)]',
    '  public static extern bool StartPagePrinter(IntPtr hPrinter);',
    '  [DllImport("winspool.Drv", SetLastError=true)]',
    '  public static extern bool EndPagePrinter(IntPtr hPrinter);',
    '  [DllImport("winspool.Drv", SetLastError=true)]',
    '  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);',
    '',
    '  public static string SendBytes(string printerName, byte[] data, string docName) {',
    '    IntPtr hPrinter = IntPtr.Zero;',
    '    DOCINFOW di = new DOCINFOW { pDocName = string.IsNullOrEmpty(docName) ? "TZS Print Job" : docName, pDataType = "RAW" };',
    '    if (!OpenPrinter(printerName.Normalize(), out hPrinter, IntPtr.Zero)) {',
    '      return "OpenPrinter failed (Win32=" + Marshal.GetLastWin32Error() + ") for: " + printerName;',
    '    }',
    '    IntPtr pUnmanaged = IntPtr.Zero;',
    '    try {',
    '      if (!StartDocPrinter(hPrinter, 1, di)) return "StartDocPrinter failed";',
    '      if (!StartPagePrinter(hPrinter)) return "StartPagePrinter failed";',
    '      pUnmanaged = Marshal.AllocCoTaskMem(data.Length);',
    '      Marshal.Copy(data, 0, pUnmanaged, data.Length);',
    '      int written = 0;',
    '      bool ok = WritePrinter(hPrinter, pUnmanaged, data.Length, out written);',
    '      EndPagePrinter(hPrinter);',
    '      EndDocPrinter(hPrinter);',
    '      return ok ? "" : ("WritePrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")");',
    '    } finally {',
    '      if (pUnmanaged != IntPtr.Zero) Marshal.FreeCoTaskMem(pUnmanaged);',
    '      if (hPrinter != IntPtr.Zero) ClosePrinter(hPrinter);',
    '    }',
    '  }',
    '}',
    '"@',
    '',
    '$listener = New-Object System.Net.HttpListener',
    '$listener.Prefixes.Add("http://127.0.0.1:19100/")',
    '$listener.Start()',
    'Write-Host "=================================================" -ForegroundColor Cyan',
    'Write-Host " TZS Silent Print Bridge Running on 127.0.0.1:19100" -ForegroundColor Green',
    'Write-Host " Keep this window open while using TZS Store POS" -ForegroundColor Yellow',
    'Write-Host "=================================================" -ForegroundColor Cyan',
    '',
    'while ($listener.IsListening) {',
    '  $ctx = $listener.GetContext()',
    '  $req = $ctx.Request',
    '  $res = $ctx.Response',
    '  $res.Headers.Add("Access-Control-Allow-Origin", "*")',
    '  $res.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")',
    '  $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Access-Control-Request-Private-Network")',
    '  $res.Headers.Add("Access-Control-Allow-Private-Network", "true")',
    '',
    '  if ($req.HttpMethod -eq "OPTIONS") {',
    '    $res.StatusCode = 204',
    '    $res.Close()',
    '    continue',
    '  }',
    '',
    '  $payloadOut = "{}"',
    '  $res.StatusCode = 200',
    '  $res.ContentType = "application/json; charset=utf-8"',
    '',
    '  try {',
    '    if ($req.Url.AbsolutePath -eq "/health") {',
    '      $printers = @()',
    '      foreach ($p in [System.Drawing.Printing.PrinterSettings]::InstalledPrinters) { $printers += $p }',
    '      $payloadOut = @{ ok = $true; version = "1.0.0"; printers = $printers } | ConvertTo-Json -Compress',
    '    } elseif ($req.Url.AbsolutePath -eq "/print-raw" -and $req.HttpMethod -eq "POST") {',
    '      $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)',
    '      $bodyText = $reader.ReadToEnd()',
    '      $json = $bodyText | ConvertFrom-Json',
    '      $bytes = [System.Convert]::FromBase64String($json.base64Data)',
    '      $err = [TzsRawPrinter]::SendBytes($json.printerName, $bytes, $json.jobName)',
    '      if ([string]::IsNullOrEmpty($err)) {',
    '        Write-Host ("[" + (Get-Date -Format "HH:mm:ss") + "] Printed " + $bytes.Length + " bytes -> " + $json.printerName) -ForegroundColor Green',
    '        $payloadOut = @{ ok = $true } | ConvertTo-Json -Compress',
    '      } else {',
    '        Write-Host ("[ERR] " + $err) -ForegroundColor Red',
    '        $res.StatusCode = 500',
    '        $payloadOut = @{ ok = $false; error = $err } | ConvertTo-Json -Compress',
    '      }',
    '    } else {',
    '      $res.StatusCode = 404',
    '      $payloadOut = @{ ok = $false; error = "Not Found" } | ConvertTo-Json -Compress',
    '    }',
    '  } catch {',
    '    $res.StatusCode = 500',
    '    $payloadOut = @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress',
    '  }',
    '',
    '  $outBytes = [System.Text.Encoding]::UTF8.GetBytes($payloadOut)',
    '  $res.ContentLength64 = $outBytes.Length',
    '  $res.OutputStream.Write($outBytes, 0, $outBytes.Length)',
    '  $res.Close()',
    '}',
  ].join('\r\n');
}

export function downloadWindowsPrintBridge(): void {
  const script = generateWindowsPrintBridgeCmd();
  const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'TZS-PrintBridge.cmd';
  a.click();
  URL.revokeObjectURL(a.href);
}
