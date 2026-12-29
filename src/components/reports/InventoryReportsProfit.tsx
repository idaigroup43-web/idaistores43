import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Package,
  RefreshCw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  matchesFirmFilter,
  todayStr,
} from '../../data/store';
import {
  BusinessModuleSource,
  downloadReportCSV,
  getInvoiceBusinessSource,
  KpiTile,
  ReportFilterShell,
  ReportHeaderBar,
  SharedReportContext,
} from './reportUtils';
import {
  buildFifoAndBillTracking,
  computeItemPeriodStats,
  getStockAsOnDateMap,
  getUnifiedCatalogItems,
  resolveInvoiceLineIdentity,
} from './inventoryHelpers';

/* 7. ITEM WISE DISCOUNT REPORT (SALES) */
export const ItemWiseDiscountPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [partyFilter, setPartyFilter] = useState('all');
  const [detailItemId, setDetailItemId] = useState<string | null>(null);

  const catalog = useMemo(
    () => getUnifiedCatalogItems(biz, firmFilter, firms, ctx.matchesGodown, ctx.businessUnitFilter),
    [biz, firmFilter, firms, ctx]
  );

  const categories = useMemo(() => {
    const s = new Set<string>();
    for (const it of catalog) s.add(it.categoryName);
    return Array.from(s).sort();
  }, [catalog]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map: Record<
      string,
      {
        itemId: string;
        itemName: string;
        businessUnit: BusinessModuleSource;
        qtySold: number;
        saleExTax: number;
        discAmt: number;
        details: { invNo: string; date: string; partyName: string; qty: number; rate: number; discAmt: number; total: number }[];
      }
    > = {};

    for (const inv of biz.invoices) {
      if (inv.type !== 'sale' || inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown)) continue;
      if (!ctx.matchesDate(inv.date)) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      if (partyFilter !== 'all' && inv.partyId !== partyFilter) continue;

      for (const line of inv.lines) {
        const res = resolveInvoiceLineIdentity(inv, line, biz);
        if (catFilter !== 'all' && res.categoryName !== catFilter) continue;
        if (q && !res.name.toLowerCase().includes(q) && !src.toLowerCase().includes(q)) continue;

        const qty = res.qty || Number(line.qty) || 0;
        const gross = (Number(line.qty) || 0) * (Number(line.price) || 0);
        const lineDisc =
          Number(line.discAmt) ||
          (line.discPct ? (gross * Number(line.discPct)) / 100 : 0);
        if (lineDisc <= 0) continue;

        const saleExTax = Math.max(0, res.total - res.taxAmt);
        if (!map[res.catalogId]) {
          map[res.catalogId] = {
            itemId: res.catalogId,
            itemName: res.name,
            businessUnit: src,
            qtySold: 0,
            saleExTax: 0,
            discAmt: 0,
            details: [],
          };
        }
        map[res.catalogId].qtySold += qty;
        map[res.catalogId].saleExTax += saleExTax;
        map[res.catalogId].discAmt += lineDisc;
        map[res.catalogId].details.push({
          invNo: inv.invNo,
          date: inv.date,
          partyName: inv.partyName || 'Cash Sale',
          qty,
          rate: Number(line.price) || 0,
          discAmt: lineDisc,
          total: res.total,
        });
      }
    }

    return Object.values(map)
      .map((r) => ({
        ...r,
        avgDiscPct: r.saleExTax + r.discAmt > 0 ? (r.discAmt / (r.saleExTax + r.discAmt)) * 100 : 0,
      }))
      .sort((a, b) => b.discAmt - a.discAmt);
  }, [biz, firmFilter, firms, ctx, partyFilter, catFilter, search]);

  const activeDetail = detailItemId ? rows.find((r) => r.itemId === detailItemId) : null;

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Item Wise Discount Report (Sales)"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Item_Wise_Discount',
            ['Item Name', 'Business Unit', 'Total Qty Sold', 'Total Sale Amount (Exc. Tax)', 'Total Disc. Amount', 'Avg Disc %'],
            rows.map((r) => [r.itemName, r.businessUnit, r.qtySold.toFixed(2), r.saleExTax.toFixed(2), r.discAmt.toFixed(2), `${r.avgDiscPct.toFixed(2)}%`])
          )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        datePreset={ctx.datePreset}
        onDatePresetChange={ctx.onDatePresetChange}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        onStartDateChange={(v) => {
          ctx.setStartDate(v);
          ctx.onDatePresetChange('custom');
        }}
        onEndDateChange={(v) => {
          ctx.setEndDate(v);
          ctx.onDatePresetChange('custom');
        }}
        extraFilters={
          <>
            <div className="relative flex-1 min-w-[150px] max-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by item name..."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer max-w-[170px]"
            >
              <option value="all">All Parties</option>
              {biz.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          % Item Wise Discount Summary
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-4">Item Name</th>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4 text-right">Total Qty Sold</th>
                <th className="py-2.5 px-4 text-right">Total Sale Amount (Exc. Tax)</th>
                <th className="py-2.5 px-4 text-right">Total Disc. Amount</th>
                <th className="py-2.5 px-4 text-right">Avg. Disc. %</th>
                <th className="py-2.5 px-4 text-center">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No discounted items found for the selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.itemId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.itemName}</td>
                    <td className="py-2.5 px-4 text-[11px] font-medium text-indigo-700">{r.businessUnit}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.qtySold.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.saleExTax)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-rose-600 font-semibold">{formatCurrency(biz.currency, r.discAmt)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.avgDiscPct.toFixed(2)}%</td>
                    <td className="py-2.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => setDetailItemId(r.itemId)}
                        className="text-indigo-600 hover:underline font-semibold cursor-pointer"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {activeDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{activeDetail.itemName} — Discount Breakdown</h3>
                <p className="text-xs text-slate-500">Total Discount: {formatCurrency(biz.currency, activeDetail.discAmt)}</p>
              </div>
              <button type="button" onClick={() => setDetailItemId(null)} className="p-1 hover:bg-slate-100 rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 border-b text-[11px] text-slate-500">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Invoice #</th>
                    <th className="py-2 px-3">Party</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Rate</th>
                    <th className="py-2 px-3 text-right">Discount</th>
                    <th className="py-2 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeDetail.details.map((d, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-mono-num">{d.date}</td>
                      <td className="py-2 px-3 font-mono-num font-semibold">{d.invNo}</td>
                      <td className="py-2 px-3">{d.partyName}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{d.qty}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatCurrency(biz.currency, d.rate)}</td>
                      <td className="py-2 px-3 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, d.discAmt)}</td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, d.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 8. ITEM REPORT BY PARTY */
export const ItemReportByPartyPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [partyFilter, setPartyFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');

  const catalog = useMemo(
    () => getUnifiedCatalogItems(biz, firmFilter, firms, ctx.matchesGodown, ctx.businessUnitFilter),
    [biz, firmFilter, firms, ctx]
  );

  const categories = useMemo(() => {
    const s = new Set<string>();
    for (const it of catalog) s.add(it.categoryName);
    return Array.from(s).sort();
  }, [catalog]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map: Record<
      string,
      {
        partyId: string;
        partyName: string;
        businessUnit: BusinessModuleSource;
        itemId: string;
        itemName: string;
        category: string;
        saleQty: number;
        saleAmt: number;
        purQty: number;
        purAmt: number;
      }
    > = {};

    const addSaleEntry = (
      partyId: string,
      partyName: string,
      bu: BusinessModuleSource,
      itemId: string,
      itemName: string,
      category: string,
      qty: number,
      amt: number,
      isPurchase = false
    ) => {
      if (!ctx.matchesBusinessUnit(bu)) return;
      if (partyFilter !== 'all' && partyId !== partyFilter) return;
      if (catFilter !== 'all' && category !== catFilter) return;
      if (
        q &&
        !partyName.toLowerCase().includes(q) &&
        !itemName.toLowerCase().includes(q) &&
        !bu.toLowerCase().includes(q)
      ) {
        return;
      }
      const key = `${partyId || partyName}__${bu}__${itemId}`;
      if (!map[key]) {
        map[key] = {
          partyId,
          partyName,
          businessUnit: bu,
          itemId,
          itemName,
          category,
          saleQty: 0,
          saleAmt: 0,
          purQty: 0,
          purAmt: 0,
        };
      }
      if (isPurchase) {
        map[key].purQty += qty;
        map[key].purAmt += amt;
      } else {
        map[key].saleQty += qty;
        map[key].saleAmt += amt;
      }
    };

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown)) continue;
      if (!ctx.matchesDate(inv.date)) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      const pName = inv.partyName || (inv.type === 'sale' ? 'Cash Sale' : 'Cash Purchase');

      for (const line of inv.lines) {
        const res = resolveInvoiceLineIdentity(inv, line, biz);
        addSaleEntry(
          inv.partyId || '',
          pName,
          src,
          res.catalogId,
          res.name,
          res.categoryName,
          res.qty,
          res.total,
          inv.type !== 'sale'
        );
      }
    }

    // Unbilled module sales
    if (ctx.matchesBusinessUnit('Restaurant')) {
      for (const ro of biz.restaurantOrders || []) {
        if (ro.status === 'cancelled' || ro.linkedInvoiceId || !ctx.matchesDate(ro.date)) continue;
        for (const oi of ro.items) {
          addSaleEntry(
            '',
            ro.customerName || 'Walk-in Guest',
            'Restaurant',
            oi.menuItemId || oi.name,
            oi.name,
            'Restaurant Menu',
            Number(oi.qty) || 0,
            (Number(oi.price) || 0) * (Number(oi.qty) || 0)
          );
        }
      }
    }
    if (ctx.matchesBusinessUnit('Pizza Shop')) {
      for (const po of biz.pizzaOrders || []) {
        if (po.stage === 'cancelled' || po.linkedInvoiceId || !ctx.matchesDate(po.date)) continue;
        for (const oi of po.items) {
          addSaleEntry(
            '',
            po.customerName || 'Walk-in Guest',
            'Pizza Shop',
            oi.menuItemId || oi.name,
            oi.name,
            oi.category || 'Pizza Menu',
            Number(oi.qty) || 0,
            (Number(oi.unitPrice) || 0) * (Number(oi.qty) || 0)
          );
        }
      }
    }
    if (ctx.matchesBusinessUnit('Printing Press')) {
      for (const pj of biz.printingJobs || []) {
        if (pj.stage === 'cancelled' || pj.linkedInvoiceId || !ctx.matchesDate(pj.date)) continue;
        addSaleEntry(
          pj.customerId || '',
          pj.customerName || 'Print Client',
          'Printing Press',
          pj.serviceId || pj.serviceName,
          pj.serviceName,
          pj.category || 'Printing Press',
          Number(pj.qty) || 1,
          Number(pj.grandTotal) || 0
        );
      }
    }
    if (ctx.matchesBusinessUnit('Travel Agency')) {
      for (const tb of biz.travelBookings || []) {
        if (tb.status === 'Cancelled' || tb.linkedInvoiceId || !ctx.matchesDate(tb.date)) continue;
        if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
        addSaleEntry(
          tb.partyId || '',
          tb.partyName || 'Travel Guest',
          'Travel Agency',
          tb.booking?.packageId || tb.booking?.serviceCategory || 'travel',
          tb.booking?.serviceCategory || 'Travel Service',
          'Travel Agency',
          1,
          Number(tb.totalAmount) || 0
        );
      }
    }

    return Object.values(map).sort((a, b) => a.partyName.localeCompare(b.partyName) || b.saleAmt - a.saleAmt);
  }, [biz, firmFilter, firms, ctx, partyFilter, catFilter, search]);

  const totalSaleQty = rows.reduce((s, r) => s + r.saleQty, 0);
  const totalSaleAmt = rows.reduce((s, r) => s + r.saleAmt, 0);
  const totalPurQty = rows.reduce((s, r) => s + r.purQty, 0);
  const totalPurAmt = rows.reduce((s, r) => s + r.purAmt, 0);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Item Report By Party"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Item_Report_By_Party',
            ['Party Name', 'Business Unit', 'Item Name', 'Category', 'Sale Qty', 'Sale Amount', 'Purchase Qty', 'Purchase Amount'],
            rows.map((r) => [r.partyName, r.businessUnit, r.itemName, r.category, r.saleQty.toFixed(2), r.saleAmt.toFixed(2), r.purQty.toFixed(2), r.purAmt.toFixed(2)])
          )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        datePreset={ctx.datePreset}
        onDatePresetChange={ctx.onDatePresetChange}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        onStartDateChange={(v) => {
          ctx.setStartDate(v);
          ctx.onDatePresetChange('custom');
        }}
        onEndDateChange={(v) => {
          ctx.setEndDate(v);
          ctx.onDatePresetChange('custom');
        }}
        extraFilters={
          <>
            <div className="relative flex-1 min-w-[150px] max-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search party or item..."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <select
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer max-w-[180px]"
            >
              <option value="all">All Parties</option>
              {biz.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiTile label="Rows" value={rows.length} />
        <KpiTile label="Total Sale Qty" value={totalSaleQty.toFixed(2)} tone="emerald" sub={formatCurrency(biz.currency, totalSaleAmt)} />
        <KpiTile label="Total Purchase Qty" value={totalPurQty.toFixed(2)} tone="blue" sub={formatCurrency(biz.currency, totalPurAmt)} />
        <KpiTile label="Net Value" value={formatCurrency(biz.currency, totalSaleAmt - totalPurAmt)} tone="indigo" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-4">Party Name</th>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4">Item Name</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4 text-right">Sale Qty</th>
                <th className="py-2.5 px-4 text-right">Sale Amount</th>
                <th className="py-2.5 px-4 text-right">Purchase Qty</th>
                <th className="py-2.5 px-4 text-right">Purchase Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={8} className="py-10 text-center text-slate-400">No item transactions found for selected filters.</td></tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={`${r.partyName}_${r.businessUnit}_${r.itemId}_${i}`} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.partyName}</td>
                    <td className="py-2.5 px-4 text-[11px] font-medium text-indigo-700">{r.businessUnit}</td>
                    <td className="py-2.5 px-4 font-medium">{r.itemName}</td>
                    <td className="py-2.5 px-4 text-slate-500">{r.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.saleQty.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">{formatCurrency(biz.currency, r.saleAmt)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.purQty.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-blue-700 font-semibold">{formatCurrency(biz.currency, r.purAmt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 9. ITEM WISE PROFIT & LOSS (TRADING ACCOUNT & GROSS PROFIT FIFO) */
export const ItemWisePnlPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [mode, setMode] = useState<'trading' | 'fifo'>('trading');
  const [search, setSearch] = useState('');
  const [viewItemId, setViewItemId] = useState<string | null>(null);

  const effectiveStart = ctx.datePreset === 'all' ? '' : ctx.startDate;
  const effectiveEnd = ctx.datePreset === 'all' ? todayStr() : ctx.endDate || todayStr();

  const tradingRows = useMemo(() => {
    const list = computeItemPeriodStats(
      biz,
      effectiveStart,
      effectiveEnd,
      firmFilter,
      firms,
      ctx.matchesGodown,
      'all',
      ctx.businessUnitFilter
    );
    const q = search.trim().toLowerCase();
    return list.filter((r) =>
      !q ? true : r.item.name.toLowerCase().includes(q) || r.businessUnit.toLowerCase().includes(q)
    );
  }, [biz, effectiveStart, effectiveEnd, firmFilter, firms, ctx, search]);

  const fifoData = useMemo(() => {
    const tracked = buildFifoAndBillTracking(
      biz,
      firmFilter,
      firms,
      ctx.matchesGodown,
      ctx.businessUnitFilter
    );
    const q = search.trim().toLowerCase();
    const filteredLines = tracked.saleLines.filter((sl) => {
      if (!ctx.matchesDate(sl.date)) return false;
      if (q && !sl.itemName.toLowerCase().includes(q) && !sl.businessUnit.toLowerCase().includes(q)) return false;
      return true;
    });

    const byItem: Record<
      string,
      {
        itemId: string;
        itemName: string;
        businessUnit: BusinessModuleSource;
        qtySold: number;
        saleAmtInclTax: number;
        taxAmt: number;
        fifoCost: number;
        grossProfit: number;
        incomplete: boolean;
        lines: typeof filteredLines;
      }
    > = {};

    for (const sl of filteredLines) {
      if (!byItem[sl.itemId]) {
        byItem[sl.itemId] = {
          itemId: sl.itemId,
          itemName: sl.itemName,
          businessUnit: sl.businessUnit,
          qtySold: 0,
          saleAmtInclTax: 0,
          taxAmt: 0,
          fifoCost: 0,
          grossProfit: 0,
          incomplete: false,
          lines: [],
        };
      }
      const b = byItem[sl.itemId];
      b.qtySold += sl.qty;
      b.saleAmtInclTax += sl.saleAmtInclTax;
      b.taxAmt += sl.taxAmt;
      b.fifoCost += sl.fifoCost;
      b.grossProfit += sl.grossProfit;
      if (sl.incomplete) b.incomplete = true;
      b.lines.push(sl);
    }

    const rows = Object.values(byItem).sort((a, b) => a.itemName.localeCompare(b.itemName));
    const totalSale = rows.reduce((s, r) => s + r.saleAmtInclTax, 0);
    const totalCost = rows.reduce((s, r) => s + r.fifoCost, 0);
    const totalGP = rows.reduce((s, r) => s + r.grossProfit, 0);
    const incompleteCount = rows.filter((r) => r.incomplete).length;
    return { rows, totalSale, totalCost, totalGP, gpPct: totalSale > 0 ? (totalGP / totalSale) * 100 : 0, incompleteCount };
  }, [biz, firmFilter, firms, ctx, search]);

  const tTotals = tradingRows.reduce(
    (a, r) => ({
      sale: a.sale + r.saleValue,
      pur: a.pur + r.purValue,
      opening: a.opening + r.openingValue,
      closing: a.closing + r.closingValue,
      netPnl: a.netPnl + r.netPnl,
    }),
    { sale: 0, pur: 0, opening: 0, closing: 0, netPnl: 0 }
  );

  const activeFifoItem = viewItemId ? fifoData.rows.find((r) => r.itemId === viewItemId) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMode('trading')}
          className={`px-4 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
            mode === 'trading' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          Trading Account
        </button>
        <button
          type="button"
          onClick={() => setMode('fifo')}
          className={`px-4 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
            mode === 'fifo' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <span>Gross Profit (FIFO)</span>
          <span className={`px-1.5 py-0.5 text-[10px] rounded ${mode === 'fifo' ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-700'}`}>FIFO</span>
        </button>
      </div>

      <ReportHeaderBar
        title="Item Wise Profit & Loss"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          mode === 'trading'
            ? downloadReportCSV(
                'Item_Wise_PnL_Trading',
                ['Item Name', 'Business Unit', 'Sale +', 'Sale Ret -', 'Purch -', 'Purch Ret +', 'Opening -', 'Closing +', 'Tax Rec +', 'Tax Pay -', 'Net P/L'],
                tradingRows.map((r) => [
                  r.item.name,
                  r.businessUnit,
                  r.saleValue.toFixed(2),
                  r.saleRetValue.toFixed(2),
                  r.purValue.toFixed(2),
                  r.purRetValue.toFixed(2),
                  r.openingValue.toFixed(2),
                  r.closingValue.toFixed(2),
                  r.taxReceivable.toFixed(2),
                  r.taxPayable.toFixed(2),
                  r.netPnl.toFixed(2),
                ])
              )
            : downloadReportCSV(
                'Item_Wise_PnL_FIFO',
                ['Item Name', 'Business Unit', 'Qty Sold', 'Sale Amt (Incl. Tax)', 'Tax', 'FIFO Cost', 'Gross Profit', 'GP %'],
                fifoData.rows.map((r) => [
                  r.itemName,
                  r.businessUnit,
                  r.qtySold.toFixed(2),
                  r.saleAmtInclTax.toFixed(2),
                  r.taxAmt.toFixed(2),
                  r.fifoCost.toFixed(2),
                  r.grossProfit.toFixed(2),
                  `${r.saleAmtInclTax > 0 ? ((r.grossProfit / r.saleAmtInclTax) * 100).toFixed(2) : '0.00'}%`,
                ])
              )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        datePreset={ctx.datePreset}
        onDatePresetChange={ctx.onDatePresetChange}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        onStartDateChange={(v) => {
          ctx.setStartDate(v);
          ctx.onDatePresetChange('custom');
        }}
        onEndDateChange={(v) => {
          ctx.setEndDate(v);
          ctx.onDatePresetChange('custom');
        }}
        extraFilters={
          <div className="relative flex-1 min-w-[150px] max-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item"
              className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
          </div>
        }
      />

      {mode === 'trading' ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <KpiTile label="Total Sale" value={formatCurrency(biz.currency, tTotals.sale)} />
            <KpiTile label="Total Purchase" value={formatCurrency(biz.currency, tTotals.pur)} tone="amber" />
            <KpiTile label="Opening Stock" value={formatCurrency(biz.currency, tTotals.opening)} tone="blue" />
            <KpiTile label="Closing Stock" value={formatCurrency(biz.currency, tTotals.closing)} tone="blue" />
            <KpiTile label="Net Profit(+)/Loss(-)" value={formatCurrency(biz.currency, tTotals.netPnl)} tone={tTotals.netPnl >= 0 ? 'emerald' : 'rose'} />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-[11px] text-left">
                <thead className="sticky top-0 bg-slate-50 border-b text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Item Name</th>
                    <th className="py-2.5 px-2.5">Business Unit</th>
                    <th className="py-2.5 px-2.5 text-right">Sale +</th>
                    <th className="py-2.5 px-2.5 text-right">Sale Ret. -</th>
                    <th className="py-2.5 px-2.5 text-right">Purch. -</th>
                    <th className="py-2.5 px-2.5 text-right">Purch. Ret. +</th>
                    <th className="py-2.5 px-2.5 text-right">Opening -</th>
                    <th className="py-2.5 px-2.5 text-right">Closing +</th>
                    <th className="py-2.5 px-2.5 text-right">Tax Rec. +</th>
                    <th className="py-2.5 px-2.5 text-right">Tax Pay. -</th>
                    <th className="py-2.5 px-3 text-right">Net P/L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tradingRows.map((r) => (
                    <tr key={r.item.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-slate-900">{r.item.name}</td>
                      <td className="py-2 px-2.5 text-[11px] font-medium text-indigo-700">{r.businessUnit}</td>
                      <td className="py-2 px-2.5 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.saleValue)}</td>
                      <td className="py-2 px-2.5 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.saleRetValue)}</td>
                      <td className="py-2 px-2.5 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.purValue)}</td>
                      <td className="py-2 px-2.5 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.purRetValue)}</td>
                      <td className="py-2 px-2.5 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.openingValue)}</td>
                      <td className="py-2 px-2.5 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.closingValue)}</td>
                      <td className="py-2 px-2.5 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.taxReceivable)}</td>
                      <td className="py-2 px-2.5 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.taxPayable)}</td>
                      <td className={`py-2 px-3 text-right font-mono-num font-bold ${r.netPnl >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {formatCurrency(biz.currency, r.netPnl)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <KpiTile label="Total Sale Amount" value={formatCurrency(biz.currency, fifoData.totalSale)} />
            <KpiTile label="Total Cost" value={formatCurrency(biz.currency, fifoData.totalCost)} tone="amber" />
            <KpiTile label="Total Gross Profit" value={formatCurrency(biz.currency, fifoData.totalGP)} tone={fifoData.totalGP >= 0 ? 'emerald' : 'rose'} />
            <KpiTile label="Overall GP %" value={`${fifoData.gpPct.toFixed(2)}%`} tone="blue" />
            <KpiTile label="Cost Data Incomplete" value={`${fifoData.incompleteCount} item(s)`} tone="amber" />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Item Name</th>
                    <th className="py-2.5 px-3">Business Unit</th>
                    <th className="py-2.5 px-3 text-right">Qty Sold</th>
                    <th className="py-2.5 px-3 text-right">Sale Amt (Incl. Tax)</th>
                    <th className="py-2.5 px-3 text-right">Tax</th>
                    <th className="py-2.5 px-3 text-right">FIFO Cost</th>
                    <th className="py-2.5 px-3 text-right">Gross Profit</th>
                    <th className="py-2.5 px-3 text-right">GP %</th>
                    <th className="py-2.5 px-3">Cost Note</th>
                    <th className="py-2.5 px-3 text-center">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fifoData.rows.map((r) => {
                    const gpPct = r.saleAmtInclTax > 0 ? (r.grossProfit / r.saleAmtInclTax) * 100 : 0;
                    return (
                      <tr key={r.itemId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{r.itemName}</td>
                        <td className="py-2.5 px-3 text-[11px] font-medium text-indigo-700">{r.businessUnit}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{r.qtySold.toFixed(2)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.saleAmtInclTax)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-500">{formatCurrency(biz.currency, r.taxAmt)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.fifoCost)}</td>
                        <td className={`py-2.5 px-3 text-right font-mono-num font-bold ${r.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {formatCurrency(biz.currency, r.grossProfit)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{gpPct.toFixed(2)}%</td>
                        <td className="py-2.5 px-3 text-[11px] text-amber-600">{r.incomplete ? 'Missing buy price on lot' : '—'}</td>
                        <td className="py-2.5 px-3 text-center">
                          <button type="button" onClick={() => setViewItemId(r.itemId)} className="text-indigo-600 hover:underline font-semibold cursor-pointer">
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeFifoItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{activeFifoItem.itemName} — FIFO Sale Lot Breakdown</h3>
                <p className="text-xs text-slate-500">
                  Gross Profit: {formatCurrency(biz.currency, activeFifoItem.grossProfit)}
                </p>
              </div>
              <button type="button" onClick={() => setViewItemId(null)} className="p-1 hover:bg-slate-100 rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 border-b text-[11px] text-slate-500">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Invoice #</th>
                    <th className="py-2 px-3">Party</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Sale Amt</th>
                    <th className="py-2 px-3 text-right">FIFO Cost</th>
                    <th className="py-2 px-3 text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeFifoItem.lines.map((l, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-mono-num">{l.date}</td>
                      <td className="py-2 px-3 font-mono-num font-semibold">{l.invNo}</td>
                      <td className="py-2 px-3">{l.partyName}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{l.qty}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatCurrency(biz.currency, l.saleAmtInclTax)}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatCurrency(biz.currency, l.fifoCost)}</td>
                      <td className={`py-2 px-3 text-right font-mono-num font-bold ${l.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {formatCurrency(biz.currency, l.grossProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 10. ITEM-WISE SALES & PURCHASE REPORT */
export const ItemWiseSalePurchasePanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [userFilter, setUserFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'name' | 'sale' | 'purchase' | 'closing'>('name');
  const [search, setSearch] = useState('');

  const effectiveStart = ctx.datePreset === 'all' ? '' : ctx.startDate;
  const effectiveEnd = ctx.datePreset === 'all' ? todayStr() : ctx.endDate || todayStr();

  const users = useMemo(() => {
    const s = new Set<string>();
    for (const inv of biz.invoices) if (inv.salesperson) s.add(inv.salesperson);
    return Array.from(s).sort();
  }, [biz.invoices]);

  const stats = useMemo(
    () =>
      computeItemPeriodStats(
        biz,
        effectiveStart,
        effectiveEnd,
        firmFilter,
        firms,
        ctx.matchesGodown,
        userFilter,
        ctx.businessUnitFilter
      ),
    [biz, effectiveStart, effectiveEnd, firmFilter, firms, ctx, userFilter]
  );

  const categories = useMemo(() => Array.from(new Set(stats.map((s) => s.categoryName))).sort(), [stats]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = stats.filter((r) => {
      if (catFilter !== 'all' && r.categoryName !== catFilter) return false;
      if (q && !r.item.name.toLowerCase().includes(q) && !r.businessUnit.toLowerCase().includes(q)) return false;
      return true;
    });
    list.sort((a, b) => {
      if (sortBy === 'sale') return b.saleValue - a.saleValue;
      if (sortBy === 'purchase') return b.purValue - a.purValue;
      if (sortBy === 'closing') return b.closingValue - a.closingValue;
      return a.item.name.localeCompare(b.item.name);
    });
    return list;
  }, [stats, catFilter, search, sortBy]);

  const totals = rows.reduce(
    (a, r) => ({
      opVal: a.opVal + r.openingValue,
      purVal: a.purVal + r.purValue,
      saleVal: a.saleVal + r.saleValue,
      clVal: a.clVal + r.closingValue,
    }),
    { opVal: 0, purVal: 0, saleVal: 0, clVal: 0 }
  );

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Item-wise Sales & Purchase Report"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Item_Wise_Sales_Purchase',
            ['Item', 'Business Unit', 'Category', 'Op Qty', 'Op Value', 'Purch Qty', 'Purch Value', 'P.Ret Qty', 'P.Ret Value', 'Sale Qty', 'Sale Value', 'S.Ret Qty', 'S.Ret Value', 'Cl Qty', 'Cl Value'],
            rows.map((r) => [
              r.item.name,
              r.businessUnit,
              r.categoryName,
              r.openingQty.toFixed(2),
              r.openingValue.toFixed(2),
              r.purQty.toFixed(2),
              r.purValue.toFixed(2),
              r.purRetQty.toFixed(2),
              r.purRetValue.toFixed(2),
              r.saleQty.toFixed(2),
              r.saleValue.toFixed(2),
              r.saleRetQty.toFixed(2),
              r.saleRetValue.toFixed(2),
              r.closingQty.toFixed(2),
              r.closingValue.toFixed(2),
            ])
          )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        datePreset={ctx.datePreset}
        onDatePresetChange={ctx.onDatePresetChange}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        onStartDateChange={(v) => {
          ctx.setStartDate(v);
          ctx.onDatePresetChange('custom');
        }}
        onEndDateChange={(v) => {
          ctx.setEndDate(v);
          ctx.onDatePresetChange('custom');
        }}
        extraFilters={
          <>
            <select value={userFilter} onChange={(e) => setUserFilter(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="all">All Users</option>
              {users.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
            <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="all">All Categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'name' | 'sale' | 'purchase' | 'closing')} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="name">Sort: Item Name</option>
              <option value="sale">Sort: Sale Value</option>
              <option value="purchase">Sort: Purchase Value</option>
              <option value="closing">Sort: Closing Value</option>
            </select>
            <div className="relative min-w-[140px] max-w-[190px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item"
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiTile label="Opening Value" value={formatCurrency(biz.currency, totals.opVal)} tone="blue" />
        <KpiTile label="Purchase Value" value={formatCurrency(biz.currency, totals.purVal)} tone="amber" />
        <KpiTile label="Sale Value" value={formatCurrency(biz.currency, totals.saleVal)} tone="emerald" />
        <KpiTile label="Closing Value" value={formatCurrency(biz.currency, totals.clVal)} tone="indigo" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-[11px] text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-3">Item</th>
                <th className="py-2.5 px-2.5">Business Unit</th>
                <th className="py-2.5 px-2.5">Category</th>
                <th className="py-2.5 px-2 text-right">Op. Qty</th>
                <th className="py-2.5 px-2 text-right">Op. Value</th>
                <th className="py-2.5 px-2 text-right">Purch. Qty</th>
                <th className="py-2.5 px-2 text-right">Purch. Value</th>
                <th className="py-2.5 px-2 text-right">P. Ret. Qty</th>
                <th className="py-2.5 px-2 text-right">Sale Qty</th>
                <th className="py-2.5 px-2 text-right">Sale Value</th>
                <th className="py-2.5 px-2 text-right">S. Ret. Qty</th>
                <th className="py-2.5 px-2 text-right">Cl. Qty</th>
                <th className="py-2.5 px-3 text-right">Cl. Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.item.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-semibold text-slate-900">{r.item.name}</td>
                  <td className="py-2 px-2.5 text-[11px] font-medium text-indigo-700">{r.businessUnit}</td>
                  <td className="py-2 px-2.5 text-slate-500">{r.categoryName}</td>
                  <td className="py-2 px-2 text-right font-mono-num">{r.openingQty.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right font-mono-num">{formatCurrency(biz.currency, r.openingValue)}</td>
                  <td className="py-2 px-2 text-right font-mono-num">{r.purQty.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.purValue)}</td>
                  <td className="py-2 px-2 text-right font-mono-num">{r.purRetQty.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right font-mono-num">{r.saleQty.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right font-mono-num text-emerald-700 font-semibold">{formatCurrency(biz.currency, r.saleValue)}</td>
                  <td className="py-2 px-2 text-right font-mono-num">{r.saleRetQty.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right font-mono-num font-semibold">{r.closingQty.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right font-mono-num font-bold">{formatCurrency(biz.currency, r.closingValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 11. CATEGORY WISE PROFIT & LOSS */
export const ItemCategoryPnlPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');

  const effectiveStart = ctx.datePreset === 'all' ? '' : ctx.startDate;
  const effectiveEnd = ctx.datePreset === 'all' ? todayStr() : ctx.endDate || todayStr();

  const rows = useMemo(() => {
    const stats = computeItemPeriodStats(
      biz,
      effectiveStart,
      effectiveEnd,
      firmFilter,
      firms,
      ctx.matchesGodown,
      'all',
      ctx.businessUnitFilter
    );
    const map: Record<
      string,
      {
        key: string;
        businessUnit: BusinessModuleSource;
        category: string;
        sale: number;
        saleRet: number;
        pur: number;
        purRet: number;
        opening: number;
        closing: number;
        taxRec: number;
        taxPay: number;
        netPnl: number;
      }
    > = {};

    for (const r of stats) {
      const k = `${r.businessUnit}__${r.categoryName}`;
      if (!map[k]) {
        map[k] = {
          key: k,
          businessUnit: r.businessUnit,
          category: r.categoryName,
          sale: 0,
          saleRet: 0,
          pur: 0,
          purRet: 0,
          opening: 0,
          closing: 0,
          taxRec: 0,
          taxPay: 0,
          netPnl: 0,
        };
      }
      const c = map[k];
      c.sale += r.saleValue;
      c.saleRet += r.saleRetValue;
      c.pur += r.purValue;
      c.purRet += r.purRetValue;
      c.opening += r.openingValue;
      c.closing += r.closingValue;
      c.taxRec += r.taxReceivable;
      c.taxPay += r.taxPayable;
      c.netPnl += r.netPnl;
    }

    const q = search.trim().toLowerCase();
    return Object.values(map)
      .filter((c) => (!q ? true : c.category.toLowerCase().includes(q) || c.businessUnit.toLowerCase().includes(q)))
      .sort((a, b) => a.businessUnit.localeCompare(b.businessUnit) || a.category.localeCompare(b.category));
  }, [biz, effectiveStart, effectiveEnd, firmFilter, firms, ctx, search]);

  const totals = rows.reduce(
    (a, r) => ({
      sale: a.sale + r.sale,
      pur: a.pur + r.pur,
      opening: a.opening + r.opening,
      closing: a.closing + r.closing,
      netPnl: a.netPnl + r.netPnl,
    }),
    { sale: 0, pur: 0, opening: 0, closing: 0, netPnl: 0 }
  );

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Category Wise Profit & Loss"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Category_Wise_PnL',
            ['Category Name', 'Business Unit', 'Sale +', 'Sale Ret -', 'Purch -', 'Purch Ret +', 'Opening -', 'Closing +', 'Tax Rec +', 'Tax Pay -', 'Net P/L'],
            rows.map((r) => [
              r.category,
              r.businessUnit,
              r.sale.toFixed(2),
              r.saleRet.toFixed(2),
              r.pur.toFixed(2),
              r.purRet.toFixed(2),
              r.opening.toFixed(2),
              r.closing.toFixed(2),
              r.taxRec.toFixed(2),
              r.taxPay.toFixed(2),
              r.netPnl.toFixed(2),
            ])
          )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        datePreset={ctx.datePreset}
        onDatePresetChange={ctx.onDatePresetChange}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        onStartDateChange={(v) => {
          ctx.setStartDate(v);
          ctx.onDatePresetChange('custom');
        }}
        onEndDateChange={(v) => {
          ctx.setEndDate(v);
          ctx.onDatePresetChange('custom');
        }}
        extraFilters={
          <div className="relative flex-1 min-w-[150px] max-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search category"
              className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <KpiTile label="Total Sale" value={formatCurrency(biz.currency, totals.sale)} />
        <KpiTile label="Total Purchase" value={formatCurrency(biz.currency, totals.pur)} tone="amber" />
        <KpiTile label="Opening Stock" value={formatCurrency(biz.currency, totals.opening)} tone="blue" />
        <KpiTile label="Closing Stock" value={formatCurrency(biz.currency, totals.closing)} tone="blue" />
        <KpiTile label="Net Profit(+)/Loss(-)" value={formatCurrency(biz.currency, totals.netPnl)} tone={totals.netPnl >= 0 ? 'emerald' : 'rose'} />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-[11px] text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-3">Category Name</th>
                <th className="py-2.5 px-2.5">Business Unit</th>
                <th className="py-2.5 px-2.5 text-right">Sale +</th>
                <th className="py-2.5 px-2.5 text-right">Sale Ret. -</th>
                <th className="py-2.5 px-2.5 text-right">Purch. -</th>
                <th className="py-2.5 px-2.5 text-right">Purch. Ret. +</th>
                <th className="py-2.5 px-2.5 text-right">Opening -</th>
                <th className="py-2.5 px-2.5 text-right">Closing +</th>
                <th className="py-2.5 px-2.5 text-right">Tax Rec. +</th>
                <th className="py-2.5 px-2.5 text-right">Tax Pay. -</th>
                <th className="py-2.5 px-3 text-right">Net P/L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.key} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-semibold text-slate-900">{r.category}</td>
                  <td className="py-2 px-2.5 text-[11px] font-medium text-indigo-700">{r.businessUnit}</td>
                  <td className="py-2 px-2.5 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.sale)}</td>
                  <td className="py-2 px-2.5 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.saleRet)}</td>
                  <td className="py-2 px-2.5 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.pur)}</td>
                  <td className="py-2 px-2.5 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.purRet)}</td>
                  <td className="py-2 px-2.5 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.opening)}</td>
                  <td className="py-2 px-2.5 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.closing)}</td>
                  <td className="py-2 px-2.5 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.taxRec)}</td>
                  <td className="py-2 px-2.5 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, r.taxPay)}</td>
                  <td className={`py-2 px-3 text-right font-mono-num font-bold ${r.netPnl >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {formatCurrency(biz.currency, r.netPnl)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 12. ITEM LEDGER REPORT */
export const ItemLedgerPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const productItems = useMemo(
    () =>
      getUnifiedCatalogItems(biz, firmFilter, firms, ctx.matchesGodown, ctx.businessUnitFilter).filter(
        (i) => i.isStockTracked
      ),
    [biz, firmFilter, firms, ctx]
  );

  const [selectedItemId, setSelectedItemId] = useState<string>(productItems[0]?.id || '');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const effectiveItem = productItems.find((i) => i.id === selectedItemId) || productItems[0];

  const ledger = useMemo(() => {
    void refreshTick;
    if (!effectiveItem) return null;

    const endTarget = toDate || todayStr();
    const closingStock =
      getStockAsOnDateMap(
        biz,
        endTarget,
        firmFilter,
        firms,
        ctx.matchesGodown,
        ctx.businessUnitFilter
      ).get(effectiveItem.id) ?? (Number(effectiveItem.stock) || 0);

    const events: {
      date: string;
      time: string;
      type: string;
      voucherNo: string;
      partyReason: string;
      qtyIn: number;
      secIn: number;
      qtyOut: number;
      secOut: number;
      rate: number;
      value: number;
    }[] = [];

    const conv = Number(effectiveItem.convRate) || 0;

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled' || !matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown)) continue;
      if (toDate && inv.date > toDate) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      for (const l of inv.lines) {
        const res = resolveInvoiceLineIdentity(inv, l, biz);
        if (res.catalogId !== effectiveItem.id) continue;
        const q = res.qty;
        const sq = Number(l.secQty) || (conv > 0 ? q * conv : 0);
        const isPur = inv.type === 'purchase';
        events.push({
          date: inv.date,
          time: inv.time || '00:00',
          type: isPur ? 'Purchase' : inv.salesperson ? 'POS Sale' : src === 'Pharmacy' ? 'Pharmacy Sale' : 'Sale',
          voucherNo: inv.invNo,
          partyReason: inv.partyName || (isPur ? 'Supplier' : 'Cash Sale'),
          qtyIn: isPur ? q : 0,
          secIn: isPur ? sq : 0,
          qtyOut: isPur ? 0 : q,
          secOut: isPur ? 0 : sq,
          rate: res.qty > 0 ? res.total / res.qty : Number(l.price) || 0,
          value: res.total,
        });
      }
    }

    for (const doc of biz.salesDocs || []) {
      if (doc.status === 'Cancelled' || (doc.docType !== 'sale_return' && doc.docType !== 'purchase_return')) continue;
      if (!matchesFirmFilter(doc, firmFilter, firms) || !ctx.matchesGodown(doc.godown)) continue;
      if (toDate && doc.date > toDate) continue;
      for (const l of doc.lines) {
        if (l.itemId !== effectiveItem.id) continue;
        const q = Number(l.qty) || 0;
        const sq = Number(l.secQty) || (conv > 0 ? q * conv : 0);
        const isSr = doc.docType === 'sale_return';
        events.push({
          date: doc.date,
          time: doc.time || '00:00',
          type: isSr ? 'Sale Return' : 'Purchase Return',
          voucherNo: doc.docNo,
          partyReason: doc.partyName || 'Party',
          qtyIn: isSr ? q : 0,
          secIn: isSr ? sq : 0,
          qtyOut: isSr ? 0 : q,
          secOut: isSr ? 0 : sq,
          rate: Number(l.price) || 0,
          value: Number(l.total) || 0,
        });
      }
    }

    events.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

    const inPeriod = events.filter((ev) => (fromDate ? ev.date >= fromDate : true));
    const totalIn = inPeriod.reduce((s, e) => s + e.qtyIn, 0);
    const totalInVal = inPeriod.reduce((s, e) => s + (e.qtyIn > 0 ? e.value : 0), 0);
    const totalOut = inPeriod.reduce((s, e) => s + e.qtyOut, 0);
    const totalOutVal = inPeriod.reduce((s, e) => s + (e.qtyOut > 0 ? e.value : 0), 0);
    const openingStock = closingStock - totalIn + totalOut;

    let running = openingStock;
    const rows = inPeriod.map((ev, idx) => {
      running += ev.qtyIn - ev.qtyOut;
      return { ...ev, index: idx + 1, balance: running };
    });

    return { openingStock, totalIn, totalInVal, totalOut, totalOutVal, closingStock: running, rows };
  }, [effectiveItem, biz, firmFilter, firms, ctx, fromDate, toDate, refreshTick]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Item Ledger Report"
        badge={ctx.businessUnitFilter === 'all' ? 'Product Sale + Pharmacy Stock' : ctx.businessUnitFilter}
        extraRight={
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        }
        onExportXLSX={() =>
          ledger &&
          downloadReportCSV(
            `Item_Ledger_${effectiveItem?.name || 'item'}`,
            ['#', 'Date', 'Type', 'Voucher No', 'Party / Reason', 'Qty In', 'Qty Out', 'Rate', 'Value', 'Balance'],
            ledger.rows.map((r) => [r.index, r.date, r.type, r.voucherNo, r.partyReason, r.qtyIn, r.qtyOut, r.rate.toFixed(2), r.value.toFixed(2), r.balance])
          )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        showDateControls={false}
        extraFilters={
          <>
            <select
              value={effectiveItem?.id || ''}
              onChange={(e) => setSelectedItemId(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 min-w-[230px] max-w-[300px]"
            >
              {productItems.length === 0 ? (
                <option value="">No stock-tracked items for this Business Unit</option>
              ) : (
                productItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} [{it.businessUnit}] {it.code ? `(${it.code})` : ''}
                  </option>
                ))
              )}
            </select>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-500">Start:</span>
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono-num" />
              <span className="text-[11px] text-slate-500">End:</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono-num" />
            </div>
          </>
        }
      />

      {ledger && effectiveItem && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiTile label="Opening Stock" value={`${ledger.openingStock} ${effectiveItem.unit}`} tone="blue" />
            <KpiTile label="Total Stock In" value={`${ledger.totalIn} ${effectiveItem.unit}`} tone="emerald" sub={formatCurrency(biz.currency, ledger.totalInVal)} />
            <KpiTile label="Total Stock Out" value={`${ledger.totalOut} ${effectiveItem.unit}`} tone="rose" sub={formatCurrency(biz.currency, ledger.totalOutVal)} />
            <KpiTile label="Closing Stock" value={`${ledger.closingStock} ${effectiveItem.unit}`} tone="indigo" />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Voucher No</th>
                    <th className="py-2.5 px-3">Party / Reason</th>
                    <th className="py-2.5 px-3 text-right">Qty In</th>
                    <th className="py-2.5 px-3 text-right">Qty Out</th>
                    <th className="py-2.5 px-3 text-right">Rate</th>
                    <th className="py-2.5 px-3 text-right">Value</th>
                    <th className="py-2.5 px-3 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="bg-blue-50/40 font-semibold">
                    <td className="py-2.5 px-3">—</td>
                    <td className="py-2.5 px-3">—</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 text-[11px] inline-flex items-center gap-1">
                        <Package className="w-3 h-3" /> Opening Balance
                      </span>
                    </td>
                    <td className="py-2.5 px-3">—</td>
                    <td className="py-2.5 px-3">—</td>
                    <td className="py-2.5 px-3 text-right">—</td>
                    <td className="py-2.5 px-3 text-right">—</td>
                    <td className="py-2.5 px-3 text-right">—</td>
                    <td className="py-2.5 px-3 text-right">—</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-indigo-700 font-bold">{ledger.openingStock}</td>
                  </tr>
                  {ledger.rows.map((r) => (
                    <tr key={r.index} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 text-slate-500">{r.index}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.date}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${r.qtyIn > 0 ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {r.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{r.voucherNo}</td>
                      <td className="py-2.5 px-3">{r.partyReason}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-semibold">
                        {r.qtyIn > 0 ? (
                          <span className="inline-flex items-center gap-0.5"><ArrowDownLeft className="w-3 h-3" /> {r.qtyIn}</span>
                        ) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-rose-600 font-semibold">
                        {r.qtyOut > 0 ? (
                          <span className="inline-flex items-center gap-0.5"><ArrowUpRight className="w-3 h-3" /> {r.qtyOut}</span>
                        ) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.rate)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.value)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-indigo-700">{r.balance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

/* 13. ITEM SUPPLIER ANALYSIS + PURCHASE BILL TRACKER (BILL-WISE STOCK & SALE AT PURCHASE RATE) */
export const ItemSupplierAnalysisPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [subTab, setSubTab] = useState<'supplier' | 'bill_tracker'>('supplier');
  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [billNoQuery, setBillNoQuery] = useState('');
  const [selectedBillId, setSelectedBillId] = useState<string>('');

  const tracked = useMemo(
    () =>
      buildFifoAndBillTracking(
        biz,
        firmFilter,
        firms,
        ctx.matchesGodown,
        ctx.businessUnitFilter
      ),
    [biz, firmFilter, firms, ctx]
  );

  // Filter lots by selected date range for Supplier Analysis tab
  const filteredLots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tracked.billLots.filter((lot) => {
      if (!ctx.matchesDate(lot.date)) return false;
      if (supplierFilter !== 'all' && lot.partyId !== supplierFilter) return false;
      if (q && !lot.partyName.toLowerCase().includes(q) && !lot.itemName.toLowerCase().includes(q) && !lot.invNo.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tracked.billLots, ctx, supplierFilter, search]);

  const supplierSummary = useMemo(() => {
    const map: Record<
      string,
      {
        partyId: string;
        partyName: string;
        billIds: Set<string>;
        itemIds: Set<string>;
        purQty: number;
        purAmt: number;
        soldQty: number;
        remQty: number;
        soldAmtAtPurRate: number;
        remAmtAtPurRate: number;
      }
    > = {};

    for (const lot of filteredLots) {
      const k = lot.partyId || lot.partyName;
      if (!map[k]) {
        map[k] = {
          partyId: lot.partyId,
          partyName: lot.partyName,
          billIds: new Set(),
          itemIds: new Set(),
          purQty: 0,
          purAmt: 0,
          soldQty: 0,
          remQty: 0,
          soldAmtAtPurRate: 0,
          remAmtAtPurRate: 0,
        };
      }
      const s = map[k];
      s.billIds.add(lot.invId);
      s.itemIds.add(lot.itemId);
      s.purQty += lot.origQty;
      s.purAmt += lot.purchaseAmt;
      s.soldQty += lot.soldQty;
      s.remQty += lot.remQty;
      s.soldAmtAtPurRate += lot.soldAmtAtPurchaseRate;
      s.remAmtAtPurRate += lot.availableAmtAtPurchaseRate;
    }

    return Object.values(map).sort((a, b) => b.purAmt - a.purAmt);
  }, [filteredLots]);

  const suppliersList = useMemo(() => {
    const map = new Map<string, string>();
    for (const lot of tracked.billLots) map.set(lot.partyId, lot.partyName);
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [tracked.billLots]);

  // Purchase Bill Tracker resolution (matches typed Bill No or picked Bill ID)
  const matchedBill = useMemo(() => {
    const bills = tracked.purchaseBills;
    if (bills.length === 0) return null;
    if (billNoQuery.trim()) {
      const q = billNoQuery.trim().toLowerCase();
      const exact = bills.find((b) => b.invNo.toLowerCase() === q);
      if (exact) return exact;
      const partial = bills.find((b) => b.invNo.toLowerCase().includes(q) || (b.partyName || '').toLowerCase().includes(q));
      if (partial) return partial;
    }
    if (selectedBillId) {
      const byId = bills.find((b) => b.id === selectedBillId);
      if (byId) return byId;
    }
    return bills[0];
  }, [tracked.purchaseBills, billNoQuery, selectedBillId]);

  const activeBillLots = useMemo(() => {
    if (!matchedBill) return [];
    return tracked.billLots.filter((l) => l.invId === matchedBill.id);
  }, [tracked.billLots, matchedBill]);

  const billTotals = activeBillLots.reduce(
    (a, l) => ({
      purQty: a.purQty + l.origQty,
      purAmt: a.purAmt + l.purchaseAmt,
      soldQty: a.soldQty + l.soldQty,
      remQty: a.remQty + l.remQty,
      soldAmtAtPurRate: a.soldAmtAtPurRate + l.soldAmtAtPurchaseRate,
      remAmtAtPurRate: a.remAmtAtPurRate + l.availableAmtAtPurchaseRate,
    }),
    { purQty: 0, purAmt: 0, soldQty: 0, remQty: 0, soldAmtAtPurRate: 0, remAmtAtPurRate: 0 }
  );

  const liveStockMap = useMemo(() => new Map(biz.items.map((i) => [i.id, Number(i.stock) || 0])), [biz.items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('supplier')}
          className={`px-4 py-2 rounded-lg text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5 ${
            subTab === 'supplier' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Supplier-Wise Analysis</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('bill_tracker')}
          className={`px-4 py-2 rounded-lg text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5 ${
            subTab === 'bill_tracker' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Purchase Bill Tracker (Bill-Wise Stock &amp; Sale)</span>
        </button>
      </div>

      <ReportHeaderBar
        title={subTab === 'supplier' ? 'Item Supplier Analysis' : 'Supplier Purchase Bill Stock & Sale Report'}
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          subTab === 'supplier'
            ? downloadReportCSV(
                'Item_Supplier_Analysis',
                ['Supplier', 'Bills', 'Unique Items', 'Purchased Qty', 'Purchase Amt', 'Sold Qty', 'Available Qty', 'Sold Amt @ Pur Rate', 'Available Amt @ Pur Rate'],
                supplierSummary.map((s) => [
                  s.partyName,
                  s.billIds.size,
                  s.itemIds.size,
                  s.purQty.toFixed(2),
                  s.purAmt.toFixed(2),
                  s.soldQty.toFixed(2),
                  s.remQty.toFixed(2),
                  s.soldAmtAtPurRate.toFixed(2),
                  s.remAmtAtPurRate.toFixed(2),
                ])
              )
            : downloadReportCSV(
                `Purchase_Bill_Tracker_${matchedBill?.invNo || 'bill'}`,
                ['Bill No', 'Item Name', 'Purchased Qty', 'Purchase Rate', 'Purchase Amt', 'Qty Sold', 'Available Qty', 'Sold Amt @ Pur Rate', 'Available Amt @ Pur Rate'],
                activeBillLots.map((l) => [
                  l.invNo,
                  l.itemName,
                  l.origQty.toFixed(2),
                  l.rate.toFixed(2),
                  l.purchaseAmt.toFixed(2),
                  l.soldQty.toFixed(2),
                  l.remQty.toFixed(2),
                  l.soldAmtAtPurchaseRate.toFixed(2),
                  l.availableAmtAtPurchaseRate.toFixed(2),
                ])
              )
        }
      />

      {subTab === 'supplier' ? (
        <>
          <ReportFilterShell
            firms={firms}
            firmFilter={firmFilter}
            onFirmChange={setFirmFilter}
            godowns={godowns}
            godownFilter={godownFilter}
            onGodownChange={setGodownFilter}
            businessUnitFilter={ctx.businessUnitFilter}
            onBusinessUnitChange={ctx.setBusinessUnitFilter}
            datePreset={ctx.datePreset}
            onDatePresetChange={ctx.onDatePresetChange}
            startDate={ctx.startDate}
            endDate={ctx.endDate}
            onStartDateChange={(v) => {
              ctx.setStartDate(v);
              ctx.onDatePresetChange('custom');
            }}
            onEndDateChange={(v) => {
              ctx.setEndDate(v);
              ctx.onDatePresetChange('custom');
            }}
            extraFilters={
              <>
                <div className="relative flex-1 min-w-[150px] max-w-[210px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search supplier, item or bill #..."
                    className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <select
                  value={supplierFilter}
                  onChange={(e) => setSupplierFilter(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer max-w-[190px]"
                >
                  <option value="all">All Suppliers</option>
                  {suppliersList.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </>
            }
          />

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiTile label="Total Suppliers" value={supplierSummary.length} />
            <KpiTile label="Purchased Amount" value={formatCurrency(biz.currency, supplierSummary.reduce((s, x) => s + x.purAmt, 0))} tone="blue" />
            <KpiTile label="Sold Value (At Pur. Rate)" value={formatCurrency(biz.currency, supplierSummary.reduce((s, x) => s + x.soldAmtAtPurRate, 0))} tone="emerald" />
            <KpiTile label="Available Stock Value" value={formatCurrency(biz.currency, supplierSummary.reduce((s, x) => s + x.remAmtAtPurRate, 0))} tone="indigo" />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Supplier Purchase &amp; Sell-Through Summary</div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Supplier Name</th>
                    <th className="py-2.5 px-3 text-right">Bills</th>
                    <th className="py-2.5 px-3 text-right">Items</th>
                    <th className="py-2.5 px-3 text-right">Purchased Qty</th>
                    <th className="py-2.5 px-3 text-right">Purchase Amt</th>
                    <th className="py-2.5 px-3 text-right">Sold Qty</th>
                    <th className="py-2.5 px-3 text-right">Available Qty</th>
                    <th className="py-2.5 px-3 text-right">Sold Amt @ Pur. Rate</th>
                    <th className="py-2.5 px-3 text-right">Available @ Pur. Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierSummary.length === 0 ? (
                    <tr><td colSpan={9} className="py-10 text-center text-slate-400">No supplier purchase bills found in range.</td></tr>
                  ) : (
                    supplierSummary.map((s) => (
                      <tr key={s.partyId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{s.partyName}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{s.billIds.size}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{s.itemIds.size}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{s.purQty.toFixed(2)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, s.purAmt)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-semibold">{s.soldQty.toFixed(2)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-indigo-700 font-semibold">{s.remQty.toFixed(2)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-bold">{formatCurrency(biz.currency, s.soldAmtAtPurRate)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-blue-700 font-bold">{formatCurrency(biz.currency, s.remAmtAtPurRate)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
              Item-Wise Supplier Purchase Breakdown (Click Bill # to Open Tracker)
            </div>
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Bill #</th>
                    <th className="py-2.5 px-3">Supplier</th>
                    <th className="py-2.5 px-3">Item Name</th>
                    <th className="py-2.5 px-3 text-right">Pur. Qty</th>
                    <th className="py-2.5 px-3 text-right">Pur. Rate</th>
                    <th className="py-2.5 px-3 text-right">Qty Sold</th>
                    <th className="py-2.5 px-3 text-right">Available</th>
                    <th className="py-2.5 px-3 text-right">Sold Amt @ Pur. Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLots.map((l) => (
                    <tr key={l.lotId} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-num text-slate-600">{l.date}</td>
                      <td className="py-2 px-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBillId(l.invId);
                            setBillNoQuery(l.invNo);
                            setSubTab('bill_tracker');
                          }}
                          className="font-mono-num font-bold text-indigo-600 hover:underline cursor-pointer"
                        >
                          #{l.invNo}
                        </button>
                      </td>
                      <td className="py-2 px-3 font-medium">{l.partyName}</td>
                      <td className="py-2 px-3 font-semibold text-slate-900">{l.itemName}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{l.origQty.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatCurrency(biz.currency, l.rate)}</td>
                      <td className="py-2 px-3 text-right font-mono-num text-emerald-700 font-semibold">{l.soldQty.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono-num text-indigo-700 font-semibold">{l.remQty.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono-num text-emerald-700 font-bold">{formatCurrency(biz.currency, l.soldAmtAtPurchaseRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* PURCHASE BILL TRACKER TAB */
        <>
          <ReportFilterShell
            firms={firms}
            firmFilter={firmFilter}
            onFirmChange={setFirmFilter}
            godowns={godowns}
            godownFilter={godownFilter}
            onGodownChange={setGodownFilter}
            businessUnitFilter={ctx.businessUnitFilter}
            onBusinessUnitChange={ctx.setBusinessUnitFilter}
            showDateControls={false}
            extraFilters={
              <>
                <div className="relative flex-1 min-w-[200px] max-w-[260px]">
                  <Search className="w-3.5 h-3.5 text-indigo-500 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={billNoQuery}
                    onChange={(e) => setBillNoQuery(e.target.value)}
                    placeholder="Enter Supplier Bill # (e.g. 154)..."
                    className="w-full pl-8 pr-2.5 py-1.5 border border-indigo-300 bg-indigo-50/40 rounded-lg text-xs font-semibold text-slate-900"
                  />
                </div>
                <select
                  value={matchedBill?.id || ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedBillId(id);
                    const b = tracked.purchaseBills.find((x) => x.id === id);
                    setBillNoQuery(b ? b.invNo : '');
                  }}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 cursor-pointer max-w-[320px]"
                >
                  <option value="">-- Select Purchase Bill --</option>
                  {tracked.purchaseBills.map((b) => (
                    <option key={b.id} value={b.id}>
                      #{b.invNo} — {b.partyName} ({b.date}) [{formatCurrency(biz.currency, b.grandTotal)}]
                    </option>
                  ))}
                </select>
              </>
            }
          />

          {!matchedBill ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-xs text-slate-500">
              No supplier purchase bills recorded yet. Create a Purchase Bill first or adjust Firm/Godown filters.
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Selected Supplier Purchase Bill</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    Bill #{matchedBill.invNo} — {matchedBill.partyName}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Date: {matchedBill.date} • Items on Bill: {activeBillLots.length} • Bill Total: {formatCurrency(biz.currency, matchedBill.grandTotal)}
                  </div>
                </div>
                <span className="px-3 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-700">
                  FIFO Sell-Through @ Purchase Cost
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                <KpiTile label="Purchased Qty" value={billTotals.purQty.toFixed(2)} sub={formatCurrency(biz.currency, billTotals.purAmt)} />
                <KpiTile label="Qty Sold (From Bill)" value={billTotals.soldQty.toFixed(2)} tone="emerald" />
                <KpiTile label="Available Qty (Unsold)" value={billTotals.remQty.toFixed(2)} tone="blue" />
                <KpiTile label="Sold Amount @ Pur. Rate" value={formatCurrency(biz.currency, billTotals.soldAmtAtPurRate)} tone="emerald" sub="Cost of goods sold" />
                <KpiTile label="Available Stock @ Pur. Rate" value={formatCurrency(biz.currency, billTotals.remAmtAtPurRate)} tone="indigo" sub="Unsold inventory value" />
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
                  Items Received in Bill #{matchedBill.invNo} — Sold vs Available &amp; Purchase Rate Valuation
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Item Name</th>
                        <th className="py-2.5 px-3 text-right">Bill Qty</th>
                        <th className="py-2.5 px-3 text-right">Pur. Rate</th>
                        <th className="py-2.5 px-3 text-right">Bill Pur. Amt</th>
                        <th className="py-2.5 px-3 text-right">Qty Sold</th>
                        <th className="py-2.5 px-3 text-right">Bill Available Qty</th>
                        <th className="py-2.5 px-3 text-right">Sold Amt @ Pur. Rate</th>
                        <th className="py-2.5 px-3 text-right">Available Amt @ Pur. Rate</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeBillLots.length === 0 ? (
                        <tr><td colSpan={9} className="py-8 text-center text-slate-400">No items found on this purchase bill.</td></tr>
                      ) : (
                        activeBillLots.map((l) => {
                          const liveQty = liveStockMap.get(l.itemId) ?? l.remQty;
                          const status =
                            l.remQty <= 0 ? 'All Sold' : l.soldQty > 0 ? 'Partial Sold' : 'Unsold';
                          return (
                            <tr key={l.lotId} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 font-semibold text-slate-900">
                                {l.itemName}
                                <div className="text-[10px] font-normal text-slate-400">Total Live Store Stock: {liveQty} {l.unit}</div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{l.origQty.toFixed(2)} {l.unit}</td>
                              <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, l.rate)}</td>
                              <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, l.purchaseAmt)}</td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-bold">{l.soldQty.toFixed(2)}</td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-blue-700 font-bold">{l.remQty.toFixed(2)}</td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-bold">{formatCurrency(biz.currency, l.soldAmtAtPurchaseRate)}</td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-indigo-700 font-bold">{formatCurrency(biz.currency, l.availableAmtAtPurchaseRate)}</td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                    status === 'All Sold'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : status === 'Partial Sold'
                                        ? 'bg-amber-50 text-amber-700'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {status}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {activeBillLots.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-xs">
                          <td className="py-2.5 px-3">Total (Bill #{matchedBill.invNo})</td>
                          <td className="py-2.5 px-3 text-right font-mono-num">{billTotals.purQty.toFixed(2)}</td>
                          <td className="py-2.5 px-3" />
                          <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, billTotals.purAmt)}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{billTotals.soldQty.toFixed(2)}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-blue-700">{billTotals.remQty.toFixed(2)}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, billTotals.soldAmtAtPurRate)}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-indigo-700">{formatCurrency(biz.currency, billTotals.remAmtAtPurRate)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
