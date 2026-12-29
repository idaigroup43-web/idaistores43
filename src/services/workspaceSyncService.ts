import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth as firestoreAuth, db as firestoreDb, handleFirestoreError, OperationType } from '../firebase';
import { AppDatabase, AttachmentRecord } from '../types';
import { normalizeStaffEmail } from './staffLinkService';
import {
  estimateUtf8Bytes,
  MAX_CLOUD_PAYLOAD_CHARS,
  mergeWorkspaceDatabases,
  ONE_MIB_BYTES,
  PAYLOAD_WARN_BYTES,
  toCompactTombstone,
} from '../utils/workspaceMerge';

export { MAX_CLOUD_PAYLOAD_CHARS, ONE_MIB_BYTES, PAYLOAD_WARN_BYTES };

const cloudDocExistsCache = new Set<string>();
/**
 * Download-before-write gate: a UID is only added here after a SUCCESSFUL cloud download
 * (`fetchWorkspaceSnapshotFromCloud`). Never add on error/offline so stale local state can
 * never overwrite cloud records.
 */
const cloudDownloadedUids = new Set<string>();

export function isWorkspaceCloudDownloaded(uid: string | undefined | null): boolean {
  return Boolean(uid && cloudDownloadedUids.has(uid));
}

export function clearWorkspaceCloudDownloaded(uid?: string | null): void {
  if (!uid) {
    cloudDownloadedUids.clear();
    return;
  }
  cloudDownloadedUids.delete(uid);
}

function tsStorageKey(scopeKey: string): string {
  return `${scopeKey}_cloud_ts`;
}

export function getLocalWorkspaceTimestamp(scopeKey: string): number {
  try {
    const raw = localStorage.getItem(tsStorageKey(scopeKey));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export function setLocalWorkspaceTimestamp(scopeKey: string, ts: number): void {
  try {
    localStorage.setItem(tsStorageKey(scopeKey), String(Math.max(0, Math.floor(ts))));
  } catch {
    // ignore quota errors
  }
}

function stripHeavyAttachments(
  attachments?: AttachmentRecord[],
  maxChars = 2000
): AttachmentRecord[] | undefined {
  if (!attachments || attachments.length === 0) return attachments;
  return attachments.map((att) => ({
    ...att,
    dataUrl: att.dataUrl && att.dataUrl.length > maxChars ? '' : att.dataUrl,
  }));
}

export function collectActiveStaffEmails(appDb: AppDatabase): string[] {
  const seen = new Set<string>();
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const biz of appDb.businesses || []) {
    for (const u of biz.syncedUsers || []) {
      if (u.deleted === true) continue;
      if (u.active === false) continue;
      const clean = normalizeStaffEmail(u.email || '');
      if (clean && clean.length >= 3 && clean.length <= 120 && emailRe.test(clean)) {
        seen.add(clean);
      }
    }
  }
  return Array.from(seen).slice(0, 50);
}

/**
 * Detects whether a local DB is still identical to the hardcoded initial/fresh seed
 * (so a fresh or un-synced browser never overwrites real Cloud data or shows old seed banks).
 */
export function isLikelyUntouchedSeedDb(appDb: AppDatabase | null | undefined): boolean {
  if (!appDb || !Array.isArray(appDb.businesses) || appDb.businesses.length === 0) {
    return true;
  }
  if (appDb.businesses.length > 1) return false;
  const b = appDb.businesses[0];
  const hasStaff = (b.syncedUsers || []).length > 0;
  const hasPayments = (b.payments || []).length > 0;
  const hasExpenses = (b.expenses || []).length > 0;
  const hasSalesDocs = (b.salesDocs || []).length > 0;
  const hasOtherRealData =
    (b.categories || []).length > 0 ||
    (b.godownDetails || []).length > 0 ||
    (b.onlineOrders || []).length > 0 ||
    (b.employees || []).length > 0 ||
    (b.posShiftHistory || []).length > 0 ||
    (b.travelBookings || []).length > 0 ||
    (b.travelVisaApplications || []).length > 0;
  if (hasStaff || hasPayments || hasExpenses || hasSalesDocs || hasOtherRealData) return false;

  // Owner default demo seed (`IDAI STORES 43 PAK`) has 4 hardcoded bank names and <=4 demo invoices
  if (b.name === 'IDAI STORES 43 PAK') {
    const bankNames = new Set((b.banks || []).map((bk) => bk.name));
    const isSeedBanks =
      bankNames.size <= 4 &&
      (b.banks || []).every((bk) =>
        [
          'IDAI STORE INVEST ACCOUNT',
          'PURCHASING ACCOUNT',
          'VISION GLOBAL ENTERPRISE',
          'UBL MACHINE',
        ].includes(bk.name)
      );
    const invIds = new Set((b.invoices || []).map((inv) => inv.id));
    const onlyDemoInvoices =
      invIds.size <= 4 &&
      Array.from(invIds).every((id) =>
        ['v1', 'v2', 'v3', 'v4', 'inv-1', 'inv-2', 'inv-3', 'inv-4'].includes(id)
      );
    if (isSeedBanks && onlyDemoInvoices) return true;
  }

  // Fresh blank business with 0 invoices/items/parties/1 default Cash Counter bank
  if (
    (b.invoices || []).length === 0 &&
    (b.items || []).length === 0 &&
    (b.parties || []).length === 0 &&
    (b.banks || []).length <= 1
  ) {
    return true;
  }

  return false;
}

export interface SerializedCloudWorkspaceResult {
  payload: string | null;
  chars: number;
  bytes: number;
  nearLimit: boolean;
  tier: 1 | 2 | 3;
  strippedMedia: boolean;
  trimmedArchive: boolean;
}

export function serializeWorkspaceForCloudDetailed(
  appDb: AppDatabase
): SerializedCloudWorkspaceResult {
  // Always keep tombstones tiny so soft-deletes propagate reliably without bloating payload.
  const buildTier = (tier: 1 | 2 | 3): AppDatabase => ({
    ...appDb,
    businesses: (appDb.businesses || []).map((biz) => {
      const stripAllMedia = tier >= 2;
      const trimArchives = tier >= 3;
      const maxLogo = stripAllMedia ? 0 : 25_000;
      const maxItemImg = stripAllMedia ? 0 : 12_000;
      const maxAtt = stripAllMedia ? 0 : 1500;

      const isHttpUrl = (val?: string) => Boolean(val && /^https?:\/\//i.test(val.trim()));
      const cleanLogo = (val?: string) =>
        val && !isHttpUrl(val) && (stripAllMedia || val.length > maxLogo) ? '' : val;

      return {
        ...biz,
        logoUrl: cleanLogo(biz.logoUrl),
        signatureUrl: cleanLogo(biz.signatureUrl),
        bannerUrl: cleanLogo(biz.bannerUrl),
        onlineStore: biz.onlineStore
          ? {
              ...biz.onlineStore,
              logo: cleanLogo(biz.onlineStore.logo),
            }
          : biz.onlineStore,
        items: (biz.items || []).map((it) => {
          if (it.deleted === true) {
            return toCompactTombstone(it, it.deletedAt || it.updatedAt || Date.now());
          }
          return {
            ...it,
            image:
              it.image && !isHttpUrl(it.image) && (stripAllMedia || it.image.length > maxItemImg)
                ? ''
                : it.image,
            images: Array.isArray(it.images)
              ? it.images.filter(
                  (img) =>
                    typeof img === 'string' &&
                    (isHttpUrl(img) || (!stripAllMedia && img.length <= maxItemImg))
                )
              : it.images,
          };
        }),
        onlineStoreNotifications: (trimArchives
          ? (biz.onlineStoreNotifications || []).slice(0, 40)
          : biz.onlineStoreNotifications || []
        ).map((ntf) => {
          if (ntf.deleted === true) {
            return toCompactTombstone(ntf, ntf.deletedAt || ntf.updatedAt || Date.now());
          }
          return {
            ...ntf,
            productImage:
              ntf.productImage &&
              !isHttpUrl(ntf.productImage) &&
              (stripAllMedia || ntf.productImage.length > maxItemImg)
                ? ''
                : ntf.productImage,
          };
        }),
        invoices: (biz.invoices || []).map((inv) => {
          if (inv.deleted === true) {
            return toCompactTombstone(inv, inv.deletedAt || inv.updatedAt || Date.now());
          }
          return {
            ...inv,
            attachments: stripHeavyAttachments(inv.attachments, maxAtt),
          };
        }),
        salesDocs: (biz.salesDocs || []).map((docRec) => {
          if (docRec.deleted === true) {
            return toCompactTombstone(docRec, docRec.deletedAt || docRec.updatedAt || Date.now());
          }
          return {
            ...docRec,
            attachments: stripHeavyAttachments(docRec.attachments, maxAtt),
          };
        }),
        expenses: (biz.expenses || []).map((exp) => {
          if (exp.deleted === true) {
            return toCompactTombstone(exp, exp.deletedAt || exp.updatedAt || Date.now());
          }
          return {
            ...exp,
            attachments: stripHeavyAttachments(exp.attachments, maxAtt),
          };
        }),
        parties: (biz.parties || []).map((p) =>
          p.deleted === true ? toCompactTombstone(p, p.deletedAt || p.updatedAt || Date.now()) : p
        ),
        onlineOrders: (biz.onlineOrders || []).map((o) => {
          if (o.deleted === true) {
            return toCompactTombstone(o, o.deletedAt || o.updatedAt || Date.now());
          }
          return stripAllMedia && o.paymentSlip ? { ...o, paymentSlip: '' } : o;
        }),
        recycleBin: trimArchives ? (biz.recycleBin || []).slice(-20) : biz.recycleBin,
        posShiftHistory: trimArchives
          ? (biz.posShiftHistory || []).slice(-40)
          : biz.posShiftHistory,
        bankTransactions: trimArchives
          ? (biz.bankTransactions || []).slice(-400)
          : biz.bankTransactions,
      };
    }),
  });

  for (const tier of [1, 2, 3] as const) {
    try {
      const serialized = JSON.stringify(buildTier(tier));
      const bytes = estimateUtf8Bytes(serialized);
      if (serialized.length <= MAX_CLOUD_PAYLOAD_CHARS && bytes <= MAX_CLOUD_PAYLOAD_CHARS) {
        return {
          payload: serialized,
          chars: serialized.length,
          bytes,
          nearLimit: bytes >= PAYLOAD_WARN_BYTES,
          tier,
          strippedMedia: tier >= 2,
          trimmedArchive: tier >= 3,
        };
      }
      if (tier === 3) {
        return {
          payload: null,
          chars: serialized.length,
          bytes,
          nearLimit: true,
          tier: 3,
          strippedMedia: true,
          trimmedArchive: true,
        };
      }
    } catch {
      return {
        payload: null,
        chars: 0,
        bytes: 0,
        nearLimit: false,
        tier,
        strippedMedia: false,
        trimmedArchive: false,
      };
    }
  }
  return {
    payload: null,
    chars: 0,
    bytes: 0,
    nearLimit: false,
    tier: 3,
    strippedMedia: true,
    trimmedArchive: true,
  };
}

export function serializeWorkspaceForCloud(appDb: AppDatabase): string | null {
  return serializeWorkspaceForCloudDetailed(appDb).payload;
}

export interface CloudWorkspaceFetchResult {
  exists: boolean;
  clientUpdatedAt: number;
  db: AppDatabase | null;
  bytes?: number;
  nearLimit?: boolean;
}

function parseWorkspaceDoc(
  data: { payload?: string; clientUpdatedAt?: number } | undefined
): CloudWorkspaceFetchResult {
  const clientUpdatedAt =
    typeof data?.clientUpdatedAt === 'number' && Number.isFinite(data.clientUpdatedAt)
      ? data.clientUpdatedAt
      : 0;
  if (!data?.payload || typeof data.payload !== 'string') {
    return { exists: true, clientUpdatedAt, db: null, bytes: 0, nearLimit: false };
  }
  const bytes = estimateUtf8Bytes(data.payload);
  const nearLimit = bytes >= PAYLOAD_WARN_BYTES;
  try {
    const parsed = JSON.parse(data.payload) as AppDatabase;
    if (!parsed || !Array.isArray(parsed.businesses) || parsed.businesses.length === 0) {
      return { exists: true, clientUpdatedAt, db: null, bytes, nearLimit };
    }
    return { exists: true, clientUpdatedAt, db: parsed, bytes, nearLimit };
  } catch {
    return { exists: true, clientUpdatedAt, db: null, bytes, nearLimit };
  }
}

export async function fetchWorkspaceSnapshotFromCloud(
  user: User
): Promise<CloudWorkspaceFetchResult> {
  if (!firestoreAuth.currentUser || firestoreAuth.currentUser.uid !== user.uid) {
    throw new Error('AUTH_SESSION_CHANGED');
  }
  const path = `workspaces/${user.uid}`;
  const ref = doc(firestoreDb, 'workspaces', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!firestoreAuth.currentUser || firestoreAuth.currentUser.uid !== user.uid) {
      throw new Error('AUTH_SESSION_CHANGED');
    }
    // Mark downloaded ONLY after getDoc succeeds!
    cloudDownloadedUids.add(user.uid);
    if (!snap.exists()) {
      cloudDocExistsCache.delete(user.uid);
      return { exists: false, clientUpdatedAt: 0, db: null, bytes: 0, nearLimit: false };
    }
    cloudDocExistsCache.add(user.uid);
    return parseWorkspaceDoc(
      snap.data() as { payload?: string; clientUpdatedAt?: number } | undefined
    );
  } catch (err) {
    if (
      (err instanceof Error && err.message === 'AUTH_SESSION_CHANGED') ||
      !firestoreAuth.currentUser ||
      firestoreAuth.currentUser.uid !== user.uid
    ) {
      throw new Error('AUTH_SESSION_CHANGED');
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeWorkspaceByOwnerUid(
  ownerUid: string,
  onChange: (result: CloudWorkspaceFetchResult) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!ownerUid) {
    onChange({ exists: false, clientUpdatedAt: 0, db: null, bytes: 0, nearLimit: false });
    return () => {};
  }
  const path = `workspaces/${ownerUid}`;
  const ref = doc(firestoreDb, 'workspaces', ownerUid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        cloudDocExistsCache.delete(ownerUid);
        onChange({ exists: false, clientUpdatedAt: 0, db: null, bytes: 0, nearLimit: false });
        return;
      }
      cloudDocExistsCache.add(ownerUid);
      onChange(
        parseWorkspaceDoc(
          snap.data() as { payload?: string; clientUpdatedAt?: number } | undefined
        )
      );
    },
    (err) => {
      if (onError) onError(err);
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch {
        // Error surfaced cleanly via logger & optional callback
      }
    }
  );
}

export function isFirestoreQuotaError(err: unknown): boolean {
  if (!err) return false;
  const anyErr = err as { code?: unknown; message?: unknown };
  const code = typeof anyErr.code === 'string' ? anyErr.code : '';
  if (code === 'resource-exhausted') return true;
  const msg =
    err instanceof Error
      ? err.message
      : typeof anyErr.message === 'string'
        ? anyErr.message
        : String(err);
  return /quota\s*limit\s*exceeded|quota\s*exceeded|resource[-_ ]exhausted|free daily .* units/i.test(
    msg
  );
}

export interface PushWorkspaceResult {
  ok: boolean;
  reason?: string;
  skippedNoOp?: boolean;
  quotaExceeded?: boolean;
  chars?: number;
  bytes?: number;
  nearLimit?: boolean;
  strippedMedia?: boolean;
  trimmedArchive?: boolean;
  mergedDb?: AppDatabase;
  mergedFromCloud?: boolean;
  changedFromRemote?: boolean;
  finalClientUpdatedAt?: number;
}

/**
 * Safely writes workspace state to Firestore using:
 * 1. Download-before-write gate: rejects write if initial cloud download has not completed.
 * 2. Read-before-write atomic transaction: reads the latest cloud doc, merges per-record
 *    by unique `id` and `updatedAt` (with `deleted: true` tombstones), skips no-op writes,
 *    and writes back only when content actually changed.
 * 3. Payload size reporting & proactive 1 MiB warning flag.
 */
export async function pushWorkspaceSnapshotToCloud(
  user: User,
  accountType: 'owner' | 'customer' | 'demo',
  appDb: AppDatabase,
  clientUpdatedAt: number,
  options?: { allowWithoutInitialDownload?: boolean }
): Promise<PushWorkspaceResult> {
  if (!user.emailVerified || !user.email) {
    return { ok: false, reason: 'unverified' };
  }
  if (!firestoreAuth.currentUser || firestoreAuth.currentUser.uid !== user.uid) {
    return { ok: false, reason: 'auth-changed' };
  }
  if (!options?.allowWithoutInitialDownload && !cloudDownloadedUids.has(user.uid)) {
    return { ok: false, reason: 'not-hydrated' };
  }

  const path = `workspaces/${user.uid}`;
  const ref = doc(firestoreDb, 'workspaces', user.uid);
  const safeEmail = user.email.trim().toLowerCase();

  try {
    const txResult = await runTransaction(firestoreDb, async (tx) => {
      const snap = await tx.get(ref);
      const existingData = snap.exists()
        ? (snap.data() as
            | {
                payload?: string;
                clientUpdatedAt?: number;
                accountType?: string;
                staffEmails?: string[];
              }
            | undefined)
        : undefined;
      let workingDb: AppDatabase = appDb;
      let mergedFromCloud = false;
      let changedFromRemote = true;
      let cloudTs = 0;

      if (snap.exists()) {
        cloudDocExistsCache.add(user.uid);
        const parsedCloud = parseWorkspaceDoc(existingData);
        cloudTs = parsedCloud.clientUpdatedAt || 0;
        if (parsedCloud.db) {
          const cloudIsSeed = isLikelyUntouchedSeedDb(parsedCloud.db);
          const localIsSeed = isLikelyUntouchedSeedDb(appDb);
          if (!(cloudIsSeed && !localIsSeed)) {
            const mergeRes = mergeWorkspaceDatabases(appDb, parsedCloud.db);
            workingDb = mergeRes.merged;
            mergedFromCloud = mergeRes.changedFromLocal;
            changedFromRemote = mergeRes.changedFromRemote;
          }
        }
      } else {
        cloudDocExistsCache.delete(user.uid);
      }

      const detail = serializeWorkspaceForCloudDetailed(workingDb);
      if (!detail.payload) {
        return {
          ok: false as const,
          reason: 'size-limit',
          chars: detail.chars,
          bytes: detail.bytes,
          nearLimit: true,
        };
      }

      const staffEmails = collectActiveStaffEmails(workingDb);
      const finalTs = Math.max(Math.floor(clientUpdatedAt), cloudTs + 1);

      if (snap.exists() && existingData) {
        const existingStaff = Array.isArray(existingData.staffEmails)
          ? [...existingData.staffEmails].sort()
          : [];
        const nextStaff = [...staffEmails].sort();
        const staffUnchanged =
          existingStaff.length === nextStaff.length &&
          existingStaff.every((email, idx) => email === nextStaff[idx]);
        if (
          existingData.payload === detail.payload &&
          existingData.accountType === accountType &&
          staffUnchanged
        ) {
          return {
            ok: true as const,
            skippedNoOp: true,
            chars: detail.chars,
            bytes: detail.bytes,
            nearLimit: detail.nearLimit,
            strippedMedia: detail.strippedMedia,
            trimmedArchive: detail.trimmedArchive,
            mergedDb: workingDb,
            mergedFromCloud,
            changedFromRemote: false,
            finalClientUpdatedAt: cloudTs || finalTs,
          };
        }
      }

      if (!snap.exists()) {
        tx.set(ref, {
          uid: user.uid,
          email: safeEmail,
          accountType,
          payload: detail.payload,
          staffEmails,
          clientUpdatedAt: finalTs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        cloudDocExistsCache.add(user.uid);
      } else {
        tx.update(ref, {
          accountType,
          payload: detail.payload,
          staffEmails,
          clientUpdatedAt: finalTs,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        ok: true as const,
        chars: detail.chars,
        bytes: detail.bytes,
        nearLimit: detail.nearLimit,
        strippedMedia: detail.strippedMedia,
        trimmedArchive: detail.trimmedArchive,
        mergedDb: workingDb,
        mergedFromCloud,
        changedFromRemote,
        finalClientUpdatedAt: finalTs,
      };
    });

    cloudDownloadedUids.add(user.uid);
    return txResult;
  } catch (err) {
    if (!firestoreAuth.currentUser || firestoreAuth.currentUser.uid !== user.uid) {
      return { ok: false, reason: 'auth-changed' };
    }
    if (isFirestoreQuotaError(err)) {
      return { ok: false, reason: 'quota-exceeded', quotaExceeded: true };
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Explicitly downloads the latest cloud snapshot and merges it into the supplied local DB.
 * Used by the manual "Pull Cloud Data" button in Sync & Share.
 */
export async function pullAndMergeWorkspaceFromCloud(
  user: User,
  localDb: AppDatabase
): Promise<{
  exists: boolean;
  mergedDb: AppDatabase;
  changedFromLocal: boolean;
  changedFromRemote: boolean;
  clientUpdatedAt: number;
  bytes: number;
  nearLimit: boolean;
}> {
  const res = await fetchWorkspaceSnapshotFromCloud(user);
  if (!res.exists || !res.db) {
    return {
      exists: res.exists,
      mergedDb: localDb,
      changedFromLocal: false,
      changedFromRemote: false,
      clientUpdatedAt: res.clientUpdatedAt,
      bytes: res.bytes || 0,
      nearLimit: Boolean(res.nearLimit),
    };
  }
  const cloudIsSeed = isLikelyUntouchedSeedDb(res.db);
  const localIsSeed = isLikelyUntouchedSeedDb(localDb);
  if (cloudIsSeed && !localIsSeed) {
    return {
      exists: true,
      mergedDb: localDb,
      changedFromLocal: false,
      changedFromRemote: true,
      clientUpdatedAt: res.clientUpdatedAt,
      bytes: res.bytes || 0,
      nearLimit: Boolean(res.nearLimit),
    };
  }
  if (localIsSeed && !cloudIsSeed) {
    return {
      exists: true,
      mergedDb: res.db,
      changedFromLocal: true,
      changedFromRemote: false,
      clientUpdatedAt: res.clientUpdatedAt,
      bytes: res.bytes || 0,
      nearLimit: Boolean(res.nearLimit),
    };
  }
  const mergeRes = mergeWorkspaceDatabases(localDb, res.db);
  return {
    exists: true,
    mergedDb: mergeRes.merged,
    changedFromLocal: mergeRes.changedFromLocal,
    changedFromRemote: mergeRes.changedFromRemote,
    clientUpdatedAt: res.clientUpdatedAt,
    bytes: res.bytes || 0,
    nearLimit: Boolean(res.nearLimit),
  };
}
