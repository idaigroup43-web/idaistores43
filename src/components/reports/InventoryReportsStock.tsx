import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  ChevronRight,
  Package,
  RefreshCw,
  Search,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import {
  formatCurrency,
  matchesFirmFilter,
  todayStr,
} from '../../data/store';
import {
  BusinessModuleSource,
  downloadReportCSV,
  ReportFilterShell,
  ReportHeaderBar,
  SharedReportContext,
} from './reportUtils';
import {
  computeItemPeriodStats,
  getStockAsOnDateMap,
  getUnifiedCatalogItems,
  resolveInvoiceLineIdentity,
} from './inventoryHelpers';

type StockFilterMode = 'all' | 'available' | 'zero' | 'negative' | 'low';

function matchesStockFilter(qty: number, minStock: number, mode: StockFilterMode): boolean {
  if (mode === 'available') return qty > 0;
  if (mode === 'zero') return qty === 0;
  if (mode === 'negative') return qty < 0;
  if (mode === 'low') return qty <= minStock;
  return true;
}

/* 1. STOCK SUMMARY (WITH DATE-WISE CLOSING STOCK) */
export const StockSummaryPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [stockMode, setStockMode] = useState<StockFilterMode>('all');
  const [asOnDate, setAsOnDate] = useState<string>(todayStr());

  const catalog = useMemo(
    () => getUnifiedCatalogItems(biz, firmFilter, firms, ctx.matchesGodown, ctx.businessUnitFilter),
    [biz, firmFilter, firms, ctx]
  );

  const rows = useMemo(() => {
    const closingMap = getStockAsOnDateMap(
      biz,
      asOnDate,
      firmFilter,
      firms,
      ctx.matchesGodown,
      ctx.businessUnitFilter
    );
    const q = search.trim().toLowerCase();

    return catalog
      .filter((it) => {
        if (ctx.businessUnitFilter === 'all' && !it.isStockTracked) return false;
        if (catFilter !== 'all' && it.categoryName !== catFilter) return false;
        if (q && !it.name.toLowerCase().includes(q) && !(it.code || '').toLowerCase().includes(q)) {
          return false;
        }
        const qty = it.isStockTracked ? (closingMap.get(it.id) ?? (Number(it.stock) || 0)) : 0;
        if (!it.isStockTracked && stockMode !== 'all') return false;
        return matchesStockFilter(qty, Number(it.minStock) || 0, stockMode);
      })
      .map((it) => {
        const primaryQty = it.isStockTracked ? (closingMap.get(it.id) ?? (Number(it.stock) || 0)) : 0;
        const secQty =
          it.businessUnit === 'Pharmacy' && it.unitsPerPack && it.unitsPerPack > 1
            ? primaryQty / it.unitsPerPack
            : it.secUnit && it.convRate && it.convRate > 0
              ? primaryQty * it.convRate
              : 0;
        const stockVal = primaryQty * (Number(it.buyPrice) || 0);
        return {
          item: it,
          categoryName: it.categoryName,
          primaryQty,
          secQty,
          stockVal,
        };
      })
      .sort((a, b) => a.item.name.localeCompare(b.item.name));
  }, [catalog, biz, asOnDate, firmFilter, firms, ctx, catFilter, search, stockMode]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const it of catalog) {
      if (ctx.businessUnitFilter === 'all' && !it.isStockTracked) continue;
      set.add(it.categoryName);
    }
    return Array.from(set).sort();
  }, [catalog, ctx.businessUnitFilter]);

  const totalPrimaryQty = rows.reduce((s, r) => s + r.primaryQty, 0);
  const totalSecQty = rows.reduce((s, r) => s + r.secQty, 0);
  const totalStockValue = rows.reduce((s, r) => s + r.stockVal, 0);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Stock Summary"
        badge={`${ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter} • Closing As On: ${asOnDate}`}
        onExportXLSX={() =>
          downloadReportCSV(
            'Stock_Summary',
            ['Business Unit', 'Item Name', 'Barcode Number', 'Category', 'Sale Price', 'Purchase Price', 'Primary Qty', 'Secondary Qty', 'Stock Value'],
            rows.map((r) => [
              r.item.businessUnit,
              r.item.name,
              r.item.code || '—',
              r.categoryName,
              r.item.sellPrice.toFixed(2),
              r.item.buyPrice.toFixed(2),
              r.primaryQty.toFixed(2),
              r.secQty.toFixed(2),
              r.stockVal.toFixed(2),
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
        showDateControls={false}
        extraFilters={
          <>
            <div className="relative flex-1 min-w-[170px] max-w-[230px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by item name or barcode..."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={stockMode}
              onChange={(e) => setStockMode(e.target.value as StockFilterMode)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Stocks</option>
              <option value="available">Available Stock (&gt; 0)</option>
              <option value="zero">Zero Stock (= 0)</option>
              <option value="negative">Negative Stock (&lt; 0)</option>
              <option value="low">Low Stock</option>
            </select>
            <div className="flex items-center gap-1.5 bg-indigo-50/70 border border-indigo-200 rounded-lg px-2.5 py-1">
              <span className="text-[11px] font-semibold text-indigo-700 whitespace-nowrap">Closing Date:</span>
              <input
                type="date"
                value={asOnDate}
                onChange={(e) => setAsOnDate(e.target.value || todayStr())}
                className="bg-transparent text-xs font-mono-num font-semibold text-indigo-900 focus:outline-none"
                title="Date-wise Closing Stock after last bill of selected date"
              />
            </div>
          </>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Package className="w-4 h-4 text-indigo-600" />
            <span>Stock Items ({rows.length})</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Closing Stock Balance after bills on {asOnDate}
          </span>
        </div>

        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4">Item Name</th>
                <th className="py-2.5 px-4">Barcode Number</th>
                <th className="py-2.5 px-4 text-right">Sale Price</th>
                <th className="py-2.5 px-4 text-right">Purchase Price</th>
                <th className="py-2.5 px-4 text-right">Primary Qty</th>
                <th className="py-2.5 px-4 text-right">Secondary Qty</th>
                <th className="py-2.5 px-4 text-right">Stock Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={8} className="py-10 text-center text-slate-400">No stock items match filters.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                        {r.item.businessUnit}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {r.item.name}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-700 whitespace-nowrap">
                      {r.item.code || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.item.sellPrice)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.item.buyPrice)}</td>
                    <td className={`py-2.5 px-4 text-right font-mono-num font-semibold ${r.primaryQty < 0 ? 'text-rose-600' : r.primaryQty === 0 ? 'text-slate-400' : 'text-slate-900'}`}>
                      {r.item.isStockTracked ? `${r.primaryQty.toFixed(2)} ${r.item.unit}` : 'Service / On-Order'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-500">
                      {r.secQty > 0 ? `${r.secQty.toFixed(2)} ${r.item.secUnit || ''}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">{formatCurrency(biz.currency, r.stockVal)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-bold">
          <span>Total Primary Qty: <span className="text-emerald-700 font-mono-num">{totalPrimaryQty.toFixed(2)}</span></span>
          <span>Total Secondary Qty: <span className="text-emerald-700 font-mono-num">{totalSecQty.toFixed(2)}</span></span>
          <span>Total Stock Value: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, totalStockValue)}</span></span>
        </div>
      </div>
    </div>
  );
};

/* 2. STOCK DETAILS */
export const StockDetailsPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const effectiveStart = ctx.datePreset === 'all' ? '' : ctx.startDate;
  const effectiveEnd = ctx.datePreset === 'all' ? todayStr() : ctx.endDate || todayStr();

  const stats = useMemo(
    () =>
      computeItemPeriodStats(
        biz,
        effectiveStart,
        effectiveEnd,
        firmFilter,
        firms,
        ctx.matchesGodown,
        'all',
        ctx.businessUnitFilter
      ),
    [biz, effectiveStart, effectiveEnd, firmFilter, firms, ctx]
  );

  const categories = useMemo(
    () => Array.from(new Set(stats.map((s) => s.categoryName))).sort(),
    [stats]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stats.filter((st) => {
      if (catFilter !== 'all' && st.categoryName !== catFilter) return false;
      if (q && !st.item.name.toLowerCase().includes(q) && !(st.item.code || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stats, catFilter, search]);

  const totals = filtered.reduce(
    (acc, r) => ({
      qtyIn: acc.qtyIn + r.purQty + r.saleRetQty,
      purAmt: acc.purAmt + r.purValue,
      qtyOut: acc.qtyOut + r.saleQty + r.purRetQty,
      saleAmt: acc.saleAmt + r.saleValue,
      closing: acc.closing + r.closingQty,
    }),
    { qtyIn: 0, purAmt: 0, qtyOut: 0, saleAmt: 0, closing: 0 }
  );

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Stock Details"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Stock_Details',
            ['Business Unit', 'Item Name', 'Barcode Number', 'Beginning Qty', 'Qty In', 'Purchase Amount', 'Qty Out', 'Sale Amount', 'Closing Qty'],
            filtered.map((r) => [
              r.businessUnit,
              r.item.name,
              r.item.code || '—',
              r.openingQty.toFixed(2),
              (r.purQty + r.saleRetQty).toFixed(2),
              r.purValue.toFixed(2),
              (r.saleQty + r.purRetQty).toFixed(2),
              r.saleValue.toFixed(2),
              r.closingQty.toFixed(2),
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
            <div className="relative flex-1 min-w-[160px] max-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by item name or barcode..."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          Stock &amp; Item Movement ({filtered.length})
        </div>
        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3">Item Name</th>
                <th className="py-2.5 px-3">Barcode Number</th>
                <th className="py-2.5 px-3 text-right">Beginning Quantity</th>
                <th className="py-2.5 px-3 text-right">Quantity In</th>
                <th className="py-2.5 px-3 text-right">Purchase Amount</th>
                <th className="py-2.5 px-3 text-right">Quantity Out</th>
                <th className="py-2.5 px-3 text-right">Sale Amount</th>
                <th className="py-2.5 px-3 text-right">Closing Quantity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => {
                const qIn = r.purQty + r.saleRetQty;
                const qOut = r.saleQty + r.purRetQty;
                return (
                  <tr key={r.item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                        {r.businessUnit}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{r.item.name}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-700 whitespace-nowrap">{r.item.code || '—'}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{r.openingQty.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-emerald-600 font-semibold">{qIn.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.purValue)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-rose-600 font-semibold">{qOut.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.saleValue)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold">{r.closingQty.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-5 text-xs font-bold">
          <span>Total Qty In: <span className="text-emerald-700 font-mono-num">{totals.qtyIn.toFixed(2)}</span></span>
          <span>Total Purchase Amount: <span className="font-mono-num">{formatCurrency(biz.currency, totals.purAmt)}</span></span>
          <span>Total Qty Out: <span className="text-rose-600 font-mono-num">{totals.qtyOut.toFixed(2)}</span></span>
          <span>Total Sale Amount: <span className="font-mono-num">{formatCurrency(biz.currency, totals.saleAmt)}</span></span>
          <span>Total Closing Qty: <span className="text-emerald-700 font-mono-num">{totals.closing.toFixed(2)}</span></span>
        </div>
      </div>
    </div>
  );
};

/* 3. ITEM SALES ANALYSIS */
export const ItemSalesAnalysisPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [subTab, setSubTab] = useState<'overview' | 'top' | 'low' | 'trends'>('overview');
  const [sortBy, setSortBy] = useState<'revenue' | 'qty' | 'invoices'>('revenue');
  const [chartMetric, setChartMetric] = useState<'revenue' | 'qty'>('revenue');

  const catalog = useMemo(
    () => getUnifiedCatalogItems(biz, firmFilter, firms, ctx.matchesGodown, ctx.businessUnitFilter),
    [biz, firmFilter, firms, ctx]
  );

  const categories = useMemo(
    () => Array.from(new Set(catalog.map((it) => it.categoryName))).sort(),
    [catalog]
  );

  const analysis = useMemo(() => {
    const q = search.trim().toLowerCase();
    const curStart = ctx.datePreset === 'all' ? '' : ctx.startDate;
    const curEnd = ctx.datePreset === 'all' ? todayStr() : ctx.endDate || todayStr();

    let prevStart = '';
    let prevEnd = '';
    if (curStart && curEnd) {
      const d1 = new Date(`${curStart}T00:00:00Z`);
      const d2 = new Date(`${curEnd}T00:00:00Z`);
      const days = Math.max(1, Math.round((d2.getTime() - d1.getTime()) / 86400000) + 1);
      const pe = new Date(d1.getTime() - 86400000);
      const ps = new Date(d1.getTime() - days * 86400000);
      prevEnd = pe.toISOString().slice(0, 10);
      prevStart = ps.toISOString().slice(0, 10);
    }

    const itemStats: Record<
      string,
      {
        id: string;
        name: string;
        businessUnit: BusinessModuleSource;
        category: string;
        qtySold: number;
        revenue: number;
        invSet: Set<string>;
      }
    > = {};

    for (const it of catalog) {
      if (catFilter !== 'all' && it.categoryName !== catFilter) continue;
      if (q && !it.name.toLowerCase().includes(q) && !(it.code || '').toLowerCase().includes(q)) continue;
      itemStats[it.id] = {
        id: it.id,
        name: it.name,
        businessUnit: it.businessUnit,
        category: it.categoryName,
        qtySold: 0,
        revenue: 0,
        invSet: new Set(),
      };
    }

    const byDate: Record<string, { date: string; sales: number; invoices: Set<string>; itemsSold: number }> = {};
    const byCat: Record<string, number> = {};
    const curInvIds = new Set<string>();
    let totalSales = 0;
    let totalItemsSold = 0;

    let prevSales = 0;
    const prevInvIds = new Set<string>();
    let prevItemsSold = 0;

    const recordSaleEvent = (
      txnId: string,
      date: string,
      itemId: string,
      name: string,
      businessUnit: BusinessModuleSource,
      categoryName: string,
      qty: number,
      rev: number
    ) => {
      if (!ctx.matchesBusinessUnit(businessUnit)) return;
      if (catFilter !== 'all' && categoryName !== catFilter) return;
      if (q && !name.toLowerCase().includes(q) && !businessUnit.toLowerCase().includes(q)) return;

      const isCur = ctx.matchesDate(date);
      const isPrev = prevStart && prevEnd ? date >= prevStart && date <= prevEnd : false;
      if (!isCur && !isPrev) return;

      if (isCur) {
        curInvIds.add(txnId);
        totalSales += rev;
        totalItemsSold += qty;
        byCat[categoryName] = (byCat[categoryName] || 0) + rev;
        if (!byDate[date]) byDate[date] = { date, sales: 0, invoices: new Set(), itemsSold: 0 };
        byDate[date].sales += rev;
        byDate[date].itemsSold += qty;
        byDate[date].invoices.add(txnId);

        if (!itemStats[itemId]) {
          itemStats[itemId] = {
            id: itemId,
            name,
            businessUnit,
            category: categoryName,
            qtySold: 0,
            revenue: 0,
            invSet: new Set(),
          };
        }
        itemStats[itemId].qtySold += qty;
        itemStats[itemId].revenue += rev;
        itemStats[itemId].invSet.add(txnId);
      } else if (isPrev) {
        prevInvIds.add(txnId);
        prevSales += rev;
        prevItemsSold += qty;
      }
    };

    // 1. Billed sale invoices
    for (const inv of biz.invoices) {
      if (inv.type !== 'sale' || inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown)) continue;

      for (const line of inv.lines) {
        const res = resolveInvoiceLineIdentity(inv, line, biz);
        recordSaleEvent(
          inv.id,
          inv.date,
          res.catalogId,
          res.name,
          res.businessUnit,
          res.categoryName,
          res.qty,
          res.total
        );
      }
    }

    // 2. Unbilled module sales (Restaurant, Pizza Shop, Printing Press, Travel Agency)
    const restById = new Map((biz.restaurantMenu || []).map((m) => [m.id, m]));
    for (const ro of biz.restaurantOrders || []) {
      if (ro.status === 'cancelled' || ro.linkedInvoiceId || (Number(ro.grandTotal) || 0) <= 0) continue;
      for (const oi of ro.items) {
        const menu = restById.get(oi.menuItemId);
        recordSaleEvent(
          `ro_${ro.id}`,
          ro.date,
          menu?.id || `rest_${oi.name.trim().toLowerCase()}`,
          menu?.name || oi.name,
          'Restaurant',
          menu?.category || 'Restaurant Menu',
          Number(oi.qty) || 0,
          (Number(oi.price) || 0) * (Number(oi.qty) || 0)
        );
      }
    }

    const pizzaById = new Map((biz.pizzaMenu || []).map((m) => [m.id, m]));
    for (const po of biz.pizzaOrders || []) {
      if (po.stage === 'cancelled' || po.linkedInvoiceId || (Number(po.grandTotal) || 0) <= 0) continue;
      for (const oi of po.items) {
        const menu = pizzaById.get(oi.menuItemId);
        recordSaleEvent(
          `po_${po.id}`,
          po.date,
          menu?.id || oi.menuItemId || `pizza_${oi.name.trim().toLowerCase()}`,
          menu?.name || oi.name,
          'Pizza Shop',
          menu?.category || oi.category || 'Pizza Menu',
          Number(oi.qty) || 0,
          (Number(oi.unitPrice) || 0) * (Number(oi.qty) || 0)
        );
      }
    }

    const printById = new Map((biz.printingServices || []).map((s) => [s.id, s]));
    for (const pj of biz.printingJobs || []) {
      if (pj.stage === 'cancelled' || pj.linkedInvoiceId || (Number(pj.grandTotal) || 0) <= 0) continue;
      const svc = pj.serviceId ? printById.get(pj.serviceId) : undefined;
      recordSaleEvent(
        `pj_${pj.id}`,
        pj.date,
        svc?.id || pj.serviceId || `print_item_${pj.serviceName.trim().toLowerCase()}`,
        svc?.name || pj.serviceName,
        'Printing Press',
        svc?.category || pj.category || 'Printing & Graphic',
        Number(pj.qty) || 1,
        Number(pj.grandTotal) || 0
      );
    }

    for (const tb of biz.travelBookings || []) {
      if (tb.status === 'Cancelled' || tb.linkedInvoiceId) continue;
      if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
      const pkgId = tb.booking?.packageId;
      const pkg = pkgId ? (biz.travelPackages || []).find((p) => p.id === pkgId) : undefined;
      const label = pkg?.packageName || tb.booking?.serviceCategory || 'Travel Service';
      recordSaleEvent(
        `tb_${tb.id}`,
        tb.date,
        pkg ? `travel_pkg_${pkg.id}` : `travel_srv_${label.trim().toLowerCase()}`,
        label,
        'Travel Agency',
        pkg ? 'Travel Package' : tb.booking?.serviceCategory || 'Travel Agency',
        1,
        Number(tb.totalAmount) || 0
      );
    }

    const pctChange = (cur: number, prev: number) => {
      if (prev <= 0) return cur > 0 ? 100 : 0;
      return ((cur - prev) / prev) * 100;
    };

    const curInvCount = curInvIds.size;
    const prevInvCount = prevInvIds.size;
    const avgOrder = curInvCount > 0 ? totalSales / curInvCount : 0;
    const prevAvgOrder = prevInvCount > 0 ? prevSales / prevInvCount : 0;

    const allItemRows = Object.values(itemStats).map((r) => ({
      ...r,
      avgPrice: r.qtySold > 0 ? r.revenue / r.qtySold : 0,
      invoices: r.invSet.size,
    }));

    const sellingRows = allItemRows
      .filter((r) => r.qtySold > 0)
      .sort((a, b) =>
        sortBy === 'qty' ? b.qtySold - a.qtySold : sortBy === 'invoices' ? b.invoices - a.invoices : b.revenue - a.revenue
      );

    const lowSellingRows = [...allItemRows].sort((a, b) => a.qtySold - b.qtySold || a.revenue - b.revenue);

    const trendRows = Object.values(byDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({ date: d.date, sales: d.sales, itemsSold: d.itemsSold, invoices: d.invoices.size }));

    const catEntries = Object.entries(byCat)
      .map(([name, val]) => ({ name, value: val }))
      .sort((a, b) => b.value - a.value);

    return {
      totalSales,
      prevSales,
      salesPct: pctChange(totalSales, prevSales),
      curInvCount,
      prevInvCount,
      invPct: pctChange(curInvCount, prevInvCount),
      avgOrder,
      prevAvgOrder,
      aovPct: pctChange(avgOrder, prevAvgOrder),
      totalItemsSold,
      prevItemsSold,
      itemsPct: pctChange(totalItemsSold, prevItemsSold),
      sellingRows,
      lowSellingRows,
      trendRows,
      catEntries,
    };
  }, [biz, ctx, catalog, firmFilter, firms, catFilter, search, sortBy]);

  const top10 = [...analysis.sellingRows]
    .sort((a, b) => (chartMetric === 'qty' ? b.qtySold - a.qtySold : b.revenue - a.revenue))
    .slice(0, 10);
  const maxBar = Math.max(1, ...top10.map((r) => (chartMetric === 'qty' ? r.qtySold : r.revenue)));
  const maxTrend = Math.max(1, ...analysis.trendRows.map((d) => d.sales));
  const palette = ['#059669', '#0d9488', '#f59e0b', '#16a34a', '#14b8a6', '#84cc16', '#047857', '#f97316'];

  const renderBadge = (val: number) => (
    <span className={`inline-block mt-1.5 px-2 py-0.5 rounded text-[10px] font-bold ${val >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}>
      {val >= 0 ? `+${val.toFixed(1)}%` : `${val.toFixed(1)}%`}
    </span>
  );

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Item & Sales Analysis"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Item_Sales_Analysis',
            ['Business Unit', 'Item', 'Category', 'Qty Sold', 'Avg Price', 'Revenue', 'Invoices / Orders'],
            analysis.sellingRows.map((r) => [
              r.businessUnit,
              r.name,
              r.category,
              r.qtySold.toFixed(2),
              r.avgPrice.toFixed(2),
              r.revenue.toFixed(2),
              r.invoices,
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
            <div className="relative flex-1 min-w-[150px] max-w-[210px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or code..."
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
          </>
        }
      />

      {/* Sub Tabs */}
      <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 sm:grid-cols-4 gap-1 text-xs">
        {([
          ['overview', 'Overview'],
          ['top', 'Top Selling Items'],
          ['low', 'Low Selling Tab'],
          ['trends', 'Sales Trends'],
        ] as const).map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`py-2 px-3 rounded-lg font-semibold cursor-pointer transition-colors ${
              subTab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {subTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-blue-50/40 border border-blue-200 rounded-xl p-4">
              <div className="text-xs text-slate-500 font-medium">Total Sales</div>
              <div className="text-lg font-bold text-blue-700 font-mono-num mt-1">{formatCurrency(biz.currency, analysis.totalSales)}</div>
              {renderBadge(analysis.salesPct)}
            </div>
            <div className="bg-emerald-50/40 border border-emerald-200 rounded-xl p-4">
              <div className="text-xs text-slate-500 font-medium">Total Bills / Orders</div>
              <div className="text-lg font-bold text-emerald-700 font-mono-num mt-1">{analysis.curInvCount}</div>
              {renderBadge(analysis.invPct)}
            </div>
            <div className="bg-amber-50/40 border border-amber-200 rounded-xl p-4">
              <div className="text-xs text-slate-500 font-medium">Average Order Value</div>
              <div className="text-lg font-bold text-amber-700 font-mono-num mt-1">{formatCurrency(biz.currency, analysis.avgOrder)}</div>
              {renderBadge(analysis.aovPct)}
            </div>
            <div className="bg-purple-50/40 border border-purple-200 rounded-xl p-4">
              <div className="text-xs text-slate-500 font-medium">Items / Qty Sold</div>
              <div className="text-lg font-bold text-purple-700 font-mono-num mt-1">{analysis.totalItemsSold.toFixed(0)}</div>
              {renderBadge(analysis.itemsPct)}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Sales Trend SVG Chart */}
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-bold text-slate-800 mb-3">Sales Trend</div>
              {analysis.trendRows.length === 0 ? (
                <div className="h-44 flex items-center justify-center text-xs text-slate-400">No sales trend data in range.</div>
              ) : (
                <svg viewBox="0 0 420 170" className="w-full h-44">
                  {[0, 0.25, 0.5, 0.75, 1].map((g) => (
                    <line key={g} x1="40" x2="405" y1={140 - g * 115} y2={140 - g * 115} stroke="#e2e8f0" strokeDasharray="3 3" />
                  ))}
                  <polyline
                    fill="none"
                    stroke="#059669"
                    strokeWidth="2.2"
                    points={analysis.trendRows
                      .map((d, i) => {
                        const x = analysis.trendRows.length === 1 ? 220 : 45 + (i / (analysis.trendRows.length - 1)) * 355;
                        const y = 140 - (d.sales / maxTrend) * 115;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                  {analysis.trendRows.map((d, i) => {
                    const x = analysis.trendRows.length === 1 ? 220 : 45 + (i / (analysis.trendRows.length - 1)) * 355;
                    const y = 140 - (d.sales / maxTrend) * 115;
                    return <circle key={d.date} cx={x} cy={y} r="3" fill="#ffffff" stroke="#059669" strokeWidth="1.8" />;
                  })}
                  <text x="45" y="158" fontSize="9" fill="#64748b">{analysis.trendRows[0]?.date}</text>
                  <text x="340" y="158" fontSize="9" fill="#64748b">{analysis.trendRows[analysis.trendRows.length - 1]?.date}</text>
                </svg>
              )}
            </div>

            {/* Sales by Category Breakdown */}
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-bold text-slate-800 mb-3">Sales by Category</div>
              {analysis.catEntries.length === 0 ? (
                <div className="h-44 flex items-center justify-center text-xs text-slate-400">No category sales in range.</div>
              ) : (
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                  {analysis.catEntries.slice(0, 8).map((c, idx) => {
                    const pct = analysis.totalSales > 0 ? (c.value / analysis.totalSales) * 100 : 0;
                    return (
                      <div key={c.name} className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-slate-700 truncate">{c.name}</span>
                          <span className="font-mono-num text-slate-600">{pct.toFixed(1)}% ({formatCurrency(biz.currency, c.value)})</span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: palette[idx % palette.length] }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Comparison by Periods */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Sales Comparison by Periods</div>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] text-slate-500">
                  <th className="py-2.5 px-4">Metric</th>
                  <th className="py-2.5 px-4">This Period</th>
                  <th className="py-2.5 px-4">Previous Period</th>
                  <th className="py-2.5 px-4">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2.5 px-4 font-semibold">Total Sales</td>
                  <td className="py-2.5 px-4 font-mono-num">{formatCurrency(biz.currency, analysis.totalSales)}</td>
                  <td className="py-2.5 px-4 font-mono-num text-slate-600">{formatCurrency(biz.currency, analysis.prevSales)}</td>
                  <td className="py-2.5 px-4">{renderBadge(analysis.salesPct)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-semibold">Number of Invoices / Orders</td>
                  <td className="py-2.5 px-4 font-mono-num">{analysis.curInvCount}</td>
                  <td className="py-2.5 px-4 font-mono-num text-slate-600">{analysis.prevInvCount}</td>
                  <td className="py-2.5 px-4">{renderBadge(analysis.invPct)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-semibold">Average Order Value</td>
                  <td className="py-2.5 px-4 font-mono-num">{formatCurrency(biz.currency, analysis.avgOrder)}</td>
                  <td className="py-2.5 px-4 font-mono-num text-slate-600">{formatCurrency(biz.currency, analysis.prevAvgOrder)}</td>
                  <td className="py-2.5 px-4">{renderBadge(analysis.aovPct)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-semibold">Items Sold</td>
                  <td className="py-2.5 px-4 font-mono-num">{analysis.totalItemsSold.toFixed(0)}</td>
                  <td className="py-2.5 px-4 font-mono-num text-slate-600">{analysis.prevItemsSold.toFixed(0)}</td>
                  <td className="py-2.5 px-4">{renderBadge(analysis.itemsPct)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Top 5 Selling Items */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-bold text-slate-800">
              <TrendingUp className="w-4 h-4 text-indigo-600" />
              <span>Top 5 Selling Items</span>
            </div>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] text-slate-500">
                  <th className="py-2.5 px-4">#</th>
                  <th className="py-2.5 px-4">Business Unit</th>
                  <th className="py-2.5 px-4">Item</th>
                  <th className="py-2.5 px-4 text-right">Quantity Sold</th>
                  <th className="py-2.5 px-4 text-right">Avg. Price ({biz.currency})</th>
                  <th className="py-2.5 px-4 text-right">Revenue ({biz.currency})</th>
                  <th className="py-2.5 px-4 text-right">Bills / Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysis.sellingRows.slice(0, 5).map((r, i) => (
                  <tr key={`${r.businessUnit}_${r.id}`} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 text-slate-500">{i + 1}</td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                        {r.businessUnit}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold">{r.name}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.qtySold.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.avgPrice)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.revenue)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.invoices}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Top 10 Bar Chart */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-800">Top 10 Items by {chartMetric === 'revenue' ? 'Revenue' : 'Quantity'}</span>
              <select
                value={chartMetric}
                onChange={(e) => setChartMetric(e.target.value as 'revenue' | 'qty')}
                className="px-2.5 py-1 border border-slate-200 rounded-lg text-xs"
              >
                <option value="revenue">Revenue</option>
                <option value="qty">Quantity Sold</option>
              </select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 items-end h-40 pt-4">
              {top10.map((r) => {
                const val = chartMetric === 'qty' ? r.qtySold : r.revenue;
                const hPct = Math.max(8, (val / maxBar) * 100);
                return (
                  <div key={`${r.businessUnit}_${r.id}`} className="flex flex-col items-center justify-end h-full">
                    <div className="text-[10px] font-mono-num text-slate-600 mb-1 truncate max-w-full">
                      {chartMetric === 'qty' ? r.qtySold.toFixed(0) : Math.round(r.revenue)}
                    </div>
                    <div className="w-full max-w-[42px] bg-indigo-500/80 rounded-t-md" style={{ height: `${hPct}%` }} title={`${r.name} (${r.businessUnit}): ${val}`} />
                    <div className="text-[10px] text-slate-600 mt-1.5 truncate w-full text-center" title={r.name}>{r.name}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {subTab === 'top' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">All Selling Items ({analysis.sellingRows.length})</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'revenue' | 'qty' | 'invoices')}
              className="px-2.5 py-1 border border-slate-200 rounded-lg text-xs"
            >
              <option value="revenue">Sort: Revenue</option>
              <option value="qty">Sort: Quantity</option>
              <option value="invoices">Sort: Bills / Orders</option>
            </select>
          </div>
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="py-2.5 px-4">Business Unit</th>
                  <th className="py-2.5 px-4">Item</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Qty Sold</th>
                  <th className="py-2.5 px-4 text-right">Avg. Price ({biz.currency})</th>
                  <th className="py-2.5 px-4 text-right">Revenue ({biz.currency})</th>
                  <th className="py-2.5 px-4 text-right">Bills</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysis.sellingRows.map((r) => (
                  <tr key={`${r.businessUnit}_${r.id}`} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                        {r.businessUnit}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold">{r.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.qtySold.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.avgPrice)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.revenue)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.invoices}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'low' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
            All Low Selling Items ({analysis.lowSellingRows.length})
          </div>
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="py-2.5 px-4">Business Unit</th>
                  <th className="py-2.5 px-4">Item</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Qty Sold</th>
                  <th className="py-2.5 px-4 text-right">Avg. Price ({biz.currency})</th>
                  <th className="py-2.5 px-4 text-right">Revenue ({biz.currency})</th>
                  <th className="py-2.5 px-4 text-right">Bills</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysis.lowSellingRows.map((r) => (
                  <tr key={`${r.businessUnit}_${r.id}`} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                        {r.businessUnit}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold">{r.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.qtySold.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.avgPrice)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.revenue)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.invoices}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'trends' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Daily Sales Trends</div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <tr>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4 text-right">Bills / Orders</th>
                  <th className="py-2.5 px-4 text-right">Items Sold</th>
                  <th className="py-2.5 px-4 text-right">Total Sales</th>
                  <th className="py-2.5 px-4 text-right">Avg Bill Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analysis.trendRows.map((d) => (
                  <tr key={d.date} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num">{d.date}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{d.invoices}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{d.itemsSold.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, d.sales)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, d.invoices > 0 ? d.sales / d.invoices : 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

/* 4. LOW STOCK ALERTS */
export const LowStockAlertPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'notice'>('all');
  const [sortBy, setSortBy] = useState<'severity' | 'stock' | 'name'>('severity');
  const [subTab, setSubTab] = useState<'alerts' | 'po'>('alerts');
  const [refreshTick, setRefreshTick] = useState(0);

  const catalog = useMemo(
    () =>
      getUnifiedCatalogItems(biz, firmFilter, firms, ctx.matchesGodown, ctx.businessUnitFilter).filter(
        (it) => it.isStockTracked
      ),
    [biz, firmFilter, firms, ctx]
  );

  const lastSupplierMap = useMemo(() => {
    const m = new Map<string, string>();
    const pur = biz.invoices
      .filter((i) => i.type === 'purchase' && i.status !== 'Cancelled')
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const inv of pur) {
      for (const l of inv.lines) {
        if (inv.partyName) m.set(l.itemId, inv.partyName);
      }
    }
    return m;
  }, [biz.invoices]);

  const categories = useMemo(
    () => Array.from(new Set(catalog.map((it) => it.categoryName))).sort(),
    [catalog]
  );

  const alerts = useMemo(() => {
    void refreshTick;
    const q = search.trim().toLowerCase();

    const list = catalog
      .filter((it) => {
        if (catFilter !== 'all' && it.categoryName !== catFilter) return false;
        if (q && !it.name.toLowerCase().includes(q) && !(it.code || '').toLowerCase().includes(q)) return false;

        const stock = Number(it.stock) || 0;
        const min = Number(it.minStock) || 0;
        return stock <= min || stock <= 0;
      })
      .map((it) => {
        const stock = Number(it.stock) || 0;
        const min = Number(it.minStock) || 0;
        const severity: 'critical' | 'warning' | 'notice' =
          stock <= 0 ? 'critical' : stock <= Math.max(1, min * 0.5) ? 'warning' : 'notice';
        const orderQty = Math.max(10, min * 2 - stock);
        return {
          item: it,
          category: it.categoryName,
          stock,
          min,
          severity,
          orderQty,
          supplier: it.supplierName || lastSupplierMap.get(it.id) || 'General Supplier',
        };
      })
      .filter((a) => (severityFilter === 'all' ? true : a.severity === severityFilter));

    const sevRank = { critical: 0, warning: 1, notice: 2 };
    list.sort((a, b) => {
      if (sortBy === 'stock') return a.stock - b.stock;
      if (sortBy === 'name') return a.item.name.localeCompare(b.item.name);
      return sevRank[a.severity] - sevRank[b.severity] || a.stock - b.stock;
    });
    return list;
  }, [catalog, catFilter, search, severityFilter, sortBy, lastSupplierMap, refreshTick]);

  const counts = {
    critical: alerts.filter((a) => a.severity === 'critical').length,
    warning: alerts.filter((a) => a.severity === 'warning').length,
    notice: alerts.filter((a) => a.severity === 'notice').length,
    total: alerts.length,
  };

  const catBreakdown = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of alerts) m[a.category] = (m[a.category] || 0) + 1;
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [alerts]);
  const maxCat = Math.max(1, ...catBreakdown.map((c) => c[1]));

  const poGroups = useMemo(() => {
    const g: Record<string, typeof alerts> = {};
    for (const a of alerts) {
      if (!g[a.supplier]) g[a.supplier] = [];
      g[a.supplier].push(a);
    }
    return Object.entries(g).sort((a, b) => a[0].localeCompare(b[0]));
  }, [alerts]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Low Stock Alerts"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        extraRight={
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Data</span>
          </button>
        }
        onExportXLSX={() =>
          downloadReportCSV(
            'Low_Stock_Alerts',
            ['Business Unit', 'Item', 'Category', 'Severity', 'Current Stock', 'Min Stock', 'Suggested Order Qty', 'Supplier'],
            alerts.map((a) => [a.item.businessUnit, a.item.name, a.category, a.severity, a.stock, a.min, a.orderQty, a.supplier])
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
            <div className="relative flex-1 min-w-[160px] max-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or code..."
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
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'all' | 'critical' | 'warning' | 'notice')}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Levels</option>
              <option value="critical">Critical (&lt;= 0)</option>
              <option value="warning">Warning (&lt;= 50% Min)</option>
              <option value="notice">Notice (&lt;= Min)</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'severity' | 'stock' | 'name')}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="severity">Severity (Highest First)</option>
              <option value="stock">Lowest Stock First</option>
              <option value="name">Item Name</option>
            </select>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-rose-50/40 border border-rose-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-600">Critical</div>
            <div className="text-xl font-bold text-rose-600 font-mono-num">{counts.critical}</div>
            <div className="text-[11px] text-slate-500">Need immediate action</div>
          </div>
          <AlertTriangle className="w-6 h-6 text-rose-500" />
        </div>
        <div className="bg-amber-50/40 border border-amber-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-600">Warning</div>
            <div className="text-xl font-bold text-amber-600 font-mono-num">{counts.warning}</div>
            <div className="text-[11px] text-slate-500">Reorder soon</div>
          </div>
          <Bell className="w-6 h-6 text-amber-500" />
        </div>
        <div className="bg-blue-50/40 border border-blue-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-600">Notice</div>
            <div className="text-xl font-bold text-blue-600 font-mono-num">{counts.notice}</div>
            <div className="text-[11px] text-slate-500">Monitor closely</div>
          </div>
          <Bell className="w-6 h-6 text-blue-500" />
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-600">Total Alerts</div>
            <div className="text-xl font-bold text-slate-900 font-mono-num">{counts.total}</div>
            <div className="text-[11px] text-slate-500">All low stock items</div>
          </div>
          <Package className="w-6 h-6 text-slate-500" />
        </div>
      </div>

      <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1 text-xs">
        <button
          type="button"
          onClick={() => setSubTab('alerts')}
          className={`py-2 px-3 rounded-lg font-semibold cursor-pointer ${subTab === 'alerts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
        >
          Low Stock Alerts
        </button>
        <button
          type="button"
          onClick={() => setSubTab('po')}
          className={`py-2 px-3 rounded-lg font-semibold cursor-pointer ${subTab === 'po' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
        >
          Purchase Order Suggestions
        </button>
      </div>

      {subTab === 'alerts' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-bold text-slate-800 mb-3">Alert Severity Distribution</div>
              <div className="space-y-2.5 text-xs">
                {[
                  ['Critical', counts.critical, 'bg-rose-500'],
                  ['Warning', counts.warning, 'bg-amber-500'],
                  ['Notice', counts.notice, 'bg-blue-500'],
                ].map(([lbl, cnt, cls]) => {
                  const pct = counts.total > 0 ? ((cnt as number) / counts.total) * 100 : 0;
                  return (
                    <div key={String(lbl)}>
                      <div className="flex justify-between mb-1">
                        <span>{lbl}</span>
                        <span className="font-mono-num font-semibold">{cnt} ({pct.toFixed(0)}%)</span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full ${cls}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-bold text-slate-800 mb-3">Low Stock by Category</div>
              <div className="space-y-2 text-xs">
                {catBreakdown.map(([cat, cnt]) => (
                  <div key={cat} className="flex items-center gap-2">
                    <span className="w-28 truncate text-slate-600">{cat}</span>
                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${(cnt / maxCat) * 100}%` }} />
                    </div>
                    <span className="w-8 text-right font-mono-num font-semibold">{cnt}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[460px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 px-4">Business Unit</th>
                    <th className="py-2.5 px-4">Item</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4 text-right">Current Stock</th>
                    <th className="py-2.5 px-4 text-right">Min. Stock</th>
                    <th className="py-2.5 px-4 text-right">Suggested Order</th>
                    <th className="py-2.5 px-4">Last Supplier</th>
                    <th className="py-2.5 px-4 text-center">Severity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {alerts.length === 0 ? (
                    <tr><td colSpan={8} className="py-10 text-center text-slate-400">No low stock items found for selected business unit.</td></tr>
                  ) : (
                    alerts.map((a) => (
                      <tr key={a.item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                            {a.item.businessUnit}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-semibold">{a.item.name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{a.category}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold text-rose-600">{a.stock.toFixed(2)}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num">{a.min.toFixed(2)}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-indigo-700">{a.orderQty.toFixed(2)} {a.item.unit}</td>
                        <td className="py-2.5 px-4 text-slate-600">{a.supplier}</td>
                        <td className="py-2.5 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
                            a.severity === 'critical' ? 'bg-rose-50 text-rose-700' : a.severity === 'warning' ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700'
                          }`}>
                            {a.severity}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {poGroups.map(([supplier, items]) => (
            <div key={supplier} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-bold text-slate-800 bg-slate-50/70">
                <ShoppingCart className="w-4 h-4 text-indigo-600" />
                <span>Suggested Order: {supplier}</span>
                <span className="ml-auto text-[11px] font-normal text-slate-500">{items.length} item(s)</span>
              </div>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b text-[11px] text-slate-500">
                    <th className="py-2 px-4">Business Unit</th>
                    <th className="py-2 px-4">Item</th>
                    <th className="py-2 px-4 text-right">Current Stock</th>
                    <th className="py-2 px-4 text-right">Min. Stock</th>
                    <th className="py-2 px-4 text-right">Order Quantity</th>
                    <th className="py-2 px-4 text-right">Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((a) => (
                    <tr key={a.item.id}>
                      <td className="py-2 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                          {a.item.businessUnit}
                        </span>
                      </td>
                      <td className="py-2 px-4 font-semibold">{a.item.name}</td>
                      <td className="py-2 px-4 text-right font-mono-num">{a.stock.toFixed(2)}</td>
                      <td className="py-2 px-4 text-right font-mono-num">{a.min.toFixed(2)}</td>
                      <td className="py-2 px-4 text-right font-mono-num font-bold text-slate-900">{a.orderQty.toFixed(2)}</td>
                      <td className="py-2 px-4 text-right text-slate-500">{a.item.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* 5. STOCK SUMMARY BY ITEM CATEGORY (WITH DATE-WISE CLOSING STOCK) */
export const StockSummaryByCategoryPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [stockMode, setStockMode] = useState<StockFilterMode>('all');
  const [asOnDate, setAsOnDate] = useState<string>(todayStr());
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});

  const catalog = useMemo(
    () => getUnifiedCatalogItems(biz, firmFilter, firms, ctx.matchesGodown, ctx.businessUnitFilter),
    [biz, firmFilter, firms, ctx]
  );

  const grouped = useMemo(() => {
    const closingMap = getStockAsOnDateMap(
      biz,
      asOnDate,
      firmFilter,
      firms,
      ctx.matchesGodown,
      ctx.businessUnitFilter
    );
    const q = search.trim().toLowerCase();

    const groups: Record<
      string,
      {
        key: string;
        businessUnit: BusinessModuleSource;
        category: string;
        qty: number;
        value: number;
        items: { id: string; name: string; code: string; unit: string; qty: number; buyPrice: number; value: number }[];
      }
    > = {};

    for (const it of catalog) {
      if (ctx.businessUnitFilter === 'all' && !it.isStockTracked) continue;
      const qty = it.isStockTracked ? (closingMap.get(it.id) ?? (Number(it.stock) || 0)) : 0;
      if (!it.isStockTracked && stockMode !== 'all') continue;
      if (!matchesStockFilter(qty, Number(it.minStock) || 0, stockMode)) continue;

      if (
        q &&
        !it.categoryName.toLowerCase().includes(q) &&
        !it.name.toLowerCase().includes(q) &&
        !(it.code || '').toLowerCase().includes(q)
      ) {
        continue;
      }

      const val = qty * (Number(it.buyPrice) || 0);
      const gk = `${it.businessUnit}__${it.categoryName}`;
      if (!groups[gk]) {
        groups[gk] = {
          key: gk,
          businessUnit: it.businessUnit,
          category: it.categoryName,
          qty: 0,
          value: 0,
          items: [],
        };
      }
      groups[gk].qty += qty;
      groups[gk].value += val;
      groups[gk].items.push({
        id: it.id,
        name: it.name,
        code: it.code || '',
        unit: it.unit,
        qty,
        buyPrice: Number(it.buyPrice) || 0,
        value: val,
      });
    }

    return Object.values(groups).sort(
      (a, b) => a.businessUnit.localeCompare(b.businessUnit) || a.category.localeCompare(b.category)
    );
  }, [catalog, biz, asOnDate, firmFilter, firms, ctx, search, stockMode]);

  const totalValue = grouped.reduce((s, g) => s + g.value, 0);
  const totalQty = grouped.reduce((s, g) => s + g.qty, 0);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Stock Summary By Item Category"
        badge={`${ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter} • Closing As On: ${asOnDate}`}
        onExportXLSX={() =>
          downloadReportCSV(
            'Stock_Summary_By_Category',
            ['Business Unit', 'Category', 'Item Name', 'Barcode Number', 'Unit', 'Closing Stock Qty', 'Stock Value'],
            grouped.flatMap((g) =>
              g.items.map((it) => [
                g.businessUnit,
                g.category,
                it.name,
                it.code || '—',
                it.unit,
                it.qty.toFixed(2),
                it.value.toFixed(2),
              ])
            )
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
            <div className="relative flex-1 min-w-[160px] max-w-[230px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by category, item or barcode..."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <select
              value={stockMode}
              onChange={(e) => setStockMode(e.target.value as StockFilterMode)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Stocks</option>
              <option value="available">Available Stock (&gt; 0)</option>
              <option value="zero">Zero Stock (= 0)</option>
              <option value="negative">Negative Stock (&lt; 0)</option>
              <option value="low">Low Stock</option>
            </select>
            <div className="flex items-center gap-1.5 bg-indigo-50/70 border border-indigo-200 rounded-lg px-2.5 py-1">
              <span className="text-[11px] font-semibold text-indigo-700 whitespace-nowrap">Closing Date:</span>
              <input
                type="date"
                value={asOnDate}
                onChange={(e) => setAsOnDate(e.target.value || todayStr())}
                className="bg-transparent text-xs font-mono-num font-semibold text-indigo-900 focus:outline-none"
                title="Date-wise closing stock balance after bills on this date"
              />
            </div>
          </>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800">Stock Summary ({grouped.length} Categories)</span>
          <span className="text-[11px] text-slate-500">As on {asOnDate} (after last bill of day)</span>
        </div>

        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500">
              <tr>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4">Category / Item Name</th>
                <th className="py-2.5 px-4">Barcode Number</th>
                <th className="py-2.5 px-4 text-right">Closing Stock Qty</th>
                <th className="py-2.5 px-4 text-right">Stock Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {grouped.map((g) => {
                const isOpen = !!expandedCats[g.key];
                return (
                  <React.Fragment key={g.key}>
                    <tr
                      onClick={() => setExpandedCats((p) => ({ ...p, [g.key]: !p[g.key] }))}
                      className="hover:bg-slate-50 cursor-pointer font-semibold"
                    >
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                          {g.businessUnit}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 flex items-center gap-2">
                        {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-slate-500" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-500" />}
                        <span className="text-slate-900">{g.category}</span>
                        <span className="px-2 py-0.5 text-[10px] rounded bg-indigo-50 text-indigo-700 font-semibold">
                          {g.items.length} items
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-400">—</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{g.qty.toFixed(0)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, g.value)}</td>
                    </tr>
                    {isOpen &&
                      g.items.map((it) => (
                        <tr key={it.id} className="bg-slate-50/50 text-slate-600">
                          <td className="py-2 px-4" />
                          <td className="py-2 pl-10 pr-4">{it.name} <span className="text-[10px] text-slate-400">({it.unit})</span></td>
                          <td className="py-2 px-4 font-mono-num text-slate-700 whitespace-nowrap">{it.code || '—'}</td>
                          <td className="py-2 px-4 text-right font-mono-num">{it.qty.toFixed(2)}</td>
                          <td className="py-2 px-4 text-right font-mono-num">{formatCurrency(biz.currency, it.value)}</td>
                        </tr>
                      ))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-6 text-xs font-bold">
          <span>Total Closing Qty: <span className="font-mono-num text-emerald-700">{totalQty.toFixed(2)}</span></span>
          <span>Total Stock Value: <span className="font-mono-num text-indigo-700">{formatCurrency(biz.currency, totalValue)}</span></span>
        </div>
      </div>
    </div>
  );
};

/* 6. SALE / PURCHASE REPORT BY ITEM CATEGORY */
export const SalePurchaseByCategoryPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');

  const effectiveStart = ctx.datePreset === 'all' ? '' : ctx.startDate;
  const effectiveEnd = ctx.datePreset === 'all' ? todayStr() : ctx.endDate || todayStr();

  const catRows = useMemo(() => {
    const itemStats = computeItemPeriodStats(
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
      { key: string; businessUnit: BusinessModuleSource; category: string; saleQty: number; saleAmt: number; purQty: number; purAmt: number }
    > = {};

    for (const st of itemStats) {
      const gk = `${st.businessUnit}__${st.categoryName}`;
      if (!map[gk]) {
        map[gk] = {
          key: gk,
          businessUnit: st.businessUnit,
          category: st.categoryName,
          saleQty: 0,
          saleAmt: 0,
          purQty: 0,
          purAmt: 0,
        };
      }
      map[gk].saleQty += st.saleQty;
      map[gk].saleAmt += st.saleValue;
      map[gk].purQty += st.purQty;
      map[gk].purAmt += st.purValue;
    }

    const q = search.trim().toLowerCase();
    return Object.values(map)
      .filter((r) => (!q ? true : r.category.toLowerCase().includes(q) || r.businessUnit.toLowerCase().includes(q)))
      .sort((a, b) => a.businessUnit.localeCompare(b.businessUnit) || a.category.localeCompare(b.category));
  }, [biz, effectiveStart, effectiveEnd, firmFilter, firms, ctx, search]);

  const totals = catRows.reduce(
    (a, r) => ({
      saleQty: a.saleQty + r.saleQty,
      saleAmt: a.saleAmt + r.saleAmt,
      purQty: a.purQty + r.purQty,
      purAmt: a.purAmt + r.purAmt,
    }),
    { saleQty: 0, saleAmt: 0, purQty: 0, purAmt: 0 }
  );

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Sale Purchase By Item Category"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Sale_Purchase_By_Category',
            ['Business Unit', 'Category Name', 'Sale Quantity', 'Total Sale Amount', 'Purchase Quantity', 'Total Purchase Amount'],
            catRows.map((r) => [r.businessUnit, r.category, r.saleQty.toFixed(2), r.saleAmt.toFixed(2), r.purQty.toFixed(2), r.purAmt.toFixed(2)])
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
          <div className="relative flex-1 min-w-[160px] max-w-[230px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by category name..."
              className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
          </div>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Report Data</div>
        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4">Category Name</th>
                <th className="py-2.5 px-4 text-right">Sale Quantity</th>
                <th className="py-2.5 px-4 text-right">Total Sale Amount</th>
                <th className="py-2.5 px-4 text-right">Purchase Quantity</th>
                <th className="py-2.5 px-4 text-right">Total Purchase Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {catRows.map((r) => (
                <tr key={r.key} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4">
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                      {r.businessUnit}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{r.category}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num">{r.saleQty.toFixed(2)}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">{formatCurrency(biz.currency, r.saleAmt)}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num">{r.purQty.toFixed(2)}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-blue-700 font-semibold">{formatCurrency(biz.currency, r.purAmt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-bold">
          <span>Sale Quantity: <span className="text-emerald-700 font-mono-num">{totals.saleQty.toFixed(2)}</span></span>
          <span>Total Sale Amount: <span className="text-emerald-700 font-mono-num">{formatCurrency(biz.currency, totals.saleAmt)}</span></span>
          <span>Purchase Quantity: <span className="text-rose-600 font-mono-num">{totals.purQty.toFixed(2)}</span></span>
          <span>Total Purchase Amount: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, totals.purAmt)}</span></span>
        </div>
      </div>
    </div>
  );
};
