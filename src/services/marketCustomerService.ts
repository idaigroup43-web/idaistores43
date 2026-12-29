import { signInWithPopup, signOut, type User } from 'firebase/auth';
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
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { normalizeEmail } from './licenseService';

export type MarketCustomerAccountType = 'retail' | 'wholesale';
export type MarketWholesaleStatus = 'none' | 'pending' | 'approved' | 'suspended';

export interface MarketCustomerRecord {
  customerId: string;
  uid: string;
  email: string;
  name: string;
  mobile: string;
  accountType: MarketCustomerAccountType;
  wholesaleId: string;
  wholesaleStatus: MarketWholesaleStatus;
  wholesaleDiscountPct: number;
  shopName: string;
  city: string;
  address: string;
  notes: string;
  lastLoginAt: string;
  totalOrders: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function clip(val: string | undefined, max: number): string {
  return String(val || '').trim().slice(0, max);
}

export function generateWholesaleId(seed?: string): string {
  const cleanSeed = String(seed || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < cleanSeed.length; i += 1) {
    hash ^= cleanSeed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const body = (hash >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(0, 6);
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `WHS-${body}${cleanSeed ? '' : rand}`.slice(0, 24);
}

export function emailToPreMarketCustomerId(email: string): string {
  const clean = normalizeEmail(email);
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const id = `pre_${b64url}`.slice(0, 128);
  return /^[a-zA-Z0-9_\-]+$/.test(id) ? id : `pre_${Date.now().toString(36)}`;
}

export function isApprovedWholesaleCustomer(
  customer: MarketCustomerRecord | null | undefined
): boolean {
  return Boolean(
    customer &&
      customer.accountType === 'wholesale' &&
      customer.wholesaleStatus === 'approved'
  );
}

export function resolveEffectiveCustomerPrice(
  basePrice: number,
  wholesalePrice: number | undefined,
  customer: MarketCustomerRecord | null | undefined
): {
  finalPrice: number;
  originalPrice: number;
  isWholesaleApplied: boolean;
  savingsPct: number;
} {
  const cleanBase = Math.max(0, Number(basePrice) || 0);
  if (cleanBase <= 0 || !isApprovedWholesaleCustomer(customer)) {
    return {
      finalPrice: cleanBase,
      originalPrice: cleanBase,
      isWholesaleApplied: false,
      savingsPct: 0,
    };
  }

  const itemWhs = Math.max(0, Number(wholesalePrice) || 0);
  if (itemWhs > 0 && itemWhs < cleanBase) {
    const pct = Math.round(((cleanBase - itemWhs) / cleanBase) * 100);
    return {
      finalPrice: Math.round(itemWhs * 100) / 100,
      originalPrice: cleanBase,
      isWholesaleApplied: true,
      savingsPct: Math.max(1, pct),
    };
  }

  const discPct = Math.min(80, Math.max(0, Number(customer?.wholesaleDiscountPct) || 0));
  if (discPct > 0) {
    const discounted = Math.max(0, Math.round(cleanBase * (1 - discPct / 100) * 100) / 100);
    if (discounted < cleanBase) {
      return {
        finalPrice: discounted,
        originalPrice: cleanBase,
        isWholesaleApplied: true,
        savingsPct: Math.round(discPct),
      };
    }
  }

  return {
    finalPrice: cleanBase,
    originalPrice: cleanBase,
    isWholesaleApplied: false,
    savingsPct: 0,
  };
}

function mapDocToMarketCustomer(
  docId: string,
  data: Record<string, unknown>
): MarketCustomerRecord {
  const accountType: MarketCustomerAccountType =
    data.accountType === 'wholesale' ? 'wholesale' : 'retail';
  const rawStatus = String(data.wholesaleStatus || 'none');
  const wholesaleStatus: MarketWholesaleStatus =
    rawStatus === 'pending' || rawStatus === 'approved' || rawStatus === 'suspended'
      ? rawStatus
      : 'none';
  return {
    customerId: String(data.customerId || docId),
    uid: String(data.uid || ''),
    email: normalizeEmail(String(data.email || '')),
    name: String(data.name || ''),
    mobile: String(data.mobile || ''),
    accountType,
    wholesaleId: String(data.wholesaleId || ''),
    wholesaleStatus,
    wholesaleDiscountPct: Math.min(80, Math.max(0, Number(data.wholesaleDiscountPct) || 0)),
    shopName: String(data.shopName || ''),
    city: String(data.city || ''),
    address: String(data.address || ''),
    notes: String(data.notes || ''),
    lastLoginAt: String(data.lastLoginAt || ''),
    totalOrders: Math.max(0, Math.round(Number(data.totalOrders) || 0)),
    createdAt: (data.createdAt as Timestamp | null) || null,
    updatedAt: (data.updatedAt as Timestamp | null) || null,
  };
}

export async function signInMarketCustomerWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutMarketCustomer(): Promise<void> {
  await signOut(auth);
}

export async function fetchMarketCustomerByAuth(
  uid: string,
  email?: string | null
): Promise<MarketCustomerRecord | null> {
  if (!uid) return null;
  const uidRef = doc(db, 'marketCustomers', uid);
  try {
    const uidSnap = await getDoc(uidRef);
    if (uidSnap.exists()) {
      return mapDocToMarketCustomer(uidSnap.id, uidSnap.data() as Record<string, unknown>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `marketCustomers/${uid}`);
  }

  const cleanEmail = email ? normalizeEmail(email) : '';
  if (!cleanEmail) return null;

  try {
    const q = query(
      collection(db, 'marketCustomers'),
      where('email', '==', cleanEmail),
      limit(1)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const first = snap.docs[0];
      return mapDocToMarketCustomer(first.id, first.data() as Record<string, unknown>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'marketCustomers');
  }
  return null;
}

export async function touchMarketCustomerLogin(
  customer: MarketCustomerRecord,
  uid: string
): Promise<MarketCustomerRecord> {
  const nowStr = new Date().toISOString().slice(0, 19);
  const targetId = customer.customerId || uid;
  const ref = doc(db, 'marketCustomers', targetId);
  try {
    await updateDoc(ref, {
      uid: clip(uid, 128),
      lastLoginAt: nowStr,
      updatedAt: serverTimestamp(),
    });
    return {
      ...customer,
      uid,
      lastLoginAt: nowStr,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `marketCustomers/${targetId}`);
  }
}

export async function saveSelfMarketCustomerProfile(params: {
  uid: string;
  email: string;
  name: string;
  mobile: string;
  accountType: MarketCustomerAccountType;
  shopName?: string;
  city?: string;
  address?: string;
  existing?: MarketCustomerRecord | null;
}): Promise<MarketCustomerRecord> {
  const { uid, email, name, mobile, accountType, shopName = '', city = '', address = '', existing } =
    params;
  const cleanEmail = normalizeEmail(email);
  const cleanName = clip(name, 120);
  const cleanMobile = clip(mobile, 40);
  const cleanShop = clip(shopName, 160);
  const cleanCity = clip(city, 80);
  const cleanAddr = clip(address, 300);
  const nowStr = new Date().toISOString().slice(0, 19);

  if (!cleanName) {
    throw new Error('Full Name is required.');
  }
  if (cleanMobile.length < 5) {
    throw new Error('Mobile / WhatsApp number must be at least 5 characters.');
  }

  if (!existing) {
    const isWhs = accountType === 'wholesale';
    const wholesaleId = isWhs ? generateWholesaleId(`${uid}_${cleanEmail}`) : '';
    const wholesaleStatus: MarketWholesaleStatus = isWhs ? 'pending' : 'none';
    const path = `marketCustomers/${uid}`;
    const ref = doc(db, 'marketCustomers', uid);
    try {
      await setDoc(ref, {
        customerId: uid,
        uid,
        email: cleanEmail,
        name: cleanName,
        mobile: cleanMobile,
        accountType,
        wholesaleId,
        wholesaleStatus,
        wholesaleDiscountPct: 0,
        shopName: cleanShop,
        city: cleanCity,
        address: cleanAddr,
        notes: '',
        lastLoginAt: nowStr,
        totalOrders: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        customerId: uid,
        uid,
        email: cleanEmail,
        name: cleanName,
        mobile: cleanMobile,
        accountType,
        wholesaleId,
        wholesaleStatus,
        wholesaleDiscountPct: 0,
        shopName: cleanShop,
        city: cleanCity,
        address: cleanAddr,
        notes: '',
        lastLoginAt: nowStr,
        totalOrders: 0,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const targetId = existing.customerId || uid;
  const path = `marketCustomers/${targetId}`;
  const ref = doc(db, 'marketCustomers', targetId);

  const applyingWholesale =
    accountType === 'wholesale' &&
    (existing.wholesaleStatus === 'none' || existing.wholesaleStatus === 'pending');

  if (applyingWholesale) {
    const wholesaleId = existing.wholesaleId || generateWholesaleId(`${uid}_${cleanEmail}`);
    try {
      await updateDoc(ref, {
        uid,
        name: cleanName,
        mobile: cleanMobile,
        accountType: 'wholesale',
        wholesaleId,
        wholesaleStatus: 'pending',
        shopName: cleanShop,
        city: cleanCity,
        address: cleanAddr,
        lastLoginAt: nowStr,
        updatedAt: serverTimestamp(),
      });
      return {
        ...existing,
        uid,
        name: cleanName,
        mobile: cleanMobile,
        accountType: 'wholesale',
        wholesaleId,
        wholesaleStatus: 'pending',
        shopName: cleanShop,
        city: cleanCity,
        address: cleanAddr,
        lastLoginAt: nowStr,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  try {
    await updateDoc(ref, {
      uid,
      name: cleanName,
      mobile: cleanMobile,
      shopName: cleanShop,
      city: cleanCity,
      address: cleanAddr,
      lastLoginAt: nowStr,
      updatedAt: serverTimestamp(),
    });
    return {
      ...existing,
      uid,
      name: cleanName,
      mobile: cleanMobile,
      shopName: cleanShop,
      city: cleanCity,
      address: cleanAddr,
      lastLoginAt: nowStr,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementMarketCustomerOrderCount(
  customer: MarketCustomerRecord,
  addedOrders = 1
): Promise<number> {
  if (!customer.customerId) return customer.totalOrders || 0;
  const nextOrders = Math.min(100000, Math.max(0, (customer.totalOrders || 0) + addedOrders));
  const ref = doc(db, 'marketCustomers', customer.customerId);
  try {
    await updateDoc(ref, {
      uid: customer.uid || auth.currentUser?.uid || '',
      totalOrders: nextOrders,
      lastLoginAt: new Date().toISOString().slice(0, 19),
      updatedAt: serverTimestamp(),
    });
    return nextOrders;
  } catch {
    return customer.totalOrders || 0;
  }
}

export function subscribeAllMarketCustomers(
  onChange: (customers: MarketCustomerRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'marketCustomers'),
    orderBy('updatedAt', 'desc'),
    limit(300)
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(
        snap.docs.map((d) => mapDocToMarketCustomer(d.id, d.data() as Record<string, unknown>))
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'marketCustomers');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error('Failed to load market customers'));
      }
    }
  );
}

export async function saveMarketCustomerByOwner(input: {
  customerId?: string;
  uid?: string;
  email: string;
  name: string;
  mobile: string;
  accountType: MarketCustomerAccountType;
  wholesaleId?: string;
  wholesaleStatus: MarketWholesaleStatus;
  wholesaleDiscountPct: number;
  shopName?: string;
  city?: string;
  address?: string;
  notes?: string;
}): Promise<string> {
  const cleanEmail = normalizeEmail(input.email);
  const cleanName = clip(input.name, 120);
  const cleanMobile = clip(input.mobile, 40);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Valid Google Email is required.');
  }
  if (!cleanName) {
    throw new Error('Customer Name is required.');
  }
  if (cleanMobile.length < 5) {
    throw new Error('Mobile number must be at least 5 characters.');
  }

  const targetId = input.customerId?.trim() || emailToPreMarketCustomerId(cleanEmail);
  const path = `marketCustomers/${targetId}`;
  const ref = doc(db, 'marketCustomers', targetId);

  const accountType: MarketCustomerAccountType =
    input.accountType === 'wholesale' ? 'wholesale' : 'retail';
  const wholesaleStatus: MarketWholesaleStatus =
    accountType === 'retail'
      ? 'none'
      : input.wholesaleStatus === 'none'
      ? 'pending'
      : input.wholesaleStatus;
  const wholesaleId =
    accountType === 'wholesale'
      ? clip(input.wholesaleId || generateWholesaleId(cleanEmail), 40)
      : clip(input.wholesaleId, 40);
  const wholesaleDiscountPct =
    accountType === 'wholesale'
      ? Math.min(80, Math.max(0, Number(input.wholesaleDiscountPct) || 0))
      : 0;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        customerId: targetId,
        uid: clip(input.uid, 128),
        email: cleanEmail,
        name: cleanName,
        mobile: cleanMobile,
        accountType,
        wholesaleId,
        wholesaleStatus,
        wholesaleDiscountPct,
        shopName: clip(input.shopName, 160),
        city: clip(input.city, 80),
        address: clip(input.address, 300),
        notes: clip(input.notes, 300),
        lastLoginAt: '',
        totalOrders: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        uid: clip(input.uid !== undefined ? input.uid : String(snap.data()?.uid || ''), 128),
        name: cleanName,
        mobile: cleanMobile,
        accountType,
        wholesaleId,
        wholesaleStatus,
        wholesaleDiscountPct,
        shopName: clip(input.shopName, 160),
        city: clip(input.city, 80),
        address: clip(input.address, 300),
        notes: clip(input.notes, 300),
        updatedAt: serverTimestamp(),
      });
    }
    return targetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMarketCustomerByOwner(customerId: string): Promise<void> {
  const path = `marketCustomers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'marketCustomers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
