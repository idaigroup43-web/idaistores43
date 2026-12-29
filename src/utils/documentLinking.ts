import { BusinessProfile, DocumentLinkEntry, PettyCashWallet, SalesDocKind } from '../types';

export function computeDocumentPaymentStatus(
  grandTotal: number,
  paidAmount: number,
  currentStatus?: string,
  convertibleOpen = false
): 'Paid' | 'Partial' | 'Unpaid' | 'Open' {
  const total = Math.max(0, Number(grandTotal) || 0);
  const paid = Math.max(0, Number(paidAmount) || 0);
  if (total > 0) {
    if (paid >= total - 0.01) return 'Paid';
    if (paid > 0.01) return 'Partial';
    return convertibleOpen ? 'Open' : 'Unpaid';
  }
  if (paid > 0.01) return 'Paid';
  if (currentStatus === 'Paid') return 'Paid';
  return convertibleOpen ? 'Open' : 'Unpaid';
}

export function getInvoiceEffectivePaid(inv: {
  paidAmount?: number;
  payMode?: string;
  grandTotal: number;
}): number {
  return typeof inv.paidAmount === 'number'
    ? inv.paidAmount
    : inv.payMode === 'cash'
      ? inv.grandTotal
      : 0;
}

export function getPettyCashSplitLabel(wallet: PettyCashWallet): string {
  return wallet.name.toLowerCase().includes('petty')
    ? wallet.name
    : `${wallet.name} (Petty Cash)`;
}

export function findPettyCashWalletByMethod(
  wallets: PettyCashWallet[] | undefined,
  method: string
): PettyCashWallet | undefined {
  if (!wallets || wallets.length === 0 || !method) return undefined;
  const m = method.trim().toLowerCase();
  if (!m || m === 'none' || m === 'cash' || m === 'cod' || m === 'card' || m === 'cheque') {
    return undefined;
  }
  return wallets.find((w) => {
    const wn = w.name.trim().toLowerCase();
    return (
      m === w.id.toLowerCase() ||
      m === wn ||
      m === `${wn} (petty cash)` ||
      m === `petty cash: ${wn}` ||
      m === `petty cash - ${wn}`
    );
  });
}

export type LinkFilterBucket =
  | 'all'
  | 'payment'
  | 'sale_invoice'
  | 'purchase_bill'
  | 'order'
  | 'return'
  | 'expense';

export interface LinkableCandidateRow {
  targetId: string;
  targetSource: 'payment' | 'invoice' | 'salesDoc' | 'expense';
  targetDocType: string;
  typeLabel: string;
  filterBucket: Exclude<LinkFilterBucket, 'all'>;
  date: string;
  refNo: string;
  amount: number;
  available: number;
}

export interface DocumentIdentityRef {
  id: string;
  source: 'invoice' | 'salesDoc' | 'expense';
  docKind: SalesDocKind;
  docNo: string;
  date: string;
}

const WALK_IN_NAMES = new Set([
  '',
  'cash sale',
  'cash purchase',
  'cash expense',
  'walk-in customer',
  'walk-in / cash sale',
  'walk-in / cash purchase',
  'walk-in / cash expense',
]);

export function doesRecordMatchParty(
  recPartyId: string | undefined,
  recPartyName: string | undefined,
  partyId: string,
  partyName: string
): boolean {
  const pid = (partyId || '').trim();
  const rpid = (recPartyId || '').trim();
  if (pid && rpid && pid === rpid) return true;

  const pName = (partyName || '').trim().toLowerCase();
  const rName = (recPartyName || '').trim().toLowerCase();
  if (WALK_IN_NAMES.has(pName) || WALK_IN_NAMES.has(rName)) return false;
  return pName === rName;
}

export function getDocSourceForKind(docKind: SalesDocKind): 'invoice' | 'salesDoc' | 'expense' {
  if (docKind === 'expense') return 'expense';
  if (docKind === 'sale_invoice' || docKind === 'purchase_bill') return 'invoice';
  return 'salesDoc';
}

export function getInitialDocumentLinks(
  biz: BusinessProfile,
  docId: string | undefined,
  savedLinks?: DocumentLinkEntry[]
): DocumentLinkEntry[] {
  const base = (savedLinks || []).map((l) => ({ ...l }));
  if (!docId) return base;

  const seenKeys = new Set(base.map((l) => `${l.targetSource}:${l.targetId}`));
  for (const pay of biz.payments || []) {
    if (pay.deliveryCompanyId) continue;
    const hit = (pay.linkedTxns || []).find((lt) => lt.txnId === docId && lt.amount > 0);
    if (hit && !seenKeys.has(`payment:${pay.id}`)) {
      seenKeys.add(`payment:${pay.id}`);
      base.push({
        targetId: pay.id,
        targetSource: 'payment',
        targetDocType: pay.type === 'Received' ? 'payment_in' : 'payment_out',
        refNo: pay.receiptNo || `PAY-${pay.id.slice(-4).toUpperCase()}`,
        date: pay.date,
        amount: Number(hit.amount),
      });
    }
  }
  return base;
}

function getSalesDocTypeLabel(docType: Exclude<SalesDocKind, 'sale_invoice'>): string {
  switch (docType) {
    case 'purchase_bill':
      return 'Purchase Bill';
    case 'purchase_order':
      return 'Purchase Order';
    case 'purchase_return':
      return 'Purchase Return';
    case 'sale_order':
      return 'Sale Order';
    case 'sale_return':
      return 'Sale Return';
    case 'sale_quotation':
      return 'Sale Quotation';
    case 'proforma_invoice':
      return 'Proforma Invoice';
    case 'delivery_challan':
      return 'Delivery Challan';
    case 'job_work_out':
      return 'Job Work Out';
    default:
      return docType;
  }
}

/**
 * Determines which Payments, Invoices, Returns, Orders, and Expenses for the same party
 * can be linked to settle/offset the active document.
 */
export function buildLinkableCandidates(params: {
  biz: BusinessProfile;
  currentDocId?: string;
  currentDocKind: SalesDocKind;
  partyId: string;
  partyName: string;
  persistedLinks: DocumentLinkEntry[];
}): LinkableCandidateRow[] {
  const { biz, currentDocId, currentDocKind, partyId, partyName, persistedLinks } = params;
  if (!partyId && (!partyName || WALK_IN_NAMES.has(partyName.trim().toLowerCase()))) {
    return [];
  }

  // Amounts that were already saved onto the current document before this modal opened
  const prevAmountMap = new Map<string, number>();
  persistedLinks.forEach((l) => {
    const key = `${l.targetSource}:${l.targetId}`;
    prevAmountMap.set(key, (prevAmountMap.get(key) || 0) + (Number(l.amount) || 0));
  });

  const rows: LinkableCandidateRow[] = [];

  const isSaleSide =
    currentDocKind === 'sale_invoice' ||
    currentDocKind === 'sale_order' ||
    currentDocKind === 'sale_quotation' ||
    currentDocKind === 'proforma_invoice' ||
    currentDocKind === 'delivery_challan' ||
    currentDocKind === 'job_work_out';

  const isPurchaseSide =
    currentDocKind === 'purchase_bill' ||
    currentDocKind === 'purchase_order' ||
    currentDocKind === 'expense';

  const isSaleReturn = currentDocKind === 'sale_return';
  const isPurchaseReturn = currentDocKind === 'purchase_return';

  // 1. Advance Payments (Payment In / Payment Out)
  for (const pay of biz.payments || []) {
    if (pay.deliveryCompanyId) continue;
    if (!doesRecordMatchParty(pay.partyId, pay.partyName, partyId, partyName)) continue;

    const allowPay =
      (pay.type === 'Received' && (isSaleSide || isPurchaseReturn)) ||
      (pay.type === 'Paid' && (isPurchaseSide || isSaleReturn));
    if (!allowPay) continue;

    const usedElsewhere = (pay.linkedTxns || [])
      .filter((lt) => !currentDocId || lt.txnId !== currentDocId)
      .reduce((s, lt) => s + (Number(lt.amount) || 0), 0);

    const available = Math.max(0, Number((pay.amount - usedElsewhere).toFixed(3)));
    const prevLinked = prevAmountMap.get(`payment:${pay.id}`) || 0;
    if (available > 0.005 || prevLinked > 0.005) {
      rows.push({
        targetId: pay.id,
        targetSource: 'payment',
        targetDocType: pay.type === 'Received' ? 'payment_in' : 'payment_out',
        typeLabel: pay.type === 'Received' ? 'Payment In' : 'Payment Out',
        filterBucket: 'payment',
        date: pay.date,
        refNo: pay.receiptNo || `PAY-${pay.id.slice(-4).toUpperCase()}`,
        amount: pay.amount,
        available: Math.max(available, prevLinked),
      });
    }
  }

  // 2. Invoices (Sale Invoice / Purchase Bill)
  for (const inv of biz.invoices || []) {
    if (inv.id === currentDocId || inv.status === 'Cancelled') continue;
    if (!doesRecordMatchParty(inv.partyId, inv.partyName, partyId, partyName)) continue;

    const allowInv =
      (inv.type === 'purchase' && (isSaleSide || isPurchaseReturn)) ||
      (inv.type === 'sale' && (isPurchaseSide || isSaleReturn));
    if (!allowInv) continue;

    const basePaid =
      inv.paidAmount !== undefined
        ? inv.paidAmount
        : inv.payMode === 'cash'
          ? inv.grandTotal
          : 0;
    const prevLinked = prevAmountMap.get(`invoice:${inv.id}`) || 0;
    const paidExcludingCurrent = Math.max(0, basePaid - prevLinked);
    const available = Math.max(0, Number((inv.grandTotal - paidExcludingCurrent).toFixed(3)));

    if (available > 0.005 || prevLinked > 0.005) {
      rows.push({
        targetId: inv.id,
        targetSource: 'invoice',
        targetDocType: inv.type === 'purchase' ? 'purchase_bill' : 'sale_invoice',
        typeLabel: inv.type === 'purchase' ? 'Purchase Bill' : 'Sale Invoice',
        filterBucket: inv.type === 'purchase' ? 'purchase_bill' : 'sale_invoice',
        date: inv.date,
        refNo: inv.invNo,
        amount: inv.grandTotal,
        available,
      });
    }
  }

  // 3. SalesDocs (Returns + Opposite Orders)
  for (const sd of biz.salesDocs || []) {
    if (sd.id === currentDocId || sd.status === 'Cancelled' || sd.status === 'Converted') continue;
    if (!doesRecordMatchParty(sd.partyId, sd.partyName, partyId, partyName)) continue;

    const allowSd =
      (sd.docType === 'sale_return' && isSaleSide) ||
      (sd.docType === 'purchase_return' && isPurchaseSide) ||
      (sd.docType === 'purchase_order' && (isSaleSide || isPurchaseReturn)) ||
      (sd.docType === 'sale_order' && (isPurchaseSide || isSaleReturn));
    if (!allowSd) continue;

    const prevLinked = prevAmountMap.get(`salesDoc:${sd.id}`) || 0;
    const paidExcludingCurrent = Math.max(0, (sd.paidAmount || 0) - prevLinked);
    const available = Math.max(0, Number((sd.grandTotal - paidExcludingCurrent).toFixed(3)));

    if (available > 0.005 || prevLinked > 0.005) {
      const bucket: Exclude<LinkFilterBucket, 'all'> =
        sd.docType === 'sale_return' || sd.docType === 'purchase_return' ? 'return' : 'order';
      rows.push({
        targetId: sd.id,
        targetSource: 'salesDoc',
        targetDocType: sd.docType,
        typeLabel: getSalesDocTypeLabel(sd.docType),
        filterBucket: bucket,
        date: sd.date,
        refNo: sd.docNo,
        amount: sd.grandTotal,
        available,
      });
    }
  }

  // 4. Party-linked credit Expenses (counter-party offset when selling to a supplier-type expense party)
  for (const exp of biz.expenses || []) {
    if (exp.id === currentDocId) continue;
    if (!doesRecordMatchParty(exp.partyId, exp.partyName, partyId, partyName)) continue;
    if (!(isSaleSide || isPurchaseReturn)) continue;

    const basePaid =
      exp.paidAmount !== undefined
        ? exp.paidAmount
        : exp.payMode === 'credit'
          ? 0
          : exp.amount;
    const prevLinked = prevAmountMap.get(`expense:${exp.id}`) || 0;
    const paidExcludingCurrent = Math.max(0, basePaid - prevLinked);
    const available = Math.max(0, Number((exp.amount - paidExcludingCurrent).toFixed(3)));

    if (available > 0.005 || prevLinked > 0.005) {
      rows.push({
        targetId: exp.id,
        targetSource: 'expense',
        targetDocType: 'expense',
        typeLabel: 'Expense',
        filterBucket: 'expense',
        date: exp.date,
        refNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
        amount: exp.amount,
        available,
      });
    }
  }

  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo));
}

/**
 * Reconciles changes between previous and next linked adjustments on a saved document,
 * atomically updating counterpart PaymentRecord.linkedTxns and counterpart Invoices/SalesDocs/Expenses.
 */
export function reconcileDocumentLinks(
  biz: BusinessProfile,
  currentDoc: DocumentIdentityRef,
  prevLinks: DocumentLinkEntry[],
  nextLinks: DocumentLinkEntry[]
): BusinessProfile {
  const prevByKey = new Map<string, DocumentLinkEntry>();
  prevLinks.forEach((l) => prevByKey.set(`${l.targetSource}:${l.targetId}`, l));

  const nextByKey = new Map<string, DocumentLinkEntry>();
  nextLinks.forEach((l) => {
    if ((Number(l.amount) || 0) > 0) {
      nextByKey.set(`${l.targetSource}:${l.targetId}`, l);
    }
  });

  const allKeys = new Set<string>([...prevByKey.keys(), ...nextByKey.keys()]);
  if (allKeys.size === 0) return biz;

  const paymentTargetDeltas = new Map<string, { nextAmt: number }>();
  const invoiceTargetDeltas = new Map<string, { delta: number; nextAmt: number }>();
  const salesDocTargetDeltas = new Map<string, { delta: number; nextAmt: number }>();
  const expenseTargetDeltas = new Map<string, { delta: number; nextAmt: number }>();

  allKeys.forEach((key) => {
    const prevEntry = prevByKey.get(key);
    const nextEntry = nextByKey.get(key);
    const prevAmt = Number(prevEntry?.amount) || 0;
    const nextAmt = Number(nextEntry?.amount) || 0;
    const delta = Number((nextAmt - prevAmt).toFixed(3));
    const source = (nextEntry || prevEntry)!.targetSource;
    const targetId = (nextEntry || prevEntry)!.targetId;

    if (source === 'payment') {
      paymentTargetDeltas.set(targetId, { nextAmt });
    } else if (source === 'invoice') {
      if (Math.abs(delta) > 0.0001 || (prevAmt > 0 && nextAmt === 0)) {
        invoiceTargetDeltas.set(targetId, { delta, nextAmt });
      }
    } else if (source === 'salesDoc') {
      if (Math.abs(delta) > 0.0001 || (prevAmt > 0 && nextAmt === 0)) {
        salesDocTargetDeltas.set(targetId, { delta, nextAmt });
      }
    } else if (source === 'expense') {
      if (Math.abs(delta) > 0.0001 || (prevAmt > 0 && nextAmt === 0)) {
        expenseTargetDeltas.set(targetId, { delta, nextAmt });
      }
    }
  });

  const updatedPayments =
    paymentTargetDeltas.size > 0
      ? (biz.payments || []).map((pay) => {
          const info = paymentTargetDeltas.get(pay.id);
          if (!info) return pay;
          const remaining = (pay.linkedTxns || []).filter((lt) => lt.txnId !== currentDoc.id);
          if (info.nextAmt > 0.005) {
            remaining.push({
              txnId: currentDoc.id,
              source: currentDoc.source,
              docType: currentDoc.docKind,
              refNo: currentDoc.docNo,
              amount: Number(info.nextAmt.toFixed(3)),
            });
          }
          return {
            ...pay,
            linkedTxns: remaining.length > 0 ? remaining : undefined,
          };
        })
      : biz.payments;

  const mergeSymLink = (
    existing: DocumentLinkEntry[] | undefined,
    nextAmt: number
  ): DocumentLinkEntry[] | undefined => {
    const filtered = (existing || []).filter((e) => e.targetId !== currentDoc.id);
    if (nextAmt > 0.005) {
      filtered.push({
        targetId: currentDoc.id,
        targetSource: currentDoc.source,
        targetDocType: currentDoc.docKind,
        refNo: currentDoc.docNo,
        date: currentDoc.date,
        amount: Number(nextAmt.toFixed(3)),
      });
    }
    return filtered.length > 0 ? filtered : undefined;
  };

  const updatedInvoices =
    invoiceTargetDeltas.size > 0
      ? (biz.invoices || []).map((inv) => {
          const info = invoiceTargetDeltas.get(inv.id);
          if (!info) return inv;
          const basePaid =
            inv.paidAmount !== undefined
              ? inv.paidAmount
              : inv.payMode === 'cash'
                ? inv.grandTotal
                : 0;
          const nextPaid = Math.max(
            0,
            Math.min(inv.grandTotal, Number((basePaid + info.delta).toFixed(3)))
          );
          const nextStatus: 'Paid' | 'Partial' | 'Unpaid' | 'Cancelled' =
            inv.status === 'Cancelled'
              ? 'Cancelled'
              : computeDocumentPaymentStatus(inv.grandTotal, nextPaid, inv.status, false) as
                  | 'Paid'
                  | 'Partial'
                  | 'Unpaid';
          return {
            ...inv,
            paidAmount: Number(nextPaid.toFixed(2)),
            status: nextStatus,
            linkedAdjustments: mergeSymLink(inv.linkedAdjustments, info.nextAmt),
          };
        })
      : biz.invoices;

  const updatedSalesDocs =
    salesDocTargetDeltas.size > 0
      ? (biz.salesDocs || []).map((sd) => {
          const info = salesDocTargetDeltas.get(sd.id);
          if (!info) return sd;
          const nextPaid = Math.max(
            0,
            Math.min(sd.grandTotal, Number(((sd.paidAmount || 0) + info.delta).toFixed(3)))
          );
          const isOrderLike =
            sd.docType !== 'sale_return' && sd.docType !== 'purchase_return';
          const nextStatus: 'Paid' | 'Partial' | 'Unpaid' | 'Open' | 'Converted' | 'Cancelled' =
            sd.status === 'Cancelled' || sd.status === 'Converted'
              ? sd.status
              : computeDocumentPaymentStatus(sd.grandTotal, nextPaid, sd.status, isOrderLike);
          return {
            ...sd,
            paidAmount: Number(nextPaid.toFixed(2)),
            status: nextStatus,
            linkedAdjustments: mergeSymLink(sd.linkedAdjustments, info.nextAmt),
          };
        })
      : biz.salesDocs;

  const updatedExpenses =
    expenseTargetDeltas.size > 0
      ? (biz.expenses || []).map((exp) => {
          const info = expenseTargetDeltas.get(exp.id);
          if (!info) return exp;
          const basePaid =
            exp.paidAmount !== undefined
              ? exp.paidAmount
              : exp.payMode === 'credit'
                ? 0
                : exp.amount;
          const nextPaid = Math.max(
            0,
            Math.min(exp.amount, Number((basePaid + info.delta).toFixed(3)))
          );
          return {
            ...exp,
            paidAmount: Number(nextPaid.toFixed(2)),
            status: computeDocumentPaymentStatus(exp.amount, nextPaid, exp.status, false) as
              | 'Paid'
              | 'Partial'
              | 'Unpaid',
            linkedAdjustments: mergeSymLink(exp.linkedAdjustments, info.nextAmt),
          };
        })
      : biz.expenses;

  return {
    ...biz,
    payments: updatedPayments,
    invoices: updatedInvoices,
    salesDocs: updatedSalesDocs,
    expenses: updatedExpenses,
  };
}

/**
 * Cleanly reverses all counterpart links when a document is deleted or cancelled.
 */
export function reverseDocumentLinksOnDelete(
  biz: BusinessProfile,
  currentDoc: DocumentIdentityRef,
  links: DocumentLinkEntry[] | undefined
): BusinessProfile {
  if (!links || links.length === 0) return biz;
  return reconcileDocumentLinks(biz, currentDoc, links, []);
}
