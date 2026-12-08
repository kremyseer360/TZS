import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { Invoice } from '../../types';

interface ReturnInvoiceModalProps {
  invoice: Invoice | null;
  onClose: () => void;
  onConfirmReturn: (invoice: Invoice, reason: string) => void;
}

export const ReturnInvoiceModal: React.FC<ReturnInvoiceModalProps> = ({
  invoice,
  onClose,
  onConfirmReturn,
}) => {
  const [reason, setReason] = useState('إرجاع من الزبون');

  if (!invoice) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="font-extrabold text-sm text-rose-700 flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4" />
            <span>عمل مرتجع للفاتورة {invoice.id}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          سيتم تعليم الفاتورة كمرتجعة وإعادة جميع القطع المادية فيها إلى كمية المستودع تلقائياً مع تسجيل الحركة في سجل المراقبة.
        </p>

        <div className="text-xs">
          <label className="font-bold text-slate-700 block mb-1">سبب المرتجع:</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="سبب المرتجع..."
            className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-rose-500"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirmReturn(invoice, reason.trim() || 'مرتجع عميل');
              onClose();
            }}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold cursor-pointer"
          >
            تأكيد المرتجع وإعادة المخزون
          </button>
        </div>
      </div>
    </div>
  );
};
