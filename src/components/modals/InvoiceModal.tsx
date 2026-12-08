import React, { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { Download, MessageCircle, Printer, X } from 'lucide-react';
import type { Invoice, InvoiceCurrencyMode, StoreState } from '../../types';
import {
  formatSyp,
  formatUsd,
  generateCrispBarcodeDataUrl,
  generateQrDataUrl,
  getWarrantyStatus,
  normalizePhoneForWhatsApp,
} from '../../utils/helpers';
import { getScreenLogoUrl } from '../../utils/logoProcessor';

interface InvoiceModalProps {
  invoice: Invoice | null;
  state: StoreState;
  onClose: () => void;
  onPrintThermal: (inv: Invoice) => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  invoice,
  state,
  onClose,
  onPrintThermal,
}) => {
  const captureRef = useRef<HTMLDivElement | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [cMode, setCMode] = useState<InvoiceCurrencyMode>('both');

  useEffect(() => {
    if (!invoice) return;
    setCMode(
      invoice.currencyMode || (state.settings.primaryCurrency === 'SYP' ? 'syp' : 'both')
    );
    let active = true;
    const cfg = state.receiptCfg;
    const target =
      cfg.showCustomQr && cfg.qrValue ? cfg.qrValue : `TZS|${invoice.id}|$${invoice.totalUsd}`;
    generateQrDataUrl(target, 64).then((url) => {
      if (active) setQrUrl(url);
    });
    return () => {
      active = false;
    };
  }, [invoice, state.receiptCfg, state.settings.primaryCurrency]);

  if (!invoice) return null;

  const cfg = state.receiptCfg;
  const rate = invoice.exchangeRateAtSale || state.settings.exchangeRate || 1;
  const warranty = getWarrantyStatus(invoice);
  const barcodeImg = generateCrispBarcodeDataUrl(invoice.id, {
    width: 1.6,
    height: 36,
    fontSize: 11,
    margin: 0,
  });

  const formatLine = (usd: number) =>
    cMode === 'syp' ? formatSyp(usd, rate) : formatUsd(usd);

  const handleDownloadPng = async () => {
    if (!captureRef.current) return;
    let dataUrl = '';
    try {
      dataUrl = await toPng(captureRef.current, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        skipFonts: true,
      });
    } catch {
      dataUrl = await toPng(captureRef.current, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        skipFonts: true,
        cacheBust: true,
      });
    }
    const link = document.createElement('a');
    link.download = `${invoice.id}_TechZoneStore.png`;
    link.href = dataUrl;
    link.click();
  };

  const handleWhatsApp = () => {
    const phone = normalizePhoneForWhatsApp(invoice.custPhone || '');
    const lines = invoice.items
      .map(
        (i) =>
          `- ${i.name}${i.serial ? ` [SN:${i.serial}]` : ''} (×${i.qty}): ${formatLine(
            i.price * i.qty
          )}`
      )
      .join('\n');
    const totalText =
      cMode === 'syp'
        ? `*${formatSyp(invoice.totalUsd, rate)}*`
        : cMode === 'usd'
        ? `*${formatUsd(invoice.totalUsd)}*`
        : `*${formatUsd(invoice.totalUsd)}* (${formatSyp(invoice.totalUsd, rate)})`;
    const msg =
      `*فاتورة إلكترونية — ${cfg.shopName}*\n` +
      `رقم الفاتورة: *${invoice.id}*\n` +
      `الزبون: ${invoice.custName}\n` +
      `----------------\n` +
      `${lines}\n` +
      `----------------\n` +
      `الإجمالي: ${totalText}\n` +
      `الضمان: ${warranty.label}\n` +
      `شكراً لتعاملكم معنا!`;
    const url = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 bg-slate-900/55 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-4 space-y-3 max-h-[94vh] overflow-y-auto border border-slate-200 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942]">
            الفاتورة الإلكترونية والحرارية
          </h3>
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px]">
              {(
                [
                  { id: 'syp', label: 'ل.س' },
                  { id: 'usd', label: '$' },
                  { id: 'both', label: 'مزدوج' },
                ] as { id: InvoiceCurrencyMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCMode(m.id)}
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer transition ${
                    cMode === m.id ? 'bg-[#151942] text-white' : 'text-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={captureRef}
          className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs"
        >
          {/* Cosmic Midnight Navy Brand Header so transparent TZS logo glows naturally */}
          <div className="bg-gradient-to-l from-[#0B1026] via-[#13193B] to-[#1B1246] text-white rounded-xl p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={getScreenLogoUrl(cfg)}
                alt={cfg.shopName}
                className="h-12 w-auto object-contain shrink-0"
              />
              <div className="min-w-0">
                <div className="font-black text-sm text-white truncate">{cfg.shopName}</div>
                <div className="text-[10px] text-cyan-200/80 line-clamp-1">{cfg.shopSub}</div>
                <div className="text-[11px] text-slate-200 font-bold font-mono" dir="ltr">
                  {cfg.shopContact}
                </div>
              </div>
            </div>
            {qrUrl && (
              <div className="bg-white p-1 rounded-lg shrink-0">
                <img src={qrUrl} alt="QR" className="w-12 h-12" />
              </div>
            )}
          </div>

          <div className="flex justify-between text-[11px] bg-slate-50 p-2.5 rounded-lg">
            <div>
              <div>
                رقم الفاتورة: <strong className="font-mono">{invoice.id}</strong>
              </div>
              <div>
                الزبون: <strong>{invoice.custName}</strong>
              </div>
              {invoice.createdByName && (
                <div>
                  الموظف: <strong>{invoice.createdByName}</strong>
                </div>
              )}
            </div>
            <div className="text-left">
              <div>{new Date(invoice.createdAt).toLocaleDateString('ar-SY')}</div>
              <div>
                الدفع: <strong>{invoice.payment}</strong>
              </div>
            </div>
          </div>

          {invoice.status === 'returned' && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-2 text-center font-extrabold text-[11px]">
              فاتورة مرتجعة — غير محتسبة في الصندوق
              {invoice.returnReason ? ` (${invoice.returnReason})` : ''}
            </div>
          )}

          <table className="w-full text-right text-[11px]">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-1">الصنف / IMEI</th>
                <th className="py-1 text-center">العدد</th>
                <th className="py-1 text-left">المجموع</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.items.map((i, idx) => (
                <tr key={idx}>
                  <td className="py-1.5 font-bold text-[#151942]">
                    {i.name}
                    {i.serial && (
                      <div className="text-[10px] font-mono text-purple-700">
                        SN/IMEI: {i.serial}
                      </div>
                    )}
                  </td>
                  <td className="py-1.5 text-center tabular-nums">{i.qty}</td>
                  <td className="py-1.5 text-left font-bold tabular-nums">
                    {formatLine(i.price * i.qty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
            <div>
              <div className="text-slate-500">حالة الضمان:</div>
              <div className="font-bold text-emerald-700">{warranty.label}</div>
            </div>
            <div className="text-left">
              <div className="text-lg font-black text-[#151942] tabular-nums">
                {cMode === 'syp' ? formatSyp(invoice.totalUsd, rate) : formatUsd(invoice.totalUsd)}
              </div>
              {cMode === 'both' && (
                <div className="text-[11px] text-slate-500 font-bold tabular-nums">
                  {formatSyp(invoice.totalUsd, rate)}
                </div>
              )}
            </div>
          </div>

          {barcodeImg && (
            <div className="flex flex-col items-center pt-1">
              <img src={barcodeImg} alt={invoice.id} className="max-h-12" />
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs">
          <button
            type="button"
            onClick={() => onPrintThermal({ ...invoice, currencyMode: cMode })}
            className="bg-[#151942] hover:bg-[#232966] text-white py-2 rounded-xl font-bold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>طباعة 8 سم</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="bg-gradient-to-l from-cyan-500 to-purple-700 text-white py-2 rounded-xl font-bold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>حفظ صورة</span>
          </button>
          <button
            type="button"
            onClick={handleWhatsApp}
            className="bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl font-bold flex items-center justify-center gap-1 cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>واتساب</span>
          </button>
        </div>
      </div>
    </div>
  );
};
