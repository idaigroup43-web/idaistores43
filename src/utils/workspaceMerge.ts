import type { AppDatabase, BusinessProfile, SyncableRecord } from '../types';

export const ONE_MIB_BYTES = 1_048_576;
/** Show proactive warning in UI when serialized payload reaches ~700 KB (approaching 1 MiB Firestore limit). */
export const PAYLOAD_WARN_BYTES = 700_000;
/** Hard safe client limit (firestore.rules enforces payload.size() <= 900000). */
export const MAX_CLOUD_PAYLOAD_CHARS = 860_000;

export type AnySyncRecord = SyncableRecord & Record<string, unknown>;

/**
 * All BusinessProfile array collections containing records uniquely identified by `id`.
 * Merged record-by-record using `id`, `updatedAt`, and soft-delete tombstones (`deleted: true`).
 */
export const SYNC_RECORD_ARRAY_KEYS: readonly (keyof BusinessProfile)[] = [
  'items',
  'parties',
  'invoices',
  'salesDocs',
  'payments',
  'expenses',
  'onlineOrders',
  'onlineFollowers',
  'onlineStoreNotifications',
  'discountCoupons',
  'categories',
  'partyGroups',
  'units',
  'conversions',
  'banks',
  'bankTransactions',
  'pettyCashWallets',
  'pettyCashTransactions',
  'cheques',
  'loanAccounts',
  'loanTransactions',
  'syncedUsers',
  'customRoles',
  'firms',
  'godownDetails',
  'stockTransfers',
  'deliveryCompanies',
  'deliveryCompanyPayments',
  'travelBookings',
  'travelPackages',
  'travelAirlinePortals',
  'travelPortalTxns',
  'travelSupplierBills',
  'travelVisaApplications',
  'restaurantTables',
  'restaurantMenu',
  'restaurantOrders',
  'restaurantKots',
  'printingServices',
  'printingJobs',
  'pizzaMenu',
  'pizzaOrders',
  'pizzaRiders',
  'pharmacyMedicines',
  'pharmacyBatches',
  'pharmacySales',
  'employees',
  'hrExpenseClaims',
  'employeeAssets',
  'payrollRuns',
  'loyaltyTransactions',
  'posShiftHistory',
  'deviceSessions',
];

export function estimateUtf8Bytes(input: string): number {
  if (!input) return 0;
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input).byteLength;
  }
  // Safe fallback for environments without TextEncoder
  let bytes = 0;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

export function isPayloadNearLimit(payload: string): boolean {
  return estimateUtf8Bytes(payload) >= PAYLOAD_WARN_BYTES || payload.length >= PAYLOAD_WARN_BYTES;
}

function getTs(rec: Partial<SyncableRecord> | undefined | null): number {
  if (!rec) return 0;
  const v = rec.updatedAt;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

function isRecordTombstone(rec: unknown): boolean {
  return Boolean(rec && typeof rec === 'object' && (rec as SyncableRecord).deleted === true);
}

/**
 * Compare two records ignoring volatile sync metadata (`updatedAt`, `deletedAt`)
 * so we only bump `updatedAt` on records that actually changed.
 */
function canonicalContentKey(rec: Record<string, unknown>): string {
  const clone: Record<string, unknown> = {};
  const keys = Object.keys(rec).sort();
  for (const k of keys) {
    if (k === 'updatedAt' || k === 'deletedAt') continue;
    clone[k] = rec[k];
  }
  try {
    return JSON.stringify(clone);
  } catch {
    return '';
  }
}

export function filterActiveRecords<T>(list: readonly T[] | undefined | null): T[] {
  if (!Array.isArray(list)) return [];
  return list.filter((rec) => !isRecordTombstone(rec));
}

/**
 * Returns a read-only view of a BusinessProfile with soft-deleted tombstones (`deleted: true`)
 * hidden from all active synced collections. The underlying raw DB keeps tombstones for sync.
 */
export function stripDeletedFromBusiness(biz: BusinessProfile): BusinessProfile {
  const clone: BusinessProfile = { ...biz };
  const mutable = clone as unknown as Record<string, unknown>;
  for (const key of SYNC_RECORD_ARRAY_KEYS) {
    const val = mutable[key];
    if (Array.isArray(val)) {
      const hasDeleted = val.some((rec) => isRecordTombstone(rec));
      if (hasDeleted) {
        mutable[key] = val.filter((rec) => !isRecordTombstone(rec));
      }
    }
  }
  return clone;
}

/**
 * Builds a minimal tombstone preserving `id`, `name`/`orderNo`/`invNo` for diagnostics,
 * and dropping heavy media (`image`, `images`, `attachments`, `paymentSlip`, `qrUrl`).
 */
export function toCompactTombstone<T extends SyncableRecord>(
  rec: T,
  deletedAt: number
): T {
  const raw = rec as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {
    id: raw.id,
    deleted: true,
    deletedAt,
    updatedAt: deletedAt,
  };
  if (typeof raw.name === 'string') out.name = raw.name;
  if (typeof raw.code === 'string') out.code = raw.code;
  if (typeof raw.invNo === 'string') out.invNo = raw.invNo;
  if (typeof raw.docNo === 'string') out.docNo = raw.docNo;
  if (typeof raw.orderNo === 'string') out.orderNo = raw.orderNo;
  if (typeof raw.type === 'string') out.type = raw.type;
  return out as T;
}

/**
 * Stamps `updatedAt` on newly added or modified records and converts records that were
 * actively removed (present & active in `prevBiz`, missing in `nextBiz`) into soft-delete
 * tombstones (`deleted: true`, `deletedAt`, `updatedAt`).
 *
 * Existing tombstones in `prevBiz` that are absent in `nextBiz` (for instance because the UI
 * operated on a filtered view) are preserved verbatim without bumping their timestamps.
 */
export function stampBizChanges(
  prevBiz: BusinessProfile,
  nextBiz: BusinessProfile,
  nowTs: number = Date.now()
): BusinessProfile {
  const safeNow = Math.max(1, Math.floor(nowTs));
  const out: BusinessProfile = { ...nextBiz };
  const prevMap = prevBiz as unknown as Record<string, unknown>;
  const nextMap = nextBiz as unknown as Record<string, unknown>;
  const outMap = out as unknown as Record<string, unknown>;
  let anyRecordChanged = false;

  for (const key of SYNC_RECORD_ARRAY_KEYS) {
    const prevVal = prevMap[key];
    const nextVal = nextMap[key];
    const prevArr = Array.isArray(prevVal) ? (prevVal as AnySyncRecord[]) : undefined;
    const nextArr = Array.isArray(nextVal) ? (nextVal as AnySyncRecord[]) : undefined;

    if (!prevArr && !nextArr) continue;
    if (prevVal === nextVal) continue;

    const prevById = new Map<string, AnySyncRecord>();
    if (prevArr) {
      for (const r of prevArr) {
        if (r && typeof r === 'object' && typeof r.id === 'string' && r.id) {
          prevById.set(r.id, r);
        }
      }
    }

    const nextIds = new Set<string>();
    const mergedArr: AnySyncRecord[] = [];
    let arrChanged = false;

    if (nextArr) {
      for (const r of nextArr) {
        if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) {
          continue;
        }
        if (nextIds.has(r.id)) continue;
        nextIds.add(r.id);

        const prevRec = prevById.get(r.id);
        if (!prevRec) {
          // Brand new record added locally
          const stamp = Math.max(safeNow, getTs(r));
          const created: Record<string, unknown> = { ...r, updatedAt: stamp };
          if (r.deleted === true) {
            created.deleted = true;
            created.deletedAt = typeof r.deletedAt === 'number' && r.deletedAt > 0 ? r.deletedAt : stamp;
          } else {
            delete created.deleted;
            delete created.deletedAt;
          }
          mergedArr.push(created as AnySyncRecord);
          arrChanged = true;
          continue;
        }

        // Record existed before: check whether content actually changed
        const prevDeleted = prevRec.deleted === true;
        const nextDeleted = r.deleted === true;

        if (!prevDeleted && nextDeleted) {
          const delTs = Math.max(safeNow, getTs(prevRec) + 1, getTs(r));
          mergedArr.push(toCompactTombstone(r, delTs));
          arrChanged = true;
          continue;
        }

        if (prevDeleted && !nextDeleted) {
          // Explicitly restored record
          const restoreTs = Math.max(safeNow, getTs(prevRec) + 1, getTs(r));
          const restored: Record<string, unknown> = { ...r, updatedAt: restoreTs };
          delete restored.deleted;
          delete restored.deletedAt;
          mergedArr.push(restored as AnySyncRecord);
          arrChanged = true;
          continue;
        }

        const prevSig = canonicalContentKey(prevRec);
        const nextSig = canonicalContentKey(r);
        if (prevSig !== nextSig) {
          const editTs = Math.max(safeNow, getTs(prevRec) + 1, getTs(r));
          mergedArr.push({
            ...r,
            updatedAt: editTs,
          });
          arrChanged = true;
        } else {
          // Unchanged: keep previous timestamp so another device's newer edit isn't falsely beaten
          if (prevRec.updatedAt !== undefined) {
            const preserved: Record<string, unknown> = { ...r, updatedAt: prevRec.updatedAt };
            if (prevRec.deleted === true) {
              preserved.deleted = true;
              if (prevRec.deletedAt !== undefined) preserved.deletedAt = prevRec.deletedAt;
            } else {
              delete preserved.deleted;
              delete preserved.deletedAt;
            }
            mergedArr.push(preserved as AnySyncRecord);
          } else {
            mergedArr.push(r);
          }
        }
      }
    }

    // Check records that were in prevBiz but missing from nextBiz
    if (prevArr) {
      for (const prevRec of prevArr) {
        if (!prevRec || typeof prevRec !== 'object' || typeof prevRec.id !== 'string' || !prevRec.id) {
          continue;
        }
        if (nextIds.has(prevRec.id)) continue;

        if (prevRec.deleted === true) {
          // Already a tombstone (hidden from UI) — preserve verbatim without bumping timestamp
          mergedArr.push(prevRec);
        } else {
          // Active record removed by user action -> convert to soft-delete tombstone
          const delTs = Math.max(safeNow, getTs(prevRec) + 1);
          mergedArr.push(toCompactTombstone(prevRec, delTs));
          arrChanged = true;
        }
      }
    }

    outMap[key] = mergedArr;
    if (arrChanged) anyRecordChanged = true;
  }

  // Bump business-level updatedAt only when something changed
  const prevBizTs = typeof prevBiz.updatedAt === 'number' ? prevBiz.updatedAt : 0;
  if (anyRecordChanged || prevBiz !== nextBiz) {
    out.updatedAt = Math.max(safeNow, prevBizTs);
  }
  return out;
}

/**
 * Pure per-record merge by unique `id`.
 * - Never deletes a record just because it is missing on one side (union of all IDs).
 * - If both sides contain the same `id`, the record with the newer `updatedAt` wins.
 * - Tie-breaker on identical `updatedAt`: prefer a tombstone only when its `deletedAt` >= peer `updatedAt`,
 *   otherwise prefer the peer with richer non-empty content (deterministic).
 */
export function mergeRecordArraysById<T extends SyncableRecord>(
  localList: readonly T[] | undefined | null,
  remoteList: readonly T[] | undefined | null
): { merged: T[]; changedFromLocal: boolean; changedFromRemote: boolean } {
  const localArr = Array.isArray(localList) ? localList : [];
  const remoteArr = Array.isArray(remoteList) ? remoteList : [];

  const mergedMap = new Map<string, T>();
  const localIds = new Set<string>();
  const remoteIds = new Set<string>();

  for (const r of localArr) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) continue;
    localIds.add(r.id);
    mergedMap.set(r.id, r);
  }

  let changedFromLocal = false;
  let changedFromRemote = false;

  for (const rem of remoteArr) {
    if (!rem || typeof rem !== 'object' || typeof rem.id !== 'string' || !rem.id) continue;
    remoteIds.add(rem.id);

    const loc = mergedMap.get(rem.id);
    if (!loc) {
      // Only exists on remote — keep it! Never delete because missing locally.
      mergedMap.set(rem.id, rem);
      changedFromLocal = true;
      continue;
    }

    const locTs = getTs(loc);
    const remTs = getTs(rem);

    if (remTs > locTs) {
      mergedMap.set(rem.id, rem);
      if (canonicalContentKey(loc as unknown as Record<string, unknown>) !== canonicalContentKey(rem as unknown as Record<string, unknown>)) {
        changedFromLocal = true;
      }
    } else if (locTs > remTs) {
      // Keep local winner
      if (canonicalContentKey(loc as unknown as Record<string, unknown>) !== canonicalContentKey(rem as unknown as Record<string, unknown>)) {
        changedFromRemote = true;
      }
    } else {
      // Equal timestamps (including legacy 0 vs 0):
      const locDel = loc.deleted === true;
      const remDel = rem.deleted === true;
      if (remDel && !locDel) {
        const remDelAt = typeof rem.deletedAt === 'number' ? rem.deletedAt : 0;
        if (remDelAt > 0 && remDelAt >= locTs && locTs === 0) {
          mergedMap.set(rem.id, rem);
          changedFromLocal = true;
        } else if (remDelAt > locTs) {
          mergedMap.set(rem.id, rem);
          changedFromLocal = true;
        } else {
          changedFromRemote = true;
        }
      } else if (locDel && !remDel) {
        const locDelAt = typeof loc.deletedAt === 'number' ? loc.deletedAt : 0;
        if (locDelAt > 0 && locDelAt >= remTs && remTs === 0) {
          changedFromRemote = true;
        } else if (locDelAt > remTs) {
          changedFromRemote = true;
        } else {
          mergedMap.set(rem.id, rem);
          changedFromLocal = true;
        }
      } else {
        const locSig = canonicalContentKey(loc as unknown as Record<string, unknown>);
        const remSig = canonicalContentKey(rem as unknown as Record<string, unknown>);
        if (locSig !== remSig) {
          // If local lacks media URL/data stripped for cloud payload, keep richer local record
          const locImg = String((loc as unknown as Record<string, unknown>).image || '');
          const remImg = String((rem as unknown as Record<string, unknown>).image || '');
          if (locImg && !remImg) {
            // keep local with its image
            changedFromRemote = true;
          } else if (remImg && !locImg) {
            mergedMap.set(rem.id, rem);
            changedFromLocal = true;
          } else {
            // Deterministic: keep local on exact tie
            changedFromRemote = true;
          }
        }
      }
    }
  }

  for (const id of localIds) {
    if (!remoteIds.has(id)) {
      changedFromRemote = true;
    }
  }

  return {
    merged: Array.from(mergedMap.values()),
    changedFromLocal,
    changedFromRemote,
  };
}

/**
 * Merges two BusinessProfile objects record-by-record across all synced collections.
 * Preserves local-only media (like compressed thumbnails stripped for cloud tier 2/3)
 * when the winning record's `image` is empty and the losing record has one.
 */
export function mergeBusinessProfiles(
  localBiz: BusinessProfile,
  remoteBiz: BusinessProfile
): { merged: BusinessProfile; changedFromLocal: boolean; changedFromRemote: boolean } {
  const localTs = typeof localBiz.updatedAt === 'number' ? localBiz.updatedAt : 0;
  const remoteTs = typeof remoteBiz.updatedAt === 'number' ? remoteBiz.updatedAt : 0;

  // Start with whichever profile has newer metadata for scalar fields
  const base = remoteTs > localTs ? { ...localBiz, ...remoteBiz } : { ...remoteBiz, ...localBiz };
  const baseMap = base as unknown as Record<string, unknown>;
  const localMap = localBiz as unknown as Record<string, unknown>;
  const remoteMap = remoteBiz as unknown as Record<string, unknown>;

  let changedFromLocal = false;
  let changedFromRemote = false;

  // Preserve non-empty logos if cloud stripped them due to payload size tier
  if (!base.logoUrl && localBiz.logoUrl) base.logoUrl = localBiz.logoUrl;
  if (!base.logoUrl && remoteBiz.logoUrl) base.logoUrl = remoteBiz.logoUrl;
  if (!base.signatureUrl && localBiz.signatureUrl) base.signatureUrl = localBiz.signatureUrl;
  if (!base.bannerUrl && localBiz.bannerUrl) base.bannerUrl = localBiz.bannerUrl;

  if (localBiz.onlineStore || remoteBiz.onlineStore) {
    const primary = remoteTs > localTs ? remoteBiz.onlineStore : localBiz.onlineStore;
    const secondary = remoteTs > localTs ? localBiz.onlineStore : remoteBiz.onlineStore;
    base.onlineStore = {
      ...(secondary || {}),
      ...(primary || {}),
      logo: primary?.logo || secondary?.logo || '',
    } as BusinessProfile['onlineStore'];
  }

  for (const key of SYNC_RECORD_ARRAY_KEYS) {
    const locVal = localMap[key];
    const remVal = remoteMap[key];
    if (!Array.isArray(locVal) && !Array.isArray(remVal)) continue;

    const { merged, changedFromLocal: cLoc, changedFromRemote: cRem } = mergeRecordArraysById(
      Array.isArray(locVal) ? (locVal as AnySyncRecord[]) : [],
      Array.isArray(remVal) ? (remVal as AnySyncRecord[]) : []
    );

    // Special safeguard for `items`: if cloud payload stripped `image`/`images` for size tier,
    // restore local image if the item is still active and timestamps didn't remove it.
    if (key === 'items') {
      const locItems = new Map<string, Record<string, unknown>>();
      for (const it of Array.isArray(locVal) ? (locVal as AnySyncRecord[]) : []) {
        if (it?.id) locItems.set(it.id, it);
      }
      baseMap[key] = merged.map((it) => {
        if (it.deleted === true) return it;
        const locIt = locItems.get(it.id);
        if (!locIt || locIt.deleted === true) return it;
        const next = { ...it };
        if (!next.image && typeof locIt.image === 'string' && locIt.image) {
          next.image = locIt.image;
        }
        if (
          (!Array.isArray(next.images) || next.images.length === 0) &&
          Array.isArray(locIt.images) &&
          locIt.images.length > 0
        ) {
          next.images = locIt.images;
        }
        return next;
      });
    } else {
      baseMap[key] = merged;
    }

    if (cLoc) changedFromLocal = true;
    // Ignore deviceSessions-only diffs for changedFromRemote so routine heartbeats
    // never trigger cross-desktop ping-pong writes of the full workspace doc.
    if (cRem && key !== 'deviceSessions') changedFromRemote = true;
  }

  // Merge string arrays (union, never drop on sync)
  const unionStrings = (a?: string[], b?: string[]): string[] | undefined => {
    if (!Array.isArray(a) && !Array.isArray(b)) return undefined;
    const set = new Set<string>([...(a || []), ...(b || [])]);
    return Array.from(set);
  };
  const mergedGodowns = unionStrings(localBiz.godowns, remoteBiz.godowns);
  if (mergedGodowns) base.godowns = mergedGodowns;
  const mergedAppliedStaff = unionStrings(
    localBiz.appliedStaffEventIds,
    remoteBiz.appliedStaffEventIds
  );
  if (mergedAppliedStaff) base.appliedStaffEventIds = mergedAppliedStaff.slice(-300);

  base.updatedAt = Math.max(localTs, remoteTs);

  return { merged: base, changedFromLocal, changedFromRemote };
}

function isBizCompletelyEmpty(b: BusinessProfile): boolean {
  const activeCount = (arr?: unknown[]) =>
    Array.isArray(arr) ? arr.filter((r) => !isRecordTombstone(r)).length : 0;
  return (
    activeCount(b.items) === 0 &&
    activeCount(b.parties) === 0 &&
    activeCount(b.invoices) === 0 &&
    activeCount(b.salesDocs) === 0 &&
    activeCount(b.payments) === 0 &&
    activeCount(b.expenses) === 0 &&
    activeCount(b.onlineOrders) === 0 &&
    activeCount(b.syncedUsers) === 0 &&
    activeCount(b.employees) === 0 &&
    activeCount(b.categories) === 0 &&
    activeCount(b.travelBookings) === 0 &&
    activeCount(b.travelVisaApplications) === 0
  );
}

function normBizName(name: string | undefined): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Merges two full AppDatabase snapshots safely across multiple devices.
 * - Unions all `businesses` by `biz.id` (never drops a business missing from one device).
 * - If both sides contain a single business with different auto-generated IDs and either
 *   share the same normalized name or one side is completely empty, merges them into ONE
 *   business so items/parties/invoices never get split across hidden duplicate companies.
 * - For businesses present on both sides, merges every record array by `id` + `updatedAt`.
 */
export function mergeWorkspaceDatabases(
  localDb: AppDatabase,
  remoteDb: AppDatabase
): { merged: AppDatabase; changedFromLocal: boolean; changedFromRemote: boolean } {
  const localBusinesses = Array.isArray(localDb.businesses) ? localDb.businesses : [];
  const remoteBusinesses = Array.isArray(remoteDb.businesses) ? remoteDb.businesses : [];

  // Special safeguard: collapse mismatched random IDs when both browsers represent the same single company
  if (
    localBusinesses.length === 1 &&
    remoteBusinesses.length === 1 &&
    localBusinesses[0]?.id &&
    remoteBusinesses[0]?.id &&
    localBusinesses[0].id !== remoteBusinesses[0].id
  ) {
    const loc = localBusinesses[0];
    const rem = remoteBusinesses[0];
    const locEmpty = isBizCompletelyEmpty(loc);
    const remEmpty = isBizCompletelyEmpty(rem);
    const sameName = Boolean(normBizName(loc.name) && normBizName(loc.name) === normBizName(rem.name));

    if (sameName || locEmpty || remEmpty) {
      const targetId = locEmpty && !remEmpty ? rem.id : remEmpty && !locEmpty ? loc.id : rem.id;
      const { merged, changedFromLocal, changedFromRemote } = mergeBusinessProfiles(loc, rem);
      const unified: BusinessProfile = {
        ...merged,
        id: targetId,
        name:
          !locEmpty && remEmpty
            ? loc.name
            : locEmpty && !remEmpty
              ? rem.name
              : (rem.updatedAt || 0) >= (loc.updatedAt || 0)
                ? rem.name || loc.name
                : loc.name || rem.name,
      };
      return {
        merged: {
          ...localDb,
          activeBizId: unified.id,
          auth: localDb.auth?.username ? localDb.auth : remoteDb.auth || localDb.auth,
          businesses: [unified],
        },
        changedFromLocal: changedFromLocal || loc.id !== unified.id,
        changedFromRemote: changedFromRemote || rem.id !== unified.id,
      };
    }
  }

  const mergedMap = new Map<string, BusinessProfile>();
  const localIds = new Set<string>();
  const remoteIds = new Set<string>();

  for (const b of localBusinesses) {
    if (!b?.id) continue;
    localIds.add(b.id);
    mergedMap.set(b.id, b);
  }

  let changedFromLocal = false;
  let changedFromRemote = false;

  for (const rem of remoteBusinesses) {
    if (!rem?.id) continue;
    remoteIds.add(rem.id);
    const loc = mergedMap.get(rem.id);
    if (!loc) {
      mergedMap.set(rem.id, rem);
      changedFromLocal = true;
    } else {
      const { merged, changedFromLocal: cLoc, changedFromRemote: cRem } = mergeBusinessProfiles(
        loc,
        rem
      );
      mergedMap.set(rem.id, merged);
      if (cLoc) changedFromLocal = true;
      if (cRem) changedFromRemote = true;
    }
  }

  for (const id of localIds) {
    if (!remoteIds.has(id)) changedFromRemote = true;
  }

  const mergedBusinesses = Array.from(mergedMap.values());
  const activeBizId = mergedMap.has(localDb.activeBizId)
    ? localDb.activeBizId
    : mergedMap.has(remoteDb.activeBizId)
      ? remoteDb.activeBizId
      : mergedBusinesses[0]?.id || localDb.activeBizId;

  return {
    merged: {
      ...localDb,
      activeBizId,
      auth: localDb.auth?.username ? localDb.auth : remoteDb.auth || localDb.auth,
      businesses: mergedBusinesses,
    },
    changedFromLocal,
    changedFromRemote,
  };
}
