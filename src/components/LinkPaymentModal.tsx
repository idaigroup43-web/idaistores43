import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { DocumentLinkEntry } from '../types';
import { formatCurrency } from '../data/store';
import { LinkableCandidateRow, LinkFilterBucket } from '../utils/documentLinking';

interface LinkPaymentModalProps {
  open: boolean;
  currency: string;
  partyName: string;
  docTotal: number;
  maxLinkable: number;
  candidates: LinkableCandidateRow[];
  initialLinks: DocumentLinkEntry[];
  onClose: () => void;
  onApply: (nextLinks: DocumentLinkEntry[]) => void;
}

function getTypeBadgeClass(row: LinkableCandidateRow): string {
  switch (row.targetDocType) {
    case 'payment_in':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    case 'payment_out':
      return 'bg-rose-50 text-rose-700 border border-rose-200';
    case 'purchase_return':
    case 'sale_return':
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    case 'sale_invoice':
    case 'sale_order':
      return 'bg-indigo-50 text-indigo-700 border border-indigo-200';
    case 'purchase_bill':
    case 'purchase_order':
      return 'bg-purple-50 text-purple-700 border border-purple-200';
    default:
      return 'bg-slate-100 text-slate-700 border border-slate-200';
  }
}

export const LinkPaymentModal: React.FC<LinkPaymentModalProps> = ({
  open,
  currency,
  partyName,
  docTotal,
  maxLinkable,
  candidates,
  initialLinks,
  onClose,
  onApply,
}) => {
  const [draftAmounts, setDraftAmounts] = useState<Record<string, number>>({});
  const [filterBucket, setFilterBucket] = useState<LinkFilterBucket>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open) return;
    const init: Record<string, number> = {};
    initialLinks.forEach((l) => {
      if ((Number(l.amount) || 0) > 0) {
        init[l.targetId] = Number(l.amount);
      }
    });
    setDraftAmounts(init);
    setFilterBucket('all');
    setSearch('');
  }, [open, initialLinks]);

  const totalLinked = useMemo(
    () =>
      candidates.reduce((sum, row) => {
        const val = Number(draftAmounts[row.targetId]) || 0;
        return sum + val;
      }, 0),
    [candidates, draftAmounts]
  );

  const hasDocTarget = docTotal > 0.005 || maxLinkable > 0.005;
  const remainingToLink = hasDocTarget
    ? Math.max(0, Number((maxLinkable - totalLinked).toFixed(3)))
    : 0;

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return candidates.filter((row) => {
      if (filterBucket !== 'all' && row.filterBucket !== filterBucket) return false;
      if (!q) return true;
      return (
        row.refNo.toLowerCase().includes(q) ||
        row.typeLabel.toLowerCase().includes(q) ||
        row.date.toLowerCase().includes(q)
      );
    });
  }, [candidates, filterBucket, search]);

  if (!open) return null;

  const roundVal = (n: number) =>
    currency === 'OMR' ? Number(n.toFixed(3)) : Number(n.toFixed(2));

  const toggleRow = (row: LinkableCandidateRow) => {
    setDraftAmounts((prev) => {
      const next = { ...prev };
      const current = Number(next[row.targetId]) || 0;
      if (current > 0) {
        delete next[row.targetId];
        return next;
      }
      const otherLinked = candidates.reduce(
        (s, r) => (r.targetId === row.targetId ? s : s + (Number(prev[r.targetId]) || 0)),
        0
      );
      const room = hasDocTarget ? Math.max(0, maxLinkable - otherLinked) : row.available;
      const amt = roundVal(Math.min(row.available, room > 0 ? room : row.available));
      if (amt > 0) {
        next[row.targetId] = amt;
      }
      return next;
    });
  };

  const handleAutoLink = () => {
    const target = hasDocTarget ? maxLinkable : Infinity;
    let remaining = target;
    // Prioritize advance payments and returns first, then oldest dates first
    const priorityRank = (r: LinkableCandidateRow) => {
      if (r.targetSource === 'payment') return 0;
      if (r.filterBucket === 'return') return 1;
      return 2;
    };
    const ordered = [...candidates].sort(
      (a, b) => priorityRank(a) - priorityRank(b) || a.date.localeCompare(b.date)
    );
    const next: Record<string, number> = {};
    for (const row of ordered) {
      if (remaining <= 0.0005) break;
      const alloc = roundVal(Math.min(row.available, remaining));
      if (alloc > 0) {
        next[row.targetId] = alloc;
        if (Number.isFinite(remaining)) {
          remaining = Math.max(0, remaining - alloc);
        }
      }
    }
    setDraftAmounts(next);
  };

  const handleReset = () => {
    setDraftAmounts({});
  };

  const handleDone = () => {
    const nextLinks: DocumentLinkEntry[] = [];
    candidates.forEach((row) => {
      const amt = roundVal(Number(draftAmounts[row.targetId]) || 0);
      if (amt > 0) {
        nextLinks.push({
          targetId: row.targetId,
          targetSource: row.targetSource,
          targetDocType: row.targetDocType,
          refNo: row.refNo,
          date: row.date,
          amount: amt,
        });
      }
    });
    onApply(nextLinks);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[86vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h3 className="text-base font-bold text-slate-900">Link Payment / Advance</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 flex-1 overflow-y-auto text-xs">
          {/* Party + Total Linked + Auto Link + Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-slate-700">
              <span className="font-bold">Party: </span>
              <span className="font-bold text-slate-900 uppercase">{partyName || '—'}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="text-slate-700 font-semibold">
                Total Linked:{' '}
                <strong className="font-mono-num text-emerald-600">
                  {formatCurrency(currency, totalLinked)}
                </strong>
              </div>
              <button
                type="button"
                onClick={handleAutoLink}
                disabled={candidates.length === 0 || (hasDocTarget && maxLinkable <= 0.005)}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-[11px] font-bold rounded-lg uppercase tracking-wide cursor-pointer shadow-2xs"
              >
                AUTO LINK
              </button>
              <button
                type="button"
                onClick={handleReset}
                title="Reset linked amounts"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter Type + Search */}
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={filterBucket}
              onChange={(e) => setFilterBucket(e.target.value as LinkFilterBucket)}
              className="px-3.5 py-2 border border-slate-200 rounded-xl bg-white text-xs text-slate-700 min-w-[180px] cursor-pointer focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All transactions</option>
              <option value="payment">Payment In / Out (Advance)</option>
              <option value="sale_invoice">Sale Invoices</option>
              <option value="purchase_bill">Purchase Bills</option>
              <option value="order">Sale / Purchase Orders</option>
              <option value="return">Sale / Purchase Returns</option>
              <option value="expense">Expenses</option>
            </select>

            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-800">
                  <th className="py-2.5 px-3 w-10"></th>
                  <th className="py-2.5 px-3 text-left font-bold">Date</th>
                  <th className="py-2.5 px-3 text-left font-bold">Type</th>
                  <th className="py-2.5 px-3 text-left font-bold">Ref / Inv No.</th>
                  <th className="py-2.5 px-3 text-right font-bold">Amount</th>
                  <th className="py-2.5 px-3 text-right font-bold">Available</th>
                  <th className="py-2.5 px-3 text-right font-bold">Link Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      No open advance payments, returns, orders, or opposite bills found for this party.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const val = draftAmounts[row.targetId] || 0;
                    const checked = val > 0;
                    const otherLinked = candidates.reduce(
                      (s, r) =>
                        r.targetId === row.targetId ? s : s + (Number(draftAmounts[r.targetId]) || 0),
                      0
                    );
                    const rowMax = hasDocTarget
                      ? Math.max(0, Math.min(row.available, maxLinkable - otherLinked))
                      : row.available;

                    return (
                      <tr
                        key={`${row.targetSource}-${row.targetId}`}
                        className={checked ? 'bg-indigo-50/40' : 'hover:bg-slate-50'}
                      >
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(row)}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-700 whitespace-nowrap">
                          {row.date}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getTypeBadgeClass(
                              row
                            )}`}
                          >
                            {row.typeLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-800 whitespace-nowrap">
                          {row.refNo}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-800 whitespace-nowrap">
                          {formatCurrency(currency, row.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-indigo-700 whitespace-nowrap">
                          {formatCurrency(currency, row.available)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            step={currency === 'OMR' ? '0.001' : '0.01'}
                            min="0"
                            max={rowMax > 0 ? rowMax : row.available}
                            value={val > 0 ? val : ''}
                            onChange={(e) => {
                              const raw = Number(e.target.value) || 0;
                              const maxAllowed = rowMax > 0 ? rowMax : row.available;
                              const clamped = roundVal(Math.max(0, Math.min(maxAllowed, raw)));
                              setDraftAmounts((prev) => {
                                const next = { ...prev };
                                if (clamped <= 0) delete next[row.targetId];
                                else next[row.targetId] = clamped;
                                return next;
                              });
                            }}
                            placeholder=""
                            className="w-24 px-2.5 py-1 text-right border border-slate-200 rounded-lg font-mono-num bg-white focus:outline-none focus:border-indigo-500"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="text-slate-600 font-semibold">
            Remaining to link:{' '}
            <strong className="font-mono-num text-emerald-600">
              {formatCurrency(currency, remainingToLink)}
            </strong>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDone}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer shadow-xs"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
