import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Pizza,
  Plane,
  Printer,
  Stethoscope,
  UtensilsCrossed,
} from 'lucide-react';
import { formatCurrency, matchesFirmFilter, todayStr } from '../../data/store';
import { getDaysUntilExpiry, getPharmacyConfig } from '../../data/pharmacyDefaults';
import {
  convertTravelCurrency,
  DEFAULT_TRAVEL_RATES_PER_USD,
} from '../TravelPackageModal';
import {
  computeAllModulesBreakdown,
  computePharmacyStockValuation,
  computeRestaurantKitchenStockValuation,
  downloadReportCSV,
  getExpenseBusinessSource,
  getInvoiceBusinessSource,
  getInvoiceReceivedAmount,
  KpiTile,
  ReportFilterShell,
  ReportHeaderBar,
  SharedReportContext,
} from './reportUtils';

/* =========================================================================
   1. ALL BUSINESS MODULE SUMMARY & PROFIT/LOSS OVERVIEW
   ========================================================================= */
export const AllBusinessSummaryPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;

  const breakdown = useMemo(() => computeAllModulesBreakdown(ctx), [ctx]);
  const visibleRows = useMemo(
    () => breakdown.rows.filter((r) => ctx.matchesBusinessUnit(r.source)),
    [breakdown.rows, ctx]
  );

  const visibleSummary = useMemo(() => {
    const billedSales = visibleRows.reduce((s, r) => s + r.billedSales, 0);
    const unbilledSales = visibleRows.reduce((s, r) => s + r.unbilledSales, 0);
    const combinedRevenue = billedSales + unbilledSales;
    const directCost = visibleRows.reduce((s, r) => s + r.directCost, 0);
    const grossProfit = combinedRevenue - directCost;
    const received = visibleRows.reduce((s, r) => s + r.receivedAmount, 0);
    const txns = visibleRows.reduce((s, r) => s + r.txnCount, 0);
    return { billedSales, unbilledSales, combinedRevenue, directCost, grossProfit, received, txns };
  }, [visibleRows]);

  const pharmacyStock = useMemo(() => computePharmacyStockValuation(biz), [biz]);
  const restaurantStock = useMemo(() => computeRestaurantKitchenStockValuation(biz), [biz]);
  const generalStock = useMemo(
    () =>
      biz.items
        .filter((it) => it.type === 'product')
        .reduce((s, it) => s + (Number(it.stock) || 0) * (Number(it.buyPrice) || 0), 0),
    [biz.items]
  );
  const scopedStockValue =
    ctx.businessUnitFilter === 'all'
      ? generalStock + pharmacyStock.costValue
      : ctx.businessUnitFilter === 'Product Sale'
        ? Math.max(0, generalStock - restaurantStock.costValue)
        : ctx.businessUnitFilter === 'Pharmacy'
          ? pharmacyStock.costValue
          : ctx.businessUnitFilter === 'Restaurant'
            ? restaurantStock.costValue
            : 0;

  const periodExpenses = useMemo(
    () =>
      biz.expenses
        .filter(
          (e) =>
            matchesFirmFilter(e, firmFilter, firms) &&
            ctx.matchesGodown(e.godown) &&
            ctx.matchesDate(e.date) &&
            ctx.matchesBusinessUnit(getExpenseBusinessSource(e))
        )
        .reduce((s, e) => s + (Number(e.amount) || 0), 0),
    [biz.expenses, firmFilter, firms, ctx]
  );

  const netBusinessProfit = visibleSummary.grossProfit - periodExpenses;

  const handleExport = () => {
    downloadReportCSV(
      'All_Business_Module_Summary',
      [
        'Business Unit',
        'Orders / Bills',
        'Billed Sales',
        'Unbilled Active',
        'Total Revenue',
        'Received',
        'Direct Cost (COGS)',
        'Gross Profit',
        'Margin %',
      ],
      visibleRows.map((r) => [
        r.source,
        r.txnCount,
        r.billedSales.toFixed(2),
        r.unbilledSales.toFixed(2),
        r.totalRevenue.toFixed(2),
        r.receivedAmount.toFixed(2),
        r.directCost.toFixed(2),
        r.grossProfit.toFixed(2),
        `${r.marginPct.toFixed(1)}%`,
      ])
    );
  };

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="All Business Units — Sales & Profit Summary"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={handleExport}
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
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiTile
          label="Combined Revenue"
          value={formatCurrency(biz.currency, visibleSummary.combinedRevenue)}
          tone="indigo"
          sub={`Billed: ${formatCurrency(biz.currency, visibleSummary.billedSales)}`}
        />
        <KpiTile
          label="Unbilled Orders"
          value={formatCurrency(biz.currency, visibleSummary.unbilledSales)}
          tone="amber"
          sub="Open / Direct Bookings"
        />
        <KpiTile
          label="Direct Cost (COGS)"
          value={formatCurrency(biz.currency, visibleSummary.directCost)}
          tone="rose"
        />
        <KpiTile
          label="Gross Profit"
          value={formatCurrency(biz.currency, visibleSummary.grossProfit)}
          tone={visibleSummary.grossProfit >= 0 ? 'emerald' : 'rose'}
        />
        <KpiTile
          label="Operating Expenses"
          value={formatCurrency(biz.currency, periodExpenses)}
          tone="amber"
        />
        <KpiTile
          label="Net Profit"
          value={formatCurrency(biz.currency, netBusinessProfit)}
          tone={netBusinessProfit >= 0 ? 'emerald' : 'rose'}
          sub={`Stock: ${formatCurrency(biz.currency, scopedStockValue)}`}
        />
      </div>

      {/* Business Units Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="text-xs font-bold text-slate-900">
            Department / Business-Wise Revenue, Cost &amp; Profit &amp; Loss
          </div>
          {ctx.onNavigateTab && (
            <button
              type="button"
              onClick={() => ctx.onNavigateTab?.('pnl')}
              className="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Open Full Profit &amp; Loss Statement</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3 text-right">Bills / Orders</th>
                <th className="py-2.5 px-3 text-right">Billed Sales</th>
                <th className="py-2.5 px-3 text-right">Unbilled Active</th>
                <th className="py-2.5 px-3 text-right">Total Revenue</th>
                <th className="py-2.5 px-3 text-right">Received</th>
                <th className="py-2.5 px-3 text-right">Direct Cost</th>
                <th className="py-2.5 px-3 text-right">Gross Profit</th>
                <th className="py-2.5 px-3 text-right">Margin %</th>
                <th className="py-2.5 px-3 text-right">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.map((r) => (
                <tr key={r.source} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-bold text-slate-900">{r.source}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                    {r.txnCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">
                    {formatCurrency(biz.currency, r.billedSales)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-amber-700">
                    {r.unbilledSales > 0 ? formatCurrency(biz.currency, r.unbilledSales) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                    {formatCurrency(biz.currency, r.totalRevenue)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">
                    {formatCurrency(biz.currency, r.receivedAmount)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-rose-600">
                    {formatCurrency(biz.currency, r.directCost)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                      r.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatCurrency(biz.currency, r.grossProfit)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                    {r.marginPct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {ctx.onNavigateTab && r.reportTab && (
                      <button
                        type="button"
                        onClick={() => ctx.onNavigateTab?.(r.reportTab!)}
                        className="text-indigo-600 hover:underline font-semibold cursor-pointer"
                      >
                        View
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold">
                <td className="py-2.5 px-3 text-slate-900">
                  {ctx.businessUnitFilter === 'all' ? 'Total All Units' : `Total (${ctx.businessUnitFilter})`}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-num">{visibleSummary.txns}</td>
                <td className="py-2.5 px-3 text-right font-mono-num">
                  {formatCurrency(biz.currency, visibleSummary.billedSales)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-num text-amber-800">
                  {formatCurrency(biz.currency, visibleSummary.unbilledSales)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-num">
                  {formatCurrency(biz.currency, visibleSummary.combinedRevenue)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-num text-emerald-800">
                  {formatCurrency(biz.currency, visibleSummary.received)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-num text-rose-700">
                  {formatCurrency(biz.currency, visibleSummary.directCost)}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-mono-num ${
                    visibleSummary.grossProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
                  }`}
                >
                  {formatCurrency(biz.currency, visibleSummary.grossProfit)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-num">
                  {visibleSummary.combinedRevenue > 0
                    ? `${((visibleSummary.grossProfit / visibleSummary.combinedRevenue) * 100).toFixed(1)}%`
                    : '0.0%'}
                </td>
                <td className="py-2.5 px-3" />
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Inventory Valuation Snapshot across Retail & Pharmacy */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <Building2 className="w-4 h-4 text-emerald-700" />
            <span>Closing Stock Valuation (Included in P&amp;L)</span>
          </div>
          <div className="flex justify-between text-xs py-1.5 border-b border-slate-100">
            <span className="text-slate-600">General Store / Retail Inventory ({biz.items.length} items)</span>
            <span className="font-mono-num font-bold text-slate-900">
              {formatCurrency(biz.currency, generalStock)}
            </span>
          </div>
          <div className="flex justify-between text-xs py-1.5 border-b border-slate-100">
            <span className="text-slate-600">
              Pharmacy Batch Inventory ({pharmacyStock.totalUnits} loose units)
            </span>
            <span className="font-mono-num font-bold text-emerald-700">
              {formatCurrency(biz.currency, pharmacyStock.costValue)}
            </span>
          </div>
          <div className="flex justify-between text-xs pt-1 font-bold">
            <span className="text-slate-900">Total Closing Stock Cost</span>
            <span className="font-mono-num text-indigo-700">
              {formatCurrency(biz.currency, generalStock + pharmacyStock.costValue)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="text-xs font-bold text-slate-900">Net Profit Reconciliation</div>
          <div className="flex justify-between text-xs py-1 border-b border-slate-100">
            <span className="text-slate-600">Gross Profit Across All Business Units</span>
            <span className="font-mono-num font-semibold text-emerald-700">
              {formatCurrency(biz.currency, breakdown.totalGrossProfit)}
            </span>
          </div>
          <div className="flex justify-between text-xs py-1 border-b border-slate-100">
            <span className="text-slate-600">Less: Business Expenses (Rent, Salaries, Bills)</span>
            <span className="font-mono-num font-semibold text-rose-600">
              -{formatCurrency(biz.currency, periodExpenses)}
            </span>
          </div>
          <div className="flex justify-between text-xs pt-1 font-bold">
            <span className="text-slate-900">Estimated Net Profit</span>
            <span
              className={`font-mono-num ${
                netBusinessProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatCurrency(biz.currency, netBusinessProfit)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   2. TRAVEL AGENCY REPORT
   ========================================================================= */
export const TravelAgencyReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const rows = useMemo(() => {
    const list: {
      id: string;
      refNo: string;
      date: string;
      customer: string;
      category: string;
      sector: string;
      pnr: string;
      status: string;
      linkedInvNo: string;
      sale: number;
      cost: number;
      profit: number;
      received: number;
      supplierPaid: number;
    }[] = [];

    const seenInvIds = new Set<string>();
    for (const tb of biz.travelBookings || []) {
      if (tb.linkedInvoiceId) seenInvIds.add(tb.linkedInvoiceId);
      if (tb.status === 'Cancelled') continue;
      if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
      if (!ctx.matchesDate(tb.date)) continue;
      const b = tb.booking;
      const cat = b.serviceCategory || 'Travel Package';
      if (catFilter !== 'all' && cat !== catFilter) continue;
      if (statusFilter !== 'all' && tb.status !== statusFilter) continue;
      const linkedInv = tb.linkedInvoiceId
        ? biz.invoices.find((i) => i.id === tb.linkedInvoiceId)
        : undefined;
      const sale = linkedInv ? linkedInv.grandTotal : Number(tb.totalAmount) || 0;
      const cost = Number(tb.costAmount) || 0;
      const received = linkedInv ? getInvoiceReceivedAmount(linkedInv) : Number(tb.paidAmount) || 0;
      const sectorLabel =
        b.flightSector ||
        b.busRoute ||
        (b.origin && b.destination ? `${b.origin}-${b.destination}` : b.destination || '—');
      list.push({
        id: tb.id,
        refNo: tb.bookingNo,
        date: tb.date,
        customer: tb.partyName,
        category: cat,
        sector: sectorLabel,
        pnr: b.pnrCode || b.ticketNumber || '—',
        status: tb.status,
        linkedInvNo: tb.linkedInvNo || linkedInv?.invNo || 'Direct Booking',
        sale,
        cost,
        profit: sale - cost,
        received,
        supplierPaid: Number(tb.supplierPaidAmount) || 0,
      });
    }

    for (const inv of biz.invoices) {
      if (inv.type !== 'sale' || inv.status === 'Cancelled' || !inv.travelBooking) continue;
      if (seenInvIds.has(inv.id)) continue;
      if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesDate(inv.date)) continue;
      const b = inv.travelBooking;
      const cat = b.serviceCategory || 'Travel Package';
      if (catFilter !== 'all' && cat !== catFilter) continue;
      const matchedVisa = (biz.travelVisaApplications || []).find(
        (va) => va.linkedInvoiceId === inv.id
      );
      const matchedPortalTxn = (biz.travelPortalTxns || []).find(
        (pt) =>
          (pt.kind === 'ticket_issue' || pt.kind === 'ticket_change') &&
          ((b.pnrCode && pt.pnrCode === b.pnrCode) ||
            (b.ticketNumber && pt.ticketNumber === b.ticketNumber))
      );
      const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
      const cost = matchedVisa
        ? convertTravelCurrency(
            matchedVisa.totalCost || 0,
            matchedVisa.currency || biz.currency,
            biz.currency,
            rates
          )
        : matchedPortalTxn
          ? Number(matchedPortalTxn.netCostAfterCommission ?? matchedPortalTxn.amount ?? 0) || 0
          : 0;
      const sectorLabel = matchedVisa
        ? `${matchedVisa.paxNationality} → ${matchedVisa.destinationCountry}`
        : b.flightSector ||
          b.busRoute ||
          (b.origin && b.destination ? `${b.origin}-${b.destination}` : b.destination || '—');
      list.push({
        id: inv.id,
        refNo: matchedVisa ? matchedVisa.applicationNo : inv.invNo,
        date: inv.date,
        customer: inv.partyName,
        category: cat,
        sector: sectorLabel,
        pnr: matchedVisa ? matchedVisa.passportNo || 'VISA' : b.pnrCode || b.ticketNumber || '—',
        status: inv.status || 'Paid',
        linkedInvNo: inv.invNo,
        sale: inv.grandTotal,
        cost,
        profit: inv.grandTotal - cost,
        received: getInvoiceReceivedAmount(inv),
        supplierPaid: matchedVisa
          ? convertTravelCurrency(
              matchedVisa.supplierPaidAmount || 0,
              matchedVisa.currency || biz.currency,
              biz.currency,
              rates
            )
          : 0,
      });
    }

    const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
    for (const va of biz.travelVisaApplications || []) {
      if (va.linkedInvoiceId && biz.invoices.some((i) => i.id === va.linkedInvoiceId && i.status !== 'Cancelled')) {
        continue;
      }
      if (va.applicationStatus === 'Rejected') continue;
      if (!matchesFirmFilter(va, firmFilter, firms)) continue;
      if (!ctx.matchesDate(va.date)) continue;
      if (catFilter !== 'all' && catFilter !== 'Visa Consultancy' && catFilter !== 'Visa') continue;
      const sale = convertTravelCurrency(va.salePrice || 0, va.currency || biz.currency, biz.currency, rates);
      const cost = convertTravelCurrency(va.totalCost || 0, va.currency || biz.currency, biz.currency, rates);
      const received = convertTravelCurrency(va.paidAmount || 0, va.currency || biz.currency, biz.currency, rates);
      const supPaid = convertTravelCurrency(va.supplierPaidAmount || 0, va.currency || biz.currency, biz.currency, rates);
      list.push({
        id: va.id,
        refNo: va.applicationNo,
        date: va.date,
        customer: `${va.paxName} (${va.paxNationality})`,
        category: 'Visa Consultancy',
        sector: `${va.paxNationality} → ${va.destinationCountry}`,
        pnr: va.passportNo || va.visaNumber || '—',
        status: va.applicationStatus,
        linkedInvNo: va.linkedInvNo || 'Direct Visa File',
        sale,
        cost,
        profit: sale - cost,
        received,
        supplierPaid: supPaid,
      });
    }

    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [biz, firmFilter, firms, ctx, catFilter, statusFilter]);

  const totals = useMemo(() => {
    const sale = rows.reduce((s, r) => s + r.sale, 0);
    const cost = rows.reduce((s, r) => s + r.cost, 0);
    const received = rows.reduce((s, r) => s + r.received, 0);
    const supplierPaid = rows.reduce((s, r) => s + r.supplierPaid, 0);
    return {
      count: rows.length,
      sale,
      cost,
      profit: sale - cost,
      receivable: Math.max(0, sale - received),
      supplierPayable: Math.max(0, cost - supplierPaid),
    };
  }, [rows]);

  const portals = biz.travelAirlinePortals || [];

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Travel Agency — Sales, Cost & Profit Report"
        badge="Travel"
        onExportXLSX={() =>
          downloadReportCSV(
            'Travel_Agency_Report',
            ['Ref #', 'Date', 'Customer', 'Category', 'Sector', 'PNR/Ticket', 'Invoice', 'Sale', 'Cost', 'Profit', 'Received', 'Status'],
            rows.map((r) => [
              r.refNo,
              r.date,
              r.customer,
              r.category,
              r.sector,
              r.pnr,
              r.linkedInvNo,
              r.sale.toFixed(2),
              r.cost.toFixed(2),
              r.profit.toFixed(2),
              r.received.toFixed(2),
              r.status,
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
          <div className="flex flex-wrap gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="all">All Services</option>
              <option value="Airline Ticket">Airline Ticket</option>
              <option value="Travel Package">Travel Package</option>
              <option value="Visa Consultancy">Visa Consultancy</option>
              <option value="Visa">Visa</option>
              <option value="Hotel">Hotel</option>
              <option value="Transport">Transport</option>
              <option value="Other">Other</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="all">All Status</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Ticketed">Ticketed</option>
              <option value="Pending">Pending</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiTile label="Bookings" value={totals.count} />
        <KpiTile label="Travel Revenue" value={formatCurrency(biz.currency, totals.sale)} tone="indigo" />
        <KpiTile label="Ticket / Supplier Cost" value={formatCurrency(biz.currency, totals.cost)} tone="rose" />
        <KpiTile label="Travel Net Margin" value={formatCurrency(biz.currency, totals.profit)} tone={totals.profit >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Customer Receivable" value={formatCurrency(biz.currency, totals.receivable)} tone="amber" />
        <KpiTile label="Supplier Payable" value={formatCurrency(biz.currency, totals.supplierPayable)} tone="blue" />
      </div>

      {portals.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 mb-2.5">
            <Plane className="w-4 h-4 text-emerald-700" />
            <span>Airline Portal Balances ({portals.length})</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {portals.map((pt) => (
              <div key={pt.id} className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/60">
                <div className="text-xs font-bold text-slate-800 truncate">{pt.portalName}</div>
                <div className="text-sm font-bold font-mono-num text-emerald-700 mt-0.5">
                  {formatCurrency(pt.currency, pt.balance)}
                </div>
                <div className="text-[10px] text-slate-500">
                  Comm:{' '}
                  {pt.commissionType === 'percent'
                    ? `${pt.commissionValue || 0}%`
                    : pt.commissionType === 'fixed'
                      ? formatCurrency(pt.currency, pt.commissionValue || 0)
                      : '0%'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          Travel Bookings &amp; Tickets ({rows.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Booking #</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Customer / PAX</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Sector</th>
                <th className="py-2.5 px-3">PNR</th>
                <th className="py-2.5 px-3">Invoice</th>
                <th className="py-2.5 px-3 text-right">Sale</th>
                <th className="py-2.5 px-3 text-right">Cost</th>
                <th className="py-2.5 px-3 text-right">Profit</th>
                <th className="py-2.5 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400">
                    No travel bookings found for selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{r.refNo}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.date}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{r.customer}</td>
                    <td className="py-2.5 px-3 text-slate-600">{r.category}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.sector}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.pnr}</td>
                    <td className="py-2.5 px-3 font-mono-num text-indigo-700">{r.linkedInvNo}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                      {formatCurrency(biz.currency, r.sale)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-rose-600">
                      {formatCurrency(biz.currency, r.cost)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                        r.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatCurrency(biz.currency, r.profit)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        {r.status}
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
  );
};

/* =========================================================================
   3. RESTAURANT REPORT
   ========================================================================= */
export const RestaurantReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [orderTypeFilter, setOrderTypeFilter] = useState('all');

  const orders = useMemo(
    () =>
      (biz.restaurantOrders || [])
        .filter((o) => {
          if (o.status === 'cancelled') return false;
          if (!ctx.matchesDate(o.date)) return false;
          if (orderTypeFilter !== 'all' && o.orderType !== orderTypeFilter) return false;
          return true;
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    [biz.restaurantOrders, ctx, orderTypeFilter]
  );

  const menuMap = useMemo(
    () => new Map((biz.restaurantMenu || []).map((m) => [m.id, m])),
    [biz.restaurantMenu]
  );
  const itemBuyMap = useMemo(
    () => new Map(biz.items.map((it) => [it.id, Number(it.buyPrice) || 0])),
    [biz.items]
  );

  const kitchenPurchases = useMemo(
    () =>
      biz.invoices
        .filter(
          (i) =>
            i.type === 'purchase' &&
            i.status !== 'Cancelled' &&
            matchesFirmFilter(i, firmFilter, firms) &&
            ctx.matchesGodown(i.godown) &&
            ctx.matchesDate(i.date) &&
            getInvoiceBusinessSource(i, biz) === 'Restaurant'
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [biz, firmFilter, firms, ctx]
  );

  const restaurantExpenses = useMemo(
    () =>
      biz.expenses.filter(
        (e) =>
          matchesFirmFilter(e, firmFilter, firms) &&
          ctx.matchesGodown(e.godown) &&
          ctx.matchesDate(e.date) &&
          getExpenseBusinessSource(e) === 'Restaurant'
      ),
    [biz.expenses, firmFilter, firms, ctx]
  );

  const kitchenStockVal = useMemo(() => computeRestaurantKitchenStockValuation(biz), [biz]);

  const computed = useMemo(() => {
    let sales = 0;
    let foodCost = 0;
    let received = 0;
    const byType: Record<string, { count: number; sales: number }> = {};
    const byStation: Record<string, { qty: number; sales: number }> = {};
    const dishMap: Record<string, { name: string; qty: number; sales: number; cost: number }> = {};

    const getUnitCost = (it: { menuItemId: string; costPrice?: number }) => {
      const m = menuMap.get(it.menuItemId);
      const recipeCost = (m?.ingredients || []).reduce(
        (rs, ing) => rs + (itemBuyMap.get(ing.itemId) || 0) * (Number(ing.qtyPerDish) || 0),
        0
      );
      const linkedCost = m?.linkedItemId ? itemBuyMap.get(m.linkedItemId) || 0 : 0;
      return Number(it.costPrice) || Number(m?.costPrice) || recipeCost || linkedCost || 0;
    };

    for (const o of orders) {
      const ordCost = o.items.reduce((s, it) => s + getUnitCost(it) * it.qty, 0);
      sales += Number(o.grandTotal) || 0;
      foodCost += ordCost;
      received += Number(o.paidAmount) || 0;

      if (!byType[o.orderType]) byType[o.orderType] = { count: 0, sales: 0 };
      byType[o.orderType].count += 1;
      byType[o.orderType].sales += Number(o.grandTotal) || 0;

      for (const it of o.items) {
        const st = it.kitchenStation || 'Kitchen';
        if (!byStation[st]) byStation[st] = { qty: 0, sales: 0 };
        byStation[st].qty += it.qty;
        byStation[st].sales += it.qty * it.price;

        const uCost = getUnitCost(it);
        if (!dishMap[it.name]) dishMap[it.name] = { name: it.name, qty: 0, sales: 0, cost: 0 };
        dishMap[it.name].qty += it.qty;
        dishMap[it.name].sales += it.qty * it.price;
        dishMap[it.name].cost += it.qty * uCost;
      }
    }

    const totalPurchases = kitchenPurchases.reduce((s, p) => s + (Number(p.grandTotal) || 0), 0);
    const totalPurchasesPaid = kitchenPurchases.reduce((s, p) => s + (Number(p.paidAmount) || 0), 0);
    const totalExpenses = restaurantExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const grossProfit = sales - foodCost;
    const netProfit = grossProfit - totalExpenses;

    return {
      sales,
      foodCost,
      profit: grossProfit,
      netProfit,
      totalPurchases,
      totalPurchasesPaid,
      totalExpenses,
      received,
      avgOrder: orders.length > 0 ? sales / orders.length : 0,
      byType: Object.entries(byType),
      byStation: Object.entries(byStation),
      topDishes: Object.values(dishMap).sort((a, b) => b.sales - a.sales),
    };
  }, [orders, menuMap, itemBuyMap, kitchenPurchases, restaurantExpenses]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Restaurant — Sales, Kitchen Stations & Profit Report"
        badge="Restaurant"
        onExportXLSX={() =>
          downloadReportCSV(
            'Restaurant_Sales_Report',
            ['Order #', 'Date', 'Type', 'Table', 'Customer', 'Waiter', 'Invoice', 'Total', 'Food Cost', 'Profit', 'Status'],
            orders.map((o) => {
              const cost = o.items.reduce((s, it) => {
                const m = menuMap.get(it.menuItemId);
                const rc = (m?.ingredients || []).reduce(
                  (rs, ing) => rs + (itemBuyMap.get(ing.itemId) || 0) * (Number(ing.qtyPerDish) || 0),
                  0
                );
                const uc =
                  Number(it.costPrice) ||
                  Number(m?.costPrice) ||
                  rc ||
                  (m?.linkedItemId ? itemBuyMap.get(m.linkedItemId) || 0 : 0) ||
                  0;
                return s + uc * it.qty;
              }, 0);
              return [
                o.orderNo,
                o.date,
                o.orderType,
                o.tableName || '—',
                o.customerName || 'Walk-in',
                o.waiterName || '—',
                o.linkedInvNo || 'Unbilled',
                o.grandTotal.toFixed(2),
                cost.toFixed(2),
                (o.grandTotal - cost).toFixed(2),
                o.status,
              ];
            })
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
          <select
            value={orderTypeFilter}
            onChange={(e) => setOrderTypeFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
          >
            <option value="all">All Order Types</option>
            <option value="Dine-In">Dine-In</option>
            <option value="Takeaway">Takeaway</option>
            <option value="Delivery">Delivery</option>
          </select>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        <KpiTile label="Total Orders" value={orders.length} />
        <KpiTile label="Food Sales" value={formatCurrency(biz.currency, computed.sales)} tone="indigo" />
        <KpiTile
          label="Kitchen Purchases"
          value={formatCurrency(biz.currency, computed.totalPurchases)}
          tone="amber"
          sub={`${kitchenPurchases.length} bills`}
        />
        <KpiTile
          label="Kitchen Stock"
          value={formatCurrency(biz.currency, kitchenStockVal.costValue)}
          tone="blue"
          sub={`${kitchenStockVal.itemCount} raw items`}
        />
        <KpiTile label="Consumed Food Cost" value={formatCurrency(biz.currency, computed.foodCost)} tone="rose" />
        <KpiTile label="Kitchen Expenses" value={formatCurrency(biz.currency, computed.totalExpenses)} tone="rose" />
        <KpiTile
          label="Net Profit / Loss"
          value={formatCurrency(biz.currency, computed.netProfit)}
          tone={computed.netProfit >= 0 ? 'emerald' : 'rose'}
        />
        <KpiTile label="Collected" value={formatCurrency(biz.currency, computed.received)} tone="emerald" />
      </div>

      {/* Purchase vs Consumption vs Sale Profit & Loss Reconciliation */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-slate-900">
            Restaurant Purchase &amp; Closing Stock Reconciliation
          </div>
          <div className="flex justify-between text-xs py-1 border-b border-slate-100">
            <span className="text-slate-600">Raw Material Purchases ({kitchenPurchases.length} bills)</span>
            <span className="font-mono-num font-bold text-slate-900">
              {formatCurrency(biz.currency, computed.totalPurchases)}
            </span>
          </div>
          <div className="flex justify-between text-xs py-1 border-b border-slate-100">
            <span className="text-slate-600">Closing Kitchen Stock In Hand ({kitchenStockVal.itemCount} items)</span>
            <span className="font-mono-num font-bold text-sky-700">
              {formatCurrency(biz.currency, kitchenStockVal.costValue)}
            </span>
          </div>
          <div className="flex justify-between text-xs py-1">
            <span className="text-slate-600">Paid to Suppliers ({kitchenPurchases.length} bills)</span>
            <span className="font-mono-num font-semibold text-emerald-700">
              {formatCurrency(biz.currency, computed.totalPurchasesPaid)}
            </span>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-slate-900">
            Restaurant Net Profit &amp; Loss Summary
          </div>
          <div className="flex justify-between text-xs py-1 border-b border-slate-100">
            <span className="text-slate-600">Total Food &amp; Drink Sales</span>
            <span className="font-mono-num font-bold text-slate-900">
              {formatCurrency(biz.currency, computed.sales)}
            </span>
          </div>
          <div className="flex justify-between text-xs py-1 border-b border-slate-100">
            <span className="text-slate-600">Less: Recipe / Consumed Food Cost + Kitchen Expenses</span>
            <span className="font-mono-num font-semibold text-rose-600">
              -{formatCurrency(biz.currency, computed.foodCost + computed.totalExpenses)}
            </span>
          </div>
          <div className="flex justify-between text-xs py-1 font-bold">
            <span className="text-slate-900">Net Restaurant Profit / Loss</span>
            <span className={`font-mono-num ${computed.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {formatCurrency(biz.currency, computed.netProfit)}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <UtensilsCrossed className="w-4 h-4 text-emerald-700" />
            <span>Sales by Service Type &amp; Kitchen Station</span>
          </div>
          {computed.byType.map(([type, v]) => (
            <div key={type} className="flex justify-between text-xs py-1.5 border-b border-slate-100">
              <span className="font-medium text-slate-700">
                {type} ({v.count} orders)
              </span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatCurrency(biz.currency, v.sales)}
              </span>
            </div>
          ))}
          <div className="pt-2 text-[11px] font-bold uppercase text-slate-500">
            Kitchen / BBQ / Tandoor Breakdown
          </div>
          {computed.byStation.map(([st, v]) => (
            <div key={st} className="flex justify-between text-xs py-1 border-b border-slate-100">
              <span className="text-slate-600">
                {st} ({v.qty} items)
              </span>
              <span className="font-mono-num font-semibold text-emerald-700">
                {formatCurrency(biz.currency, v.sales)}
              </span>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
            Top Selling Dishes &amp; Margin ({computed.topDishes.length})
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <th className="py-2 px-3">Dish</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Revenue</th>
                  <th className="py-2 px-3 text-right">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {computed.topDishes.map((d) => (
                  <tr key={d.name}>
                    <td className="py-2 px-3 font-medium text-slate-800">{d.name}</td>
                    <td className="py-2 px-3 text-right font-mono-num">{d.qty}</td>
                    <td className="py-2 px-3 text-right font-mono-num font-semibold">
                      {formatCurrency(biz.currency, d.sales)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num text-emerald-700 font-bold">
                      {formatCurrency(biz.currency, d.sales - d.cost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          Restaurant Order Register ({orders.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Order #</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Table / Guest</th>
                <th className="py-2.5 px-3">Invoice #</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3 text-right">Food Cost</th>
                <th className="py-2.5 px-3 text-right">Profit</th>
                <th className="py-2.5 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No restaurant orders recorded in this period.
                  </td>
                </tr>
              ) : (
                orders.map((o) => {
                  const cost = o.items.reduce((s, it) => {
                    const m = menuMap.get(it.menuItemId);
                    const rc = (m?.ingredients || []).reduce(
                      (rs, ing) => rs + (itemBuyMap.get(ing.itemId) || 0) * (Number(ing.qtyPerDish) || 0),
                      0
                    );
                    const uc =
                      Number(it.costPrice) ||
                      Number(m?.costPrice) ||
                      rc ||
                      (m?.linkedItemId ? itemBuyMap.get(m.linkedItemId) || 0 : 0) ||
                      0;
                    return s + uc * it.qty;
                  }, 0);
                  const profit = o.grandTotal - cost;
                  return (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{o.orderNo}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{o.date}</td>
                      <td className="py-2.5 px-3 text-slate-700">{o.orderType}</td>
                      <td className="py-2.5 px-3 text-slate-800">
                        {o.tableName || o.customerName || 'Walk-in'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-indigo-700">
                        {o.linkedInvNo || 'Open / Unbilled'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatCurrency(biz.currency, o.grandTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-rose-600">
                        {formatCurrency(biz.currency, cost)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                          profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCurrency(biz.currency, profit)}
                      </td>
                      <td className="py-2.5 px-3 text-center capitalize text-slate-700">{o.status}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Kitchen Raw Material Purchase Bills Register */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          Kitchen Purchase Bills — Raw Material &amp; Drinks ({kitchenPurchases.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Bill #</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Supplier / Vendor</th>
                <th className="py-2.5 px-3">Items Purchased</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3 text-right">Paid</th>
                <th className="py-2.5 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kitchenPurchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No kitchen raw-material purchase bills recorded in this period.
                  </td>
                </tr>
              ) : (
                kitchenPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{p.invNo}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{p.date}</td>
                    <td className="py-2.5 px-3 text-slate-800">{p.partyName || 'Cash Mandi'}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {p.lines.map((l) => `${l.qty} ${l.unit} ${l.name}`).join(', ')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                      {formatCurrency(biz.currency, p.grandTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">
                      {formatCurrency(biz.currency, Number(p.paidAmount) || 0)}
                    </td>
                    <td className="py-2.5 px-3 text-center text-slate-700">{p.status || 'Paid'}</td>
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

/* =========================================================================
   4. PIZZA SHOP & RIDER COD REPORT
   ========================================================================= */
export const PizzaShopReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [typeFilter, setTypeFilter] = useState('all');

  const orders = useMemo(
    () =>
      (biz.pizzaOrders || [])
        .filter((o) => {
          if (o.stage === 'cancelled') return false;
          if (!ctx.matchesDate(o.date)) return false;
          if (typeFilter !== 'all' && o.orderType !== typeFilter) return false;
          return true;
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    [biz.pizzaOrders, ctx, typeFilter]
  );

  const menuCostMap = useMemo(
    () => new Map((biz.pizzaMenu || []).map((m) => [m.id, Number(m.costPrice) || 0])),
    [biz.pizzaMenu]
  );

  const stats = useMemo(() => {
    let sales = 0;
    let cost = 0;
    let deliveryFee = 0;
    let codTotal = 0;
    const sizeMap: Record<string, { qty: number; sales: number }> = {};
    const riderMap: Record<string, { name: string; count: number; sales: number; cod: number }> = {};

    for (const o of orders) {
      const ordCost = o.items.reduce(
        (s, it) => s + (Number(it.costPrice ?? menuCostMap.get(it.menuItemId) ?? 0) || 0) * it.qty,
        0
      );
      sales += o.grandTotal;
      cost += ordCost;
      deliveryFee += Number(o.deliveryFee) || 0;
      if (o.payMode === 'cod') codTotal += o.grandTotal;

      for (const it of o.items) {
        if (!sizeMap[it.size]) sizeMap[it.size] = { qty: 0, sales: 0 };
        sizeMap[it.size].qty += it.qty;
        sizeMap[it.size].sales += it.qty * it.unitPrice;
      }

      if (o.orderType === 'Delivery') {
        const rName = o.riderName || 'Unassigned Rider';
        if (!riderMap[rName]) riderMap[rName] = { name: rName, count: 0, sales: 0, cod: 0 };
        riderMap[rName].count += 1;
        riderMap[rName].sales += o.grandTotal;
        if (o.payMode === 'cod') riderMap[rName].cod += o.grandTotal;
      }
    }

    const pizzaPurchases = biz.invoices
      .filter((inv) => {
        if (inv.type !== 'purchase' || inv.status === 'Cancelled') return false;
        if (!ctx.matchesDate(inv.date)) return false;
        return getInvoiceBusinessSource(inv, biz) === 'Pizza Shop';
      })
      .reduce((s, inv) => s + (Number(inv.grandTotal) || 0), 0);

    return {
      sales,
      cost,
      profit: sales - cost,
      deliveryFee,
      codTotal,
      pizzaPurchases,
      sizes: Object.entries(sizeMap),
      riders: Object.values(riderMap),
    };
  }, [orders, menuCostMap, biz, ctx]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Pizza Shop — Size Breakdown, Rider COD & Profit Report"
        badge="Pizza Shop"
        onExportXLSX={() =>
          downloadReportCSV(
            'Pizza_Shop_Report',
            ['Order #', 'Date', 'Type', 'Customer', 'Rider', 'Payment', 'Invoice', 'Total', 'Ingredient Cost', 'Profit', 'Stage'],
            orders.map((o) => {
              const cost = o.items.reduce(
                (s, it) =>
                  s + (Number(it.costPrice ?? menuCostMap.get(it.menuItemId) ?? 0) || 0) * it.qty,
                0
              );
              return [
                o.orderNo,
                o.date,
                o.orderType,
                o.customerName,
                o.riderName || '—',
                o.payMode.toUpperCase(),
                o.linkedInvNo || 'Unbilled',
                o.grandTotal.toFixed(2),
                cost.toFixed(2),
                (o.grandTotal - cost).toFixed(2),
                o.stage,
              ];
            })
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
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
          >
            <option value="all">All Order Types</option>
            <option value="Dine-In">Dine-In</option>
            <option value="Takeaway">Takeaway</option>
            <option value="Delivery">Delivery</option>
            <option value="Pickup">Pickup</option>
          </select>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <KpiTile label="Pizza Orders" value={orders.length} />
        <KpiTile label="Total Sales" value={formatCurrency(biz.currency, stats.sales)} tone="indigo" />
        <KpiTile label="Pizza Purchases" value={formatCurrency(biz.currency, stats.pizzaPurchases)} tone="amber" />
        <KpiTile label="Ingredient Cost" value={formatCurrency(biz.currency, stats.cost)} tone="rose" />
        <KpiTile label="Pizza Profit" value={formatCurrency(biz.currency, stats.profit)} tone={stats.profit >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Delivery Charges" value={formatCurrency(biz.currency, stats.deliveryFee)} tone="blue" />
        <KpiTile label="COD Value" value={formatCurrency(biz.currency, stats.codTotal)} tone="amber" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <Pizza className="w-4 h-4 text-amber-600" />
            <span>Sales by Pizza Size (Small / Medium / Large / Jumbo)</span>
          </div>
          {stats.sizes.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No size data yet.</p>
          ) : (
            stats.sizes.map(([size, val]) => (
              <div key={size} className="flex justify-between text-xs py-1.5 border-b border-slate-100">
                <span className="font-semibold text-slate-700">
                  {size} ({val.qty} sold)
                </span>
                <span className="font-mono-num font-bold text-slate-900">
                  {formatCurrency(biz.currency, val.sales)}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="text-xs font-bold text-slate-900">Rider Dispatch &amp; COD Collection</div>
          {stats.riders.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No delivery rider trips recorded.</p>
          ) : (
            stats.riders.map((r) => (
              <div key={r.name} className="flex justify-between text-xs py-1.5 border-b border-slate-100">
                <span className="font-semibold text-slate-800">
                  {r.name} ({r.count} trips)
                </span>
                <span className="font-mono-num">
                  Sales: <strong>{formatCurrency(biz.currency, r.sales)}</strong> · COD:{' '}
                  <strong className="text-amber-700">{formatCurrency(biz.currency, r.cod)}</strong>
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          Pizza Orders &amp; Profit ({orders.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Order #</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Rider</th>
                <th className="py-2.5 px-3">Invoice</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3 text-right">Cost</th>
                <th className="py-2.5 px-3 text-right">Profit</th>
                <th className="py-2.5 px-3 text-center">Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    No pizza orders found for selected filters.
                  </td>
                </tr>
              ) : (
                orders.map((o) => {
                  const cost = o.items.reduce(
                    (s, it) =>
                      s +
                      (Number(it.costPrice ?? menuCostMap.get(it.menuItemId) ?? 0) || 0) * it.qty,
                    0
                  );
                  const profit = o.grandTotal - cost;
                  return (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{o.orderNo}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{o.date}</td>
                      <td className="py-2.5 px-3 text-slate-700">{o.orderType}</td>
                      <td className="py-2.5 px-3 text-slate-800">{o.customerName}</td>
                      <td className="py-2.5 px-3 text-slate-600">{o.riderName || '—'}</td>
                      <td className="py-2.5 px-3 font-mono-num text-indigo-700">
                        {o.linkedInvNo || 'Unbilled'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatCurrency(biz.currency, o.grandTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-rose-600">
                        {formatCurrency(biz.currency, cost)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                          profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCurrency(biz.currency, profit)}
                      </td>
                      <td className="py-2.5 px-3 text-center capitalize text-slate-700">
                        {o.stage.replace(/_/g, ' ')}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   5. PHARMACY SALES, STOCK & EXPIRY REPORT
   ========================================================================= */
export const PharmacyReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const config = getPharmacyConfig(biz);
  const medicines = biz.pharmacyMedicines || [];
  const batches = biz.pharmacyBatches || [];
  const medMap = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);

  const sales = useMemo(
    () =>
      (biz.pharmacySales || [])
        .filter((s) => ctx.matchesDate(s.date))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [biz.pharmacySales, ctx]
  );

  const summary = useMemo(() => {
    let totalSales = 0;
    let totalCost = 0;
    let totalTax = 0;
    let rxCount = 0;
    for (const s of sales) {
      totalSales += s.grandTotal;
      totalTax += s.taxAmt || 0;
      if (s.rxNumber || s.doctorName) rxCount += 1;
      for (const ln of s.lines) {
        totalCost += (Number(ln.costPerUnit) || 0) * (Number(ln.unitsDeducted) || 0);
      }
    }
    const stockVal = computePharmacyStockValuation(biz);
    const expiredBatches = batches.filter(
      (b) => b.stockUnits > 0 && getDaysUntilExpiry(b.expiryDate) <= 0
    );
    const nearExpiryBatches = batches.filter((b) => {
      const d = getDaysUntilExpiry(b.expiryDate);
      return b.stockUnits > 0 && d > 0 && d <= config.expiryAlertDays;
    });
    return {
      totalSales,
      totalCost,
      profit: totalSales - totalCost,
      totalTax,
      rxCount,
      stockVal,
      expiredBatches,
      nearExpiryBatches,
    };
  }, [sales, biz, batches, config.expiryAlertDays]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Pharmacy & Medical Store — Sales, Batch Stock & Expiry Report"
        badge="Pharmacy"
        onExportXLSX={() =>
          downloadReportCSV(
            'Pharmacy_Sales_Report',
            ['Bill #', 'Date', 'Patient', 'Doctor', 'Rx #', 'Invoice #', 'Sale Total', 'Batch Cost', 'Profit', 'Pay Mode'],
            sales.map((s) => {
              const c = s.lines.reduce(
                (sum, ln) => sum + (Number(ln.costPerUnit) || 0) * (Number(ln.unitsDeducted) || 0),
                0
              );
              return [
                s.billNo,
                s.date,
                s.patientName,
                s.doctorName || '—',
                s.rxNumber || 'OTC',
                s.linkedInvNo || '—',
                s.grandTotal.toFixed(2),
                c.toFixed(2),
                (s.grandTotal - c).toFixed(2),
                s.payMode.toUpperCase(),
              ];
            })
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
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiTile label="Medical Bills" value={sales.length} sub={`${summary.rxCount} Rx Prescriptions`} />
        <KpiTile label="Pharmacy Sales" value={formatCurrency(biz.currency, summary.totalSales)} tone="indigo" />
        <KpiTile label="Batch COGS" value={formatCurrency(biz.currency, summary.totalCost)} tone="rose" />
        <KpiTile
          label="Pharmacy Profit"
          value={formatCurrency(biz.currency, summary.profit)}
          tone={summary.profit >= 0 ? 'emerald' : 'rose'}
        />
        <KpiTile
          label="Stock Value (Cost)"
          value={formatCurrency(biz.currency, summary.stockVal.costValue)}
          tone="blue"
          sub={`MRP: ${formatCurrency(biz.currency, summary.stockVal.retailValue)}`}
        />
        <KpiTile
          label="Expiry Alerts"
          value={`${summary.expiredBatches.length} Exp / ${summary.nearExpiryBatches.length} Soon`}
          tone={summary.expiredBatches.length > 0 ? 'rose' : 'amber'}
        />
      </div>

      {/* Expiry & Batch Valuation Watchlist */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Batch Inventory &amp; Expiry Status ({batches.length} Batches)</span>
          </div>
          <span className="text-[11px] text-slate-500">Alert Window: {config.expiryAlertDays} days</span>
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2 px-3">Medicine (Formula)</th>
                <th className="py-2 px-3">Rack</th>
                <th className="py-2 px-3">Batch #</th>
                <th className="py-2 px-3">Expiry</th>
                <th className="py-2 px-3 text-right">Stock Units</th>
                <th className="py-2 px-3 text-right">Stock Cost</th>
                <th className="py-2 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.map((bt) => {
                const med = medMap.get(bt.medicineId);
                const days = getDaysUntilExpiry(bt.expiryDate);
                const upp = Math.max(1, med?.unitsPerPack || 1);
                const val = bt.stockUnits * ((bt.purchasePricePerPack || 0) / upp);
                return (
                  <tr key={bt.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">{med?.brandName || bt.medicineId}</div>
                      <div className="text-[11px] text-slate-500">{med?.genericFormula}</div>
                    </td>
                    <td className="py-2 px-3 font-mono-num text-slate-600">{med?.rackLocation || '—'}</td>
                    <td className="py-2 px-3 font-mono-num font-semibold">{bt.batchNo}</td>
                    <td className="py-2 px-3 font-mono-num">{bt.expiryDate}</td>
                    <td className="py-2 px-3 text-right font-mono-num">
                      {bt.stockUnits} {med?.looseUnitLabel || 'unit'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num font-semibold">
                      {formatCurrency(biz.currency, val)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {bt.stockUnits <= 0 ? (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                          Sold Out
                        </span>
                      ) : days <= 0 ? (
                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 text-[10px] font-semibold">
                          Expired
                        </span>
                      ) : days <= config.expiryAlertDays ? (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">
                          {days}d Left
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                          OK ({days}d)
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pharmacy Bills Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-bold text-slate-800">
          <Stethoscope className="w-4 h-4 text-emerald-700" />
          <span>Pharmacy Sale Bills ({sales.length})</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Bill #</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Patient</th>
                <th className="py-2.5 px-3">Doctor / Rx</th>
                <th className="py-2.5 px-3">Invoice #</th>
                <th className="py-2.5 px-3 text-right">Sale Total</th>
                <th className="py-2.5 px-3 text-right">Cost</th>
                <th className="py-2.5 px-3 text-right">Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No pharmacy bills recorded in this period.
                  </td>
                </tr>
              ) : (
                sales.map((s) => {
                  const cost = s.lines.reduce(
                    (sum, ln) => sum + (Number(ln.costPerUnit) || 0) * (Number(ln.unitsDeducted) || 0),
                    0
                  );
                  const profit = s.grandTotal - cost;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{s.billNo}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{s.date}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{s.patientName}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {s.doctorName || '—'} {s.rxNumber ? `(${s.rxNumber})` : ''}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-indigo-700">{s.linkedInvNo || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatCurrency(biz.currency, s.grandTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-rose-600">
                        {formatCurrency(biz.currency, cost)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                          profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCurrency(biz.currency, profit)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   6. PRINTING PRESS & GRAPHICS REPORT
   ========================================================================= */
export const PrintingPressReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;

  const jobs = useMemo(
    () =>
      (biz.printingJobs || [])
        .filter((j) => j.stage !== 'cancelled' && ctx.matchesDate(j.date))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [biz.printingJobs, ctx]
  );

  const totals = useMemo(() => {
    const rev = jobs.reduce((s, j) => s + j.grandTotal, 0);
    const matCost = jobs.reduce((s, j) => s + (j.materialCost || 0), 0);
    const adv = jobs.reduce((s, j) => s + (j.advancePaid || 0), 0);
    return {
      count: jobs.length,
      rev,
      matCost,
      profit: rev - matCost,
      adv,
      due: Math.max(0, rev - adv),
    };
  }, [jobs]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Printing Press & Graphics — Jobs, Material Cost & Profit Report"
        badge="Printing"
        onExportXLSX={() =>
          downloadReportCSV(
            'Printing_Press_Report',
            ['Job #', 'Date', 'Customer', 'Service', 'Category', 'Invoice #', 'Total', 'Material Cost', 'Profit', 'Stage'],
            jobs.map((j) => [
              j.jobNo,
              j.date,
              j.customerName,
              j.serviceName,
              j.category,
              j.linkedInvNo || 'Unbilled',
              j.grandTotal.toFixed(2),
              (j.materialCost || 0).toFixed(2),
              (j.grandTotal - (j.materialCost || 0)).toFixed(2),
              j.stage,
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
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiTile label="Print Jobs" value={totals.count} />
        <KpiTile label="Job Revenue" value={formatCurrency(biz.currency, totals.rev)} tone="indigo" />
        <KpiTile label="Material Cost" value={formatCurrency(biz.currency, totals.matCost)} tone="rose" />
        <KpiTile label="Press Profit" value={formatCurrency(biz.currency, totals.profit)} tone={totals.profit >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Advance Paid" value={formatCurrency(biz.currency, totals.adv)} tone="emerald" />
        <KpiTile label="Balance Due" value={formatCurrency(biz.currency, totals.due)} tone="amber" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-bold text-slate-800">
          <Printer className="w-4 h-4 text-emerald-700" />
          <span>Printing Job Orders ({jobs.length})</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Job #</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Service</th>
                <th className="py-2.5 px-3">Invoice</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3 text-right">Material Cost</th>
                <th className="py-2.5 px-3 text-right">Profit</th>
                <th className="py-2.5 px-3 text-center">Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No printing jobs recorded in this period.
                  </td>
                </tr>
              ) : (
                jobs.map((j) => {
                  const profit = j.grandTotal - (j.materialCost || 0);
                  return (
                    <tr key={j.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{j.jobNo}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{j.date}</td>
                      <td className="py-2.5 px-3 text-slate-800">{j.customerName}</td>
                      <td className="py-2.5 px-3 text-slate-700">{j.serviceName}</td>
                      <td className="py-2.5 px-3 font-mono-num text-indigo-700">
                        {j.linkedInvNo || 'Unbilled'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatCurrency(biz.currency, j.grandTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-rose-600">
                        {formatCurrency(biz.currency, j.materialCost || 0)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                          profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCurrency(biz.currency, profit)}
                      </td>
                      <td className="py-2.5 px-3 text-center capitalize text-slate-700">
                        {j.stage.replace(/_/g, ' ')}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
