import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  computeDeliveryCompanyLedger,
  formatCurrency,
  matchesFirmFilter,
  todayStr,
} from '../../data/store';
import {
  BusinessModuleSource,
  buildSplitFromModeLabel,
  classifyPaymentMethod,
  computeInvoiceCost,
  downloadReportCSV,
  getExpenseBusinessSource,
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
  splitPaymentCashBank,
} from './reportUtils';
import {
  getUnifiedCatalogItems,
  resolveInvoiceLineIdentity,
} from './inventoryHelpers';
import {
  ActiveColumnFilterBar,
  FilterTh,
  getSplitModeFilterTokens,
  useColumnFilters,
} from './ReportColumnFilter';

/* 11. PARTY STATEMENT */
export const PartyStatementPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [viewMode, setViewMode] = useState<'normal' | 'ledger'>('normal');
  const [typeFilter, setTypeFilter] = useState<'all' | 'sales' | 'purchases' | 'payments' | 'returns' | 'due'>('all');
  const [payModeFilter, setPayModeFilter] = useState<PaymentModeFilterValue>('all');
  const [showRefNote, setShowRefNote] = useState(false);

  const partyOptions = useMemo(() => {
    const opts = biz.parties
      .filter((p) => matchesFirmFilter(p, firmFilter, firms))
      .map((p) => ({
        key: `party:${p.id}`,
        id: p.id,
        name: p.name,
        isCourier: false,
      }));
    for (const c of biz.deliveryCompanies || []) {
      opts.push({
        key: `delco:${c.id}`,
        id: c.id,
        name: `${c.companyName} (Delivery Co.)`,
        isCourier: true,
      });
    }
    return opts;
  }, [biz.parties, biz.deliveryCompanies, firmFilter, firms]);

  const statement = useMemo(() => {
    if (!selectedKey) return null;
    const isCourier = selectedKey.startsWith('delco:');
    const targetId = selectedKey.split(':')[1];
    const partyObj = !isCourier ? biz.parties.find((p) => p.id === targetId) : undefined;
    const courierObj = isCourier ? (biz.deliveryCompanies || []).find((c) => c.id === targetId) : undefined;
    const targetName = courierObj?.companyName || partyObj?.name || '';

    type StmtRow = {
      id: string;
      date: string;
      docNo: string;
      businessUnit: BusinessModuleSource;
      type: string;
      cat: 'sales' | 'purchases' | 'payments' | 'returns';
      description: string;
      mode: string;
      modes: PaymentModeTag[];
      cash: number;
      bank: number;
      pettyCash: number;
      amount: number;
      paid: number;
      balance: number;
      debit: number;
      credit: number;
    };

    const rows: StmtRow[] = [];
    let totalSales = 0;
    let totalPurchases = 0;
    let paymentsIn = 0;
    let paymentsOut = 0;

    if (isCourier && courierObj) {
      if (ctx.matchesBusinessUnit('Product Sale')) {
        const ledger = computeDeliveryCompanyLedger(biz)[courierObj.id];
        if (ledger) {
          for (const row of ledger.invoices) {
            if (!ctx.matchesDate(row.inv.date) || !ctx.matchesGodown(row.inv.godown)) continue;
            if (!matchesFirmFilter(row.inv, firmFilter, firms)) continue;
            if (row.status !== 'returned') totalSales += row.totalAmount;
            const sp = splitInvoiceCashBank(row.inv, ctx.bankNames, biz);
            rows.push({
              id: row.inv.id,
              date: row.inv.date,
              docNo: `#${row.inv.invNo}`,
              businessUnit: 'Product Sale',
              type: row.status === 'returned' ? 'Returned' : 'COD Dispatch',
              cat: 'sales',
              description: `${row.inv.partyName}${row.inv.deliveryTrackingNo ? ` · Track: ${row.inv.deliveryTrackingNo}` : ''}`,
              mode: sp.modeLabel || row.inv.deliveryPaymentMode || 'COD',
              modes: sp.modes,
              cash: sp.cash,
              bank: sp.bank,
              pettyCash: sp.pettyCash,
              amount: row.totalAmount,
              paid: row.received,
              balance: row.balance,
              debit: row.totalAmount,
              credit: row.received,
            });
          }
          for (const rcp of ledger.receipts) {
            if (!ctx.matchesDate(rcp.date)) continue;
            paymentsIn += rcp.amount;
            const cls = classifyPaymentMethod(rcp.accountLabel, ctx.bankNames, biz);
            const sp = buildSplitFromModeLabel(
              rcp.accountLabel,
              cls === 'bank' || cls === 'petty' ? 0 : rcp.amount,
              cls === 'bank' ? rcp.amount : 0,
              cls === 'petty' ? rcp.amount : 0
            );
            rows.push({
              id: rcp.id,
              date: rcp.date,
              docNo: rcp.receiptNo !== '-' ? `#${rcp.receiptNo}` : '—',
              businessUnit: 'Product Sale',
              type: 'Payment In',
              cat: 'payments',
              description: rcp.note !== '-' ? rcp.note : 'COD Recovery',
              mode: sp.modeLabel,
              modes: sp.modes,
              cash: sp.cash,
              bank: sp.bank,
              pettyCash: sp.pettyCash,
              amount: rcp.amount,
              paid: rcp.amount,
              balance: 0,
              debit: 0,
              credit: rcp.amount,
            });
          }
        }
      }
    } else if (partyObj) {
      const matchesParty = (pid?: string, pname?: string) =>
        (pid && pid === partyObj.id) || (pname && pname.toLowerCase() === partyObj.name.toLowerCase());

      for (const inv of biz.invoices) {
        if (inv.status === 'Cancelled' || !matchesParty(inv.partyId, inv.partyName)) continue;
        if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
        if (!ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
        const src = getInvoiceBusinessSource(inv, biz);
        if (!ctx.matchesBusinessUnit(src)) continue;
        const rec = getInvoiceReceivedAmount(inv);
        const sp = splitInvoiceCashBank(inv, ctx.bankNames, biz);
        const bal = Math.max(0, inv.grandTotal - rec);
        if (inv.type === 'sale') totalSales += inv.grandTotal;
        else totalPurchases += inv.grandTotal;
        rows.push({
          id: inv.id,
          date: inv.date,
          docNo: `#${inv.invNo}`,
          businessUnit: src,
          type: inv.type === 'sale' ? 'Sale' : 'Purchase',
          cat: inv.type === 'sale' ? 'sales' : 'purchases',
          description: `${inv.type === 'sale' ? 'Sale Invoice' : 'Purchase Bill'} #${inv.invNo}`,
          mode: sp.modeLabel,
          modes: sp.modes,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          amount: inv.grandTotal,
          paid: rec,
          balance: bal,
          debit: inv.type === 'sale' ? inv.grandTotal : rec,
          credit: inv.type === 'sale' ? rec : inv.grandTotal,
        });
      }

      // Unbilled module sales matching this party
      if (ctx.matchesBusinessUnit('Travel Agency')) {
        for (const tb of biz.travelBookings || []) {
          if (tb.linkedInvoiceId || tb.status === 'Cancelled' || !matchesParty(tb.partyId, tb.partyName)) continue;
          if (!matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesDate(tb.date)) continue;
          const paid = Number(tb.paidAmount) || 0;
          const bal = Math.max(0, tb.totalAmount - paid);
          totalSales += tb.totalAmount;
          const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
          rows.push({
            id: `tb_${tb.id}`,
            date: tb.date,
            docNo: `#${tb.bookingNo}`,
            businessUnit: 'Travel Agency',
            type: 'Travel Booking',
            cat: 'sales',
            description: `Travel Booking (${tb.booking?.serviceCategory || 'Ticket'})`,
            mode: sp.modeLabel,
            modes: sp.modes,
            cash: sp.cash,
            bank: sp.bank,
            pettyCash: sp.pettyCash,
            amount: tb.totalAmount,
            paid,
            balance: bal,
            debit: tb.totalAmount,
            credit: paid,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Printing Press')) {
        for (const j of biz.printingJobs || []) {
          if (j.linkedInvoiceId || j.stage === 'cancelled' || !matchesParty(j.customerId, j.customerName)) continue;
          if (!ctx.matchesDate(j.date)) continue;
          const paid = Number(j.advancePaid) || 0;
          const bal = Math.max(0, j.grandTotal - paid);
          totalSales += j.grandTotal;
          const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
          rows.push({
            id: `pj_${j.id}`,
            date: j.date,
            docNo: `#${j.jobNo}`,
            businessUnit: 'Printing Press',
            type: 'Print Job',
            cat: 'sales',
            description: `${j.serviceName} (${j.qty} pcs)`,
            mode: sp.modeLabel,
            modes: sp.modes,
            cash: sp.cash,
            bank: sp.bank,
            pettyCash: sp.pettyCash,
            amount: j.grandTotal,
            paid,
            balance: bal,
            debit: j.grandTotal,
            credit: paid,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Restaurant')) {
        for (const o of biz.restaurantOrders || []) {
          if (o.linkedInvoiceId || o.status === 'cancelled' || !matchesParty(o.customerId, o.customerName)) continue;
          if (!ctx.matchesDate(o.date)) continue;
          const paid = Number(o.paidAmount) || 0;
          const bal = Math.max(0, o.grandTotal - paid);
          totalSales += o.grandTotal;
          const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
          rows.push({
            id: `ro_${o.id}`,
            date: o.date,
            docNo: `#${o.orderNo}`,
            businessUnit: 'Restaurant',
            type: 'Restaurant Order',
            cat: 'sales',
            description: `${o.orderType}${o.tableName ? ` · ${o.tableName}` : ''}`,
            mode: sp.modeLabel,
            modes: sp.modes,
            cash: sp.cash,
            bank: sp.bank,
            pettyCash: sp.pettyCash,
            amount: o.grandTotal,
            paid,
            balance: bal,
            debit: o.grandTotal,
            credit: paid,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Pizza Shop')) {
        for (const o of biz.pizzaOrders || []) {
          if (o.linkedInvoiceId || o.stage === 'cancelled' || !matchesParty(o.customerId, o.customerName)) continue;
          if (!ctx.matchesDate(o.date)) continue;
          const paid = Number(o.paidAmount) || 0;
          const bal = Math.max(0, o.grandTotal - paid);
          totalSales += o.grandTotal;
          const isBank = o.payMode === 'bank';
          const isCod = o.payMode === 'cod';
          const sp = buildSplitFromModeLabel(
            isCod ? 'COD' : isBank ? 'Bank' : paid > 0 ? 'Cash' : 'Credit',
            isBank ? 0 : paid,
            isBank ? paid : 0,
            0,
            isCod
          );
          rows.push({
            id: `po_${o.id}`,
            date: o.date,
            docNo: `#${o.orderNo}`,
            businessUnit: 'Pizza Shop',
            type: 'Pizza Order',
            cat: 'sales',
            description: `${o.orderType} Order`,
            mode: sp.modeLabel,
            modes: sp.modes,
            cash: sp.cash,
            bank: sp.bank,
            pettyCash: sp.pettyCash,
            amount: o.grandTotal,
            paid,
            balance: bal,
            debit: o.grandTotal,
            credit: paid,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Pharmacy')) {
        for (const ps of biz.pharmacySales || []) {
          if (ps.linkedInvoiceId || !matchesParty(ps.customerId, ps.patientName)) continue;
          if (!ctx.matchesDate(ps.date)) continue;
          const paid = Number(ps.paidAmount) || 0;
          const bal = Math.max(0, ps.grandTotal - paid);
          totalSales += ps.grandTotal;
          const isBank = ps.payMode === 'bank';
          const sp = buildSplitFromModeLabel(
            isBank ? 'Bank' : paid > 0 ? 'Cash' : 'Credit',
            isBank ? 0 : paid,
            isBank ? paid : 0
          );
          rows.push({
            id: `ph_${ps.id}`,
            date: ps.date,
            docNo: `#${ps.billNo}`,
            businessUnit: 'Pharmacy',
            type: 'Pharmacy Bill',
            cat: 'sales',
            description: ps.doctorName ? `Rx Dr. ${ps.doctorName}` : 'Pharmacy Sale',
            mode: sp.modeLabel,
            modes: sp.modes,
            cash: sp.cash,
            bank: sp.bank,
            pettyCash: sp.pettyCash,
            amount: ps.grandTotal,
            paid,
            balance: bal,
            debit: ps.grandTotal,
            credit: paid,
          });
        }
      }

      for (const doc of biz.salesDocs || []) {
        if (doc.status === 'Cancelled' || !matchesParty(doc.partyId, doc.partyName)) continue;
        if (doc.docType !== 'sale_return' && doc.docType !== 'purchase_return') continue;
        if (!matchesFirmFilter(doc, firmFilter, firms)) continue;
        if (!ctx.matchesGodown(doc.godown) || !ctx.matchesDate(doc.date)) continue;
        const src = getSalesDocBusinessSource(doc, biz);
        if (!ctx.matchesBusinessUnit(src)) continue;
        const isSr = doc.docType === 'sale_return';
        const paid = Number(doc.paidAmount) || 0;
        const isBank = classifyPaymentMethod(doc.payMode || 'cash', ctx.bankNames, biz) === 'bank';
        const sp = buildSplitFromModeLabel(
          paid > 0 ? (isBank ? 'Bank' : 'Cash') : 'Credit',
          isBank ? 0 : paid,
          isBank ? paid : 0
        );
        rows.push({
          id: doc.id,
          date: doc.date,
          docNo: `#${doc.docNo}`,
          businessUnit: src,
          type: isSr ? 'Sale Return' : 'Purchase Return',
          cat: 'returns',
          description: `${isSr ? 'Credit Note' : 'Debit Note'} #${doc.docNo}`,
          mode: sp.modeLabel,
          modes: sp.modes,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          amount: doc.grandTotal,
          paid,
          balance: Math.max(0, doc.grandTotal - paid),
          debit: isSr ? 0 : doc.grandTotal,
          credit: isSr ? doc.grandTotal : 0,
        });
      }

      for (const exp of biz.expenses) {
        if (!matchesParty(exp.partyId, exp.partyName)) continue;
        if (!matchesFirmFilter(exp, firmFilter, firms)) continue;
        if (!ctx.matchesGodown(exp.godown) || !ctx.matchesDate(exp.date)) continue;
        const src = getExpenseBusinessSource(exp);
        if (!ctx.matchesBusinessUnit(src)) continue;
        totalPurchases += exp.amount;
        const sp = splitExpenseCashBank(exp, ctx.bankNames, biz);
        const paidAmt = sp.cash + sp.bank + sp.pettyCash;
        rows.push({
          id: exp.id,
          date: exp.date,
          docNo: exp.expNo || `#${exp.id.slice(-4).toUpperCase()}`,
          businessUnit: src,
          type: 'Expense',
          cat: 'purchases',
          description: exp.note || exp.category,
          mode: sp.modeLabel,
          modes: sp.modes,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          amount: exp.amount,
          paid: paidAmt,
          balance: Math.max(0, exp.amount - paidAmt),
          debit: 0,
          credit: exp.amount,
        });
      }

      for (const p of biz.payments) {
        if (!matchesParty(p.partyId, p.partyName)) continue;
        if (!matchesFirmFilter(p, firmFilter, firms) || !ctx.matchesDate(p.date)) continue;
        const src = getPaymentBusinessSource(p, biz);
        if (!ctx.matchesBusinessUnit(src)) continue;
        if (p.type === 'Received') paymentsIn += p.amount;
        else paymentsOut += p.amount;
        const sp = splitPaymentCashBank(p, ctx.bankNames, biz);
        rows.push({
          id: p.id,
          date: p.date,
          docNo: p.receiptNo ? `#${p.receiptNo}` : '—',
          businessUnit: src,
          type: p.type === 'Received' ? 'Payment In' : 'Payment Out',
          cat: 'payments',
          description: p.note || (p.type === 'Received' ? 'Payment Received' : 'Payment Paid'),
          mode: sp.modeLabel,
          modes: sp.modes,
          cash: sp.cash,
          bank: sp.bank,
          pettyCash: sp.pettyCash,
          amount: p.amount,
          paid: p.amount,
          balance: 0,
          debit: p.type === 'Paid' ? p.amount : 0,
          credit: p.type === 'Received' ? p.amount : 0,
        });
      }
    }

    rows.sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    const withRunning = rows.map((r) => {
      running += r.debit - r.credit;
      return { ...r, running };
    });

    const filtered = withRunning
      .filter((r) => {
        if (typeFilter === 'all') return true;
        if (typeFilter === 'due') return r.balance > 0.01;
        return r.cat === typeFilter;
      })
      .filter((r) => matchesPaymentModeFilter(r, payModeFilter))
      .reverse();

    const netBal = isCourier
      ? computeDeliveryCompanyLedger(biz)[targetId]?.balance || 0
      : partyObj?.balance || 0;

    return {
      targetName,
      totalSales,
      totalPurchases,
      paymentsIn,
      paymentsOut,
      netBal,
      rows: filtered,
    };
  }, [selectedKey, biz, firmFilter, firms, ctx, typeFilter, payModeFilter]);

  const stmtRows = statement?.rows ?? [];
  const stmtGetters = useMemo(
    () => ({
      date: (r: (typeof stmtRows)[number]) => r.date,
      docNo: (r: (typeof stmtRows)[number]) => r.docNo,
      businessUnit: (r: (typeof stmtRows)[number]) => r.businessUnit,
      type: (r: (typeof stmtRows)[number]) => r.type,
      description: (r: (typeof stmtRows)[number]) => r.description,
      mode: (r: (typeof stmtRows)[number]) => getSplitModeFilterTokens(r.mode, r.modes),
      amount: (r: (typeof stmtRows)[number]) => formatCurrency(biz.currency, r.amount),
      paid: (r: (typeof stmtRows)[number]) => formatCurrency(biz.currency, r.paid),
      balance: (r: (typeof stmtRows)[number]) =>
        r.balance <= 0.01 ? 'Paid' : formatCurrency(biz.currency, r.balance),
      debit: (r: (typeof stmtRows)[number]) => (r.debit > 0 ? formatCurrency(biz.currency, r.debit) : '—'),
      credit: (r: (typeof stmtRows)[number]) => (r.credit > 0 ? formatCurrency(biz.currency, r.credit) : '—'),
      running: (r: (typeof stmtRows)[number]) => formatCurrency(biz.currency, r.running),
    }),
    [biz.currency]
  );

  const stmtFilter = useColumnFilters(stmtRows, stmtGetters);
  const visibleStmtRows = stmtFilter.rows;

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Party Statement Report"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() => {
          if (!statement) return;
          downloadReportCSV(
            `Party_Statement_${statement.targetName}`,
            ['Date', 'Doc No', 'Business Unit', 'Type', 'Description', 'Mode', 'Amount', 'Paid', 'Balance'],
            visibleStmtRows.map((r) => [r.date, r.docNo, r.businessUnit, r.type, r.description, r.mode, r.amount.toFixed(2), r.paid.toFixed(2), r.balance.toFixed(2)])
          );
        }}
        extraRight={
          <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setViewMode('normal')}
              className={`px-3 py-1.5 font-semibold cursor-pointer ${viewMode === 'normal' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700'}`}
            >
              Normal
            </button>
            <button
              type="button"
              onClick={() => setViewMode('ledger')}
              className={`px-3 py-1.5 font-semibold cursor-pointer ${viewMode === 'ledger' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700'}`}
            >
              Ledger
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
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer min-w-[200px]"
            >
              <option value="">Select party...</option>
              {partyOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.name}
                </option>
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
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-slate-700">
              <input
                type="checkbox"
                checked={showRefNote}
                onChange={(e) => setShowRefNote(e.target.checked)}
              />
              <span>PO Number</span>
            </label>
          </div>
        }
      />

      {!statement ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 text-center text-xs text-slate-400">
          Select a party or delivery company above to view its detailed statement.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <KpiTile label="Party" value={statement.targetName} />
            <KpiTile label="Total Sales" value={formatCurrency(biz.currency, statement.totalSales)} tone="emerald" />
            <KpiTile label="Total Purchases" value={formatCurrency(biz.currency, statement.totalPurchases)} tone="blue" />
            <KpiTile label="Payments" value={`In ${formatCurrency(biz.currency, statement.paymentsIn)} / Out ${formatCurrency(biz.currency, statement.paymentsOut)}`} />
            <KpiTile label="Net Balance" value={formatCurrency(biz.currency, statement.netBal)} tone={statement.netBal >= 0 ? 'emerald' : 'rose'} />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Transactions ({visibleStmtRows.length})
                </span>
                <ActiveColumnFilterBar
                  activeCount={stmtFilter.activeCount}
                  visibleCount={visibleStmtRows.length}
                  totalCount={stmtRows.length}
                  onClear={stmtFilter.clearAll}
                />
              </div>
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg text-[11px]">
                {(['all', 'sales', 'purchases', 'payments', 'returns', 'due'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-2.5 py-1 rounded font-semibold capitalize cursor-pointer ${
                      typeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t === 'due' ? 'Due Only' : t}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table data-native-col-filter="true" className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                    <FilterTh label="Date" colKey="date" active={Boolean(stmtFilter.filters.date)} isOpen={stmtFilter.openColKey === 'date'} onOpen={stmtFilter.openFilterFor} />
                    <FilterTh label="Doc No" colKey="docNo" active={Boolean(stmtFilter.filters.docNo)} isOpen={stmtFilter.openColKey === 'docNo'} onOpen={stmtFilter.openFilterFor} />
                    <FilterTh label="Business Unit" colKey="businessUnit" active={Boolean(stmtFilter.filters.businessUnit)} isOpen={stmtFilter.openColKey === 'businessUnit'} onOpen={stmtFilter.openFilterFor} />
                    <FilterTh label="Type" colKey="type" active={Boolean(stmtFilter.filters.type)} isOpen={stmtFilter.openColKey === 'type'} onOpen={stmtFilter.openFilterFor} />
                    <FilterTh label="Description" colKey="description" active={Boolean(stmtFilter.filters.description)} isOpen={stmtFilter.openColKey === 'description'} onOpen={stmtFilter.openFilterFor} />
                    <FilterTh label="Mode" colKey="mode" active={Boolean(stmtFilter.filters.mode)} isOpen={stmtFilter.openColKey === 'mode'} onOpen={stmtFilter.openFilterFor} />
                    {viewMode === 'normal' ? (
                      <>
                        <FilterTh label="Amount" colKey="amount" align="right" active={Boolean(stmtFilter.filters.amount)} isOpen={stmtFilter.openColKey === 'amount'} onOpen={stmtFilter.openFilterFor} />
                        <FilterTh label="Paid" colKey="paid" align="right" active={Boolean(stmtFilter.filters.paid)} isOpen={stmtFilter.openColKey === 'paid'} onOpen={stmtFilter.openFilterFor} />
                        <FilterTh label="Balance" colKey="balance" align="right" active={Boolean(stmtFilter.filters.balance)} isOpen={stmtFilter.openColKey === 'balance'} onOpen={stmtFilter.openFilterFor} />
                      </>
                    ) : (
                      <>
                        <FilterTh label="Debit" colKey="debit" align="right" active={Boolean(stmtFilter.filters.debit)} isOpen={stmtFilter.openColKey === 'debit'} onOpen={stmtFilter.openFilterFor} />
                        <FilterTh label="Credit" colKey="credit" align="right" active={Boolean(stmtFilter.filters.credit)} isOpen={stmtFilter.openColKey === 'credit'} onOpen={stmtFilter.openFilterFor} />
                        <FilterTh label="Running Bal" colKey="running" align="right" active={Boolean(stmtFilter.filters.running)} isOpen={stmtFilter.openColKey === 'running'} onOpen={stmtFilter.openFilterFor} />
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleStmtRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.date}</td>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{r.docNo}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{r.businessUnit}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700">{r.type}</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{r.description}</td>
                      <td className="py-2.5 px-3">
                        <PaymentModeBadges modes={r.modes} modeLabel={r.mode} currency={biz.currency} showAmounts />
                      </td>
                      {viewMode === 'normal' ? (
                        <>
                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.amount)}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, r.paid)}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-amber-700">
                            {r.balance <= 0.01 ? 'Paid' : formatCurrency(biz.currency, r.balance)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2.5 px-3 text-right font-mono-num text-rose-700">{r.debit > 0 ? formatCurrency(biz.currency, r.debit) : '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{r.credit > 0 ? formatCurrency(biz.currency, r.credit) : '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold">{formatCurrency(biz.currency, r.running)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {stmtFilter.popover}
        </>
      )}
    </div>
  );
};

/* 12. ALL PARTIES */
export const AllPartiesPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [balFilter, setBalFilter] = useState<'all' | 'receivable' | 'payable'>('all');
  const [hideZero, setHideZero] = useState(false);

  const groups = biz.partyGroups || [];
  const groupNameMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return biz.parties
      .filter((p) => {
        if (!matchesFirmFilter(p, firmFilter, firms)) return false;
        if (groupFilter !== 'all' && p.groupId !== groupFilter) return false;
        const isRec = p.type !== 'supplier' && p.balance > 0;
        const isPay = (p.type === 'supplier' && p.balance > 0) || (p.type === 'both' && p.balance < 0);
        if (balFilter === 'receivable' && !isRec) return false;
        if (balFilter === 'payable' && !isPay) return false;
        if (hideZero && Math.abs(p.balance) < 0.01) return false;
        if (q) {
          return p.name.toLowerCase().includes(q) || (p.phone || '').toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [biz.parties, firmFilter, firms, groupFilter, balFilter, hideZero, search]);

  const summary = useMemo(() => {
    let customers = 0;
    let suppliers = 0;
    let both = 0;
    let totalRec = 0;
    let totalPay = 0;
    for (const p of rows) {
      if (p.type === 'customer') customers += 1;
      else if (p.type === 'supplier') suppliers += 1;
      else both += 1;
      if (p.type !== 'supplier' && p.balance > 0) totalRec += p.balance;
      if ((p.type === 'supplier' && p.balance > 0) || (p.type === 'both' && p.balance < 0)) {
        totalPay += Math.abs(p.balance);
      }
    }
    return { total: rows.length, customers, suppliers, both, totalRec, totalPay };
  }, [rows]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="All Parties"
        onExportXLSX={() =>
          downloadReportCSV(
            'All_Parties',
            ['Name', 'Phone', 'GST', 'Group', 'Type', 'Receivable', 'Payable'],
            rows.map((p) => {
              const rec = p.type !== 'supplier' && p.balance > 0 ? p.balance : 0;
              const pay = (p.type === 'supplier' && p.balance > 0) || (p.type === 'both' && p.balance < 0) ? Math.abs(p.balance) : 0;
              return [p.name, p.phone || '', p.gstNumber || '', p.groupId ? groupNameMap.get(p.groupId) || '' : '', p.type, rec.toFixed(2), pay.toFixed(2)];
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
        showDateControls={false}
        extraFilters={
          <>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or phone"
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white cursor-pointer"
            >
              <option value="all">All Groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            <select
              value={balFilter}
              onChange={(e) => setBalFilter(e.target.value as 'all' | 'receivable' | 'payable')}
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white cursor-pointer"
            >
              <option value="all">All Balances</option>
              <option value="receivable">Receivable Only</option>
              <option value="payable">Payable Only</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} />
              <span>Hide Zero Balance</span>
            </label>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiTile label="Total Parties" value={summary.total} />
        <KpiTile label="Customer" value={summary.customers} tone="emerald" />
        <KpiTile label="Supplier" value={summary.suppliers} tone="blue" />
        <KpiTile label="Both/Others" value={summary.both} tone="amber" />
        <KpiTile label="Total Receivable" value={formatCurrency(biz.currency, summary.totalRec)} tone="emerald" />
        <KpiTile label="Total Payable" value={formatCurrency(biz.currency, summary.totalPay)} tone="rose" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          Party List ({rows.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3">Contact Info</th>
                <th className="py-2.5 px-3">GST</th>
                <th className="py-2.5 px-3">Group</th>
                <th className="py-2.5 px-3 text-right">Receivable</th>
                <th className="py-2.5 px-3 text-right">Payable</th>
                <th className="py-2.5 px-3 text-right">Credit Limit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => {
                const rec = p.type !== 'supplier' && p.balance > 0 ? p.balance : 0;
                const pay = (p.type === 'supplier' && p.balance > 0) || (p.type === 'both' && p.balance < 0) ? Math.abs(p.balance) : 0;
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{p.name}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{p.phone || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-600">{p.gstNumber || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-600">{p.groupId ? groupNameMap.get(p.groupId) || '—' : '—'}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-emerald-700">
                      {rec > 0 ? formatCurrency(biz.currency, rec) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-rose-700">
                      {pay > 0 ? formatCurrency(biz.currency, pay) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600">
                      {p.creditLimit ? formatCurrency(biz.currency, p.creditLimit) : 'No Limit'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 13. PARTY MONTHLY BALANCE */
export const PartyMonthlyBalancePanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const nowYm = todayStr().slice(0, 7);
  const [month, setMonth] = useState(nowYm.slice(5, 7));
  const [year, setYear] = useState(nowYm.slice(0, 4));
  const [mode, setMode] = useState<'movement' | 'due'>('movement');
  const [search, setSearch] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);

  const ym = `${year}-${month}`;
  const groupMap = useMemo(() => new Map((biz.partyGroups || []).map((g) => [g.id, g.name])), [biz.partyGroups]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return biz.parties
      .filter((p) => matchesFirmFilter(p, firmFilter, firms))
      .map((p) => {
        const matchP = (pid?: string, pname?: string) =>
          (pid && pid === p.id) || (pname && pname.toLowerCase() === p.name.toLowerCase());

        let inc = 0;
        let dec = 0;
        let unlinkedAdv = 0;

        for (const inv of biz.invoices) {
          if (inv.status === 'Cancelled' || !inv.date.startsWith(ym) || !matchP(inv.partyId, inv.partyName)) continue;
          if (!matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown)) continue;
          if (!ctx.matchesBusinessUnit(getInvoiceBusinessSource(inv, biz))) continue;
          const due = Math.max(0, inv.grandTotal - getInvoiceReceivedAmount(inv));
          if (inv.type === 'sale') inc += mode === 'due' ? due : inv.grandTotal;
          else dec += mode === 'due' ? due : inv.grandTotal;
        }
        if (ctx.matchesBusinessUnit('Travel Agency')) {
          for (const tb of biz.travelBookings || []) {
            if (tb.linkedInvoiceId || tb.status === 'Cancelled' || !tb.date.startsWith(ym) || !matchP(tb.partyId, tb.partyName)) continue;
            if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
            const due = Math.max(0, tb.totalAmount - (Number(tb.paidAmount) || 0));
            inc += mode === 'due' ? due : tb.totalAmount;
          }
        }
        if (ctx.matchesBusinessUnit('Printing Press')) {
          for (const j of biz.printingJobs || []) {
            if (j.linkedInvoiceId || j.stage === 'cancelled' || !j.date.startsWith(ym) || !matchP(j.customerId, j.customerName)) continue;
            const due = Math.max(0, j.grandTotal - (Number(j.advancePaid) || 0));
            inc += mode === 'due' ? due : j.grandTotal;
          }
        }
        if (ctx.matchesBusinessUnit('Restaurant')) {
          for (const o of biz.restaurantOrders || []) {
            if (o.linkedInvoiceId || o.status === 'cancelled' || !o.date.startsWith(ym) || !matchP(o.customerId, o.customerName)) continue;
            const due = Math.max(0, o.grandTotal - (Number(o.paidAmount) || 0));
            inc += mode === 'due' ? due : o.grandTotal;
          }
        }
        if (ctx.matchesBusinessUnit('Pizza Shop')) {
          for (const o of biz.pizzaOrders || []) {
            if (o.linkedInvoiceId || o.stage === 'cancelled' || !o.date.startsWith(ym) || !matchP(o.customerId, o.customerName)) continue;
            const due = Math.max(0, o.grandTotal - (Number(o.paidAmount) || 0));
            inc += mode === 'due' ? due : o.grandTotal;
          }
        }
        if (ctx.matchesBusinessUnit('Pharmacy')) {
          for (const ps of biz.pharmacySales || []) {
            if (ps.linkedInvoiceId || !ps.date.startsWith(ym) || !matchP(ps.customerId, ps.patientName)) continue;
            const due = Math.max(0, ps.grandTotal - (Number(ps.paidAmount) || 0));
            inc += mode === 'due' ? due : ps.grandTotal;
          }
        }
        for (const pay of biz.payments) {
          if (!pay.date.startsWith(ym) || !matchP(pay.partyId, pay.partyName)) continue;
          if (!matchesFirmFilter(pay, firmFilter, firms)) continue;
          if (!ctx.matchesBusinessUnit(getPaymentBusinessSource(pay, biz))) continue;
          const linkedSum = (pay.linkedTxns || []).reduce((s, l) => s + l.amount, 0);
          unlinkedAdv += Math.max(0, pay.amount - linkedSum);
          if (pay.type === 'Received') dec += pay.amount;
          else inc += pay.amount;
        }

        return {
          party: p,
          group: p.groupId ? groupMap.get(p.groupId) || '—' : '—',
          inc,
          dec,
          unlinkedAdv,
          hasActivity: inc > 0 || dec > 0 || unlinkedAdv > 0,
        };
      })
      .filter((r) => {
        if (onlyActive && !r.hasActivity) return false;
        if (q) return r.party.name.toLowerCase().includes(q) || (r.party.phone || '').toLowerCase().includes(q);
        return true;
      });
  }, [biz, ym, mode, firmFilter, firms, ctx, groupMap, search, onlyActive]);

  const totalInc = rows.reduce((s, r) => s + r.inc, 0);
  const totalDec = rows.reduce((s, r) => s + r.dec, 0);
  const activeCount = rows.filter((r) => r.hasActivity).length;

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Party Monthly Balance"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            `Party_Monthly_${ym}`,
            ['Name', 'Phone', 'Group', 'Receivable/Increase', 'Payable/Decrease', 'Advance'],
            rows.map((r) => [r.party.name, r.party.phone || '', r.group, r.inc.toFixed(2), r.dec.toFixed(2), r.unlinkedAdv.toFixed(2)])
          )
        }
        extraRight={
          <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setMode('movement')}
              className={`px-3 py-1.5 font-semibold cursor-pointer ${mode === 'movement' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700'}`}
            >
              Movement
            </button>
            <button
              type="button"
              onClick={() => setMode('due')}
              className={`px-3 py-1.5 font-semibold cursor-pointer ${mode === 'due' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700'}`}
            >
              Due (This Period&apos;s Bills)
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
        showDateControls={false}
        extraFilters={
          <>
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-xs">
              {['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m) => (
                <option key={m} value={m}>{new Date(2026, Number(m) - 1, 1).toLocaleString('en', { month: 'long' })}</option>
              ))}
            </select>
            <input type="number" value={year} onChange={(e) => setYear(e.target.value)} className="w-20 px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono-num text-xs" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or phone" className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs" />
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />
              <span>Only parties with activity</span>
            </label>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <KpiTile label="Total Increase" value={formatCurrency(biz.currency, totalInc)} tone="emerald" />
        <KpiTile label="Total Decrease" value={formatCurrency(biz.currency, totalDec)} tone="rose" />
        <KpiTile label="Parties With Activity" value={activeCount} />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Parties ({rows.length})</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3">Contact Info</th>
                <th className="py-2.5 px-3">Group</th>
                <th className="py-2.5 px-3 text-right">Receivable / Inc</th>
                <th className="py-2.5 px-3 text-right">Payable / Dec</th>
                <th className="py-2.5 px-3 text-right">Advance (Unlinked)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.party.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{r.party.name}</td>
                  <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.party.phone || '—'}</td>
                  <td className="py-2.5 px-3 text-slate-600">{r.group}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{r.inc > 0 ? formatCurrency(biz.currency, r.inc) : '—'}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-rose-700">{r.dec > 0 ? formatCurrency(biz.currency, r.dec) : '—'}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{r.unlinkedAdv > 0 ? formatCurrency(biz.currency, r.unlinkedAdv) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 14. PARTY REPORT BY ITEM */
export const PartyByItemPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [itemFilter, setItemFilter] = useState('all');

  const catalog = useMemo(
    () => getUnifiedCatalogItems(biz, firmFilter, firms, ctx.matchesGodown, ctx.businessUnitFilter),
    [biz, firmFilter, firms, ctx]
  );
  const categoryList = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.categoryName))).sort(),
    [catalog]
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map: Record<string, { name: string; saleQty: number; saleAmt: number; purQty: number; purAmt: number }> = {};

    const addEntry = (partyName: string, catalogId: string, categoryName: string, qty: number, amt: number, isSale: boolean) => {
      if (itemFilter !== 'all' && catalogId !== itemFilter) return;
      if (catFilter !== 'all' && categoryName !== catFilter) return;
      if (!map[partyName]) map[partyName] = { name: partyName, saleQty: 0, saleAmt: 0, purQty: 0, purAmt: 0 };
      if (isSale) {
        map[partyName].saleQty += qty;
        map[partyName].saleAmt += amt;
      } else {
        map[partyName].purQty += qty;
        map[partyName].purAmt += amt;
      }
    };

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled' || !matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      const partyName = inv.partyName || (inv.type === 'sale' ? 'Cash Sale' : 'Supplier');
      if (q && !partyName.toLowerCase().includes(q)) continue;

      for (const ln of inv.lines) {
        const res = resolveInvoiceLineIdentity(inv, ln, biz);
        addEntry(partyName, res.catalogId, res.categoryName, res.qty || Number(ln.qty) || 0, res.total, inv.type === 'sale');
      }
    }

    // Unbilled module orders / bookings
    if (ctx.matchesBusinessUnit('Restaurant')) {
      for (const o of biz.restaurantOrders || []) {
        if (o.linkedInvoiceId || o.status === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        const pName = o.customerName || 'Walk-in Guest';
        if (q && !pName.toLowerCase().includes(q)) continue;
        for (const it of o.items) {
          addEntry(pName, it.menuItemId || `rest_${it.name}`, 'Restaurant', Number(it.qty) || 0, (Number(it.qty) || 0) * (Number(it.price) || 0), true);
        }
      }
    }
    if (ctx.matchesBusinessUnit('Pizza Shop')) {
      for (const o of biz.pizzaOrders || []) {
        if (o.linkedInvoiceId || o.stage === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        const pName = o.customerName || 'Pizza Customer';
        if (q && !pName.toLowerCase().includes(q)) continue;
        for (const it of o.items) {
          addEntry(pName, it.menuItemId || `pizza_${it.name}`, it.category || 'Pizza Shop', Number(it.qty) || 0, (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), true);
        }
      }
    }
    if (ctx.matchesBusinessUnit('Printing Press')) {
      for (const j of biz.printingJobs || []) {
        if (j.linkedInvoiceId || j.stage === 'cancelled' || !ctx.matchesDate(j.date)) continue;
        const pName = j.customerName || 'Print Client';
        if (q && !pName.toLowerCase().includes(q)) continue;
        addEntry(pName, j.serviceId || `print_${j.serviceName}`, j.category || 'Printing Press', Number(j.qty) || 1, Number(j.grandTotal) || 0, true);
      }
    }
    if (ctx.matchesBusinessUnit('Travel Agency')) {
      for (const tb of biz.travelBookings || []) {
        if (tb.linkedInvoiceId || tb.status === 'Cancelled' || !matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesDate(tb.date)) continue;
        const pName = tb.partyName || 'Travel Client';
        if (q && !pName.toLowerCase().includes(q)) continue;
        const svcCat = tb.booking?.serviceCategory || 'Travel Service';
        addEntry(pName, `travel_svc_${svcCat}`, 'Travel Agency', 1, Number(tb.totalAmount) || 0, true);
      }
    }
    if (ctx.matchesBusinessUnit('Pharmacy')) {
      for (const ps of biz.pharmacySales || []) {
        if (ps.linkedInvoiceId || !ctx.matchesDate(ps.date)) continue;
        const pName = ps.patientName || 'Walk-in Patient';
        if (q && !pName.toLowerCase().includes(q)) continue;
        for (const ln of ps.lines) {
          addEntry(pName, ln.medicineId || `ph_${ln.brandName}`, 'Pharmacy', Number(ln.unitsDeducted) || 0, Number(ln.lineTotal) || 0, true);
        }
      }
    }

    return Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
  }, [biz, firmFilter, firms, ctx, search, catFilter, itemFilter]);

  const totals = rows.reduce(
    (acc, r) => ({
      sq: acc.sq + r.saleQty,
      sa: acc.sa + r.saleAmt,
      pq: acc.pq + r.purQty,
      pa: acc.pa + r.purAmt,
    }),
    { sq: 0, sa: 0, pq: 0, pa: 0 }
  );

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Party Report By Item"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Party_Report_By_Item',
            ['Name', 'Sale Quantity', 'Sale Amount', 'Purchase Quantity', 'Purchase Amount'],
            rows.map((r) => [r.name, r.saleQty, r.saleAmt.toFixed(2), r.purQty, r.purAmt.toFixed(2)])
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
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by party name..." className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs" />
            <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white text-xs cursor-pointer">
              <option value="all">All Categories</option>
              {categoryList.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={itemFilter} onChange={(e) => setItemFilter(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white text-xs cursor-pointer max-w-[180px]">
              <option value="all">All Items</option>
              {catalog.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.businessUnit})</option>)}
            </select>
          </>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Report Data</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3 text-right">Sale Quantity</th>
                <th className="py-2.5 px-3 text-right">Sale Amount</th>
                <th className="py-2.5 px-3 text-right">Purchase Quantity</th>
                <th className="py-2.5 px-3 text-right">Purchase Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.name} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-medium text-slate-900">{r.name}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{r.saleQty}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.saleAmt)}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{r.purQty}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.purAmt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-mono-num">
          <span>Total Sale Quantity: <strong>{totals.sq}</strong></span>
          <span>Total Sale Amount: <strong className="text-emerald-700">{formatCurrency(biz.currency, totals.sa)}</strong></span>
          <span>Total Purchase Quantity: <strong>{totals.pq}</strong></span>
          <span>Total Purchase Amount: <strong className="text-rose-700">{formatCurrency(biz.currency, totals.pa)}</strong></span>
        </div>
      </div>
    </div>
  );
};

/* 15 & 16. SALE PURCHASE BY PARTY / PARTY GROUP */
export const SalePurchaseByPartyPanel: React.FC<{
  ctx: SharedReportContext;
  byGroup?: boolean;
}> = ({ ctx, byGroup = false }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');

  const partyById = useMemo(() => new Map(biz.parties.map((p) => [p.id, p])), [biz.parties]);
  const groupById = useMemo(() => new Map((biz.partyGroups || []).map((g) => [g.id, g.name])), [biz.partyGroups]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map: Record<string, { label: string; saleAmt: number; purAmt: number }> = {};

    const addAmt = (partyId: string | undefined, partyName: string | undefined, amount: number, isSale: boolean) => {
      let keyLabel = partyName || (isSale ? 'Cash Sale' : 'Supplier');
      if (byGroup) {
        const p = partyId ? partyById.get(partyId) : undefined;
        keyLabel = (p?.groupId && groupById.get(p.groupId)) || 'Ungrouped';
      }
      if (q && !keyLabel.toLowerCase().includes(q)) return;
      if (!map[keyLabel]) map[keyLabel] = { label: keyLabel, saleAmt: 0, purAmt: 0 };
      if (isSale) map[keyLabel].saleAmt += amount;
      else map[keyLabel].purAmt += amount;
    };

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled' || !matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
      if (!ctx.matchesBusinessUnit(getInvoiceBusinessSource(inv, biz))) continue;
      addAmt(inv.partyId, inv.partyName, inv.grandTotal, inv.type === 'sale');
    }

    if (ctx.matchesBusinessUnit('Travel Agency')) {
      for (const tb of biz.travelBookings || []) {
        if (tb.linkedInvoiceId || tb.status === 'Cancelled' || !matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesDate(tb.date)) continue;
        addAmt(tb.partyId, tb.partyName, tb.totalAmount, true);
      }
    }
    if (ctx.matchesBusinessUnit('Printing Press')) {
      for (const j of biz.printingJobs || []) {
        if (j.linkedInvoiceId || j.stage === 'cancelled' || !ctx.matchesDate(j.date)) continue;
        addAmt(j.customerId, j.customerName, j.grandTotal, true);
      }
    }
    if (ctx.matchesBusinessUnit('Restaurant')) {
      for (const o of biz.restaurantOrders || []) {
        if (o.linkedInvoiceId || o.status === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        addAmt(o.customerId, o.customerName, o.grandTotal, true);
      }
    }
    if (ctx.matchesBusinessUnit('Pizza Shop')) {
      for (const o of biz.pizzaOrders || []) {
        if (o.linkedInvoiceId || o.stage === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        addAmt(o.customerId, o.customerName, o.grandTotal, true);
      }
    }
    if (ctx.matchesBusinessUnit('Pharmacy')) {
      for (const ps of biz.pharmacySales || []) {
        if (ps.linkedInvoiceId || !ctx.matchesDate(ps.date)) continue;
        addAmt(ps.customerId, ps.patientName, ps.grandTotal, true);
      }
    }

    return Object.values(map).sort((a, b) => a.label.localeCompare(b.label));
  }, [biz, firmFilter, firms, ctx, search, byGroup, partyById, groupById]);

  const totalSale = rows.reduce((s, r) => s + r.saleAmt, 0);
  const totalPur = rows.reduce((s, r) => s + r.purAmt, 0);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title={byGroup ? 'Sale Purchase By Party Group' : 'Sale Purchase By Party'}
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            byGroup ? 'Sale_Purchase_By_Party_Group' : 'Sale_Purchase_By_Party',
            [byGroup ? 'Group Name' : 'Party Name', 'Sale Amount', 'Purchase Amount'],
            rows.map((r) => [r.label, r.saleAmt.toFixed(2), r.purAmt.toFixed(2)])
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
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={byGroup ? 'Search by group name...' : 'Search by party name...'}
            className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
          />
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Report Data</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-4">{byGroup ? 'Group Name' : 'Name'}</th>
                <th className="py-2.5 px-4 text-right">Sale Amount</th>
                <th className="py-2.5 px-4 text-right">Purchase Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.label} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{r.label}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.saleAmt)}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.purAmt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-6 text-xs font-mono-num">
          <span>Total Sale Amount: <strong className="text-emerald-700">{formatCurrency(biz.currency, totalSale)}</strong></span>
          <span>Total Purchase Amount: <strong className="text-rose-700">{formatCurrency(biz.currency, totalPur)}</strong></span>
        </div>
      </div>
    </div>
  );
};

/* 17. PARTY WISE PROFIT AND LOSS */
export const PartyWisePnlPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'profit' | 'sale'>('name');
  const [selectedPartyName, setSelectedPartyName] = useState<string | null>(null);

  const itemMap = useMemo(() => new Map(biz.items.map((it) => [it.id, it])), [biz.items]);
  const partyPhoneMap = useMemo(() => new Map(biz.parties.map((p) => [p.name.toLowerCase(), p.phone || '-'])), [biz.parties]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    type BillItem = { id: string; date: string; docNo: string; grandTotal: number; businessUnit: BusinessModuleSource };
    const map: Record<string, { name: string; phone: string; bills: number; sale: number; cost: number; incomplete: boolean; invs: BillItem[] }> = {};

    const addBill = (
      pNameRaw: string | undefined,
      phoneRaw: string | undefined,
      docId: string,
      date: string,
      docNo: string,
      saleAmt: number,
      costAmt: number,
      inc: boolean,
      businessUnit: BusinessModuleSource
    ) => {
      const pName = pNameRaw || 'Cash Sale';
      const phone = phoneRaw || partyPhoneMap.get(pName.toLowerCase()) || '-';
      if (q && !pName.toLowerCase().includes(q) && !phone.toLowerCase().includes(q)) return;
      if (!map[pName]) map[pName] = { name: pName, phone, bills: 0, sale: 0, cost: 0, incomplete: false, invs: [] };
      map[pName].bills += 1;
      map[pName].sale += saleAmt;
      map[pName].cost += costAmt;
      if (inc) map[pName].incomplete = true;
      map[pName].invs.push({ id: docId, date, docNo, grandTotal: saleAmt, businessUnit });
    };

    for (const inv of biz.invoices) {
      if (inv.type !== 'sale' || inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;

      const { cost, incomplete } = computeInvoiceCost(inv, itemMap, biz);
      addBill(inv.partyName, inv.phone, inv.id, inv.date, inv.invNo, inv.grandTotal, cost, incomplete, src);
    }

    if (ctx.matchesBusinessUnit('Travel Agency')) {
      for (const tb of biz.travelBookings || []) {
        if (tb.linkedInvoiceId || tb.status === 'Cancelled' || !matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesDate(tb.date)) continue;
        const c = Number(tb.costAmount) || 0;
        addBill(tb.partyName, tb.phone, `tb_${tb.id}`, tb.date, tb.bookingNo, tb.totalAmount, c, c <= 0, 'Travel Agency');
      }
    }
    if (ctx.matchesBusinessUnit('Printing Press')) {
      for (const j of biz.printingJobs || []) {
        if (j.linkedInvoiceId || j.stage === 'cancelled' || !ctx.matchesDate(j.date)) continue;
        const c = Number(j.materialCost) || 0;
        addBill(j.customerName, j.customerPhone, `pj_${j.id}`, j.date, j.jobNo, j.grandTotal, c, c <= 0, 'Printing Press');
      }
    }
    if (ctx.matchesBusinessUnit('Restaurant')) {
      const menuMap = new Map((biz.restaurantMenu || []).map((m) => [m.id, m]));
      for (const o of biz.restaurantOrders || []) {
        if (o.linkedInvoiceId || o.status === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        let c = 0;
        let inc = false;
        for (const it of o.items) {
          const uc = Number(it.costPrice ?? menuMap.get(it.menuItemId)?.costPrice ?? 0) || 0;
          if (uc <= 0) inc = true;
          c += uc * (Number(it.qty) || 0);
        }
        addBill(o.customerName, o.customerPhone, `ro_${o.id}`, o.date, o.orderNo, o.grandTotal, c, inc, 'Restaurant');
      }
    }
    if (ctx.matchesBusinessUnit('Pizza Shop')) {
      const menuMap = new Map((biz.pizzaMenu || []).map((m) => [m.id, m]));
      for (const o of biz.pizzaOrders || []) {
        if (o.linkedInvoiceId || o.stage === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        let c = 0;
        let inc = false;
        for (const it of o.items) {
          const uc = Number(it.costPrice ?? menuMap.get(it.menuItemId)?.costPrice ?? 0) || 0;
          if (uc <= 0) inc = true;
          c += uc * (Number(it.qty) || 0);
        }
        addBill(o.customerName, o.customerPhone, `po_${o.id}`, o.date, o.orderNo, o.grandTotal, c, inc, 'Pizza Shop');
      }
    }
    if (ctx.matchesBusinessUnit('Pharmacy')) {
      for (const ps of biz.pharmacySales || []) {
        if (ps.linkedInvoiceId || !ctx.matchesDate(ps.date)) continue;
        let c = 0;
        let inc = false;
        for (const ln of ps.lines) {
          const uc = Number(ln.costPerUnit) || 0;
          if (uc <= 0) inc = true;
          c += uc * (Number(ln.unitsDeducted) || 0);
        }
        addBill(ps.patientName, ps.patientPhone, `ph_${ps.id}`, ps.date, ps.billNo, ps.grandTotal, c, inc, 'Pharmacy');
      }
    }

    const list = Object.values(map).map((r) => ({
      ...r,
      profit: r.sale - r.cost,
      gpPct: r.sale > 0 ? ((r.sale - r.cost) / r.sale) * 100 : 0,
    }));

    if (sortBy === 'profit') list.sort((a, b) => b.profit - a.profit);
    else if (sortBy === 'sale') list.sort((a, b) => b.sale - a.sale);
    else list.sort((a, b) => a.name.localeCompare(b.name));

    return list;
  }, [biz, firmFilter, firms, ctx, search, sortBy, itemMap, partyPhoneMap]);

  const totals = useMemo(() => {
    const sale = rows.reduce((s, r) => s + r.sale, 0);
    const cost = rows.reduce((s, r) => s + r.cost, 0);
    const profit = sale - cost;
    const gp = sale > 0 ? (profit / sale) * 100 : 0;
    const incompleteCount = rows.filter((r) => r.incomplete).length;
    return { sale, cost, profit, gp, incompleteCount };
  }, [rows]);

  const activePartyObj = selectedPartyName ? rows.find((r) => r.name === selectedPartyName) : null;

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Party Wise Profit and Loss"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Party_Wise_Profit_Loss',
            ['Party Name', 'Phone', 'Bills', 'Sale Amount', 'Cost', 'Profit/Loss', 'GP %'],
            rows.map((r) => [r.name, r.phone, r.bills, r.sale.toFixed(2), r.cost.toFixed(2), r.profit.toFixed(2), `${r.gpPct.toFixed(2)}%`])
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
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'name' | 'profit' | 'sale')} className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white text-xs cursor-pointer">
              <option value="name">Party Name (A-Z)</option>
              <option value="profit">Profit (High-Low)</option>
              <option value="sale">Sale (High-Low)</option>
            </select>
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search party/phone" className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs" />
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <KpiTile label="Total Sale Amount" value={formatCurrency(biz.currency, totals.sale)} />
        <KpiTile label="Total Cost" value={formatCurrency(biz.currency, totals.cost)} tone="amber" />
        <KpiTile label="Total Profit(+)/Loss(-)" value={formatCurrency(biz.currency, totals.profit)} tone={totals.profit >= 0 ? 'emerald' : 'rose'} />
        <KpiTile label="Overall GP %" value={`${totals.gp.toFixed(2)}%`} tone="blue" />
        <KpiTile label="Cost Data Incomplete" value={`${totals.incompleteCount} part(y/ies)`} tone="amber" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Profit by Party ({rows.length})</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Party Name</th>
                <th className="py-2.5 px-3">Phone No.</th>
                <th className="py-2.5 px-3 text-right">Bills</th>
                <th className="py-2.5 px-3 text-right">Sale Amount</th>
                <th className="py-2.5 px-3 text-right">Cost</th>
                <th className="py-2.5 px-3 text-right">Profit(+)/Loss(-)</th>
                <th className="py-2.5 px-3 text-right">GP %</th>
                <th className="py-2.5 px-3 text-center">Cost Note</th>
                <th className="py-2.5 px-3 text-right">Bills</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.name} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-medium text-slate-900">{r.name}</td>
                  <td className="py-2.5 px-3 font-mono-num text-slate-600">{r.phone}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{r.bills}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.sale)}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, r.cost)}</td>
                  <td className={`py-2.5 px-3 text-right font-mono-num font-semibold ${r.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {formatCurrency(biz.currency, r.profit)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{r.gpPct.toFixed(2)}%</td>
                  <td className="py-2.5 px-3 text-center text-amber-600">{r.incomplete ? 'Incomplete' : '—'}</td>
                  <td className="py-2.5 px-3 text-right">
                    <button type="button" onClick={() => setSelectedPartyName(r.name)} className="text-indigo-600 font-semibold hover:underline cursor-pointer">
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {activePartyObj && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Bills — {activePartyObj.name}</h4>
              <button type="button" onClick={() => setSelectedPartyName(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b text-slate-500">
                    <th className="py-2 px-2 text-left">Date</th>
                    <th className="py-2 px-2 text-left">Doc #</th>
                    <th className="py-2 px-2 text-left">Business Unit</th>
                    <th className="py-2 px-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activePartyObj.invs.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-2 px-2 font-mono-num">{inv.date}</td>
                      <td className="py-2 px-2 font-mono-num font-semibold">{inv.docNo}</td>
                      <td className="py-2 px-2">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">{inv.businessUnit}</span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono-num font-bold">{formatCurrency(biz.currency, inv.grandTotal)}</td>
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
