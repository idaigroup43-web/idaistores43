import React from 'react';
import { Download, FileSpreadsheet, Filter, Printer } from 'lucide-react';
import {
  BusinessProfile,
  FirmRecord,
  InvoiceRecord,
  ItemRecord,
  PaymentRecord,
} from '../../types';
import { formatCurrency, offsetDaysStr, todayStr } from '../../data/store';

export type DatePreset = 'all' | 'month' | '30d' | '7d' | 'today' | 'custom';

export function resolveDatePreset(preset: DatePreset): { start: string; end: string } {
  const t = todayStr();
  if (preset === 'today') return { start: t, end: t };
  if (preset === '7d') return { start: offsetDaysStr(-7), end: t };
  if (preset === '30d') return { start: offsetDaysStr(-30), end: t };
  if (preset === 'month') return { start: `${t.slice(0, 8)}01`, end: t };
  return { start: '', end: '' };
}

export function downloadReportCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${filename}_${todayStr()}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export type PaymentModeKind = 'cash' | 'bank' | 'petty' | 'cod' | 'credit';

export interface PaymentModeTag {
  kind: PaymentModeKind;
  label: string;
  amount: number;
}

export interface CashBankSplitResult {
  cash: number;
  bank: number;
  pettyCash: number;
  modeLabel: string;
  modes: PaymentModeTag[];
  linkedPaymentRefs: string[];
}

export type PaymentModeFilterValue = 'all' | 'cash' | 'bank' | 'cash_bank' | 'petty' | 'cod' | 'credit';

export function classifyPaymentMethod(
  method: string,
  bankNames: Set<string>,
  biz?: BusinessProfile
): PaymentModeKind | 'none' {
  const m = (method || '').trim().toLowerCase();
  if (!m || m === 'none') return 'none';
  if (m === 'cod') return 'cod';
  if (m === 'cash') return 'cash';
  if (m === 'credit' || m === 'unpaid') return 'credit';

  if (biz?.pettyCashWallets?.length) {
    const isPetty = biz.pettyCashWallets.some((w) => {
      const wn = w.name.trim().toLowerCase();
      return (
        m === w.id.toLowerCase() ||
        m === wn ||
        m === `${wn} (petty cash)` ||
        m === `petty cash: ${wn}` ||
        m === `petty cash - ${wn}`
      );
    });
    if (isPetty) return 'petty';
  }
  if (m.includes('petty cash') || m.includes('(petty)')) return 'petty';

  if (
    m === 'bank' ||
    m === 'card' ||
    m === 'online' ||
    m === 'cheque' ||
    m === 'transfer' ||
    m.startsWith('bank') ||
    bankNames.has(m) ||
    biz?.banks?.some((b) => b.id.toLowerCase() === m || b.name.trim().toLowerCase() === m)
  ) {
    return 'bank';
  }

  if (/(bank|card|online|cheque|ibft|raast|jazz|easy|sada|naya|ubl|hbl|meezan|mcb|alfalah|faysal|askari)/.test(m)) {
    return 'bank';
  }
  return 'cash';
}

function buildModesFromBuckets(buckets: {
  cash: number;
  bank: number;
  pettyCash: number;
  hasCod?: boolean;
}): { modes: PaymentModeTag[]; modeLabel: string } {
  const modes: PaymentModeTag[] = [];
  if (buckets.cash > 0.005) {
    modes.push({ kind: 'cash', label: 'Cash', amount: Number(buckets.cash.toFixed(2)) });
  }
  if (buckets.bank > 0.005) {
    modes.push({ kind: 'bank', label: 'Bank', amount: Number(buckets.bank.toFixed(2)) });
  }
  if (buckets.pettyCash > 0.005) {
    modes.push({ kind: 'petty', label: 'Petty Cash', amount: Number(buckets.pettyCash.toFixed(2)) });
  }
  if (modes.length === 0) {
    if (buckets.hasCod) {
      modes.push({ kind: 'cod', label: 'COD', amount: 0 });
    } else {
      modes.push({ kind: 'credit', label: 'Credit', amount: 0 });
    }
  } else if (buckets.hasCod) {
    modes.push({ kind: 'cod', label: 'COD', amount: 0 });
  }
  return {
    modes,
    modeLabel: modes.map((x) => x.label).join(' + '),
  };
}

export function getInvoiceReceivedAmount(inv: InvoiceRecord): number {
  if (inv.status === 'Cancelled') return 0;
  const hasCod =
    inv.deliveryPaymentMode === 'COD' ||
    (inv.paymentSplits || []).some((s) => (s.method || '').toLowerCase() === 'cod');
  if (hasCod && inv.type === 'sale') {
    if (inv.deliveryStatus === 'delivered') {
      return Number(inv.grandTotal.toFixed(2));
    }
    if (inv.deliveryStatus === 'returned') {
      const directUpfront = (inv.paymentSplits || [])
        .filter((s) => {
          const m = (s.method || '').trim().toLowerCase();
          return m && m !== 'none' && m !== 'cod' && m !== 'credit';
        })
        .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
      return Math.min(inv.grandTotal, Number(directUpfront.toFixed(2)));
    }
  }
  if (typeof inv.paidAmount === 'number') {
    const basePaid = inv.paidAmount;
    const codRecovered = Number(inv.deliveryPaidAmount || 0) || 0;
    return Math.min(inv.grandTotal, basePaid + (hasCod ? codRecovered : 0));
  }
  if (hasCod) return Number(inv.deliveryPaidAmount || 0) || 0;
  return inv.payMode === 'cash' ? inv.grandTotal : 0;
}

export function splitPaymentCashBank(
  pay: PaymentRecord,
  bankNames: Set<string>,
  biz?: BusinessProfile
): CashBankSplitResult {
  const splits = (pay.paymentSplits || []).filter((s) => (Number(s.amount) || 0) > 0.0001);
  let cash = 0;
  let bank = 0;
  let pettyCash = 0;

  if (splits.length > 0) {
    for (const s of splits) {
      const amt = Number(s.amount) || 0;
      const cls = classifyPaymentMethod(s.method, bankNames, biz);
      if (cls === 'cash') cash += amt;
      else if (cls === 'petty') pettyCash += amt;
      else if (cls === 'bank') bank += amt;
      else if (cls !== 'none' && cls !== 'cod' && cls !== 'credit') cash += amt;
    }
  } else {
    const cls = classifyPaymentMethod(pay.payMode || 'Cash', bankNames, biz);
    if (cls === 'bank') bank += pay.amount;
    else if (cls === 'petty') pettyCash += pay.amount;
    else cash += pay.amount;
  }

  const { modes, modeLabel } = buildModesFromBuckets({ cash, bank, pettyCash });
  return { cash, bank, pettyCash, modeLabel, modes, linkedPaymentRefs: [] };
}

export function splitExpenseCashBank(
  exp: import('../../types').ExpenseRecord,
  bankNames: Set<string>,
  biz?: BusinessProfile
): CashBankSplitResult {
  const paid =
    typeof exp.paidAmount === 'number'
      ? Math.max(0, exp.paidAmount)
      : exp.payMode === 'credit'
        ? 0
        : Math.max(0, exp.amount);

  let cash = 0;
  let bank = 0;
  let pettyCash = 0;
  const linkedPaymentRefs: string[] = [];

  const splits = (exp.paymentSplits || []).filter((s) => (Number(s.amount) || 0) > 0.0001);
  for (const s of splits) {
    const amt = Number(s.amount) || 0;
    const cls = classifyPaymentMethod(s.method, bankNames, biz);
    if (cls === 'cash') cash += amt;
    else if (cls === 'petty') pettyCash += amt;
    else if (cls === 'bank') bank += amt;
  }

  if (biz?.payments?.length) {
    const linkedById = new Map<string, { pay: PaymentRecord; amt: number }>();
    for (const p of biz.payments) {
      const hit = (p.linkedTxns || []).find(
        (lt) => lt.source === 'expense' && lt.txnId === exp.id && (Number(lt.amount) || 0) > 0
      );
      if (hit) linkedById.set(p.id, { pay: p, amt: Number(hit.amount) || 0 });
    }
    for (const adj of exp.linkedAdjustments || []) {
      if (adj.targetSource === 'payment' && !linkedById.has(adj.targetId)) {
        const p = biz.payments.find((x) => x.id === adj.targetId);
        if (p) linkedById.set(p.id, { pay: p, amt: Number(adj.amount) || 0 });
      }
    }
    for (const { pay, amt } of linkedById.values()) {
      const ps = splitPaymentCashBank(pay, bankNames, biz);
      const ratio = pay.amount > 0 ? Math.min(1, amt / pay.amount) : 0;
      cash += ps.cash * ratio;
      bank += ps.bank * ratio;
      pettyCash += ps.pettyCash * ratio;
      linkedPaymentRefs.push(pay.receiptNo ? `#${pay.receiptNo}` : pay.id.slice(-4).toUpperCase());
    }
  }

  const accounted = cash + bank + pettyCash;
  const nonPayLinked = (exp.linkedAdjustments || [])
    .filter((a) => a.targetSource !== 'payment')
    .reduce((s, a) => s + (Number(a.amount) || 0), 0);
  const remainingCashBank = Math.max(0, paid - nonPayLinked - accounted);
  if (remainingCashBank > 0.01) {
    const cls = classifyPaymentMethod(exp.payMode || 'cash', bankNames, biz);
    if (cls === 'bank') bank += remainingCashBank;
    else if (cls === 'petty') pettyCash += remainingCashBank;
    else cash += remainingCashBank;
  }

  const { modes, modeLabel } = buildModesFromBuckets({ cash, bank, pettyCash });
  return { cash, bank, pettyCash, modeLabel, modes, linkedPaymentRefs };
}

export function splitInvoiceCashBank(
  inv: InvoiceRecord,
  bankNames: Set<string>,
  biz?: BusinessProfile
): CashBankSplitResult {
  const hasCod =
    inv.deliveryPaymentMode === 'COD' ||
    (inv.paymentSplits || []).some((s) => (s.method || '').toLowerCase() === 'cod');

  let cash = 0;
  let bank = 0;
  let pettyCash = 0;
  const linkedPaymentRefs: string[] = [];

  // 1. Direct payment splits recorded on invoice itself (exclude COD/None)
  const directSplits = (inv.paymentSplits || []).filter((s) => {
    const cls = classifyPaymentMethod(s.method, bankNames, biz);
    return (Number(s.amount) || 0) > 0.0001 && cls !== 'none' && cls !== 'cod' && cls !== 'credit';
  });

  for (const s of directSplits) {
    const amt = Number(s.amount) || 0;
    const cls = classifyPaymentMethod(s.method, bankNames, biz);
    if (cls === 'cash') cash += amt;
    else if (cls === 'petty') pettyCash += amt;
    else if (cls === 'bank') bank += amt;
  }

  // 2. Linked Payment In / Payment Out records settling this invoice
  if (biz?.payments?.length) {
    const linkedById = new Map<string, { pay: PaymentRecord; amt: number }>();
    for (const p of biz.payments) {
      const hit = (p.linkedTxns || []).find(
        (lt) =>
          (lt.source === 'invoice' || !lt.source) &&
          (lt.txnId === inv.id || (lt.refNo && lt.refNo === inv.invNo)) &&
          (Number(lt.amount) || 0) > 0
      );
      if (hit) {
        linkedById.set(p.id, { pay: p, amt: Number(hit.amount) || 0 });
      }
    }
    for (const adj of inv.linkedAdjustments || []) {
      if (adj.targetSource === 'payment' && !linkedById.has(adj.targetId) && (Number(adj.amount) || 0) > 0) {
        const p = biz.payments.find((x) => x.id === adj.targetId);
        if (p) linkedById.set(p.id, { pay: p, amt: Number(adj.amount) || 0 });
      }
    }

    for (const { pay, amt } of linkedById.values()) {
      const ps = splitPaymentCashBank(pay, bankNames, biz);
      const ratio = pay.amount > 0 ? Math.min(1, amt / pay.amount) : 0;
      cash += ps.cash * ratio;
      bank += ps.bank * ratio;
      pettyCash += ps.pettyCash * ratio;
      linkedPaymentRefs.push(pay.receiptNo ? `#${pay.receiptNo}` : pay.id.slice(-4).toUpperCase());
    }
  }

  // 3. Reconcile any unattributed paidAmount (direct cash/bank invoice without splits or COD settlement)
  if (!hasCod) {
    const rec = getInvoiceReceivedAmount(inv);
    const nonPaymentAdjusted = (inv.linkedAdjustments || [])
      .filter((a) => a.targetSource !== 'payment')
      .reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const accounted = cash + bank + pettyCash;
    const remaining = Math.max(0, rec - nonPaymentAdjusted - accounted);

    if (remaining > 0.01) {
      const cls = classifyPaymentMethod(inv.payMode || 'cash', bankNames, biz);
      if (cls === 'bank') bank += remaining;
      else if (cls === 'petty') pettyCash += remaining;
      else cash += remaining;
    }
  }

  const { modes, modeLabel } = buildModesFromBuckets({ cash, bank, pettyCash, hasCod });
  return { cash, bank, pettyCash, modeLabel, modes, linkedPaymentRefs };
}

/**
 * Direct cash/bank/petty split on an invoice WITHOUT summing linked PaymentRecords
 * (use when the caller ALSO loops over biz.payments separately, avoiding double-counting).
 */
export function splitInvoiceDirectCashBank(
  inv: InvoiceRecord,
  bankNames: Set<string>,
  biz?: BusinessProfile
): CashBankSplitResult {
  const hasCod =
    inv.deliveryPaymentMode === 'COD' ||
    (inv.paymentSplits || []).some((s) => (s.method || '').toLowerCase() === 'cod');

  let cash = 0;
  let bank = 0;
  let pettyCash = 0;

  const directSplits = (inv.paymentSplits || []).filter((s) => {
    const cls = classifyPaymentMethod(s.method, bankNames, biz);
    return (Number(s.amount) || 0) > 0.0001 && cls !== 'none' && cls !== 'cod' && cls !== 'credit';
  });

  for (const s of directSplits) {
    const amt = Number(s.amount) || 0;
    const cls = classifyPaymentMethod(s.method, bankNames, biz);
    if (cls === 'cash') cash += amt;
    else if (cls === 'petty') pettyCash += amt;
    else if (cls === 'bank') bank += amt;
  }

  if (!hasCod) {
    const rec = getInvoiceReceivedAmount(inv);
    let linkedPaymentAmt = 0;
    const seenPayIds = new Set<string>();
    if (biz?.payments?.length) {
      for (const p of biz.payments) {
        const hit = (p.linkedTxns || []).find(
          (lt) =>
            (lt.source === 'invoice' || !lt.source) &&
            (lt.txnId === inv.id || (lt.refNo && lt.refNo === inv.invNo)) &&
            (Number(lt.amount) || 0) > 0
        );
        if (hit) {
          seenPayIds.add(p.id);
          linkedPaymentAmt += Number(hit.amount) || 0;
        }
      }
    }
    for (const adj of inv.linkedAdjustments || []) {
      if (adj.targetSource === 'payment' && !seenPayIds.has(adj.targetId)) {
        linkedPaymentAmt += Number(adj.amount) || 0;
      }
    }
    const nonPaymentAdjusted = (inv.linkedAdjustments || [])
      .filter((a) => a.targetSource !== 'payment')
      .reduce((s, a) => s + (Number(a.amount) || 0), 0);

    const accounted = cash + bank + pettyCash;
    const remaining = Math.max(0, rec - nonPaymentAdjusted - linkedPaymentAmt - accounted);

    if (remaining > 0.01) {
      const cls = classifyPaymentMethod(inv.payMode || 'cash', bankNames, biz);
      if (cls === 'bank') bank += remaining;
      else if (cls === 'petty') pettyCash += remaining;
      else cash += remaining;
    }
  }

  const { modes, modeLabel } = buildModesFromBuckets({ cash, bank, pettyCash, hasCod });
  return { cash, bank, pettyCash, modeLabel, modes, linkedPaymentRefs: [] };
}

export function buildSplitFromModeLabel(
  modeLabel: string,
  cash: number,
  bank: number,
  pettyCash = 0,
  hasCod = false
): CashBankSplitResult {
  const { modes, modeLabel: normalized } = buildModesFromBuckets({
    cash,
    bank,
    pettyCash,
    hasCod: hasCod || modeLabel.toLowerCase().includes('cod'),
  });
  return {
    cash,
    bank,
    pettyCash,
    modeLabel: modes.length > 0 ? normalized : modeLabel || 'Credit',
    modes,
    linkedPaymentRefs: [],
  };
}

export function matchesPaymentModeFilter(
  sp: Pick<CashBankSplitResult, 'cash' | 'bank' | 'pettyCash' | 'modes'>,
  filter: PaymentModeFilterValue
): boolean {
  if (filter === 'all') return true;
  const hasCash = sp.cash > 0.005;
  const hasBank = sp.bank > 0.005;
  const hasPetty = sp.pettyCash > 0.005;
  const hasCod = sp.modes.some((m) => m.kind === 'cod');
  const hasCredit = sp.modes.some((m) => m.kind === 'credit');
  if (filter === 'cash_bank') return hasCash && hasBank;
  if (filter === 'cash') return hasCash;
  if (filter === 'bank') return hasBank;
  if (filter === 'petty') return hasPetty;
  if (filter === 'cod') return hasCod;
  if (filter === 'credit') return hasCredit || (!hasCash && !hasBank && !hasPetty && !hasCod);
  return true;
}

const MODE_BADGE_STYLES: Record<PaymentModeKind, string> = {
  cash: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  bank: 'bg-blue-50 text-blue-700 border-blue-200',
  petty: 'bg-violet-50 text-violet-700 border-violet-200',
  cod: 'bg-amber-50 text-amber-800 border-amber-200',
  credit: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const PaymentModeBadges: React.FC<{
  modes?: PaymentModeTag[];
  modeLabel?: string;
  currency?: string;
  showAmounts?: boolean;
}> = ({ modes, modeLabel, currency, showAmounts = false }) => {
  const resolved: PaymentModeTag[] =
    modes && modes.length > 0
      ? modes
      : (modeLabel || 'Credit')
          .split('+')
          .map((part) => part.trim())
          .filter(Boolean)
          .map((lbl) => {
            const l = lbl.toLowerCase();
            const kind: PaymentModeKind =
              l === 'cash'
                ? 'cash'
                : l.includes('petty')
                  ? 'petty'
                  : l === 'cod'
                    ? 'cod'
                    : l === 'credit' || l === 'unpaid'
                      ? 'credit'
                      : 'bank';
            return { kind, label: lbl, amount: 0 };
          });

  const tooltip = resolved
    .filter((m) => m.amount > 0 && currency)
    .map((m) => `${m.label}: ${formatCurrency(currency!, m.amount)}`)
    .join(' · ');

  return (
    <span className="inline-flex flex-wrap items-center gap-1" title={tooltip || undefined}>
      {resolved.map((m, idx) => (
        <React.Fragment key={`${m.kind}_${idx}`}>
          {idx > 0 && <span className="text-[10px] font-bold text-slate-400">+</span>}
          <span
            data-mode-label={m.label}
            className={`px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${MODE_BADGE_STYLES[m.kind]}`}
          >
            {m.label}
            {showAmounts && m.amount > 0 && currency ? ` (${formatCurrency(currency, m.amount)})` : ''}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
};

export function getInvoiceItemCategories(inv: InvoiceRecord, biz: BusinessProfile): string[] {
  const catNameById = new Map((biz.categories || []).map((c) => [c.id, c.name]));
  const itemById = new Map(biz.items.map((it) => [it.id, it]));
  const cats = new Set<string>();
  for (const ln of inv.lines || []) {
    const it = itemById.get(ln.itemId);
    if (it?.categoryId && catNameById.has(it.categoryId)) {
      cats.add(catNameById.get(it.categoryId)!);
    }
  }
  const bu = getInvoiceBusinessSource(inv, biz);
  if (cats.size === 0) cats.add(bu);
  return Array.from(cats);
}

import { matchesFirmFilter } from '../../data/store';

export type BusinessModuleSource =
  | 'Product Sale'
  | 'Travel Agency'
  | 'Printing Press'
  | 'Restaurant'
  | 'Pizza Shop'
  | 'Pharmacy';

export const BUSINESS_MODULE_SOURCES: BusinessModuleSource[] = [
  'Product Sale',
  'Travel Agency',
];

export function getInvoiceBusinessSource(
  inv: InvoiceRecord,
  biz?: BusinessProfile
): BusinessModuleSource {
  if (inv.businessUnit) {
    return inv.businessUnit;
  }
  if (
    inv.travelBooking ||
    biz?.travelBookings?.some((t) => t.linkedInvoiceId === inv.id) ||
    /^(Travel|Airline|Visa|Hotel|Umrah|Booking)\b/i.test(inv.notes || '')
  ) {
    return 'Travel Agency';
  }
  if (
    biz?.printingJobs?.some((j) => j.linkedInvoiceId === inv.id) ||
    /^(Printing|Print Job)\b/i.test(inv.notes || '') ||
    inv.lines.some(
      (l) =>
        l.itemId?.startsWith('print_') ||
        l.itemId?.startsWith('design_') ||
        l.itemId?.startsWith('finish_')
    )
  ) {
    return 'Printing Press';
  }
  if (
    biz?.pizzaOrders?.some((o) => o.linkedInvoiceId === inv.id) ||
    /^Pizza Shop\b/i.test(inv.notes || '') ||
    /pizza/i.test(inv.godown || '') ||
    inv.lines.some((l) => l.itemId === 'pizza_delivery_fee')
  ) {
    return 'Pizza Shop';
  }
  if (
    biz?.restaurantOrders?.some((o) => o.linkedInvoiceId === inv.id) ||
    /^Restaurant\b/i.test(inv.notes || '') ||
    (/kitchen/i.test(inv.godown || '') && !/pizza/i.test(inv.godown || ''))
  ) {
    return 'Restaurant';
  }
  if (
    biz?.pharmacySales?.some((s) => s.linkedInvoiceId === inv.id) ||
    /^Pharmacy\b/i.test(inv.notes || '') ||
    Boolean(
      biz?.pharmacyMedicines?.length &&
        inv.lines.some((l) => biz.pharmacyMedicines!.some((m) => m.id === l.itemId))
    )
  ) {
    return 'Pharmacy';
  }
  return 'Product Sale';
}

export function getSalesDocBusinessSource(
  doc: {
    businessUnit?: BusinessModuleSource;
    godown?: string;
    notes?: string;
    travelBooking?: unknown;
    lines?: { itemId?: string }[];
  },
  biz?: BusinessProfile
): BusinessModuleSource {
  if (doc.businessUnit) {
    return doc.businessUnit;
  }
  if (doc.travelBooking || /^(Travel|Airline|Visa|Hotel|Umrah)\b/i.test(doc.notes || '')) {
    return 'Travel Agency';
  }
  if (/^(Printing|Print Job)\b/i.test(doc.notes || '')) {
    return 'Printing Press';
  }
  if (/^Pizza Shop\b/i.test(doc.notes || '') || /pizza/i.test(doc.godown || '')) {
    return 'Pizza Shop';
  }
  if (
    /^Restaurant\b/i.test(doc.notes || '') ||
    (/kitchen/i.test(doc.godown || '') && !/pizza/i.test(doc.godown || ''))
  ) {
    return 'Restaurant';
  }
  if (
    /^Pharmacy\b/i.test(doc.notes || '') ||
    Boolean(
      biz?.pharmacyMedicines?.length &&
        doc.lines?.some((l) => biz.pharmacyMedicines!.some((m) => m.id === l.itemId))
    )
  ) {
    return 'Pharmacy';
  }
  return 'Product Sale';
}

export function getExpenseBusinessSource(exp: {
  note?: string;
  category?: string;
  partyName?: string;
}): BusinessModuleSource {
  const txt = `${exp.category || ''} ${exp.note || ''} ${exp.partyName || ''}`.toLowerCase();
  if (/\b(travel|airline|ticket|visa|hotel|umrah|iata|pnr|passport)\b/.test(txt)) {
    return 'Travel Agency';
  }
  if (/\b(printing|press|flex|offset|plate|plotter|vinyl|graphic|panaflex)\b/.test(txt)) {
    return 'Printing Press';
  }
  if (/\b(restaurant|kitchen|kot|tandoor|bbq|waiter|dining|chef)\b/.test(txt)) {
    return 'Restaurant';
  }
  if (/\b(pizza|dough|mozzarella|oven|crust|topping)\b/.test(txt)) {
    return 'Pizza Shop';
  }
  if (/\b(pharmacy|medicine|drug|pharma|clinic|capsule|tablet|syrup|medical)\b/.test(txt)) {
    return 'Pharmacy';
  }
  return 'Product Sale';
}

export function getPaymentBusinessSource(
  pay: PaymentRecord,
  biz?: BusinessProfile
): BusinessModuleSource {
  if (pay.linkedTxns?.length && biz) {
    for (const lt of pay.linkedTxns) {
      if (lt.source === 'invoice') {
        const inv = biz.invoices.find((i) => i.id === lt.txnId || i.invNo === lt.refNo);
        if (inv) return getInvoiceBusinessSource(inv, biz);
      } else if (lt.source === 'expense') {
        const exp = biz.expenses.find((e) => e.id === lt.txnId || e.expNo === lt.refNo);
        if (exp) return getExpenseBusinessSource(exp);
      } else if (lt.source === 'salesDoc') {
        const doc = (biz.salesDocs || []).find((d) => d.id === lt.txnId || d.docNo === lt.refNo);
        if (doc) return getSalesDocBusinessSource(doc, biz);
      }
    }
  }
  const txt = `${pay.note || ''} ${pay.partyName || ''}`.toLowerCase();
  if (/\b(travel|airline|ticket|visa|hotel|umrah)\b/.test(txt)) return 'Travel Agency';
  if (/\b(printing|press|flex|offset|graphic)\b/.test(txt)) return 'Printing Press';
  if (/\b(restaurant|kitchen|dining|kot)\b/.test(txt)) return 'Restaurant';
  if (/\b(pizza|rider)\b/.test(txt)) return 'Pizza Shop';
  if (/\b(pharmacy|medicine|medical|pharma)\b/.test(txt)) return 'Pharmacy';
  return 'Product Sale';
}

export function computePharmacyStockValuation(biz: BusinessProfile): {
  costValue: number;
  retailValue: number;
  totalUnits: number;
} {
  const medMap = new Map((biz.pharmacyMedicines || []).map((m) => [m.id, m]));
  let costValue = 0;
  let retailValue = 0;
  let totalUnits = 0;
  for (const bt of biz.pharmacyBatches || []) {
    if (bt.stockUnits <= 0) continue;
    const med = medMap.get(bt.medicineId);
    const upp = Math.max(1, med?.unitsPerPack || 1);
    const costPerUnit = (Number(bt.purchasePricePerPack) || 0) / upp;
    const salePerUnit = (Number(bt.salePricePerPack) || 0) / upp;
    costValue += bt.stockUnits * costPerUnit;
    retailValue += bt.stockUnits * salePerUnit;
    totalUnits += bt.stockUnits;
  }
  return { costValue, retailValue, totalUnits };
}

export function getRestaurantKitchenItemIds(biz: BusinessProfile): Set<string> {
  const ids = new Set<string>();
  for (const it of biz.items) {
    if (
      (/kitchen|restaurant/i.test(it.location || '') && !/pizza/i.test(it.location || ''))
    ) {
      ids.add(it.id);
    }
  }
  for (const m of biz.restaurantMenu || []) {
    if (m.linkedItemId) ids.add(m.linkedItemId);
    for (const ing of m.ingredients || []) {
      if (ing.itemId) ids.add(ing.itemId);
    }
  }
  for (const inv of biz.invoices) {
    if (inv.status === 'Cancelled') continue;
    if (
      inv.type === 'purchase' &&
      inv.businessUnit !== 'Pizza Shop' &&
      (inv.businessUnit === 'Restaurant' || /^Restaurant\b/i.test(inv.notes || ''))
    ) {
      for (const ln of inv.lines) {
        if (ln.itemId) ids.add(ln.itemId);
      }
    }
    if (inv.type === 'sale' && inv.ingredientDeductions?.length) {
      for (const ded of inv.ingredientDeductions) {
        if (ded.itemId) ids.add(ded.itemId);
      }
    }
  }
  return ids;
}

export function computeRestaurantKitchenStockValuation(biz: BusinessProfile): {
  costValue: number;
  itemCount: number;
  lowStockCount: number;
} {
  const kitchenIds = getRestaurantKitchenItemIds(biz);
  let costValue = 0;
  let itemCount = 0;
  let lowStockCount = 0;
  for (const it of biz.items) {
    if (!kitchenIds.has(it.id)) continue;
    itemCount += 1;
    const stock = Number(it.stock) || 0;
    const buy = Number(it.buyPrice) || 0;
    if (stock > 0 && buy > 0) {
      costValue += stock * buy;
    }
    if (it.minStock > 0 && stock <= it.minStock) {
      lowStockCount += 1;
    }
  }
  return { costValue, itemCount, lowStockCount };
}

export function computeInvoiceCost(
  inv: InvoiceRecord,
  itemById: Map<string, ItemRecord>,
  biz?: BusinessProfile
): { cost: number; incomplete: boolean } {
  if (biz) {
    const src = getInvoiceBusinessSource(inv, biz);
    if (src === 'Travel Agency') {
      const tb = biz.travelBookings?.find((t) => t.linkedInvoiceId === inv.id);
      if (tb) {
        const c = Number(tb.costAmount) || 0;
        return { cost: Math.max(0, c), incomplete: c <= 0 };
      }
      if (inv.travelBooking) {
        const b = inv.travelBooking;
        const matchedPortalTxn = (biz.travelPortalTxns || []).find(
          (pt) =>
            (pt.kind === 'ticket_issue' || pt.kind === 'ticket_change') &&
            ((b.pnrCode && pt.pnrCode === b.pnrCode) ||
              (b.ticketNumber && pt.ticketNumber === b.ticketNumber))
        );
        const c = matchedPortalTxn
          ? Number(matchedPortalTxn.netCostAfterCommission ?? matchedPortalTxn.amount ?? 0) || 0
          : 0;
        return { cost: Math.max(0, c), incomplete: c <= 0 };
      }
    }
    if (src === 'Restaurant') {
      const ord = biz.restaurantOrders?.find((o) => o.linkedInvoiceId === inv.id);
      if (ord && ord.items.length > 0) {
        const menuMap = new Map((biz.restaurantMenu || []).map((m) => [m.id, m]));
        let c = 0;
        let inc = false;
        for (const it of ord.items) {
          const menuRec = menuMap.get(it.menuItemId);
          const recipeCost = (menuRec?.ingredients || []).reduce(
            (rs, ing) => rs + (Number(itemById.get(ing.itemId)?.buyPrice) || 0) * (Number(ing.qtyPerDish) || 0),
            0
          );
          const linkedCost = menuRec?.linkedItemId
            ? Number(itemById.get(menuRec.linkedItemId)?.buyPrice) || 0
            : 0;
          const unitCost =
            Number(it.costPrice) || Number(menuRec?.costPrice) || recipeCost || linkedCost || 0;
          if (unitCost <= 0) inc = true;
          c += unitCost * (Number(it.qty) || 0);
        }
        return { cost: c, incomplete: inc };
      }
      if (inv.ingredientDeductions?.length) {
        let c = 0;
        let inc = false;
        for (const ded of inv.ingredientDeductions) {
          const buy = Number(itemById.get(ded.itemId)?.buyPrice) || 0;
          if (buy <= 0) inc = true;
          c += buy * (Number(ded.qty) || 0);
        }
        return { cost: c, incomplete: inc };
      }
    }
    if (src === 'Pizza Shop') {
      const ord = biz.pizzaOrders?.find((o) => o.linkedInvoiceId === inv.id);
      if (ord && ord.items.length > 0) {
        const menuMap = new Map((biz.pizzaMenu || []).map((m) => [m.id, m]));
        let c = 0;
        let inc = false;
        for (const it of ord.items) {
          const unitCost = Number(it.costPrice ?? menuMap.get(it.menuItemId)?.costPrice ?? 0) || 0;
          if (unitCost <= 0) inc = true;
          c += unitCost * (Number(it.qty) || 0);
        }
        return { cost: c, incomplete: inc };
      }
    }
    if (src === 'Pharmacy') {
      const ps = biz.pharmacySales?.find((s) => s.linkedInvoiceId === inv.id);
      if (ps && ps.lines.length > 0) {
        let c = 0;
        let inc = false;
        for (const ln of ps.lines) {
          const unitCost = Number(ln.costPerUnit) || 0;
          if (unitCost <= 0) inc = true;
          c += unitCost * (Number(ln.unitsDeducted) || 0);
        }
        return { cost: c, incomplete: inc };
      }
    }
    if (src === 'Printing Press') {
      const job = biz.printingJobs?.find((j) => j.linkedInvoiceId === inv.id);
      if (job) {
        const c = Number(job.materialCost) || 0;
        return { cost: Math.max(0, c), incomplete: c <= 0 };
      }
    }
  }

  let cost = 0;
  let incomplete = false;
  for (const line of inv.lines) {
    const it = itemById.get(line.itemId);
    const buy = it ? Number(it.buyPrice) || 0 : 0;
    if (!it || buy <= 0) {
      incomplete = true;
    }
    cost += buy * (Number(line.qty) || 0);
  }
  return { cost, incomplete };
}

export function getFirmDisplayName(
  firms: FirmRecord[],
  firmId?: string,
  firmName?: string
): string {
  if (firmName) return firmName;
  if (firmId) return firms.find((f) => f.id === firmId)?.name || firms[0]?.name || '-';
  return firms.find((f) => f.isDefault)?.name || firms[0]?.name || '-';
}

export const ReportHeaderBar: React.FC<{
  title: string;
  badge?: string;
  onPrint?: () => void;
  onExportXLSX?: () => void;
  onExportPDF?: () => void;
  extraRight?: React.ReactNode;
}> = ({ title, badge, onPrint, onExportXLSX, onExportPDF, extraRight }) => (
  <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
    <div className="flex items-center gap-2.5">
      <h2 className="text-base font-bold text-slate-900">{title}</h2>
      {badge && (
        <span className="px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 rounded">
          {badge}
        </span>
      )}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {extraRight}
      <button
        type="button"
        onClick={onPrint || (() => window.print())}
        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
      >
        <Printer className="w-3.5 h-3.5" />
        <span>Print</span>
      </button>
      {onExportXLSX && (
        <button
          type="button"
          onClick={onExportXLSX}
          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
          <span>Export XLSX</span>
        </button>
      )}
      <button
        type="button"
        onClick={onExportPDF || (() => window.print())}
        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-indigo-600" />
        <span>Export PDF</span>
      </button>
    </div>
  </div>
);

export const ReportFilterShell: React.FC<{
  firms: FirmRecord[];
  firmFilter: string;
  onFirmChange: (val: string) => void;
  godowns: string[];
  godownFilter: string;
  onGodownChange: (val: string) => void;
  businessUnitFilter?: 'all' | BusinessModuleSource;
  onBusinessUnitChange?: (val: 'all' | BusinessModuleSource) => void;
  showDateControls?: boolean;
  datePreset?: DatePreset;
  onDatePresetChange?: (val: DatePreset) => void;
  startDate?: string;
  endDate?: string;
  onStartDateChange?: (val: string) => void;
  onEndDateChange?: (val: string) => void;
  extraFilters?: React.ReactNode;
}> = ({
  firms,
  firmFilter,
  onFirmChange,
  godowns,
  godownFilter,
  onGodownChange,
  businessUnitFilter,
  onBusinessUnitChange,
  showDateControls = true,
  datePreset = 'month',
  onDatePresetChange,
  startDate = '',
  endDate = '',
  onStartDateChange,
  onEndDateChange,
  extraFilters,
}) => (
  <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-2.5 text-xs">
    <Filter className="w-4 h-4 text-slate-400 shrink-0" />

    {onBusinessUnitChange && (
      <select
        value={businessUnitFilter ?? 'all'}
        onChange={(e) => onBusinessUnitChange(e.target.value as 'all' | BusinessModuleSource)}
        className="px-3 py-1.5 bg-indigo-50/70 border border-indigo-200 rounded-lg text-xs font-bold text-indigo-900 cursor-pointer max-w-[190px]"
        title="Filter by Business Unit"
      >
        <option value="all">All Business</option>
        {BUSINESS_MODULE_SOURCES.map((src) => (
          <option key={src} value={src}>
            {src}
          </option>
        ))}
      </select>
    )}

    {showDateControls && onDatePresetChange && (
      <select
        value={datePreset}
        onChange={(e) => onDatePresetChange(e.target.value as DatePreset)}
        className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
      >
        <option value="all">All Time</option>
        <option value="month">This Month</option>
        <option value="30d">Last 30 Days</option>
        <option value="7d">Last 7 Days</option>
        <option value="today">Today</option>
        <option value="custom">Custom</option>
      </select>
    )}

    {showDateControls && onStartDateChange && onEndDateChange && (
      <div className="flex items-center gap-1.5">
        <input
          type="date"
          value={startDate}
          onChange={(e) => onStartDateChange(e.target.value)}
          className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono-num"
        />
        <span className="text-slate-400">To</span>
        <input
          type="date"
          value={endDate}
          onChange={(e) => onEndDateChange(e.target.value)}
          className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono-num"
        />
      </div>
    )}

    <select
      value={firmFilter}
      onChange={(e) => onFirmChange(e.target.value)}
      className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer max-w-[210px]"
      title="Filter by Firm"
    >
      {firms.length !== 1 && <option value="all">All Firms</option>}
      {firms.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
    </select>

    <select
      value={godownFilter}
      onChange={(e) => onGodownChange(e.target.value)}
      className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer max-w-[180px]"
      title="Filter by Godown"
    >
      {godowns.length !== 1 && <option value="all">All Godowns</option>}
      {godowns.map((g) => (
        <option key={g} value={g}>
          {g}
        </option>
      ))}
    </select>

    {extraFilters}
  </div>
);

export const KpiTile: React.FC<{
  label: string;
  value: string | number;
  tone?: 'slate' | 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo';
  sub?: string;
}> = ({ label, value, tone = 'slate', sub }) => {
  const toneCls =
    tone === 'blue'
      ? 'border-blue-200 bg-blue-50/40 text-blue-700'
      : tone === 'emerald'
        ? 'border-emerald-200 bg-emerald-50/40 text-emerald-700'
        : tone === 'amber'
          ? 'border-amber-200 bg-amber-50/40 text-amber-700'
          : tone === 'rose'
            ? 'border-rose-200 bg-rose-50/40 text-rose-700'
            : tone === 'indigo'
              ? 'border-indigo-200 bg-indigo-50/40 text-indigo-700'
              : 'border-slate-200 bg-slate-50/50 text-slate-900';

  return (
    <div className={`border rounded-xl px-3.5 py-2.5 ${toneCls}`}>
      <div className="text-[11px] font-medium text-slate-500 truncate">{label}</div>
      <div className="text-sm font-bold font-mono-num mt-0.5 truncate">{value}</div>
      {sub && <div className="text-[10px] text-slate-500 mt-0.5 truncate">{sub}</div>}
    </div>
  );
};

export interface SharedReportContext {
  biz: BusinessProfile;
  firms: FirmRecord[];
  firmFilter: string;
  setFirmFilter: (v: string) => void;
  godowns: string[];
  godownFilter: string;
  setGodownFilter: (v: string) => void;
  businessUnitFilter: 'all' | BusinessModuleSource;
  setBusinessUnitFilter: (v: 'all' | BusinessModuleSource) => void;
  matchesBusinessUnit: (src: BusinessModuleSource) => boolean;
  datePreset: DatePreset;
  onDatePresetChange: (v: DatePreset) => void;
  startDate: string;
  endDate: string;
  setStartDate: (v: string) => void;
  setEndDate: (v: string) => void;
  matchesGodown: (g?: string) => boolean;
  matchesDate: (d: string) => boolean;
  bankNames: Set<string>;
  onNavigateTab?: (tab: import('../../types').ReportTab) => void;
}

export interface ModulePerformanceRow {
  source: BusinessModuleSource;
  reportTab?: import('../../types').ReportTab;
  txnCount: number;
  billedSales: number;
  unbilledSales: number;
  totalRevenue: number;
  receivedAmount: number;
  directCost: number;
  grossProfit: number;
  marginPct: number;
}

export function computeAllModulesBreakdown(ctx: SharedReportContext): {
  rows: ModulePerformanceRow[];
  totalBilledSales: number;
  totalUnbilledSales: number;
  totalCombinedRevenue: number;
  totalDirectCost: number;
  totalGrossProfit: number;
  unbilledDirectCost: number;
} {
  const { biz, firms, firmFilter } = ctx;
  const itemMap = new Map(biz.items.map((it) => [it.id, it]));

  const map: Record<BusinessModuleSource, ModulePerformanceRow> = {
    'Product Sale': {
      source: 'Product Sale',
      reportTab: 'sales',
      txnCount: 0,
      billedSales: 0,
      unbilledSales: 0,
      totalRevenue: 0,
      receivedAmount: 0,
      directCost: 0,
      grossProfit: 0,
      marginPct: 0,
    },
    'Travel Agency': {
      source: 'Travel Agency',
      reportTab: 'travel_report',
      txnCount: 0,
      billedSales: 0,
      unbilledSales: 0,
      totalRevenue: 0,
      receivedAmount: 0,
      directCost: 0,
      grossProfit: 0,
      marginPct: 0,
    },
    'Printing Press': {
      source: 'Printing Press',
      reportTab: 'printing_report',
      txnCount: 0,
      billedSales: 0,
      unbilledSales: 0,
      totalRevenue: 0,
      receivedAmount: 0,
      directCost: 0,
      grossProfit: 0,
      marginPct: 0,
    },
    Restaurant: {
      source: 'Restaurant',
      reportTab: 'restaurant_report',
      txnCount: 0,
      billedSales: 0,
      unbilledSales: 0,
      totalRevenue: 0,
      receivedAmount: 0,
      directCost: 0,
      grossProfit: 0,
      marginPct: 0,
    },
    'Pizza Shop': {
      source: 'Pizza Shop',
      reportTab: 'pizza_report',
      txnCount: 0,
      billedSales: 0,
      unbilledSales: 0,
      totalRevenue: 0,
      receivedAmount: 0,
      directCost: 0,
      grossProfit: 0,
      marginPct: 0,
    },
    Pharmacy: {
      source: 'Pharmacy',
      reportTab: 'pharmacy_report',
      txnCount: 0,
      billedSales: 0,
      unbilledSales: 0,
      totalRevenue: 0,
      receivedAmount: 0,
      directCost: 0,
      grossProfit: 0,
      marginPct: 0,
    },
  };

  // 1. All billed sale invoices
  const billedTravelIds = new Set<string>();
  const billedRestOrderIds = new Set<string>();
  const billedPizzaOrderIds = new Set<string>();
  const billedPrintingJobIds = new Set<string>();

  for (const inv of biz.invoices) {
    if (inv.type !== 'sale' || inv.status === 'Cancelled') continue;
    if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
    if (!ctx.matchesGodown(inv.godown)) continue;
    if (!ctx.matchesDate(inv.date)) continue;

    const src = getInvoiceBusinessSource(inv, biz);
    const { cost } = computeInvoiceCost(inv, itemMap, biz);
    const rec = getInvoiceReceivedAmount(inv);
    const row = map[src];
    row.txnCount += 1;
    row.billedSales += inv.grandTotal;
    row.receivedAmount += rec;
    row.directCost += cost;

    if (src === 'Travel Agency') {
      const tb = biz.travelBookings?.find((t) => t.linkedInvoiceId === inv.id);
      if (tb) billedTravelIds.add(tb.id);
    } else if (src === 'Restaurant') {
      const ro = biz.restaurantOrders?.find((o) => o.linkedInvoiceId === inv.id);
      if (ro) billedRestOrderIds.add(ro.id);
    } else if (src === 'Pizza Shop') {
      const po = biz.pizzaOrders?.find((o) => o.linkedInvoiceId === inv.id);
      if (po) billedPizzaOrderIds.add(po.id);
    } else if (src === 'Printing Press') {
      const pj = biz.printingJobs?.find((j) => j.linkedInvoiceId === inv.id);
      if (pj) billedPrintingJobIds.add(pj.id);
    }
  }

  let unbilledDirectCost = 0;

  // 2. Unbilled Travel Agency Bookings
  for (const tb of biz.travelBookings || []) {
    if (tb.status === 'Cancelled') continue;
    if (tb.linkedInvoiceId || billedTravelIds.has(tb.id)) continue;
    if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
    if (!ctx.matchesDate(tb.date)) continue;
    const row = map['Travel Agency'];
    const cost = Number(tb.costAmount) || 0;
    row.txnCount += 1;
    row.unbilledSales += Number(tb.totalAmount) || 0;
    row.receivedAmount += Number(tb.paidAmount) || 0;
    row.directCost += cost;
    unbilledDirectCost += cost;
  }

  // 3. Unbilled Restaurant Orders (non-cancelled, non-billed with items)
  const restMenuMap = new Map((biz.restaurantMenu || []).map((m) => [m.id, m]));
  for (const ro of biz.restaurantOrders || []) {
    if (ro.status === 'cancelled' || ro.linkedInvoiceId || billedRestOrderIds.has(ro.id)) continue;
    if (!ctx.matchesDate(ro.date)) continue;
    if ((Number(ro.grandTotal) || 0) <= 0) continue;
    const row = map.Restaurant;
    const cost = ro.items.reduce(
      (s, it) =>
        s + (Number(it.costPrice ?? restMenuMap.get(it.menuItemId)?.costPrice ?? 0) || 0) * it.qty,
      0
    );
    row.txnCount += 1;
    row.unbilledSales += Number(ro.grandTotal) || 0;
    row.receivedAmount += Number(ro.paidAmount) || 0;
    row.directCost += cost;
    unbilledDirectCost += cost;
  }

  // 4. Unbilled Pizza Orders (non-cancelled, no invoice yet)
  const pizzaMenuMap = new Map((biz.pizzaMenu || []).map((m) => [m.id, m]));
  for (const po of biz.pizzaOrders || []) {
    if (po.stage === 'cancelled' || po.linkedInvoiceId || billedPizzaOrderIds.has(po.id)) continue;
    if (!ctx.matchesDate(po.date)) continue;
    if ((Number(po.grandTotal) || 0) <= 0) continue;
    const row = map['Pizza Shop'];
    const cost = po.items.reduce(
      (s, it) =>
        s + (Number(it.costPrice ?? pizzaMenuMap.get(it.menuItemId)?.costPrice ?? 0) || 0) * it.qty,
      0
    );
    row.txnCount += 1;
    row.unbilledSales += Number(po.grandTotal) || 0;
    row.receivedAmount += Number(po.paidAmount) || 0;
    row.directCost += cost;
    unbilledDirectCost += cost;
  }

  // 5. Unbilled Printing Jobs (non-cancelled, active/ready/delivered)
  for (const pj of biz.printingJobs || []) {
    if (pj.stage === 'cancelled' || pj.linkedInvoiceId || billedPrintingJobIds.has(pj.id)) continue;
    if (!ctx.matchesDate(pj.date)) continue;
    if ((Number(pj.grandTotal) || 0) <= 0) continue;
    const row = map['Printing Press'];
    const cost = Number(pj.materialCost) || 0;
    row.txnCount += 1;
    row.unbilledSales += Number(pj.grandTotal) || 0;
    row.receivedAmount += Number(pj.advancePaid) || 0;
    row.directCost += cost;
    unbilledDirectCost += cost;
  }

  const rows = Object.values(map).map((r) => {
    const totalRevenue = r.billedSales + r.unbilledSales;
    const grossProfit = totalRevenue - r.directCost;
    const marginPct = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
    return { ...r, totalRevenue, grossProfit, marginPct };
  });

  const totalBilledSales = rows.reduce((s, r) => s + r.billedSales, 0);
  const totalUnbilledSales = rows.reduce((s, r) => s + r.unbilledSales, 0);
  const totalCombinedRevenue = totalBilledSales + totalUnbilledSales;
  const totalDirectCost = rows.reduce((s, r) => s + r.directCost, 0);
  const totalGrossProfit = totalCombinedRevenue - totalDirectCost;

  return {
    rows,
    totalBilledSales,
    totalUnbilledSales,
    totalCombinedRevenue,
    totalDirectCost,
    totalGrossProfit,
    unbilledDirectCost,
  };
}

export { formatCurrency };
