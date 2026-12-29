import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db as firestoreDb, handleFirestoreError, OperationType } from '../firebase';
import { StaffLinkRecord, StaffSyncEventRecord, SyncedUserRecord } from '../types';

export function normalizeStaffEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

function stableEmailHash(email: string): string {
  const norm = normalizeStaffEmail(email);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

export function staffLinkDocId(mainOwnerUid: string, staffEmail: string): string {
  const safeUid = String(mainOwnerUid || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 44);
  const cleanEmail = normalizeStaffEmail(staffEmail);
  const slug = cleanEmail.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 36);
  const hash = stableEmailHash(cleanEmail);
  return `${safeUid}__${slug}__${hash}`.slice(0, 124);
}

function clip(val: string | undefined, max: number): string {
  return String(val || '').trim().slice(0, max);
}

export async function upsertStaffLinkRecord(params: {
  ownerUid: string;
  ownerEmail: string;
  mainBusinessName: string;
  bizId: string;
  userRec: SyncedUserRecord;
}): Promise<StaffLinkRecord | null> {
  const cleanStaffEmail = normalizeStaffEmail(params.userRec.email);
  const cleanOwnerEmail = normalizeStaffEmail(params.ownerEmail);
  if (!cleanStaffEmail || !cleanStaffEmail.includes('@') || !params.ownerUid || !cleanOwnerEmail) {
    return null;
  }

  const linkId = staffLinkDocId(params.ownerUid, cleanStaffEmail);
  const path = `staffLinks/${linkId}`;
  const ref = doc(firestoreDb, 'staffLinks', linkId);

  const firmMode: 'all' | 'specific' =
    params.userRec.firmMode === 'specific' ? 'specific' : 'all';
  const businessMode: 'all' | 'specific' =
    params.userRec.businessMode === 'specific' ? 'specific' : 'all';
  const allowedBizMode: 'all' | 'specific' =
    params.userRec.allowedBizMode === 'specific' ? 'specific' : 'all';
  const godownMode: 'all' | 'specific' =
    params.userRec.godownMode === 'specific' ? 'specific' : 'all';

  const allowedFirmIdsCsv = clip((params.userRec.allowedFirmIds || []).join(','), 800);
  const allowedBusinessUnitsCsv = clip((params.userRec.allowedBusinessUnits || []).join(','), 400);
  const allowedBizIdsCsv = clip((params.userRec.allowedBizIds || []).join(','), 400);
  const godownsList =
    params.userRec.godowns && params.userRec.godowns.length > 0
      ? params.userRec.godowns
      : params.userRec.godown
        ? [params.userRec.godown]
        : [];
  const godownsCsv = clip(godownsList.join(','), 800);

  const mutableFields = {
    mainBusinessName: clip(params.mainBusinessName || 'Main Business', 160),
    bizId: clip(params.bizId || 'b1', 64) || 'b1',
    staffName: clip(params.userRec.name || cleanStaffEmail, 120) || 'Staff User',
    staffEmail: clip(cleanStaffEmail, 120),
    userId: clip(params.userRec.userId || cleanStaffEmail.split('@')[0], 80) || 'staff',
    phone: clip(params.userRec.phone, 40),
    roleId: clip(params.userRec.roleId || 'builtin-salesman', 80) || 'builtin-salesman',
    roleName: clip(params.userRec.roleName || 'Staff', 80) || 'Staff',
    firmMode,
    allowedFirmIdsCsv,
    businessMode,
    allowedBusinessUnitsCsv,
    allowedBizMode,
    allowedBizIdsCsv,
    godownMode,
    godownsCsv,
    active: params.userRec.active !== false,
  };

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        linkId,
        mainOwnerUid: clip(params.ownerUid, 128),
        mainOwnerEmail: clip(cleanOwnerEmail, 120),
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: linkId,
      linkId,
      mainOwnerUid: params.ownerUid,
      mainOwnerEmail: cleanOwnerEmail,
      ...mutableFields,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteStaffLinkRecord(
  mainOwnerUid: string,
  staffEmail: string
): Promise<void> {
  const cleanEmail = normalizeStaffEmail(staffEmail);
  if (!mainOwnerUid || !cleanEmail || !cleanEmail.includes('@')) return;
  const linkId = staffLinkDocId(mainOwnerUid, cleanEmail);
  const path = `staffLinks/${linkId}`;
  const ref = doc(firestoreDb, 'staffLinks', linkId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function mapDocToStaffLink(id: string, data: Record<string, unknown>): StaffLinkRecord {
  return {
    id,
    linkId: String(data.linkId || id),
    mainOwnerUid: String(data.mainOwnerUid || ''),
    mainOwnerEmail: normalizeStaffEmail(String(data.mainOwnerEmail || '')),
    mainBusinessName: String(data.mainBusinessName || ''),
    bizId: String(data.bizId || ''),
    staffName: String(data.staffName || ''),
    staffEmail: normalizeStaffEmail(String(data.staffEmail || '')),
    userId: String(data.userId || ''),
    phone: String(data.phone || ''),
    roleId: String(data.roleId || ''),
    roleName: String(data.roleName || ''),
    firmMode: data.firmMode === 'specific' ? 'specific' : 'all',
    allowedFirmIdsCsv: String(data.allowedFirmIdsCsv || ''),
    businessMode: data.businessMode === 'specific' ? 'specific' : 'all',
    allowedBusinessUnitsCsv: String(data.allowedBusinessUnitsCsv || ''),
    allowedBizMode: data.allowedBizMode === 'specific' ? 'specific' : 'all',
    allowedBizIdsCsv: String(data.allowedBizIdsCsv || ''),
    godownMode: data.godownMode === 'specific' ? 'specific' : 'all',
    godownsCsv: String(data.godownsCsv || ''),
    active: data.active !== false,
  };
}

export function subscribeStaffLinksForEmail(
  staffEmail: string,
  onChange: (links: StaffLinkRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const cleanEmail = normalizeStaffEmail(staffEmail);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    onChange([]);
    return () => {};
  }
  const path = 'staffLinks';
  const q = query(
    collection(firestoreDb, path),
    where('staffEmail', '==', cleanEmail),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        mapDocToStaffLink(d.id, d.data() as Record<string, unknown>)
      );
      onChange(list);
    },
    (err) => {
      if (onError) onError(err);
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Error surfaced cleanly via logger & optional callback
      }
    }
  );
}

export async function pushStaffSyncEvent(
  mainOwnerUid: string,
  params: {
    eventId: string;
    staffUid: string;
    staffEmail: string;
    staffUserId: string;
    staffName: string;
    bizId: string;
    payloadJson: string;
    clientCreatedAt?: number;
  }
): Promise<void> {
  const safeEventId = String(params.eventId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 124);
  if (!mainOwnerUid || !safeEventId || !params.staffUid || !params.staffEmail) return;
  if (params.payloadJson.length < 2 || params.payloadJson.length > 119_500) {
    throw new Error('Staff sync delta exceeded allowed cloud event size limit.');
  }
  const path = `workspaces/${mainOwnerUid}/staffEvents/${safeEventId}`;
  const ref = doc(firestoreDb, 'workspaces', mainOwnerUid, 'staffEvents', safeEventId);
  try {
    await setDoc(ref, {
      eventId: safeEventId,
      mainOwnerUid: clip(mainOwnerUid, 128),
      staffUid: clip(params.staffUid, 128),
      staffEmail: clip(normalizeStaffEmail(params.staffEmail), 120),
      staffUserId: clip(params.staffUserId || 'staff', 80),
      staffName: clip(params.staffName || 'Staff User', 120),
      bizId: clip(params.bizId || 'b1', 64),
      kind: 'biz_delta',
      payloadJson: params.payloadJson,
      status: 'pending',
      clientCreatedAt: Math.max(0, Math.floor(params.clientCreatedAt ?? Date.now())),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribePendingStaffEvents(
  mainOwnerUid: string,
  onChange: (events: StaffSyncEventRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!mainOwnerUid) {
    onChange([]);
    return () => {};
  }
  const path = `workspaces/${mainOwnerUid}/staffEvents`;
  const q = query(
    collection(firestoreDb, 'workspaces', mainOwnerUid, 'staffEvents'),
    where('status', '==', 'pending'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: StaffSyncEventRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            eventId: String(data.eventId || d.id),
            mainOwnerUid: String(data.mainOwnerUid || mainOwnerUid),
            staffUid: String(data.staffUid || ''),
            staffEmail: normalizeStaffEmail(String(data.staffEmail || '')),
            staffUserId: String(data.staffUserId || ''),
            staffName: String(data.staffName || ''),
            bizId: String(data.bizId || ''),
            kind: 'biz_delta' as const,
            payloadJson: String(data.payloadJson || ''),
            status: (data.status === 'applied' ? 'applied' : 'pending') as
              | 'pending'
              | 'applied',
            clientCreatedAt: Number(data.clientCreatedAt || 0),
          };
        })
        .sort((a, b) => a.clientCreatedAt - b.clientCreatedAt);
      onChange(list);
    },
    (err) => {
      if (onError) onError(err);
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Error surfaced cleanly via logger & optional callback
      }
    }
  );
}

export async function markStaffEventApplied(
  mainOwnerUid: string,
  eventId: string
): Promise<void> {
  if (!mainOwnerUid || !eventId) return;
  const path = `workspaces/${mainOwnerUid}/staffEvents/${eventId}`;
  const ref = doc(firestoreDb, 'workspaces', mainOwnerUid, 'staffEvents', eventId);
  try {
    await updateDoc(ref, {
      status: 'applied',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
