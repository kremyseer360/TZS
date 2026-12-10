import type {
  CurrencyCode,
  DailyStats,
  Invoice,
  Product,
  ReceiptConfig,
  RepairOrder,
  StickerPriceMode,
  StoreState,
} from '../types';
import {
  escHtml,
  formatSyp,
  formatUsd,
  generateThermalBarcodeDataUrl,
  generateQrDataUrl,
  getWarrantyStatus,
  sanitizeSafeImageSrc,
} from './helpers';
import { getThermalLogoUrl, TZS_THERMAL_LOGO } from './logoProcessor';
import { buildPatternLockSvg, parsePatternPoints } from './patternLock';
import {
  buildZebraBatchZpl,
  buildZebraCalibrateZpl,
  buildZebraDeviceZpl,
  buildZebraProductZpl,
  formatStickerPriceText,
  htmlToEscPosBytes,
  isDesktopExeApp,
  loadPrinterBridgeConfig,
  sendEscPosHtmlToDesktop,
  sendRawToBridge,
  sendSilentHtmlToDesktop,
} from './printerBridge';

function renderThermalLogoBlock(state: StoreState, forPreview = false): string {
  const cfg = state.receiptCfg;
  if (!cfg.showLogo) return '';
  const logoSrc = sanitizeSafeImageSrc(getThermalLogoUrl(cfg), TZS_THERMAL_LOGO);
  const widthMm = Math.min(66, Math.max(40, cfg.thermalLogoWidthMm || 54));
  const widthCss = forPreview ? `${Math.round((widthMm / 66) * 100)}%` : `${widthMm}mm`;
  const contrastPct = Math.min(180, Math.max(80, Number(cfg.thermalDarkness) || 115));
  const isCrisp = cfg.thermalLogoMode !== 'grayscale';

  return `
    <div style="width:100%; margin:0; padding:0; line-height:0; text-align:center;">
      <img src="${escHtml(logoSrc)}" class="${isCrisp ? 'thermal-logo-crisp' : ''}" style="width:${widthCss}; max-width:100%; height:auto; display:block; margin:0 auto; padding:0; object-fit:contain; filter:contrast(${contrastPct}%);" alt="TZS Logo" />
    </div>
  `;
}

export async function buildCustomReceiptHtml(
  inv: Invoice,
  state: StoreState,
  forPreview = false
): Promise<string> {
  const cfg = state.receiptCfg;
  const w = getWarrantyStatus(inv);
  const fSize = parseInt(cfg.fontSize, 10) || 12;
  const isBoxed = cfg.borderStyle === 'boxed';
  const isCompact = cfg.borderStyle === 'compact';
  const pad = isCompact ? '2px 0' : '4px 0';

  const rate = inv.exchangeRateAtSale || state.settings.exchangeRate;
  const cMode = inv.currencyMode || (cfg.showSyp ? 'both' : 'usd');

  const formatMoney = (usd: number) =>
    cMode === 'syp' ? formatSyp(usd, rate) : formatUsd(usd);

  const barcodeUrl = cfg.showBarcode
    ? generateThermalBarcodeDataUrl(inv.id, { width: 2, height: 52, fontSize: 13, margin: 16 })
    : '';

  let customQrHtml = '';
  if (cfg.showCustomQr && cfg.qrValue) {
    const qrDataUrl = await generateQrDataUrl(cfg.qrValue, 72);
    if (qrDataUrl) {
      customQrHtml = `
        <div style="text-align:center; margin-top:5px; padding-top:4px; border-top:1px dashed #000;">
          <img src="${qrDataUrl}" style="width:66px; height:66px; display:inline-block;" alt="QR" />
          ${cfg.qrLabel ? `<div style="font-size:${fSize - 2}px; font-weight:700; margin-top:2px;">${escHtml(cfg.qrLabel)}</div>` : ''}
        </div>
      `;
    }
  }

  return `
    <div style="font-size:${fSize}px; line-height:1.35; color:#000; background:#fff; margin:0; padding:0; ${isBoxed ? 'border:1.5px solid #000; padding:4px;' : ''}">
      <div style="text-align:center; border-bottom:1.5px solid #000; padding-bottom:3px; margin-bottom:4px;">
        ${renderThermalLogoBlock(state, forPreview)}
        <div style="font-size:${fSize + 3}px; font-weight:900; line-height:1.15; margin-top:1px;">${escHtml(cfg.shopName)}</div>
        ${cfg.shopSub ? `<div style="font-size:${fSize - 2}px; font-weight:600; line-height:1.2;">${escHtml(cfg.shopSub)}</div>` : ''}
        ${cfg.shopContact ? `<div style="font-size:${fSize - 1}px; font-weight:800; line-height:1.2;" dir="ltr">${escHtml(cfg.shopContact)}</div>` : ''}
      </div>

      ${
        inv.status === 'returned'
          ? `<div style="background:#000; color:#fff; text-align:center; font-weight:900; padding:2px; margin-bottom:4px; font-size:${fSize}px;">فاتورة مرتجعة / ملغاة</div>`
          : ''
      }

      <div style="font-size:${fSize - 1}px; margin-bottom:4px; ${isBoxed ? 'background:#f8fafc; padding:3px; border:1px solid #000;' : ''}">
        <div style="display:flex; justify-content:space-between;">
          <span><strong>رقم:</strong> <span dir="ltr">${escHtml(inv.id)}</span></span>
          <span>${new Date(inv.createdAt).toLocaleDateString('ar-SY')}</span>
        </div>
        ${cfg.showCust ? `<div><strong>الزبون:</strong> ${escHtml(inv.custName)} ${inv.custPhone ? `(<span dir="ltr">${escHtml(inv.custPhone)}</span>)` : ''}</div>` : ''}
        ${cfg.showPay ? `<div><strong>الدفع:</strong> ${escHtml(inv.payment)}</div>` : ''}
        ${inv.createdByName ? `<div><strong>الموظف:</strong> ${escHtml(inv.createdByName)}</div>` : ''}
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:${fSize - 1}px; border-top:1px solid #000; border-bottom:1px solid #000;">
        <thead>
          <tr style="border-bottom:1px solid #000;">
            <th style="text-align:right; padding:${pad}; ${isBoxed ? 'border-left:1px solid #000;' : ''}">الصنف</th>
            <th style="text-align:center; padding:${pad}; ${isBoxed ? 'border-left:1px solid #000;' : ''}">العدد</th>
            <th style="text-align:left; padding:${pad};">السعر</th>
          </tr>
        </thead>
        <tbody>
          ${inv.items
            .map(
              (i) => `
            <tr style="${isBoxed ? 'border-bottom:1px solid #94a3b8;' : ''}">
              <td style="padding:${pad}; ${isBoxed ? 'border-left:1px solid #000;' : ''}">
                ${escHtml(i.name)}
                ${i.serial ? `<div style="font-size:${Math.max(8, fSize - 3)}px; font-family:monospace;">SN: ${escHtml(i.serial)}</div>` : ''}
              </td>
              <td style="text-align:center; font-variant-numeric:tabular-nums; ${isBoxed ? 'border-left:1px solid #000;' : ''}">${i.qty}</td>
              <td style="text-align:left; font-weight:800; font-variant-numeric:tabular-nums;">${escHtml(formatMoney(i.price * i.qty))}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>

      <div style="margin-top:4px;">
        ${inv.discount > 0 ? `<div style="font-size:${fSize - 1}px;">الحسم: -${escHtml(formatMoney(inv.discount))}</div>` : ''}
        <div style="display:flex; justify-content:space-between; align-items:baseline;">
          <span style="font-weight:800;">الإجمالي:</span>
          <span style="font-size:${fSize + 3}px; font-weight:900; font-variant-numeric:tabular-nums;">${escHtml(formatMoney(inv.totalUsd))}</span>
        </div>
        ${
          cMode === 'both' && cfg.showSyp
            ? `<div style="text-align:left; font-size:${fSize - 1}px; font-weight:800;">${escHtml(formatSyp(inv.totalUsd, rate))}</div>`
            : ''
        }
        ${
          cfg.showWarranty
            ? `<div style="margin-top:4px; padding:3px; border:1px solid #000; text-align:center; font-weight:800; font-size:${fSize - 1}px;">
                الضمان: ${escHtml(w.label)}
              </div>`
            : ''
        }
      </div>

      ${barcodeUrl ? `<div style="text-align:center; margin-top:6px; background:#fff;"><img src="${barcodeUrl}" class="thermal-logo-crisp" style="width:94%; max-width:58mm; height:auto; display:inline-block;" alt="Barcode" /></div>` : ''}
      ${customQrHtml}
      ${cfg.footerNote ? `<div style="text-align:center; font-size:${fSize - 2}px; margin-top:4px; font-weight:700;">${escHtml(cfg.footerNote)}</div>` : ''}
    </div>
  `;
}

export function buildRepairTicketHtml(rep: RepairOrder, state: StoreState): string {
  const cfg = state.receiptCfg;
  const barcodeUrl = generateThermalBarcodeDataUrl(rep.id, { width: 2, height: 50, fontSize: 12, margin: 16 });
  const rate = state.settings.exchangeRate || 14500;
  const priceMode: StickerPriceMode = rep.priceDisplayMode || 'both';
  const fmtMoney = (usd: number) => {
    if (priceMode === 'syp') return formatSyp(usd, rate);
    if (priceMode === 'usd') return formatUsd(usd);
    return state.settings.primaryCurrency === 'SYP'
      ? `${formatSyp(usd, rate)} (${formatUsd(usd)})`
      : `${formatUsd(usd)} (${formatSyp(usd, rate)})`;
  };
  const fmtDeposit = (usd: number) =>
    priceMode === 'none'
      ? state.settings.primaryCurrency === 'SYP'
        ? formatSyp(usd, rate)
        : formatUsd(usd)
      : fmtMoney(usd);

  const deposit = rep.depositUsd || 0;
  const remaining = Math.max(0, rep.price - deposit);
  const checksList = Array.isArray(rep.checks) && rep.checks.length > 0 ? rep.checks.join(' · ') : 'لم يحدد';

  return `
    <div style="color:#000; background:#fff; margin:0; padding:0;">
      <div style="text-align:center; border-bottom:1.5px solid #000; padding-bottom:3px; margin-bottom:4px;">
        ${renderThermalLogoBlock(state, false)}
        <div style="font-size:15px; font-weight:900; line-height:1.15; margin-top:1px;">${escHtml(cfg.shopName)} — وصل صيانة</div>
        ${cfg.shopContact ? `<div style="font-size:11px; font-weight:800; line-height:1.2;" dir="ltr">${escHtml(cfg.shopContact)}</div>` : ''}
      </div>
      <div style="font-size:11px; line-height:1.45;">
        <div><strong>رقم الوصل:</strong> <span dir="ltr">${escHtml(rep.id)}</span></div>
        <div><strong>التاريخ:</strong> ${new Date(rep.createdAt).toLocaleString('ar-SY')}</div>
        <div><strong>الزبون:</strong> ${escHtml(rep.custName)} (${escHtml(rep.custPhone || '-')})</div>
        <div><strong>الجهاز:</strong> ${escHtml(rep.device)}</div>
        ${rep.imei ? `<div><strong>SN / IMEI:</strong> <span dir="ltr">${escHtml(rep.imei)}</span></div>` : ''}
        <div><strong>العطل:</strong> ${escHtml(rep.issue)}</div>
        ${rep.accessories ? `<div><strong>الملحقات:</strong> ${escHtml(rep.accessories)}</div>` : ''}
        ${rep.conditionNote ? `<div><strong>الحالة الظاهرية:</strong> ${escHtml(rep.conditionNote)}</div>` : ''}
        <div style="border-top:1px dashed #000; border-bottom:1px dashed #000; padding:3px 0; margin:3px 0;">
          <strong>فحص الاستلام:</strong> ${escHtml(checksList)}
        </div>
        <div><strong>التكلفة المتوقعة:</strong> ${
          priceMode === 'none'
            ? 'تُحدد بعد الفحص'
            : rep.price <= 0
            ? 'تُحدد بعد الفحص'
            : escHtml(fmtMoney(rep.price))
        }</div>
        ${deposit > 0 ? `<div><strong>العربون المدفوع:</strong> ${escHtml(fmtDeposit(deposit))}</div>` : ''}
        ${deposit > 0 && priceMode !== 'none' && rep.price > 0 ? `<div><strong>المتبقي عند التسليم:</strong> ${escHtml(fmtMoney(remaining))}</div>` : ''}
        ${rep.estimatedDelivery ? `<div><strong>موعد التسليم المتوقع:</strong> ${escHtml(rep.estimatedDelivery)}</div>` : ''}
      </div>
      <div style="text-align:center; margin-top:6px; background:#fff;">
        ${barcodeUrl ? `<img src="${barcodeUrl}" class="thermal-logo-crisp" style="width:94%; max-width:58mm; height:auto; display:inline-block;" alt="Barcode" />` : ''}
        <div style="font-size:9.5px; margin-top:2px;">المحل غير مسؤول عن البيانات، يرجى أخذ نسخة احتياطية.</div>
      </div>
      <div class="cut-line">--- ملصق الورشة (يوضع مع الجهاز) ---</div>
      <div style="border:1.5px solid #000; padding:4px; font-size:11px;">
        <div style="display:flex; justify-content:space-between; font-weight:900;">
          <span>${escHtml(rep.id)}</span>
          <span>${escHtml(rep.custName)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; margin-top:3px;">
          <div style="flex:1; min-width:0;">
            <div style="font-weight:800;">${escHtml(rep.device)}</div>
            ${rep.custPhone ? `<div>هاتف: <span dir="ltr">${escHtml(rep.custPhone)}</span></div>` : ''}
            <div>العطل: ${escHtml(rep.issue)}</div>
            ${rep.accessories ? `<div>ملحقات: ${escHtml(rep.accessories)}</div>` : ''}
            ${rep.passcode || rep.pattern ? `<div><strong>القفل/الرمز:</strong> ${rep.passcode ? `PIN: ${escHtml(rep.passcode)}` : ''} ${rep.pattern ? `نقش: <span dir="ltr">${escHtml(rep.pattern)}</span>` : ''}</div>` : ''}
          </div>
          ${parsePatternPoints(rep.pattern).length > 0 ? `<div style="flex-shrink:0;">${buildPatternLockSvg(rep.pattern, 56)}</div>` : ''}
        </div>
      </div>
    </div>
  `;
}

export function buildZReportHtml(z: DailyStats, state: StoreState): string {
  const cfg = state.receiptCfg;
  const fmt = (usd: number) =>
    state.settings.primaryCurrency === 'SYP'
      ? formatSyp(usd, state.settings.exchangeRate)
      : formatUsd(usd);

  return `
    <div style="color:#000; background:#fff; margin:0; padding:0;">
      <div style="text-align:center; border-bottom:1.5px solid #000; padding-bottom:3px; margin-bottom:4px;">
        ${renderThermalLogoBlock(state, false)}
        <div style="font-size:14px; font-weight:900; line-height:1.15; margin-top:1px;">${escHtml(cfg.shopName)}</div>
        <div style="font-size:12px; font-weight:900; background:#000; color:#fff; padding:2px; margin-top:2px;">تقرير الجرد اليومي (Z-REPORT)</div>
        <div style="font-size:11px; margin-top:2px;">التاريخ: <strong>${escHtml(z.target)}</strong></div>
      </div>
      <div style="font-size:11px; line-height:1.65;">
        <div style="display:flex; justify-content:space-between;"><span>فواتير المبيعات والصيانة الفعالة:</span><strong>${z.dayInvoices.length}</strong></div>
        ${z.returnedInvoicesCount > 0 ? `<div style="display:flex; justify-content:space-between;"><span>فواتير مرتجعة:</span><strong>${z.returnedInvoicesCount}</strong></div>` : ''}
        <div style="display:flex; justify-content:space-between;"><span>مبيعات الكاش (نقدي):</span><strong>${escHtml(fmt(z.cashSales))}</strong></div>
        <div style="display:flex; justify-content:space-between;"><span>مبيعات شام كاش:</span><strong>${escHtml(fmt(z.shamSales))}</strong></div>
        <div style="display:flex; justify-content:space-between;"><span>سيريتل / MTN كاش:</span><strong>${escHtml(fmt(z.mobileSales))}</strong></div>
        <div style="display:flex; justify-content:space-between;"><span>مبيعات آجلة (ذمم):</span><strong>${escHtml(fmt(z.debtSales))}</strong></div>
        ${z.repairsTotal > 0 ? `<div style="display:flex; justify-content:space-between; border-top:1px dashed #000; padding-top:3px;"><span>صيانة مسلّمة بدون فاتورة (${z.dayRepairs.length}):</span><strong>${escHtml(fmt(z.repairsTotal))}</strong></div>` : ''}
        ${z.debtCollectedToday > 0 ? `<div style="display:flex; justify-content:space-between;"><span>تحصيلات ديون اليوم:</span><strong>+${escHtml(fmt(z.debtCollectedToday))}</strong></div>` : ''}
        <div style="display:flex; justify-content:space-between;"><span>مصاريف اليوم (${z.dayExpenses.length}):</span><strong>-${escHtml(fmt(z.expTotal))}</strong></div>
        <div style="display:flex; justify-content:space-between; border-top:1.5px solid #000; margin-top:4px; padding-top:4px; font-size:13px;">
          <span>صافي النقد بالصندوق:</span><strong>${escHtml(fmt(z.netDrawerCash))}</strong>
        </div>
        <div style="text-align:left; font-size:11px; font-weight:800;">${
          state.settings.primaryCurrency === 'SYP'
            ? formatUsd(z.netDrawerCash)
            : escHtml(formatSyp(z.netDrawerCash, state.settings.exchangeRate))
        }</div>
      </div>
      <div style="text-align:center; font-size:9.5px; margin-top:6px; border-top:1px dashed #000; padding-top:4px;">
        وقت الطباعة: ${new Date().toLocaleTimeString('ar-SY')}
      </div>
    </div>
  `;
}

export interface SmartPrintResult {
  route: 'bridge' | 'browser' | 'browser-fallback';
  printer?: string;
  error?: string;
}

export function buildZebraStickersHtml(
  prod: Product,
  wMm: number,
  hMm: number,
  copies: number,
  priceMode: StickerPriceMode | boolean,
  showShop: boolean,
  exchangeRate: number,
  primaryCurrency: CurrencyCode = 'SYP',
  showLogo = false,
  logoDataUrl?: string
): string {
  const effectivePriceMode: StickerPriceMode =
    typeof priceMode === 'boolean' ? (priceMode ? 'both' : 'none') : priceMode;
  const priceText = formatStickerPriceText(
    prod.price,
    effectivePriceMode,
    primaryCurrency,
    exchangeRate
  );
  const barHeight = Math.max(18, Math.round(hMm * (priceText ? 1.0 : 1.2)));
  const barWidth = wMm <= 42 ? 1.25 : 1.65;
  const barcodeUrl = generateThermalBarcodeDataUrl(prod.barcode, {
    width: barWidth,
    height: barHeight,
    fontSize: 10,
    margin: 4,
  });

  const safeH = Math.max(12, Number((hMm - 0.6).toFixed(2)));
  const safeLogoSrc = sanitizeSafeImageSrc(logoDataUrl || TZS_THERMAL_LOGO, TZS_THERMAL_LOGO);

  const single = `
    <div class="sticker-page" style="width:${wMm}mm; height:${safeH}mm; padding:0.7mm; color:#000; background:#fff;">
      <div style="width:100%; display:flex; align-items:center; justify-content:center; gap:1.5mm;">
        ${showLogo ? `<img src="${escHtml(safeLogoSrc)}" class="thermal-logo-crisp" style="height:${showShop ? '5.2mm' : '4.2mm'}; width:auto; max-width:9mm; object-fit:contain; flex-shrink:0;" alt="Logo" />` : ''}
        <div style="flex:1; min-width:0; text-align:center;">
          ${showShop ? `<div style="font-size:6.5px; font-weight:900; line-height:1;">TZS — TECH ZONE STORE</div>` : ''}
          <div style="font-size:8px; font-weight:800; line-height:1.05; max-width:100%; overflow:hidden; white-space:nowrap; text-overflow:ellipsis;">${escHtml(prod.name)}</div>
        </div>
      </div>
      ${barcodeUrl ? `<img src="${barcodeUrl}" style="max-width:94%; max-height:${Math.round(hMm * (priceText ? 0.46 : 0.56))}mm; margin:0.5px 0;" alt="Barcode" />` : ''}
      ${priceText ? `<div style="font-size:8px; font-weight:900; line-height:1;">${escHtml(priceText)}</div>` : ''}
    </div>
  `;
  return single.repeat(copies);
}

export function buildZebraBatchStickersHtml(params: {
  items: { product: Product; copies: number }[];
  wMm: number;
  hMm: number;
  priceMode?: StickerPriceMode;
  showPrice?: boolean;
  showShop: boolean;
  showLogo?: boolean;
  logoDataUrl?: string;
  exchangeRate: number;
  primaryCurrency: CurrencyCode;
}): string {
  const mode: StickerPriceMode =
    params.priceMode ?? (params.showPrice === false ? 'none' : 'both');
  return params.items
    .filter((it) => it.copies > 0)
    .map((it) =>
      buildZebraStickersHtml(
        it.product,
        params.wMm,
        params.hMm,
        it.copies,
        mode,
        params.showShop,
        params.exchangeRate,
        params.primaryCurrency,
        Boolean(params.showLogo),
        params.logoDataUrl
      )
    )
    .join('');
}

export function buildZebraDeviceStickerHtml(
  rep: RepairOrder,
  wMm: number,
  hMm: number,
  opts?: { showLogo?: boolean; logoDataUrl?: string }
): string {
  const safeH = Math.max(12, Number((hMm - 0.6).toFixed(2)));
  const showLogo = opts?.showLogo !== false;
  const safeLogoSrc = sanitizeSafeImageSrc(opts?.logoDataUrl || TZS_THERMAL_LOGO, TZS_THERMAL_LOGO);
  const hasPattern = parsePatternPoints(rep.pattern).length > 0;
  const patSizePx = Math.max(42, Math.min(54, Math.round(hMm * 2.0)));

  return `
    <div class="sticker-page" style="width:${wMm}mm; height:${safeH}mm; padding:1mm; border:1px solid #000; text-align:right; align-items:stretch; justify-content:flex-start; color:#000; background:#fff;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:1mm; font-size:7.5px; font-weight:900; border-bottom:1px solid #000; padding-bottom:0.5mm; line-height:1.1;">
        <div style="display:flex; align-items:center; gap:1mm; min-width:0;">
          ${showLogo ? `<img src="${escHtml(safeLogoSrc)}" class="thermal-logo-crisp" style="height:3.2mm; width:auto; max-width:7mm; object-fit:contain; flex-shrink:0;" alt="Logo" />` : ''}
          <span style="overflow:hidden; white-space:nowrap; text-overflow:ellipsis;">${escHtml(rep.custName)}</span>
        </div>
        <span dir="ltr" style="flex-shrink:0;">${escHtml(rep.id)}</span>
      </div>
      <div style="flex:1; display:flex; align-items:stretch; justify-content:space-between; gap:1.2mm; margin-top:0.8mm; min-height:0;">
        <div style="flex:1; min-width:0; display:flex; flex-direction:column; justify-content:space-between; text-align:right;">
          <div>
            ${rep.custPhone ? `<div style="font-size:7px; font-weight:900; line-height:1.1;" dir="ltr">${escHtml(rep.custPhone)}</div>` : ''}
            <div style="font-size:8px; font-weight:900; line-height:1.1; margin-top:0.4mm; overflow:hidden; white-space:nowrap; text-overflow:ellipsis;">${escHtml(rep.device)}</div>
            <div style="font-size:7px; line-height:1.15; margin-top:0.4mm; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;">${escHtml(rep.issue)}</div>
          </div>
          <div style="font-size:7.5px; font-weight:900; line-height:1.1; overflow:hidden; white-space:nowrap; text-overflow:ellipsis;">
            ${
              rep.passcode
                ? `PIN: <span dir="ltr">${escHtml(rep.passcode)}</span>`
                : !hasPattern && rep.accessories
                ? `ملحقات: ${escHtml(rep.accessories)}`
                : !hasPattern
                ? 'بدون رمز قفل'
                : ''
            }
          </div>
        </div>
        ${
          hasPattern
            ? `<div style="flex-shrink:0; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                ${buildPatternLockSvg(rep.pattern, patSizePx)}
                <div style="font-size:6px; font-family:monospace; font-weight:800; line-height:1; margin-top:0.4mm;" dir="ltr">${escHtml(rep.pattern)}</div>
              </div>`
            : ''
        }
      </div>
    </div>
  `;
}

export async function triggerPrintWithSize(
  html: string,
  pageSizeCss: string,
  containerWidthCss: string
): Promise<void> {
  let styleEl = document.getElementById('dynamic-page-style') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamic-page-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { size: ${pageSizeCss}; margin: 0 !important; } }`;

  let area = document.getElementById('thermal-print-area');
  if (!area) {
    area = document.createElement('div');
    area.id = 'thermal-print-area';
    document.body.appendChild(area);
  }

  area.style.width = containerWidthCss;
  area.style.boxSizing = 'border-box';
  if (pageSizeCss.includes('auto')) {
    area.style.margin = '0 auto';
    area.style.padding = '0 3.5mm 3mm 1.5mm';
    area.style.direction = 'rtl';
    area.style.overflowX = 'hidden';
    area.style.fontWeight = '800';
  } else {
    area.style.margin = '0';
    area.style.padding = '0';
  }
  area.innerHTML = html;

  const imgs = Array.from(area.querySelectorAll('img'));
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

  requestAnimationFrame(() => {
    setTimeout(() => window.print(), 60);
  });
}

async function route80mmHtml(html: string, jobName: string): Promise<SmartPrintResult> {
  const bridge = loadPrinterBridgeConfig();
  if (bridge.enabled && bridge.receiptPrinterName) {
    try {
      if (isDesktopExeApp()) {
        if (bridge.receiptMode === 'escpos') {
          const escRes = await sendEscPosHtmlToDesktop({
            printerName: bridge.receiptPrinterName,
            html,
            paperWidthPx: bridge.receiptWidthPx || 512,
            jobName,
          });
          if (escRes.ok) {
            return { route: 'bridge', printer: bridge.receiptPrinterName };
          }
          await triggerPrintWithSize(html, '80mm auto', '66mm');
          return { route: 'browser-fallback', error: escRes.error };
        }

        const res = await sendSilentHtmlToDesktop({
          printerName: bridge.receiptPrinterName,
          html,
          mode: 'receipt80mm',
        });
        if (res.ok) {
          return { route: 'bridge', printer: bridge.receiptPrinterName };
        }
        await triggerPrintWithSize(html, '80mm auto', '66mm');
        return { route: 'browser-fallback', error: res.error };
      }

      const escPosBytes = await htmlToEscPosBytes(html, bridge.receiptWidthPx || 512);
      const res = await sendRawToBridge({
        printerName: bridge.receiptPrinterName,
        rawBytes: escPosBytes,
        jobName,
        bridgeUrl: bridge.bridgeUrl,
      });
      if (res.ok) {
        return { route: 'bridge', printer: bridge.receiptPrinterName };
      }
      await triggerPrintWithSize(html, '80mm auto', '66mm');
      return { route: 'browser-fallback', error: res.error };
    } catch (err) {
      await triggerPrintWithSize(html, '80mm auto', '66mm');
      return {
        route: 'browser-fallback',
        error: err instanceof Error ? err.message : 'ESC/POS error',
      };
    }
  }
  await triggerPrintWithSize(html, '80mm auto', '66mm');
  return { route: 'browser' };
}

export async function calibrateZebraPrinter(
  wMm: number,
  hMm: number
): Promise<{ ok: boolean; error?: string }> {
  const bridge = loadPrinterBridgeConfig();
  if (!bridge.stickerPrinterName) {
    return { ok: false, error: 'اختر طابعة Zebra ZD220 أولاً من القائمة.' };
  }
  const zpl = buildZebraCalibrateZpl(wMm, hMm, bridge);
  return sendRawToBridge({
    printerName: bridge.stickerPrinterName,
    rawBytes: new TextEncoder().encode(zpl),
    jobName: 'TZS-Zebra-Calibrate-Gap',
    bridgeUrl: bridge.bridgeUrl,
  });
}

export async function smartPrintReceipt(inv: Invoice, state: StoreState): Promise<SmartPrintResult> {
  const html = await buildCustomReceiptHtml(inv, state, false);
  return route80mmHtml(html, `TZS-Invoice-${inv.id}`);
}

export async function smartPrintRepairTicket(
  rep: RepairOrder,
  state: StoreState
): Promise<SmartPrintResult> {
  const html = buildRepairTicketHtml(rep, state);
  return route80mmHtml(html, `TZS-Repair-${rep.id}`);
}

export async function smartPrintZReport(z: DailyStats, state: StoreState): Promise<SmartPrintResult> {
  const html = buildZReportHtml(z, state);
  return route80mmHtml(html, `TZS-ZReport-${z.target}`);
}

export async function smartPrintProductStickers(params: {
  product: Product;
  wMm: number;
  hMm: number;
  copies: number;
  priceMode?: StickerPriceMode;
  showPrice?: boolean;
  showShop: boolean;
  showLogo?: boolean;
  receiptCfg?: ReceiptConfig;
  exchangeRate: number;
  primaryCurrency: CurrencyCode;
}): Promise<SmartPrintResult> {
  const bridge = loadPrinterBridgeConfig();
  const logoDataUrl = params.receiptCfg ? getThermalLogoUrl(params.receiptCfg) : TZS_THERMAL_LOGO;
  const priceMode: StickerPriceMode =
    params.priceMode ?? (params.showPrice === false ? 'none' : 'both');

  const buildFallbackHtml = () =>
    buildZebraStickersHtml(
      params.product,
      params.wMm,
      params.hMm,
      params.copies,
      priceMode,
      params.showShop,
      params.exchangeRate,
      params.primaryCurrency,
      Boolean(params.showLogo),
      logoDataUrl
    );

  if (bridge.enabled && bridge.stickerPrinterName) {
    try {
      if (isDesktopExeApp() && bridge.zebraMode === 'driver') {
        const res = await sendSilentHtmlToDesktop({
          printerName: bridge.stickerPrinterName,
          html: buildFallbackHtml(),
          mode: 'sticker',
          wMm: params.wMm,
          hMm: params.hMm,
        });
        if (res.ok) {
          return { route: 'bridge', printer: bridge.stickerPrinterName };
        }
        await triggerPrintWithSize(
          buildFallbackHtml(),
          `${params.wMm}mm ${params.hMm}mm`,
          `${params.wMm}mm`
        );
        return { route: 'browser-fallback', error: res.error };
      }

      const zpl = await buildZebraProductZpl({
        ...params,
        priceMode,
        logoDataUrl,
        bridgeCfg: bridge,
      });
      const rawBytes = new TextEncoder().encode(zpl);
      const res = await sendRawToBridge({
        printerName: bridge.stickerPrinterName,
        rawBytes,
        jobName: `TZS-Label-${params.product.barcode}`,
        bridgeUrl: bridge.bridgeUrl,
      });
      if (res.ok) {
        return { route: 'bridge', printer: bridge.stickerPrinterName };
      }
      await triggerPrintWithSize(
        buildFallbackHtml(),
        `${params.wMm}mm ${params.hMm}mm`,
        `${params.wMm}mm`
      );
      return { route: 'browser-fallback', error: res.error };
    } catch (err) {
      await triggerPrintWithSize(
        buildFallbackHtml(),
        `${params.wMm}mm ${params.hMm}mm`,
        `${params.wMm}mm`
      );
      return {
        route: 'browser-fallback',
        error: err instanceof Error ? err.message : 'ZPL error',
      };
    }
  }

  await triggerPrintWithSize(
    buildFallbackHtml(),
    `${params.wMm}mm ${params.hMm}mm`,
    `${params.wMm}mm`
  );
  return { route: 'browser' };
}

export async function smartPrintBatchStickers(params: {
  items: { product: Product; copies: number }[];
  wMm: number;
  hMm: number;
  priceMode?: StickerPriceMode;
  showPrice?: boolean;
  showShop: boolean;
  showLogo?: boolean;
  receiptCfg?: ReceiptConfig;
  exchangeRate: number;
  primaryCurrency: CurrencyCode;
}): Promise<SmartPrintResult> {
  const bridge = loadPrinterBridgeConfig();
  const logoDataUrl = params.receiptCfg ? getThermalLogoUrl(params.receiptCfg) : TZS_THERMAL_LOGO;
  const priceMode: StickerPriceMode =
    params.priceMode ?? (params.showPrice === false ? 'none' : 'both');

  if (bridge.enabled && bridge.stickerPrinterName) {
    try {
      if (isDesktopExeApp() && bridge.zebraMode === 'driver') {
        const html = buildZebraBatchStickersHtml({ ...params, priceMode, logoDataUrl });
        const res = await sendSilentHtmlToDesktop({
          printerName: bridge.stickerPrinterName,
          html,
          mode: 'sticker',
          wMm: params.wMm,
          hMm: params.hMm,
        });
        if (res.ok) {
          return { route: 'bridge', printer: bridge.stickerPrinterName };
        }
        await triggerPrintWithSize(html, `${params.wMm}mm ${params.hMm}mm`, `${params.wMm}mm`);
        return { route: 'browser-fallback', error: res.error };
      }

      const zpl = await buildZebraBatchZpl({
        ...params,
        priceMode,
        logoDataUrl,
        bridgeCfg: bridge,
      });
      const rawBytes = new TextEncoder().encode(zpl);
      const res = await sendRawToBridge({
        printerName: bridge.stickerPrinterName,
        rawBytes,
        jobName: `TZS-BatchLabels-${params.items.length}`,
        bridgeUrl: bridge.bridgeUrl,
      });
      if (res.ok) {
        return { route: 'bridge', printer: bridge.stickerPrinterName };
      }
      const html = buildZebraBatchStickersHtml({ ...params, priceMode, logoDataUrl });
      await triggerPrintWithSize(html, `${params.wMm}mm ${params.hMm}mm`, `${params.wMm}mm`);
      return { route: 'browser-fallback', error: res.error };
    } catch (err) {
      const html = buildZebraBatchStickersHtml({ ...params, priceMode, logoDataUrl });
      await triggerPrintWithSize(html, `${params.wMm}mm ${params.hMm}mm`, `${params.wMm}mm`);
      return {
        route: 'browser-fallback',
        error: err instanceof Error ? err.message : 'ZPL batch error',
      };
    }
  }

  const html = buildZebraBatchStickersHtml({ ...params, priceMode, logoDataUrl });
  await triggerPrintWithSize(html, `${params.wMm}mm ${params.hMm}mm`, `${params.wMm}mm`);
  return { route: 'browser' };
}

export async function smartPrintDeviceSticker(
  rep: RepairOrder,
  wMm: number,
  hMm: number,
  receiptCfg?: ReceiptConfig
): Promise<SmartPrintResult> {
  const bridge = loadPrinterBridgeConfig();
  const showLogo = receiptCfg ? receiptCfg.showLogo !== false : true;
  const logoDataUrl = receiptCfg ? getThermalLogoUrl(receiptCfg) : TZS_THERMAL_LOGO;

  if (bridge.enabled && bridge.stickerPrinterName) {
    try {
      if (isDesktopExeApp() && bridge.zebraMode === 'driver') {
        const html = buildZebraDeviceStickerHtml(rep, wMm, hMm, { showLogo, logoDataUrl });
        const res = await sendSilentHtmlToDesktop({
          printerName: bridge.stickerPrinterName,
          html,
          mode: 'sticker',
          wMm,
          hMm,
        });
        if (res.ok) {
          return { route: 'bridge', printer: bridge.stickerPrinterName };
        }
        await triggerPrintWithSize(html, `${wMm}mm ${hMm}mm`, `${wMm}mm`);
        return { route: 'browser-fallback', error: res.error };
      }

      const zpl = await buildZebraDeviceZpl({
        repair: rep,
        wMm,
        hMm,
        showLogo,
        logoDataUrl,
        bridgeCfg: bridge,
      });
      const rawBytes = new TextEncoder().encode(zpl);
      const res = await sendRawToBridge({
        printerName: bridge.stickerPrinterName,
        rawBytes,
        jobName: `TZS-Device-${rep.id}`,
        bridgeUrl: bridge.bridgeUrl,
      });
      if (res.ok) {
        return { route: 'bridge', printer: bridge.stickerPrinterName };
      }
      const html = buildZebraDeviceStickerHtml(rep, wMm, hMm, { showLogo, logoDataUrl });
      await triggerPrintWithSize(html, `${wMm}mm ${hMm}mm`, `${wMm}mm`);
      return { route: 'browser-fallback', error: res.error };
    } catch (err) {
      const html = buildZebraDeviceStickerHtml(rep, wMm, hMm, { showLogo, logoDataUrl });
      await triggerPrintWithSize(html, `${wMm}mm ${hMm}mm`, `${wMm}mm`);
      return {
        route: 'browser-fallback',
        error: err instanceof Error ? err.message : 'ZPL device error',
      };
    }
  }

  const html = buildZebraDeviceStickerHtml(rep, wMm, hMm, { showLogo, logoDataUrl });
  await triggerPrintWithSize(html, `${wMm}mm ${hMm}mm`, `${wMm}mm`);
  return { route: 'browser' };
}
