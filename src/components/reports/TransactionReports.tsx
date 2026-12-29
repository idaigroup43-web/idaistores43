import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { InvoiceRecord } from '../../types';
import {
  computeDeliveryCompanyLedger,
  formatCurrency,
  matchesFirmFilter,
  todayStr,
} from '../../data/store';
import {
  buildSplitFromModeLabel,
  BusinessModuleSource,
  classifyPaymentMethod,
  computeAllModulesBreakdown,
  computeInvoiceCost,
  computePharmacyStockValuation,
  computeRestaurantKitchenStockValuation,
  downloadReportCSV,
  getExpenseBusinessSource,
  getFirmDisplayName,
  getInvoiceBusinessSource,
  getInvoiceReceivedAmount,
  getPaymentBusinessSource,
  getSalesDocBusinessSource,
  KpiTile,
  matchesPaymentModeFilter,
  PaymentModeBadges,
  PaymentModeFilterValue,
  PaymentModeTag,
  ReportFilterShell,
  ReportHeaderBar,
  SharedReportContext,
  splitExpenseCashBank,
  splitInvoiceCashBank,
  splitInvoiceDirectCashBank,
  splitPaymentCashBank,
} from './reportUtils';
import {
  ActiveColumnFilterBar,
  FilterTh,
  getSplitModeFilterTokens,
  useColumnFilters,
} from './ReportColumnFilter';

/* 1 & 2. SALES REPORT / PURCHASE REPORT */
export const SalePurchaseReportPanel: React.FC<{
  ctx: SharedReportContext;
  kind: 'sale' | 'purchase';
}> = ({ ctx, kind }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [includeUnbilled, setIncludeUnbilled] = useState(true);
  const [payModeFilter, setPayModeFilter] = useState<PaymentModeFilterValue>('all');
  const isSale = kind === 'sale';

  type UnifiedSalePurchaseRow = {
    id: string;
    invNo: string;
    date: string;
    businessUnit: BusinessModuleSource;
    firm: string;
    partyName: string;
    typeLabel: string;
    modeLabel: string;
    modes: PaymentModeTag[];
    linkedPaymentRefs: string[];
    total: number;
    receivedOrPaid: number;
    balance: number;
    cash: number;
    bank: number;
    pettyCash: number;
    isPaid: boolean;
    isUnbilled?: boolean;
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: UnifiedSalePurchaseRow[] = [];

    for (const inv of biz.invoices) {
      if (inv.type !== kind || inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown)) continue;
      if (!ctx.matchesDate(inv.date)) continue;
      const businessUnit = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(businessUnit)) continue;

      const rec = getInvoiceReceivedAmount(inv);
      const bal = Math.max(0, inv.grandTotal - rec);
      const sp = splitInvoiceCashBank(inv, ctx.bankNames, biz);
      const typeLabel = inv.deliveryPaymentMode === 'COD' ? 'COD' : inv.payMode === 'cash' ? 'Cash' : 'Credit';

      list.push({
        id: inv.id,
        invNo: inv.invNo,
        date: inv.date,
        businessUnit,
        firm: getFirmDisplayName(firms, inv.firmId, inv.firmName),
        partyName: inv.partyName,
        typeLabel,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
        linkedPaymentRefs: sp.linkedPaymentRefs,
        total: inv.grandTotal,
        receivedOrPaid: rec,
        balance: bal,
        cash: sp.cash,
        bank: sp.bank,
        pettyCash: sp.pettyCash,
        isPaid: bal <= 0.01,
      });
    }

    if (isSale && includeUnbilled) {
      for (const tb of biz.travelBookings || []) {
        if (tb.status === 'Cancelled' || tb.linkedInvoiceId) continue;
        if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
        if (!ctx.matchesDate(tb.date)) continue;
        if (!ctx.matchesBusinessUnit('Travel Agency')) continue;
        const paid = Math.min(Number(tb.totalAmount) || 0, Number(tb.paidAmount) || 0);
        const tot = Number(tb.totalAmount) || 0;
        const bal = Math.max(0, tot - paid);
        const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
        list.push({
          id: `tb_${tb.id}`,
          invNo: tb.bookingNo || `TRV-${tb.id.slice(-4).toUpperCase()}`,
          date: tb.date,
          businessUnit: 'Travel Agency',
          firm: getFirmDisplayName(firms, tb.firmId, tb.firmName),
          partyName: tb.partyName || 'Travel Guest',
          typeLabel: paid >= tot ? 'Cash' : 'Direct',
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          linkedPaymentRefs: [],
          total: tot,
          receivedOrPaid: paid,
          balance: bal,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          isPaid: bal <= 0.01,
          isUnbilled: true,
        });
      }

      for (const ro of biz.restaurantOrders || []) {
        if (ro.status === 'cancelled' || ro.linkedInvoiceId || (Number(ro.grandTotal) || 0) <= 0) continue;
        if (!ctx.matchesDate(ro.date)) continue;
        if (!ctx.matchesBusinessUnit('Restaurant')) continue;
        const tot = Number(ro.grandTotal) || 0;
        const paid = Math.min(tot, Number(ro.paidAmount) || 0);
        const bal = Math.max(0, tot - paid);
        const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
        list.push({
          id: `ro_${ro.id}`,
          invNo: ro.orderNo,
          date: ro.date,
          businessUnit: 'Restaurant',
          firm: getFirmDisplayName(firms),
          partyName: ro.customerName || 'Walk-in Guest',
          typeLabel: ro.payMode === 'credit' ? 'Credit' : 'Direct',
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          linkedPaymentRefs: [],
          total: tot,
          receivedOrPaid: paid,
          balance: bal,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          isPaid: bal <= 0.01,
          isUnbilled: true,
        });
      }

      for (const po of biz.pizzaOrders || []) {
        if (po.stage === 'cancelled' || po.linkedInvoiceId || (Number(po.grandTotal) || 0) <= 0) continue;
        if (!ctx.matchesDate(po.date)) continue;
        if (!ctx.matchesBusinessUnit('Pizza Shop')) continue;
        const tot = Number(po.grandTotal) || 0;
        const paid = Math.min(tot, Number(po.paidAmount) || 0);
        const bal = Math.max(0, tot - paid);
        const isBank = po.payMode === 'bank';
        const isCod = po.payMode === 'cod';
        const sp = buildSplitFromModeLabel(
          isBank ? 'Bank' : isCod ? 'COD' : 'Cash',
          isBank ? 0 : paid,
          isBank ? paid : 0,
          0,
          isCod
        );
        list.push({
          id: `po_${po.id}`,
          invNo: po.orderNo,
          date: po.date,
          businessUnit: 'Pizza Shop',
          firm: getFirmDisplayName(firms),
          partyName: po.customerName || 'Walk-in Guest',
          typeLabel: isCod ? 'COD' : po.payMode === 'credit' ? 'Credit' : 'Direct',
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          linkedPaymentRefs: [],
          total: tot,
          receivedOrPaid: paid,
          balance: bal,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          isPaid: bal <= 0.01,
          isUnbilled: true,
        });
      }

      for (const pj of biz.printingJobs || []) {
        if (pj.stage === 'cancelled' || pj.linkedInvoiceId || (Number(pj.grandTotal) || 0) <= 0) continue;
        if (!ctx.matchesDate(pj.date)) continue;
        if (!ctx.matchesBusinessUnit('Printing Press')) continue;
        const tot = Number(pj.grandTotal) || 0;
        const paid = Math.min(tot, Number(pj.advancePaid) || 0);
        const bal = Math.max(0, tot - paid);
        const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
        list.push({
          id: `pj_${pj.id}`,
          invNo: pj.jobNo,
          date: pj.date,
          businessUnit: 'Printing Press',
          firm: getFirmDisplayName(firms),
          partyName: pj.customerName || 'Client',
          typeLabel: 'Job Order',
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          linkedPaymentRefs: [],
          total: tot,
          receivedOrPaid: paid,
          balance: bal,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          isPaid: bal <= 0.01,
          isUnbilled: true,
        });
      }
    }

    if (!isSale && includeUnbilled) {
      for (const sb of biz.travelSupplierBills || []) {
        if (!ctx.matchesDate(sb.date)) continue;
        if (!ctx.matchesBusinessUnit('Travel Agency')) continue;
        const tot = Number(sb.totalCost) || 0;
        const paid = Math.min(tot, Number(sb.paidAmount) || 0);
        const bal = Math.max(0, tot - paid);
        const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
        list.push({
          id: `tsb_${sb.id}`,
          invNo: sb.invoiceNo || `SUP-${sb.id.slice(-4).toUpperCase()}`,
          date: sb.date,
          businessUnit: 'Travel Agency',
          firm: getFirmDisplayName(firms),
          partyName: sb.supplierName || 'Travel Supplier',
          typeLabel: sb.category || 'Supplier Bill',
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          linkedPaymentRefs: [],
          total: tot,
          receivedOrPaid: paid,
          balance: bal,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          isPaid: bal <= 0.01,
          isUnbilled: true,
        });
      }
    }

    return list
      .filter((r) => matchesPaymentModeFilter(r, payModeFilter))
      .filter((r) => {
        if (!q) return true;
        return (
          r.invNo.toLowerCase().includes(q) ||
          r.partyName.toLowerCase().includes(q) ||
          r.businessUnit.toLowerCase().includes(q) ||
          r.modeLabel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [biz, kind, isSale, includeUnbilled, firmFilter, firms, ctx, search, payModeFilter]);

  const colGetters = useMemo(
    () => ({
      invNo: (r: (typeof rows)[number]) => r.invNo,
      date: (r: (typeof rows)[number]) => r.date,
      businessUnit: (r: (typeof rows)[number]) => r.businessUnit,
      firm: (r: (typeof rows)[number]) => r.firm,
      partyName: (r: (typeof rows)[number]) => r.partyName,
      typeLabel: (r: (typeof rows)[number]) => r.typeLabel,
      mode: (r: (typeof rows)[number]) => getSplitModeFilterTokens(r.modeLabel, r.modes),
      total: (r: (typeof rows)[number]) => formatCurrency(biz.currency, r.total),
      receivedOrPaid: (r: (typeof rows)[number]) => formatCurrency(biz.currency, r.receivedOrPaid),
      balance: (r: (typeof rows)[number]) => formatCurrency(biz.currency, r.balance),
      status: (r: (typeof rows)[number]) => (r.isPaid ? 'Paid' : 'Unpaid'),
    }),
    [biz.currency]
  );

  const colFilter = useColumnFilters(rows, colGetters);
  const visibleRows = colFilter.rows;

  const summary = useMemo(() => {
    let totalAmount = 0;
    let receivedOrPaid = 0;
    let totalBank = 0;
    let totalCash = 0;
    let totalPetty = 0;
    for (const r of visibleRows) {
      totalAmount += r.total;
      receivedOrPaid += r.receivedOrPaid;
      totalBank += r.bank;
      totalCash += r.cash;
      totalPetty += r.pettyCash;
    }
    return {
      count: visibleRows.length,
      totalAmount,
      receivedOrPaid,
      balance: Math.max(0, totalAmount - receivedOrPaid),
      totalBank,
      totalCash,
      totalPetty,
    };
  }, [visibleRows]);

  const title = isSale ? 'Sales Report' : 'Purchase Report';

  const handleExport = () => {
    downloadReportCSV(
      isSale ? 'Sales_Report' : 'Purchase_Report',
      ['Invoice #', 'Date', 'Business Unit', 'Firm', isSale ? 'Customer' : 'Supplier', 'Type', 'Payment Mode', 'Cash', 'Bank', 'Petty Cash', 'Total', isSale ? 'Received' : 'Paid', 'Balance', 'Status'],
      visibleRows.map((r) => [
        r.invNo,
        r.date,
        r.businessUnit,
        r.firm,
        r.partyName,
        r.typeLabel,
        r.modeLabel,
        r.cash.toFixed(2),
        r.bank.toFixed(2),
        r.pettyCash.toFixed(2),
        r.total.toFixed(2),
        r.receivedOrPaid.toFixed(2),
        r.balance.toFixed(2),
        r.isPaid ? 'Paid' : 'Unpaid',
      ])
    );
  };

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title={title}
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
        extraFilters={
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={payModeFilter}
              onChange={(e) => setPayModeFilter(e.target.value as PaymentModeFilterValue)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              title="Filter by Payment Mode"
            >
              <option value="all">All Payment Modes</option>
              <option value="cash">Cash</option>
              <option value="bank">Bank</option>
              <option value="cash_bank">Cash + Bank (Split)</option>
              <option value="petty">Petty Cash</option>
              <option value="cod">COD</option>
              <option value="credit">Credit / Unpaid</option>
            </select>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isSale ? 'Search invoice / customer...' : 'Search bill / supplier...'}
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs min-w-[180px]"
            />
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={includeUnbilled}
                onChange={(e) => setIncludeUnbilled(e.target.checked)}
              />
              <span>{isSale ? 'Include Direct/Unbilled Orders' : 'Include Travel Supplier Bills'}</span>
            </label>
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <KpiTile label={isSale ? 'Total Bills / Orders' : 'Total Purchase Bills'} value={summary.count} />
        <KpiTile label="Total Amount" value={formatCurrency(biz.currency, summary.totalAmount)} tone="indigo" />
        <KpiTile label={isSale ? 'Received Amount' : 'Paid Amount'} value={formatCurrency(biz.currency, summary.receivedOrPaid)} tone="emerald" />
        <KpiTile label="Balance Amount" value={formatCurrency(biz.currency, summary.balance)} tone="amber" />
        <KpiTile label="Cash" value={formatCurrency(biz.currency, summary.totalCash)} tone="emerald" />
        <KpiTile label="Bank" value={formatCurrency(biz.currency, summary.totalBank)} tone="blue" />
        <KpiTile label="Petty Cash" value={formatCurrency(biz.currency, summary.totalPetty)} tone="indigo" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            Transactions ({visibleRows.length})
          </span>
          <ActiveColumnFilterBar
            activeCount={colFilter.activeCount}
            visibleCount={visibleRows.length}
            totalCount={rows.length}
            onClear={colFilter.clearAll}
          />
        </div>
        <div className="overflow-x-auto">
          <table data-native-col-filter="true" className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <FilterTh label="Invoice #" colKey="invNo" active={Boolean(colFilter.filters.invNo)} isOpen={colFilter.openColKey === 'invNo'} onOpen={colFilter.openFilterFor} />
                <FilterTh label="Date" colKey="date" active={Boolean(colFilter.filters.date)} isOpen={colFilter.openColKey === 'date'} onOpen={colFilter.openFilterFor} />
                <FilterTh label="Business Unit" colKey="businessUnit" active={Boolean(colFilter.filters.businessUnit)} isOpen={colFilter.openColKey === 'businessUnit'} onOpen={colFilter.openFilterFor} />
                <FilterTh label="Firm" colKey="firm" active={Boolean(colFilter.filters.firm)} isOpen={colFilter.openColKey === 'firm'} onOpen={colFilter.openFilterFor} />
                <FilterTh label={isSale ? 'Customer' : 'Supplier'} colKey="partyName" active={Boolean(colFilter.filters.partyName)} isOpen={colFilter.openColKey === 'partyName'} onOpen={colFilter.openFilterFor} />
                <FilterTh label="Type" colKey="typeLabel" active={Boolean(colFilter.filters.typeLabel)} isOpen={colFilter.openColKey === 'typeLabel'} onOpen={colFilter.openFilterFor} />
                <FilterTh label="Payment Mode" colKey="mode" active={Boolean(colFilter.filters.mode)} isOpen={colFilter.openColKey === 'mode'} onOpen={colFilter.openFilterFor} />
                <FilterTh label="Total" colKey="total" align="right" active={Boolean(colFilter.filters.total)} isOpen={colFilter.openColKey === 'total'} onOpen={colFilter.openFilterFor} />
                <FilterTh label={isSale ? 'Received' : 'Paid'} colKey="receivedOrPaid" align="right" active={Boolean(colFilter.filters.receivedOrPaid)} isOpen={colFilter.openColKey === 'receivedOrPaid'} onOpen={colFilter.openFilterFor} />
                <FilterTh label="Balance" colKey="balance" align="right" active={Boolean(colFilter.filters.balance)} isOpen={colFilter.openColKey === 'balance'} onOpen={colFilter.openFilterFor} />
                <FilterTh label="Status" colKey="status" align="center" active={Boolean(colFilter.filters.status)} isOpen={colFilter.openColKey === 'status'} onOpen={colFilter.openFilterFor} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400">
                    No {kind} records found for selected filters.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-900">
                      {r.invNo}
                      {r.isUnbilled && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[9px] font-semibold">
                          Direct
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.date}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                        {r.businessUnit}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{r.firm}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{r.partyName}</td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${r.typeLabel === 'Cash' ? 'bg-emerald-50 text-emerald-700' : r.typeLabel === 'COD' ? 'bg-indigo-50 text-indigo-700' : 'bg-amber-50 text-amber-700'}`}>
                        {r.typeLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-col gap-0.5">
                        <PaymentModeBadges modes={r.modes} modeLabel={r.modeLabel} currency={biz.currency} showAmounts />
                        {r.linkedPaymentRefs.length > 0 && (
                          <span className="text-[10px] text-slate-400 font-mono-num">
                            Linked: {r.linkedPaymentRefs.join(', ')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.total)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-emerald-700">{formatCurrency(biz.currency, r.receivedOrPaid)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-amber-700">{formatCurrency(biz.currency, r.balance)}</td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${r.isPaid ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                        {r.isPaid ? 'Paid' : 'Unpaid'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {colFilter.popover}
    </div>
  );
};

/* 3. DAY BOOK */
export const DayBookPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [selectedDate, setSelectedDate] = useState(todayStr());

  const entries = useMemo(() => {
    const rows: {
      id: string;
      ref: string;
      businessUnit: BusinessModuleSource;
      type: string;
      firm: string;
      party: string;
      amount: number;
      received: number;
      paid: number;
      bankAmt: number;
    }[] = [];

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled' || inv.date !== selectedDate) continue;
      if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown)) continue;
      const businessUnit = getInvoiceBusinessSource(inv, biz);
      const rec = getInvoiceReceivedAmount(inv);
      const sp = splitInvoiceCashBank(inv, ctx.bankNames, biz);
      const isPos = inv.type === 'sale' && Boolean(inv.shiftId || inv.salesperson);
      rows.push({
        id: inv.id,
        ref: inv.invNo,
        businessUnit,
        type: inv.type === 'purchase' ? 'Purchase' : isPos ? 'Pos' : 'Sale',
        firm: getFirmDisplayName(firms, inv.firmId, inv.firmName),
        party: inv.partyName,
        amount: inv.grandTotal,
        received: inv.type === 'sale' ? rec : 0,
        paid: inv.type === 'purchase' ? rec : 0,
        bankAmt: sp.bank,
      });
    }

    for (const exp of biz.expenses) {
      if (exp.date !== selectedDate) continue;
      if (!matchesFirmFilter(exp, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(exp.godown)) continue;
      const sp = splitExpenseCashBank(exp, ctx.bankNames, biz);
      const paid = sp.cash + sp.bank + sp.pettyCash;
      rows.push({
        id: exp.id,
        ref: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
        businessUnit: getExpenseBusinessSource(exp),
        type: 'Expense',
        firm: getFirmDisplayName(firms, exp.firmId, exp.firmName),
        party: exp.partyName || exp.category,
        amount: exp.amount,
        received: 0,
        paid,
        bankAmt: sp.bank,
      });
    }

    for (const p of biz.payments) {
      if (p.date !== selectedDate) continue;
      if (!matchesFirmFilter(p, firmFilter, firms)) continue;
      const sp = splitPaymentCashBank(p, ctx.bankNames, biz);
      rows.push({
        id: p.id,
        ref: p.receiptNo ? `#${p.receiptNo}` : p.id.slice(-5).toUpperCase(),
        businessUnit: getPaymentBusinessSource(p, biz),
        type: p.type === 'Received' ? 'Payment In' : 'Payment Out',
        firm: getFirmDisplayName(firms, p.firmId, p.firmName),
        party: p.deliveryCompanyName || p.partyName,
        amount: p.amount,
        received: p.type === 'Received' ? p.amount : 0,
        paid: p.type === 'Paid' ? p.amount : 0,
        bankAmt: sp.bank,
      });
    }

    // Unbilled same-day module orders / bookings / supplier bills
    for (const tb of biz.travelBookings || []) {
      if (tb.status === 'Cancelled' || tb.linkedInvoiceId || tb.date !== selectedDate) continue;
      if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
      rows.push({
        id: `tb_${tb.id}`,
        ref: tb.bookingNo || `TRV-${tb.id.slice(-4).toUpperCase()}`,
        businessUnit: 'Travel Agency',
        type: 'Direct Booking',
        firm: getFirmDisplayName(firms, tb.firmId, tb.firmName),
        party: tb.partyName || 'Travel Guest',
        amount: Number(tb.totalAmount) || 0,
        received: Number(tb.paidAmount) || 0,
        paid: 0,
        bankAmt: 0,
      });
    }
    for (const sb of biz.travelSupplierBills || []) {
      if (sb.date !== selectedDate) continue;
      rows.push({
        id: `tsb_${sb.id}`,
        ref: sb.invoiceNo || `SUP-${sb.id.slice(-4).toUpperCase()}`,
        businessUnit: 'Travel Agency',
        type: 'Supplier Bill',
        firm: getFirmDisplayName(firms),
        party: sb.supplierName || 'Travel Supplier',
        amount: Number(sb.totalCost) || 0,
        received: 0,
        paid: Number(sb.paidAmount) || 0,
        bankAmt: 0,
      });
    }
    for (const ro of biz.restaurantOrders || []) {
      if (ro.status === 'cancelled' || ro.linkedInvoiceId || ro.date !== selectedDate || (Number(ro.grandTotal) || 0) <= 0) continue;
      rows.push({
        id: `ro_${ro.id}`,
        ref: ro.orderNo,
        businessUnit: 'Restaurant',
        type: 'Direct Order',
        firm: getFirmDisplayName(firms),
        party: ro.customerName || 'Walk-in Guest',
        amount: Number(ro.grandTotal) || 0,
        received: Number(ro.paidAmount) || 0,
        paid: 0,
        bankAmt: 0,
      });
    }
    for (const po of biz.pizzaOrders || []) {
      if (po.stage === 'cancelled' || po.linkedInvoiceId || po.date !== selectedDate || (Number(po.grandTotal) || 0) <= 0) continue;
      rows.push({
        id: `po_${po.id}`,
        ref: po.orderNo,
        businessUnit: 'Pizza Shop',
        type: 'Pizza Order',
        firm: getFirmDisplayName(firms),
        party: po.customerName || 'Walk-in Guest',
        amount: Number(po.grandTotal) || 0,
        received: Number(po.paidAmount) || 0,
        paid: 0,
        bankAmt: po.payMode === 'bank' ? Number(po.paidAmount) || 0 : 0,
      });
    }
    for (const pj of biz.printingJobs || []) {
      if (pj.stage === 'cancelled' || pj.linkedInvoiceId || pj.date !== selectedDate || (Number(pj.grandTotal) || 0) <= 0) continue;
      rows.push({
        id: `pj_${pj.id}`,
        ref: pj.jobNo,
        businessUnit: 'Printing Press',
        type: 'Print Job',
        firm: getFirmDisplayName(firms),
        party: pj.customerName || 'Client',
        amount: Number(pj.grandTotal) || 0,
        received: Number(pj.advancePaid) || 0,
        paid: 0,
        bankAmt: 0,
      });
    }

    return rows.filter((r) => ctx.matchesBusinessUnit(r.businessUnit));
  }, [biz, selectedDate, firmFilter, firms, ctx]);

  const dayGetters = useMemo(
    () => ({
      ref: (r: (typeof entries)[number]) => r.ref,
      businessUnit: (r: (typeof entries)[number]) => r.businessUnit,
      type: (r: (typeof entries)[number]) => r.type,
      firm: (r: (typeof entries)[number]) => r.firm,
      party: (r: (typeof entries)[number]) => r.party,
      amount: (r: (typeof entries)[number]) => formatCurrency(biz.currency, r.amount),
      received: (r: (typeof entries)[number]) => formatCurrency(biz.currency, r.received),
      paid: (r: (typeof entries)[number]) => formatCurrency(biz.currency, r.paid),
    }),
    [biz.currency]
  );

  const dayFilter = useColumnFilters(entries, dayGetters);
  const visibleEntries = dayFilter.rows;

  const totals = useMemo(() => {
    let salesIncome = 0;
    let purchaseExp = 0;
    let bank = 0;
    for (const r of visibleEntries) {
      salesIncome += r.received;
      purchaseExp += r.paid;
      bank += r.bankAmt;
    }
    return {
      count: visibleEntries.length,
      salesIncome,
      purchaseExp,
      netCashFlow: salesIncome - purchaseExp,
      bank,
    };
  }, [visibleEntries]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Day Book"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            `Day_Book_${selectedDate}`,
            ['Ref #', 'Business Unit', 'Type', 'Firm', 'Party', 'Amount', 'Received', 'Paid'],
            visibleEntries.map((e) => [e.ref, e.businessUnit, e.type, e.firm, e.party, e.amount.toFixed(2), e.received.toFixed(2), e.paid.toFixed(2)])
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
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono-num font-semibold"
          />
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <KpiTile label="Total Transactions" value={totals.count} />
        <KpiTile label="Sales / Inflow" value={formatCurrency(biz.currency, totals.salesIncome)} tone="emerald" />
        <KpiTile label="Purchase / Expenses" value={formatCurrency(biz.currency, totals.purchaseExp)} tone="blue" />
        <KpiTile label="Net Cash Flow" value={formatCurrency(biz.currency, totals.netCashFlow)} tone={totals.netCashFlow >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Bank" value={formatCurrency(biz.currency, totals.bank)} tone="blue" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            Transactions for {selectedDate} ({visibleEntries.length})
          </span>
          <ActiveColumnFilterBar
            activeCount={dayFilter.activeCount}
            visibleCount={visibleEntries.length}
            totalCount={entries.length}
            onClear={dayFilter.clearAll}
          />
        </div>
        <div className="overflow-x-auto">
          <table data-native-col-filter="true" className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <FilterTh label="Invoice #" colKey="ref" active={Boolean(dayFilter.filters.ref)} isOpen={dayFilter.openColKey === 'ref'} onOpen={dayFilter.openFilterFor} />
                <FilterTh label="Business Unit" colKey="businessUnit" active={Boolean(dayFilter.filters.businessUnit)} isOpen={dayFilter.openColKey === 'businessUnit'} onOpen={dayFilter.openFilterFor} />
                <FilterTh label="Type" colKey="type" active={Boolean(dayFilter.filters.type)} isOpen={dayFilter.openColKey === 'type'} onOpen={dayFilter.openFilterFor} />
                <FilterTh label="Firm" colKey="firm" active={Boolean(dayFilter.filters.firm)} isOpen={dayFilter.openColKey === 'firm'} onOpen={dayFilter.openFilterFor} />
                <FilterTh label="Party" colKey="party" active={Boolean(dayFilter.filters.party)} isOpen={dayFilter.openColKey === 'party'} onOpen={dayFilter.openFilterFor} />
                <FilterTh label="Amount" colKey="amount" align="right" active={Boolean(dayFilter.filters.amount)} isOpen={dayFilter.openColKey === 'amount'} onOpen={dayFilter.openFilterFor} />
                <FilterTh label="Received" colKey="received" align="right" active={Boolean(dayFilter.filters.received)} isOpen={dayFilter.openColKey === 'received'} onOpen={dayFilter.openFilterFor} />
                <FilterTh label="Paid" colKey="paid" align="right" active={Boolean(dayFilter.filters.paid)} isOpen={dayFilter.openColKey === 'paid'} onOpen={dayFilter.openFilterFor} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No transactions recorded on {selectedDate}.
                  </td>
                </tr>
              ) : (
                visibleEntries.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-900">{r.ref}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                        {r.businessUnit}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700">
                        {r.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{r.firm}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{r.party}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.amount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-emerald-700">{formatCurrency(biz.currency, r.received)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-amber-700">{formatCurrency(biz.currency, r.paid)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {dayFilter.popover}
    </div>
  );
};

/* 4. ALL TRANSACTIONS */
export const AllTransactionsPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [txnTypeFilter, setTxnTypeFilter] = useState<string>('all');
  const [payModeFilter, setPayModeFilter] = useState<PaymentModeFilterValue>('all');

  const rows = useMemo(() => {
    type Row = {
      id: string;
      docNo: string;
      date: string;
      businessUnit: BusinessModuleSource;
      firm: string;
      type: string;
      party: string;
      amount: number;
      received: number;
      paid: number;
      balance: number;
      status: string;
      bank: number;
      cash: number;
      pettyCash: number;
      modeLabel: string;
      modes: PaymentModeTag[];
    };
    const list: Row[] = [];

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown)) continue;
      if (!ctx.matchesDate(inv.date)) continue;
      const businessUnit = getInvoiceBusinessSource(inv, biz);
      const isPos = inv.type === 'sale' && Boolean(inv.shiftId || inv.salesperson);
      const tLabel = inv.type === 'purchase' ? 'Purchase' : isPos ? 'Pos' : 'Sale';
      const rec = getInvoiceReceivedAmount(inv);
      const sp = splitInvoiceCashBank(inv, ctx.bankNames, biz);
      const bal = Math.max(0, inv.grandTotal - rec);
      list.push({
        id: inv.id,
        docNo: inv.invNo,
        date: inv.date,
        businessUnit,
        firm: getFirmDisplayName(firms, inv.firmId, inv.firmName),
        type: tLabel,
        party: inv.partyName,
        amount: inv.grandTotal,
        received: inv.type === 'sale' ? rec : 0,
        paid: inv.type === 'purchase' ? rec : 0,
        balance: bal,
        status: bal <= 0.01 ? 'Paid' : rec > 0.01 ? 'Partial' : 'Unpaid',
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }

    for (const doc of biz.salesDocs || []) {
      if (doc.status === 'Cancelled') continue;
      if (doc.docType !== 'sale_return' && doc.docType !== 'purchase_return') continue;
      if (!matchesFirmFilter(doc, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(doc.godown)) continue;
      if (!ctx.matchesDate(doc.date)) continue;
      const isSr = doc.docType === 'sale_return';
      const paid = Number(doc.paidAmount) || 0;
      const isBank = classifyPaymentMethod(doc.payMode || 'cash', ctx.bankNames, biz) === 'bank';
      const sp = buildSplitFromModeLabel(
        paid > 0 ? (isBank ? 'Bank' : 'Cash') : 'Credit',
        isBank ? 0 : paid,
        isBank ? paid : 0
      );
      list.push({
        id: doc.id,
        docNo: doc.docNo,
        date: doc.date,
        businessUnit: getSalesDocBusinessSource(doc, biz),
        firm: getFirmDisplayName(firms, doc.firmId, doc.firmName),
        type: isSr ? 'Sale Return' : 'Purchase Return',
        party: doc.partyName,
        amount: doc.grandTotal,
        received: !isSr ? paid : 0,
        paid: isSr ? paid : 0,
        balance: Math.max(0, doc.grandTotal - paid),
        status: doc.status,
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }

    for (const exp of biz.expenses) {
      if (!matchesFirmFilter(exp, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(exp.godown)) continue;
      if (!ctx.matchesDate(exp.date)) continue;
      const sp = splitExpenseCashBank(exp, ctx.bankNames, biz);
      const paidAmt = sp.cash + sp.bank + sp.pettyCash;
      const bal = Math.max(0, exp.amount - paidAmt);
      list.push({
        id: exp.id,
        docNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
        date: exp.date,
        businessUnit: getExpenseBusinessSource(exp),
        firm: getFirmDisplayName(firms, exp.firmId, exp.firmName),
        type: 'Expense',
        party: exp.partyName || exp.category,
        amount: exp.amount,
        received: 0,
        paid: paidAmt,
        balance: bal,
        status: bal <= 0.01 ? 'Paid' : paidAmt > 0.01 ? 'Partial' : 'Unpaid',
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }

    for (const p of biz.payments) {
      if (!matchesFirmFilter(p, firmFilter, firms)) continue;
      if (!ctx.matchesDate(p.date)) continue;
      const sp = splitPaymentCashBank(p, ctx.bankNames, biz);
      list.push({
        id: p.id,
        docNo: p.receiptNo ? `#${p.receiptNo}` : p.id.slice(-5).toUpperCase(),
        date: p.date,
        businessUnit: getPaymentBusinessSource(p, biz),
        firm: getFirmDisplayName(firms, p.firmId, p.firmName),
        type: p.type === 'Received' ? 'Payment In' : 'Payment Out',
        party: p.deliveryCompanyName || p.partyName,
        amount: p.amount,
        received: p.type === 'Received' ? p.amount : 0,
        paid: p.type === 'Paid' ? p.amount : 0,
        balance: 0,
        status: 'Paid',
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }

    // Direct / Unbilled module records
    for (const tb of biz.travelBookings || []) {
      if (tb.status === 'Cancelled' || tb.linkedInvoiceId || !ctx.matchesDate(tb.date)) continue;
      if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
      const tot = Number(tb.totalAmount) || 0;
      const paid = Math.min(tot, Number(tb.paidAmount) || 0);
      const bal = Math.max(0, tot - paid);
      const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
      list.push({
        id: `tb_${tb.id}`,
        docNo: tb.bookingNo || `TRV-${tb.id.slice(-4).toUpperCase()}`,
        date: tb.date,
        businessUnit: 'Travel Agency',
        firm: getFirmDisplayName(firms, tb.firmId, tb.firmName),
        type: 'Direct Order',
        party: tb.partyName || 'Travel Guest',
        amount: tot,
        received: paid,
        paid: 0,
        balance: bal,
        status: bal <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Unpaid',
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }
    for (const sb of biz.travelSupplierBills || []) {
      if (!ctx.matchesDate(sb.date)) continue;
      const tot = Number(sb.totalCost) || 0;
      const paid = Math.min(tot, Number(sb.paidAmount) || 0);
      const bal = Math.max(0, tot - paid);
      const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
      list.push({
        id: `tsb_${sb.id}`,
        docNo: sb.invoiceNo || `SUP-${sb.id.slice(-4).toUpperCase()}`,
        date: sb.date,
        businessUnit: 'Travel Agency',
        firm: getFirmDisplayName(firms),
        type: 'Purchase',
        party: sb.supplierName || 'Travel Supplier',
        amount: tot,
        received: 0,
        paid,
        balance: bal,
        status: bal <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Unpaid',
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }
    for (const ro of biz.restaurantOrders || []) {
      if (ro.status === 'cancelled' || ro.linkedInvoiceId || !ctx.matchesDate(ro.date) || (Number(ro.grandTotal) || 0) <= 0) continue;
      const tot = Number(ro.grandTotal) || 0;
      const paid = Math.min(tot, Number(ro.paidAmount) || 0);
      const bal = Math.max(0, tot - paid);
      const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
      list.push({
        id: `ro_${ro.id}`,
        docNo: ro.orderNo,
        date: ro.date,
        businessUnit: 'Restaurant',
        firm: getFirmDisplayName(firms),
        type: 'Direct Order',
        party: ro.customerName || 'Walk-in Guest',
        amount: tot,
        received: paid,
        paid: 0,
        balance: bal,
        status: bal <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Unpaid',
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }
    for (const po of biz.pizzaOrders || []) {
      if (po.stage === 'cancelled' || po.linkedInvoiceId || !ctx.matchesDate(po.date) || (Number(po.grandTotal) || 0) <= 0) continue;
      const tot = Number(po.grandTotal) || 0;
      const paid = Math.min(tot, Number(po.paidAmount) || 0);
      const bal = Math.max(0, tot - paid);
      const isBank = po.payMode === 'bank';
      const isCod = po.payMode === 'cod';
      const sp = buildSplitFromModeLabel(
        isCod ? 'COD' : isBank ? 'Bank' : paid > 0 ? 'Cash' : 'Credit',
        isBank ? 0 : paid,
        isBank ? paid : 0,
        0,
        isCod
      );
      list.push({
        id: `po_${po.id}`,
        docNo: po.orderNo,
        date: po.date,
        businessUnit: 'Pizza Shop',
        firm: getFirmDisplayName(firms),
        type: 'Direct Order',
        party: po.customerName || 'Walk-in Guest',
        amount: tot,
        received: paid,
        paid: 0,
        balance: bal,
        status: bal <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Unpaid',
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }
    for (const pj of biz.printingJobs || []) {
      if (pj.stage === 'cancelled' || pj.linkedInvoiceId || !ctx.matchesDate(pj.date) || (Number(pj.grandTotal) || 0) <= 0) continue;
      const tot = Number(pj.grandTotal) || 0;
      const paid = Math.min(tot, Number(pj.advancePaid) || 0);
      const bal = Math.max(0, tot - paid);
      const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
      list.push({
        id: `pj_${pj.id}`,
        docNo: pj.jobNo,
        date: pj.date,
        businessUnit: 'Printing Press',
        firm: getFirmDisplayName(firms),
        type: 'Direct Order',
        party: pj.customerName || 'Client',
        amount: tot,
        received: paid,
        paid: 0,
        balance: bal,
        status: bal <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Unpaid',
        bank: sp.bank,
        cash: sp.cash,
        pettyCash: sp.pettyCash,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
      });
    }

    return list
      .filter((r) => ctx.matchesBusinessUnit(r.businessUnit))
      .filter((r) => txnTypeFilter === 'all' || r.type.toLowerCase() === txnTypeFilter.toLowerCase())
      .filter((r) => matchesPaymentModeFilter(r, payModeFilter))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [biz, firmFilter, firms, ctx, txnTypeFilter, payModeFilter]);

  const allTxnGetters = useMemo(
    () => ({
      docNo: (r: (typeof rows)[number]) => r.docNo,
      date: (r: (typeof rows)[number]) => r.date,
      businessUnit: (r: (typeof rows)[number]) => r.businessUnit,
      firm: (r: (typeof rows)[number]) => r.firm,
      type: (r: (typeof rows)[number]) => r.type,
      party: (r: (typeof rows)[number]) => r.party,
      mode: (r: (typeof rows)[number]) => getSplitModeFilterTokens(r.modeLabel, r.modes),
      amount: (r: (typeof rows)[number]) => formatCurrency(biz.currency, r.amount),
      received: (r: (typeof rows)[number]) => (r.received > 0 ? formatCurrency(biz.currency, r.received) : '—'),
      paid: (r: (typeof rows)[number]) => (r.paid > 0 ? formatCurrency(biz.currency, r.paid) : '—'),
      balance: (r: (typeof rows)[number]) => (r.balance > 0 ? formatCurrency(biz.currency, r.balance) : '—'),
      status: (r: (typeof rows)[number]) => r.status,
    }),
    [biz.currency]
  );

  const allTxnFilter = useColumnFilters(rows, allTxnGetters);
  const visibleRows = allTxnFilter.rows;

  const totals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    let bank = 0;
    let cash = 0;
    let pettyCash = 0;
    for (const r of visibleRows) {
      inflow += r.received;
      outflow += r.paid;
      bank += r.bank;
      cash += r.cash;
      pettyCash += r.pettyCash;
    }
    return {
      count: visibleRows.length,
      inflow,
      outflow,
      net: inflow - outflow,
      bank,
      cash,
      pettyCash,
    };
  }, [visibleRows]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="All Transactions"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'All_Transactions',
            ['Document #', 'Date', 'Business Unit', 'Firm', 'Type', 'Party', 'Payment Mode', 'Cash', 'Bank', 'Petty Cash', 'Amount', 'Received', 'Paid', 'Balance', 'Status'],
            visibleRows.map((r) => [
              r.docNo,
              r.date,
              r.businessUnit,
              r.firm,
              r.type,
              r.party,
              r.modeLabel,
              r.cash.toFixed(2),
              r.bank.toFixed(2),
              r.pettyCash.toFixed(2),
              r.amount.toFixed(2),
              r.received.toFixed(2),
              r.paid.toFixed(2),
              r.balance.toFixed(2),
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
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={txnTypeFilter}
              onChange={(e) => setTxnTypeFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Transaction</option>
              <option value="Pos">POS</option>
              <option value="Sale">Sale</option>
              <option value="Direct Order">Direct Order</option>
              <option value="Purchase">Purchase</option>
              <option value="Sale Return">Sale Return</option>
              <option value="Purchase Return">Purchase Return</option>
              <option value="Expense">Expense</option>
              <option value="Payment In">Payment In</option>
              <option value="Payment Out">Payment Out</option>
            </select>
            <select
              value={payModeFilter}
              onChange={(e) => setPayModeFilter(e.target.value as PaymentModeFilterValue)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Payment Modes</option>
              <option value="cash">Cash</option>
              <option value="bank">Bank</option>
              <option value="cash_bank">Cash + Bank Split</option>
              <option value="petty">Petty Cash</option>
              <option value="cod">COD</option>
              <option value="credit">Credit / Unpaid</option>
            </select>
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <KpiTile label="Total Transactions" value={totals.count} />
        <KpiTile label="Total Inflow" value={formatCurrency(biz.currency, totals.inflow)} tone="emerald" />
        <KpiTile label="Total Outflow" value={formatCurrency(biz.currency, totals.outflow)} tone="blue" />
        <KpiTile label="Net Cash Flow" value={formatCurrency(biz.currency, totals.net)} tone={totals.net >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Bank" value={formatCurrency(biz.currency, totals.bank)} tone="blue" />
        <KpiTile label="Cash" value={formatCurrency(biz.currency, totals.cash)} tone="emerald" />
        <KpiTile label="Petty Cash" value={formatCurrency(biz.currency, totals.pettyCash)} tone="indigo" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            All Transactions ({visibleRows.length})
          </span>
          <ActiveColumnFilterBar
            activeCount={allTxnFilter.activeCount}
            visibleCount={visibleRows.length}
            totalCount={rows.length}
            onClear={allTxnFilter.clearAll}
          />
        </div>
        <div className="overflow-x-auto">
          <table data-native-col-filter="true" className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <FilterTh label="Document #" colKey="docNo" active={Boolean(allTxnFilter.filters.docNo)} isOpen={allTxnFilter.openColKey === 'docNo'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Date" colKey="date" active={Boolean(allTxnFilter.filters.date)} isOpen={allTxnFilter.openColKey === 'date'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Business Unit" colKey="businessUnit" active={Boolean(allTxnFilter.filters.businessUnit)} isOpen={allTxnFilter.openColKey === 'businessUnit'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Firm" colKey="firm" active={Boolean(allTxnFilter.filters.firm)} isOpen={allTxnFilter.openColKey === 'firm'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Type" colKey="type" active={Boolean(allTxnFilter.filters.type)} isOpen={allTxnFilter.openColKey === 'type'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Party" colKey="party" active={Boolean(allTxnFilter.filters.party)} isOpen={allTxnFilter.openColKey === 'party'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Payment Mode" colKey="mode" active={Boolean(allTxnFilter.filters.mode)} isOpen={allTxnFilter.openColKey === 'mode'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Amount" colKey="amount" align="right" active={Boolean(allTxnFilter.filters.amount)} isOpen={allTxnFilter.openColKey === 'amount'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Received" colKey="received" align="right" active={Boolean(allTxnFilter.filters.received)} isOpen={allTxnFilter.openColKey === 'received'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Paid" colKey="paid" align="right" active={Boolean(allTxnFilter.filters.paid)} isOpen={allTxnFilter.openColKey === 'paid'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Balance" colKey="balance" align="right" active={Boolean(allTxnFilter.filters.balance)} isOpen={allTxnFilter.openColKey === 'balance'} onOpen={allTxnFilter.openFilterFor} />
                <FilterTh label="Status" colKey="status" align="center" active={Boolean(allTxnFilter.filters.status)} isOpen={allTxnFilter.openColKey === 'status'} onOpen={allTxnFilter.openFilterFor} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-slate-400">
                    No transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-900">{r.docNo}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.date}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 whitespace-nowrap">
                        {r.businessUnit}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{r.firm}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700">
                        {r.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">{r.party}</td>
                    <td className="py-2.5 px-3">
                      <PaymentModeBadges modes={r.modes} modeLabel={r.modeLabel} currency={biz.currency} showAmounts />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.amount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-semibold">
                      {r.received > 0 ? formatCurrency(biz.currency, r.received) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-amber-700 font-semibold">
                      {r.paid > 0 ? formatCurrency(biz.currency, r.paid) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                      {r.balance > 0 ? formatCurrency(biz.currency, r.balance) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${r.status === 'Paid' ? 'bg-emerald-50 text-emerald-700' : r.status === 'Partial' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'}`}>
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
      {allTxnFilter.popover}
    </div>
  );
};

/* 5. PROFIT AND LOSS */
export const ProfitAndLossPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [viewMode, setViewMode] = useState<'paperbill' | 'accounting'>('paperbill');
  const [expandDirect, setExpandDirect] = useState(true);
  const [expandIndirect, setExpandIndirect] = useState(true);

  const data = useMemo(() => {
    const invs = biz.invoices.filter(
      (i) =>
        i.status !== 'Cancelled' &&
        matchesFirmFilter(i, firmFilter, firms) &&
        ctx.matchesGodown(i.godown) &&
        ctx.matchesDate(i.date) &&
        ctx.matchesBusinessUnit(getInvoiceBusinessSource(i, biz))
    );
    const docs = (biz.salesDocs || []).filter(
      (d) =>
        d.status !== 'Cancelled' &&
        matchesFirmFilter(d, firmFilter, firms) &&
        ctx.matchesGodown(d.godown) &&
        ctx.matchesDate(d.date) &&
        ctx.matchesBusinessUnit(getSalesDocBusinessSource(d, biz))
    );
    const exps = biz.expenses.filter(
      (e) =>
        matchesFirmFilter(e, firmFilter, firms) &&
        ctx.matchesGodown(e.godown) &&
        ctx.matchesDate(e.date) &&
        ctx.matchesBusinessUnit(getExpenseBusinessSource(e))
    );

    const moduleBreakdown = computeAllModulesBreakdown(ctx);
    const scopedModuleRows = moduleBreakdown.rows.filter((r) => ctx.matchesBusinessUnit(r.source));
    const pharmacyStockVal = computePharmacyStockValuation(biz);
    const restaurantKitchenStockVal = computeRestaurantKitchenStockValuation(biz);

    const sales = invs.filter((i) => i.type === 'sale').reduce((s, i) => s + i.grandTotal, 0);
    const unbilledModuleSales = scopedModuleRows.reduce((s, r) => s + r.unbilledSales, 0);
    const itemMap = new Map(biz.items.map((it) => [it.id, it]));
    let billedCogsPeriod = 0;
    for (const inv of invs) {
      if (inv.type === 'sale') {
        billedCogsPeriod += computeInvoiceCost(inv, itemMap, biz).cost;
      }
    }
    const totalScopedDirectCost = scopedModuleRows.reduce((s, r) => s + r.directCost, 0);
    const exactUnbilledCost = Math.max(0, totalScopedDirectCost - billedCogsPeriod);

    const saleReturns = docs.filter((d) => d.docType === 'sale_return').reduce((s, d) => s + d.grandTotal, 0);
    const purchases = invs.filter((i) => i.type === 'purchase').reduce((s, i) => s + i.grandTotal, 0);
    const purchaseReturns = docs.filter((d) => d.docType === 'purchase_return').reduce((s, d) => s + d.grandTotal, 0);

    const taxPayable = invs.filter((i) => i.type === 'sale').reduce((s, i) => s + (i.tax || i.invoiceTaxAmt || 0), 0);
    const taxReceivable = invs.filter((i) => i.type === 'purchase').reduce((s, i) => s + (i.tax || i.invoiceTaxAmt || 0), 0);

    const generalClosingStock = biz.items
      .filter((it) => it.type === 'product' && matchesFirmFilter(it, firmFilter, firms) && ctx.matchesGodown(it.location))
      .reduce((s, it) => s + (Number(it.stock) || 0) * (Number(it.buyPrice) || 0), 0);
    const closingStock =
      ctx.businessUnitFilter === 'all'
        ? generalClosingStock + pharmacyStockVal.costValue
        : ctx.businessUnitFilter === 'Product Sale'
          ? Math.max(0, generalClosingStock - restaurantKitchenStockVal.costValue)
          : ctx.businessUnitFilter === 'Pharmacy'
            ? pharmacyStockVal.costValue
            : ctx.businessUnitFilter === 'Restaurant'
              ? restaurantKitchenStockVal.costValue
              : 0;

    const cogsPeriod = billedCogsPeriod + exactUnbilledCost;
    const openingStock = Math.max(0, closingStock + cogsPeriod - purchases);

    const directKeywords = ['rent', 'light', 'store', 'internet', 'freight', 'delivery', 'transport', 'rack', 'board', 'utility', 'electricity'];
    const directCats: Record<string, number> = {};
    const indirectCats: Record<string, number> = {};
    let directTotal = 0;
    let indirectTotal = 0;

    for (const e of exps) {
      const cat = (e.category || 'General').toUpperCase();
      const isDirect = directKeywords.some((kw) => cat.toLowerCase().includes(kw));
      if (isDirect) {
        directTotal += e.amount;
        directCats[cat] = (directCats[cat] || 0) + e.amount;
      } else {
        indirectTotal += e.amount;
        indirectCats[cat] = (indirectCats[cat] || 0) + e.amount;
      }
    }

    const netSale = sales + unbilledModuleSales - saleReturns;
    const grossProfit =
      netSale -
      purchases +
      purchaseReturns -
      directTotal -
      taxPayable +
      taxReceivable -
      openingStock +
      closingStock;
    const netProfit = grossProfit - indirectTotal;

    return {
      sales,
      unbilledModuleSales,
      saleReturns,
      netSale,
      purchases,
      purchaseReturns,
      cogsPeriod,
      directTotal,
      directCats: Object.entries(directCats),
      indirectTotal,
      indirectCats: Object.entries(indirectCats),
      taxPayable,
      taxReceivable,
      openingStock,
      closingStock,
      grossProfit,
      netProfit,
      moduleRows: scopedModuleRows.filter((r) => r.txnCount > 0 || r.totalRevenue > 0),
    };
  }, [biz, firmFilter, firms, ctx]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Profit and Loss"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Profit_and_Loss',
            ['Particulars', 'Amount'],
            [
              ['Business Unit', ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter],
              ['Billed Sale (+)', data.sales.toFixed(2)],
              ['Unbilled Active Module Sales (+)', data.unbilledModuleSales.toFixed(2)],
              ['Credit Note / Return (-)', data.saleReturns.toFixed(2)],
              ['Purchase (-)', data.purchases.toFixed(2)],
              ['Debit Note / Return (+)', data.purchaseReturns.toFixed(2)],
              ['Direct Expenses (-)', data.directTotal.toFixed(2)],
              ['Opening Stock (-)', data.openingStock.toFixed(2)],
              ['Closing Stock (+)', data.closingStock.toFixed(2)],
              ['Gross Profit', data.grossProfit.toFixed(2)],
              ['Indirect Expenses (-)', data.indirectTotal.toFixed(2)],
              ['Net Profit', data.netProfit.toFixed(2)],
            ]
          )
        }
        extraRight={
          <div className="inline-flex items-center gap-2 text-xs bg-slate-100 rounded-lg px-2.5 py-1">
            <span className="text-slate-500 font-medium">View:</span>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                checked={viewMode === 'paperbill'}
                onChange={() => setViewMode('paperbill')}
              />
              <span className="font-semibold text-slate-800">Paperbill</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                checked={viewMode === 'accounting'}
                onChange={() => setViewMode('accounting')}
              />
              <span className="font-semibold text-slate-800">Accounting</span>
            </label>
          </div>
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
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiTile label="Net Sale" value={formatCurrency(biz.currency, data.netSale)} />
        <KpiTile label="Total COGS / Direct Cost" value={formatCurrency(biz.currency, data.cogsPeriod)} tone="amber" />
        <KpiTile label="Total Purchase" value={formatCurrency(biz.currency, data.purchases)} tone="blue" />
        <KpiTile label="Closing Stock" value={formatCurrency(biz.currency, data.closingStock)} tone="indigo" />
        <KpiTile label="Gross Profit" value={formatCurrency(biz.currency, data.grossProfit)} tone={data.grossProfit >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Net Profit" value={formatCurrency(biz.currency, data.netProfit)} tone={data.netProfit >= 0 ? 'emerald' : 'rose'} />
      </div>

      {viewMode === 'paperbill' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
            Paperbill View ({ctx.businessUnitFilter === 'all' ? 'All Business Units' : ctx.businessUnitFilter})
          </div>
          <table data-no-col-filter="true" className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-4 text-left">Particulars</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr><td className="py-2.5 px-4 font-semibold">Billed Sales (+)</td><td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">{formatCurrency(biz.currency, data.sales)}</td></tr>
              {data.unbilledModuleSales > 0 && (
                <tr><td className="py-2.5 px-4 font-semibold">Direct / Unbilled Module Orders (+)</td><td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">{formatCurrency(biz.currency, data.unbilledModuleSales)}</td></tr>
              )}
              <tr><td className="py-2.5 px-4 font-semibold">Credit Note / Return (-)</td><td className="py-2.5 px-4 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, data.saleReturns)}</td></tr>
              <tr><td className="py-2.5 px-4 font-semibold">Purchase (-)</td><td className="py-2.5 px-4 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, data.purchases)}</td></tr>
              <tr><td className="py-2.5 px-4 font-semibold">Debit Note / Return (+)</td><td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, data.purchaseReturns)}</td></tr>
              <tr className="bg-slate-50/70 cursor-pointer" onClick={() => setExpandDirect((v) => !v)}>
                <td className="py-2.5 px-4 font-semibold flex items-center gap-1.5">
                  {expandDirect ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  <span>Direct Expenses (-)</span>
                </td>
                <td className="py-2.5 px-4 text-right font-mono-num text-rose-600 font-semibold">{formatCurrency(biz.currency, data.directTotal)}</td>
              </tr>
              {expandDirect &&
                data.directCats.map(([cat, amt]) => (
                  <tr key={`d-${cat}`}>
                    <td className="py-2 pl-10 pr-4 text-slate-600">{cat}</td>
                    <td className="py-2 px-4 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, amt)}</td>
                  </tr>
                ))}
              <tr><td className="py-2.5 px-4 font-semibold">Tax Payable (-)</td><td className="py-2.5 px-4 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, data.taxPayable)}</td></tr>
              <tr><td className="py-2.5 px-4 font-semibold">Tax Receivable (+)</td><td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, data.taxReceivable)}</td></tr>
              <tr><td className="py-2.5 px-4 font-semibold">Opening Stock / Unpurchased Module Cost (-)</td><td className="py-2.5 px-4 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, data.openingStock)}</td></tr>
              <tr><td className="py-2.5 px-4 font-semibold">Closing Stock (+)</td><td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, data.closingStock)}</td></tr>
              <tr className="bg-slate-100 font-bold">
                <td className="py-2.5 px-4 text-slate-900">Gross Profit</td>
                <td className={`py-2.5 px-4 text-right font-mono-num ${data.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {formatCurrency(biz.currency, data.grossProfit)}
                </td>
              </tr>
              <tr className="bg-slate-50/70 cursor-pointer" onClick={() => setExpandIndirect((v) => !v)}>
                <td className="py-2.5 px-4 font-semibold flex items-center gap-1.5">
                  {expandIndirect ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  <span>Indirect Expenses (-)</span>
                </td>
                <td className="py-2.5 px-4 text-right font-mono-num text-rose-600 font-semibold">{formatCurrency(biz.currency, data.indirectTotal)}</td>
              </tr>
              {expandIndirect &&
                data.indirectCats.map(([cat, amt]) => (
                  <tr key={`i-${cat}`}>
                    <td className="py-2 pl-10 pr-4 text-slate-600">{cat}</td>
                    <td className="py-2 px-4 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, amt)}</td>
                  </tr>
                ))}
              <tr className={data.netProfit >= 0 ? 'bg-emerald-50 font-bold' : 'bg-rose-50 font-bold'}>
                <td className="py-3 px-4 text-slate-900 text-sm">Net Profit</td>
                <td className={`py-3 px-4 text-right font-mono-num text-sm ${data.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {formatCurrency(biz.currency, data.netProfit)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
              Debit (Cost &amp; Expenses)
            </div>
            <div className="p-4 space-y-2 text-xs">
              <div className="flex justify-between"><span>Opening Stock / Service Cost</span><span className="font-mono-num">{formatCurrency(biz.currency, data.openingStock)}</span></div>
              <div className="flex justify-between"><span>Purchases (Net)</span><span className="font-mono-num">{formatCurrency(biz.currency, Math.max(0, data.purchases - data.purchaseReturns))}</span></div>
              <div className="flex justify-between"><span>Direct Expenses</span><span className="font-mono-num">{formatCurrency(biz.currency, data.directTotal)}</span></div>
              <div className="flex justify-between"><span>Indirect Expenses</span><span className="font-mono-num">{formatCurrency(biz.currency, data.indirectTotal)}</span></div>
              {data.netProfit >= 0 && (
                <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-emerald-700">
                  <span>Net Profit</span>
                  <span className="font-mono-num">{formatCurrency(biz.currency, data.netProfit)}</span>
                </div>
              )}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
              Credit (Revenue &amp; Closing Stock)
            </div>
            <div className="p-4 space-y-2 text-xs">
              <div className="flex justify-between"><span>Sales (Net)</span><span className="font-mono-num">{formatCurrency(biz.currency, data.netSale)}</span></div>
              <div className="flex justify-between"><span>Closing Stock</span><span className="font-mono-num">{formatCurrency(biz.currency, data.closingStock)}</span></div>
              {data.netProfit < 0 && (
                <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-rose-700">
                  <span>Net Loss</span>
                  <span className="font-mono-num">{formatCurrency(biz.currency, Math.abs(data.netProfit))}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Business Unit Breakdown inside Profit & Loss */}
      {data.moduleRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">
              Business Unit Profit &amp; Loss Breakdown
            </span>
            {ctx.onNavigateTab && (
              <button
                type="button"
                onClick={() => ctx.onNavigateTab?.('module_overview')}
                className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                Open All Business Summary
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2 px-3">Business Unit</th>
                  <th className="py-2 px-3 text-right">Bills / Orders</th>
                  <th className="py-2 px-3 text-right">Total Sales</th>
                  <th className="py-2 px-3 text-right">Direct Cost (COGS)</th>
                  <th className="py-2 px-3 text-right">Gross Profit</th>
                  <th className="py-2 px-3 text-right">GP %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.moduleRows.map((m) => (
                  <tr key={m.source} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-bold text-slate-800">{m.source}</td>
                    <td className="py-2 px-3 text-right font-mono-num">{m.txnCount}</td>
                    <td className="py-2 px-3 text-right font-mono-num font-semibold">
                      {formatCurrency(biz.currency, m.totalRevenue)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num text-rose-600">
                      {formatCurrency(biz.currency, m.directCost)}
                    </td>
                    <td className={`py-2 px-3 text-right font-mono-num font-bold ${m.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCurrency(biz.currency, m.grossProfit)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num">{m.marginPct.toFixed(1)}%</td>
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

/* 6. BILL WISE PROFIT */
export const BillWiseProfitPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [includeUnbilled, setIncludeUnbilled] = useState(true);
  const [viewRow, setViewRow] = useState<{
    title: string;
    source: BusinessModuleSource;
    total: number;
    cost: number;
    lines: { name: string; qty: number; unit: string; sale: number; cost: number }[];
  } | null>(null);
  const itemMap = useMemo(() => new Map(biz.items.map((it) => [it.id, it])), [biz.items]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    type ProfitRow = {
      id: string;
      date: string;
      invNo: string;
      source: BusinessModuleSource;
      firm: string;
      partyName: string;
      sale: number;
      cost: number;
      profit: number;
      gpPct: number;
      incomplete: boolean;
      isUnbilled?: boolean;
      inv?: InvoiceRecord;
      lines?: { name: string; qty: number; unit: string; sale: number; cost: number }[];
    };
    const list: ProfitRow[] = [];

    for (const inv of biz.invoices) {
      if (inv.type !== 'sale' || inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown)) continue;
      if (!ctx.matchesDate(inv.date)) continue;
      const source = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(source)) continue;
      const { cost, incomplete } = computeInvoiceCost(inv, itemMap, biz);
      const profit = inv.grandTotal - cost;
      const gpPct = inv.grandTotal > 0 ? (profit / inv.grandTotal) * 100 : 0;
      list.push({
        id: inv.id,
        date: inv.date,
        invNo: inv.invNo,
        source,
        firm: getFirmDisplayName(firms, inv.firmId, inv.firmName),
        partyName: inv.partyName,
        sale: inv.grandTotal,
        cost,
        profit,
        gpPct,
        incomplete,
        inv,
      });
    }

    if (includeUnbilled) {
      const restMenuMap = new Map((biz.restaurantMenu || []).map((m) => [m.id, m]));
      const pizzaMenuMap = new Map((biz.pizzaMenu || []).map((m) => [m.id, m]));

      for (const tb of biz.travelBookings || []) {
        if (tb.status === 'Cancelled' || tb.linkedInvoiceId || !ctx.matchesDate(tb.date)) continue;
        if (!matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesBusinessUnit('Travel Agency')) continue;
        const sale = Number(tb.totalAmount) || 0;
        const cost = Number(tb.costAmount) || 0;
        const profit = sale - cost;
        list.push({
          id: `tb_${tb.id}`,
          date: tb.date,
          invNo: tb.bookingNo || `TRV-${tb.id.slice(-4).toUpperCase()}`,
          source: 'Travel Agency',
          firm: getFirmDisplayName(firms, tb.firmId, tb.firmName),
          partyName: tb.partyName || 'Travel Guest',
          sale,
          cost,
          profit,
          gpPct: sale > 0 ? (profit / sale) * 100 : 0,
          incomplete: cost <= 0,
          isUnbilled: true,
          lines: [{ name: tb.booking?.serviceCategory || 'Travel Booking', qty: 1, unit: 'SRV', sale, cost }],
        });
      }

      for (const ro of biz.restaurantOrders || []) {
        if (ro.status === 'cancelled' || ro.linkedInvoiceId || !ctx.matchesDate(ro.date) || (Number(ro.grandTotal) || 0) <= 0) continue;
        if (!ctx.matchesBusinessUnit('Restaurant')) continue;
        const lines = ro.items.map((it) => {
          const uc = Number(it.costPrice ?? restMenuMap.get(it.menuItemId)?.costPrice ?? 0) || 0;
          return { name: it.name, qty: it.qty, unit: 'SRV', sale: it.price * it.qty, cost: uc * it.qty };
        });
        const sale = Number(ro.grandTotal) || 0;
        const cost = lines.reduce((s, l) => s + l.cost, 0);
        const profit = sale - cost;
        list.push({
          id: `ro_${ro.id}`,
          date: ro.date,
          invNo: ro.orderNo,
          source: 'Restaurant',
          firm: getFirmDisplayName(firms),
          partyName: ro.customerName || 'Walk-in Guest',
          sale,
          cost,
          profit,
          gpPct: sale > 0 ? (profit / sale) * 100 : 0,
          incomplete: cost <= 0,
          isUnbilled: true,
          lines,
        });
      }

      for (const po of biz.pizzaOrders || []) {
        if (po.stage === 'cancelled' || po.linkedInvoiceId || !ctx.matchesDate(po.date) || (Number(po.grandTotal) || 0) <= 0) continue;
        if (!ctx.matchesBusinessUnit('Pizza Shop')) continue;
        const lines = po.items.map((it) => {
          const uc = Number(it.costPrice ?? pizzaMenuMap.get(it.menuItemId)?.costPrice ?? 0) || 0;
          return { name: `${it.name} (${it.size})`, qty: it.qty, unit: 'PCS', sale: it.unitPrice * it.qty, cost: uc * it.qty };
        });
        const sale = Number(po.grandTotal) || 0;
        const cost = lines.reduce((s, l) => s + l.cost, 0);
        const profit = sale - cost;
        list.push({
          id: `po_${po.id}`,
          date: po.date,
          invNo: po.orderNo,
          source: 'Pizza Shop',
          firm: getFirmDisplayName(firms),
          partyName: po.customerName || 'Walk-in Guest',
          sale,
          cost,
          profit,
          gpPct: sale > 0 ? (profit / sale) * 100 : 0,
          incomplete: cost <= 0,
          isUnbilled: true,
          lines,
        });
      }

      for (const pj of biz.printingJobs || []) {
        if (pj.stage === 'cancelled' || pj.linkedInvoiceId || !ctx.matchesDate(pj.date) || (Number(pj.grandTotal) || 0) <= 0) continue;
        if (!ctx.matchesBusinessUnit('Printing Press')) continue;
        const sale = Number(pj.grandTotal) || 0;
        const cost = Number(pj.materialCost) || 0;
        const profit = sale - cost;
        list.push({
          id: `pj_${pj.id}`,
          date: pj.date,
          invNo: pj.jobNo,
          source: 'Printing Press',
          firm: getFirmDisplayName(firms),
          partyName: pj.customerName || 'Client',
          sale,
          cost,
          profit,
          gpPct: sale > 0 ? (profit / sale) * 100 : 0,
          incomplete: cost <= 0,
          isUnbilled: true,
          lines: [{ name: pj.serviceName, qty: pj.qty, unit: pj.pricingUnit, sale, cost }],
        });
      }
    }

    return list
      .filter((r) => !q || r.invNo.toLowerCase().includes(q) || r.partyName.toLowerCase().includes(q) || r.source.toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [biz, firmFilter, firms, ctx, search, includeUnbilled, itemMap]);

  const bwpGetters = useMemo(
    () => ({
      date: (r: (typeof rows)[number]) => r.date,
      invNo: (r: (typeof rows)[number]) => r.invNo,
      source: (r: (typeof rows)[number]) => r.source,
      firm: (r: (typeof rows)[number]) => r.firm,
      partyName: (r: (typeof rows)[number]) => r.partyName,
      sale: (r: (typeof rows)[number]) => formatCurrency(biz.currency, r.sale),
      cost: (r: (typeof rows)[number]) => formatCurrency(biz.currency, r.cost),
      profit: (r: (typeof rows)[number]) => formatCurrency(biz.currency, r.profit),
      gpPct: (r: (typeof rows)[number]) => `${r.gpPct.toFixed(2)}%`,
      incomplete: (r: (typeof rows)[number]) => (r.incomplete ? 'Missing buy rate' : '—'),
    }),
    [biz.currency]
  );

  const bwpFilter = useColumnFilters(rows, bwpGetters);
  const visibleRows = bwpFilter.rows;

  const totals = useMemo(() => {
    let sale = 0;
    let cost = 0;
    let incompleteCount = 0;
    for (const r of visibleRows) {
      sale += r.sale;
      cost += r.cost;
      if (r.incomplete) incompleteCount += 1;
    }
    const profit = sale - cost;
    const gp = sale > 0 ? (profit / sale) * 100 : 0;
    return { sale, cost, profit, gp, incompleteCount };
  }, [visibleRows]);

  const openDetails = (r: (typeof rows)[number]) => {
    if (r.inv) {
      const inv = r.inv;
      const lines = inv.lines.map((ln) => {
        const it = itemMap.get(ln.itemId);
        let lnCost = (it ? Number(it.buyPrice) || 0 : 0) * (Number(ln.qty) || 0);
        if (lnCost <= 0) {
          const phSale = biz.pharmacySales?.find((s) => s.linkedInvoiceId === inv.id);
          const phLine = phSale?.lines.find((pl) => pl.medicineId === ln.itemId);
          if (phLine) lnCost = phLine.costPerUnit * phLine.unitsDeducted;
          const pzOrd = biz.pizzaOrders?.find((o) => o.linkedInvoiceId === inv.id);
          const pzLine = pzOrd?.items.find((pi) => pi.menuItemId === ln.itemId || ln.name.startsWith(pi.name));
          if (pzLine) lnCost = (pzLine.costPrice || 0) * pzLine.qty;
          const rsOrd = biz.restaurantOrders?.find((o) => o.linkedInvoiceId === inv.id);
          const rsLine = rsOrd?.items.find((ri) => ri.menuItemId === ln.itemId || ln.name.startsWith(ri.name));
          if (rsLine) lnCost = (rsLine.costPrice || 0) * rsLine.qty;
          const pjJob = biz.printingJobs?.find((j) => j.linkedInvoiceId === inv.id);
          if (pjJob && inv.lines.length === 1) lnCost = Number(pjJob.materialCost) || 0;
        }
        return { name: ln.name, qty: ln.qty, unit: ln.unit, sale: ln.total, cost: lnCost };
      });
      setViewRow({
        title: `Bill Profit Breakdown — #${inv.invNo} (${inv.partyName})`,
        source: r.source,
        total: inv.grandTotal,
        cost: r.cost,
        lines,
      });
      return;
    }
    setViewRow({
      title: `Order Profit Breakdown — #${r.invNo} (${r.partyName})`,
      source: r.source,
      total: r.sale,
      cost: r.cost,
      lines: r.lines || [],
    });
  };

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Bill Wise Profit"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Bill_Wise_Profit',
            ['Date', 'Invoice #', 'Business Unit', 'Firm', 'Party', 'Sale Amount', 'Cost', 'Profit/Loss', 'GP %'],
            visibleRows.map((r) => [
              r.date,
              r.invNo,
              r.source,
              r.firm,
              r.partyName,
              r.sale.toFixed(2),
              r.cost.toFixed(2),
              r.profit.toFixed(2),
              `${r.gpPct.toFixed(2)}%`,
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
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice/party"
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={includeUnbilled}
                onChange={(e) => setIncludeUnbilled(e.target.checked)}
              />
              <span>Include Direct/Unbilled Orders</span>
            </label>
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <KpiTile label="Total Sale Amount" value={formatCurrency(biz.currency, totals.sale)} />
        <KpiTile label="Total Cost" value={formatCurrency(biz.currency, totals.cost)} tone="amber" />
        <KpiTile label="Total Profit(+)/Loss(-)" value={formatCurrency(biz.currency, totals.profit)} tone={totals.profit >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Overall GP %" value={`${totals.gp.toFixed(2)}%`} tone="blue" />
        <KpiTile label="Cost Data Incomplete" value={`${totals.incompleteCount} bill(s)`} tone="amber" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            Profit on Sale Bills &amp; Orders ({visibleRows.length})
          </span>
          <ActiveColumnFilterBar
            activeCount={bwpFilter.activeCount}
            visibleCount={visibleRows.length}
            totalCount={rows.length}
            onClear={bwpFilter.clearAll}
          />
        </div>
        <div className="overflow-x-auto">
          <table data-native-col-filter="true" className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <FilterTh label="Date" colKey="date" active={Boolean(bwpFilter.filters.date)} isOpen={bwpFilter.openColKey === 'date'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="Invoice / Order #" colKey="invNo" active={Boolean(bwpFilter.filters.invNo)} isOpen={bwpFilter.openColKey === 'invNo'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="Business Unit" colKey="source" active={Boolean(bwpFilter.filters.source)} isOpen={bwpFilter.openColKey === 'source'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="Firm" colKey="firm" active={Boolean(bwpFilter.filters.firm)} isOpen={bwpFilter.openColKey === 'firm'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="Party" colKey="partyName" active={Boolean(bwpFilter.filters.partyName)} isOpen={bwpFilter.openColKey === 'partyName'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="Sale Amount" colKey="sale" align="right" active={Boolean(bwpFilter.filters.sale)} isOpen={bwpFilter.openColKey === 'sale'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="Cost" colKey="cost" align="right" active={Boolean(bwpFilter.filters.cost)} isOpen={bwpFilter.openColKey === 'cost'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="Profit(+)/Loss(-)" colKey="profit" align="right" active={Boolean(bwpFilter.filters.profit)} isOpen={bwpFilter.openColKey === 'profit'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="GP %" colKey="gpPct" align="right" active={Boolean(bwpFilter.filters.gpPct)} isOpen={bwpFilter.openColKey === 'gpPct'} onOpen={bwpFilter.openFilterFor} />
                <FilterTh label="Cost Note" colKey="incomplete" align="center" active={Boolean(bwpFilter.filters.incomplete)} isOpen={bwpFilter.openColKey === 'incomplete'} onOpen={bwpFilter.openFilterFor} />
                <th className="py-2.5 px-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400">
                    No bills or orders found for selected filters.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.date}</td>
                    <td className="py-2.5 px-3 font-mono-num font-semibold">
                      {r.invNo}
                      {r.isUnbilled && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[9px] font-semibold">
                          Direct
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">
                        {r.source}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{r.firm}</td>
                    <td className="py-2.5 px-3">{r.partyName}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.sale)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.cost)}</td>
                    <td className={`py-2.5 px-3 text-right font-mono-num font-semibold ${r.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCurrency(biz.currency, r.profit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{r.gpPct.toFixed(2)}%</td>
                    <td className="py-2.5 px-3 text-center text-amber-600">{r.incomplete ? 'Missing buy rate' : '—'}</td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDetails(r)}
                        className="text-indigo-600 font-semibold hover:underline cursor-pointer"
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
      {bwpFilter.popover}

      {viewRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">{viewRow.title}</h4>
              <button type="button" onClick={() => setViewRow(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-[65vh] overflow-y-auto">
              <div className="mb-3 flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs">
                <span className="font-semibold text-slate-700">Business Unit: {viewRow.source}</span>
                <span className="font-mono-num font-bold text-emerald-700">
                  Net Profit: {formatCurrency(biz.currency, viewRow.total - viewRow.cost)}
                </span>
              </div>
              <table data-no-col-filter="true" className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b text-slate-500">
                    <th className="py-2 px-2 text-left">Item</th>
                    <th className="py-2 px-2 text-right">Qty</th>
                    <th className="py-2 px-2 text-right">Sale</th>
                    <th className="py-2 px-2 text-right">Cost</th>
                    <th className="py-2 px-2 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewRow.lines.map((ln, idx) => {
                    const lnProfit = ln.sale - ln.cost;
                    return (
                      <tr key={idx}>
                        <td className="py-2 px-2 font-medium">{ln.name}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{ln.qty} {ln.unit}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{formatCurrency(biz.currency, ln.sale)}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{formatCurrency(biz.currency, ln.cost)}</td>
                        <td className={`py-2 px-2 text-right font-mono-num font-bold ${lnProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {formatCurrency(biz.currency, lnProfit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 7. CASH FLOW */
export const CashFlowPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [viewMode, setViewMode] = useState<'list' | 'day'>('list');
  const [showZero, setShowZero] = useState(false);

  const flowData = useMemo(() => {
    type CashEntry = {
      id: string;
      date: string;
      refNo: string;
      businessUnit: BusinessModuleSource;
      name: string;
      category: string;
      type: string;
      cashIn: number;
      cashOut: number;
    };

    const allEvents: CashEntry[] = [];

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown)) continue;
      const businessUnit = getInvoiceBusinessSource(inv, biz);
      const sp = splitInvoiceDirectCashBank(inv, ctx.bankNames, biz);
      const amt = sp.cash;
      const isPos = inv.type === 'sale' && Boolean(inv.shiftId || inv.salesperson);
      allEvents.push({
        id: inv.id,
        date: inv.date,
        refNo: inv.invNo,
        businessUnit,
        name: inv.partyName,
        category: inv.type === 'sale' ? 'Sale' : 'Purchase',
        type: inv.type === 'purchase' ? 'Purchase Bill' : isPos ? 'POS Sale' : 'Sale Invoice',
        cashIn: inv.type === 'sale' ? amt : 0,
        cashOut: inv.type === 'purchase' ? amt : 0,
      });
    }

    for (const exp of biz.expenses) {
      if (!matchesFirmFilter(exp, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(exp.godown)) continue;
      const sp = splitExpenseCashBank(exp, ctx.bankNames, biz);
      allEvents.push({
        id: exp.id,
        date: exp.date,
        refNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
        businessUnit: getExpenseBusinessSource(exp),
        name: exp.partyName || exp.category,
        category: 'Expense',
        type: exp.category,
        cashIn: 0,
        cashOut: sp.cash,
      });
    }

    for (const p of biz.payments) {
      if (!matchesFirmFilter(p, firmFilter, firms)) continue;
      const sp = splitPaymentCashBank(p, ctx.bankNames, biz);
      allEvents.push({
        id: p.id,
        date: p.date,
        refNo: p.receiptNo ? `#${p.receiptNo}` : p.id.slice(-5).toUpperCase(),
        businessUnit: getPaymentBusinessSource(p, biz),
        name: p.deliveryCompanyName || p.partyName,
        category: p.deliveryCompanyId ? 'COD Recovery' : 'Payment',
        type: p.type === 'Received' ? 'Payment In (Cash)' : 'Payment Out (Cash)',
        cashIn: p.type === 'Received' ? sp.cash : 0,
        cashOut: p.type === 'Paid' ? sp.cash : 0,
      });
    }

    // Unbilled module cash movements
    for (const tb of biz.travelBookings || []) {
      if (tb.status === 'Cancelled' || tb.linkedInvoiceId) continue;
      if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
      allEvents.push({
        id: `tb_${tb.id}`,
        date: tb.date,
        refNo: tb.bookingNo || `TRV-${tb.id.slice(-4).toUpperCase()}`,
        businessUnit: 'Travel Agency',
        name: tb.partyName || 'Travel Guest',
        category: 'Direct Booking',
        type: 'Travel Cash Receipt',
        cashIn: Number(tb.paidAmount) || 0,
        cashOut: 0,
      });
    }
    for (const sb of biz.travelSupplierBills || []) {
      allEvents.push({
        id: `tsb_${sb.id}`,
        date: sb.date,
        refNo: sb.invoiceNo || `SUP-${sb.id.slice(-4).toUpperCase()}`,
        businessUnit: 'Travel Agency',
        name: sb.supplierName || 'Travel Supplier',
        category: 'Supplier Bill',
        type: 'Travel Supplier Payment',
        cashIn: 0,
        cashOut: Number(sb.paidAmount) || 0,
      });
    }
    for (const ro of biz.restaurantOrders || []) {
      if (ro.status === 'cancelled' || ro.linkedInvoiceId) continue;
      allEvents.push({
        id: `ro_${ro.id}`,
        date: ro.date,
        refNo: ro.orderNo,
        businessUnit: 'Restaurant',
        name: ro.customerName || 'Walk-in Guest',
        category: 'Direct Order',
        type: 'Restaurant Cash Sale',
        cashIn: Number(ro.paidAmount) || 0,
        cashOut: 0,
      });
    }
    for (const po of biz.pizzaOrders || []) {
      if (po.stage === 'cancelled' || po.linkedInvoiceId || po.payMode === 'bank') continue;
      allEvents.push({
        id: `po_${po.id}`,
        date: po.date,
        refNo: po.orderNo,
        businessUnit: 'Pizza Shop',
        name: po.customerName || 'Walk-in Guest',
        category: 'Direct Order',
        type: 'Pizza Cash Sale',
        cashIn: Number(po.paidAmount) || 0,
        cashOut: 0,
      });
    }
    for (const pj of biz.printingJobs || []) {
      if (pj.stage === 'cancelled' || pj.linkedInvoiceId) continue;
      allEvents.push({
        id: `pj_${pj.id}`,
        date: pj.date,
        refNo: pj.jobNo,
        businessUnit: 'Printing Press',
        name: pj.customerName || 'Client',
        category: 'Direct Job',
        type: 'Printing Advance Cash',
        cashIn: Number(pj.advancePaid) || 0,
        cashOut: 0,
      });
    }

    const filteredEvents = allEvents
      .filter((ev) => ctx.matchesBusinessUnit(ev.businessUnit))
      .sort((a, b) => a.date.localeCompare(b.date));

    let openingBalance = 0;
    const inRange: (CashEntry & { runningBalance: number })[] = [];

    for (const ev of filteredEvents) {
      if (ctx.startDate && ev.date < ctx.startDate) {
        openingBalance += ev.cashIn - ev.cashOut;
      }
    }

    let running = openingBalance;
    let totalIn = 0;
    let totalOut = 0;

    for (const ev of filteredEvents) {
      if (!ctx.matchesDate(ev.date)) continue;
      if (!showZero && ev.cashIn === 0 && ev.cashOut === 0) continue;
      running += ev.cashIn - ev.cashOut;
      totalIn += ev.cashIn;
      totalOut += ev.cashOut;
      inRange.push({ ...ev, runningBalance: running });
    }

    const byDayMap: Record<string, { date: string; cashIn: number; cashOut: number; closing: number }> = {};
    for (const r of inRange) {
      if (!byDayMap[r.date]) {
        byDayMap[r.date] = { date: r.date, cashIn: 0, cashOut: 0, closing: r.runningBalance };
      }
      byDayMap[r.date].cashIn += r.cashIn;
      byDayMap[r.date].cashOut += r.cashOut;
      byDayMap[r.date].closing = r.runningBalance;
    }

    return {
      openingBalance,
      totalIn,
      totalOut,
      netFlow: totalIn - totalOut,
      closingBalance: openingBalance + totalIn - totalOut,
      rows: [...inRange].reverse(),
      dayRows: Object.values(byDayMap).sort((a, b) => b.date.localeCompare(a.date)),
    };
  }, [biz, firmFilter, firms, ctx, showZero]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Cash Flow"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Cash_Flow',
            ['Date', 'Reference No', 'Business Unit', 'Name', 'Category', 'Type', 'Cash In', 'Cash Out', 'Running Balance'],
            flowData.rows.map((r) => [
              r.date,
              r.refNo,
              r.businessUnit,
              r.name,
              r.category,
              r.type,
              r.cashIn.toFixed(2),
              r.cashOut.toFixed(2),
              r.runningBalance.toFixed(2),
            ])
          )
        }
        extraRight={
          <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 font-semibold cursor-pointer ${viewMode === 'list' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700'}`}
            >
              List View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`px-3 py-1.5 font-semibold cursor-pointer ${viewMode === 'day' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700'}`}
            >
              Day View
            </button>
          </div>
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
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-slate-700">
            <input
              type="checkbox"
              checked={showZero}
              onChange={(e) => setShowZero(e.target.checked)}
            />
            <span>Show zero amount transactions</span>
          </label>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <KpiTile label="Opening Balance" value={formatCurrency(biz.currency, flowData.openingBalance)} />
        <KpiTile label="Total Cash In" value={formatCurrency(biz.currency, flowData.totalIn)} tone="emerald" />
        <KpiTile label="Total Cash Out" value={formatCurrency(biz.currency, flowData.totalOut)} tone="rose" />
        <KpiTile label="Net Cash Flow" value={formatCurrency(biz.currency, flowData.netFlow)} tone={flowData.netFlow >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Closing Balance" value={formatCurrency(biz.currency, flowData.closingBalance)} tone="blue" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          {viewMode === 'list' ? `Cash Transactions (${flowData.rows.length})` : `Daily Cash Summary (${flowData.dayRows.length} days)`}
        </div>
        <div className="overflow-x-auto">
          {viewMode === 'list' ? (
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Reference No</th>
                  <th className="py-2.5 px-3">Business Unit</th>
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3 text-right">Cash In</th>
                  <th className="py-2.5 px-3 text-right">Cash Out</th>
                  <th className="py-2.5 px-3 text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flowData.rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      No cash flow entries found for selected filters.
                    </td>
                  </tr>
                ) : (
                  flowData.rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.date}</td>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{r.refNo}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">
                          {r.businessUnit}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">{r.name}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700">{r.category}</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{r.type}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-emerald-700">
                        {r.cashIn > 0 ? formatCurrency(biz.currency, r.cashIn) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-rose-600">
                        {r.cashOut > 0 ? formatCurrency(biz.currency, r.cashOut) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900">
                        {formatCurrency(biz.currency, r.runningBalance)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3 text-right">Cash In</th>
                  <th className="py-2.5 px-3 text-right">Cash Out</th>
                  <th className="py-2.5 px-3 text-right">Net Flow</th>
                  <th className="py-2.5 px-3 text-right">Closing Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flowData.dayRows.map((d) => (
                  <tr key={d.date} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num font-semibold">{d.date}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, d.cashIn)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-rose-600">{formatCurrency(biz.currency, d.cashOut)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, d.cashIn - d.cashOut)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold">{formatCurrency(biz.currency, d.closing)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

/* 8. BALANCE SHEET */
export const BalanceSheetPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [fromDate, setFromDate] = useState(`${todayStr().slice(0, 4)}-01-01`);
  const [toDate, setToDate] = useState(todayStr());

  const sheet = useMemo(() => {
    const invs = biz.invoices.filter(
      (i) =>
        i.status !== 'Cancelled' &&
        matchesFirmFilter(i, firmFilter, firms) &&
        ctx.matchesGodown(i.godown) &&
        (!fromDate || i.date >= fromDate) &&
        (!toDate || i.date <= toDate) &&
        ctx.matchesBusinessUnit(getInvoiceBusinessSource(i, biz))
    );
    const exps = biz.expenses.filter(
      (e) =>
        matchesFirmFilter(e, firmFilter, firms) &&
        ctx.matchesGodown(e.godown) &&
        (!fromDate || e.date >= fromDate) &&
        (!toDate || e.date <= toDate) &&
        ctx.matchesBusinessUnit(getExpenseBusinessSource(e))
    );

    const partyRec = biz.parties
      .filter((p) => matchesFirmFilter(p, firmFilter, firms) && p.type !== 'supplier' && p.balance > 0)
      .reduce((s, p) => s + p.balance, 0);
    const partyPay = biz.parties
      .filter((p) => matchesFirmFilter(p, firmFilter, firms) && (p.type === 'supplier' || (p.type === 'both' && p.balance < 0)))
      .reduce((s, p) => s + Math.abs(p.balance), 0);

    const courierLedger = computeDeliveryCompanyLedger(biz);
    const courierRec = Object.values(courierLedger).reduce((s, c) => s + Math.max(0, c.balance), 0);

    const generalStock = biz.items
      .filter((it) => it.type === 'product' && matchesFirmFilter(it, firmFilter, firms) && ctx.matchesGodown(it.location))
      .reduce((s, it) => s + (Number(it.stock) || 0) * (Number(it.buyPrice) || 0), 0);
    const pharmacyStockVal = computePharmacyStockValuation(biz);
    const closingStock =
      ctx.businessUnitFilter === 'all'
        ? generalStock + pharmacyStockVal.costValue
        : ctx.businessUnitFilter === 'Product Sale'
          ? generalStock
          : ctx.businessUnitFilter === 'Pharmacy'
            ? pharmacyStockVal.costValue
            : 0;

    const bankBal = biz.banks.reduce((s, b) => s + (Number(b.balance) || 0), 0);

    let cashInHand = 0;
    for (const inv of invs) {
      const sp = splitInvoiceDirectCashBank(inv, ctx.bankNames, biz);
      if (inv.type === 'sale') cashInHand += sp.cash;
      else cashInHand -= sp.cash;
    }
    for (const exp of exps) {
      const sp = splitExpenseCashBank(exp, ctx.bankNames, biz);
      cashInHand -= sp.cash;
    }
    for (const p of biz.payments) {
      if (!matchesFirmFilter(p, firmFilter, firms)) continue;
      if ((fromDate && p.date < fromDate) || (toDate && p.date > toDate)) continue;
      if (!ctx.matchesBusinessUnit(getPaymentBusinessSource(p, biz))) continue;
      const sp = splitPaymentCashBank(p, ctx.bankNames, biz);
      cashInHand += p.type === 'Received' ? sp.cash : -sp.cash;
    }

    const taxPayable = invs.filter((i) => i.type === 'sale').reduce((s, i) => s + (i.tax || i.invoiceTaxAmt || 0), 0);
    const taxReceivable = invs.filter((i) => i.type === 'purchase').reduce((s, i) => s + (i.tax || i.invoiceTaxAmt || 0), 0);
    const loansBal = (biz.loanAccounts || []).reduce((s, l) => s + (Number(l.balance) || 0), 0);

    const totalAssets = cashInHand + bankBal + partyRec + courierRec + closingStock + taxReceivable;
    const totalLiabilities = partyPay + taxPayable + loansBal;
    const equity = totalAssets - totalLiabilities;

    return {
      cashInHand,
      bankBal,
      partyRec,
      courierRec,
      closingStock,
      taxReceivable,
      totalAssets,
      partyPay,
      taxPayable,
      loansBal,
      totalLiabilities,
      equity,
    };
  }, [biz, firmFilter, firms, ctx, fromDate, toDate]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Balance Sheet"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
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
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-slate-500 font-medium">Start:</label>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono-num" />
            <label className="text-slate-500 font-medium">End:</label>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono-num" />
          </div>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="text-center border-b border-slate-100 pb-3">
          <div className="text-sm font-bold text-slate-900">{biz.name}</div>
          <div className="text-xs text-slate-500">Balance Sheet from {fromDate} to {toDate}</div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b font-bold text-slate-800">Assets</div>
            <div className="divide-y divide-slate-100">
              <div className="px-4 py-2.5 flex justify-between"><span>Cash in Hand</span><span className="font-mono-num font-semibold">{formatCurrency(biz.currency, sheet.cashInHand)}</span></div>
              <div className="px-4 py-2.5 flex justify-between"><span>Bank Accounts</span><span className="font-mono-num font-semibold">{formatCurrency(biz.currency, sheet.bankBal)}</span></div>
              <div className="px-4 py-2.5 flex justify-between"><span>Customer Receivables</span><span className="font-mono-num font-semibold">{formatCurrency(biz.currency, sheet.partyRec)}</span></div>
              <div className="px-4 py-2.5 flex justify-between"><span>Delivery Co. COD Receivable</span><span className="font-mono-num font-semibold text-indigo-700">{formatCurrency(biz.currency, sheet.courierRec)}</span></div>
              <div className="px-4 py-2.5 flex justify-between"><span>Closing Stock Value</span><span className="font-mono-num font-semibold">{formatCurrency(biz.currency, sheet.closingStock)}</span></div>
              <div className="px-4 py-2.5 flex justify-between"><span>Tax Receivable (Input VAT)</span><span className="font-mono-num font-semibold">{formatCurrency(biz.currency, sheet.taxReceivable)}</span></div>
              <div className="px-4 py-3 bg-indigo-50/70 flex justify-between font-bold text-indigo-900">
                <span>Total Assets</span>
                <span className="font-mono-num">{formatCurrency(biz.currency, sheet.totalAssets)}</span>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b font-bold text-slate-800">Liabilities &amp; Equity</div>
            <div className="divide-y divide-slate-100">
              <div className="px-4 py-2.5 flex justify-between"><span>Supplier Payables</span><span className="font-mono-num font-semibold">{formatCurrency(biz.currency, sheet.partyPay)}</span></div>
              <div className="px-4 py-2.5 flex justify-between"><span>Tax Payable (Output VAT)</span><span className="font-mono-num font-semibold">{formatCurrency(biz.currency, sheet.taxPayable)}</span></div>
              <div className="px-4 py-2.5 flex justify-between"><span>Loan Accounts</span><span className="font-mono-num font-semibold">{formatCurrency(biz.currency, sheet.loansBal)}</span></div>
              <div className="px-4 py-2.5 flex justify-between"><span>Owner&apos;s Equity / Retained Earnings</span><span className="font-mono-num font-semibold text-emerald-700">{formatCurrency(biz.currency, sheet.equity)}</span></div>
              <div className="px-4 py-3 bg-indigo-50/70 flex justify-between font-bold text-indigo-900">
                <span>Total Liabilities &amp; Equity</span>
                <span className="font-mono-num">{formatCurrency(biz.currency, sheet.totalAssets)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* 9. POS SALESPERSON REPORT */
export const PosSalespersonPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [salespersonFilter, setSalespersonFilter] = useState('all');
  const [payModeFilter, setPayModeFilter] = useState<PaymentModeFilterValue>('all');
  const [subTab, setSubTab] = useState<'summary' | 'hours' | 'txns'>('summary');

  const salesInvs = useMemo(() => {
    return biz.invoices
      .filter((inv) => {
        if (inv.type !== 'sale' || inv.status === 'Cancelled') return false;
        if (!matchesFirmFilter(inv, firmFilter, firms)) return false;
        if (!ctx.matchesGodown(inv.godown)) return false;
        if (!ctx.matchesDate(inv.date)) return false;
        if (!ctx.matchesBusinessUnit(getInvoiceBusinessSource(inv, biz))) return false;
        const spName = inv.salesperson || 'Unassigned';
        if (salespersonFilter !== 'all' && spName !== salespersonFilter) return false;
        return true;
      })
      .map((inv) => {
        const rec = getInvoiceReceivedAmount(inv);
        const sp = splitInvoiceCashBank(inv, ctx.bankNames, biz);
        return { inv, rec, sp };
      })
      .filter(({ sp }) => matchesPaymentModeFilter(sp, payModeFilter));
  }, [biz, firmFilter, firms, ctx, salespersonFilter, payModeFilter]);

  const allSalespersons = useMemo(() => {
    const names = new Set<string>();
    for (const inv of biz.invoices) {
      if (inv.type === 'sale') names.add(inv.salesperson || 'Unassigned');
    }
    for (const sh of biz.posShiftHistory || []) {
      if (sh.salespersonName) names.add(sh.salespersonName);
    }
    return Array.from(names).sort();
  }, [biz.invoices, biz.posShiftHistory]);

  const bySalesperson = useMemo(() => {
    const map: Record<
      string,
      { name: string; bills: number; totalSale: number; paid: number; unpaid: number; cash: number; bank: number; pettyCash: number }
    > = {};
    let cashTotal = 0;
    let bankTotal = 0;
    let pettyCashTotal = 0;
    let saleTotal = 0;
    let paidTotal = 0;

    for (const { inv, rec, sp } of salesInvs) {
      const key = inv.salesperson || 'Unassigned';
      if (!map[key]) {
        map[key] = { name: key, bills: 0, totalSale: 0, paid: 0, unpaid: 0, cash: 0, bank: 0, pettyCash: 0 };
      }
      map[key].bills += 1;
      map[key].totalSale += inv.grandTotal;
      map[key].paid += rec;
      map[key].unpaid += Math.max(0, inv.grandTotal - rec);
      map[key].cash += sp.cash;
      map[key].bank += sp.bank;
      map[key].pettyCash += sp.pettyCash;

      saleTotal += inv.grandTotal;
      paidTotal += rec;
      cashTotal += sp.cash;
      bankTotal += sp.bank;
      pettyCashTotal += sp.pettyCash;
    }

    return {
      rows: Object.values(map).sort((a, b) => b.totalSale - a.totalSale),
      totalBills: salesInvs.length,
      saleTotal,
      paidTotal,
      unpaidTotal: Math.max(0, saleTotal - paidTotal),
      cashTotal,
      bankTotal,
      pettyCashTotal,
    };
  }, [salesInvs]);

  const shifts = useMemo(() => {
    const list = [...(biz.posShiftHistory || [])];
    if (biz.activePosShift) list.unshift(biz.activePosShift);
    return list.filter((sh) => {
      if (salespersonFilter !== 'all' && sh.salespersonName !== salespersonFilter) return false;
      return ctx.matchesDate(sh.date);
    });
  }, [biz.posShiftHistory, biz.activePosShift, salespersonFilter, ctx]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Salesperson Report"
        onExportXLSX={() =>
          downloadReportCSV(
            'Salesperson_Report',
            ['Salesperson', 'Total Bills', 'Sale Amount', 'Paid', 'Unpaid', 'Cash', 'Bank', 'Petty Cash'],
            bySalesperson.rows.map((r) => [
              r.name,
              r.bills,
              r.totalSale.toFixed(2),
              r.paid.toFixed(2),
              r.unpaid.toFixed(2),
              r.cash.toFixed(2),
              r.bank.toFixed(2),
              r.pettyCash.toFixed(2),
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
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={salespersonFilter}
              onChange={(e) => setSalespersonFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Salespersons</option>
              {allSalespersons.map((sp) => (
                <option key={sp} value={sp}>{sp}</option>
              ))}
            </select>
            <select
              value={payModeFilter}
              onChange={(e) => setPayModeFilter(e.target.value as PaymentModeFilterValue)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="all">All Payment Modes</option>
              <option value="cash">Cash</option>
              <option value="bank">Bank</option>
              <option value="cash_bank">Cash + Bank Split</option>
              <option value="petty">Petty Cash</option>
              <option value="cod">COD</option>
              <option value="credit">Credit / Unpaid</option>
            </select>
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <KpiTile label="Total Bills" value={bySalesperson.totalBills} />
        <KpiTile label="Total Sale" value={formatCurrency(biz.currency, bySalesperson.saleTotal)} tone="indigo" />
        <KpiTile label="Total Paid" value={formatCurrency(biz.currency, bySalesperson.paidTotal)} tone="emerald" />
        <KpiTile label="Total Unpaid" value={formatCurrency(biz.currency, bySalesperson.unpaidTotal)} tone="amber" />
        <KpiTile label="Cash" value={formatCurrency(biz.currency, bySalesperson.cashTotal)} tone="emerald" />
        <KpiTile label="Bank" value={formatCurrency(biz.currency, bySalesperson.bankTotal)} tone="blue" />
        <KpiTile label="Petty Cash" value={formatCurrency(biz.currency, bySalesperson.pettyCashTotal)} tone="indigo" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 border-b border-slate-200 flex items-center gap-4 text-xs">
          {(['summary', 'hours', 'txns'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubTab(t)}
              className={`py-3 font-semibold border-b-2 cursor-pointer ${
                subTab === t ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {t === 'summary' ? 'Sales Summary' : t === 'hours' ? 'Working Hours' : `Transactions (${salesInvs.length})`}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {subTab === 'summary' && (
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Salesperson</th>
                  <th className="py-2.5 px-4 text-right">Total Bills</th>
                  <th className="py-2.5 px-4 text-right">Sale Amount</th>
                  <th className="py-2.5 px-4 text-right">Paid</th>
                  <th className="py-2.5 px-4 text-right">Unpaid</th>
                  <th className="py-2.5 px-4">Collection By Mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bySalesperson.rows.map((r) => (
                  <tr
                    key={r.name}
                    onClick={() => {
                      setSalespersonFilter(r.name);
                      setSubTab('txns');
                    }}
                    title="Click to view bills created by this salesperson"
                    className="hover:bg-indigo-50/50 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-semibold text-indigo-700 hover:underline">{r.name}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.bills}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.totalSale)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">{formatCurrency(biz.currency, r.paid)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-amber-700">{formatCurrency(biz.currency, r.unpaid)}</td>
                    <td className="py-2.5 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[11px] font-mono-num font-semibold">
                          Cash {formatCurrency(biz.currency, r.cash)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-mono-num font-semibold">
                          Bank {formatCurrency(biz.currency, r.bank)}
                        </span>
                        {r.pettyCash > 0 && (
                          <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-700 text-[11px] font-mono-num font-semibold">
                            Petty {formatCurrency(biz.currency, r.pettyCash)}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {subTab === 'hours' && (
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Salesperson</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Started At</th>
                  <th className="py-2.5 px-4">Closed At</th>
                  <th className="py-2.5 px-4 text-right">Bills</th>
                  <th className="py-2.5 px-4 text-right">Shift Sales</th>
                  <th className="py-2.5 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shifts.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-400">No POS shifts recorded yet.</td></tr>
                ) : (
                  shifts.map((sh) => {
                    const shiftInvs = biz.invoices.filter(
                      (inv) => inv.type === 'sale' && (inv.shiftId === sh.id || sh.invoiceIds.includes(inv.id))
                    );
                    const shiftTotal = shiftInvs.reduce((s, inv) => s + inv.grandTotal, 0);
                    return (
                      <tr key={sh.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold">{sh.salespersonName}</td>
                        <td className="py-2.5 px-4 font-mono-num text-slate-600">{sh.date}</td>
                        <td className="py-2.5 px-4 font-mono-num text-slate-600">{sh.startedAt}</td>
                        <td className="py-2.5 px-4 font-mono-num text-slate-600">{sh.closedAt || 'Active'}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num">{shiftInvs.length}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, shiftTotal)}</td>
                        <td className="py-2.5 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${sh.status === 'open' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
                            {sh.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {subTab === 'txns' && (
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Invoice #</th>
                  <th className="py-2.5 px-4">Salesperson</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Payment Mode</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Received</th>
                  <th className="py-2.5 px-4 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesInvs.map(({ inv, rec, sp }) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num text-slate-600">{inv.date}</td>
                    <td className="py-2.5 px-4 font-mono-num font-semibold">{inv.invNo}</td>
                    <td className="py-2.5 px-4">{inv.salesperson || 'Unassigned'}</td>
                    <td className="py-2.5 px-4">{inv.partyName}</td>
                    <td className="py-2.5 px-4">
                      <PaymentModeBadges modes={sp.modes} modeLabel={sp.modeLabel} currency={biz.currency} showAmounts />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, inv.grandTotal)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-emerald-700">{formatCurrency(biz.currency, rec)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-amber-700">{formatCurrency(biz.currency, Math.max(0, inv.grandTotal - rec))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

/* 10. JOB WORK REPORT */
export const JobWorkPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [jwType, setJwType] = useState<'all' | 'out' | 'in'>('all');

  const docs = useMemo(() => {
    return (biz.salesDocs || []).filter((d) => {
      if (d.docType !== 'job_work_out' || d.status === 'Cancelled') return false;
      if (!matchesFirmFilter(d, firmFilter, firms)) return false;
      if (!ctx.matchesGodown(d.godown)) return false;
      if (!ctx.matchesDate(d.date)) return false;
      const src = getSalesDocBusinessSource(d, biz);
      if (!ctx.matchesBusinessUnit(src)) return false;
      if (jwType === 'in' && d.status !== 'Converted') return false;
      if (jwType === 'out' && d.status === 'Converted') return false;
      return true;
    });
  }, [biz, firmFilter, firms, ctx, jwType]);

  const valueOut = docs.reduce((s, d) => s + d.grandTotal, 0);
  const valueIn = docs.filter((d) => d.status === 'Converted').reduce((s, d) => s + d.grandTotal, 0);
  const transit = Math.max(0, valueOut - valueIn);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Job Work Report"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Job_Work_Report',
            ['Invoice #', 'Date', 'Business Unit', 'Vendor', 'Type', 'Charges', 'Inventory Value'],
            docs.map((d) => [d.docNo, d.date, getSalesDocBusinessSource(d, biz), d.partyName, d.status === 'Converted' ? 'In' : 'Out', (d.serviceCharge || 0).toFixed(2), d.grandTotal.toFixed(2)])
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
          <select
            value={jwType}
            onChange={(e) => setJwType(e.target.value as 'all' | 'out' | 'in')}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium cursor-pointer"
          >
            <option value="all">All Types</option>
            <option value="out">Job Work Out</option>
            <option value="in">Job Work In (Returned)</option>
          </select>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <KpiTile label="Total Documents" value={docs.length} />
        <KpiTile label="Value Sent (Out)" value={formatCurrency(biz.currency, valueOut)} tone="amber" />
        <KpiTile label="Value Received (In)" value={formatCurrency(biz.currency, valueIn)} tone="blue" />
        <KpiTile label="Job Work Charges" value={formatCurrency(biz.currency, docs.reduce((s, d) => s + (d.serviceCharge || 0), 0))} tone="emerald" />
        <KpiTile label="Material In-Transit" value={formatCurrency(biz.currency, transit)} />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          Job Work Transactions
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Invoice #</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3">Job Worker / Vendor</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3 text-right">Charges</th>
                <th className="py-2.5 px-3 text-right">Inventory Val.</th>
                <th className="py-2.5 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No Job Work transactions found for this period.
                  </td>
                </tr>
              ) : (
                docs.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-num font-semibold">{d.docNo}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{d.date}</td>
                    <td className="py-2.5 px-3 text-[11px] font-medium text-indigo-700">{getSalesDocBusinessSource(d, biz)}</td>
                    <td className="py-2.5 px-3">{d.partyName}</td>
                    <td className="py-2.5 px-3">{d.status === 'Converted' ? 'Job Work In' : 'Job Work Out'}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, d.serviceCharge || 0)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, d.grandTotal)}</td>
                    <td className="py-2.5 px-3 text-center">{d.status}</td>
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
