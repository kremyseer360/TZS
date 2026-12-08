import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { CurrencyCode } from '../../types';

interface CustomItemModalProps {
  open: boolean;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onConfirm: (name: string, priceUsd: number, serial: string) => void;
}

export const CustomItemModal: React.FC<CustomItemModalProps> = ({
  open,
  primaryCurrency,
  exchangeRate,
  onClose,
  onConfirm,
}) => {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [serial, setSerial] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const rate = exchangeRate || 1;
  const isSyp = primaryCurrency === 'SYP';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = parseFloat(price) || 0;
    if (!name.trim() || raw <= 0) {
      setError('يرجى إدخال اسم الخدمة أو البند وسعر صحيح.');
      return;
    }
    const priceUsd = isSyp ? raw / rate : raw;
    onConfirm(name.trim(), priceUsd, serial.trim());
    setName('');
    setPrice('');
    setSerial('');
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 border border-slate-200 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942]">إضافة خدمة أو بند مخصص</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder="اسم الخدمة أو الجهاز (مثلاً: iPhone 13 مستعمل)"
            className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <input
            type="number"
            step={isSyp ? 500 : 0.5}
            min={0}
            value={price}
            onChange={(e) => {
              setPrice(e.target.value);
              setError('');
            }}
            placeholder={isSyp ? 'السعر (ل.س)' : 'السعر ($)'}
            className="w-full p-2.5 border border-slate-200 rounded-lg tabular-nums outline-none focus:border-cyan-500"
          />
          <input
            type="text"
            value={serial}
            onChange={(e) => setSerial(e.target.value)}
            placeholder="الرقم التسلسلي / IMEI (اختياري للضمان)"
            className="w-full p-2.5 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500"
          />
          {error && <div className="text-rose-600 font-bold">{error}</div>}
        </div>

        <button
          type="submit"
          className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-extrabold rounded-xl text-xs cursor-pointer"
        >
          إضافة للفاتورة
        </button>
      </form>
    </div>
  );
};
