import React, { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import type { CurrencyCode, Product, ReceiptConfig, StickerPriceMode } from '../../types';
import { generateCrispBarcodeDataUrl } from '../../utils/helpers';
import { getThermalLogoUrl } from '../../utils/logoProcessor';
import { formatStickerPriceText } from '../../utils/printerBridge';

const STICKER_PREFS_KEY = 'tzs_sticker_prefs_v1';

interface SavedStickerPrefs {
  priceMode: StickerPriceMode;
  showShop: boolean;
  showLogo: boolean;
}

export function loadStickerPrefs(): SavedStickerPrefs {
  try {
    const raw = localStorage.getItem(STICKER_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<SavedStickerPrefs>;
      const mode: StickerPriceMode =
        p.priceMode === 'syp' || p.priceMode === 'usd' || p.priceMode === 'none' || p.priceMode === 'both'
          ? p.priceMode
          : 'both';
      return {
        priceMode: mode,
        showShop: p.showShop !== false,
        showLogo: p.showLogo !== false,
      };
    }
  } catch {
    // ignore
  }
  return { priceMode: 'both', showShop: true, showLogo: true };
}

export function saveStickerPrefs(prefs: SavedStickerPrefs): void {
  try {
    localStorage.setItem(STICKER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

interface BarcodeLabelModalProps {
  product: Product | null;
  receiptCfg: ReceiptConfig;
  defaultW: number;
  defaultH: number;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onPrintStickers: (params: {
    product: Product;
    wMm: number;
    hMm: number;
    copies: number;
    priceMode: StickerPriceMode;
    showShop: boolean;
    showLogo: boolean;
  }) => void;
}

const PRICE_MODES: { id: StickerPriceMode; label: string }[] = [
  { id: 'both', label: 'دولار + سوري' },
  { id: 'syp', label: 'سوري فقط' },
  { id: 'usd', label: 'دولار فقط' },
  { id: 'none', label: 'بدون سعر' },
];

export const BarcodeLabelModal: React.FC<BarcodeLabelModalProps> = ({
  product,
  receiptCfg,
  defaultW,
  defaultH,
  primaryCurrency,
  exchangeRate,
  onClose,
  onPrintStickers,
}) => {
  const [wMm, setWMm] = useState(defaultW || 40);
  const [hMm, setHMm] = useState(defaultH || 25);
  const [copies, setCopies] = useState(1);
  const [priceMode, setPriceMode] = useState<StickerPriceMode>(() => loadStickerPrefs().priceMode);
  const [showShop, setShowShop] = useState<boolean>(() => loadStickerPrefs().showShop);
  const [showLogo, setShowLogo] = useState<boolean>(() => loadStickerPrefs().showLogo);

  useEffect(() => {
    setWMm(defaultW || 40);
    setHMm(defaultH || 25);
    setCopies(1);
  }, [product, defaultW, defaultH]);

  useEffect(() => {
    saveStickerPrefs({ priceMode, showShop, showLogo });
  }, [priceMode, showShop, showLogo]);

  if (!product) return null;

  const safeW = Math.max(20, wMm || 40);
  const safeH = Math.max(15, hMm || 25);
  const priceText = formatStickerPriceText(product.price, priceMode, primaryCurrency, exchangeRate);
  const barHeight = Math.max(20, Math.round(safeH * (priceText ? 1.05 : 1.25)));
  const barWidth = safeW <= 42 ? 1.3 : 1.7;
  const barcodeUrl = generateCrispBarcodeDataUrl(product.barcode, {
    width: barWidth,
    height: barHeight,
    fontSize: 10,
    margin: 1,
  });
  const logoUrl = getThermalLogoUrl(receiptCfg);

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-center border border-slate-200 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942]">
            طباعة ستيكر باركود (Zebra ZD220)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs text-right">
          <div>
            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
              العرض (مم):
            </label>
            <input
              type="number"
              min={20}
              max={110}
              value={wMm}
              onChange={(e) => setWMm(parseFloat(e.target.value) || 40)}
              className="w-full p-1.5 border border-slate-200 rounded-lg bg-white font-bold text-center tabular-nums"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
              الارتفاع (مم):
            </label>
            <input
              type="number"
              min={15}
              max={150}
              value={hMm}
              onChange={(e) => setHMm(parseFloat(e.target.value) || 25)}
              className="w-full p-1.5 border border-slate-200 rounded-lg bg-white font-bold text-center tabular-nums"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
              عدد الستيكرات:
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={copies}
              onChange={(e) => setCopies(Math.min(100, Math.max(1, parseInt(e.target.value, 10) || 1)))}
              className="w-full p-1.5 border border-slate-200 rounded-lg bg-white font-bold text-center tabular-nums"
            />
          </div>
        </div>

        <div className="bg-slate-200 p-4 rounded-xl flex justify-center items-center">
          <div
            className="border border-dashed border-slate-500 bg-white flex flex-col items-center justify-center overflow-hidden shadow-xs"
            style={{
              width: `${Math.round(safeW * 3.78)}px`,
              height: `${Math.round(safeH * 3.78)}px`,
              padding: '3px',
            }}
          >
            <div className="w-full flex items-center justify-center gap-1">
              {showLogo && (
                <img
                  src={logoUrl}
                  alt="TZS"
                  className="h-4 w-auto max-w-[30px] object-contain shrink-0"
                />
              )}
              <div className="flex-1 min-w-0 text-center">
                {showShop && (
                  <div className="text-[7px] font-extrabold text-slate-800 leading-none truncate">
                    TZS — TECH ZONE STORE
                  </div>
                )}
                <div className="text-[9px] font-extrabold text-slate-900 truncate leading-tight">
                  {product.name}
                </div>
              </div>
            </div>
            {barcodeUrl && (
              <img
                src={barcodeUrl}
                alt={product.barcode}
                className="max-w-full"
                style={{ maxHeight: `${Math.round(safeH * (priceText ? 1.75 : 2.15))}px` }}
              />
            )}
            {priceText && (
              <div className="text-[8.5px] font-black text-slate-900 leading-none tabular-nums">
                {priceText}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl">
            {PRICE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPriceMode(m.id)}
                className={`py-1.5 px-1 rounded-lg font-bold text-[11px] transition cursor-pointer ${
                  priceMode === m.id
                    ? 'bg-[#151942] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-center gap-5 pt-0.5">
            <label className="flex items-center gap-1.5 cursor-pointer font-bold">
              <input
                type="checkbox"
                checked={showLogo}
                onChange={(e) => setShowLogo(e.target.checked)}
                className="accent-purple-600"
              />
              <span>إظهار اللوغو (Logo)</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer font-bold">
              <input
                type="checkbox"
                checked={showShop}
                onChange={(e) => setShowShop(e.target.checked)}
                className="accent-purple-600"
              />
              <span>اسم المحل</span>
            </label>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onPrintStickers({
              product,
              wMm: safeW,
              hMm: safeH,
              copies,
              priceMode,
              showShop,
              showLogo,
            });
            onClose();
          }}
          className="w-full py-2.5 bg-[#151942] hover:bg-[#232966] text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>طباعة على طابعة الستيكرات Zebra</span>
        </button>
      </div>
    </div>
  );
};
