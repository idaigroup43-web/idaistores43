import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { todayStr } from '../data/store';

export const OWNER_ADMIN_EMAIL = 'idaistores43@gmail.com';

export type LicensePlan = 'starter' | 'pro' | 'enterprise' | 'lifetime';
export type LicenseStatus = 'active' | 'suspended';
export type LicenseAccountType = 'main' | 'user';

export interface CustomerLicense {
  id: string;
  email: string;
  customerName: string;
  businessName: string;
  phone?: string;
  plan: LicensePlan;
  status: LicenseStatus;
  expiresAt: string; // YYYY-MM-DD or '' for lifetime
  maxDevices: number;
  notes?: string;
  accountType?: LicenseAccountType;
  parentMainEmail?: string;
  roleLabel?: string;
  parentStatus?: LicenseStatus;
  parentExpiresAt?: string;
  registeredByEmail: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LicensingSupportConfig {
  supportName: string;
  supportWhatsApp: string;
  supportEmail: string;
  pricingNote: string;
  demoDurationDays: number;
}

export interface DemoTrialRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  businessId?: string;
  businessName?: string;
  ownerName?: string;
  phone?: string;
  durationDays: number;
  status: 'active' | 'revoked';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserProfileRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  licenseId: string;
  lastLoginAt: string;
  businessId?: string;
  businessName?: string;
  ownerName?: string;
  phone?: string;
  setupCompleted?: boolean;
  accountType?: 'owner' | 'customer' | 'demo';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_SUPPORT_CONFIG: LicensingSupportConfig = {
  supportName: 'Software Licensing Desk',
  supportWhatsApp: '',
  supportEmail: OWNER_ADMIN_EMAIL,
  pricingNote:
    'Contact administrator to register your Google email and activate a commercial software license.',
  demoDurationDays: 7,
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase().slice(0, 120);
}

export function isOwnerAdminUser(email?: string | null): boolean {
  if (!email) return false;
  return normalizeEmail(email) === OWNER_ADMIN_EMAIL;
}

/**
 * Produces a deterministic, collision-free Firestore document ID matching ^[a-zA-Z0-9_\-]+$
 * and <= 128 characters.
 */
export function emailToLicenseDocId(email: string): string {
  const clean = normalizeEmail(email);
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const id = `lic_${b64url}`.slice(0, 128);
  return /^[a-zA-Z0-9_\-]+$/.test(id) ? id : `lic_${Date.now().toString(36)}`;
}

export function generateBusinessIdCode(uid: string): string {
  const clean = (uid || 'user').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return `MBS-${suffix}`.slice(0, 40);
}

export function getEffectiveLicenseAccountType(
  license: Pick<CustomerLicense, 'accountType'> | null | undefined
): LicenseAccountType {
  return license?.accountType === 'user' ? 'user' : 'main';
}

export function isMainLicense(
  license: Pick<CustomerLicense, 'accountType'> | null | undefined
): boolean {
  return Boolean(license) && getEffectiveLicenseAccountType(license) === 'main';
}

export function isUserLicense(
  license: Pick<CustomerLicense, 'accountType'> | null | undefined
): boolean {
  return Boolean(license) && getEffectiveLicenseAccountType(license) === 'user';
}

export function isParentMainLicenseInvalid(
  license: Pick<CustomerLicense, 'accountType' | 'parentStatus' | 'parentExpiresAt' | 'parentMainEmail'> | null
): 'suspended' | 'expired' | null {
  if (!license || getEffectiveLicenseAccountType(license) !== 'user') return null;
  if (normalizeEmail(license.parentMainEmail || '') === OWNER_ADMIN_EMAIL) return null;
  if (license.parentStatus === 'suspended') return 'suspended';
  const parentExp = (license.parentExpiresAt || '').trim();
  if (parentExp && parentExp < todayStr()) return 'expired';
  return null;
}

export function isLicenseExpired(license: Pick<CustomerLicense, 'plan' | 'expiresAt'>): boolean {
  if (license.plan === 'lifetime' || !license.expiresAt.trim()) return false;
  return license.expiresAt.trim() < todayStr();
}

export function isLicenseCurrentlyValid(license: CustomerLicense | null): boolean {
  if (!license) return false;
  if (license.status !== 'active') return false;
  if (isLicenseExpired(license)) return false;
  if (isParentMainLicenseInvalid(license)) return false;
  return true;
}

export function getLicenseExpiryInfo(
  license: Pick<CustomerLicense, 'plan' | 'status' | 'expiresAt'> | null
): {
  expired: boolean;
  isLifetime: boolean;
  daysLeft: number;
  expiresDateStr: string;
} {
  if (!license) {
    return { expired: true, isLifetime: false, daysLeft: 0, expiresDateStr: '' };
  }
  const expStr = (license.expiresAt || '').trim();
  if (license.plan === 'lifetime' || !expStr) {
    return {
      expired: license.status !== 'active',
      isLifetime: true,
      daysLeft: 99999,
      expiresDateStr: 'Lifetime',
    };
  }
  const endMs = Date.parse(`${expStr}T23:59:59`);
  if (!Number.isFinite(endMs)) {
    return {
      expired: license.status !== 'active',
      isLifetime: false,
      daysLeft: 0,
      expiresDateStr: expStr,
    };
  }
  const today = todayStr();
  const msLeft = endMs - Date.now();
  const daysLeft = expStr < today ? 0 : Math.max(0, Math.ceil(msLeft / 86400000));
  const expired = license.status !== 'active' || expStr < today;
  return { expired, isLifetime: false, daysLeft, expiresDateStr: expStr };
}

/**
 * Normalizes a phone number with country code into canonical E.164 digits (no '+' or spaces).
 * Legacy local numbers starting with '0' (e.g. 0300-1234567) default to Pakistan (+92).
 */
export function normalizePhoneE164Digits(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  let compact = trimmed.replace(/[^\d+]/g, '');
  if (compact.startsWith('00')) {
    compact = compact.slice(2);
  }
  if (compact.startsWith('+')) {
    const digits = compact.slice(1).replace(/\D/g, '');
    // Handle common mistake like +92 0300...
    if (digits.startsWith('920') && digits.length >= 13) return `92${digits.slice(3)}`;
    if (digits.startsWith('9710') && digits.length >= 13) return `971${digits.slice(4)}`;
    if (digits.startsWith('9660') && digits.length >= 13) return `966${digits.slice(4)}`;
    if (digits.startsWith('910') && digits.length >= 13) return `91${digits.slice(3)}`;
    if (digits.startsWith('440') && digits.length >= 13) return `44${digits.slice(3)}`;
    return digits;
  }
  const digits = compact.replace(/\D/g, '');
  if (!digits) return '';
  // Legacy Pakistan local mobile number (e.g. 03001234567)
  if (digits.startsWith('0') && digits.length >= 10 && digits.length <= 12) {
    return `92${digits.slice(1)}`;
  }
  // 10-digit PK mobile without leading 0
  if (digits.length === 10 && digits.startsWith('3')) {
    return `92${digits}`;
  }
  return digits;
}

export function isValidInternationalPhone(raw?: string | null): boolean {
  const digits = normalizePhoneE164Digits(raw);
  return digits.length >= 9 && digits.length <= 15;
}

export function doPhonesMatch(registeredPhone?: string | null, enteredPhone?: string | null): boolean {
  const regDigits = normalizePhoneE164Digits(registeredPhone);
  const entDigits = normalizePhoneE164Digits(enteredPhone);
  if (!regDigits || !entDigits) return false;
  return regDigits === entDigits;
}

export function getDemoExpiryInfo(demo: DemoTrialRecord | null): {
  expired: boolean;
  daysLeft: number;
  expiresDateStr: string;
} {
  if (!demo) {
    return { expired: true, daysLeft: 0, expiresDateStr: '' };
  }
  const createdMs = demo.createdAt ? demo.createdAt.toMillis() : Date.now();
  const duration = Math.max(1, Math.min(30, Number(demo.durationDays) || 7));
  const expiresMs = createdMs + duration * 86400000;
  const nowMs = Date.now();
  const msLeft = Math.max(0, expiresMs - nowMs);
  const daysLeft = Math.max(0, Math.ceil(msLeft / 86400000));
  const expired = demo.status !== 'active' || nowMs >= expiresMs;
  const expiresDateStr = new Date(expiresMs).toISOString().split('T')[0];
  return { expired, daysLeft, expiresDateStr };
}

export function isDemoCurrentlyValid(demo: DemoTrialRecord | null): boolean {
  if (!demo) return false;
  return !getDemoExpiryInfo(demo).expired;
}

function sanitizeLicensePayload(input: {
  email: string;
  customerName: string;
  businessName: string;
  phone?: string;
  plan: LicensePlan;
  status: LicenseStatus;
  expiresAt: string;
  maxDevices: number;
  notes?: string;
  accountType?: LicenseAccountType;
  parentMainEmail?: string;
  roleLabel?: string;
  parentStatus?: LicenseStatus;
  parentExpiresAt?: string;
  registeredByEmail: string;
}) {
  const safeMaxDevices = Math.max(1, Math.min(100, Math.round(Number(input.maxDevices) || 1)));
  // Single Online ID architecture: only User IDs linked to the Owner ID are registered.
  const safeAccountType: LicenseAccountType = 'user';
  const safeParentEmail = OWNER_ADMIN_EMAIL;
  return {
    email: normalizeEmail(input.email),
    customerName: (input.customerName.trim() || 'User').slice(0, 120),
    businessName: (input.businessName.trim() || 'IDAI STORES 43').slice(0, 160),
    phone: (input.phone || '').trim().slice(0, 40),
    plan: input.plan,
    status: input.status,
    expiresAt: input.plan === 'lifetime' ? '' : input.expiresAt.trim().slice(0, 20),
    maxDevices: safeMaxDevices,
    notes: (input.notes || '').trim().slice(0, 500),
    accountType: safeAccountType,
    parentMainEmail: safeParentEmail,
    roleLabel: (input.roleLabel || '').trim().slice(0, 80),
    parentStatus: 'active' as LicenseStatus,
    parentExpiresAt: '',
    registeredByEmail: normalizeEmail(input.registeredByEmail || OWNER_ADMIN_EMAIL),
  };
}

export async function fetchCustomerLicenseOnce(email: string): Promise<CustomerLicense | null> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return null;
  const docId = emailToLicenseDocId(cleanEmail);
  const docPath = `licenses/${docId}`;
  try {
    const snap = await getDoc(doc(db, 'licenses', docId));
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<CustomerLicense, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
    return null;
  }
}

export function subscribeCustomerLicense(
  email: string,
  onChange: (license: CustomerLicense | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanEmail = normalizeEmail(email);
  const docId = emailToLicenseDocId(cleanEmail);
  const docPath = `licenses/${docId}`;

  return onSnapshot(
    doc(db, 'licenses', docId),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange({
        id: snap.id,
        ...(snap.data() as Omit<CustomerLicense, 'id'>),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export function subscribeAllLicenses(
  onChange: (licenses: CustomerLicense[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colPath = 'licenses';
  const q = query(collection(db, colPath), orderBy('updatedAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CustomerLicense[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CustomerLicense, 'id'>),
      }));
      onChange(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function saveCustomerLicense(
  input: {
    id?: string;
    email: string;
    customerName: string;
    businessName: string;
    phone?: string;
    plan: LicensePlan;
    status: LicenseStatus;
    expiresAt: string;
    maxDevices: number;
    notes?: string;
    accountType?: LicenseAccountType;
    parentMainEmail?: string;
    roleLabel?: string;
    parentStatus?: LicenseStatus;
    parentExpiresAt?: string;
  },
  adminEmail: string
): Promise<string> {
  const clean = sanitizeLicensePayload({
    ...input,
    registeredByEmail: adminEmail,
  });
  const docId = input.id || emailToLicenseDocId(clean.email);
  const docPath = `licenses/${docId}`;
  const ref = doc(db, 'licenses', docId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<CustomerLicense>;
      const existingPhone = (existingData.phone || '').trim();
      // Once registered with a mobile number, it is locked permanently and cannot be altered
      const lockedPhone = existingPhone || clean.phone;
      await updateDoc(ref, {
        customerName: clean.customerName,
        businessName: clean.businessName,
        phone: lockedPhone,
        plan: clean.plan,
        status: clean.status,
        expiresAt: clean.expiresAt,
        maxDevices: clean.maxDevices,
        notes: clean.notes,
        accountType: clean.accountType,
        parentMainEmail: clean.parentMainEmail,
        roleLabel: clean.roleLabel,
        parentStatus: clean.parentStatus,
        parentExpiresAt: clean.parentExpiresAt,
        registeredByEmail: clean.registeredByEmail,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function syncLinkedUsersParentLicense(
  mainLicense: { email: string; status: LicenseStatus; plan: LicensePlan; expiresAt: string },
  allLicenses: CustomerLicense[],
  adminEmail: string
): Promise<number> {
  const mainEmail = normalizeEmail(mainLicense.email);
  if (!mainEmail) return 0;
  const linked = allLicenses.filter(
    (l) => isUserLicense(l) && normalizeEmail(l.parentMainEmail || '') === mainEmail
  );
  if (linked.length === 0) return 0;
  const effectiveParentExp =
    mainLicense.plan === 'lifetime' ? '' : (mainLicense.expiresAt || '').trim().slice(0, 20);
  await Promise.all(
    linked.map((child) =>
      updateDoc(doc(db, 'licenses', child.id), {
        parentStatus: mainLicense.status,
        parentExpiresAt: effectiveParentExp,
        registeredByEmail: normalizeEmail(adminEmail || OWNER_ADMIN_EMAIL),
        updatedAt: serverTimestamp(),
      })
    )
  );
  return linked.length;
}

export async function deleteCustomerLicense(licenseId: string): Promise<void> {
  const docPath = `licenses/${licenseId}`;
  try {
    await deleteDoc(doc(db, 'licenses', licenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeUserDemo(
  uid: string,
  onChange: (demo: DemoTrialRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const docPath = `demos/${uid}`;
  return onSnapshot(
    doc(db, 'demos', uid),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange({
        id: snap.id,
        ...(snap.data() as Omit<DemoTrialRecord, 'id'>),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function startUserDemoTrial(
  user: User,
  durationDays = 7,
  profile?: {
    businessId: string;
    businessName: string;
    ownerName: string;
    phone: string;
  }
): Promise<void> {
  if (!user.uid || !user.email) return;
  const docPath = `demos/${user.uid}`;
  const ref = doc(db, 'demos', user.uid);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return;
    }
    let resolvedDays = Math.max(1, Math.min(30, Math.round(Number(durationDays) || 7)));
    try {
      const cfgSnap = await getDoc(doc(db, 'appConfig', 'licensing'));
      if (cfgSnap.exists()) {
        const cfgData = cfgSnap.data() as Partial<LicensingSupportConfig>;
        if (typeof cfgData.demoDurationDays === 'number' && cfgData.demoDurationDays >= 1) {
          resolvedDays = Math.max(1, Math.min(30, Math.round(cfgData.demoDurationDays)));
        }
      } else {
        resolvedDays = 7;
      }
    } catch {
      // Fallback to provided durationDays
    }
    const safeOwnerName = (profile?.ownerName || user.displayName || '').trim().slice(0, 120);
    await setDoc(ref, {
      uid: user.uid.slice(0, 128),
      email: normalizeEmail(user.email),
      displayName: safeOwnerName || (user.displayName || '').trim().slice(0, 120),
      businessId: (profile?.businessId || generateBusinessIdCode(user.uid)).trim().slice(0, 40),
      businessName: (profile?.businessName || '').trim().slice(0, 160),
      ownerName: safeOwnerName,
      phone: (profile?.phone || '').trim().slice(0, 40),
      durationDays: resolvedDays,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export function subscribeAllDemos(
  onChange: (demos: DemoTrialRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colPath = 'demos';
  const q = query(collection(db, colPath), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: DemoTrialRecord[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DemoTrialRecord, 'id'>),
      }));
      onChange(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function updateDemoByOwner(
  uid: string,
  durationDays: number,
  status: 'active' | 'revoked'
): Promise<void> {
  const docPath = `demos/${uid}`;
  const safeDays = Math.max(1, Math.min(30, Math.round(Number(durationDays) || 7)));
  try {
    await updateDoc(doc(db, 'demos', uid), {
      durationDays: safeDays,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteDemoByOwner(uid: string): Promise<void> {
  const docPath = `demos/${uid}`;
  try {
    await deleteDoc(doc(db, 'demos', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeUserProfile(
  uid: string,
  onChange: (profile: UserProfileRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const docPath = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange({
        id: snap.id,
        ...(snap.data() as Omit<UserProfileRecord, 'id'>),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function saveBusinessOnboardingProfile(
  user: User,
  input: {
    businessId: string;
    businessName: string;
    ownerName: string;
    phone: string;
    licenseId: string;
    accountType: 'customer' | 'demo';
  }
): Promise<void> {
  if (!user.uid || !user.email) return;
  const docPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeEmail = normalizeEmail(user.email);
  const safeBusinessId = input.businessId.trim().slice(0, 40) || generateBusinessIdCode(user.uid);
  const safeBusinessName = input.businessName.trim().slice(0, 160);
  const safeOwnerName = input.ownerName.trim().slice(0, 120);
  const safePhone = input.phone.trim().slice(0, 40);
  const safeDisplayName = safeOwnerName || (user.displayName || '').trim().slice(0, 120);
  const safeLicenseId = (input.licenseId || '').trim().slice(0, 128);
  const nowIso = new Date().toISOString().slice(0, 40);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        displayName: safeDisplayName,
        licenseId: safeLicenseId,
        lastLoginAt: nowIso,
        businessId: safeBusinessId,
        businessName: safeBusinessName,
        ownerName: safeOwnerName,
        phone: safePhone,
        setupCompleted: true,
        accountType: input.accountType,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid.slice(0, 128),
        email: safeEmail,
        displayName: safeDisplayName,
        licenseId: safeLicenseId,
        lastLoginAt: nowIso,
        businessId: safeBusinessId,
        businessName: safeBusinessName,
        ownerName: safeOwnerName,
        phone: safePhone,
        setupCompleted: true,
        accountType: input.accountType,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function recordVerifiedUserSession(user: User, licenseId: string): Promise<void> {
  if (!user.uid || !user.email) return;
  const docPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeEmail = normalizeEmail(user.email);
  const safeDisplayName = (user.displayName || '').trim().slice(0, 120);
  const safeLicenseId = (licenseId || '').trim().slice(0, 128);
  const nowIso = new Date().toISOString().slice(0, 40);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        displayName: safeDisplayName,
        licenseId: safeLicenseId,
        lastLoginAt: nowIso,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid.slice(0, 128),
        email: safeEmail,
        displayName: safeDisplayName,
        licenseId: safeLicenseId,
        lastLoginAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export function subscribeSupportConfig(
  onChange: (cfg: LicensingSupportConfig) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const docPath = 'appConfig/licensing';
  return onSnapshot(
    doc(db, 'appConfig', 'licensing'),
    (snap) => {
      if (!snap.exists()) {
        onChange(DEFAULT_SUPPORT_CONFIG);
        return;
      }
      const data = snap.data() as Partial<LicensingSupportConfig>;
      onChange({
        supportName: data.supportName || DEFAULT_SUPPORT_CONFIG.supportName,
        supportWhatsApp: data.supportWhatsApp || '',
        supportEmail: data.supportEmail || DEFAULT_SUPPORT_CONFIG.supportEmail,
        pricingNote: data.pricingNote || DEFAULT_SUPPORT_CONFIG.pricingNote,
        demoDurationDays:
          typeof data.demoDurationDays === 'number' && data.demoDurationDays >= 1
            ? data.demoDurationDays
            : DEFAULT_SUPPORT_CONFIG.demoDurationDays,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function saveSupportConfig(cfg: LicensingSupportConfig): Promise<void> {
  const docPath = 'appConfig/licensing';
  const ref = doc(db, 'appConfig', 'licensing');
  const safeDemoDays = Math.max(1, Math.min(30, Math.round(Number(cfg.demoDurationDays) || 7)));
  const payload = {
    supportName: (cfg.supportName.trim() || 'Software Licensing Desk').slice(0, 120),
    supportWhatsApp: cfg.supportWhatsApp.trim().slice(0, 40),
    supportEmail: normalizeEmail(cfg.supportEmail || OWNER_ADMIN_EMAIL),
    pricingNote: cfg.pricingNote.trim().slice(0, 400),
    demoDurationDays: safeDemoDays,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}
