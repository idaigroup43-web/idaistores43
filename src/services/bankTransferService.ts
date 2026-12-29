import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '../firebase';

export interface BankTransferSettings {
  storeSlug: string;
  enabled: boolean;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  instructions: string;
}

export interface BankTransferProof {
  transferId: string;
  storeSlug: string;
  orderId: string;
  orderNo: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  amount: number;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  note: string;
  attachmentUrl: string;
  attachmentName: string;
  attachmentType: string;
  attachmentSize: number;
  status: 'pending' | 'verified' | 'rejected';
  seenByOwner: boolean;
  ownerNote: string;
  reviewedAt: string;
  submittedAt: string;
  source?: 'firestore' | 'server' | 'both';
}

const MAX_ATTACHMENT_CHARS = 430000;

const sanitizeId = (raw: string): string =>
  String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 100);

const sanitizeSlug = (raw: string): string =>
  String(raw || 'mybusiness')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 64) || 'mybusiness';

const safeAttachmentUrl = (raw?: string): string => {
  const s = String(raw || '').trim();
  if (!s || s.length > MAX_ATTACHMENT_CHARS) return '';
  if (/^data:(image\/[a-zA-Z0-9.+\-]+|application\/pdf);base64,[A-Za-z0-9+/=\s]+$/.test(s)) {
    return s;
  }
  if (/^https:\/\//.test(s)) return s;
  return '';
};

export const DEFAULT_BANK_TRANSFER_SETTINGS: BankTransferSettings = {
  storeSlug: 'mybusiness',
  enabled: true,
  bankName: '',
  accountTitle: 'IDAI STORES 43',
  accountNumber: '',
  iban: '',
  instructions: 'Transfer the exact order amount to the account above, upload your payment screenshot below, and add any note if needed.',
};

const SETTINGS_CACHE_KEY = 'idai_bank_transfer_settings_v1';

function readLocalSettings(): BankTransferSettings | null {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BankTransferSettings>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      storeSlug: sanitizeSlug(parsed.storeSlug || 'mybusiness'),
      enabled: parsed.enabled !== false,
      bankName: String(parsed.bankName || '').trim().slice(0, 120),
      accountTitle: String(parsed.accountTitle || '').trim().slice(0, 120),
      accountNumber: String(parsed.accountNumber || '').trim().slice(0, 80),
      iban: String(parsed.iban || '').trim().slice(0, 80),
      instructions: String(parsed.instructions || '').trim().slice(0, 500),
    };
  } catch {
    return null;
  }
}

function writeLocalSettings(settings: BankTransferSettings): void {
  try {
    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

/**
 * Loads live Bank Transfer settings for checkout & CMS.
 * Checks Firestore first (permanent across restarts/devices), falls back to server API and local cache.
 */
export async function fetchBankTransferSettings(storeSlug: string): Promise<BankTransferSettings> {
  const slug = sanitizeSlug(storeSlug);

  // 1) Firestore public settings doc
  try {
    const snap = await getDoc(doc(db, 'publicStores', slug, 'settings', 'bankTransfer'));
    if (snap.exists()) {
      const d = snap.data() as Record<string, unknown>;
      const resolved: BankTransferSettings = {
        storeSlug: slug,
        enabled: d.enabled !== false,
        bankName: String(d.bankName || '').trim().slice(0, 120),
        accountTitle: String(d.accountTitle || '').trim().slice(0, 120),
        accountNumber: String(d.accountNumber || '').trim().slice(0, 80),
        iban: String(d.iban || '').trim().slice(0, 80),
        instructions: String(d.instructions || '').trim().slice(0, 500),
      };
      writeLocalSettings(resolved);
      return resolved;
    }
  } catch {
    // fall through to server mirror
  }

  // 2) Server API mirror
  try {
    const res = await fetch(`/api/store/bank-settings?slug=${encodeURIComponent(slug)}`);
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; settings?: Partial<BankTransferSettings> };
      if (data.ok && data.settings) {
        const resolved: BankTransferSettings = {
          storeSlug: slug,
          enabled: data.settings.enabled !== false,
          bankName: String(data.settings.bankName || '').trim().slice(0, 120),
          accountTitle: String(data.settings.accountTitle || '').trim().slice(0, 120),
          accountNumber: String(data.settings.accountNumber || '').trim().slice(0, 80),
          iban: String(data.settings.iban || '').trim().slice(0, 80),
          instructions: String(data.settings.instructions || '').trim().slice(0, 500),
        };
        writeLocalSettings(resolved);
        return resolved;
      }
    }
  } catch {
    // fall through to cache
  }

  return readLocalSettings() || { ...DEFAULT_BANK_TRANSFER_SETTINGS, storeSlug: slug };
}

/**
 * Saves Bank Transfer settings from the CMS page to both Firestore (permanent) and the server mirror.
 */
export async function saveBankTransferSettings(
  settings: BankTransferSettings
): Promise<BankTransferSettings> {
  const slug = sanitizeSlug(settings.storeSlug);
  const clean: BankTransferSettings = {
    storeSlug: slug,
    enabled: settings.enabled !== false,
    bankName: String(settings.bankName || '').trim().slice(0, 120),
    accountTitle: String(settings.accountTitle || '').trim().slice(0, 120),
    accountNumber: String(settings.accountNumber || '').trim().slice(0, 80),
    iban: String(settings.iban || '').trim().slice(0, 80),
    instructions: String(settings.instructions || '').trim().slice(0, 500),
  };

  writeLocalSettings(clean);

  const serverPromise = fetch('/api/store/bank-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(clean),
  }).catch(() => {});

  const cloudPromise = (async () => {
    if (!auth.currentUser) return;
    await setDoc(doc(db, 'publicStores', slug, 'settings', 'bankTransfer'), {
      settingKey: 'bankTransfer',
      ...clean,
      updatedAt: serverTimestamp(),
    });
  })().catch(() => {});

  await Promise.all([serverPromise, cloudPromise]);
  return clean;
}

/**
 * Submits a customer Bank Transfer proof (screenshot + note + exact order number/ID)
 * from website checkout to both the server mirror and Firestore.
 */
export async function submitBankTransferProof(params: {
  storeSlug: string;
  orderId: string;
  orderNo: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  amount: number;
  bankName: string;
  accountTitle?: string;
  accountNumber: string;
  iban?: string;
  note?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentSize?: number;
}): Promise<BankTransferProof> {
  const slug = sanitizeSlug(params.storeSlug);
  const transferId = `bt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const submittedAt = new Date().toISOString();
  const cleanUrl = safeAttachmentUrl(params.attachmentUrl);

  const record: BankTransferProof = {
    transferId,
    storeSlug: slug,
    orderId: sanitizeId(params.orderId) || transferId,
    orderNo: String(params.orderNo || params.orderId).trim().slice(0, 40),
    customerName: String(params.customerName || 'Customer').trim().slice(0, 120) || 'Customer',
    customerPhone: String(params.customerPhone || '').trim().slice(0, 40),
    customerEmail: String(params.customerEmail || '').trim().toLowerCase().slice(0, 120),
    amount: Math.max(0, Number(params.amount) || 0),
    bankName: String(params.bankName || '').trim().slice(0, 120),
    accountTitle: String(params.accountTitle || '').trim().slice(0, 120),
    accountNumber: String(params.accountNumber || '').trim().slice(0, 80),
    iban: String(params.iban || '').trim().slice(0, 80),
    note: String(params.note || '').trim().slice(0, 1000),
    attachmentUrl: cleanUrl,
    attachmentName: String(params.attachmentName || (cleanUrl ? 'payment-proof' : '')).trim().slice(0, 200),
    attachmentType: String(params.attachmentType || '').trim().slice(0, 120),
    attachmentSize: Math.max(0, Math.min(10485760, Number(params.attachmentSize) || 0)),
    status: 'pending',
    seenByOwner: false,
    ownerNote: '',
    reviewedAt: '',
    submittedAt,
  };

  // 1) Instant server mirror (works even if unauthenticated / store doc offline)
  const serverPromise = fetch('/api/store/bank-transfers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record),
  }).catch(() => {});

  // 2) Permanent Firestore document
  const cloudPromise = (async () => {
    await setDoc(doc(db, 'publicStores', slug, 'bankTransfers', transferId), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  })().catch(() => {});

  await Promise.all([serverPromise, cloudPromise]);
  return record;
}

/**
 * Loads all Bank Transfer proofs merged from Firestore and server mirror.
 */
export async function fetchAllBankTransferProofs(storeSlug: string): Promise<BankTransferProof[]> {
  const slug = sanitizeSlug(storeSlug);
  const byId = new Map<string, BankTransferProof>();

  // Server mirror
  try {
    const res = await fetch('/api/store/bank-transfers', { credentials: 'same-origin' });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; transfers?: BankTransferProof[] };
      if (data.ok && Array.isArray(data.transfers)) {
        for (const t of data.transfers) {
          if (t?.transferId) {
            byId.set(t.transferId, { ...t, source: 'server' });
          }
        }
      }
    }
  } catch {
    // ignore
  }

  // Firestore permanent records
  if (auth.currentUser) {
    try {
      const q = query(
        collection(db, 'publicStores', slug, 'bankTransfers'),
        orderBy('submittedAt', 'desc'),
        limit(300)
      );
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const tid = sanitizeId(String(d.transferId || docSnap.id));
        if (!tid) return;
        const prev = byId.get(tid);
        const fsRec: BankTransferProof = {
          transferId: tid,
          storeSlug: sanitizeSlug(String(d.storeSlug || slug)),
          orderId: String(d.orderId || ''),
          orderNo: String(d.orderNo || ''),
          customerName: String(d.customerName || 'Customer'),
          customerPhone: String(d.customerPhone || ''),
          customerEmail: String(d.customerEmail || ''),
          amount: Math.max(0, Number(d.amount) || 0),
          bankName: String(d.bankName || ''),
          accountTitle: String(d.accountTitle || ''),
          accountNumber: String(d.accountNumber || ''),
          iban: String(d.iban || ''),
          note: String(d.note || ''),
          attachmentUrl: String(d.attachmentUrl || ''),
          attachmentName: String(d.attachmentName || ''),
          attachmentType: String(d.attachmentType || ''),
          attachmentSize: Math.max(0, Number(d.attachmentSize) || 0),
          status:
            d.status === 'verified' || d.status === 'rejected' ? d.status : 'pending',
          seenByOwner: Boolean(d.seenByOwner),
          ownerNote: String(d.ownerNote || ''),
          reviewedAt: String(d.reviewedAt || ''),
          submittedAt: String(d.submittedAt || ''),
          source: prev ? 'both' : 'firestore',
        };
        byId.set(tid, prev?.attachmentUrl && !fsRec.attachmentUrl ? { ...fsRec, attachmentUrl: prev.attachmentUrl } : fsRec);
      });
    } catch {
      // ignore if permissions or empty
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
  );
}

/**
 * Live unread counter subscription for the CMS sidebar badge.
 */
export function subscribeUnreadBankTransfers(
  storeSlug: string,
  onCount: (count: number) => void
): () => void {
  const slug = sanitizeSlug(storeSlug);
  let active = true;
  let fsUnreadIds = new Set<string>();
  let serverUnreadIds = new Set<string>();

  const emit = () => {
    if (!active) return;
    const combined = new Set<string>([...fsUnreadIds, ...serverUnreadIds]);
    onCount(combined.size);
  };

  let unsubFs = () => {};
  if (auth.currentUser) {
    try {
      const q = query(
        collection(db, 'publicStores', slug, 'bankTransfers'),
        orderBy('submittedAt', 'desc'),
        limit(120)
      );
      unsubFs = onSnapshot(
        q,
        (snap) => {
          const next = new Set<string>();
          snap.forEach((ds) => {
            const d = ds.data() as Record<string, unknown>;
            if (d.seenByOwner !== true || d.status === 'pending') {
              if (d.seenByOwner !== true) {
                next.add(String(d.transferId || ds.id));
              }
            }
          });
          fsUnreadIds = next;
          emit();
        },
        () => {
          // ignore snapshot errors
        }
      );
    } catch {
      // ignore
    }
  }

  const pollServer = async () => {
    try {
      const res = await fetch('/api/store/bank-transfers', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; transfers?: BankTransferProof[] };
      if (!data.ok || !Array.isArray(data.transfers)) return;
      const next = new Set<string>();
      for (const t of data.transfers) {
        if (t?.transferId && !t.seenByOwner) next.add(t.transferId);
      }
      serverUnreadIds = next;
      emit();
    } catch {
      // ignore
    }
  };

  void pollServer();
  const timer = window.setInterval(() => void pollServer(), 15000);

  return () => {
    active = false;
    window.clearInterval(timer);
    unsubFs();
  };
}

/**
 * Updates review status, seenByOwner flag, or ownerNote for a Bank Transfer proof.
 */
export async function updateBankTransferProof(
  storeSlug: string,
  transferId: string,
  patch: {
    status?: 'pending' | 'verified' | 'rejected';
    seenByOwner?: boolean;
    ownerNote?: string;
    reviewedAt?: string;
  }
): Promise<void> {
  const slug = sanitizeSlug(storeSlug);
  const tid = sanitizeId(transferId);
  if (!tid) return;

  const cleanPatch: Record<string, unknown> = {
    ...(patch.status ? { status: patch.status } : {}),
    ...(patch.seenByOwner !== undefined ? { seenByOwner: Boolean(patch.seenByOwner) } : {}),
    ...(patch.ownerNote !== undefined ? { ownerNote: String(patch.ownerNote || '').slice(0, 500) } : {}),
    ...(patch.reviewedAt !== undefined ? { reviewedAt: String(patch.reviewedAt || '').slice(0, 60) } : {}),
  };

  const serverPromise = fetch(`/api/store/bank-transfers/${encodeURIComponent(tid)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(cleanPatch),
  }).catch(() => {});

  const cloudPromise = (async () => {
    if (!auth.currentUser) return;
    await updateDoc(doc(db, 'publicStores', slug, 'bankTransfers', tid), {
      ...cleanPatch,
      updatedAt: serverTimestamp(),
    });
  })().catch(() => {});

  await Promise.all([serverPromise, cloudPromise]);
}

export async function deleteBankTransferProof(
  storeSlug: string,
  transferId: string
): Promise<void> {
  const slug = sanitizeSlug(storeSlug);
  const tid = sanitizeId(transferId);
  if (!tid) return;

  const serverPromise = fetch(`/api/store/bank-transfers/${encodeURIComponent(tid)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  }).catch(() => {});

  const cloudPromise = (async () => {
    if (!auth.currentUser) return;
    await deleteDoc(doc(db, 'publicStores', slug, 'bankTransfers', tid));
  })().catch(() => {});

  await Promise.all([serverPromise, cloudPromise]);
}
