import { BusinessProfile, PaymentRecord } from '../types';
import { getBizAppSettings } from '../components/SettingsModule';

export interface ItemInvoiceLockInfo {
  locked: boolean;
  count: number;
  refs: string[];
}

export interface InvoicePaymentLockInfo {
  locked: boolean;
  count: number;
  receiptNos: string[];
  payments: PaymentRecord[];
}

export function getItemInvoiceLock(
  biz: BusinessProfile,
  itemId: string,
  itemName?: string
): ItemInvoiceLockInfo {
  const cleanName = (itemName || '').trim().toLowerCase();
  const refs: string[] = [];

  const lineMatches = (l: { itemId?: string; name?: string }) =>
    l.itemId === itemId ||
    (!l.itemId && cleanName && (l.name || '').trim().toLowerCase() === cleanName);

  for (const inv of biz.invoices || []) {
    if ((inv.lines || []).some(lineMatches)) {
      refs.push(inv.invNo || inv.id);
    }
  }

  for (const doc of biz.salesDocs || []) {
    if ((doc.lines || []).some(lineMatches)) {
      refs.push(doc.docNo || doc.id);
    }
  }

  for (const exp of biz.expenses || []) {
    if ((exp.lines || []).some(lineMatches)) {
      refs.push(exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`);
    }
  }

  const uniqueRefs = Array.from(new Set(refs));
  return {
    locked: uniqueRefs.length > 0,
    count: uniqueRefs.length,
    refs: uniqueRefs,
  };
}

export function getInvoicePaymentLock(
  biz: BusinessProfile,
  txnId: string,
  refNo?: string
): InvoicePaymentLockInfo {
  const matchedPayments: PaymentRecord[] = [];

  for (const pay of biz.payments || []) {
    const linked = pay.linkedTxns || [];
    const hit = linked.some(
      (lt) => lt.txnId === txnId || (Boolean(refNo) && lt.refNo === refNo)
    );
    if (hit) {
      matchedPayments.push(pay);
    }
  }

  const receiptNos = matchedPayments.map(
    (p) => p.receiptNo || `PAY-${p.id.slice(-4).toUpperCase()}`
  );

  return {
    locked: matchedPayments.length > 0,
    count: matchedPayments.length,
    receiptNos,
    payments: matchedPayments,
  };
}

export function isEditDeletePasscodeEnabled(biz: BusinessProfile): boolean {
  const s = getBizAppSettings(biz);
  return Boolean(s.general.enablePasscode);
}

export function verifyEditDeletePasscode(
  biz: BusinessProfile,
  enteredPasscode: string
): { ok: boolean; error?: string } {
  const s = getBizAppSettings(biz);
  if (!s.general.enablePasscode) {
    return { ok: true };
  }
  const configured = (s.general.passcode || '').trim();
  if (!configured) {
    return {
      ok: false,
      error:
        'Passcode protection is enabled in Settings -> General, but no passcode is set. Please set a passcode in Settings first.',
    };
  }
  if (enteredPasscode.trim() !== configured) {
    return {
      ok: false,
      error: 'Incorrect passcode. Edit / Delete action blocked.',
    };
  }
  return { ok: true };
}
