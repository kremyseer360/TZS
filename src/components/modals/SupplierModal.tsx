import React, { useEffect, useState } from 'react';
import { Truck, X } from 'lucide-react';
import type { Supplier } from '../../types';

interface SupplierModalProps {
  open: boolean;
  editingSupplier?: Supplier | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    phone: string;
    company: string;
    address: string;
    notes: string;
  }) => void;
}

export const SupplierModal: React.FC<SupplierModalProps> = ({
  open,
  editingSupplier,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingSupplier) {
      setName(editingSupplier.name || '');
      setPhone(editingSupplier.phone || '');
      setCompany(editingSupplier.company || '');
      setAddress(editingSupplier.address || '');
      setNotes(editingSupplier.notes || '');
    } else {
      setName('');
      setPhone('');
      setCompany('');
      setAddress('');
      setNotes('');
    }
    setError('');
  }, [open, editingSupplier]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('يرجى إدخال اسم المورد.');
      return;
    }
    onSave({
      id: editingSupplier?.id,
      name: name.trim(),
      phone: phone.trim(),
      company: company.trim(),
      address: address.trim(),
      notes: notes.trim(),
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
          <h3 className="font-extrabold text-sm text-[#151942] flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-purple-600" />
            <span>{editingSupplier ? 'تعديل بيانات المورد' : 'إضافة مورد جديد'}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <label className="font-bold text-slate-600 block mb-1">اسم المورد / المندوب *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="مثال: شركة النخبة للجملة / أبو أحمد"
              className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold text-slate-600 block mb-1">رقم الهاتف / الواتساب</label>
              <input
                type="text"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xxxxxxxx"
                className="w-full p-2 border border-slate-200 rounded-lg font-mono outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600 block mb-1">الشركة / المركز</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="اسم الشركة أو الموزع"
                className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
              />
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-600 block mb-1">العنوان</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="المدينة / المنطقة / السوق"
              className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="font-bold text-slate-600 block mb-1">ملاحظات</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="شروط التوريد، يوم الزيارة، الأصناف المختص بها..."
              className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-cyan-500 resize-none"
            />
          </div>
          {error && <div className="text-rose-600 font-bold">{error}</div>}
        </div>

        <button
          type="submit"
          className="w-full py-2.5 bg-gradient-to-l from-cyan-500 to-purple-700 text-white font-extrabold rounded-xl text-xs cursor-pointer"
        >
          {editingSupplier ? 'حفظ تعديلات المورد' : 'حفظ المورد'}
        </button>
      </form>
    </div>
  );
};
