import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Columns,
  Landmark,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  matchesFirmFilter,
  uid,
} from '../../data/store';
import {
  BusinessModuleSource,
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
  ReportFilterShell,
  ReportHeaderBar,
  SharedReportContext,
  splitExpenseCashBank,
  splitPaymentCashBank,
} from './reportUtils';
import {
  ActiveColumnFilterBar,
  FilterTh,
  getSplitModeFilterTokens,
  useColumnFilters,
} from './ReportColumnFilter';

/* 7. EXPENSE REPORT */
export const ExpenseReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [partyFilter, setPartyFilter] = useState('all');
  const [payModeFilter, setPayModeFilter] = useState<PaymentModeFilterValue>('all');
  const [searchExpNo, setSearchExpNo] = useState('');

  const exps = useMemo(() => {
    const q = searchExpNo.trim().toLowerCase();
    return biz.expenses
      .filter((e) => {
        if (!matchesFirmFilter(e, firmFilter, firms) || !ctx.matchesGodown(e.godown) || !ctx.matchesDate(e.date)) return false;
        if (!ctx.matchesBusinessUnit(getExpenseBusinessSource(e))) return false;
        if (partyFilter !== 'all' && e.partyId !== partyFilter) return false;
        if (q && !(e.expNo || '').toLowerCase().includes(q) && !e.category.toLowerCase().includes(q) && !(e.note || '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .map((e) => ({ e, sp: splitExpenseCashBank(e, ctx.bankNames, biz) }))
      .filter(({ sp }) => matchesPaymentModeFilter(sp, payModeFilter))
      .sort((a, b) => b.e.date.localeCompare(a.e.date));
  }, [biz, firmFilter, firms, ctx, partyFilter, payModeFilter, searchExpNo]);

  const expGetters = useMemo(
    () => ({
      date: ({ e }: (typeof exps)[number]) => e.date,
      expNo: ({ e }: (typeof exps)[number]) => e.expNo || e.id.slice(-4),
      businessUnit: ({ e }: (typeof exps)[number]) => getExpenseBusinessSource(e),
      party: ({ e }: (typeof exps)[number]) => e.partyName || 'STORE EXPENCE',
      category: ({ e }: (typeof exps)[number]) => e.category,
      mode: ({ sp }: (typeof exps)[number]) => getSplitModeFilterTokens(sp.modeLabel, sp.modes),
      amount: ({ e }: (typeof exps)[number]) => formatCurrency(biz.currency, e.amount),
      due: ({ e, sp }: (typeof exps)[number]) => {
        const paid = sp.cash + sp.bank + sp.pettyCash;
        return formatCurrency(biz.currency, Math.max(0, e.amount - paid));
      },
      status: ({ e, sp }: (typeof exps)[number]) => {
        const paid = sp.cash + sp.bank + sp.pettyCash;
        const due = Math.max(0, e.amount - paid);
        return due <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Unpaid';
      },
    }),
    [biz.currency]
  );

  const expFilter = useColumnFilters(exps, expGetters);
  const visibleExps = expFilter.rows;

  const totalExpense = visibleExps.reduce((s, { e }) => s + e.amount, 0);
  const totalPaid = visibleExps.reduce((s, { sp }) => s + sp.cash + sp.bank + sp.pettyCash, 0);
  const totalCash = visibleExps.reduce((s, { sp }) => s + sp.cash, 0);
  const totalBank = visibleExps.reduce((s, { sp }) => s + sp.bank, 0);
  const totalPetty = visibleExps.reduce((s, { sp }) => s + sp.pettyCash, 0);
  const totalDue = Math.max(0, totalExpense - totalPaid);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Expense Report"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Expense_Report',
            ['Date', 'Exp No', 'Business Unit', 'Party', 'Category', 'Payment Type', 'Cash', 'Bank', 'Petty Cash', 'Amount', 'Balance Due', 'Status'],
            visibleExps.map(({ e, sp }) => {
              const paid = sp.cash + sp.bank + sp.pettyCash;
              const due = Math.max(0, e.amount - paid);
              const status = due <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Unpaid';
              return [
                e.date,
                e.expNo || e.id.slice(-4),
                getExpenseBusinessSource(e),
                e.partyName || 'STORE EXPENCE',
                e.category,
                sp.modeLabel,
                sp.cash.toFixed(2),
                sp.bank.toFixed(2),
                sp.pettyCash.toFixed(2),
                e.amount.toFixed(2),
                due.toFixed(2),
                status,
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
            <select
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer max-w-[170px]"
            >
              <option value="all">All Parties</option>
              {biz.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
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
              <option value="credit">Credit / Unpaid</option>
            </select>
            <div className="relative min-w-[140px] max-w-[190px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchExpNo}
                onChange={(e) => setSearchExpNo(e.target.value)}
                placeholder="Search Exp No."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <KpiTile label="Total Expense" value={formatCurrency(biz.currency, totalExpense)} tone="rose" />
        <KpiTile label="Total Paid" value={formatCurrency(biz.currency, totalPaid)} tone="emerald" />
        <KpiTile label="Balance Due" value={formatCurrency(biz.currency, totalDue)} tone="amber" />
        <KpiTile label="Cash Paid" value={formatCurrency(biz.currency, totalCash)} tone="emerald" />
        <KpiTile label="Bank Paid" value={formatCurrency(biz.currency, totalBank)} tone="blue" />
        <KpiTile label="Petty Cash Paid" value={formatCurrency(biz.currency, totalPetty)} tone="indigo" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            Transactions ({visibleExps.length})
          </span>
          <ActiveColumnFilterBar
            activeCount={expFilter.activeCount}
            visibleCount={visibleExps.length}
            totalCount={exps.length}
            onClear={expFilter.clearAll}
          />
        </div>
        <div className="overflow-x-auto max-h-[520px]">
          <table data-native-col-filter="true" className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
              <tr>
                <FilterTh label="Date" colKey="date" active={Boolean(expFilter.filters.date)} isOpen={expFilter.openColKey === 'date'} onOpen={expFilter.openFilterFor} />
                <FilterTh label="Exp No." colKey="expNo" active={Boolean(expFilter.filters.expNo)} isOpen={expFilter.openColKey === 'expNo'} onOpen={expFilter.openFilterFor} />
                <FilterTh label="Business Unit" colKey="businessUnit" active={Boolean(expFilter.filters.businessUnit)} isOpen={expFilter.openColKey === 'businessUnit'} onOpen={expFilter.openFilterFor} />
                <FilterTh label="Party" colKey="party" active={Boolean(expFilter.filters.party)} isOpen={expFilter.openColKey === 'party'} onOpen={expFilter.openFilterFor} />
                <FilterTh label="Category" colKey="category" active={Boolean(expFilter.filters.category)} isOpen={expFilter.openColKey === 'category'} onOpen={expFilter.openFilterFor} />
                <FilterTh label="Payment Type" colKey="mode" active={Boolean(expFilter.filters.mode)} isOpen={expFilter.openColKey === 'mode'} onOpen={expFilter.openFilterFor} />
                <FilterTh label="Amount" colKey="amount" align="right" active={Boolean(expFilter.filters.amount)} isOpen={expFilter.openColKey === 'amount'} onOpen={expFilter.openFilterFor} />
                <FilterTh label="Balance Due" colKey="due" align="right" active={Boolean(expFilter.filters.due)} isOpen={expFilter.openColKey === 'due'} onOpen={expFilter.openFilterFor} />
                <FilterTh label="Status" colKey="status" align="center" active={Boolean(expFilter.filters.status)} isOpen={expFilter.openColKey === 'status'} onOpen={expFilter.openFilterFor} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleExps.length === 0 ? (
                <tr><td colSpan={9} className="py-10 text-center text-slate-400">No expenses found for selected filters.</td></tr>
              ) : (
                visibleExps.map(({ e, sp }) => {
                  const paid = sp.cash + sp.bank + sp.pettyCash;
                  const due = Math.max(0, e.amount - paid);
                  const status = due <= 0.01 ? 'Paid' : paid > 0.01 ? 'Partial' : 'Unpaid';
                  const bu = getExpenseBusinessSource(e);
                  return (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{e.date}</td>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{e.expNo || e.id.slice(-4)}</td>
                      <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{bu}</span></td>
                      <td className="py-2.5 px-3">{e.partyName || 'STORE EXPENCE'}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold uppercase">{e.category}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col gap-0.5">
                          <PaymentModeBadges modes={sp.modes} modeLabel={sp.modeLabel} currency={biz.currency} showAmounts />
                          {sp.linkedPaymentRefs.length > 0 && (
                            <span className="text-[10px] text-slate-400">
                              Linked: {sp.linkedPaymentRefs.join(', ')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, e.amount)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, due)}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${status === 'Paid' ? 'bg-emerald-50 text-emerald-700' : status === 'Partial' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'}`}>
                          {status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-bold">
          <span>Total Paid: <span className="font-mono-num text-slate-900">{formatCurrency(biz.currency, totalPaid)}</span></span>
          <span>Total Balance Due: <span className="font-mono-num text-amber-700">{formatCurrency(biz.currency, totalDue)}</span></span>
          <span>Total Expense: <span className="font-mono-num text-rose-600">{formatCurrency(biz.currency, totalExpense)}</span></span>
        </div>
      </div>
      {expFilter.popover}
    </div>
  );
};

/* 8. EXPENSE CATEGORY REPORT */
export const ExpenseCategoryReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const map: Record<string, { category: string; type: 'Direct' | 'Indirect'; amount: number; count: number }> = {};
    for (const e of biz.expenses) {
      if (!matchesFirmFilter(e, firmFilter, firms) || !ctx.matchesGodown(e.godown) || !ctx.matchesDate(e.date)) continue;
      if (!ctx.matchesBusinessUnit(getExpenseBusinessSource(e))) continue;
      const cat = (e.category || 'General').trim();
      if (!map[cat]) {
        const lower = cat.toLowerCase();
        const isIndirect = lower.includes('salary') || lower.includes('food') || lower.includes('rent') || lower.includes('staff') || lower.includes('utility') || lower.includes('internet');
        map[cat] = { category: cat, type: isIndirect ? 'Indirect' : 'Direct', amount: 0, count: 0 };
      }
      map[cat].amount += e.amount;
      map[cat].count += 1;
    }
    const q = search.trim().toLowerCase();
    return Object.values(map)
      .filter((r) => (!q ? true : r.category.toLowerCase().includes(q)))
      .sort((a, b) => b.amount - a.amount);
  }, [biz.expenses, firmFilter, firms, ctx, search]);

  const total = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Expense Category Report"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Expense_Category_Report',
            ['Expense Category', 'Category Type', 'Count', 'Amount'],
            rows.map((r) => [r.category, r.type, r.count, r.amount.toFixed(2)])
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
          <div className="relative min-w-[150px] max-w-[200px]">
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Summary by Category</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-4">Expense Category</th>
                <th className="py-2.5 px-4">Category Type</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={3} className="py-10 text-center text-slate-400">No expense categories found.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.category} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.category}</td>
                    <td className="py-2.5 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${r.type === 'Indirect' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-700'}`}>
                        {r.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end text-xs font-bold">
          <span>Total Expense: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, total)}</span></span>
        </div>
      </div>
    </div>
  );
};

/* 9. EXPENSE ITEM REPORT */
export const ExpenseItemReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const map: Record<string, { name: string; qty: number; amount: number }> = {};
    for (const e of biz.expenses) {
      if (!matchesFirmFilter(e, firmFilter, firms) || !ctx.matchesGodown(e.godown) || !ctx.matchesDate(e.date)) continue;
      if (!ctx.matchesBusinessUnit(getExpenseBusinessSource(e))) continue;
      if (e.lines && e.lines.length > 0) {
        for (const l of e.lines) {
          const name = l.name || e.category;
          if (!map[name]) map[name] = { name, qty: 0, amount: 0 };
          map[name].qty += Number(l.qty) || 1;
          map[name].amount += Number(l.total) || 0;
        }
      } else {
        const name = (e.note || e.category || 'Expense').trim();
        if (!map[name]) map[name] = { name, qty: 0, amount: 0 };
        map[name].qty += 1;
        map[name].amount += e.amount;
      }
    }
    const q = search.trim().toLowerCase();
    return Object.values(map)
      .filter((r) => (!q ? true : r.name.toLowerCase().includes(q)))
      .sort((a, b) => b.amount - a.amount);
  }, [biz.expenses, firmFilter, firms, ctx, search]);

  const totalQty = rows.reduce((s, r) => s + r.qty, 0);
  const totalAmt = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Expense Item Report"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Expense_Item_Report',
            ['Expense Item', 'Unit Price (Avg.)', 'Quantity', 'Amount'],
            rows.map((r) => [r.name, (r.qty > 0 ? r.amount / r.qty : 0).toFixed(2), r.qty, r.amount.toFixed(2)])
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
          <div className="relative min-w-[150px] max-w-[200px]">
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Summary by Item</div>
        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-4">Expense Item</th>
                <th className="py-2.5 px-4 text-right">Unit Price (Avg.)</th>
                <th className="py-2.5 px-4 text-right">Quantity</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={4} className="py-10 text-center text-slate-400">No expense items found.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.name} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.name}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.qty > 0 ? r.amount / r.qty : 0)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.qty}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-between text-xs font-bold">
          <span>Total Quantity: <span className="font-mono-num">{totalQty}</span></span>
          <span>Total Amount: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, totalAmt)}</span></span>
        </div>
      </div>
    </div>
  );
};

/* 10. SALE / PURCHASE ORDERS REPORT */
export const SalePurchaseOrdersPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [partySearch, setPartySearch] = useState('');
  const [orderType, setOrderType] = useState<'all' | 'sale_order' | 'purchase_order'>('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const orders = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    type UnifiedOrder = {
      id: string;
      date: string;
      docNo: string;
      partyName: string;
      dueDate: string;
      status: string;
      typeLabel: string;
      businessUnit: BusinessModuleSource;
      grandTotal: number;
      paidAmount: number;
    };
    const out: UnifiedOrder[] = [];

    for (const doc of biz.salesDocs || []) {
      if (doc.docType !== 'sale_order' && doc.docType !== 'purchase_order') continue;
      if (orderType !== 'all' && doc.docType !== orderType) continue;
      if (statusFilter !== 'all' && doc.status !== statusFilter) continue;
      if (!matchesFirmFilter(doc, firmFilter, firms) || !ctx.matchesGodown(doc.godown) || !ctx.matchesDate(doc.date)) continue;
      const src = getSalesDocBusinessSource(doc, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      if (q && !(doc.partyName || '').toLowerCase().includes(q) && !doc.docNo.toLowerCase().includes(q)) continue;
      out.push({
        id: doc.id,
        date: doc.date,
        docNo: doc.docNo,
        partyName: doc.partyName,
        dueDate: doc.dueDate || '-',
        status: doc.status,
        typeLabel: doc.docType === 'sale_order' ? 'Sale Order' : 'Purchase Order',
        businessUnit: src,
        grandTotal: doc.grandTotal,
        paidAmount: Number(doc.paidAmount) || 0,
      });
    }

    if (orderType === 'all' || orderType === 'sale_order') {
      const matchSt = (st: string) => {
        if (statusFilter === 'all') return true;
        if (statusFilter === 'Open') return !['cancelled', 'Cancelled', 'billed', 'delivered', 'completed', 'Completed'].includes(st);
        if (statusFilter === 'Converted') return ['billed', 'delivered', 'completed', 'Completed'].includes(st);
        if (statusFilter === 'Cancelled') return st.toLowerCase() === 'cancelled';
        return st === statusFilter;
      };

      if (ctx.matchesBusinessUnit('Printing Press')) {
        for (const j of biz.printingJobs || []) {
          if (!ctx.matchesDate(j.date) || !matchSt(j.stage)) continue;
          if (q && !(j.customerName || '').toLowerCase().includes(q) && !j.jobNo.toLowerCase().includes(q)) continue;
          out.push({
            id: `pj_${j.id}`,
            date: j.date,
            docNo: j.jobNo,
            partyName: j.customerName,
            dueDate: j.dueDate || '-',
            status: j.linkedInvoiceId ? 'Converted' : j.stage,
            typeLabel: 'Print Job Order',
            businessUnit: 'Printing Press',
            grandTotal: j.grandTotal,
            paidAmount: Number(j.advancePaid) || 0,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Restaurant')) {
        for (const o of biz.restaurantOrders || []) {
          if (!ctx.matchesDate(o.date) || !matchSt(o.status)) continue;
          if (q && !(o.customerName || '').toLowerCase().includes(q) && !o.orderNo.toLowerCase().includes(q)) continue;
          out.push({
            id: `ro_${o.id}`,
            date: o.date,
            docNo: o.orderNo,
            partyName: o.customerName || 'Walk-in Guest',
            dueDate: '-',
            status: o.linkedInvoiceId ? 'Converted' : o.status,
            typeLabel: `Restaurant (${o.orderType})`,
            businessUnit: 'Restaurant',
            grandTotal: o.grandTotal,
            paidAmount: Number(o.paidAmount) || 0,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Pizza Shop')) {
        for (const o of biz.pizzaOrders || []) {
          if (!ctx.matchesDate(o.date) || !matchSt(o.stage)) continue;
          if (q && !(o.customerName || '').toLowerCase().includes(q) && !o.orderNo.toLowerCase().includes(q)) continue;
          out.push({
            id: `po_${o.id}`,
            date: o.date,
            docNo: o.orderNo,
            partyName: o.customerName || 'Pizza Customer',
            dueDate: '-',
            status: o.linkedInvoiceId ? 'Converted' : o.stage,
            typeLabel: `Pizza (${o.orderType})`,
            businessUnit: 'Pizza Shop',
            grandTotal: o.grandTotal,
            paidAmount: Number(o.paidAmount) || 0,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Travel Agency')) {
        for (const tb of biz.travelBookings || []) {
          if (!matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesDate(tb.date) || !matchSt(tb.status)) continue;
          if (q && !(tb.partyName || '').toLowerCase().includes(q) && !tb.bookingNo.toLowerCase().includes(q)) continue;
          out.push({
            id: `tb_${tb.id}`,
            date: tb.date,
            docNo: tb.bookingNo,
            partyName: tb.partyName,
            dueDate: tb.booking?.departureDate || tb.booking?.flightDate || '-',
            status: tb.linkedInvoiceId ? 'Converted' : tb.status,
            typeLabel: 'Travel Booking',
            businessUnit: 'Travel Agency',
            grandTotal: tb.totalAmount,
            paidAmount: Number(tb.paidAmount) || 0,
          });
        }
      }
    }

    return out.sort((a, b) => b.date.localeCompare(a.date));
  }, [biz, orderType, statusFilter, firmFilter, firms, ctx, partySearch]);

  const totalAmount = orders.reduce((s, o) => s + o.grandTotal, 0);
  const totalAdvance = orders.reduce((s, o) => s + o.paidAmount, 0);
  const totalBalance = Math.max(0, totalAmount - totalAdvance);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Orders Report (Sales & Purchases)"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Orders_Report',
            ['Date', 'Order No', 'Business Unit', 'Name', 'Due Date', 'Status', 'Type', 'Total', 'Advance', 'Balance'],
            orders.map((o) => [
              o.date,
              o.docNo,
              o.businessUnit,
              o.partyName,
              o.dueDate || '-',
              o.status,
              o.typeLabel,
              o.grandTotal.toFixed(2),
              o.paidAmount.toFixed(2),
              Math.max(0, o.grandTotal - o.paidAmount).toFixed(2),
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
            <input
              type="text"
              value={partySearch}
              onChange={(e) => setPartySearch(e.target.value)}
              placeholder="Party filter"
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs max-w-[150px]"
            />
            <select value={orderType} onChange={(e) => setOrderType(e.target.value as 'all' | 'sale_order' | 'purchase_order')} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="all">All Orders</option>
              <option value="sale_order">Sale Order</option>
              <option value="purchase_order">Purchase Order</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="all">All Status</option>
              <option value="Open">Open</option>
              <option value="Converted">Converted</option>
              <option value="Paid">Paid</option>
              <option value="Unpaid">Unpaid</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile label="Total Orders" value={orders.length} />
        <KpiTile label="Total Amount" value={formatCurrency(biz.currency, totalAmount)} tone="blue" />
        <KpiTile label="Total Advance" value={formatCurrency(biz.currency, totalAdvance)} tone="emerald" />
        <KpiTile label="Total Balance" value={formatCurrency(biz.currency, totalBalance)} tone="amber" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Order Details</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Order No.</th>
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3">Due Date</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3 text-right">Advance</th>
                <th className="py-2.5 px-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr><td colSpan={10} className="py-12 text-center text-slate-400">No orders found for this period.</td></tr>
              ) : (
                orders.map((o) => {
                  const adv = o.paidAmount;
                  const bal = Math.max(0, o.grandTotal - adv);
                  return (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{o.date}</td>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{o.docNo}</td>
                      <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{o.businessUnit}</span></td>
                      <td className="py-2.5 px-3 font-medium">{o.partyName}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-500">{o.dueDate || '—'}</td>
                      <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">{o.status}</span></td>
                      <td className="py-2.5 px-3">{o.typeLabel}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, o.grandTotal)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, adv)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-amber-700">{formatCurrency(biz.currency, bal)}</td>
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

/* 11. SALE / PURCHASE ORDER ITEM REPORT */
export const SalePurchaseOrderItemPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [searchItem, setSearchItem] = useState('');
  const [orderType, setOrderType] = useState<'all' | 'sale_order' | 'purchase_order'>('sale_order');
  const [statusFilter, setStatusFilter] = useState('all');

  const rows = useMemo(() => {
    const q = searchItem.trim().toLowerCase();
    const map: Record<string, { itemName: string; businessUnit: BusinessModuleSource; primaryQty: number; secQty: number; freeQty: number; amount: number }> = {};

    const addItem = (key: string, itemName: string, businessUnit: BusinessModuleSource, qty: number, secQty: number, amt: number) => {
      if (q && !itemName.toLowerCase().includes(q)) return;
      if (!map[key]) map[key] = { itemName, businessUnit, primaryQty: 0, secQty: 0, freeQty: 0, amount: 0 };
      map[key].primaryQty += qty;
      map[key].secQty += secQty;
      map[key].amount += amt;
    };

    for (const doc of biz.salesDocs || []) {
      if (doc.docType !== 'sale_order' && doc.docType !== 'purchase_order') continue;
      if (orderType !== 'all' && doc.docType !== orderType) continue;
      if (statusFilter !== 'all' && doc.status !== statusFilter) continue;
      if (!matchesFirmFilter(doc, firmFilter, firms) || !ctx.matchesGodown(doc.godown) || !ctx.matchesDate(doc.date)) continue;
      const src = getSalesDocBusinessSource(doc, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;

      for (const l of doc.lines) {
        addItem(l.itemId || l.name, l.name, src, Number(l.qty) || 0, Number(l.secQty) || 0, Number(l.total) || 0);
      }
    }

    if (orderType === 'all' || orderType === 'sale_order') {
      const matchSt = (st: string) => {
        if (statusFilter === 'all') return true;
        if (statusFilter === 'Open') return !['cancelled', 'Cancelled', 'billed', 'delivered', 'completed', 'Completed'].includes(st);
        if (statusFilter === 'Converted') return ['billed', 'delivered', 'completed', 'Completed'].includes(st);
        if (statusFilter === 'Cancelled') return st.toLowerCase() === 'cancelled';
        return st === statusFilter;
      };
      if (ctx.matchesBusinessUnit('Printing Press')) {
        for (const j of biz.printingJobs || []) {
          if (!ctx.matchesDate(j.date) || !matchSt(j.stage)) continue;
          addItem(j.serviceId || `print_${j.serviceName}`, j.serviceName, 'Printing Press', Number(j.qty) || 1, 0, Number(j.grandTotal) || 0);
        }
      }
      if (ctx.matchesBusinessUnit('Restaurant')) {
        for (const o of biz.restaurantOrders || []) {
          if (!ctx.matchesDate(o.date) || !matchSt(o.status)) continue;
          for (const it of o.items) {
            addItem(it.menuItemId || `rest_${it.name}`, it.name, 'Restaurant', Number(it.qty) || 0, 0, (Number(it.qty) || 0) * (Number(it.price) || 0));
          }
        }
      }
      if (ctx.matchesBusinessUnit('Pizza Shop')) {
        for (const o of biz.pizzaOrders || []) {
          if (!ctx.matchesDate(o.date) || !matchSt(o.stage)) continue;
          for (const it of o.items) {
            addItem(it.menuItemId || `pizza_${it.name}`, `${it.name} (${it.size})`, 'Pizza Shop', Number(it.qty) || 0, 0, (Number(it.qty) || 0) * (Number(it.unitPrice) || 0));
          }
        }
      }
      if (ctx.matchesBusinessUnit('Travel Agency')) {
        for (const tb of biz.travelBookings || []) {
          if (!matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesDate(tb.date) || !matchSt(tb.status)) continue;
          const cat = tb.booking?.serviceCategory || 'Travel Service';
          addItem(`travel_${cat}`, cat, 'Travel Agency', 1, 0, Number(tb.totalAmount) || 0);
        }
      }
    }

    return Object.values(map).sort((a, b) => b.amount - a.amount);
  }, [biz, orderType, statusFilter, firmFilter, firms, ctx, searchItem]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Order Item Report (Sales & Purchases)"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Order_Item_Report',
            ['Item Name', 'Business Unit', 'Primary Qty', 'Secondary Qty', 'Free Qty', 'Amount'],
            rows.map((r) => [r.itemName, r.businessUnit, r.primaryQty.toFixed(2), r.secQty.toFixed(2), r.freeQty.toFixed(2), r.amount.toFixed(2)])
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
            <input
              type="text"
              value={searchItem}
              onChange={(e) => setSearchItem(e.target.value)}
              placeholder="Search item..."
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs max-w-[160px]"
            />
            <select value={orderType} onChange={(e) => setOrderType(e.target.value as 'all' | 'sale_order' | 'purchase_order')} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="sale_order">Sale Order</option>
              <option value="purchase_order">Purchase Order</option>
              <option value="all">All Orders</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="all">All Status</option>
              <option value="Open">Open</option>
              <option value="Converted">Converted</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Order Items Summary</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-4">Item Name</th>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4 text-right">Primary Qty</th>
                <th className="py-2.5 px-4 text-right">Secondary Qty</th>
                <th className="py-2.5 px-4 text-right">Free Qty</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={6} className="py-12 text-center text-slate-400">No items found in orders for this period.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={`${r.businessUnit}_${r.itemName}`} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.itemName}</td>
                    <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{r.businessUnit}</span></td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.primaryQty.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.secQty.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.freeQty.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold">{formatCurrency(biz.currency, r.amount)}</td>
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

/* 12. USER TRANSACTIONS REPORT (SYNC & SHARE) */
export const UserTransactionsPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const usersList = useMemo(() => {
    const s = new Set<string>();
    for (const u of biz.syncedUsers || []) if (u.name) s.add(u.name);
    for (const e of biz.employees || []) if (e.name) s.add(e.name);
    for (const inv of biz.invoices) {
      if (inv.createdByName) s.add(inv.createdByName);
      if (inv.salesperson) s.add(inv.salesperson);
    }
    for (const p of biz.payments || []) if (p.createdByName) s.add(p.createdByName);
    for (const ex of biz.expenses || []) if (ex.createdByName) s.add(ex.createdByName);
    if (s.size === 0) s.add(biz.name || 'Owner');
    return Array.from(s).sort();
  }, [biz.syncedUsers, biz.employees, biz.invoices, biz.payments, biz.expenses, biz.name]);

  const [selectedUser, setSelectedUser] = useState<string>('all');
  const [subTab, setSubTab] = useState<'all' | 'sales' | 'purchases' | 'payments'>('all');

  const computed = useMemo(() => {
    const rows: {
      id: string;
      date: string;
      docNo: string;
      businessUnit: BusinessModuleSource;
      type: string;
      category: 'sales' | 'purchases' | 'payments';
      party: string;
      amount: number;
      received: number;
      paid: number;
    }[] = [];

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled' || !matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      const actor = inv.createdByName || inv.salesperson || biz.name || 'Owner';
      if (selectedUser !== 'all' && actor !== selectedUser) continue;

      const rec = getInvoiceReceivedAmount(inv);
      rows.push({
        id: inv.id,
        date: inv.date,
        docNo: inv.invNo,
        businessUnit: src,
        type: inv.type === 'sale' ? (inv.salesperson ? 'pos' : 'sale') : 'purchase',
        category: inv.type === 'sale' ? 'sales' : 'purchases',
        party: inv.partyName || (inv.type === 'sale' ? 'Cash Sale' : 'Supplier'),
        amount: inv.grandTotal,
        received: inv.type === 'sale' ? rec : 0,
        paid: inv.type === 'purchase' ? rec : 0,
      });
    }

    if (ctx.matchesBusinessUnit('Restaurant')) {
      for (const o of biz.restaurantOrders || []) {
        if (o.linkedInvoiceId || o.status === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        const actor = o.waiterName || biz.name || 'Owner';
        if (selectedUser !== 'all' && actor !== selectedUser) continue;
        rows.push({
          id: `ro_${o.id}`,
          date: o.date,
          docNo: o.orderNo,
          businessUnit: 'Restaurant',
          type: 'restaurant',
          category: 'sales',
          party: o.customerName || 'Walk-in Guest',
          amount: o.grandTotal,
          received: Number(o.paidAmount) || 0,
          paid: 0,
        });
      }
    }
    if (ctx.matchesBusinessUnit('Pizza Shop')) {
      for (const o of biz.pizzaOrders || []) {
        if (o.linkedInvoiceId || o.stage === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        const actor = o.riderName || biz.name || 'Owner';
        if (selectedUser !== 'all' && actor !== selectedUser) continue;
        rows.push({
          id: `po_${o.id}`,
          date: o.date,
          docNo: o.orderNo,
          businessUnit: 'Pizza Shop',
          type: 'pizza',
          category: 'sales',
          party: o.customerName || 'Pizza Customer',
          amount: o.grandTotal,
          received: Number(o.paidAmount) || 0,
          paid: 0,
        });
      }
    }
    if (ctx.matchesBusinessUnit('Printing Press')) {
      for (const j of biz.printingJobs || []) {
        if (j.linkedInvoiceId || j.stage === 'cancelled' || !ctx.matchesDate(j.date)) continue;
        const actor = j.designerName || j.operatorName || biz.name || 'Owner';
        if (selectedUser !== 'all' && actor !== selectedUser) continue;
        rows.push({
          id: `pj_${j.id}`,
          date: j.date,
          docNo: j.jobNo,
          businessUnit: 'Printing Press',
          type: 'print-job',
          category: 'sales',
          party: j.customerName || 'Print Client',
          amount: j.grandTotal,
          received: Number(j.advancePaid) || 0,
          paid: 0,
        });
      }
    }
    if (ctx.matchesBusinessUnit('Travel Agency')) {
      for (const tb of biz.travelBookings || []) {
        if (tb.linkedInvoiceId || tb.status === 'Cancelled' || !matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesDate(tb.date)) continue;
        const actor = biz.name || 'Owner';
        if (selectedUser !== 'all' && actor !== selectedUser) continue;
        rows.push({
          id: `tb_${tb.id}`,
          date: tb.date,
          docNo: tb.bookingNo,
          businessUnit: 'Travel Agency',
          type: 'travel',
          category: 'sales',
          party: tb.partyName || 'Travel Client',
          amount: tb.totalAmount,
          received: Number(tb.paidAmount) || 0,
          paid: 0,
        });
      }
    }
    if (ctx.matchesBusinessUnit('Pharmacy')) {
      for (const ps of biz.pharmacySales || []) {
        if (ps.linkedInvoiceId || !ctx.matchesDate(ps.date)) continue;
        const actor = biz.pharmacyConfig?.pharmacistName || biz.name || 'Owner';
        if (selectedUser !== 'all' && actor !== selectedUser) continue;
        rows.push({
          id: `ph_${ps.id}`,
          date: ps.date,
          docNo: ps.billNo,
          businessUnit: 'Pharmacy',
          type: 'pharmacy',
          category: 'sales',
          party: ps.patientName || 'Walk-in Patient',
          amount: ps.grandTotal,
          received: Number(ps.paidAmount) || 0,
          paid: 0,
        });
      }
    }

    for (const p of biz.payments) {
      if (!matchesFirmFilter(p, firmFilter, firms) || !ctx.matchesDate(p.date)) continue;
      const actor = p.createdByName || biz.name || 'Owner';
      if (selectedUser !== 'all' && actor !== selectedUser) continue;
      const src = getPaymentBusinessSource(p, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      const sp = splitPaymentCashBank(p, ctx.bankNames, biz);
      const tot = sp.cash + sp.bank + sp.pettyCash;
      rows.push({
        id: p.id,
        date: p.date,
        docNo: p.receiptNo || p.id.slice(-4),
        businessUnit: src,
        type: p.type === 'Received' ? 'payment-in' : 'payment-out',
        category: 'payments',
        party: p.deliveryCompanyName || p.partyName,
        amount: tot,
        received: p.type === 'Received' ? tot : 0,
        paid: p.type === 'Paid' ? tot : 0,
      });
    }

    for (const exp of biz.expenses || []) {
      if (!matchesFirmFilter(exp, firmFilter, firms) || !ctx.matchesGodown(exp.godown) || !ctx.matchesDate(exp.date)) continue;
      const actor = exp.createdByName || biz.name || 'Owner';
      if (selectedUser !== 'all' && actor !== selectedUser) continue;
      const src = getExpenseBusinessSource(exp);
      if (!ctx.matchesBusinessUnit(src)) continue;
      rows.push({
        id: `exp_${exp.id}`,
        date: exp.date,
        docNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
        businessUnit: src,
        type: 'expense',
        category: 'payments',
        party: exp.partyName || exp.category,
        amount: exp.amount,
        received: 0,
        paid: Number(exp.paidAmount ?? (exp.payMode === 'credit' ? 0 : exp.amount)) || 0,
      });
    }

    rows.sort((a, b) => b.date.localeCompare(a.date));
    const salesCount = rows.filter((r) => r.category === 'sales').length;
    const purCount = rows.filter((r) => r.category === 'purchases').length;
    const payCount = rows.filter((r) => r.category === 'payments').length;
    const totalInflow = rows.reduce((s, r) => s + (r.category === 'sales' ? r.amount : r.received), 0);
    const totalOutflow = rows.reduce((s, r) => s + (r.category === 'purchases' ? r.amount : r.paid), 0);

    const visible = subTab === 'all' ? rows : rows.filter((r) => r.category === subTab);
    return { rows: visible, allCount: rows.length, salesCount, purCount, payCount, totalInflow, totalOutflow, net: totalInflow - totalOutflow };
  }, [biz, firmFilter, firms, ctx, selectedUser, subTab]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="User Transactions Report"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'User_Transactions_Report',
            ['Date', 'Doc No', 'Business Unit', 'Type', 'Party', 'Amount', 'Received', 'Paid'],
            computed.rows.map((r) => [r.date, r.docNo, r.businessUnit, r.type, r.party, r.amount.toFixed(2), r.received.toFixed(2), r.paid.toFixed(2)])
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
            value={selectedUser}
            onChange={(e) => setSelectedUser(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 cursor-pointer"
          >
            <option value="all">All Users</option>
            {usersList.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile label="Total Transactions" value={computed.allCount} tone="indigo" sub={`Sales: ${computed.salesCount} • Purchases: ${computed.purCount}`} />
        <KpiTile label="Total Inflow" value={formatCurrency(biz.currency, computed.totalInflow)} tone="emerald" />
        <KpiTile label="Total Outflow" value={formatCurrency(biz.currency, computed.totalOutflow)} tone="blue" />
        <KpiTile label="Net Cash Flow" value={formatCurrency(biz.currency, computed.net)} tone={computed.net >= 0 ? 'emerald' : 'rose'} />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
          {([
            ['all', `All Transactions (${computed.allCount})`],
            ['sales', `Sales (${computed.salesCount})`],
            ['purchases', `Purchases (${computed.purCount})`],
            ['payments', `Payments (${computed.payCount})`],
          ] as const).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${subTab === id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Doc No.</th>
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Party</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-right">Received</th>
                <th className="py-2.5 px-3 text-right">Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {computed.rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono-num text-slate-600">{r.date}</td>
                  <td className="py-2 px-3 font-mono-num font-semibold">{r.docNo}</td>
                  <td className="py-2 px-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{r.businessUnit}</span></td>
                  <td className="py-2 px-3"><span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">{r.type}</span></td>
                  <td className="py-2 px-3">{r.party}</td>
                  <td className="py-2 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.amount)}</td>
                  <td className="py-2 px-3 text-right font-mono-num text-emerald-700">{r.received > 0 ? formatCurrency(biz.currency, r.received) : '—'}</td>
                  <td className="py-2 px-3 text-right font-mono-num text-rose-600">{r.paid > 0 ? formatCurrency(biz.currency, r.paid) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 13. LOAN REPORT */
export const LoanReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [search, setSearch] = useState('');
  const [viewLoanId, setViewLoanId] = useState<string | null>(null);

  const loans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (biz.loanAccounts || []).filter((l) => {
      if (!q) return true;
      return l.partyName.toLowerCase().includes(q) || (l.lenderBank || '').toLowerCase().includes(q) || (l.accountNumber || '').toLowerCase().includes(q);
    });
  }, [biz.loanAccounts, search]);

  const txns = useMemo(
    () => (biz.loanTransactions || []).filter((t) => ctx.matchesDate(t.date)),
    [biz.loanTransactions, ctx]
  );

  const totalOutstanding = loans.reduce((s, l) => s + (Number(l.balance) || 0), 0);
  const totalPayments = txns.filter((t) => t.type === 'Make Payment').reduce((s, t) => s + t.totalAmount, 0);
  const activeLoan = viewLoanId ? loans.find((l) => l.id === viewLoanId) : null;
  const activeLoanTxns = activeLoan ? (biz.loanTransactions || []).filter((t) => t.loanId === activeLoan.id) : [];

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Loan Report"
        onExportXLSX={() =>
          downloadReportCSV(
            'Loan_Report',
            ['Loan Name', 'Lender / Bank', 'Account Number', 'Interest Rate %', 'Term Months', 'Balance'],
            loans.map((l) => [l.partyName, l.lenderBank || '-', l.accountNumber || '-', l.interestRate || 0, l.termMonths || 0, l.balance.toFixed(2)])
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
          <div className="relative min-w-[160px] max-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search loan or lender..."
              className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiTile label="Total Loan Accounts" value={loans.length} />
        <KpiTile label="Payments Made (Period)" value={formatCurrency(biz.currency, totalPayments)} tone="emerald" />
        <KpiTile label="Current Outstanding Balance" value={formatCurrency(biz.currency, totalOutstanding)} tone="rose" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-bold text-slate-800">
          <Landmark className="w-4 h-4 text-indigo-600" />
          <span>Loan Accounts</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-4">Account / Party</th>
                <th className="py-2.5 px-4">Lender / Bank</th>
                <th className="py-2.5 px-4">Account #</th>
                <th className="py-2.5 px-4 text-right">Interest %</th>
                <th className="py-2.5 px-4 text-right">Term (Mo)</th>
                <th className="py-2.5 px-4 text-right">Outstanding Balance</th>
                <th className="py-2.5 px-4 text-center">Transactions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loans.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-slate-400">No loan accounts recorded.</td></tr>
              ) : (
                loans.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{l.partyName}</td>
                    <td className="py-2.5 px-4">{l.lenderBank || '—'}</td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-600">{l.accountNumber || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{l.interestRate || 0}%</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{l.termMonths || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold text-rose-700">{formatCurrency(biz.currency, l.balance)}</td>
                    <td className="py-2.5 px-4 text-center">
                      <button type="button" onClick={() => setViewLoanId(l.id)} className="text-indigo-600 hover:underline font-semibold cursor-pointer">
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

      {activeLoan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{activeLoan.partyName} — Loan Statement</h3>
                <p className="text-xs text-slate-500">Outstanding: {formatCurrency(biz.currency, activeLoan.balance)}</p>
              </div>
              <button type="button" onClick={() => setViewLoanId(null)} className="p-1 hover:bg-slate-100 rounded cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 border-b text-[11px] text-slate-500">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3 text-right">Principal</th>
                    <th className="py-2 px-3 text-right">Interest</th>
                    <th className="py-2 px-3 text-right">Total</th>
                    <th className="py-2 px-3">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeLoanTxns.length === 0 ? (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-400">No transactions recorded for this loan.</td></tr>
                  ) : (
                    activeLoanTxns.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 px-3 font-mono-num">{t.date}</td>
                        <td className="py-2 px-3 font-semibold">{t.type}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{formatCurrency(biz.currency, t.principal)}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{formatCurrency(biz.currency, t.interestAndCharges)}</td>
                        <td className="py-2 px-3 text-right font-mono-num font-bold">{formatCurrency(biz.currency, t.totalAmount)}</td>
                        <td className="py-2 px-3 text-slate-500">{t.note || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 14. CUSTOM REPORT BUILDER */
type BuilderDocType =
  | 'all'
  | 'sale_invoice'
  | 'purchase_invoice'
  | 'pos_sale'
  | 'sale_return'
  | 'purchase_return'
  | 'expense'
  | 'delivery_challan'
  | 'sale_order'
  | 'purchase_order'
  | 'sale_quotation'
  | 'proforma_invoice'
  | 'job_work_out';

const BUILDER_COLUMNS = [
  { id: 'docNo', label: 'Doc No' },
  { id: 'date', label: 'Date' },
  { id: 'businessUnit', label: 'Business Unit' },
  { id: 'type', label: 'Type' },
  { id: 'party', label: 'Party' },
  { id: 'firm', label: 'Firm' },
  { id: 'godown', label: 'Godown' },
  { id: 'total', label: 'Total Amount' },
  { id: 'paid', label: 'Paid / Received' },
  { id: 'balance', label: 'Balance' },
  { id: 'status', label: 'Status' },
] as const;

type BuilderColId = (typeof BUILDER_COLUMNS)[number]['id'];

export const CustomReportBuilderPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [docType, setDocType] = useState<BuilderDocType>('sale_invoice');
  const [search, setSearch] = useState('');
  const [printSize, setPrintSize] = useState<'A4' | 'A5' | 'Letter'>('A4');
  const [showColPicker, setShowColPicker] = useState(false);
  const [visibleCols, setVisibleCols] = useState<BuilderColId[]>(['docNo', 'date', 'businessUnit', 'type', 'party', 'total', 'paid', 'balance', 'status']);
  const [savedReports, setSavedReports] = useState<{ id: string; name: string; docType: BuilderDocType; cols: BuilderColId[] }[]>(() => {
    try {
      const raw = localStorage.getItem('hisabkitab_custom_reports');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [presetName, setPresetName] = useState('');

  const toggleCol = (col: BuilderColId) => {
    setVisibleCols((prev) =>
      prev.includes(col) ? (prev.length > 1 ? prev.filter((c) => c !== col) : prev) : [...prev, col]
    );
  };

  const handleSavePreset = () => {
    const label = presetName.trim() || `${docType.replace(/_/g, ' ')} (${visibleCols.length} cols)`;
    const next = [...savedReports, { id: uid(), name: label, docType, cols: visibleCols }];
    setSavedReports(next);
    setPresetName('');
    try {
      localStorage.setItem('hisabkitab_custom_reports', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleDeletePreset = (id: string) => {
    const next = savedReports.filter((r) => r.id !== id);
    setSavedReports(next);
    try {
      localStorage.setItem('hisabkitab_custom_reports', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const rows = useMemo(() => {
    const list: Record<BuilderColId, string | number>[] = [];

    const includeInv = (invType: 'sale' | 'purchase', isPos: boolean) => {
      if (docType === 'all') return true;
      if (docType === 'sale_invoice') return invType === 'sale';
      if (docType === 'purchase_invoice') return invType === 'purchase';
      if (docType === 'pos_sale') return invType === 'sale' && isPos;
      return false;
    };

    for (const inv of biz.invoices) {
      if (!matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
      if (!includeInv(inv.type, !!inv.salesperson)) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      const rec = getInvoiceReceivedAmount(inv);
      const bal = Math.max(0, inv.grandTotal - rec);
      list.push({
        docNo: inv.invNo,
        date: inv.date,
        businessUnit: src,
        type: inv.type === 'sale' ? (inv.salesperson ? 'POS Sale' : 'Sale Invoice') : 'Purchase Invoice',
        party: inv.partyName || 'Cash Sale',
        firm: getFirmDisplayName(firms, inv.firmId, inv.firmName),
        godown: inv.godown || godowns[0] || 'Main Godown',
        total: inv.grandTotal,
        paid: rec,
        balance: bal,
        status: inv.status || (bal <= 0.01 ? 'Paid' : 'Unpaid'),
      });
    }

    for (const doc of biz.salesDocs || []) {
      if (!matchesFirmFilter(doc, firmFilter, firms) || !ctx.matchesGodown(doc.godown) || !ctx.matchesDate(doc.date)) continue;
      if (docType !== 'all' && doc.docType !== docType) continue;
      const src = getSalesDocBusinessSource(doc, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      const adv = Number(doc.paidAmount) || 0;
      const bal = Math.max(0, doc.grandTotal - adv);
      list.push({
        docNo: doc.docNo,
        date: doc.date,
        businessUnit: src,
        type: doc.docType.replace(/_/g, ' '),
        party: doc.partyName,
        firm: getFirmDisplayName(firms, doc.firmId, doc.firmName),
        godown: doc.godown || godowns[0] || 'Main Godown',
        total: doc.grandTotal,
        paid: adv,
        balance: bal,
        status: doc.status,
      });
    }

    if (docType === 'all' || docType === 'sale_invoice' || docType === 'sale_order') {
      const defFirm = getFirmDisplayName(firms);
      const defGodown = godowns[0] || 'Main Godown';

      if (ctx.matchesBusinessUnit('Travel Agency')) {
        for (const tb of biz.travelBookings || []) {
          if (tb.linkedInvoiceId || !matchesFirmFilter(tb, firmFilter, firms) || !ctx.matchesDate(tb.date)) continue;
          const paid = Number(tb.paidAmount) || 0;
          list.push({
            docNo: tb.bookingNo,
            date: tb.date,
            businessUnit: 'Travel Agency',
            type: 'Travel Booking',
            party: tb.partyName,
            firm: getFirmDisplayName(firms, tb.firmId, tb.firmName),
            godown: defGodown,
            total: tb.totalAmount,
            paid,
            balance: Math.max(0, tb.totalAmount - paid),
            status: tb.status,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Printing Press')) {
        for (const j of biz.printingJobs || []) {
          if (j.linkedInvoiceId || !ctx.matchesDate(j.date)) continue;
          const paid = Number(j.advancePaid) || 0;
          list.push({
            docNo: j.jobNo,
            date: j.date,
            businessUnit: 'Printing Press',
            type: 'Print Job Order',
            party: j.customerName,
            firm: defFirm,
            godown: defGodown,
            total: j.grandTotal,
            paid,
            balance: Math.max(0, j.grandTotal - paid),
            status: j.stage,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Restaurant')) {
        for (const o of biz.restaurantOrders || []) {
          if (o.linkedInvoiceId || !ctx.matchesDate(o.date)) continue;
          const paid = Number(o.paidAmount) || 0;
          list.push({
            docNo: o.orderNo,
            date: o.date,
            businessUnit: 'Restaurant',
            type: `Restaurant (${o.orderType})`,
            party: o.customerName || 'Walk-in Guest',
            firm: defFirm,
            godown: defGodown,
            total: o.grandTotal,
            paid,
            balance: Math.max(0, o.grandTotal - paid),
            status: o.status,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Pizza Shop')) {
        for (const o of biz.pizzaOrders || []) {
          if (o.linkedInvoiceId || !ctx.matchesDate(o.date)) continue;
          const paid = Number(o.paidAmount) || 0;
          list.push({
            docNo: o.orderNo,
            date: o.date,
            businessUnit: 'Pizza Shop',
            type: `Pizza (${o.orderType})`,
            party: o.customerName || 'Pizza Customer',
            firm: defFirm,
            godown: defGodown,
            total: o.grandTotal,
            paid,
            balance: Math.max(0, o.grandTotal - paid),
            status: o.stage,
          });
        }
      }
      if (ctx.matchesBusinessUnit('Pharmacy')) {
        for (const ps of biz.pharmacySales || []) {
          if (ps.linkedInvoiceId || !ctx.matchesDate(ps.date)) continue;
          const paid = Number(ps.paidAmount) || 0;
          list.push({
            docNo: ps.billNo,
            date: ps.date,
            businessUnit: 'Pharmacy',
            type: 'Pharmacy Bill',
            party: ps.patientName || 'Walk-in Patient',
            firm: defFirm,
            godown: defGodown,
            total: ps.grandTotal,
            paid,
            balance: Math.max(0, ps.grandTotal - paid),
            status: ps.grandTotal - paid <= 0.01 ? 'Paid' : 'Unpaid',
          });
        }
      }
    }

    if (docType === 'all' || docType === 'expense') {
      for (const e of biz.expenses) {
        if (!matchesFirmFilter(e, firmFilter, firms) || !ctx.matchesGodown(e.godown) || !ctx.matchesDate(e.date)) continue;
        const src = getExpenseBusinessSource(e);
        if (!ctx.matchesBusinessUnit(src)) continue;
        const paid = typeof e.paidAmount === 'number' ? e.paidAmount : e.amount;
        list.push({
          docNo: e.expNo || e.id.slice(-4),
          date: e.date,
          businessUnit: src,
          type: 'Expense',
          party: e.partyName || e.category,
          firm: getFirmDisplayName(firms, e.firmId, e.firmName),
          godown: e.godown || godowns[0] || 'Main Godown',
          total: e.amount,
          paid,
          balance: Math.max(0, e.amount - paid),
          status: e.amount - paid <= 0.01 ? 'Paid' : 'Unpaid',
        });
      }
    }

    const q = search.trim().toLowerCase();
    return list
      .filter((r) => (!q ? true : String(r.party).toLowerCase().includes(q) || String(r.docNo).toLowerCase().includes(q)))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [biz, docType, firmFilter, firms, ctx, godowns, search]);

  const totalAmt = rows.reduce((s, r) => s + Number(r.total), 0);
  const totalPaid = rows.reduce((s, r) => s + Number(r.paid), 0);
  const totalBal = rows.reduce((s, r) => s + Number(r.balance), 0);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Custom Report Builder"
        badge={ctx.businessUnitFilter !== 'all' ? `${ctx.businessUnitFilter} · Print: ${printSize}` : `Print: ${printSize}`}
        extraRight={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 border border-slate-200 rounded-lg px-2 py-1 bg-white">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Preset name..."
                className="text-xs w-28 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSavePreset}
                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Save Report</span>
              </button>
            </div>

            <select
              value={printSize}
              onChange={(e) => setPrintSize(e.target.value as 'A4' | 'A5' | 'Letter')}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-medium bg-white"
            >
              <option value="A4">Print: A4</option>
              <option value="A5">Print: A5</option>
              <option value="Letter">Print: Letter</option>
            </select>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowColPicker((s) => !s)}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Columns className="w-3.5 h-3.5" />
                <span>Columns ({visibleCols.length})</span>
              </button>
              {showColPicker && (
                <div className="absolute right-0 mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-30 space-y-1">
                  {BUILDER_COLUMNS.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 text-xs cursor-pointer">
                      <input type="checkbox" checked={visibleCols.includes(c.id)} onChange={() => toggleCol(c.id)} />
                      <span>{c.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        }
        onExportXLSX={() =>
          downloadReportCSV(
            `Custom_Report_${docType}`,
            visibleCols.map((c) => BUILDER_COLUMNS.find((x) => x.id === c)?.label || c),
            rows.map((r) => visibleCols.map((c) => r[c]))
          )
        }
      />

      {savedReports.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {savedReports.map((sr) => (
            <div key={sr.id} className="inline-flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 text-indigo-800 rounded-lg px-2.5 py-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setDocType(sr.docType);
                  setVisibleCols(sr.cols);
                }}
                className="hover:underline cursor-pointer"
              >
                {sr.name}
              </button>
              <button type="button" onClick={() => handleDeletePreset(sr.id)} className="text-indigo-500 hover:text-rose-600 cursor-pointer">
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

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
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as BuilderDocType)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 cursor-pointer"
            >
              <option value="all">All Documents</option>
              <option value="sale_invoice">Sale Invoice</option>
              <option value="purchase_invoice">Purchase Invoice</option>
              <option value="pos_sale">POS / Retail Sale</option>
              <option value="sale_return">Sale Return</option>
              <option value="purchase_return">Purchase Return</option>
              <option value="expense">Expense</option>
              <option value="delivery_challan">Delivery Challan</option>
              <option value="sale_order">Sale Order</option>
              <option value="purchase_order">Purchase Order</option>
              <option value="sale_quotation">Sale Quotation</option>
              <option value="proforma_invoice">Proforma Invoice</option>
              <option value="job_work_out">Job Work Out</option>
            </select>
            <div className="relative min-w-[150px] max-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search party / doc no..."
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile label="Total Records" value={rows.length} />
        <KpiTile label="Total Amount" value={formatCurrency(biz.currency, totalAmt)} tone="blue" />
        <KpiTile label="Total Paid" value={formatCurrency(biz.currency, totalPaid)} tone="emerald" />
        <KpiTile label="Total Balance" value={formatCurrency(biz.currency, totalBal)} tone="amber" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
              <tr>
                {visibleCols.map((cid) => {
                  const isNum = cid === 'total' || cid === 'paid' || cid === 'balance';
                  return (
                    <th key={cid} className={`py-2.5 px-3 ${isNum ? 'text-right' : ''}`}>
                      {BUILDER_COLUMNS.find((c) => c.id === cid)?.label || cid}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={visibleCols.length} className="py-12 text-center text-slate-400">
                    No records found for the selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {visibleCols.map((cid) => {
                      const val = r[cid];
                      if (cid === 'total' || cid === 'paid' || cid === 'balance') {
                        return (
                          <td key={cid} className="py-2 px-3 text-right font-mono-num font-semibold">
                            {formatCurrency(biz.currency, Number(val))}
                          </td>
                        );
                      }
                      if (cid === 'businessUnit') {
                        return (
                          <td key={cid} className="py-2 px-3">
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{String(val)}</span>
                          </td>
                        );
                      }
                      if (cid === 'status') {
                        return (
                          <td key={cid} className="py-2 px-3">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold uppercase">{String(val)}</span>
                          </td>
                        );
                      }
                      return (
                        <td key={cid} className={`py-2 px-3 ${cid === 'docNo' || cid === 'date' ? 'font-mono-num' : ''}`}>
                          {String(val)}
                        </td>
                      );
                    })}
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
