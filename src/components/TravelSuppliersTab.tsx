import React, { useMemo, useState } from 'react';
import {
  Building2,
  Bus,
  CheckCircle2,
  Compass,
  Hotel,
  Plus,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  TravelPackageRecord,
  TravelSupplierBill,
  TravelSupplierCategory,
} from '../types';
import { todayStr, uid } from '../data/store';
import {
  computeHotelRowTotals,
  convertTravelCurrency,
  DEFAULT_TRAVEL_RATES_PER_USD,
  formatTravelMoney,
  TRAVEL_CURRENCIES,
} from './TravelPackageModal';

interface TravelSuppliersTabProps {
  biz: BusinessProfile;
  search: string;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

type SupplierFilter = 'all' | TravelSupplierCategory;

interface UnifiedSupplierRow {
  rowId: string;
  source: 'bill' | 'package';
  category: TravelSupplierCategory;
  supplierName: string;
  secondaryName: string;
  invoiceNo: string;
  date: string;
  sourceLabel: string;
  qtyLabel: string;
  nightsLabel?: string;
  currency: string;
  totalCost: number;
  paidAmount: number;
  balance: number;
  billId?: string;
  pkgId?: string;
  pkgSubKind?: 'visa' | 'busLeg' | 'hotel' | 'ziyarat';
  pkgSubId?: string;
}

const CAT_LABELS: Record<TravelSupplierCategory, string> = {
  visa: 'Visa Company',
  bus: 'Bus Company',
  hotel: 'Hotel Company',
  ziyarat: 'Ziyarat',
};

export const TravelSuppliersTab: React.FC<TravelSuppliersTabProps> = ({
  biz,
  search,
  onUpdateBiz,
}) => {
  const [catFilter, setCatFilter] = useState<SupplierFilter>('all');
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billForm, setBillForm] = useState<{
    category: TravelSupplierCategory;
    supplierName: string;
    hotelName: string;
    invoiceNo: string;
    date: string;
    currency: string;
    qtyCount: number;
    nightsCount: number;
    totalCost: number;
    paidAmount: number;
    notes: string;
  }>({
    category: 'visa',
    supplierName: '',
    hotelName: '',
    invoiceNo: '',
    date: todayStr(),
    currency: biz.currency || 'OMR',
    qtyCount: 1,
    nightsCount: 1,
    totalCost: 0,
    paidAmount: 0,
    notes: '',
  });

  const [payTarget, setPayTarget] = useState<UnifiedSupplierRow | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);

  const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;

  const unifiedRows = useMemo<UnifiedSupplierRow[]>(() => {
    const rows: UnifiedSupplierRow[] = [];

    for (const bill of biz.travelSupplierBills || []) {
      const cost = Number(bill.totalCost) || 0;
      const paid = Number(bill.paidAmount) || 0;
      rows.push({
        rowId: `bill:${bill.id}`,
        source: 'bill',
        category: bill.category,
        supplierName: bill.supplierName || 'Unnamed Supplier',
        secondaryName:
          bill.category === 'hotel'
            ? bill.hotelName || 'Hotel Block'
            : bill.category === 'ziyarat'
              ? bill.notes || 'Ziyarat Service'
              : bill.notes || CAT_LABELS[bill.category],
        invoiceNo: bill.invoiceNo || '—',
        date: bill.date || '',
        sourceLabel: bill.packageName ? `Pkg: ${bill.packageName}` : 'Direct Supplier Bill',
        qtyLabel:
          bill.category === 'visa'
            ? `${bill.qtyCount || 0} Visas`
            : bill.category === 'bus'
              ? `${bill.qtyCount || 0} Seats`
              : bill.category === 'hotel'
                ? `${bill.qtyCount || 1} Rooms`
                : 'Service',
        nightsLabel: bill.category === 'hotel' ? `${bill.nightsCount || 0} Nights` : undefined,
        currency: bill.currency || biz.currency || 'OMR',
        totalCost: cost,
        paidAmount: paid,
        balance: Math.max(0, cost - paid),
        billId: bill.id,
      });
    }

    for (const pkg of biz.travelPackages || []) {
      const pkgCur = pkg.displayCurrency || biz.currency || 'OMR';
      const pkgDate = (pkg.createdAt || '').slice(0, 10) || todayStr();

      if (pkg.applyVisaByUs && (pkg.visaCostPrice > 0 || pkg.visaCompanyName || pkg.visaInvoiceNo)) {
        const cur = pkg.visaCurrency || pkgCur;
        const cost = Number(pkg.visaCostPrice) || 0;
        const paid = Number(pkg.visaPaidAmount) || 0;
        rows.push({
          rowId: `pkg:${pkg.id}:visa`,
          source: 'package',
          category: 'visa',
          supplierName: pkg.visaCompanyName || 'Visa Supplier (Unassigned)',
          secondaryName: pkg.visaType || 'Umrah Visa',
          invoiceNo: pkg.visaInvoiceNo || '—',
          date: pkgDate,
          sourceLabel: `Pkg: ${pkg.packageName}`,
          qtyLabel: `${pkg.totalVisas ?? 1} Visas`,
          currency: cur,
          totalCost: cost,
          paidAmount: paid,
          balance: Math.max(0, cost - paid),
          pkgId: pkg.id,
          pkgSubKind: 'visa',
        });
      }

      if (pkg.mode === 'by_bus') {
        for (const leg of pkg.busLegs || []) {
          if (leg.costPrice > 0 || leg.busCompanyName || leg.invoiceNo) {
            const cur = leg.currency || pkgCur;
            const cost = Number(leg.costPrice) || 0;
            const paid = Number(leg.paidAmount) || 0;
            rows.push({
              rowId: `pkg:${pkg.id}:bus:${leg.id}`,
              source: 'package',
              category: 'bus',
              supplierName: leg.busCompanyName || 'Bus Supplier (Unassigned)',
              secondaryName: leg.sector || 'Bus Sector',
              invoiceNo: leg.invoiceNo || '—',
              date: leg.travelDate || pkgDate,
              sourceLabel: `Pkg: ${pkg.packageName}`,
              qtyLabel: `${leg.totalSeats ?? 1} Seats`,
              currency: cur,
              totalCost: cost,
              paidAmount: paid,
              balance: Math.max(0, cost - paid),
              pkgId: pkg.id,
              pkgSubKind: 'busLeg',
              pkgSubId: leg.id,
            });
          }
        }
      }

      for (const h of pkg.hotels || []) {
        const hCalc = computeHotelRowTotals(h);
        if (hCalc.totalCost > 0 || h.companyName || h.hotelName || h.invoiceNo) {
          const cur = h.currency || pkgCur;
          rows.push({
            rowId: `pkg:${pkg.id}:hotel:${h.id}`,
            source: 'package',
            category: 'hotel',
            supplierName: h.companyName || h.hotelName || 'Hotel Supplier',
            secondaryName: `${h.hotelName || 'Hotel'}${h.city ? ` (${h.city})` : ''}`,
            invoiceNo: h.invoiceNo || '—',
            date: h.checkIn || pkgDate,
            sourceLabel: `Pkg: ${pkg.packageName}`,
            qtyLabel: `${hCalc.rooms} Rooms`,
            nightsLabel: `${hCalc.nights} Nights`,
            currency: cur,
            totalCost: hCalc.totalCost,
            paidAmount: hCalc.paid,
            balance: hCalc.balance,
            pkgId: pkg.id,
            pkgSubKind: 'hotel',
            pkgSubId: h.id,
          });
        }
      }

      if (pkg.ziyaratType !== 'None' && (pkg.ziyaratCostPrice > 0 || pkg.ziyaratCompanyName)) {
        const cur = pkg.ziyaratCurrency || pkgCur;
        const cost = Number(pkg.ziyaratCostPrice) || 0;
        const paid = Number(pkg.ziyaratPaidAmount) || 0;
        rows.push({
          rowId: `pkg:${pkg.id}:ziyarat`,
          source: 'package',
          category: 'ziyarat',
          supplierName: pkg.ziyaratCompanyName || 'Ziyarat Supplier',
          secondaryName:
            pkg.ziyaratType === 'Both' ? 'Makkah & Madinah Ziyarat' : pkg.ziyaratType,
          invoiceNo: pkg.ziyaratInvoiceNo || '—',
          date: pkgDate,
          sourceLabel: `Pkg: ${pkg.packageName}`,
          qtyLabel: 'Ziyarat',
          currency: cur,
          totalCost: cost,
          paidAmount: paid,
          balance: Math.max(0, cost - paid),
          pkgId: pkg.id,
          pkgSubKind: 'ziyarat',
        });
      }
    }

    return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [biz.travelSupplierBills, biz.travelPackages, biz.currency]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedRows.filter((r) => {
      if (catFilter !== 'all' && r.category !== catFilter) return false;
      if (!q) return true;
      return [r.supplierName, r.secondaryName, r.invoiceNo, r.sourceLabel, CAT_LABELS[r.category]]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [unifiedRows, catFilter, search]);

  const categorySummary = useMemo(() => {
    const sums: Record<
      TravelSupplierCategory,
      { cost: number; paid: number; balance: number; count: number }
    > = {
      visa: { cost: 0, paid: 0, balance: 0, count: 0 },
      bus: { cost: 0, paid: 0, balance: 0, count: 0 },
      hotel: { cost: 0, paid: 0, balance: 0, count: 0 },
      ziyarat: { cost: 0, paid: 0, balance: 0, count: 0 },
    };

    for (const r of unifiedRows) {
      const cCost = convertTravelCurrency(r.totalCost, r.currency, biz.currency, rates);
      const cPaid = convertTravelCurrency(r.paidAmount, r.currency, biz.currency, rates);
      const cBal = Math.max(0, cCost - cPaid);
      sums[r.category].cost += cCost;
      sums[r.category].paid += cPaid;
      sums[r.category].balance += cBal;
      sums[r.category].count += 1;
    }
    return sums;
  }, [unifiedRows, biz.currency, rates]);

  const recomputePkgPaidTotal = (pkg: TravelPackageRecord): number => {
    const targetCur = pkg.displayCurrency || biz.currency || 'OMR';
    let sum = 0;
    if (pkg.mode === 'by_bus') {
      for (const l of pkg.busLegs || []) {
        sum += convertTravelCurrency(l.paidAmount || 0, l.currency || targetCur, targetCur, rates);
      }
    } else {
      sum += convertTravelCurrency(
        pkg.airlinePaidAmount || 0,
        pkg.airlineCurrency || targetCur,
        targetCur,
        rates
      );
    }
    if (pkg.applyVisaByUs) {
      sum += convertTravelCurrency(
        pkg.visaPaidAmount || 0,
        pkg.visaCurrency || targetCur,
        targetCur,
        rates
      );
    }
    for (const h of pkg.hotels || []) {
      sum += convertTravelCurrency(h.paidAmount || 0, h.currency || targetCur, targetCur, rates);
    }
    if (pkg.ziyaratType !== 'None') {
      sum += convertTravelCurrency(
        pkg.ziyaratPaidAmount || 0,
        pkg.ziyaratCurrency || targetCur,
        targetCur,
        rates
      );
    }
    return Number(sum.toFixed(targetCur === 'OMR' ? 3 : 2));
  };

  const handleSaveBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!billForm.supplierName.trim()) return;
    const newBill: TravelSupplierBill = {
      id: uid(),
      category: billForm.category,
      supplierName: billForm.supplierName.trim(),
      hotelName: billForm.category === 'hotel' ? billForm.hotelName.trim() : undefined,
      invoiceNo: billForm.invoiceNo.trim() || `SUP-${Date.now().toString().slice(-4)}`,
      date: billForm.date || todayStr(),
      currency: billForm.currency || biz.currency || 'OMR',
      qtyCount: Number(billForm.qtyCount) || 0,
      nightsCount: billForm.category === 'hotel' ? Number(billForm.nightsCount) || 0 : undefined,
      totalCost: Number(billForm.totalCost) || 0,
      paidAmount: Number(billForm.paidAmount) || 0,
      notes: billForm.notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    onUpdateBiz((b) => ({
      ...b,
      travelSupplierBills: [newBill, ...(b.travelSupplierBills || [])],
    }));
    setBillModalOpen(false);
    setBillForm({
      category: catFilter === 'all' ? 'visa' : catFilter,
      supplierName: '',
      hotelName: '',
      invoiceNo: '',
      date: todayStr(),
      currency: biz.currency || 'OMR',
      qtyCount: 1,
      nightsCount: 1,
      totalCost: 0,
      paidAmount: 0,
      notes: '',
    });
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || payAmount <= 0) return;

    if (payTarget.source === 'bill' && payTarget.billId) {
      const targetId = payTarget.billId;
      onUpdateBiz((b) => ({
        ...b,
        travelSupplierBills: (b.travelSupplierBills || []).map((bill) =>
          bill.id === targetId
            ? { ...bill, paidAmount: (Number(bill.paidAmount) || 0) + payAmount }
            : bill
        ),
      }));
    } else if (payTarget.source === 'package' && payTarget.pkgId) {
      const { pkgId, pkgSubKind, pkgSubId } = payTarget;
      onUpdateBiz((b) => ({
        ...b,
        travelPackages: (b.travelPackages || []).map((pkg) => {
          if (pkg.id !== pkgId) return pkg;
          let updated: TravelPackageRecord = { ...pkg };
          if (pkgSubKind === 'visa') {
            updated.visaPaidAmount = (Number(pkg.visaPaidAmount) || 0) + payAmount;
          } else if (pkgSubKind === 'ziyarat') {
            updated.ziyaratPaidAmount = (Number(pkg.ziyaratPaidAmount) || 0) + payAmount;
          } else if (pkgSubKind === 'busLeg' && pkgSubId) {
            updated.busLegs = (pkg.busLegs || []).map((l) =>
              l.id === pkgSubId
                ? { ...l, paidAmount: (Number(l.paidAmount) || 0) + payAmount }
                : l
            );
          } else if (pkgSubKind === 'hotel' && pkgSubId) {
            updated.hotels = (pkg.hotels || []).map((h) =>
              h.id === pkgSubId
                ? { ...h, paidAmount: (Number(h.paidAmount) || 0) + payAmount }
                : h
            );
          }
          updated.totalPaidToSuppliers = recomputePkgPaidTotal(updated);
          return updated;
        }),
      }));
    }

    setPayTarget(null);
    setPayAmount(0);
  };

  return (
    <div className="space-y-4">
      {/* Category Payable Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(
          [
            {
              key: 'visa',
              title: 'Visa Companies',
              icon: <ShieldCheck className="w-4 h-4 text-emerald-600" />,
            },
            {
              key: 'bus',
              title: 'Bus Companies',
              icon: <Bus className="w-4 h-4 text-teal-600" />,
            },
            {
              key: 'hotel',
              title: 'Hotel Companies',
              icon: <Hotel className="w-4 h-4 text-amber-600" />,
            },
            {
              key: 'ziyarat',
              title: 'Ziyarat Services',
              icon: <Compass className="w-4 h-4 text-sky-600" />,
            },
          ] as { key: TravelSupplierCategory; title: string; icon: React.ReactNode }[]
        ).map((c) => {
          const stat = categorySummary[c.key];
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setCatFilter(catFilter === c.key ? 'all' : c.key)}
              className={`text-left bg-white rounded-xl border p-4 transition-colors cursor-pointer ${
                catFilter === c.key
                  ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>
                  {c.title} ({stat.count})
                </span>
                {c.icon}
              </div>
              <div className="mt-2 font-mono-num text-sm font-bold text-slate-900">
                Bal: {formatTravelMoney(biz.currency, stat.balance)}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] font-mono-num text-slate-500">
                <span>Cost: {formatTravelMoney(biz.currency, stat.cost)}</span>
                <span>Paid: {formatTravelMoney(biz.currency, stat.paid)}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter & Table Container */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Suppliers' },
                { id: 'visa', label: 'Visa Companies' },
                { id: 'bus', label: 'Bus Companies' },
                { id: 'hotel', label: 'Hotel Companies' },
                { id: 'ziyarat', label: 'Ziyarat' },
              ] as { id: SupplierFilter; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCatFilter(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  catFilter === t.id
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setBillForm((prev) => ({
                ...prev,
                category: catFilter === 'all' ? 'visa' : catFilter,
              }));
              setBillModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Supplier Bill</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="text-left px-3 py-2.5 font-semibold">Category &amp; Source</th>
                <th className="text-left px-3 py-2.5 font-semibold">Supplier / Company</th>
                <th className="text-left px-3 py-2.5 font-semibold">Invoice No</th>
                <th className="text-left px-3 py-2.5 font-semibold">
                  Visa / Seats / Rooms &amp; Nights
                </th>
                <th className="text-right px-3 py-2.5 font-semibold">Total Cost</th>
                <th className="text-right px-3 py-2.5 font-semibold">Paid</th>
                <th className="text-right px-3 py-2.5 font-semibold">Balance</th>
                <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-slate-500">
                    No supplier records yet. Add a package with supplier details or click &ldquo;Add Supplier Bill&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.rowId} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{CAT_LABELS[row.category]}</div>
                      <div className="text-[11px] text-slate-500">
                        {row.sourceLabel} · <span className="font-mono-num">{row.date}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{row.supplierName}</div>
                      <div className="text-[11px] text-slate-500">{row.secondaryName}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono-num font-semibold text-slate-700">
                      {row.invoiceNo}
                    </td>
                    <td className="px-3 py-2.5 font-mono-num text-slate-700">
                      <div>{row.qtyLabel}</div>
                      {row.nightsLabel && (
                        <div className="text-[11px] text-slate-500">{row.nightsLabel}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-semibold text-slate-900">
                      {formatTravelMoney(row.currency, row.totalCost)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-emerald-700 font-semibold">
                      {formatTravelMoney(row.currency, row.paidAmount)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-num font-bold ${
                        row.balance > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatTravelMoney(row.currency, row.balance)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {row.balance > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget(row);
                              setPayAmount(row.balance);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <Wallet className="w-3 h-3" />
                            <span>Pay</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Paid</span>
                          </span>
                        )}
                        {row.source === 'bill' && row.billId && (
                          <button
                            type="button"
                            title="Delete Supplier Bill"
                            onClick={() => {
                              const delId = row.billId;
                              onUpdateBiz((b) => ({
                                ...b,
                                travelSupplierBills: (b.travelSupplierBills || []).filter(
                                  (x) => x.id !== delId
                                ),
                              }));
                            }}
                            className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Direct Supplier Bill Modal */}
      {billModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBill}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">Add Supplier Bill</h3>
              </div>
              <button
                type="button"
                onClick={() => setBillModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Service Type</label>
                  <select
                    value={billForm.category}
                    onChange={(e) =>
                      setBillForm((p) => ({
                        ...p,
                        category: e.target.value as TravelSupplierCategory,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="visa">Visa Company</option>
                    <option value="bus">Bus Company</option>
                    <option value="hotel">Hotel Company</option>
                    <option value="ziyarat">Ziyarat</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={billForm.date}
                    onChange={(e) => setBillForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {billForm.category === 'visa'
                      ? 'Visa Company Name *'
                      : billForm.category === 'bus'
                        ? 'Bus Company Name *'
                        : billForm.category === 'hotel'
                          ? 'Hotel Company Name *'
                          : 'Ziyarat Supplier Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={billForm.supplierName}
                    onChange={(e) => setBillForm((p) => ({ ...p, supplierName: e.target.value }))}
                    placeholder="Supplier / Company Name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Invoice Number</label>
                  <input
                    type="text"
                    value={billForm.invoiceNo}
                    onChange={(e) => setBillForm((p) => ({ ...p, invoiceNo: e.target.value }))}
                    placeholder="e.g. SUP-104"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
              </div>

              {billForm.category === 'hotel' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hotel Name &amp; City</label>
                  <input
                    type="text"
                    value={billForm.hotelName}
                    onChange={(e) => setBillForm((p) => ({ ...p, hotelName: e.target.value }))}
                    placeholder="e.g. Voco Makkah"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                {billForm.category !== 'ziyarat' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {billForm.category === 'visa'
                        ? 'Total Visa'
                        : billForm.category === 'bus'
                          ? 'Total Seats'
                          : 'Total Rooms'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={billForm.qtyCount}
                      onChange={(e) =>
                        setBillForm((p) => ({ ...p, qtyCount: Math.max(1, Number(e.target.value) || 1) }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                    />
                  </div>
                )}

                {billForm.category === 'hotel' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Total Nights</label>
                    <input
                      type="number"
                      min={1}
                      value={billForm.nightsCount}
                      onChange={(e) =>
                        setBillForm((p) => ({
                          ...p,
                          nightsCount: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Currency</label>
                  <select
                    value={billForm.currency}
                    onChange={(e) => setBillForm((p) => ({ ...p, currency: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    {TRAVEL_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Total Cost ({billForm.currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={billForm.totalCost}
                    onChange={(e) =>
                      setBillForm((p) => ({ ...p, totalCost: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Paid ({billForm.currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={billForm.paidAmount}
                    onChange={(e) =>
                      setBillForm((p) => ({ ...p, paidAmount: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Balance</label>
                  <div className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 font-mono-num font-bold text-amber-700">
                    {formatTravelMoney(
                      billForm.currency,
                      Math.max(0, (Number(billForm.totalCost) || 0) - (Number(billForm.paidAmount) || 0))
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={billForm.notes}
                  onChange={(e) => setBillForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Optional batch / group note..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBillModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Save Supplier Bill
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pay Supplier Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmPayment}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Record Payment to Supplier</h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="font-bold text-slate-900">{payTarget.supplierName}</div>
                <div className="text-slate-600">
                  {CAT_LABELS[payTarget.category]} · Inv: {payTarget.invoiceNo} ({payTarget.sourceLabel})
                </div>
                <div className="flex items-center justify-between pt-1 font-mono-num">
                  <span>Cost: {formatTravelMoney(payTarget.currency, payTarget.totalCost)}</span>
                  <span className="text-amber-700 font-bold">
                    Remaining Bal: {formatTravelMoney(payTarget.currency, payTarget.balance)}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    Payment Amount ({payTarget.currency})
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayAmount(payTarget.balance)}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Pay Full Balance
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  min={0.001}
                  max={payTarget.balance}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono-num font-bold"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Payment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
