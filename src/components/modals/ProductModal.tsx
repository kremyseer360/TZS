import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CurrencyCode, Product } from '../../types';
import { normalizeBarcode } from '../../utils/helpers';

interface ProductModalProps {
  open: boolean;
  editingProduct: Product | null;
  initialBarcode?: string;
  primaryCurrency: CurrencyCode;
  exchangeRate: number;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    barcode: string;
    name: string;
    category: string;
    cost: number;
    price: number;
    stock: number;
  }) => void;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  open,
  editingProduct,
  initialBarcode = '',
  primaryCurrency,
  exchangeRate,
  onClose,
  onSave,
}) => {
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('إكسسوارات');
  const [inputCurrency, setInputCurrency] = useState<CurrencyCode>(primaryCurrency);
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('5');
  const [error, setError] = useState('');

  const rate = exchangeRate || 1;

  useEffect(() => {
    if (!open) return;
    setInputCurrency(primaryCurrency);
    if (editingProduct) {
      setBarcode(editingProduct.barcode);
      setName(editingProduct.name);
      setCategory(editingProduct.category);
      setCost(
        primaryCurrency === 'SYP'
          ? String(Math.round(editingProduct.cost * rate))
          : String(editingProduct.cost)
      );
      setPrice(
        primaryCurrency === 'SYP'
          ? String(Math.round(editingProduct.price * rate))
          : String(editingProduct.price)
      );
      setStock(String(editingProduct.stock));
    } else {
      setBarcode(initialBarcode || '');
      setName('');
      setCategory('إكسسوارات');
      setCost('');
      setPrice('');
      setStock('5');
    }
    setError('');
  }, [open, editingProduct, initialBarcode, primaryCurrency, rate]);

  if (!open) return null;

  const switchCurrency = (next: CurrencyCode) => {
    if (next === inputCurrency) return;
    const cVal = parseFloat(cost);
    const pVal = parseFloat(price);
    if (!Number.isNaN(cVal) && cVal > 0) {
      setCost(
        next === 'SYP' ? String(Math.round(cVal * rate)) : String(Number((cVal / rate).toFixed(2)))
      );
    }
    if (!Number.isNaN(pVal) && pVal > 0) {
      setPrice(
        next === 'SYP' ? String(Math.round(pVal * rate)) : String(Number((pVal / rate).toFixed(2)))
      );
    }
    setInputCurrency(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('يرجى كتابة اسم الصنف.');
      return;
    }
    const cleanBarcode =
      normalizeBarcode(barcode) || `TZS-${Math.floor(1000 + Math.random() * 9000)}`;
    const rawCost = parseFloat(cost) || 0;
    const rawPrice = parseFloat(price) || 0;
    onSave({
      id: editingProduct?.id,
      barcode: cleanBarcode,
      name: name.trim(),
      category: category.trim() || 'عام',
      cost: inputCurrency === 'SYP' ? Number((rawCost / rate).toFixed(4)) : rawCost,
      price: inputCurrency === 'SYP' ? Number((rawPrice / rate).toFixed(4)) : rawPrice,
      stock: Math.max(0, parseInt(stock, 10) || 0),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 border border-slate-200 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-[#151942]">بيانات الصنف في المستودع</h3>
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px]">
              <button
                type="button"
                onClick={() => switchCurrency('SYP')}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  inputCurrency === 'SYP' ? 'bg-[#151942] text-white' : 'text-slate-600'
                }`}
              >
                ل.س
              </button>
              <button
                type="button"
                onClick={() => switchCurrency('USD')}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  inputCurrency === 'USD' ? 'bg-[#151942] text-white' : 'text-slate-600'
                }`}
              >
                $
              </button>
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

        <div className="space-y-2.5 text-xs">
          <div className="flex gap-2">
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="الباركود"
              className="flex-1 p-2 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              onClick={() => setBarcode(`TZS-${Math.floor(1000 + Math.random() * 9000)}`)}
              className="bg-slate-200 hover:bg-slate-300 px-3 rounded-lg font-bold cursor-pointer"
            >
              توليد
            </button>
          </div>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder="اسم الصنف (شاحن، شاشة، كفر...)"
            className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="التصنيف (شواحن، شاشات، كفرات، سماعات...)"
            className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
          />
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] text-slate-500 block mb-0.5">
                التكلفة ({inputCurrency === 'SYP' ? 'ل.س' : '$'})
              </label>
              <input
                type="number"
                step={inputCurrency === 'SYP' ? 500 : 0.1}
                min={0}
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                className="w-full p-2 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-0.5">
                سعر المبيع ({inputCurrency === 'SYP' ? 'ل.س' : '$'})
              </label>
              <input
                type="number"
                step={inputCurrency === 'SYP' ? 500 : 0.1}
                min={0}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full p-2 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-0.5">الكمية</label>
              <input
                type="number"
                min={0}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full p-2 border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>
          {error && <div className="text-rose-600 font-bold">{error}</div>}
        </div>

        <button
          type="submit"
          className="w-full py-2.5 bg-[#151942] hover:bg-[#232966] text-white font-extrabold rounded-xl text-xs cursor-pointer"
        >
          حفظ الصنف
        </button>
      </form>
    </div>
  );
};
