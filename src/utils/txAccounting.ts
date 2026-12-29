import {
  BusinessProfile,
  DocumentLinkEntry,
  ExpenseRecord,
  InvoiceRecord,
  LoyaltyTransaction,
  PaymentRecord,
  PettyCashTransaction,
  SalesDocumentRecord,
} from '../types';
import {
  computeDocumentPaymentStatus,
  findPettyCashWalletByMethod,
  reconcileDocumentLinks,
  reverseDocumentLinksOnDelete,
} from './documentLinking';

export function isInvoiceCod(
  inv: Pick<InvoiceRecord, 'deliveryPaymentMode' | 'paymentSplits'>
): boolean {
  return (
    inv.deliveryPaymentMode === 'COD' ||
    (inv.paymentSplits || []).some((sp) => (sp.method || '').trim().toLowerCase() === 'cod')
  );
}

export function isInvoiceCodDelivered(
  inv: Pick<InvoiceRecord, 'type' | 'status' | 'deliveryPaymentMode' | 'paymentSplits' | 'deliveryStatus'>
): boolean {
  return inv.type === 'sale' && inv.status !== 'Cancelled' && isInvoiceCod(inv) && inv.deliveryStatus === 'delivered';
}

export function getInvoiceDirectPaid(inv: InvoiceRecord): number {
  const linkedSettled = (inv.linkedAdjustments || []).reduce(
    (s, l) => s + (Number(l.amount) || 0),
    0
  );
  const effectivePaid =
    typeof inv.paidAmount === 'number'
      ? inv.paidAmount
      : inv.payMode === 'cash'
        ? inv.grandTotal
        : 0;
  return Math.max(0, effectivePaid - linkedSettled);
}

export function getInvoiceLedgerDue(inv: InvoiceRecord): number {
  if (inv.status === 'Cancelled') return 0;
  if (
    inv.type === 'sale' &&
    isInvoiceCod(inv) &&
    (inv.deliveryStatus === 'delivered' || inv.deliveryStatus === 'returned')
  ) {
    return 0;
  }
  return Math.max(0, inv.grandTotal - getInvoiceDirectPaid(inv));
}

export function getExpenseDirectPaid(exp: ExpenseRecord): number {
  const linkedSettled = (exp.linkedAdjustments || []).reduce(
    (s, l) => s + (Number(l.amount) || 0),
    0
  );
  const effectivePaid =
    typeof exp.paidAmount === 'number'
      ? exp.paidAmount
      : exp.payMode === 'credit'
        ? 0
        : exp.amount;
  return Math.max(0, effectivePaid - linkedSettled);
}

export function getExpenseLedgerDue(exp: ExpenseRecord): number {
  return Math.max(0, exp.amount - getExpenseDirectPaid(exp));
}

function getSalesDocLedgerDue(doc: SalesDocumentRecord): number {
  if (doc.status === 'Cancelled') return 0;
  const linkedSettled = (doc.linkedAdjustments || []).reduce(
    (s, l) => s + (Number(l.amount) || 0),
    0
  );
  const directPaid = Math.max(0, (doc.paidAmount || 0) - linkedSettled);
  return Math.max(0, doc.grandTotal - directPaid);
}

function applyInvoiceStockEffect(
  items: BusinessProfile['items'],
  inv: InvoiceRecord,
  sign: 1 | -1
): BusinessProfile['items'] {
  if (inv.status === 'Cancelled') return items;
  const targetGodown = inv.godown?.trim();
  const dir = inv.type === 'sale' ? -1 : 1;
  const isRestPurchase =
    inv.type === 'purchase' &&
    (inv.businessUnit === 'Restaurant' ||
      inv.businessUnit === 'Pizza Shop' ||
      /restaurant|kitchen|pizza/i.test(inv.notes || '') ||
      /kitchen|pizza/i.test(inv.godown || ''));

  return items.map((item) => {
    if (item.type === 'service') return item;
    const directMatchedLines = inv.lines.filter((l) => l.itemId === item.id);
    const directQty = directMatchedLines.reduce((sum, l) => sum + l.qty, 0);
    const recipeQty = (inv.ingredientDeductions || [])
      .filter((d) => d.itemId === item.id)
      .reduce((sum, d) => sum + (Number(d.qty) || 0), 0);
    const matchedQty = directQty + recipeQty;
    if (matchedQty === 0) return item;
    const stockChange = sign * dir * matchedQty;
    const nextStock = Number((item.stock + stockChange).toFixed(4));
    let nextGodownStock = item.godownStock;
    if (item.godownStock && Object.keys(item.godownStock).length > 0) {
      const gKey = targetGodown || item.location?.trim() || 'Main Godown';
      const prevQty = item.godownStock[gKey] ?? 0;
      nextGodownStock = {
        ...item.godownStock,
        [gKey]: Number((prevQty + stockChange).toFixed(4)),
      };
    }
    const latestPurchaseRate =
      isRestPurchase && sign === 1 && directMatchedLines.length > 0
        ? Number(directMatchedLines[directMatchedLines.length - 1].price) || 0
        : 0;
    return {
      ...item,
      stock: nextStock,
      storeInStock: nextStock > 0,
      storeInStockManual: false,
      ...(latestPurchaseRate > 0 ? { buyPrice: latestPurchaseRate } : {}),
      ...(nextGodownStock ? { godownStock: nextGodownStock } : {}),
    };
  });
}

function applyInvoicePartyEffect(
  parties: BusinessProfile['parties'],
  inv: InvoiceRecord,
  sign: 1 | -1
): BusinessProfile['parties'] {
  const ledgerDue = getInvoiceLedgerDue(inv);
  if (!inv.partyId || ledgerDue <= 0.005) return parties;
  return parties.map((p) => {
    if (p.id !== inv.partyId) return p;
    const baseDelta =
      inv.type === 'sale'
        ? p.type === 'supplier'
          ? -ledgerDue
          : ledgerDue
        : p.type === 'supplier'
          ? ledgerDue
          : -ledgerDue;
    return { ...p, balance: Number((p.balance + sign * baseDelta).toFixed(2)) };
  });
}

function applyBankSplitsEffect(
  banks: BusinessProfile['banks'],
  splits: InvoiceRecord['paymentSplits'],
  direction: 1 | -1, // 1 = inflow, -1 = outflow
  sign: 1 | -1
): BusinessProfile['banks'] {
  if (!splits || splits.length === 0) return banks;
  return banks.map((bk) => {
    const bankAmt = splits
      .filter((sp) => {
        const m = (sp.method || '').trim().toLowerCase();
        if (!m || m === 'none' || m === 'cash' || m === 'cod') return false;
        return sp.method === bk.name || sp.method === bk.id;
      })
      .reduce((sum, sp) => sum + (Number(sp.amount) || 0), 0);
    if (bankAmt <= 0.0001) return bk;
    return { ...bk, balance: Number((bk.balance + sign * direction * bankAmt).toFixed(2)) };
  });
}

function reversePettyCashByPairId(
  wallets: BusinessProfile['pettyCashWallets'],
  txs: BusinessProfile['pettyCashTransactions'],
  pairId: string
): {
  pettyCashWallets: NonNullable<BusinessProfile['pettyCashWallets']>;
  pettyCashTransactions: NonNullable<BusinessProfile['pettyCashTransactions']>;
} {
  const curWallets = wallets || [];
  const curTxs = txs || [];
  const matched = curTxs.filter((t) => t.pairId === pairId);
  if (matched.length === 0) {
    return { pettyCashWallets: curWallets, pettyCashTransactions: curTxs };
  }
  const refundByWallet = new Map<string, number>();
  matched.forEach((t) => {
    refundByWallet.set(t.walletId, (refundByWallet.get(t.walletId) || 0) - t.amount);
  });
  return {
    pettyCashWallets: curWallets.map((w) => {
      const delta = refundByWallet.get(w.id);
      return delta ? { ...w, balance: Number((w.balance + delta).toFixed(2)) } : w;
    }),
    pettyCashTransactions: curTxs.filter((t) => t.pairId !== pairId),
  };
}

function applyPettyCashSplitsForward(
  wallets: BusinessProfile['pettyCashWallets'],
  txs: BusinessProfile['pettyCashTransactions'],
  splits: InvoiceRecord['paymentSplits'],
  direction: 1 | -1, // 1 = inflow, -1 = outflow
  meta: {
    pairId: string;
    date: string;
    description: string;
    head: string;
    firmId?: string;
    firmName?: string;
  },
  genId: () => string
): {
  pettyCashWallets: NonNullable<BusinessProfile['pettyCashWallets']>;
  pettyCashTransactions: NonNullable<BusinessProfile['pettyCashTransactions']>;
} {
  const curWallets = [...(wallets || [])];
  const curTxs = [...(txs || [])];
  if (!splits || splits.length === 0 || curWallets.length === 0) {
    return { pettyCashWallets: curWallets, pettyCashTransactions: curTxs };
  }
  const deltaByWallet = new Map<string, number>();
  splits.forEach((sp) => {
    const amt = Number(sp.amount) || 0;
    if (amt <= 0.0001) return;
    const matched = findPettyCashWalletByMethod(curWallets, sp.method);
    if (!matched) return;
    const signedAmt = direction * amt;
    deltaByWallet.set(matched.id, (deltaByWallet.get(matched.id) || 0) + signedAmt);
    const tx: PettyCashTransaction = {
      id: genId(),
      walletId: matched.id,
      date: meta.date,
      type: signedAmt >= 0 ? 'deposit' : 'Expense',
      description: meta.description,
      head: meta.head,
      amount: Number(signedAmt.toFixed(2)),
      pairId: meta.pairId,
      firmId: meta.firmId,
      firmName: meta.firmName,
    };
    curTxs.push(tx);
  });

  if (deltaByWallet.size === 0) {
    return { pettyCashWallets: curWallets, pettyCashTransactions: curTxs };
  }

  return {
    pettyCashWallets: curWallets.map((w) => {
      const delta = deltaByWallet.get(w.id);
      return delta ? { ...w, balance: Number((w.balance + delta).toFixed(2)) } : w;
    }),
    pettyCashTransactions: curTxs,
  };
}

export function applySaveInvoiceToBiz(
  b: BusinessProfile,
  inv: InvoiceRecord,
  genId: () => string
): BusinessProfile {
  const prevInv = b.invoices.find((i) => i.id === inv.id);
  const isNew = !prevInv;

  let nextItems = b.items;
  let nextParties = b.parties;
  let nextBanks = b.banks;
  let nextWallets = b.pettyCashWallets || [];
  let nextPettyTxs = b.pettyCashTransactions || [];

  if (prevInv && prevInv.status !== 'Cancelled') {
    nextItems = applyInvoiceStockEffect(nextItems, prevInv, -1);
    nextParties = applyInvoicePartyEffect(nextParties, prevInv, -1);
    const prevDir: 1 | -1 = prevInv.type === 'sale' ? 1 : -1;
    nextBanks = applyBankSplitsEffect(nextBanks, prevInv.paymentSplits, prevDir, -1);
    const revPetty = reversePettyCashByPairId(nextWallets, nextPettyTxs, `inv-${prevInv.id}`);
    nextWallets = revPetty.pettyCashWallets;
    nextPettyTxs = revPetty.pettyCashTransactions;
  }

  const codCompletedDelivery =
    inv.type === 'sale' &&
    inv.status !== 'Cancelled' &&
    isInvoiceCod(inv) &&
    inv.deliveryStatus === 'delivered';

  const normalizedPaid =
    codCompletedDelivery
      ? Number(inv.grandTotal.toFixed(2))
      : typeof inv.paidAmount === 'number'
        ? inv.paidAmount
        : inv.payMode === 'cash'
          ? inv.grandTotal
          : 0;

  const normalizedStatus: InvoiceRecord['status'] =
    inv.status === 'Cancelled'
      ? 'Cancelled'
      : codCompletedDelivery
        ? 'Paid'
        : (computeDocumentPaymentStatus(
            inv.grandTotal,
            normalizedPaid,
            inv.status,
            false
          ) as InvoiceRecord['status']);

  const normalizedInv: InvoiceRecord = {
    ...inv,
    paidAmount: normalizedPaid,
    status: normalizedStatus,
    ...(codCompletedDelivery
      ? { deliveryCustomerReceived: Number(inv.grandTotal.toFixed(2)) }
      : {}),
  };

  if (normalizedInv.status !== 'Cancelled') {
    nextItems = applyInvoiceStockEffect(nextItems, normalizedInv, 1);
    nextParties = applyInvoicePartyEffect(nextParties, normalizedInv, 1);
    const nextDir: 1 | -1 = normalizedInv.type === 'sale' ? 1 : -1;
    nextBanks = applyBankSplitsEffect(nextBanks, normalizedInv.paymentSplits, nextDir, 1);
    const fwdPetty = applyPettyCashSplitsForward(
      nextWallets,
      nextPettyTxs,
      normalizedInv.paymentSplits,
      nextDir,
      {
        pairId: `inv-${normalizedInv.id}`,
        date: normalizedInv.date,
        description: `${normalizedInv.type === 'purchase' ? 'Purchase Bill' : 'Sale Invoice'} #${normalizedInv.invNo} — ${normalizedInv.partyName}`,
        head: normalizedInv.type === 'purchase' ? 'Purchase' : 'Sale Receipt',
        firmId: normalizedInv.firmId,
        firmName: normalizedInv.firmName,
      },
      genId
    );
    nextWallets = fwdPetty.pettyCashWallets;
    nextPettyTxs = fwdPetty.pettyCashTransactions;
  }

  const matchesInvLoyaltyTx = (
    tx: LoyaltyTransaction,
    targetId: string,
    targetInvNo: string
  ): boolean => {
    if (tx.invoiceId) return tx.invoiceId === targetId;
    if (!targetInvNo) return false;
    return (
      tx.note === `Earned on ${targetInvNo}` ||
      tx.note.startsWith(`Redeemed on ${targetInvNo}`)
    );
  };

  let updatedLoyaltyTx = [...(b.loyaltyTransactions || [])];
  const hadPriorEarnedForInv = updatedLoyaltyTx.some(
    (tx) =>
      tx.type === 'earned' &&
      matchesInvLoyaltyTx(tx, normalizedInv.id, prevInv?.invNo || normalizedInv.invNo)
  );
  // Always clear prior redeemed entries for this invoice so edits/cancellations remain idempotent
  updatedLoyaltyTx = updatedLoyaltyTx.filter(
    (tx) =>
      !(
        tx.type === 'redeemed' &&
        matchesInvLoyaltyTx(tx, normalizedInv.id, prevInv?.invNo || normalizedInv.invNo)
      )
  );

  if (normalizedInv.status === 'Cancelled') {
    updatedLoyaltyTx = updatedLoyaltyTx.filter(
      (tx) => !matchesInvLoyaltyTx(tx, normalizedInv.id, prevInv?.invNo || normalizedInv.invNo)
    );
  } else if (normalizedInv.type === 'sale' && normalizedInv.partyId) {
    const party = b.parties.find((p) => p.id === normalizedInv.partyId);
    const partyName = party?.name || normalizedInv.partyName;
    const redeemAmt = Math.max(0, Number(normalizedInv.loyaltyRedeemed) || 0);
    if (redeemAmt > 0.005) {
      updatedLoyaltyTx.push({
        id: genId(),
        date: normalizedInv.date,
        partyId: normalizedInv.partyId,
        partyName,
        type: 'redeemed',
        amount: Number(redeemAmt.toFixed(2)),
        invoiceId: normalizedInv.id,
        note: `Redeemed on ${normalizedInv.invNo} (Purchase Only)`,
      });
    }

    const ls = b.loyaltySettings;
    const shouldEvalEarned = isNew || prevInv?.status === 'Cancelled' || hadPriorEarnedForInv;
    if (shouldEvalEarned) {
      updatedLoyaltyTx = updatedLoyaltyTx.filter(
        (tx) =>
          !(
            tx.type === 'earned' &&
            matchesInvLoyaltyTx(tx, normalizedInv.id, prevInv?.invNo || normalizedInv.invNo)
          )
      );
      if (
        party?.loyaltyPointsEnabled &&
        ls?.enabled &&
        ls.spendAmount > 0 &&
        normalizedInv.grandTotal >= (ls.minInvoiceForEarn || 0)
      ) {
        const earned = Math.floor(normalizedInv.grandTotal / ls.spendAmount) * ls.earnAmount;
        if (earned > 0) {
          updatedLoyaltyTx.push({
            id: genId(),
            date: normalizedInv.date,
            partyId: party.id,
            partyName: party.name,
            type: 'earned',
            amount: earned,
            invoiceId: normalizedInv.id,
            note: `Earned on ${normalizedInv.invNo}`,
          });
        }
      }
    }
  }

  const nextInvoices = isNew
    ? [...b.invoices, normalizedInv]
    : b.invoices.map((i) => (i.id === normalizedInv.id ? normalizedInv : i));

  const baseNext: BusinessProfile = {
    ...b,
    items: nextItems,
    parties: nextParties,
    banks: nextBanks,
    pettyCashWallets: nextWallets,
    pettyCashTransactions: nextPettyTxs,
    loyaltyTransactions: updatedLoyaltyTx,
    invoices: nextInvoices,
  };

  const prevLinks = prevInv?.linkedAdjustments || [];
  const nextLinks = normalizedInv.linkedAdjustments || [];
  if (prevLinks.length > 0 || nextLinks.length > 0) {
    return reconcileDocumentLinks(
      baseNext,
      {
        id: normalizedInv.id,
        source: 'invoice',
        docKind: normalizedInv.type === 'purchase' ? 'purchase_bill' : 'sale_invoice',
        docNo: normalizedInv.invNo,
        date: normalizedInv.date,
      },
      prevLinks,
      nextLinks
    );
  }

  return baseNext;
}

export function applyCancelInvoiceOrDocToBiz(
  b: BusinessProfile,
  source: 'invoice' | 'salesDoc',
  id: string
): BusinessProfile {
  if (source === 'invoice') {
    const inv = b.invoices.find((i) => i.id === id);
    if (!inv || inv.status === 'Cancelled') return b;
    const nextParties = applyInvoicePartyEffect(b.parties, inv, -1);
    const dir: 1 | -1 = inv.type === 'sale' ? 1 : -1;
    const nextBanks = applyBankSplitsEffect(b.banks, inv.paymentSplits, dir, -1);
    const revPetty = reversePettyCashByPairId(
      b.pettyCashWallets,
      b.pettyCashTransactions,
      `inv-${inv.id}`
    );
    const nextBiz: BusinessProfile = {
      ...b,
      parties: nextParties,
      banks: nextBanks,
      pettyCashWallets: revPetty.pettyCashWallets,
      pettyCashTransactions: revPetty.pettyCashTransactions,
      loyaltyTransactions: (b.loyaltyTransactions || []).filter((tx) => {
        if (tx.invoiceId) return tx.invoiceId !== inv.id;
        return !(
          inv.invNo &&
          (tx.note === `Earned on ${inv.invNo}` || tx.note.startsWith(`Redeemed on ${inv.invNo}`))
        );
      }),
      invoices: b.invoices.map((i) => (i.id === id ? { ...i, status: 'Cancelled' } : i)),
    };
    return reverseDocumentLinksOnDelete(
      nextBiz,
      {
        id: inv.id,
        source: 'invoice',
        docKind: inv.type === 'purchase' ? 'purchase_bill' : 'sale_invoice',
        docNo: inv.invNo,
        date: inv.date,
      },
      inv.linkedAdjustments
    );
  }

  const sd = (b.salesDocs || []).find((d) => d.id === id);
  if (!sd || sd.status === 'Cancelled') return b;
  const due = getSalesDocLedgerDue(sd);
  const nextParties =
    (sd.docType === 'sale_return' || sd.docType === 'purchase_return') && sd.partyId && due > 0.005
      ? b.parties.map((p) => {
          if (p.id !== sd.partyId) return p;
          const origDelta =
            sd.docType === 'sale_return'
              ? p.type === 'supplier'
                ? due
                : -due
              : p.type === 'supplier'
                ? -due
                : due;
          return { ...p, balance: Number((p.balance - origDelta).toFixed(2)) };
        })
      : b.parties;
  const nextBiz: BusinessProfile = {
    ...b,
    parties: nextParties,
    salesDocs: (b.salesDocs || []).map((d) => (d.id === id ? { ...d, status: 'Cancelled' } : d)),
  };
  return reverseDocumentLinksOnDelete(
    nextBiz,
    {
      id: sd.id,
      source: 'salesDoc',
      docKind: sd.docType,
      docNo: sd.docNo,
      date: sd.date,
    },
    sd.linkedAdjustments
  );
}

export function applyDeleteInvoiceOrDocToBiz(
  b: BusinessProfile,
  source: 'invoice' | 'salesDoc',
  id: string,
  label: string,
  genId: () => string
): BusinessProfile {
  if (source === 'invoice') {
    const inv = b.invoices.find((i) => i.id === id);
    if (!inv) return b;
    const isCancelled = inv.status === 'Cancelled';
    const nextParties = isCancelled ? b.parties : applyInvoicePartyEffect(b.parties, inv, -1);
    const dir: 1 | -1 = inv.type === 'sale' ? 1 : -1;
    const nextBanks = isCancelled
      ? b.banks
      : applyBankSplitsEffect(b.banks, inv.paymentSplits, dir, -1);
    const revPetty = isCancelled
      ? {
          pettyCashWallets: b.pettyCashWallets || [],
          pettyCashTransactions: b.pettyCashTransactions || [],
        }
      : reversePettyCashByPairId(b.pettyCashWallets, b.pettyCashTransactions, `inv-${inv.id}`);

    const baseNext: BusinessProfile = {
      ...b,
      parties: nextParties,
      banks: nextBanks,
      pettyCashWallets: revPetty.pettyCashWallets,
      pettyCashTransactions: revPetty.pettyCashTransactions,
      loyaltyTransactions: (b.loyaltyTransactions || []).filter((tx) => {
        if (tx.invoiceId) return tx.invoiceId !== inv.id;
        return !(
          inv.invNo &&
          (tx.note === `Earned on ${inv.invNo}` || tx.note.startsWith(`Redeemed on ${inv.invNo}`))
        );
      }),
      invoices: b.invoices.filter((i) => i.id !== id),
      recycleBin: [
        {
          id: genId(),
          entityType: 'invoice',
          txnDate: inv.date,
          refNo: inv.invNo,
          partyName: inv.partyName,
          label,
          payMode: inv.payMode,
          amount: inv.grandTotal,
          deletedOn: new Date().toISOString(),
          payload: inv as unknown as Record<string, unknown>,
        },
        ...(b.recycleBin || []),
      ],
    };

    return reverseDocumentLinksOnDelete(
      baseNext,
      {
        id: inv.id,
        source: 'invoice',
        docKind: inv.type === 'purchase' ? 'purchase_bill' : 'sale_invoice',
        docNo: inv.invNo,
        date: inv.date,
      },
      inv.linkedAdjustments
    );
  }

  const sd = (b.salesDocs || []).find((d) => d.id === id);
  if (!sd) return b;
  const isCancelled = sd.status === 'Cancelled';
  const due = getSalesDocLedgerDue(sd);
  const nextParties =
    !isCancelled &&
    (sd.docType === 'sale_return' || sd.docType === 'purchase_return') &&
    sd.partyId &&
    due > 0.005
      ? b.parties.map((p) => {
          if (p.id !== sd.partyId) return p;
          const origDelta =
            sd.docType === 'sale_return'
              ? p.type === 'supplier'
                ? due
                : -due
              : p.type === 'supplier'
                ? -due
                : due;
          return { ...p, balance: Number((p.balance - origDelta).toFixed(2)) };
        })
      : b.parties;

  const baseNext: BusinessProfile = {
    ...b,
    parties: nextParties,
    salesDocs: (b.salesDocs || []).filter((d) => d.id !== id),
    recycleBin: [
      {
        id: genId(),
        entityType: 'salesDoc',
        txnDate: sd.date,
        refNo: sd.docNo,
        partyName: sd.partyName,
        label,
        payMode: sd.payMode,
        amount: sd.grandTotal,
        deletedOn: new Date().toISOString(),
        payload: sd as unknown as Record<string, unknown>,
      },
      ...(b.recycleBin || []),
    ],
  };

  return reverseDocumentLinksOnDelete(
    baseNext,
    {
      id: sd.id,
      source: 'salesDoc',
      docKind: sd.docType,
      docNo: sd.docNo,
      date: sd.date,
    },
    sd.linkedAdjustments
  );
}

export function applySaveSalesDocToBiz(
  b: BusinessProfile,
  docRec: SalesDocumentRecord
): BusinessProfile {
  const prevDoc = (b.salesDocs || []).find((d) => d.id === docRec.id);
  const exists = Boolean(prevDoc);
  let updatedItems = b.items;
  let updatedParties = b.parties;

  const applyReturnSide = (
    items: BusinessProfile['items'],
    parties: BusinessProfile['parties'],
    sd: SalesDocumentRecord,
    sign: 1 | -1
  ) => {
    if (sd.docType !== 'sale_return' && sd.docType !== 'purchase_return') {
      return { items, parties };
    }
    const dir = sd.docType === 'sale_return' ? 1 : -1;
    const nextItems = items.map((item) => {
      if (item.type === 'service') return item;
      const retQty = sd.lines
        .filter((l) => l.itemId === item.id)
        .reduce((s, l) => s + l.qty, 0);
      if (retQty <= 0) return item;
      const nextStock = Number((item.stock + sign * dir * retQty).toFixed(4));
      return {
        ...item,
        stock: nextStock,
        storeInStock: nextStock > 0,
        storeInStockManual: false,
      };
    });
    const due = getSalesDocLedgerDue(sd);
    const nextParties =
      sd.partyId && due > 0.005
        ? parties.map((p) => {
            if (p.id !== sd.partyId) return p;
            const origDelta =
              sd.docType === 'sale_return'
                ? p.type === 'supplier'
                  ? due
                  : -due
                : p.type === 'supplier'
                  ? -due
                  : due;
            return { ...p, balance: Number((p.balance + sign * origDelta).toFixed(2)) };
          })
        : parties;
    return { items: nextItems, parties: nextParties };
  };

  if (prevDoc && prevDoc.status !== 'Cancelled') {
    const rev = applyReturnSide(updatedItems, updatedParties, prevDoc, -1);
    updatedItems = rev.items;
    updatedParties = rev.parties;
  }

  const isConvertible =
    docRec.docType !== 'sale_return' && docRec.docType !== 'purchase_return';
  const normalizedStatus: SalesDocumentRecord['status'] =
    docRec.status === 'Cancelled' || docRec.status === 'Converted'
      ? docRec.status
      : computeDocumentPaymentStatus(
          docRec.grandTotal,
          docRec.paidAmount || 0,
          docRec.status,
          isConvertible
        );
  const normalizedDoc: SalesDocumentRecord = {
    ...docRec,
    status: normalizedStatus,
  };

  if (normalizedDoc.status !== 'Cancelled') {
    const fwd = applyReturnSide(updatedItems, updatedParties, normalizedDoc, 1);
    updatedItems = fwd.items;
    updatedParties = fwd.parties;
  }

  const nextBiz: BusinessProfile = {
    ...b,
    items: updatedItems,
    parties: updatedParties,
    salesDocs: exists
      ? (b.salesDocs || []).map((d) => (d.id === normalizedDoc.id ? normalizedDoc : d))
      : [...(b.salesDocs || []), normalizedDoc],
  };

  const prevLinks = prevDoc?.linkedAdjustments || [];
  const nextLinks = normalizedDoc.linkedAdjustments || [];
  if (prevLinks.length > 0 || nextLinks.length > 0) {
    return reconcileDocumentLinks(
      nextBiz,
      {
        id: normalizedDoc.id,
        source: 'salesDoc',
        docKind: normalizedDoc.docType,
        docNo: normalizedDoc.docNo,
        date: normalizedDoc.date,
      },
      prevLinks,
      nextLinks
    );
  }

  return nextBiz;
}

function applyExpensePartyEffect(
  parties: BusinessProfile['parties'],
  exp: ExpenseRecord,
  sign: 1 | -1
): BusinessProfile['parties'] {
  const ledgerDue = getExpenseLedgerDue(exp);
  if (!exp.partyId || ledgerDue <= 0.005) return parties;
  return parties.map((p) => {
    if (p.id !== exp.partyId) return p;
    const baseDelta = p.type === 'supplier' ? ledgerDue : -ledgerDue;
    return { ...p, balance: Number((p.balance + sign * baseDelta).toFixed(2)) };
  });
}

export function applySaveExpenseToBiz(
  b: BusinessProfile,
  exp: ExpenseRecord,
  genId: () => string
): BusinessProfile {
  const existingIdx = b.expenses.findIndex((x) => x.id === exp.id);
  const prevExp = existingIdx >= 0 ? b.expenses[existingIdx] : undefined;
  const isNew = existingIdx === -1;

  let nextParties = b.parties;
  let nextBanks = b.banks;
  let nextWallets = b.pettyCashWallets || [];
  let nextPettyTxs = b.pettyCashTransactions || [];

  if (prevExp) {
    nextParties = applyExpensePartyEffect(nextParties, prevExp, -1);
    nextBanks = applyBankSplitsEffect(nextBanks, prevExp.paymentSplits, -1, -1);
    const revPetty = reversePettyCashByPairId(nextWallets, nextPettyTxs, `exp-${prevExp.id}`);
    nextWallets = revPetty.pettyCashWallets;
    nextPettyTxs = revPetty.pettyCashTransactions;
  }

  const paidAmt =
    typeof exp.paidAmount === 'number'
      ? exp.paidAmount
      : exp.payMode === 'credit'
        ? 0
        : exp.amount;
  const normalizedStatus = computeDocumentPaymentStatus(
    exp.amount,
    paidAmt,
    exp.status,
    false
  ) as 'Paid' | 'Partial' | 'Unpaid';

  const normalizedExp: ExpenseRecord = {
    ...exp,
    paidAmount: Number(paidAmt.toFixed(2)),
    status: normalizedStatus,
  };

  nextParties = applyExpensePartyEffect(nextParties, normalizedExp, 1);
  nextBanks = applyBankSplitsEffect(nextBanks, normalizedExp.paymentSplits, -1, 1);
  const fwdPetty = applyPettyCashSplitsForward(
    nextWallets,
    nextPettyTxs,
    normalizedExp.paymentSplits,
    -1,
    {
      pairId: `exp-${normalizedExp.id}`,
      date: normalizedExp.date,
      description:
        normalizedExp.note?.trim() ||
        `Expense ${normalizedExp.expNo || ''} — ${normalizedExp.category}`.trim(),
      head: normalizedExp.category || 'Expense',
      firmId: normalizedExp.firmId,
      firmName: normalizedExp.firmName,
    },
    genId
  );
  nextWallets = fwdPetty.pettyCashWallets;
  nextPettyTxs = fwdPetty.pettyCashTransactions;

  const updatedExpenses = isNew
    ? [...b.expenses, normalizedExp]
    : b.expenses.map((x) => (x.id === normalizedExp.id ? normalizedExp : x));

  const updatedCats =
    normalizedExp.category && !(b.expenseCategories || []).includes(normalizedExp.category)
      ? [...(b.expenseCategories || []), normalizedExp.category]
      : b.expenseCategories;

  const baseNext: BusinessProfile = {
    ...b,
    expenses: updatedExpenses,
    expenseCategories: updatedCats,
    parties: nextParties,
    banks: nextBanks,
    pettyCashWallets: nextWallets,
    pettyCashTransactions: nextPettyTxs,
  };

  const prevLinks = prevExp?.linkedAdjustments || [];
  const nextLinks = normalizedExp.linkedAdjustments || [];
  if (prevLinks.length > 0 || nextLinks.length > 0) {
    return reconcileDocumentLinks(
      baseNext,
      {
        id: normalizedExp.id,
        source: 'expense',
        docKind: 'expense',
        docNo: normalizedExp.expNo || `EXP-${normalizedExp.id.slice(-4).toUpperCase()}`,
        date: normalizedExp.date,
      },
      prevLinks,
      nextLinks
    );
  }

  return baseNext;
}

export function applyDeleteExpenseFromBiz(
  b: BusinessProfile,
  exp: ExpenseRecord,
  genId: () => string
): BusinessProfile {
  const nextParties = applyExpensePartyEffect(b.parties, exp, -1);
  const nextBanks = applyBankSplitsEffect(b.banks, exp.paymentSplits, -1, -1);
  const revPetty = reversePettyCashByPairId(
    b.pettyCashWallets,
    b.pettyCashTransactions,
    `exp-${exp.id}`
  );

  const baseNext: BusinessProfile = {
    ...b,
    parties: nextParties,
    banks: nextBanks,
    pettyCashWallets: revPetty.pettyCashWallets,
    pettyCashTransactions: revPetty.pettyCashTransactions,
    expenses: b.expenses.filter((x) => x.id !== exp.id),
    recycleBin: [
      {
        id: genId(),
        entityType: 'expense',
        txnDate: exp.date,
        refNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
        partyName: exp.partyName || exp.category || '-',
        label: 'Expense',
        payMode: exp.payMode || 'cash',
        amount: exp.amount,
        deletedOn: new Date().toISOString(),
        payload: exp as unknown as Record<string, unknown>,
      },
      ...(b.recycleBin || []),
    ],
  };

  return reverseDocumentLinksOnDelete(
    baseNext,
    {
      id: exp.id,
      source: 'expense',
      docKind: 'expense',
      docNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
      date: exp.date,
    },
    exp.linkedAdjustments
  );
}

export function applySavePaymentOutToBiz(
  b: BusinessProfile,
  pay: PaymentRecord,
  genId: () => string
): BusinessProfile {
  const dirSign: 1 | -1 = pay.type === 'Received' ? 1 : -1;
  const splits =
    pay.paymentSplits && pay.paymentSplits.length > 0
      ? pay.paymentSplits
      : [{ id: genId(), method: pay.payMode || 'Cash', amount: pay.amount }];

  // 1. Update party balance (Paying a supplier reduces supplier payable balance)
  const updatedParties = pay.partyId
    ? b.parties.map((p) => {
        if (p.id !== pay.partyId) return p;
        const delta = p.type === 'both' && pay.type === 'Paid' ? pay.amount : -pay.amount;
        return { ...p, balance: Number((p.balance + delta).toFixed(2)) };
      })
    : b.parties;

  // 2. Update banks & petty cash wallets
  const updatedBanks = applyBankSplitsEffect(b.banks, splits, 1, dirSign);
  const pettyRes = applyPettyCashSplitsForward(
    b.pettyCashWallets,
    b.pettyCashTransactions,
    splits,
    dirSign,
    {
      pairId: `pay-${pay.id}`,
      date: pay.date,
      description:
        pay.note?.trim() ||
        `${pay.type === 'Received' ? 'Payment In' : 'Payment Out'} #${pay.receiptNo || ''} — ${pay.partyName}`.trim(),
      head: pay.type === 'Received' ? 'Payment In' : 'Payment Out',
      firmId: pay.firmId,
      firmName: pay.firmName,
    },
    genId
  );

  // 3. Reconcile linked invoices
  const linkedMap = new Map<string, number>();
  (pay.linkedTxns || []).forEach((lt) =>
    linkedMap.set(lt.txnId, (linkedMap.get(lt.txnId) || 0) + (Number(lt.amount) || 0))
  );

  const updatedInvoices =
    linkedMap.size > 0
      ? b.invoices.map((inv) => {
          const delta = linkedMap.get(inv.id);
          if (!delta) return inv;
          const basePaid =
            inv.paidAmount !== undefined
              ? inv.paidAmount
              : inv.payMode === 'cash'
                ? inv.grandTotal
                : 0;
          const nextPaid = Math.max(0, Math.min(inv.grandTotal, basePaid + delta));
          const nextStatus: 'Paid' | 'Partial' | 'Unpaid' | 'Cancelled' =
            inv.status === 'Cancelled'
              ? 'Cancelled'
              : (computeDocumentPaymentStatus(
                  inv.grandTotal,
                  nextPaid,
                  inv.status,
                  false
                ) as 'Paid' | 'Partial' | 'Unpaid');
          const nextAdj: DocumentLinkEntry[] = [
            ...(inv.linkedAdjustments || []).filter((e) => e.targetId !== pay.id),
            {
              targetId: pay.id,
              targetSource: 'payment',
              targetDocType: pay.type === 'Received' ? 'payment_in' : 'payment_out',
              refNo: pay.receiptNo || `PAY-${pay.id.slice(-4).toUpperCase()}`,
              date: pay.date,
              amount: Number(delta.toFixed(2)),
            },
          ];
          return {
            ...inv,
            paidAmount: Number(nextPaid.toFixed(2)),
            status: nextStatus,
            linkedAdjustments: nextAdj,
          };
        })
      : b.invoices;

  return {
    ...b,
    parties: updatedParties,
    banks: updatedBanks,
    pettyCashWallets: pettyRes.pettyCashWallets,
    pettyCashTransactions: pettyRes.pettyCashTransactions,
    invoices: updatedInvoices,
    payments: [...b.payments, pay],
  };
}

export function applyDeliveryStatusChangeToBiz(
  b: BusinessProfile,
  invoiceId: string,
  nextStatus: 'confirmed' | 'delivered' | 'returned'
): BusinessProfile {
  const oldInv = b.invoices.find((i) => i.id === invoiceId);
  if (!oldInv) return b;

  let nextParties =
    oldInv.status !== 'Cancelled'
      ? applyInvoicePartyEffect(b.parties, oldInv, -1)
      : b.parties;

  const isCodSale = oldInv.type === 'sale' && isInvoiceCod(oldInv);
  let nextPaidAmount = oldInv.paidAmount;
  let nextInvStatus = oldInv.status;

  if (oldInv.status !== 'Cancelled' && isCodSale) {
    if (nextStatus === 'delivered') {
      nextPaidAmount = Number(oldInv.grandTotal.toFixed(2));
      nextInvStatus = 'Paid';
    } else {
      const directNonCod = (oldInv.paymentSplits || [])
        .filter((sp) => {
          const m = (sp.method || '').trim().toLowerCase();
          return m && m !== 'none' && m !== 'cod';
        })
        .reduce((s, sp) => s + (Number(sp.amount) || 0), 0);

      const nonCourierLinked = (oldInv.linkedAdjustments || [])
        .filter((adj) => {
          if (adj.targetSource !== 'payment') return true;
          const p = (b.payments || []).find((pm) => pm.id === adj.targetId);
          return !p?.deliveryCompanyId;
        })
        .reduce((s, adj) => s + (Number(adj.amount) || 0), 0);

      nextPaidAmount = Math.min(
        oldInv.grandTotal,
        Number((directNonCod + nonCourierLinked).toFixed(2))
      );
      nextInvStatus = computeDocumentPaymentStatus(
        oldInv.grandTotal,
        nextPaidAmount,
        undefined,
        false
      ) as InvoiceRecord['status'];
    }
  }

  const updatedInv: InvoiceRecord = {
    ...oldInv,
    deliveryStatus: nextStatus,
    deliveryCustomerReceived:
      nextStatus === 'delivered'
        ? Number(oldInv.grandTotal.toFixed(2))
        : nextStatus === 'returned'
          ? 0
          : undefined,
    paidAmount: nextPaidAmount,
    status: nextInvStatus,
  };

  if (updatedInv.status !== 'Cancelled') {
    nextParties = applyInvoicePartyEffect(nextParties, updatedInv, 1);
  }

  const invNoClean = (updatedInv.invNo || '').trim().toLowerCase();
  const mappedOrderStatus: 'Open' | 'Delivered' | 'Returned' =
    nextStatus === 'delivered'
      ? 'Delivered'
      : nextStatus === 'returned'
        ? 'Returned'
        : 'Open';
  const nextOnlineOrders = invNoClean
    ? (b.onlineOrders || []).map((ord) => {
        const ordInv = (ord.convertedInvNo || '').trim().toLowerCase();
        if (ordInv && ordInv === invNoClean && ord.status !== 'Cancelled') {
          return {
            ...ord,
            status: mappedOrderStatus,
            updatedAt: Date.now(),
          };
        }
        return ord;
      })
    : b.onlineOrders;

  return {
    ...b,
    parties: nextParties,
    invoices: b.invoices.map((inv) => (inv.id === invoiceId ? updatedInv : inv)),
    ...(nextOnlineOrders ? { onlineOrders: nextOnlineOrders } : {}),
  };
}


