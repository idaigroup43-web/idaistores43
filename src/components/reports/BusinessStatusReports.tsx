import React, { useMemo, useState } from 'react';
import {
  Activity,
  Banknote,
  Building2,
  CreditCard,
  Globe,
  History,
  RefreshCw,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  formatCurrency,
  matchesFirmFilter,
  todayStr,
} from '../../data/store';
import {
  buildSplitFromModeLabel,
  BusinessModuleSource,
  classifyPaymentMethod,
  downloadReportCSV,
  getExpenseBusinessSource,
  getInvoiceBusinessSource,
  getInvoiceReceivedAmount,
  getPaymentBusinessSource,
  KpiTile,
  PaymentModeBadges,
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

interface LedgerRow {
  id: string;
  date: string;
  businessUnit: BusinessModuleSource;
  accType: 'Bank' | 'Petty Cash' | 'Cash' | 'Cards' | 'Online';
  account: string;
  party: string;
  refNo: string;
  category: string;
  description: string;
  drOut: number;
  crIn: number;
}

function buildUnifiedFinancialEvents(ctx: SharedReportContext): {
  events: LedgerRow[];
  accountOptions: { id: string; name: string; accType: LedgerRow['accType']; currentBal: number }[];
  totalsByType: { bank: number; petty: number; cash: number };
} {
  const { biz, firms, firmFilter } = ctx;
  const events: LedgerRow[] = [];

  const bankTotal = biz.banks.reduce((s, b) => s + (Number(b.balance) || 0), 0);
  const pettyTotal = (biz.pettyCashWallets || []).reduce((s, w) => s + (Number(w.balance) || 0), 0);

  let cashTotal = 0;
  for (const inv of biz.invoices) {
    if (inv.status === 'Cancelled' || !matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown)) continue;
    const sp = splitInvoiceDirectCashBank(inv, ctx.bankNames, biz);
    if (inv.type === 'sale') cashTotal += sp.cash;
    else cashTotal -= sp.cash;
  }
  for (const exp of biz.expenses) {
    if (!matchesFirmFilter(exp, firmFilter, firms) || !ctx.matchesGodown(exp.godown)) continue;
    const sp = splitExpenseCashBank(exp, ctx.bankNames, biz);
    cashTotal -= sp.cash;
  }
  for (const p of biz.payments) {
    if (!matchesFirmFilter(p, firmFilter, firms)) continue;
    const sp = splitPaymentCashBank(p, ctx.bankNames, biz);
    cashTotal += p.type === 'Received' ? sp.cash : -sp.cash;
  }

  const resolveBankAccountName = (method: string) => {
    const m = method.trim().toLowerCase();
    return (
      biz.banks.find((b) => b.id === method || b.name.toLowerCase() === m)?.name ||
      biz.banks[0]?.name ||
      'Bank'
    );
  };
  const resolvePettyAccountName = (method: string) => {
    const m = method.trim().toLowerCase();
    return (
      (biz.pettyCashWallets || []).find((w) => w.id === method || w.name.toLowerCase() === m)?.name ||
      biz.pettyCashWallets?.[0]?.name ||
      'Petty Cash'
    );
  };

  const accountOptions: { id: string; name: string; accType: LedgerRow['accType']; currentBal: number }[] = [
    ...biz.banks.map((b) => ({
      id: `bank:${b.id}`,
      name: b.name,
      accType: 'Bank' as const,
      currentBal: Number(b.balance) || 0,
    })),
    ...(biz.pettyCashWallets || []).map((w) => ({
      id: `petty:${w.id}`,
      name: w.name,
      accType: 'Petty Cash' as const,
      currentBal: Number(w.balance) || 0,
    })),
    { id: 'cash:main', name: 'Cash in Hand', accType: 'Cash', currentBal: cashTotal },
    { id: 'cards:main', name: 'Card / POS Terminal', accType: 'Cards', currentBal: 0 },
    { id: 'online:main', name: 'Online / Transfer', accType: 'Online', currentBal: 0 },
  ];

  // Invoices (direct paymentSplits or unlinked direct receipt; linked Payment In/Out records are emitted separately below)
  for (const inv of biz.invoices) {
    if (inv.status === 'Cancelled' || !matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown)) continue;
    const src = getInvoiceBusinessSource(inv, biz);
    if (!ctx.matchesBusinessUnit(src)) continue;
    const splits = (inv.paymentSplits || []).filter((s) => (Number(s.amount) || 0) > 0.0001);
    if (splits.length > 0) {
      for (const s of splits) {
        const amt = Number(s.amount) || 0;
        const m = s.method.toLowerCase();
        const cls = classifyPaymentMethod(s.method, ctx.bankNames, biz);
        if (cls === 'cod' || cls === 'none' || cls === 'credit') continue;
        let accType: LedgerRow['accType'] = 'Cash';
        let accName = 'Cash in Hand';
        if (m === 'card') {
          accType = 'Cards';
          accName = 'Card / POS Terminal';
        } else if (m === 'online') {
          accType = 'Online';
          accName = 'Online / Transfer';
        } else if (cls === 'petty') {
          accType = 'Petty Cash';
          accName = resolvePettyAccountName(s.method);
        } else if (cls === 'bank') {
          accType = 'Bank';
          accName = resolveBankAccountName(s.method);
        }
        events.push({
          id: `inv_${inv.id}_${s.id}`,
          date: inv.date,
          businessUnit: src,
          accType,
          account: accName,
          party: inv.partyName || 'Cash Sale',
          refNo: `#${inv.invNo}`,
          category: inv.type === 'sale' ? 'Sale' : 'Purchase',
          description: `${inv.type === 'sale' ? 'Sale Invoice' : 'Purchase Bill'} (#${inv.invNo})`,
          drOut: inv.type === 'purchase' ? amt : 0,
          crIn: inv.type === 'sale' ? amt : 0,
        });
      }
    } else {
      const rec = getInvoiceReceivedAmount(inv);
      const linkedPayAmt = biz.payments
        .filter((p) => (p.linkedTxns || []).some((lt) => (lt.source === 'invoice' || !lt.source) && (lt.txnId === inv.id || (lt.refNo && lt.refNo === inv.invNo))))
        .reduce((s, p) => {
          const hit = (p.linkedTxns || []).find((lt) => (lt.source === 'invoice' || !lt.source) && (lt.txnId === inv.id || (lt.refNo && lt.refNo === inv.invNo)));
          return s + (Number(hit?.amount) || 0);
        }, 0);
      const nonPayAdj = (inv.linkedAdjustments || []).reduce((s, a) => s + (Number(a.amount) || 0), 0);
      const directRec = Math.max(0, rec - linkedPayAmt - nonPayAdj);
      if (directRec > 0.01) {
        const cls = classifyPaymentMethod(inv.payMode || 'cash', ctx.bankNames, biz);
        const accType: LedgerRow['accType'] = cls === 'bank' ? 'Bank' : cls === 'petty' ? 'Petty Cash' : 'Cash';
        const account =
          accType === 'Bank'
            ? resolveBankAccountName(inv.payMode || '')
            : accType === 'Petty Cash'
              ? resolvePettyAccountName(inv.payMode || '')
              : 'Cash in Hand';
        events.push({
          id: `inv_${inv.id}`,
          date: inv.date,
          businessUnit: src,
          accType,
          account,
          party: inv.partyName || 'Cash Sale',
          refNo: `#${inv.invNo}`,
          category: inv.type === 'sale' ? 'Sale' : 'Purchase',
          description: `${inv.type === 'sale' ? 'Sale Invoice' : 'Purchase Bill'} (#${inv.invNo})`,
          drOut: inv.type === 'purchase' ? directRec : 0,
          crIn: inv.type === 'sale' ? directRec : 0,
        });
      }
    }
  }

  // Payments In / Out (including Delivery Company COD Recoveries)
  for (const p of biz.payments) {
    if (!matchesFirmFilter(p, firmFilter, firms)) continue;
    const src = getPaymentBusinessSource(p, biz);
    if (!ctx.matchesBusinessUnit(src)) continue;
    const partyLabel = p.deliveryCompanyName ? `${p.deliveryCompanyName} (COD)` : p.partyName;
    const refNo = p.receiptNo ? `#${p.receiptNo}` : p.id.slice(-5).toUpperCase();
    const category = p.deliveryCompanyId ? 'COD Recovery' : p.type === 'Received' ? 'Payment In' : 'Payment Out';
    const description = p.note || `Payment ${p.type} (${partyLabel})`;
    const splits = (p.paymentSplits || []).filter((s) => (Number(s.amount) || 0) > 0.0001);

    if (splits.length > 0) {
      for (const s of splits) {
        const amt = Number(s.amount) || 0;
        const cls = classifyPaymentMethod(s.method, ctx.bankNames, biz);
        const accType: LedgerRow['accType'] =
          cls === 'bank' ? 'Bank' : cls === 'petty' ? 'Petty Cash' : 'Cash';
        const account =
          accType === 'Bank'
            ? resolveBankAccountName(s.method)
            : accType === 'Petty Cash'
              ? resolvePettyAccountName(s.method)
              : 'Cash in Hand';
        events.push({
          id: `pay_${p.id}_${s.id}`,
          date: p.date,
          businessUnit: src,
          accType,
          account,
          party: partyLabel,
          refNo,
          category,
          description,
          drOut: p.type === 'Paid' ? amt : 0,
          crIn: p.type === 'Received' ? amt : 0,
        });
      }
    } else {
      const sp = splitPaymentCashBank(p, ctx.bankNames, biz);
      if (sp.cash > 0) {
        events.push({
          id: `pay_c_${p.id}`,
          date: p.date,
          businessUnit: src,
          accType: 'Cash',
          account: 'Cash in Hand',
          party: partyLabel,
          refNo,
          category,
          description,
          drOut: p.type === 'Paid' ? sp.cash : 0,
          crIn: p.type === 'Received' ? sp.cash : 0,
        });
      }
      if (sp.bank > 0) {
        events.push({
          id: `pay_b_${p.id}`,
          date: p.date,
          businessUnit: src,
          accType: 'Bank',
          account: resolveBankAccountName(p.payMode || ''),
          party: partyLabel,
          refNo,
          category,
          description,
          drOut: p.type === 'Paid' ? sp.bank : 0,
          crIn: p.type === 'Received' ? sp.bank : 0,
        });
      }
      if (sp.pettyCash > 0) {
        events.push({
          id: `pay_p_${p.id}`,
          date: p.date,
          businessUnit: src,
          accType: 'Petty Cash',
          account: resolvePettyAccountName(p.payMode || ''),
          party: partyLabel,
          refNo,
          category,
          description,
          drOut: p.type === 'Paid' ? sp.pettyCash : 0,
          crIn: p.type === 'Received' ? sp.pettyCash : 0,
        });
      }
    }
  }

  // Expenses (direct paymentSplits or unlinked direct cash/bank/petty cash)
  for (const exp of biz.expenses) {
    if (!matchesFirmFilter(exp, firmFilter, firms) || !ctx.matchesGodown(exp.godown)) continue;
    const src = getExpenseBusinessSource(exp);
    if (!ctx.matchesBusinessUnit(src)) continue;
    const refNo = exp.expNo ? `#${exp.expNo}` : exp.id.slice(-5).toUpperCase();
    const splits = (exp.paymentSplits || []).filter((s) => (Number(s.amount) || 0) > 0.0001);
    if (splits.length > 0) {
      for (const s of splits) {
        const amt = Number(s.amount) || 0;
        const cls = classifyPaymentMethod(s.method, ctx.bankNames, biz);
        if (cls === 'none' || cls === 'credit' || cls === 'cod') continue;
        const accType: LedgerRow['accType'] =
          cls === 'bank' ? 'Bank' : cls === 'petty' ? 'Petty Cash' : 'Cash';
        const account =
          accType === 'Bank'
            ? resolveBankAccountName(s.method)
            : accType === 'Petty Cash'
              ? resolvePettyAccountName(s.method)
              : 'Cash in Hand';
        events.push({
          id: `exp_${exp.id}_${s.id}`,
          date: exp.date,
          businessUnit: src,
          accType,
          account,
          party: exp.partyName || exp.category,
          refNo,
          category: 'Expense',
          description: `Expense (#${exp.expNo || exp.id.slice(-4)}) — ${exp.category}`,
          drOut: amt,
          crIn: 0,
        });
      }
    } else {
      const paid = typeof exp.paidAmount === 'number' ? exp.paidAmount : exp.payMode === 'credit' ? 0 : exp.amount;
      const linkedPayAmt = biz.payments
        .filter((p) => (p.linkedTxns || []).some((lt) => lt.source === 'expense' && lt.txnId === exp.id))
        .reduce((s, p) => {
          const hit = (p.linkedTxns || []).find((lt) => lt.source === 'expense' && lt.txnId === exp.id);
          return s + (Number(hit?.amount) || 0);
        }, 0);
      const nonPayAdj = (exp.linkedAdjustments || []).reduce((s, a) => s + (Number(a.amount) || 0), 0);
      const directPaid = Math.max(0, paid - linkedPayAmt - nonPayAdj);
      if (directPaid <= 0.01) continue;
      const cls = classifyPaymentMethod(exp.payMode || 'cash', ctx.bankNames, biz);
      const accType: LedgerRow['accType'] =
        cls === 'bank' ? 'Bank' : cls === 'petty' ? 'Petty Cash' : 'Cash';
      const account =
        accType === 'Bank'
          ? resolveBankAccountName(exp.payMode || '')
          : accType === 'Petty Cash'
            ? resolvePettyAccountName(exp.payMode || '')
            : 'Cash in Hand';
      events.push({
        id: `exp_${exp.id}`,
        date: exp.date,
        businessUnit: src,
        accType,
        account,
        party: exp.partyName || exp.category,
        refNo,
        category: 'Expense',
        description: `Expense (#${exp.expNo || exp.id.slice(-4)}) — ${exp.category}`,
        drOut: directPaid,
        crIn: 0,
      });
    }
  }

  // Bank Transfers / Deposits
  if (ctx.matchesBusinessUnit('Product Sale')) {
    for (const bt of biz.bankTransactions || []) {
      if (!matchesFirmFilter(bt, firmFilter, firms)) continue;
      const bName = biz.banks.find((b) => b.id === bt.bankId)?.name || 'Bank';
      events.push({
        id: `bt_${bt.id}`,
        date: bt.date,
        businessUnit: 'Product Sale',
        accType: 'Bank',
        account: bName,
        party: bt.counterparty || 'Internal Transfer',
        refNo: bt.id.slice(-5).toUpperCase(),
        category: bt.type,
        description: bt.details || bt.type,
        drOut: bt.amount < 0 ? Math.abs(bt.amount) : 0,
        crIn: bt.amount > 0 ? bt.amount : 0,
      });
    }

    // Petty Cash Transactions
    for (const pt of biz.pettyCashTransactions || []) {
      if (!matchesFirmFilter(pt, firmFilter, firms)) continue;
      const wName = (biz.pettyCashWallets || []).find((w) => w.id === pt.walletId)?.name || 'Petty Cash';
      events.push({
        id: `pt_${pt.id}`,
        date: pt.date,
        businessUnit: 'Product Sale',
        accType: 'Petty Cash',
        account: wName,
        party: pt.head || 'Petty Cash',
        refNo: pt.id.slice(-5).toUpperCase(),
        category: pt.type,
        description: pt.description || pt.head,
        drOut: pt.amount < 0 ? Math.abs(pt.amount) : 0,
        crIn: pt.amount > 0 ? pt.amount : 0,
      });
    }
  }

  events.sort((a, b) => a.date.localeCompare(b.date));
  return { events, accountOptions, totalsByType: { bank: bankTotal, petty: pettyTotal, cash: cashTotal } };
}

/* 1. FINANCIAL FLOW REPORT */
export const FinancialFlowPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [accFilter, setAccFilter] = useState('all');

  const data = useMemo(() => buildUnifiedFinancialEvents(ctx), [ctx]);

  const computed = useMemo(() => {
    const relevant = data.events.filter((ev) => (accFilter === 'all' ? true : ev.account === accFilter));
    let opening = 0;
    const inPeriod: (LedgerRow & { balance: number })[] = [];

    for (const ev of relevant) {
      if (ctx.datePreset !== 'all' && ctx.startDate && ev.date < ctx.startDate) {
        opening += ev.crIn - ev.drOut;
      }
    }

    let running = opening;
    let totalIn = 0;
    let totalOut = 0;
    for (const ev of relevant) {
      if (!ctx.matchesDate(ev.date)) continue;
      running += ev.crIn - ev.drOut;
      totalIn += ev.crIn;
      totalOut += ev.drOut;
      inPeriod.push({ ...ev, balance: running });
    }

    const netPos = data.totalsByType.bank + data.totalsByType.petty + data.totalsByType.cash;
    return { opening, totalIn, totalOut, netFlow: totalIn - totalOut, closing: running, netPos, rows: inPeriod };
  }, [data, accFilter, ctx]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Financial Flow Report"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Financial_Flow_Report',
            ['Date', 'Business Unit', 'Acc Type', 'Account', 'Party', 'Ref No', 'Category', 'Description', 'Dr (Out)', 'Cr (In)', 'Balance'],
            computed.rows.map((r) => [r.date, r.businessUnit, r.accType, r.account, r.party, r.refNo, r.category, r.description, r.drOut.toFixed(2), r.crIn.toFixed(2), r.balance.toFixed(2)])
          )
        }
      />

      {/* Top Net Position KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-indigo-50/40 border border-indigo-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Net Position</div>
          <div className="text-xl font-bold text-indigo-950 font-mono-num mt-1">{formatCurrency(biz.currency, computed.netPos)}</div>
        </div>
        <div className="bg-emerald-50/30 border border-emerald-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Money In</div>
          <div className="text-lg font-bold text-emerald-700 font-mono-num mt-1">{formatCurrency(biz.currency, computed.totalIn)}</div>
        </div>
        <div className="bg-rose-50/30 border border-rose-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Money Out</div>
          <div className="text-lg font-bold text-rose-600 font-mono-num mt-1">{formatCurrency(biz.currency, computed.totalOut)}</div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Net Flow</div>
          <div className={`text-lg font-bold font-mono-num mt-1 ${computed.netFlow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
            {formatCurrency(biz.currency, computed.netFlow)}
          </div>
        </div>
      </div>

      {/* Account Type Chips */}
      <div className="flex flex-wrap gap-2.5 text-xs">
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-slate-500" />
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Bank</div>
            <div className="font-bold font-mono-num text-slate-900">{formatCurrency(biz.currency, data.totalsByType.bank)}</div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex items-center gap-2">
          <Wallet className="w-4 h-4 text-amber-500" />
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Petty Cash</div>
            <div className="font-bold font-mono-num text-slate-900">{formatCurrency(biz.currency, data.totalsByType.petty)}</div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex items-center gap-2">
          <Banknote className="w-4 h-4 text-emerald-600" />
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Cash</div>
            <div className="font-bold font-mono-num text-slate-900">{formatCurrency(biz.currency, data.totalsByType.cash)}</div>
          </div>
        </div>
      </div>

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
            value={accFilter}
            onChange={(e) => setAccFilter(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer"
          >
            <option value="all">All Accounts ({data.accountOptions.length})</option>
            {data.accountOptions.map((a) => (
              <option key={a.id} value={a.name}>
                {a.name} ({a.accType})
              </option>
            ))}
          </select>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-800">
            TRANSACTION LEDGER {ctx.startDate ? `${ctx.startDate} → ${ctx.endDate}` : ''}
          </span>
          <span className="text-[11px] font-semibold text-slate-500">{computed.rows.length} TRANSACTIONS</span>
        </div>
        <div className="overflow-x-auto max-h-[500px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500">
              <tr>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3">Acc Type</th>
                <th className="py-2.5 px-3">Account</th>
                <th className="py-2.5 px-3">Party</th>
                <th className="py-2.5 px-3">Ref No</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Description</th>
                <th className="py-2.5 px-3 text-right">Dr (Out)</th>
                <th className="py-2.5 px-3 text-right">Cr (In)</th>
                <th className="py-2.5 px-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-indigo-50/30 font-semibold">
                <td className="py-2.5 px-3 font-mono-num">{ctx.startDate || '—'}</td>
                <td className="py-2.5 px-3 text-slate-400">—</td>
                <td className="py-2.5 px-3 text-slate-400">—</td>
                <td className="py-2.5 px-3">{accFilter === 'all' ? 'All Accounts' : accFilter}</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded text-[10px]">Opening</span></td>
                <td className="py-2.5 px-3">Opening Balance as of {ctx.startDate || 'start'}</td>
                <td className="py-2.5 px-3 text-right">—</td>
                <td className="py-2.5 px-3 text-right">—</td>
                <td className="py-2.5 px-3 text-right font-mono-num font-bold">{formatCurrency(biz.currency, computed.opening)}</td>
              </tr>
              {computed.rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono-num text-slate-600">{r.date}</td>
                  <td className="py-2 px-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{r.businessUnit}</span></td>
                  <td className="py-2 px-3 text-slate-500">{r.accType}</td>
                  <td className="py-2 px-3 font-medium">{r.account}</td>
                  <td className="py-2 px-3">{r.party}</td>
                  <td className="py-2 px-3 font-mono-num text-slate-600">{r.refNo}</td>
                  <td className="py-2 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">{r.category}</span></td>
                  <td className="py-2 px-3 text-slate-600">{r.description}</td>
                  <td className="py-2 px-3 text-right font-mono-num text-rose-600">{r.drOut > 0 ? formatCurrency(biz.currency, r.drOut) : '—'}</td>
                  <td className="py-2 px-3 text-right font-mono-num text-emerald-700">{r.crIn > 0 ? formatCurrency(biz.currency, r.crIn) : '—'}</td>
                  <td className="py-2 px-3 text-right font-mono-num font-bold">{formatCurrency(biz.currency, r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-bold">
          <span>Total In: <span className="text-emerald-700 font-mono-num">{formatCurrency(biz.currency, computed.totalIn)}</span></span>
          <span>Total Out: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, computed.totalOut)}</span></span>
          <span>Net Flow: <span className="font-mono-num">{formatCurrency(biz.currency, computed.netFlow)}</span></span>
          <span>Closing: <span className="font-mono-num text-indigo-700">{formatCurrency(biz.currency, computed.closing)}</span></span>
        </div>
      </div>
    </div>
  );
};

/* 2. UNIFIED LEDGER STATEMENT */
export const UnifiedLedgerStatementPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [typeTab, setTypeTab] = useState<'all' | LedgerRow['accType']>('all');
  const [selectedAcc, setSelectedAcc] = useState<string>('all');

  const data = useMemo(() => buildUnifiedFinancialEvents(ctx), [ctx]);

  const tabAccounts = useMemo(
    () => (typeTab === 'all' ? data.accountOptions : data.accountOptions.filter((a) => a.accType === typeTab)),
    [data.accountOptions, typeTab]
  );

  const activeAccObj =
    tabAccounts.find((a) => a.name === selectedAcc) ||
    (typeTab !== 'all' ? tabAccounts[0] : undefined);

  const computed = useMemo(() => {
    const filtered = data.events.filter((ev) => {
      if (typeTab !== 'all' && ev.accType !== typeTab) return false;
      if (activeAccObj && ev.account !== activeAccObj.name) return false;
      return true;
    });

    let opening = 0;
    for (const ev of filtered) {
      if (ctx.datePreset !== 'all' && ctx.startDate && ev.date < ctx.startDate) {
        opening += ev.crIn - ev.drOut;
      }
    }
    let running = opening;
    let totalOut = 0;
    let totalIn = 0;
    const rows: (LedgerRow & { balance: number })[] = [];
    for (const ev of filtered) {
      if (!ctx.matchesDate(ev.date)) continue;
      running += ev.crIn - ev.drOut;
      totalOut += ev.drOut;
      totalIn += ev.crIn;
      rows.push({ ...ev, balance: running });
    }
    return { opening, totalOut, totalIn, closing: running, rows };
  }, [data.events, typeTab, activeAccObj, ctx]);

  const tabs: { id: 'all' | LedgerRow['accType']; label: string; icon: React.ReactNode }[] = [
    { id: 'all', label: 'All Accounts', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'Bank', label: 'Bank', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'Petty Cash', label: 'Petty Cash', icon: <Wallet className="w-3.5 h-3.5" /> },
    { id: 'Cash', label: 'Cash', icon: <Banknote className="w-3.5 h-3.5" /> },
    { id: 'Cards', label: 'Cards', icon: <CreditCard className="w-3.5 h-3.5" /> },
    { id: 'Online', label: 'Online', icon: <Globe className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Unified Ledger Statement"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            'Unified_Ledger_Statement',
            ['Date', 'Business Unit', 'Acc Type', 'Party', 'Ref No', 'Category', 'Description', 'Dr (Out)', 'Cr (In)', 'Balance'],
            computed.rows.map((r) => [r.date, r.businessUnit, r.accType, r.party, r.refNo, r.category, r.description, r.drOut.toFixed(2), r.crIn.toFixed(2), r.balance.toFixed(2)])
          )
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl p-1.5 grid grid-cols-3 sm:grid-cols-6 gap-1 text-xs">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTypeTab(t.id);
              setSelectedAcc('all');
            }}
            className={`py-2 px-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              typeTab === t.id ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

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
            value={activeAccObj?.name || 'all'}
            onChange={(e) => setSelectedAcc(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer"
          >
            {typeTab === 'all' && <option value="all">All Accounts</option>}
            {tabAccounts.map((a) => (
              <option key={a.id} value={a.name}>
                {a.name} ({formatCurrency(biz.currency, a.currentBal)})
              </option>
            ))}
          </select>
        }
      />

      {activeAccObj && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-slate-900">{activeAccObj.name}</div>
            <div className="text-xs text-slate-500">{activeAccObj.accType}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Current Balance</div>
            <div className={`text-lg font-bold font-mono-num ${activeAccObj.currentBal < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
              {formatCurrency(biz.currency, activeAccObj.currentBal)}
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-bold text-slate-800">
          <History className="w-4 h-4 text-slate-500" />
          <span>STATEMENT DETAILS {ctx.startDate ? `— ${ctx.startDate} TO ${ctx.endDate}` : ''}</span>
        </div>
        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500">
              <tr>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3">Acc Type</th>
                <th className="py-2.5 px-3">Party</th>
                <th className="py-2.5 px-3">Ref No</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Description</th>
                <th className="py-2.5 px-3 text-right">Dr (Out)</th>
                <th className="py-2.5 px-3 text-right">Cr (In)</th>
                <th className="py-2.5 px-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-indigo-50/20 font-semibold">
                <td className="py-2.5 px-3 font-mono-num">{ctx.startDate || '—'}</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px]">OB</span></td>
                <td className="py-2.5 px-3">Opening Balance as of {ctx.startDate || 'start'}</td>
                <td className="py-2.5 px-3 text-right">—</td>
                <td className="py-2.5 px-3 text-right">—</td>
                <td className="py-2.5 px-3 text-right font-mono-num font-bold">{formatCurrency(biz.currency, computed.opening)}</td>
              </tr>
              {computed.rows.length === 0 ? (
                <tr><td colSpan={10} className="py-10 text-center text-slate-400">No transactions found for this account/period.</td></tr>
              ) : (
                computed.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono-num text-slate-600">{r.date}</td>
                    <td className="py-2 px-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{r.businessUnit}</span></td>
                    <td className="py-2 px-3 text-slate-500">{r.accType}</td>
                    <td className="py-2 px-3">{r.party}</td>
                    <td className="py-2 px-3 font-mono-num text-slate-600">{r.refNo}</td>
                    <td className="py-2 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">{r.category}</span></td>
                    <td className="py-2 px-3 text-slate-600">{r.description}</td>
                    <td className="py-2 px-3 text-right font-mono-num text-rose-600">{r.drOut > 0 ? formatCurrency(biz.currency, r.drOut) : '—'}</td>
                    <td className="py-2 px-3 text-right font-mono-num text-emerald-700">{r.crIn > 0 ? formatCurrency(biz.currency, r.crIn) : '—'}</td>
                    <td className="py-2 px-3 text-right font-mono-num font-bold">{formatCurrency(biz.currency, r.balance)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-bold">
          <span className="text-slate-400 uppercase text-[11px]">Movement:</span>
          <span>Total Out: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, computed.totalOut)}</span></span>
          <span>Total In: <span className="text-emerald-700 font-mono-num">{formatCurrency(biz.currency, computed.totalIn)}</span></span>
          <span>Closing Balance: <span className="text-rose-700 font-mono-num">{formatCurrency(biz.currency, computed.closing)}</span></span>
        </div>
      </div>
    </div>
  );
};

/* 3. BANK STATEMENT */
export const BankStatementPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [selectedBankId, setSelectedBankId] = useState<string>(biz.banks[0]?.id || '');

  const activeBank = biz.banks.find((b) => b.id === selectedBankId) || biz.banks[0];
  const data = useMemo(() => buildUnifiedFinancialEvents(ctx), [ctx]);

  const statement = useMemo(() => {
    if (!activeBank) return { opening: 0, deposit: 0, withdrawal: 0, closing: 0, rows: [] as (LedgerRow & { balance: number })[] };
    const bankEvents = data.events.filter((ev) => ev.accType === 'Bank' && ev.account === activeBank.name);
    let opening = 0;
    for (const ev of bankEvents) {
      if (ctx.datePreset !== 'all' && ctx.startDate && ev.date < ctx.startDate) {
        opening += ev.crIn - ev.drOut;
      }
    }
    let running = opening;
    let deposit = 0;
    let withdrawal = 0;
    const rows: (LedgerRow & { balance: number })[] = [];
    for (const ev of bankEvents) {
      if (!ctx.matchesDate(ev.date)) continue;
      running += ev.crIn - ev.drOut;
      deposit += ev.crIn;
      withdrawal += ev.drOut;
      rows.push({ ...ev, balance: running });
    }
    return { opening, deposit, withdrawal, closing: running, rows };
  }, [activeBank, data.events, ctx]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Bank Statement"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        onExportXLSX={() =>
          downloadReportCSV(
            `Bank_Statement_${activeBank?.name || 'bank'}`,
            ['Date', 'Business Unit', 'Description', 'Withdrawal', 'Deposit', 'Balance'],
            statement.rows.map((r) => [r.date, r.businessUnit, r.description, r.drOut.toFixed(2), r.crIn.toFixed(2), r.balance.toFixed(2)])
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
            value={activeBank?.id || ''}
            onChange={(e) => setSelectedBankId(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 cursor-pointer"
          >
            {biz.banks.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-bold text-slate-900">
          <Building2 className="w-4 h-4 text-indigo-600" />
          <span>{activeBank ? `${activeBank.name} — Transaction Statement` : 'No Bank Account Added'}</span>
        </div>
        <div className="overflow-x-auto max-h-[500px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4 text-right">Withdrawal</th>
                <th className="py-2.5 px-4 text-right">Deposit</th>
                <th className="py-2.5 px-4 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-slate-50/50 font-medium">
                <td className="py-2.5 px-4 font-mono-num">{ctx.startDate || '—'}</td>
                <td className="py-2.5 px-4 text-slate-400">—</td>
                <td className="py-2.5 px-4">Opening Balance as of {ctx.startDate || 'start'}</td>
                <td className="py-2.5 px-4 text-right">—</td>
                <td className="py-2.5 px-4 text-right">—</td>
                <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, statement.opening)}</td>
              </tr>
              {statement.rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono-num text-slate-600">{r.date}</td>
                  <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{r.businessUnit}</span></td>
                  <td className="py-2.5 px-4 text-slate-800">{r.description}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-rose-600">{r.drOut > 0 ? formatCurrency(biz.currency, r.drOut) : '—'}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">{r.crIn > 0 ? formatCurrency(biz.currency, r.crIn) : '—'}</td>
                  <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-bold">
          <span>Total Deposit: <span className="text-emerald-700 font-mono-num">{formatCurrency(biz.currency, statement.deposit)}</span></span>
          <span>Total Withdrawal: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, statement.withdrawal)}</span></span>
          <span>Closing Balance: <span className="text-indigo-700 font-mono-num">{formatCurrency(biz.currency, statement.closing)}</span></span>
        </div>
      </div>
    </div>
  );
};

/* 4. DISCOUNT REPORT */
export const DiscountReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [pageView, setPageView] = useState<'summary' | 'history'>('summary');
  const [search, setSearch] = useState('');
  const [selectedParty, setSelectedParty] = useState<string>('all');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'all' | 'sale' | 'pur_exp'>('all');

  const computeDiscBreakdown = (
    lines: { qty?: number; price?: number; discAmt?: number; discPct?: number }[] | undefined,
    storedDiscRaw: unknown,
    addDiscRaw: unknown
  ) => {
    const itemDisc = (lines || []).reduce((s, l) => {
      const gross = (Number(l.qty) || 0) * (Number(l.price) || 0);
      const ld = Number(l.discAmt) || (l.discPct ? (gross * Number(l.discPct)) / 100 : 0);
      return s + ld;
    }, 0);
    const addDisc = Number(addDiscRaw) || 0;
    const storedDisc = Number(storedDiscRaw) || 0;
    const totalDisc = Math.max(storedDisc, itemDisc + addDisc);
    const billDisc = Math.max(0, totalDisc - itemDisc);
    return { itemDisc, billDisc, totalDisc };
  };

  const billEntries = useMemo(() => {
    type DiscBillEntry = {
      id: string;
      date: string;
      docNo: string;
      businessUnit: BusinessModuleSource;
      kind: 'sale' | 'pur_exp';
      docLabel: string;
      party: string;
      billAmount: number;
      itemDisc: number;
      billDisc: number;
      totalDisc: number;
      discPct: number;
      modeLabel: string;
      modes: PaymentModeTag[];
      detailNote: string;
    };

    const entries: DiscBillEntry[] = [];

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled' || !matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      const { itemDisc, billDisc, totalDisc } = computeDiscBreakdown(inv.lines, inv.discount, inv.additionalDiscAmt);
      if (totalDisc <= 0.005) continue;
      const pName = inv.partyName || (inv.type === 'sale' ? 'Cash Sale' : 'Cash Purchase');
      const sp = splitInvoiceCashBank(inv, ctx.bankNames, biz);
      const isPos = inv.type === 'sale' && Boolean(inv.shiftId || inv.salesperson);
      const grossBase = inv.grandTotal + totalDisc;
      const itemSummary = (inv.lines || [])
        .slice(0, 2)
        .map((l) => l.name)
        .filter(Boolean)
        .join(', ');
      const extraCount = (inv.lines?.length || 0) > 2 ? ` +${(inv.lines?.length || 0) - 2} more` : '';
      entries.push({
        id: `inv_${inv.id}`,
        date: inv.date,
        docNo: inv.invNo,
        businessUnit: src,
        kind: inv.type === 'sale' ? 'sale' : 'pur_exp',
        docLabel: inv.type === 'purchase' ? 'Purchase Bill' : isPos ? 'POS Sale' : 'Sale Invoice',
        party: pName,
        billAmount: inv.grandTotal,
        itemDisc,
        billDisc,
        totalDisc,
        discPct: grossBase > 0 ? (totalDisc / grossBase) * 100 : 0,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
        detailNote: itemSummary ? `${itemSummary}${extraCount}` : inv.notes || '',
      });
    }

    if (ctx.matchesBusinessUnit('Restaurant')) {
      for (const o of biz.restaurantOrders || []) {
        if (o.linkedInvoiceId || o.status === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        const d = Number(o.discountAmt) || 0;
        if (d <= 0.005) continue;
        const pName = o.customerName || 'Walk-in Guest';
        const paid = Number(o.paidAmount) || 0;
        const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
        const grossBase = (Number(o.grandTotal) || 0) + d;
        entries.push({
          id: `ro_${o.id}`,
          date: o.date,
          docNo: o.orderNo,
          businessUnit: 'Restaurant',
          kind: 'sale',
          docLabel: 'Restaurant Order',
          party: pName,
          billAmount: Number(o.grandTotal) || 0,
          itemDisc: 0,
          billDisc: d,
          totalDisc: d,
          discPct: grossBase > 0 ? (d / grossBase) * 100 : 0,
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          detailNote: `${o.orderType}${o.tableName ? ` · ${o.tableName}` : ''}`,
        });
      }
    }

    if (ctx.matchesBusinessUnit('Pizza Shop')) {
      for (const o of biz.pizzaOrders || []) {
        if (o.linkedInvoiceId || o.stage === 'cancelled' || !ctx.matchesDate(o.date)) continue;
        const d = Number(o.discountAmt) || 0;
        if (d <= 0.005) continue;
        const pName = o.customerName || 'Pizza Customer';
        const paid = Number(o.paidAmount) || 0;
        const isBank = o.payMode === 'bank';
        const isCod = o.payMode === 'cod';
        const sp = buildSplitFromModeLabel(
          isCod ? 'COD' : isBank ? 'Bank' : paid > 0 ? 'Cash' : 'Credit',
          isBank ? 0 : paid,
          isBank ? paid : 0,
          0,
          isCod
        );
        const grossBase = (Number(o.grandTotal) || 0) + d;
        entries.push({
          id: `po_${o.id}`,
          date: o.date,
          docNo: o.orderNo,
          businessUnit: 'Pizza Shop',
          kind: 'sale',
          docLabel: 'Pizza Order',
          party: pName,
          billAmount: Number(o.grandTotal) || 0,
          itemDisc: 0,
          billDisc: d,
          totalDisc: d,
          discPct: grossBase > 0 ? (d / grossBase) * 100 : 0,
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          detailNote: `${o.orderType} Order`,
        });
      }
    }

    if (ctx.matchesBusinessUnit('Printing Press')) {
      for (const j of biz.printingJobs || []) {
        if (j.linkedInvoiceId || j.stage === 'cancelled' || !ctx.matchesDate(j.date)) continue;
        const d = Number(j.discountAmt) || 0;
        if (d <= 0.005) continue;
        const pName = j.customerName || 'Print Client';
        const paid = Number(j.advancePaid) || 0;
        const sp = buildSplitFromModeLabel(paid > 0 ? 'Cash' : 'Credit', paid, 0);
        const grossBase = (Number(j.grandTotal) || 0) + d;
        entries.push({
          id: `pj_${j.id}`,
          date: j.date,
          docNo: j.jobNo,
          businessUnit: 'Printing Press',
          kind: 'sale',
          docLabel: 'Print Job',
          party: pName,
          billAmount: Number(j.grandTotal) || 0,
          itemDisc: 0,
          billDisc: d,
          totalDisc: d,
          discPct: grossBase > 0 ? (d / grossBase) * 100 : 0,
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          detailNote: `${j.serviceName} (${j.qty} pcs)`,
        });
      }
    }

    if (ctx.matchesBusinessUnit('Pharmacy')) {
      for (const ps of biz.pharmacySales || []) {
        if (ps.linkedInvoiceId || !ctx.matchesDate(ps.date)) continue;
        const d = Number(ps.discountAmt) || 0;
        if (d <= 0.005) continue;
        const pName = ps.patientName || 'Walk-in Patient';
        const paid = Number(ps.paidAmount) || 0;
        const isBank = ps.payMode === 'bank';
        const sp = buildSplitFromModeLabel(
          isBank ? 'Bank' : paid > 0 ? 'Cash' : 'Credit',
          isBank ? 0 : paid,
          isBank ? paid : 0
        );
        const grossBase = (Number(ps.grandTotal) || 0) + d;
        entries.push({
          id: `ph_${ps.id}`,
          date: ps.date,
          docNo: ps.billNo,
          businessUnit: 'Pharmacy',
          kind: 'sale',
          docLabel: 'Pharmacy Bill',
          party: pName,
          billAmount: Number(ps.grandTotal) || 0,
          itemDisc: 0,
          billDisc: d,
          totalDisc: d,
          discPct: grossBase > 0 ? (d / grossBase) * 100 : 0,
          modeLabel: sp.modeLabel,
          modes: sp.modes,
          detailNote: ps.doctorName ? `Rx Dr. ${ps.doctorName}` : 'Pharmacy Sale',
        });
      }
    }

    for (const exp of biz.expenses) {
      if (!matchesFirmFilter(exp, firmFilter, firms) || !ctx.matchesGodown(exp.godown) || !ctx.matchesDate(exp.date)) continue;
      const src = getExpenseBusinessSource(exp);
      if (!ctx.matchesBusinessUnit(src)) continue;
      const { itemDisc, billDisc, totalDisc } = computeDiscBreakdown(exp.lines, exp.discount, exp.additionalDiscAmt);
      if (totalDisc <= 0.005) continue;
      const pName = exp.partyName || 'STORE EXPENCE';
      const sp = splitExpenseCashBank(exp, ctx.bankNames, biz);
      const grossBase = exp.amount + totalDisc;
      entries.push({
        id: `exp_${exp.id}`,
        date: exp.date,
        docNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
        businessUnit: src,
        kind: 'pur_exp',
        docLabel: 'Expense',
        party: pName,
        billAmount: exp.amount,
        itemDisc,
        billDisc,
        totalDisc,
        discPct: grossBase > 0 ? (totalDisc / grossBase) * 100 : 0,
        modeLabel: sp.modeLabel,
        modes: sp.modes,
        detailNote: exp.note || exp.category,
      });
    }

    return entries.sort((a, b) => b.date.localeCompare(a.date) || b.docNo.localeCompare(a.docNo));
  }, [biz, firmFilter, firms, ctx]);

  const partyNamesWithDiscount = useMemo(() => {
    const set = new Set<string>();
    for (const e of billEntries) set.add(e.party);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [billEntries]);

  const summaryRows = useMemo(() => {
    const map: Record<
      string,
      { party: string; billCount: number; totalBillAmt: number; saleDisc: number; purExpDisc: number; totalDisc: number }
    > = {};
    for (const e of billEntries) {
      if (!map[e.party]) {
        map[e.party] = { party: e.party, billCount: 0, totalBillAmt: 0, saleDisc: 0, purExpDisc: 0, totalDisc: 0 };
      }
      map[e.party].billCount += 1;
      map[e.party].totalBillAmt += e.billAmount;
      if (e.kind === 'sale') map[e.party].saleDisc += e.totalDisc;
      else map[e.party].purExpDisc += e.totalDisc;
      map[e.party].totalDisc += e.totalDisc;
    }
    const q = search.trim().toLowerCase();
    return Object.values(map)
      .filter((r) => (!q ? true : r.party.toLowerCase().includes(q)))
      .sort((a, b) => b.totalDisc - a.totalDisc || a.party.localeCompare(b.party));
  }, [billEntries, search]);

  const historyRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return billEntries.filter((e) => {
      if (selectedParty !== 'all' && e.party.toLowerCase() !== selectedParty.toLowerCase()) return false;
      if (historyTypeFilter !== 'all' && e.kind !== historyTypeFilter) return false;
      if (
        q &&
        !e.party.toLowerCase().includes(q) &&
        !e.docNo.toLowerCase().includes(q) &&
        !e.docLabel.toLowerCase().includes(q) &&
        !e.detailNote.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [billEntries, selectedParty, historyTypeFilter, search]);

  const summaryGetters = useMemo(
    () => ({
      party: (r: (typeof summaryRows)[number]) => r.party,
      bills: (r: (typeof summaryRows)[number]) => String(r.billCount),
      billAmt: (r: (typeof summaryRows)[number]) => formatCurrency(biz.currency, r.totalBillAmt),
      saleDisc: (r: (typeof summaryRows)[number]) => formatCurrency(biz.currency, r.saleDisc),
      purDisc: (r: (typeof summaryRows)[number]) => formatCurrency(biz.currency, r.purExpDisc),
      totalDisc: (r: (typeof summaryRows)[number]) => formatCurrency(biz.currency, r.totalDisc),
    }),
    [biz.currency]
  );

  const summaryFilter = useColumnFilters(summaryRows, summaryGetters);
  const visibleSummaryRows = summaryFilter.rows;

  const historyGetters = useMemo(
    () => ({
      date: (e: (typeof historyRows)[number]) => e.date,
      docNo: (e: (typeof historyRows)[number]) => `#${e.docNo}`,
      businessUnit: (e: (typeof historyRows)[number]) => e.businessUnit,
      docLabel: (e: (typeof historyRows)[number]) => e.docLabel,
      party: (e: (typeof historyRows)[number]) => e.party,
      mode: (e: (typeof historyRows)[number]) => getSplitModeFilterTokens(e.modeLabel, e.modes),
      billAmount: (e: (typeof historyRows)[number]) => formatCurrency(biz.currency, e.billAmount),
      breakdown: (e: (typeof historyRows)[number]) => {
        const parts: string[] = [];
        if (e.itemDisc > 0) parts.push('Item Discount');
        if (e.billDisc > 0) parts.push('Bill Discount');
        return parts.length > 0 ? parts : ['—'];
      },
      totalDisc: (e: (typeof historyRows)[number]) => formatCurrency(biz.currency, e.totalDisc),
      detailNote: (e: (typeof historyRows)[number]) => e.detailNote || '—',
    }),
    [biz.currency]
  );

  const historyFilter = useColumnFilters(historyRows, historyGetters);
  const visibleHistoryRows = historyFilter.rows;

  const summaryTotals = useMemo(() => {
    return visibleSummaryRows.reduce(
      (acc, r) => ({
        bills: acc.bills + r.billCount,
        billAmt: acc.billAmt + r.totalBillAmt,
        saleDisc: acc.saleDisc + r.saleDisc,
        purDisc: acc.purDisc + r.purExpDisc,
        totalDisc: acc.totalDisc + r.totalDisc,
      }),
      { bills: 0, billAmt: 0, saleDisc: 0, purDisc: 0, totalDisc: 0 }
    );
  }, [visibleSummaryRows]);

  const historyTotals = useMemo(() => {
    return visibleHistoryRows.reduce(
      (acc, e) => ({
        billAmt: acc.billAmt + e.billAmount,
        itemDisc: acc.itemDisc + e.itemDisc,
        billDisc: acc.billDisc + e.billDisc,
        totalDisc: acc.totalDisc + e.totalDisc,
      }),
      { billAmt: 0, itemDisc: 0, billDisc: 0, totalDisc: 0 }
    );
  }, [visibleHistoryRows]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Discount Report"
        badge={
          pageView === 'history' && selectedParty !== 'all'
            ? selectedParty
            : ctx.businessUnitFilter !== 'all'
              ? ctx.businessUnitFilter
              : undefined
        }
        extraRight={
          <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setPageView('summary')}
              className={`px-3 py-1.5 font-semibold cursor-pointer ${
                pageView === 'summary' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Party Summary
            </button>
            <button
              type="button"
              onClick={() => setPageView('history')}
              className={`px-3 py-1.5 font-semibold cursor-pointer ${
                pageView === 'history' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Bill-Wise History ({billEntries.length})
            </button>
          </div>
        }
        onExportXLSX={() => {
          if (pageView === 'summary') {
            downloadReportCSV(
              'Discount_Summary_By_Party',
              ['Party Name', 'Bills', 'Total Bill Amount', 'Sale Discount', 'Purchase / Expense Discount', 'Total Discount'],
              visibleSummaryRows.map((r) => [
                r.party,
                r.billCount,
                r.totalBillAmt.toFixed(2),
                r.saleDisc.toFixed(2),
                r.purExpDisc.toFixed(2),
                r.totalDisc.toFixed(2),
              ])
            );
          } else {
            downloadReportCSV(
              `Party_Discount_History_${selectedParty === 'all' ? 'All' : selectedParty}`,
              ['Date', 'Invoice / Bill #', 'Business Unit', 'Type', 'Party Name', 'Payment Mode', 'Bill Amount', 'Item Discount', 'Bill Discount', 'Total Discount', 'Discount %', 'Details'],
              visibleHistoryRows.map((e) => [
                e.date,
                e.docNo,
                e.businessUnit,
                e.docLabel,
                e.party,
                e.modeLabel,
                e.billAmount.toFixed(2),
                e.itemDisc.toFixed(2),
                e.billDisc.toFixed(2),
                e.totalDisc.toFixed(2),
                `${e.discPct.toFixed(1)}%`,
                e.detailNote,
              ])
            );
          }
        }}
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
            {pageView === 'history' && (
              <>
                <select
                  value={selectedParty}
                  onChange={(e) => setSelectedParty(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer min-w-[180px]"
                >
                  <option value="all">All Parties ({partyNamesWithDiscount.length})</option>
                  {partyNamesWithDiscount.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <select
                  value={historyTypeFilter}
                  onChange={(e) => setHistoryTypeFilter(e.target.value as 'all' | 'sale' | 'pur_exp')}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <option value="all">All Types</option>
                  <option value="sale">Sale / POS Only</option>
                  <option value="pur_exp">Purchase / Expense Only</option>
                </select>
              </>
            )}
            <div className="relative flex-1 min-w-[180px] max-w-[260px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={pageView === 'summary' ? 'Search by party name...' : 'Search party name or invoice #...'}
                className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </div>
        }
      />

      {pageView === 'summary' ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <KpiTile label="Parties" value={visibleSummaryRows.length} />
            <KpiTile label="Discounted Bills" value={summaryTotals.bills} tone="indigo" />
            <KpiTile label="Total Bill Amount" value={formatCurrency(biz.currency, summaryTotals.billAmt)} tone="blue" />
            <KpiTile label="Sale Discount" value={formatCurrency(biz.currency, summaryTotals.saleDisc)} tone="emerald" />
            <KpiTile label="Total Discount" value={formatCurrency(biz.currency, summaryTotals.totalDisc)} tone="rose" />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Discount Summary By Party ({visibleSummaryRows.length})
                </span>
                <ActiveColumnFilterBar
                  activeCount={summaryFilter.activeCount}
                  visibleCount={visibleSummaryRows.length}
                  totalCount={summaryRows.length}
                  onClear={summaryFilter.clearAll}
                />
              </div>
              <span className="text-[11px] text-slate-500">
                Click any party to view bill-by-bill discount history
              </span>
            </div>
            <div className="overflow-x-auto max-h-[520px]">
              <table data-native-col-filter="true" className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <tr>
                    <FilterTh label="Party Name" colKey="party" active={Boolean(summaryFilter.filters.party)} isOpen={summaryFilter.openColKey === 'party'} onOpen={summaryFilter.openFilterFor} />
                    <FilterTh label="Bills" colKey="bills" align="right" active={Boolean(summaryFilter.filters.bills)} isOpen={summaryFilter.openColKey === 'bills'} onOpen={summaryFilter.openFilterFor} />
                    <FilterTh label="Total Bill Amount" colKey="billAmt" align="right" active={Boolean(summaryFilter.filters.billAmt)} isOpen={summaryFilter.openColKey === 'billAmt'} onOpen={summaryFilter.openFilterFor} />
                    <FilterTh label="Sale Discount" colKey="saleDisc" align="right" active={Boolean(summaryFilter.filters.saleDisc)} isOpen={summaryFilter.openColKey === 'saleDisc'} onOpen={summaryFilter.openFilterFor} />
                    <FilterTh label="Purchase / Expense Discount" colKey="purDisc" align="right" active={Boolean(summaryFilter.filters.purDisc)} isOpen={summaryFilter.openColKey === 'purDisc'} onOpen={summaryFilter.openFilterFor} />
                    <FilterTh label="Total Discount" colKey="totalDisc" align="right" active={Boolean(summaryFilter.filters.totalDisc)} isOpen={summaryFilter.openColKey === 'totalDisc'} onOpen={summaryFilter.openFilterFor} />
                    <th className="py-2.5 px-4 text-right">History</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleSummaryRows.length === 0 ? (
                    <tr><td colSpan={7} className="py-10 text-center text-slate-400">No discounts recorded for selected period.</td></tr>
                  ) : (
                    visibleSummaryRows.map((r) => (
                      <tr
                        key={r.party}
                        onClick={() => {
                          setSelectedParty(r.party);
                          setSearch('');
                          setPageView('history');
                        }}
                        className="hover:bg-indigo-50/50 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-semibold text-indigo-700 hover:underline">{r.party}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num text-slate-600">{r.billCount}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">{formatCurrency(biz.currency, r.totalBillAmt)}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">{formatCurrency(biz.currency, r.saleDisc)}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num text-rose-600 font-semibold">{formatCurrency(biz.currency, r.purExpDisc)}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">{formatCurrency(biz.currency, r.totalDisc)}</td>
                        <td className="py-2.5 px-4 text-right">
                          <span className="text-[11px] font-semibold text-indigo-600">View Bills →</span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-bold">
              <span>Total Sale Discount: <span className="text-emerald-700 font-mono-num">{formatCurrency(biz.currency, summaryTotals.saleDisc)}</span></span>
              <span>Total Purchase / Expense Discount: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, summaryTotals.purDisc)}</span></span>
              <span>Combined Total Discount: <span className="text-slate-900 font-mono-num">{formatCurrency(biz.currency, summaryTotals.totalDisc)}</span></span>
            </div>
          </div>
          {summaryFilter.popover}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <KpiTile
              label={selectedParty !== 'all' ? `${selectedParty} Bills` : 'Discounted Bills'}
              value={visibleHistoryRows.length}
              tone="indigo"
            />
            <KpiTile label="Total Bill Amount" value={formatCurrency(biz.currency, historyTotals.billAmt)} tone="blue" />
            <KpiTile label="Item Discount" value={formatCurrency(biz.currency, historyTotals.itemDisc)} tone="amber" />
            <KpiTile label="Bill / Extra Discount" value={formatCurrency(biz.currency, historyTotals.billDisc)} tone="emerald" />
            <KpiTile
              label="Total Discount"
              value={formatCurrency(biz.currency, historyTotals.totalDisc)}
              tone="rose"
              sub={
                historyTotals.billAmt + historyTotals.totalDisc > 0
                  ? `${((historyTotals.totalDisc / (historyTotals.billAmt + historyTotals.totalDisc)) * 100).toFixed(1)}% avg`
                  : undefined
              }
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-800">
                <History className="w-4 h-4 text-indigo-600" />
                <span>
                  {selectedParty !== 'all'
                    ? `Discount History — ${selectedParty} (${visibleHistoryRows.length} bills)`
                    : `Bill-Wise Discount History (${visibleHistoryRows.length} bills)`}
                </span>
                <ActiveColumnFilterBar
                  activeCount={historyFilter.activeCount}
                  visibleCount={visibleHistoryRows.length}
                  totalCount={historyRows.length}
                  onClear={historyFilter.clearAll}
                />
              </div>
              {selectedParty !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedParty('all')}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Show All Parties
                </button>
              )}
            </div>
            <div className="overflow-x-auto max-h-[540px]">
              <table data-native-col-filter="true" className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <tr>
                    <FilterTh label="Date" colKey="date" active={Boolean(historyFilter.filters.date)} isOpen={historyFilter.openColKey === 'date'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Invoice / Bill #" colKey="docNo" active={Boolean(historyFilter.filters.docNo)} isOpen={historyFilter.openColKey === 'docNo'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Business Unit" colKey="businessUnit" active={Boolean(historyFilter.filters.businessUnit)} isOpen={historyFilter.openColKey === 'businessUnit'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Type" colKey="docLabel" active={Boolean(historyFilter.filters.docLabel)} isOpen={historyFilter.openColKey === 'docLabel'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Party Name" colKey="party" active={Boolean(historyFilter.filters.party)} isOpen={historyFilter.openColKey === 'party'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Payment Mode" colKey="mode" active={Boolean(historyFilter.filters.mode)} isOpen={historyFilter.openColKey === 'mode'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Bill Amount" colKey="billAmount" align="right" active={Boolean(historyFilter.filters.billAmount)} isOpen={historyFilter.openColKey === 'billAmount'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Discount Breakdown" colKey="breakdown" align="right" active={Boolean(historyFilter.filters.breakdown)} isOpen={historyFilter.openColKey === 'breakdown'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Total Discount" colKey="totalDisc" align="right" active={Boolean(historyFilter.filters.totalDisc)} isOpen={historyFilter.openColKey === 'totalDisc'} onOpen={historyFilter.openFilterFor} />
                    <FilterTh label="Details" colKey="detailNote" active={Boolean(historyFilter.filters.detailNote)} isOpen={historyFilter.openColKey === 'detailNote'} onOpen={historyFilter.openFilterFor} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleHistoryRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-400">
                        No discounted bills match the selected party or filters.
                      </td>
                    </tr>
                  ) : (
                    visibleHistoryRows.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">{e.date}</td>
                        <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900 whitespace-nowrap">#{e.docNo}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">
                            {e.businessUnit}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                              e.kind === 'sale' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {e.docLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{e.party}</td>
                        <td className="py-2.5 px-3">
                          <PaymentModeBadges modes={e.modes} modeLabel={e.modeLabel} currency={biz.currency} showAmounts />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                          {formatCurrency(biz.currency, e.billAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                          <div className="flex flex-col items-end gap-0.5 text-[11px]">
                            {e.itemDisc > 0 && (
                              <span>Item: <strong className="text-amber-700">{formatCurrency(biz.currency, e.itemDisc)}</strong></span>
                            )}
                            {e.billDisc > 0 && (
                              <span>Bill: <strong className="text-emerald-700">{formatCurrency(biz.currency, e.billDisc)}</strong></span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          <div className="flex flex-col items-end">
                            <span className={`font-bold ${e.kind === 'sale' ? 'text-emerald-700' : 'text-rose-600'}`}>
                              {formatCurrency(biz.currency, e.totalDisc)}
                            </span>
                            <span className="text-[10px] text-slate-400">{e.discPct.toFixed(1)}%</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-500 max-w-[180px] truncate" title={e.detailNote || undefined}>
                          {e.detailNote || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-6 text-xs font-bold">
              <span>Total Bill Amount: <span className="text-slate-900 font-mono-num">{formatCurrency(biz.currency, historyTotals.billAmt)}</span></span>
              <span>Item Discount: <span className="text-amber-700 font-mono-num">{formatCurrency(biz.currency, historyTotals.itemDisc)}</span></span>
              <span>Bill Discount: <span className="text-emerald-700 font-mono-num">{formatCurrency(biz.currency, historyTotals.billDisc)}</span></span>
              <span>Total Discount: <span className="text-rose-600 font-mono-num">{formatCurrency(biz.currency, historyTotals.totalDisc)}</span></span>
            </div>
          </div>
          {historyFilter.popover}
        </>
      )}
    </div>
  );
};

/* 5. CLEANING REPORT (SERVICE & ITEM RECORD TRACKER) */
export const CleaningReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [groupFilter, setGroupFilter] = useState('all');
  const [partyFilter, setPartyFilter] = useState('all');
  const [itemFilter, setItemFilter] = useState('all');
  const [staffFilter, setStaffFilter] = useState('all');
  const [showBalanceOnly, setShowBalanceOnly] = useState(false);
  const [showAdvanceOnly, setShowAdvanceOnly] = useState(false);

  const partyGroupMap = useMemo(() => new Map(biz.parties.map((p) => [p.id, p.groupId || ''])), [biz.parties]);

  const records = useMemo(() => {
    const out: {
      id: string;
      refNo: string;
      date: string;
      businessUnit: BusinessModuleSource;
      partyName: string;
      staff: string;
      timing: string;
      qty: number;
      price: number;
      paid: number;
      balance: number;
    }[] = [];

    for (const inv of biz.invoices) {
      if (inv.type !== 'sale' || inv.status === 'Cancelled') continue;
      if (!matchesFirmFilter(inv, firmFilter, firms) || !ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
      const src = getInvoiceBusinessSource(inv, biz);
      if (!ctx.matchesBusinessUnit(src)) continue;
      if (partyFilter !== 'all' && inv.partyId !== partyFilter) continue;
      if (groupFilter !== 'all' && (partyGroupMap.get(inv.partyId) || '') !== groupFilter) continue;
      if (staffFilter !== 'all' && (inv.salesperson || 'Unassigned') !== staffFilter) continue;

      const rec = getInvoiceReceivedAmount(inv);
      const ratio = inv.grandTotal > 0 ? Math.min(1, rec / inv.grandTotal) : 1;

      for (let i = 0; i < inv.lines.length; i++) {
        const l = inv.lines[i];
        if (itemFilter !== 'all' && l.itemId !== itemFilter) continue;
        const linePaid = (Number(l.total) || 0) * ratio;
        const lineBal = (Number(l.total) || 0) - linePaid;
        if (showBalanceOnly && lineBal <= 0.01) continue;
        if (showAdvanceOnly && rec <= inv.grandTotal) continue;

        out.push({
          id: `${inv.id}_${i}`,
          refNo: inv.invNo,
          date: inv.date,
          businessUnit: src,
          partyName: inv.partyName || 'Cash Sale',
          staff: inv.salesperson || '—',
          timing: inv.time || '—',
          qty: Number(l.qty) || 0,
          price: Number(l.total) || 0,
          paid: linePaid,
          balance: lineBal,
        });
      }
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }, [biz, firmFilter, firms, ctx, partyFilter, groupFilter, partyGroupMap, staffFilter, itemFilter, showBalanceOnly, showAdvanceOnly]);

  const totalQty = records.reduce((s, r) => s + r.qty, 0);
  const totalAmt = records.reduce((s, r) => s + r.price, 0);
  const totalPaid = records.reduce((s, r) => s + r.paid, 0);
  const totalPending = records.reduce((s, r) => s + Math.max(0, r.balance), 0);

  const staffList = useMemo(
    () => Array.from(new Set(biz.invoices.map((i) => i.salesperson || 'Unassigned'))).sort(),
    [biz.invoices]
  );

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Cleaning & Service Records Report"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        extraRight={<Sparkles className="w-4 h-4 text-indigo-500" />}
        onExportXLSX={() =>
          downloadReportCSV(
            'Cleaning_Records_Report',
            ['Ref No', 'Date', 'Business Unit', 'Party Name', 'Staff Name', 'Timing', 'Qty/Hours', 'Price', 'Paid', 'Balance'],
            records.map((r) => [r.refNo, r.date, r.businessUnit, r.partyName, r.staff, r.timing, r.qty.toFixed(2), r.price.toFixed(2), r.paid.toFixed(2), r.balance.toFixed(2)])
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
            <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="all">All Groups</option>
              {(biz.partyGroups || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <select value={partyFilter} onChange={(e) => setPartyFilter(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs max-w-[160px]">
              <option value="all">All Parties</option>
              {biz.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select value={itemFilter} onChange={(e) => setItemFilter(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs max-w-[160px]">
              <option value="all">All Items / Services</option>
              {biz.items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
            </select>
            <select value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="all">All Staff</option>
              {staffList.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={showBalanceOnly} onChange={(e) => setShowBalanceOnly(e.target.checked)} />
              <span>Show Balance</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={showAdvanceOnly} onChange={(e) => setShowAdvanceOnly(e.target.checked)} />
              <span>Show Advance/Credit</span>
            </label>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile label="Records / Qty" value={records.length} tone="blue" sub={`Total Qty/Hours: ${totalQty.toFixed(2)}`} />
        <KpiTile label="Total Amount" value={formatCurrency(biz.currency, totalAmt)} tone="emerald" />
        <KpiTile label="Paid Amount" value={formatCurrency(biz.currency, totalPaid)} tone="emerald" />
        <KpiTile label="Pending Amount" value={formatCurrency(biz.currency, totalPending)} tone="amber" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Records ({records.length})</div>
        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b text-[11px] text-slate-500">
              <tr>
                <th className="py-2.5 px-3">Ref No</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3">Party Name</th>
                <th className="py-2.5 px-3">Staff Name</th>
                <th className="py-2.5 px-3">Timing</th>
                <th className="py-2.5 px-3 text-right">Qty / Hours</th>
                <th className="py-2.5 px-3 text-right">Price</th>
                <th className="py-2.5 px-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono-num font-semibold">{r.refNo}</td>
                  <td className="py-2 px-3 font-mono-num text-slate-600">{r.date}</td>
                  <td className="py-2 px-3"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{r.businessUnit}</span></td>
                  <td className="py-2 px-3">{r.partyName}</td>
                  <td className="py-2 px-3 text-slate-500">{r.staff}</td>
                  <td className="py-2 px-3 font-mono-num text-slate-500">{r.timing}</td>
                  <td className="py-2 px-3 text-right font-mono-num">{r.qty.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right font-mono-num font-semibold">{formatCurrency(biz.currency, r.price)}</td>
                  <td className="py-2 px-3 text-right font-mono-num text-amber-700">{formatCurrency(biz.currency, r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 6. VISA / ITEM EXPIRY REPORT */
export const VisaExpiryReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [partyFilter, setPartyFilter] = useState('all');
  const [refreshTick, setRefreshTick] = useState(0);

  const records = useMemo(() => {
    void refreshTick;
    const t = todayStr();
    const tMs = new Date(`${t}T00:00:00Z`).getTime();

    type ExpiryRow = {
      id: string;
      name: string;
      code: string;
      businessUnit: BusinessModuleSource;
      mfg: string;
      exp: string;
      stockLabel: string;
      diffDays: number;
      status: 'Expired' | 'Expiring Soon' | 'Valid';
    };

    const out: ExpiryRow[] = [];

    if (ctx.matchesBusinessUnit('Product Sale')) {
      for (const it of biz.items) {
        if (!matchesFirmFilter(it, firmFilter, firms) || !ctx.matchesGodown(it.location)) continue;
        if (!it.expiry && !it.mfgDate) continue;
        if (partyFilter !== 'all') {
          const soldToParty = biz.invoices.some(
            (inv) => inv.partyId === partyFilter && inv.lines.some((l) => l.itemId === it.id)
          );
          if (!soldToParty) continue;
        }
        const exp = it.expiry || '';
        const diffDays = exp ? Math.ceil((new Date(`${exp}T00:00:00Z`).getTime() - tMs) / 86400000) : 9999;
        const status: ExpiryRow['status'] =
          diffDays < 0 ? 'Expired' : diffDays <= 30 ? 'Expiring Soon' : 'Valid';
        out.push({
          id: `item_${it.id}`,
          name: it.name,
          code: it.code || '—',
          businessUnit: 'Product Sale',
          mfg: it.mfgDate || '—',
          exp,
          stockLabel: `${it.stock} ${it.unit || ''}`.trim(),
          diffDays,
          status,
        });
      }
    }

    if (ctx.matchesBusinessUnit('Pharmacy')) {
      const medMap = new Map((biz.pharmacyMedicines || []).map((m) => [m.id, m]));
      for (const bt of biz.pharmacyBatches || []) {
        if (!bt.expiryDate) continue;
        if (partyFilter !== 'all') {
          const soldToParty = (biz.pharmacySales || []).some(
            (ps) => ps.customerId === partyFilter && ps.lines.some((l) => l.medicineId === bt.medicineId)
          );
          if (!soldToParty) continue;
        }
        const med = medMap.get(bt.medicineId);
        const normExp = bt.expiryDate.length === 7 ? `${bt.expiryDate}-28` : bt.expiryDate;
        const diffDays = Math.ceil((new Date(`${normExp}T00:00:00Z`).getTime() - tMs) / 86400000);
        const alertDays = biz.pharmacyConfig?.expiryAlertDays || 60;
        const status: ExpiryRow['status'] =
          diffDays < 0 ? 'Expired' : diffDays <= alertDays ? 'Expiring Soon' : 'Valid';
        out.push({
          id: `ph_bt_${bt.id}`,
          name: med ? `${med.brandName} (${med.genericFormula})` : bt.medicineId,
          code: `Batch: ${bt.batchNo}`,
          businessUnit: 'Pharmacy',
          mfg: bt.createdAt?.slice(0, 10) || '—',
          exp: bt.expiryDate,
          stockLabel: `${bt.stockUnits} ${med?.looseUnitLabel || 'Units'}`,
          diffDays,
          status,
        });
      }
    }

    return out.sort((a, b) => a.diffDays - b.diffDays);
  }, [biz, firmFilter, firms, ctx, partyFilter, refreshTick]);

  const expiredCount = records.filter((r) => r.status === 'Expired').length;
  const soonCount = records.filter((r) => r.status === 'Expiring Soon').length;
  const validCount = records.filter((r) => r.status === 'Valid').length;

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Visa / Medicine & Item Expiry Report"
        badge={ctx.businessUnitFilter !== 'all' ? ctx.businessUnitFilter : undefined}
        extraRight={
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        }
        onExportXLSX={() =>
          downloadReportCSV(
            'Expiry_Report',
            ['Item / Medicine', 'Business Unit', 'Code / Batch', 'Mfg / Added Date', 'Expiry Date', 'Stock', 'Status'],
            records.map((r) => [r.name, r.businessUnit, r.code, r.mfg, r.exp, r.stockLabel, r.status])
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
          <select
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer max-w-[200px]"
          >
            <option value="all">All Parties</option>
            {biz.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile label="Total" value={records.length} tone="indigo" />
        <KpiTile label="Expired" value={expiredCount} tone="rose" />
        <KpiTile label="Expiring Soon" value={soonCount} tone="amber" />
        <KpiTile label="Valid" value={validCount} tone="emerald" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Expiry Records</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 px-4">Item / Medicine</th>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4">Code / Batch</th>
                <th className="py-2.5 px-4">Mfg / Added</th>
                <th className="py-2.5 px-4">Expiry Date</th>
                <th className="py-2.5 px-4 text-right">Stock</th>
                <th className="py-2.5 px-4 text-right">Days Left</th>
                <th className="py-2.5 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No expiry records found. Add items or pharmacy medicine batches with Expiry Date to see them here.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.name}</td>
                    <td className="py-2.5 px-4"><span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold whitespace-nowrap">{r.businessUnit}</span></td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-500">{r.code}</td>
                    <td className="py-2.5 px-4 font-mono-num">{r.mfg}</td>
                    <td className="py-2.5 px-4 font-mono-num font-semibold">{r.exp || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-600">{r.stockLabel}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{r.exp ? r.diffDays : '—'}</td>
                    <td className="py-2.5 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        r.status === 'Expired' ? 'bg-rose-50 text-rose-700' : r.status === 'Expiring Soon' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
                      }`}>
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
