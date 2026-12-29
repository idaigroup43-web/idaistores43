import React, { useState } from 'react';
import { Plus, Printer, Trash2, X } from 'lucide-react';
import { BusinessProfile, InvoiceLine, InvoiceRecord } from '../types';
import {
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  getNextFormattedInvoiceNo,
  nowTimeStr,
  todayStr,
  uid,
} from '../data/store';

interface BillingModalProps {
  biz: BusinessProfile;
  billType: 'sale' | 'purchase';
  onClose: () => void;
  onSaveInvoice: (inv: InvoiceRecord) => void;
}

export const BillingModal: React.FC<BillingModalProps> = ({
  biz,
  billType,
  onClose,
  onSaveInvoice,
}) => {
  const firms = getBizFirms(biz);
  const [firmId, setFirmId] = useState(() => getDefaultFirm(biz).id);
  const [date, setDate] = useState(todayStr());
  const [partyId, setPartyId] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'credit'>('cash');
  const [discount, setDiscount] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [lines, setLines] = useState<InvoiceLine[]>([
    { itemId: '', name: '', qty: 1, unit: 'PCS', price: 0, total: 0 },
  ]);

  const neededPartyType = billType === 'sale' ? 'customer' : 'supplier';
  const filteredParties = biz.parties.filter(
    (p) => p.type === neededPartyType || p.type === 'both'
  );

  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.price, 0);
  const taxable = Math.max(0, subtotal - (Number(discount) || 0));
  const tax = taxable * ((Number(biz.taxRate) || 0) / 100);
  const grandTotal = taxable + tax;

  const handleSelectItem = (idx: number, itemId: string) => {
    const it = biz.items.find((x) => x.id === itemId);
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (!it) return { ...row, itemId: '' };
        const price = billType === 'sale' ? it.sellPrice : it.buyPrice;
        return {
          ...row,
          itemId: it.id,
          name: it.name,
          unit: it.unit,
          price,
          total: row.qty * price,
        };
      })
    );
  };

  const updateLine = (idx: number, patch: Partial<InvoiceLine>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        next.total = (Number(next.qty) || 0) * (Number(next.price) || 0);
        return next;
      })
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (payMode === 'credit' && !partyId) {
      setErrorMsg('Please select a Party for Credit (Udhaar) billing.');
      return;
    }
    const cleanLines = lines
      .filter((l) => l.name.trim())
      .map((l) => ({
        ...l,
        qty: Number(l.qty) || 0,
        price: Number(l.price) || 0,
        total: (Number(l.qty) || 0) * (Number(l.price) || 0),
      }));

    if (cleanLines.length === 0) {
      setErrorMsg('Please add at least one line item.');
      return;
    }

    const party = biz.parties.find((p) => p.id === partyId);
    const defaultFirm = getDefaultFirm(biz);
    const selectedFirm = firms.find((f) => f.id === firmId) || defaultFirm;
    const inv: InvoiceRecord = {
      id: uid(),
      invNo: getNextFormattedInvoiceNo(biz, billType),
      type: billType,
      date,
      time: nowTimeStr(),
      firmId: selectedFirm.id,
      firmName: selectedFirm.name,
      partyId,
      partyName: party ? party.name : billType === 'sale' ? 'Cash Sale' : 'Walk-in Cash',
      phone: party?.phone || '',
      payMode,
      lines: cleanLines,
      subtotal,
      discount: Number(discount) || 0,
      tax,
      grandTotal,
      paidAmount: payMode === 'cash' ? grandTotal : 0,
      status: payMode === 'cash' ? 'Paid' : 'Unpaid',
    };

    onSaveInvoice(inv);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {billType === 'sale' ? 'New Sale Invoice' : 'New Purchase Bill'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Bill Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Firm / Branch</label>
              <select
                value={firmId}
                onChange={(e) => setFirmId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {firms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {billType === 'sale' ? 'Customer' : 'Supplier'}
              </label>
              <select
                value={partyId}
                onChange={(e) => setPartyId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Walk-in Cash --</option>
                {filteredParties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatCurrency(biz.currency, p.balance)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Payment Mode</label>
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value as 'cash' | 'credit')}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="cash">Cash (Naqad)</option>
                <option value="credit">Credit (Udhaar)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Line Items</h4>
            <button
              type="button"
              onClick={() =>
                setLines((p) => [
                  ...p,
                  { itemId: '', name: '', qty: 1, unit: 'PCS', price: 0, total: 0 },
                ])
              }
              className="px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Row
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-2.5 text-left font-semibold">Inventory Item</th>
                  <th className="py-2 px-2.5 text-left font-semibold">Item Name</th>
                  <th className="py-2 px-2.5 text-right font-semibold w-20">Qty</th>
                  <th className="py-2 px-2.5 text-right font-semibold w-28">Rate</th>
                  <th className="py-2 px-2.5 text-right font-semibold w-28">Total</th>
                  <th className="py-2 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((row, idx) => (
                  <tr key={idx}>
                    <td className="p-2">
                      <select
                        value={row.itemId}
                        onChange={(e) => handleSelectItem(idx, e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                      >
                        <option value="">-- Custom Item --</option>
                        {biz.items.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({it.type === 'service' ? 'Srv' : `${it.stock} ${it.unit}`})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        required
                        value={row.name}
                        onChange={(e) => updateLine(idx, { name: e.target.value })}
                        placeholder="Item description"
                        className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={row.qty}
                        onChange={(e) => updateLine(idx, { qty: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded text-right font-mono-num"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={row.price}
                        onChange={(e) => updateLine(idx, { price: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded text-right font-mono-num"
                      />
                    </td>
                    <td className="p-2 text-right font-mono-num font-semibold text-slate-900">
                      {formatCurrency(biz.currency, row.qty * row.price)}
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          lines.length > 1 && setLines((p) => p.filter((_, i) => i !== idx))
                        }
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Discount</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Tax ({biz.taxRate}%)
              </label>
              <input
                type="text"
                readOnly
                value={formatCurrency(biz.currency, tax)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Grand Total</label>
              <input
                type="text"
                readOnly
                value={formatCurrency(biz.currency, grandTotal)}
                className="w-full px-3 py-2 text-sm font-bold text-indigo-700 border border-indigo-200 rounded-lg bg-indigo-50/50 font-mono-num"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Save &amp; Print
          </button>
        </div>
      </form>
    </div>
  );
};
