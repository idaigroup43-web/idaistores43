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
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db as firestoreDb, handleFirestoreError, OperationType } from '../firebase';
import { createDefaultTravelPackages } from '../data/travelDefaults';
import {
  BusinessProfile,
  ItemRecord,
  OnlineStoreConfig,
  OnlineStoreFollower,
  OnlineStoreNotification,
  OnlineStoreOrder,
} from '../types';

export interface PublicStoreBankAccount {
  bankId: string;
  name: string;
  accountOwner: string;
  accountNumber: string;
  iban: string;
  qrUrl: string;
  notes: string;
}

export interface PublicStoreSnapshot {
  storeSlug: string;
  ownerUid: string;
  bizId: string;
  currency: string;
  storeName: string;
  description: string;
  address: string;
  gstNumber: string;
  phone: string;
  email: string;
  logo: string;
  deliveryChargesEnabled: boolean;
  deliveryCharge: number;
  deliveryRate500g?: number;
  deliveryRate1kg?: number;
  deliveryRateExtraPerKg?: number;
  freeDeliveryMinOrder: number;
  allowPickupNoDelivery: boolean;
  deliveryNote: string;
  followerCount: number;
  active: boolean;
  onlineBanks?: PublicStoreBankAccount[];
  customWebsiteUrl?: string;
  marketConnected?: boolean;
}

export interface PublicStoreItemSnapshot {
  itemId: string;
  storeSlug: string;
  name: string;
  code: string;
  categoryName: string;
  unit: string;
  price: number;
  wholesalePrice?: number;
  originalPrice?: number;
  discountVal?: number;
  discountType?: 'pct' | 'flat';
  showDiscountOnOnlineStore?: boolean;
  inStock: boolean;
  stockQty?: number;
  visible: boolean;
  image: string;
  itemType?: 'product' | 'service';
  serviceGroup?: string;
  description?: string;
  showDescriptionOnOnlineStore?: boolean;
  images?: string[];
  videos?: string[];
  shortDescription?: string;
  longDescription?: string;
  isNewArrival?: boolean;
  isBestSelling?: boolean;
  isDraft?: boolean;
  urlHandle?: string;
  brand?: string;
  weight?: string;
  dimensions?: string;
}

export type PublicCatalogPayload = Omit<PublicStoreItemSnapshot, 'itemId' | 'storeSlug'> & {
  itemId: string;
  storeSlug: string;
  itemType: 'product' | 'service';
  serviceGroup: string;
};

export interface PublicStoreNotificationSnapshot {
  notifId: string;
  storeSlug: string;
  type: 'new_product' | 'announcement';
  productId: string;
  productName: string;
  productPrice: number;
  productImage: string;
  categoryName: string;
  title: string;
  message: string;
  sentAt: string;
  date: string;
  followerCount: number;
  active: boolean;
}

export function sanitizeStoreSlug(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 56);
  return clean || 'mystore';
}

export function toSafeFirestoreId(raw: string, fallbackPrefix = 'id'): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return clean || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function clip(val: string | undefined, max: number): string {
  return String(val || '').trim().slice(0, max);
}

function clipMedia(val: string | undefined, max: number): string {
  const s = String(val || '').trim();
  if (!s || s.length > max) return '';
  return s;
}

export const DEFAULT_CUSTOM_WEBSITE_URL = '';

export function normalizeWebsiteUrl(raw?: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function buildLiveStoreUrl(slug: string, customWebsiteUrl?: string): string {
  const safeSlug = sanitizeStoreSlug(slug);
  const customFull = normalizeWebsiteUrl(customWebsiteUrl);
  if (customFull && !/idaistores43\.onrender\.com/i.test(customFull)) {
    try {
      const origin = new URL(customFull).origin;
      return `${origin}/store/${encodeURIComponent(safeSlug)}`;
    } catch {
      return `${customFull}/store/${encodeURIComponent(safeSlug)}`;
    }
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/store/${encodeURIComponent(safeSlug)}`;
  }
  return `/store/${encodeURIComponent(safeSlug)}`;
}

export function buildMarketUrl(storeSlug?: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  if (storeSlug && storeSlug.trim()) {
    return `${origin}/store/${encodeURIComponent(sanitizeStoreSlug(storeSlug))}`;
  }
  return `${origin}/shop`;
}

export type MarketPublicTab = 'products' | 'stores' | 'alerts' | 'orders';

export function extractMarketRouteFromLocation(): {
  isMarket: boolean;
  storeSlug: string;
  tab?: MarketPublicTab;
} {
  if (typeof window === 'undefined') return { isMarket: false, storeSlug: '' };
  try {
    const pathname = window.location.pathname || '';
    const sp = new URLSearchParams(window.location.search);
    const rawTab = (sp.get('tab') || '').trim().toLowerCase();
    const resolvedTab: MarketPublicTab | undefined =
      rawTab === 'software' || rawTab === 'guide' || rawTab === 'home'
        ? 'products'
        : rawTab === 'stores' || rawTab === 'alerts' || rawTab === 'orders' || rawTab === 'products'
          ? (rawTab as MarketPublicTab)
          : undefined;

    if (/^\/market\/(software|guide|home)\/?$/i.test(pathname)) {
      return { isMarket: true, storeSlug: '', tab: 'products' };
    }

    const marketStoreMatch = pathname.match(/^\/market\/([^/?#]+)/i);
    if (marketStoreMatch && marketStoreMatch[1]) {
      return {
        isMarket: true,
        storeSlug: sanitizeStoreSlug(decodeURIComponent(marketStoreMatch[1])),
        tab: resolvedTab,
      };
    }
    if (/^\/market\/?$/i.test(pathname)) {
      const qStore = sp.get('store');
      return {
        isMarket: true,
        storeSlug: qStore ? sanitizeStoreSlug(qStore) : '',
        tab: resolvedTab,
      };
    }
    if (sp.get('market') === '1' || sp.get('market') === 'true') {
      const qStore = sp.get('store');
      return {
        isMarket: true,
        storeSlug: qStore ? sanitizeStoreSlug(qStore) : '',
        tab: resolvedTab,
      };
    }
  } catch {
    return { isMarket: false, storeSlug: '' };
  }
  return { isMarket: false, storeSlug: '' };
}

export function extractStoreSlugFromLocation(): string {
  if (typeof window === 'undefined') return '';
  try {
    const pathname = window.location.pathname || '';
    const pathMatch = pathname.match(/^\/(store|shop)\/([^/?#]+)/i);
    if (pathMatch && pathMatch[2]) {
      return sanitizeStoreSlug(decodeURIComponent(pathMatch[2]));
    }
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('market') === '1' || sp.get('market') === 'true') {
      return '';
    }
    const qSlug = sp.get('store');
    if (qSlug) {
      return sanitizeStoreSlug(qSlug);
    }
    if (/^\/shop\/?$/i.test(pathname)) {
      return '__default_shop__';
    }
  } catch {
    return '';
  }
  return '';
}

export type IdaiWebsitePage = 'home' | 'shop' | 'offers' | 'about' | 'contact' | 'account' | 'product' | 'checkout';

export interface IdaiRouteInfo {
  mode: 'website' | 'admin' | 'legacy_store' | 'legacy_market';
  page: IdaiWebsitePage;
  productHandle?: string;
  useBrandPrefix: boolean;
}

export function extractIdaiRouteFromLocation(): IdaiRouteInfo {
  if (typeof window === 'undefined') {
    return { mode: 'website', page: 'home', useBrandPrefix: false };
  }
  try {
    const rawPath = window.location.pathname || '/';
    const cleaned = rawPath.replace(/\/+$/, '') || '/';
    const lower = cleaned.toLowerCase();

    // Check legacy routes first so existing links keep working
    if (lower.startsWith('/market')) {
      return { mode: 'legacy_market', page: 'home', useBrandPrefix: false };
    }
    if (/^\/store\/[^/]+/i.test(cleaned)) {
      return { mode: 'legacy_store', page: 'home', useBrandPrefix: false };
    }

    const useBrandPrefix = /^\/idaistores43(\/|$)/i.test(cleaned);
    const sub = useBrandPrefix
      ? cleaned.replace(/^\/idaistores43/i, '') || '/'
      : cleaned;
    const subLower = sub.toLowerCase();

    if (subLower === '/admin' || subLower.startsWith('/admin/')) {
      return { mode: 'admin', page: 'home', useBrandPrefix };
    }
    if (subLower === '/shop') {
      return { mode: 'website', page: 'shop', useBrandPrefix };
    }
    if (subLower === '/offers') {
      return { mode: 'website', page: 'offers', useBrandPrefix };
    }
    if (subLower === '/about') {
      return { mode: 'website', page: 'about', useBrandPrefix };
    }
    if (subLower === '/contact') {
      return { mode: 'website', page: 'contact', useBrandPrefix };
    }
    if (subLower === '/account') {
      return { mode: 'website', page: 'account', useBrandPrefix };
    }
    if (subLower === '/checkout') {
      return { mode: 'website', page: 'checkout', useBrandPrefix };
    }
    const prodMatch = sub.match(/^\/product\/([^/?#]+)/i);
    if (prodMatch && prodMatch[1]) {
      return {
        mode: 'website',
        page: 'product',
        productHandle: decodeURIComponent(prodMatch[1]),
        useBrandPrefix,
      };
    }
    if (subLower === '/' || subLower === '/home') {
      return { mode: 'website', page: 'home', useBrandPrefix };
    }
  } catch {
    return { mode: 'website', page: 'home', useBrandPrefix: false };
  }
  return { mode: 'website', page: 'home', useBrandPrefix: false };
}

function getCategoryLabel(biz: BusinessProfile, categoryId: string): string {
  if (!categoryId) return 'General';
  const cat = biz.categories.find((c) => c.id === categoryId);
  if (!cat) return 'General';
  if (cat.parentId) {
    const parent = biz.categories.find((p) => p.id === cat.parentId);
    if (parent) return parent.name;
  }
  return cat.name;
}

export async function resolveUniqueOwnerStoreSlug(
  ownerUid: string,
  desiredSlug: string,
  bizId?: string
): Promise<string> {
  const base = sanitizeStoreSlug(desiredSlug);
  const safeBizId = bizId ? toSafeFirestoreId(bizId, 'b1').slice(0, 64) : '';
  const uidSuffix = ownerUid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toLowerCase() || 'shop';
  const bizSuffix = safeBizId.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toLowerCase() || 'b2';

  const candidates = [
    base,
    sanitizeStoreSlug(`${base.slice(0, 44)}-${bizSuffix}`),
    sanitizeStoreSlug(`${base.slice(0, 44)}-${uidSuffix}`),
    sanitizeStoreSlug(`${base.slice(0, 40)}-${uidSuffix}-${bizSuffix}`),
    sanitizeStoreSlug(`${base.slice(0, 42)}-${uidSuffix}-2`),
  ];

  const seen = new Set<string>();
  try {
    for (const candidate of candidates) {
      if (!candidate || seen.has(candidate)) continue;
      seen.add(candidate);
      const snap = await getDoc(doc(firestoreDb, 'publicStores', candidate));
      if (!snap.exists()) return candidate;
      const data = snap.data() as { ownerUid?: string; bizId?: string };
      const sameOwner = typeof data?.ownerUid === 'string' && data.ownerUid === ownerUid;
      const sameBiz = !data?.bizId || !safeBizId || data.bizId === safeBizId;
      if (sameOwner && sameBiz) return candidate;
    }
    return sanitizeStoreSlug(`${base.slice(0, 38)}-${uidSuffix}-${Date.now().toString(36).slice(-4)}`);
  } catch {
    return sanitizeStoreSlug(`${base.slice(0, 40)}-${uidSuffix}`);
  }
}

const LAST_PUBLIC_STORE_CACHE_KEY = 'mbs_last_public_store_v1';

export interface FeaturedStoreSummary {
  storeSlug: string;
  storeName: string;
  source: 'cloud' | 'local' | 'fallback';
}

export function saveCachedPublicStoreMeta(storeSlug: string, storeName: string): void {
  if (typeof window === 'undefined') return;
  try {
    const safeSlug = sanitizeStoreSlug(storeSlug);
    const cleanName = clip(storeName, 120) || 'Online Store';
    localStorage.setItem(
      LAST_PUBLIC_STORE_CACHE_KEY,
      JSON.stringify({ storeSlug: safeSlug, storeName: cleanName })
    );
  } catch {
    // ignore storage errors
  }
}

export function readCachedPublicStoreMeta(): { storeSlug: string; storeName: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_PUBLIC_STORE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { storeSlug?: string; storeName?: string };
    if (!parsed?.storeSlug) return null;
    return {
      storeSlug: sanitizeStoreSlug(parsed.storeSlug),
      storeName: clip(parsed.storeName, 120) || 'Online Store',
    };
  } catch {
    return null;
  }
}

const lastFeaturedSigMap = new Map<string, string>();

export async function publishFeaturedStorePointer(params: {
  ownerUid: string;
  storeSlug: string;
  storeName: string;
  forcePin?: boolean;
}): Promise<boolean> {
  const { ownerUid, storeSlug, storeName, forcePin = false } = params;
  if (!ownerUid) return false;
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const cleanName = clip(storeName, 120) || 'Online Store';
  const sig = `${ownerUid}::${safeSlug}::${cleanName}`;
  if (!forcePin && lastFeaturedSigMap.get('featuredStore') === sig) {
    return true;
  }

  const ref = doc(firestoreDb, 'publicDirectory', 'featuredStore');
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        docId: 'featuredStore',
        storeSlug: safeSlug,
        storeName: cleanName,
        ownerUid: clip(ownerUid, 128),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      lastFeaturedSigMap.set('featuredStore', sig);
      return true;
    }

    const cur = existing.data() as { ownerUid?: string };
    if (forcePin || cur?.ownerUid === ownerUid) {
      await updateDoc(ref, {
        storeSlug: safeSlug,
        storeName: cleanName,
        ownerUid: clip(ownerUid, 128),
        active: true,
        updatedAt: serverTimestamp(),
      });
      lastFeaturedSigMap.set('featuredStore', sig);
      return true;
    }
    return false;
  } catch {
    // Non-owner-admin users silently skip if another primary store already claimed featuredStore
    return false;
  }
}

export async function fetchFeaturedStoreForLoginPage(): Promise<FeaturedStoreSummary> {
  try {
    const featSnap = await getDoc(doc(firestoreDb, 'publicDirectory', 'featuredStore'));
    if (featSnap.exists()) {
      const data = featSnap.data() as {
        storeSlug?: string;
        storeName?: string;
        active?: boolean;
      };
      if (data?.active !== false && data?.storeSlug) {
        return {
          storeSlug: sanitizeStoreSlug(data.storeSlug),
          storeName: clip(data.storeName, 120) || 'Online Store',
          source: 'cloud',
        };
      }
    }
  } catch {
    // fall through to local cache / default check
  }

  const cached = readCachedPublicStoreMeta();
  if (cached) {
    return {
      storeSlug: cached.storeSlug,
      storeName: cached.storeName,
      source: 'local',
    };
  }

  try {
    const defSnap = await getDoc(doc(firestoreDb, 'publicStores', 'mybusiness'));
    if (defSnap.exists()) {
      const d = defSnap.data() as { storeName?: string; active?: boolean };
      if (d?.active !== false) {
        return {
          storeSlug: 'mybusiness',
          storeName: clip(d.storeName, 120) || 'Online Store',
          source: 'cloud',
        };
      }
    }
  } catch {
    // fall through to fallback
  }

  return {
    storeSlug: 'mybusiness',
    storeName: 'Online Store',
    source: 'fallback',
  };
}

export async function resolveDefaultStoreSlug(): Promise<string> {
  try {
    const featured = await fetchFeaturedStoreForLoginPage();
    if (featured?.source === 'cloud' && featured.storeSlug) {
      return featured.storeSlug;
    }
  } catch {
    // continue
  }
  try {
    const snap = await getDocs(
      query(collection(firestoreDb, 'publicStores'), where('active', '==', true), limit(5))
    );
    if (!snap.empty) {
      const first = snap.docs[0].data() as { storeSlug?: string };
      if (first?.storeSlug) return sanitizeStoreSlug(first.storeSlug);
    }
  } catch {
    // continue
  }
  const cached = readCachedPublicStoreMeta();
  if (cached?.storeSlug) return cached.storeSlug;
  return 'mybusiness';
}

const lastSyncedStoreSigMap = new Map<string, string>();
const lastSyncedItemsSigMap = new Map<string, Map<string, string>>();

const REMOVED_BUSINESS_UNIT_RE = /^(printing press|pizza shop|pharmacy|restaurant)$/i;
const REMOVED_SVC_ITEM_ID_RE = /^svc_(print|pizza|rest|pharm)_/i;
const REMOVED_STARTER_ITEM_NAMES = new Set([
  'pizza dough flour (fine maida)',
  'mozzarella cheese block',
  'cheddar shredded cheese',
  'italian pizza marinara sauce',
  'chicken tikka boneless cubes',
  'fajita spiced chicken strips',
  'beef pepperoni slices',
  'black olives & jalapenos tin',
  'mushrooms & sweet corn pack',
  'pizza box 10" medium printed',
  'pizza box 13" large printed',
  'pizza cooking oil & oregano',
  'garlic mayo dip cups (pack 50)',
]);

export function isRemovedBusinessCatalogItem(input: {
  itemId?: string;
  serviceGroup?: string;
  businessUnit?: string;
  name?: string;
  location?: string;
}): boolean {
  if (input.itemId && REMOVED_SVC_ITEM_ID_RE.test(String(input.itemId).trim())) return true;
  if (input.serviceGroup && REMOVED_BUSINESS_UNIT_RE.test(String(input.serviceGroup).trim())) return true;
  if (input.businessUnit && REMOVED_BUSINESS_UNIT_RE.test(String(input.businessUnit).trim())) return true;
  if (input.location && /^(pizza kitchen|kitchen store)$/i.test(String(input.location).trim())) return true;
  const normName = String(input.name || '').trim().toLowerCase();
  if (normName && REMOVED_STARTER_ITEM_NAMES.has(normName)) return true;
  return false;
}

export function computeItemDiscountedPrice(
  basePrice: number,
  discVal: number | undefined,
  discType: 'pct' | 'flat' | undefined
): {
  originalPrice: number;
  finalPrice: number;
  discountAmount: number;
  discountPct: number;
  hasDiscount: boolean;
} {
  const base = Math.max(0, Math.round((Number(basePrice) || 0) * 100) / 100);
  const rawVal = Math.max(0, Number(discVal) || 0);
  if (base <= 0 || rawVal <= 0) {
    return {
      originalPrice: base,
      finalPrice: base,
      discountAmount: 0,
      discountPct: 0,
      hasDiscount: false,
    };
  }
  const type: 'pct' | 'flat' = discType === 'flat' ? 'flat' : 'pct';
  let discountAmount = 0;
  if (type === 'pct') {
    const pct = Math.min(100, rawVal);
    discountAmount = Math.round(((base * pct) / 100) * 100) / 100;
  } else {
    discountAmount = Math.min(base, Math.round(rawVal * 100) / 100);
  }
  const finalPrice = Math.max(0, Math.round((base - discountAmount) * 100) / 100);
  const actualOff = Math.round((base - finalPrice) * 100) / 100;
  const discountPct = base > 0 && actualOff > 0 ? Math.max(1, Math.round((actualOff / base) * 100)) : 0;
  return {
    originalPrice: base,
    finalPrice,
    discountAmount: actualOff,
    discountPct,
    hasDiscount: actualOff > 0,
  };
}

export function buildPublicStoreCatalogPayloads(
  biz: BusinessProfile,
  storeConfig: OnlineStoreConfig,
  storeSlug: string
): Map<string, PublicCatalogPayload> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const catalogMap = new Map<string, PublicCatalogPayload>();

  for (const it of biz.items || []) {
    if (it.deleted === true) continue;
    const safeItemId = toSafeFirestoreId(it.id, 'item');
    if (
      isRemovedBusinessCatalogItem({
        itemId: safeItemId,
        serviceGroup: it.serviceGroup,
        name: it.name,
        location: it.location,
      })
    ) {
      continue;
    }
    const inStock = it.storeInStockManual
      ? Boolean(it.storeInStock)
      : it.type === 'service' || Number(it.stock) > 0;
    const visible = it.storeVisible !== false && !it.isDraft;
    const basePrice = Math.max(
      0,
      Number(typeof it.storePrice === 'number' ? it.storePrice : it.sellPrice) || 0
    );
    const showDiscOnWeb = Boolean(it.showDiscountOnOnlineStore);
    const discCalc = showDiscOnWeb
      ? computeItemDiscountedPrice(basePrice, it.discVal, it.discType)
      : {
          originalPrice: basePrice,
          finalPrice: basePrice,
          discountAmount: 0,
          discountPct: 0,
          hasDiscount: false,
        };
    const price = discCalc.hasDiscount ? discCalc.finalPrice : basePrice;
    const catLabel = clip(getCategoryLabel(biz, it.categoryId), 80);
    const itemType: 'product' | 'service' = it.type === 'service' ? 'service' : 'product';
    const serviceGroup =
      itemType === 'service'
        ? clip(it.serviceGroup || catLabel || 'Business Service', 60)
        : clip(it.serviceGroup, 60);

    const explicitWhs =
      typeof it.storeWholesalePrice === 'number' && it.storeWholesalePrice > 0
        ? Math.round(it.storeWholesalePrice * 100) / 100
        : 0;
    const tierCandidates = (it.wholesaleBreaks || [])
      .map((wb) => Number(wb.price) || 0)
      .filter((r) => r > 0 && r < price);
    const fallbackWhs = tierCandidates.length > 0 ? Math.min(...tierCandidates) : 0;
    const resolvedWholesalePrice = explicitWhs > 0 ? explicitWhs : fallbackWhs;

    const rawImages = Array.isArray(it.images) ? it.images : [];
    const safeImages = rawImages
      .map((u) => clipMedia(u, 160000))
      .filter(Boolean)
      .slice(0, 8);
    if (safeImages.length === 0 && it.image) {
      const fullPrimary = clipMedia(it.image, 160000);
      if (fullPrimary) safeImages.push(fullPrimary);
    }
    const primaryImage =
      clipMedia(it.image, 38500) ||
      safeImages.find((u) => u.length <= 38500) ||
      '';
    const safeVideos = (Array.isArray(it.videos) ? it.videos : [])
      .map((v) => clip(v, 300))
      .filter((v) => /^https:\/\//i.test(v))
      .slice(0, 4);
    const generatedHandle = clip(
      (it.urlHandle || it.name || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s-]+/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-'),
      100
    );

    catalogMap.set(safeItemId, {
      itemId: safeItemId,
      storeSlug: safeSlug,
      name: clip(it.name || 'Item', 160) || 'Item',
      code: clip(it.code, 60),
      categoryName: catLabel,
      unit: clip(it.unit || (itemType === 'service' ? 'SRV' : 'PCS'), 24),
      price,
      wholesalePrice: resolvedWholesalePrice,
      originalPrice: discCalc.hasDiscount ? discCalc.originalPrice : 0,
      discountVal: discCalc.hasDiscount ? Math.max(0, Number(it.discVal) || 0) : 0,
      discountType: it.discType === 'flat' ? 'flat' : 'pct',
      showDiscountOnOnlineStore: showDiscOnWeb,
      inStock,
      stockQty: itemType === 'service' ? 9999 : Math.max(0, Number(it.stock) || 0),
      visible,
      image: primaryImage,
      images: safeImages,
      videos: safeVideos,
      itemType,
      serviceGroup,
      description: clip(it.description, 500),
      showDescriptionOnOnlineStore: Boolean(it.showDescriptionOnOnlineStore),
      shortDescription: clip(it.shortDescription, 1500),
      longDescription: clip(it.longDescription, 8000),
      isNewArrival: Boolean(it.isNewArrival),
      isBestSelling: Boolean(it.isBestSelling),
      isDraft: Boolean(it.isDraft),
      urlHandle: generatedHandle,
      brand: clip(it.brand, 80),
      weight: clip(it.weight, 60),
      dimensions: clip(it.dimensions, 80),
    });
  }

  // Auto-sync specialized MBS service directories only when explicitly enabled in Online Store settings
  if (storeConfig.syncServicesToStore === true) {
    const bizGen = biz.appSettings?.general;
    const travelPackagesSource =
      biz.travelPackages && biz.travelPackages.length > 0
        ? biz.travelPackages
        : bizGen?.travelButton
        ? createDefaultTravelPackages(biz.currency)
        : [];

    for (const pkg of travelPackagesSource) {
      const safeId = toSafeFirestoreId(`svc_travel_${pkg.id}`, 'svc_travel');
      if (catalogMap.has(safeId)) continue;
      const computedPkgPrice =
        Number(pkg.totalSalePrice) > 0
          ? Number(pkg.totalSalePrice)
          : (Number(pkg.ticketSalePrice) || 0) +
            (Number(pkg.busSalePrice) || 0) +
            (pkg.busLegs || []).reduce((s, l) => s + (Number(l.salePrice) || 0), 0) +
            (Number(pkg.visaSalePrice) || 0) +
            (Number(pkg.ziyaratSalePrice) || 0) +
            (pkg.hotels || []).reduce(
              (s, h) =>
                s +
                Math.max(1, Number(h.totalRooms) || 1) *
                  Math.max(0, Number(h.totalNights) || 0) *
                  (Number(h.salePrice) || 0),
              0
            );
      catalogMap.set(safeId, {
        itemId: safeId,
        storeSlug: safeSlug,
        name: clip(pkg.packageName || 'Travel Package', 160) || 'Travel Package',
        code: clip(
          pkg.mode === 'by_air' ? pkg.airlineName || 'AIR-PKG' : pkg.busCompanyName || 'BUS-PKG',
          60
        ),
        categoryName: clip(pkg.visaType ? `Travel · ${pkg.visaType}` : 'Travel Agency', 80),
        unit: pkg.mode === 'by_air' ? 'AIR' : 'PKG',
        price: Math.max(0, Number(computedPkgPrice) || 0),
        inStock: true,
        visible: true,
        image: '',
        itemType: 'service',
        serviceGroup: 'Travel Agency',
      });
    }

  }

  return catalogMap;
}

export function buildPublicStoreOnlineBanks(
  biz: BusinessProfile,
  onlineBankIds?: string[]
): PublicStoreBankAccount[] {
  const selectedBankIds = new Set(
    onlineBankIds && onlineBankIds.length > 0
      ? onlineBankIds
      : biz.onlineStore?.onlineBankIds || []
  );
  return (biz.banks || [])
    .filter((b) => Boolean(b.showOnOnlineStore) || selectedBankIds.has(b.id))
    .slice(0, 10)
    .map((b) => ({
      bankId: clip(b.id, 64) || 'bank',
      name: clip(b.name, 120) || 'Bank Account',
      accountOwner: clip(b.accountOwner, 120),
      accountNumber: clip(b.accountNumber, 80),
      iban: clip(b.iban, 80),
      qrUrl: clipMedia(b.qrUrl, 45000),
      notes: clip(b.notes, 200),
    }));
}

const PUBLIC_STORE_ALLOWED_KEYS = new Set([
  'storeSlug',
  'ownerUid',
  'bizId',
  'currency',
  'storeName',
  'description',
  'address',
  'gstNumber',
  'phone',
  'email',
  'logo',
  'deliveryChargesEnabled',
  'deliveryCharge',
  'freeDeliveryMinOrder',
  'allowPickupNoDelivery',
  'deliveryNote',
  'followerCount',
  'active',
  'onlineBanks',
  'customWebsiteUrl',
  'marketConnected',
  'createdAt',
  'updatedAt',
]);

export async function publishPublicStoreToCloud(params: {
  ownerUid: string;
  biz: BusinessProfile;
  storeConfig: OnlineStoreConfig;
  force?: boolean;
  isOwnerAdmin?: boolean;
  skipFeaturedPointer?: boolean;
}): Promise<string> {
  const {
    ownerUid,
    biz,
    storeConfig,
    force = false,
    isOwnerAdmin = false,
    skipFeaturedPointer = false,
  } = params;
  if (!ownerUid) return sanitizeStoreSlug(storeConfig.slug);

  const safeSlug = await resolveUniqueOwnerStoreSlug(
    ownerUid,
    storeConfig.slug || biz.name,
    biz.id
  );
  const followers = biz.onlineFollowers || [];
  const activeFollowerCount = followers.filter((f) => f.active !== false).length;

  const onlineBanks = buildPublicStoreOnlineBanks(biz, storeConfig.onlineBankIds);

  const storePayload = {
    storeSlug: safeSlug,
    ownerUid: clip(ownerUid, 128),
    bizId: toSafeFirestoreId(biz.id || 'b1', 'b1').slice(0, 64),
    currency: clip(biz.currency || 'PKR', 12) || 'PKR',
    storeName: clip(storeConfig.storeName || biz.name || 'Online Store', 120) || 'Online Store',
    description: clip(storeConfig.description, 300),
    address: clip(storeConfig.address, 300),
    gstNumber: clip(storeConfig.gstNumber, 60),
    phone: clip(storeConfig.phone, 40),
    email: clip(storeConfig.email, 120),
    logo: clipMedia(storeConfig.logo, 58000),
    deliveryChargesEnabled: storeConfig.deliveryChargesEnabled !== false,
    deliveryCharge: Math.max(0, Number(storeConfig.deliveryCharge) || 0),
    freeDeliveryMinOrder: Math.max(0, Number(storeConfig.freeDeliveryMinOrder) || 0),
    allowPickupNoDelivery: storeConfig.allowPickupNoDelivery !== false,
    deliveryNote: clip(storeConfig.deliveryNote, 160),
    followerCount: activeFollowerCount,
    active: storeConfig.active !== false,
    onlineBanks,
    customWebsiteUrl: clip(
      (() => {
        const normalized = normalizeWebsiteUrl(storeConfig.customWebsiteUrl);
        return /idaistores43\.onrender\.com/i.test(normalized) ? '' : normalized;
      })(),
      240
    ),
    marketConnected: false,
  };

  saveCachedPublicStoreMeta(safeSlug, storePayload.storeName);

  const storeSig = JSON.stringify(storePayload);
  const cacheKey = `${ownerUid}::${biz.id}::${safeSlug}`;
  const storePath = `publicStores/${safeSlug}`;
  const storeRef = doc(firestoreDb, 'publicStores', safeSlug);

  if (force || lastSyncedStoreSigMap.get(cacheKey) !== storeSig) {
    try {
      const existing = await getDoc(storeRef);
      if (!existing.exists()) {
        await setDoc(storeRef, {
          ...storePayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existingData = (existing.data() || {}) as Record<string, unknown>;
        const existingKeys = Object.keys(existingData);
        const hasUnexpectedKey = existingKeys.some((k) => !PUBLIC_STORE_ALLOWED_KEYS.has(k));
        const hasCreatedAt = Boolean(existingData.createdAt);

        if (hasUnexpectedKey || !hasCreatedAt) {
          await setDoc(storeRef, {
            ...storePayload,
            ownerUid:
              typeof existingData.ownerUid === 'string' && existingData.ownerUid
                ? existingData.ownerUid
                : storePayload.ownerUid,
            createdAt: hasCreatedAt ? existingData.createdAt : serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const { storeSlug: _s, ownerUid: _o, ...mutableFields } = storePayload;
          try {
            await updateDoc(storeRef, {
              ...mutableFields,
              updatedAt: serverTimestamp(),
            });
          } catch {
            await setDoc(storeRef, {
              ...storePayload,
              ownerUid:
                typeof existingData.ownerUid === 'string' && existingData.ownerUid
                  ? existingData.ownerUid
                  : storePayload.ownerUid,
              createdAt: existingData.createdAt || serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      lastSyncedStoreSigMap.set(cacheKey, storeSig);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, storePath);
    }
  }

  // Register/refresh login-page featured store pointer (if primary business & unclaimed, owned, or Owner Admin)
  if (!skipFeaturedPointer) {
    void publishFeaturedStorePointer({
      ownerUid,
      storeSlug: safeSlug,
      storeName: storePayload.storeName,
      forcePin: isOwnerAdmin,
    }).catch(() => {});
  }

  // Sync catalog items + business module services incrementally to /publicStores/{storeSlug}/items/{itemId}
  const prevItemSigs = lastSyncedItemsSigMap.get(cacheKey) || new Map<string, string>();
  const nextItemSigs = new Map<string, string>();
  const catalogMap = buildPublicStoreCatalogPayloads(biz, storeConfig, safeSlug);

  const pendingOps: {
    type: 'upsert' | 'delete';
    itemId: string;
    data?: PublicCatalogPayload;
  }[] = [];

  for (const [safeItemId, payload] of catalogMap.entries()) {
    const sig = JSON.stringify(payload);
    nextItemSigs.set(safeItemId, sig);
    if (force || prevItemSigs.get(safeItemId) !== sig) {
      pendingOps.push({ type: 'upsert', itemId: safeItemId, data: payload });
    }
  }

  for (const oldItemId of prevItemSigs.keys()) {
    if (!catalogMap.has(oldItemId)) {
      pendingOps.push({ type: 'delete', itemId: oldItemId });
    }
  }

  if (pendingOps.length > 0) {
    // Check existing item doc IDs only on first pass of a session (or force republish) so updates vs creates match rules
    let existingItemIds: Set<string> | null = null;
    if (force || prevItemSigs.size === 0) {
      try {
        const snap = await getDocs(
          query(collection(firestoreDb, 'publicStores', safeSlug, 'items'), limit(1000))
        );
        existingItemIds = new Set(snap.docs.map((d) => d.id));
        for (const d of snap.docs) {
          if (!catalogMap.has(d.id)) {
            pendingOps.push({ type: 'delete', itemId: d.id });
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, `publicStores/${safeSlug}/items`);
      }
    }

    const chunkSize = 40;
    for (let i = 0; i < pendingOps.length; i += chunkSize) {
      const slice = pendingOps.slice(i, i + chunkSize);
      const batch = writeBatch(firestoreDb);
      for (const op of slice) {
        const itemRef = doc(firestoreDb, 'publicStores', safeSlug, 'items', op.itemId);
        if (op.type === 'delete') {
          batch.delete(itemRef);
        } else if (op.data) {
          const alreadyExists = existingItemIds
            ? existingItemIds.has(op.itemId)
            : prevItemSigs.has(op.itemId);
          if (alreadyExists) {
            const { itemId: _id, storeSlug: _ss, ...mutable } = op.data;
            batch.update(itemRef, {
              ...mutable,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(itemRef, {
              ...op.data,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `publicStores/${safeSlug}/items`);
      }
    }
  }

  lastSyncedItemsSigMap.set(cacheKey, nextItemSigs);
  return safeSlug;
}

export async function publishStaffOnlineBanksToCloud(params: {
  mainOwnerUid: string;
  biz: BusinessProfile;
  storeSlug?: string;
  onlineBankIds?: string[];
}): Promise<string> {
  const { mainOwnerUid, biz, storeSlug, onlineBankIds } = params;
  if (!mainOwnerUid) return sanitizeStoreSlug(storeSlug || biz.onlineStore?.slug || biz.name);

  const safeSlug = await resolveUniqueOwnerStoreSlug(
    mainOwnerUid,
    storeSlug || biz.onlineStore?.slug || biz.name,
    biz.id
  );
  const storePath = `publicStores/${safeSlug}`;
  const storeRef = doc(firestoreDb, 'publicStores', safeSlug);
  const onlineBanks = buildPublicStoreOnlineBanks(biz, onlineBankIds);

  try {
    const snap = await getDoc(storeRef);
    if (!snap.exists()) return safeSlug;
    await updateDoc(storeRef, {
      onlineBanks,
      updatedAt: serverTimestamp(),
    });
    return safeSlug;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, storePath);
  }
}

export async function publishSingleNotificationToCloud(
  storeSlug: string,
  notif: OnlineStoreNotification
): Promise<void> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeNotifId = toSafeFirestoreId(notif.id, 'notif');
  const path = `publicStores/${safeSlug}/notifications/${safeNotifId}`;
  try {
    await setDoc(doc(firestoreDb, 'publicStores', safeSlug, 'notifications', safeNotifId), {
      notifId: safeNotifId,
      storeSlug: safeSlug,
      type: notif.type === 'announcement' ? 'announcement' : 'new_product',
      productId: clip(notif.productId, 128),
      productName: clip(notif.productName, 160) || 'New Product',
      productPrice: Math.max(0, Number(notif.productPrice) || 0),
      productImage: clipMedia(notif.productImage, 28000),
      categoryName: clip(notif.categoryName, 80),
      title: clip(notif.title, 160) || 'New Product Available',
      message: clip(notif.message, 500) || 'Check out our latest product in store.',
      sentAt: clip(notif.sentAt, 60),
      date: clip(notif.date, 20),
      followerCount: Math.max(0, Math.round(Number(notif.followerCount) || 0)),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchPublicStorefront(storeSlug: string): Promise<{
  store: PublicStoreSnapshot | null;
  items: PublicStoreItemSnapshot[];
  notifications: PublicStoreNotificationSnapshot[];
}> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const storePath = `publicStores/${safeSlug}`;
  let storeDoc: PublicStoreSnapshot | null = null;
  try {
    const snap = await getDoc(doc(firestoreDb, 'publicStores', safeSlug));
    if (!snap.exists()) {
      return { store: null, items: [], notifications: [] };
    }
    storeDoc = snap.data() as PublicStoreSnapshot;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, storePath);
  }

  let items: PublicStoreItemSnapshot[] = [];
  const itemsPath = `publicStores/${safeSlug}/items`;
  try {
    const q = query(
      collection(firestoreDb, 'publicStores', safeSlug, 'items'),
      where('visible', '==', true),
      limit(400)
    );
    const snap = await getDocs(q);
    items = snap.docs.map((d) => d.data() as PublicStoreItemSnapshot);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, itemsPath);
  }

  let notifications: PublicStoreNotificationSnapshot[] = [];
  const notifsPath = `publicStores/${safeSlug}/notifications`;
  try {
    const q = query(
      collection(firestoreDb, 'publicStores', safeSlug, 'notifications'),
      where('active', '==', true),
      limit(40)
    );
    const snap = await getDocs(q);
    notifications = snap.docs
      .map((d) => d.data() as PublicStoreNotificationSnapshot)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.sentAt || '').localeCompare(a.sentAt || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, notifsPath);
  }

  return { store: storeDoc, items, notifications };
}

export function subscribePublicStorefrontLive(
  storeSlug: string,
  callbacks: {
    onStore: (store: PublicStoreSnapshot | null) => void;
    onItems: (items: PublicStoreItemSnapshot[]) => void;
    onNotifications: (notifications: PublicStoreNotificationSnapshot[]) => void;
    onError?: (err: Error) => void;
  }
): () => void {
  const safeSlug = sanitizeStoreSlug(storeSlug);

  const unsubStore = onSnapshot(
    doc(firestoreDb, 'publicStores', safeSlug),
    (snap) => {
      callbacks.onStore(snap.exists() ? (snap.data() as PublicStoreSnapshot) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `publicStores/${safeSlug}`);
      } catch (e) {
        callbacks.onError?.(e instanceof Error ? e : new Error('Store read error'));
      }
    }
  );

  const unsubItems = onSnapshot(
    query(
      collection(firestoreDb, 'publicStores', safeSlug, 'items'),
      where('visible', '==', true),
      limit(400)
    ),
    (snap) => {
      callbacks.onItems(snap.docs.map((d) => d.data() as PublicStoreItemSnapshot));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `publicStores/${safeSlug}/items`);
      } catch (e) {
        callbacks.onError?.(e instanceof Error ? e : new Error('Items read error'));
      }
    }
  );

  const unsubNotifs = onSnapshot(
    query(
      collection(firestoreDb, 'publicStores', safeSlug, 'notifications'),
      where('active', '==', true),
      limit(40)
    ),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PublicStoreNotificationSnapshot)
        .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.sentAt || '').localeCompare(a.sentAt || ''));
      callbacks.onNotifications(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `publicStores/${safeSlug}/notifications`);
      } catch (e) {
        callbacks.onError?.(e instanceof Error ? e : new Error('Notifications read error'));
      }
    }
  );

  return () => {
    unsubStore();
    unsubItems();
    unsubNotifs();
  };
}

export async function createPublicStoreOrderInCloud(
  storeSlug: string,
  order: OnlineStoreOrder
): Promise<void> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeOrderId = toSafeFirestoreId(order.id, 'ord');
  const path = `publicStores/${safeSlug}/orders/${safeOrderId}`;
  const todayFallback = new Date().toISOString().split('T')[0];
  const safeDate = clip(order.date, 20) || todayFallback;
  const safePlacedAt = clip(order.placedAt, 60) || safeDate;
  const rawPhone = clip(order.phone, 40);
  const safePhone = rawPhone.length >= 3 ? rawPhone : rawPhone ? rawPhone.padEnd(3, '0') : '000';
  const safeItems = (order.items || []).slice(0, 100).map((it) => ({
    itemId: clip(it.itemId, 128),
    name: clip(it.name, 160),
    qty: Math.max(0, Number(it.qty) || 0),
    price: Math.max(0, Number(it.price) || 0),
    total: Math.max(0, Number(it.total) || 0),
  }));
  if (safeItems.length === 0) {
    throw new Error('Order must contain at least one item.');
  }

  const storeSnap = await getDoc(doc(firestoreDb, 'publicStores', safeSlug));
  if (!storeSnap.exists()) {
    throw new Error('Online store is not published yet. Please try again in a moment.');
  }
  const storeData = storeSnap.data() as { active?: boolean };
  if (storeData?.active === false) {
    throw new Error('This online store is currently paused and not accepting new orders.');
  }

  try {
    const orderPayload: Record<string, unknown> = {
      orderId: safeOrderId,
      storeSlug: safeSlug,
      orderNo: clip(order.orderNo, 40) || safeOrderId.slice(-6),
      orderRefId: clip(order.orderRefId, 80) || safeOrderId,
      placedAt: safePlacedAt,
      date: safeDate,
      status: 'Open',
      customerName: clip(order.customerName, 120) || 'Customer',
      phone: safePhone,
      address: clip(order.address, 300),
      deliveryType: order.deliveryType === 'pickup' ? 'pickup' : 'delivery',
      firmId: clip(order.firmId, 64),
      firmName: clip(order.firmName, 160),
      items: safeItems,
      subtotal: Math.max(0, Number(order.subtotal) || 0),
      discount: Math.max(0, Number(order.discount) || 0),
      otherCharges: Math.max(0, Number(order.otherCharges) || 0),
      total: Math.max(0, Number(order.total) || 0),
      convertedToSale: false,
      convertedInvNo: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (order.customerEmail) orderPayload.customerEmail = clip(order.customerEmail, 120);
    if (order.customerUid) orderPayload.customerUid = clip(order.customerUid, 128);
    if (order.customerType === 'wholesale' || order.customerType === 'retail') {
      orderPayload.customerType = order.customerType;
    }
    if (order.wholesaleId) orderPayload.wholesaleId = clip(order.wholesaleId, 40);
    if (order.paymentMethod === 'cod' || order.paymentMethod === 'bank_transfer') {
      orderPayload.paymentMethod = order.paymentMethod;
    }
    if (order.paymentBankId) orderPayload.paymentBankId = clip(order.paymentBankId, 64);
    if (order.paymentBankName) orderPayload.paymentBankName = clip(order.paymentBankName, 120);
    if (order.paymentBankTitle) orderPayload.paymentBankTitle = clip(order.paymentBankTitle, 120);
    if (order.paymentBankAccountNo) {
      orderPayload.paymentBankAccountNo = clip(order.paymentBankAccountNo, 80);
    }
    if (order.paymentBankIban) orderPayload.paymentBankIban = clip(order.paymentBankIban, 80);
    if (order.paymentRef) orderPayload.paymentRef = clip(order.paymentRef, 120);
    if (order.paymentSlip) orderPayload.paymentSlip = clipMedia(order.paymentSlip, 80000);

    await setDoc(doc(firestoreDb, 'publicStores', safeSlug, 'orders', safeOrderId), orderPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createPublicStoreFollowerInCloud(
  storeSlug: string,
  follower: OnlineStoreFollower
): Promise<void> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeFollowerId = toSafeFirestoreId(follower.id, 'fol');
  const path = `publicStores/${safeSlug}/followers/${safeFollowerId}`;
  const todayFallback = new Date().toISOString().split('T')[0];
  const safeDate = clip(follower.date, 20) || todayFallback;
  const safeFollowedAt = clip(follower.followedAt, 60) || safeDate;
  const rawPhone = clip(follower.phone, 40);
  const safePhone = rawPhone.length >= 3 ? rawPhone : rawPhone ? rawPhone.padEnd(3, '0') : '000';

  const storeSnap = await getDoc(doc(firestoreDb, 'publicStores', safeSlug));
  if (!storeSnap.exists()) {
    throw new Error('Online store is not published yet. Please try again in a moment.');
  }
  const storeData = storeSnap.data() as { active?: boolean };
  if (storeData?.active === false) {
    throw new Error('This online store is currently paused.');
  }

  try {
    await setDoc(doc(firestoreDb, 'publicStores', safeSlug, 'followers', safeFollowerId), {
      followerId: safeFollowerId,
      storeSlug: safeSlug,
      name: clip(follower.name, 120) || 'Customer',
      phone: safePhone,
      email: clip(follower.email, 120),
      followedAt: safeFollowedAt,
      date: safeDate,
      notifyWhatsApp: follower.notifyWhatsApp !== false,
      notifyBrowser: follower.notifyBrowser !== false,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePublicStoreOrderInCloud(
  storeSlug: string,
  order: OnlineStoreOrder
): Promise<void> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeOrderId = toSafeFirestoreId(order.id, 'ord');
  const path = `publicStores/${safeSlug}/orders/${safeOrderId}`;
  const ref = doc(firestoreDb, 'publicStores', safeSlug, 'orders', safeOrderId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      status: order.status,
      otherCharges: Math.max(0, Number(order.otherCharges) || 0),
      total: Math.max(0, Number(order.total) || 0),
      convertedToSale: Boolean(order.convertedToSale),
      convertedInvNo: clip(order.convertedInvNo, 60),
      orderConfirmed: Boolean(order.orderConfirmed),
      orderConfirmedAt: clip(order.orderConfirmedAt, 60),
      orderConfirmedNote: clip(order.orderConfirmedNote, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncLinkedOnlineOrderForInvoice(
  biz: BusinessProfile,
  invoiceId: string,
  nextStatus: 'confirmed' | 'delivered' | 'returned'
): Promise<void> {
  const inv = (biz.invoices || []).find((i) => i.id === invoiceId);
  const invNoClean = (inv?.invNo || '').trim().toLowerCase();
  if (!invNoClean) return;
  const matched = (biz.onlineOrders || []).find(
    (o) => (o.convertedInvNo || '').trim().toLowerCase() === invNoClean
  );
  if (!matched || matched.status === 'Cancelled') return;
  const orderStatus: OnlineStoreOrder['status'] =
    nextStatus === 'delivered'
      ? 'Delivered'
      : nextStatus === 'returned'
        ? 'Returned'
        : 'Open';
  const nextOrder: OnlineStoreOrder = {
    ...matched,
    status: orderStatus,
    updatedAt: Date.now(),
  };
  void fetch(`/api/store/orders/${encodeURIComponent(matched.id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({
      status: orderStatus,
      convertedToSale: Boolean(nextOrder.convertedToSale),
      convertedInvNo: nextOrder.convertedInvNo || '',
    }),
  }).catch(() => {});
  const slug = sanitizeStoreSlug(biz.onlineStore?.slug || biz.name || 'mybusiness');
  if (auth.currentUser && slug) {
    void updatePublicStoreOrderInCloud(slug, nextOrder).catch(() => {});
  }
}

export async function deletePublicStoreFollowerInCloud(
  storeSlug: string,
  followerId: string
): Promise<void> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeFollowerId = toSafeFirestoreId(followerId, 'fol');
  const path = `publicStores/${safeSlug}/followers/${safeFollowerId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'publicStores', safeSlug, 'followers', safeFollowerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapCloudOrderDoc(d: QueryDocumentSnapshot): OnlineStoreOrder {
  const x = d.data() as Record<string, unknown>;
  return {
    id: String(x.orderId || d.id),
    orderNo: String(x.orderNo || d.id.slice(-4)),
    orderRefId: String(x.orderRefId || d.id),
    placedAt: String(x.placedAt || ''),
    date: String(x.date || ''),
    status:
      x.status === 'Delivered' || x.status === 'Cancelled' || x.status === 'Returned'
        ? x.status
        : 'Open',
    customerName: String(x.customerName || 'Customer'),
    address: String(x.address || ''),
    phone: String(x.phone || ''),
    firmId: x.firmId ? String(x.firmId) : undefined,
    firmName: x.firmName ? String(x.firmName) : undefined,
    deliveryType: x.deliveryType === 'pickup' ? 'pickup' : 'delivery',
    items: Array.isArray(x.items) ? (x.items as OnlineStoreOrder['items']) : [],
    subtotal: Number(x.subtotal) || 0,
    discount: Number(x.discount) || 0,
    otherCharges: Number(x.otherCharges) || 0,
    total: Number(x.total) || 0,
    convertedToSale: Boolean(x.convertedToSale),
    convertedInvNo: x.convertedInvNo ? String(x.convertedInvNo) : undefined,
    customerEmail: x.customerEmail ? String(x.customerEmail) : undefined,
    customerUid: x.customerUid ? String(x.customerUid) : undefined,
    customerType:
      x.customerType === 'wholesale' || x.customerType === 'retail' ? x.customerType : undefined,
    wholesaleId: x.wholesaleId ? String(x.wholesaleId) : undefined,
    paymentMethod:
      x.paymentMethod === 'bank_transfer' || x.paymentMethod === 'cod'
        ? x.paymentMethod
        : undefined,
    paymentBankId: x.paymentBankId ? String(x.paymentBankId) : undefined,
    paymentBankName: x.paymentBankName ? String(x.paymentBankName) : undefined,
    paymentBankTitle: x.paymentBankTitle ? String(x.paymentBankTitle) : undefined,
    paymentBankAccountNo: x.paymentBankAccountNo ? String(x.paymentBankAccountNo) : undefined,
    paymentBankIban: x.paymentBankIban ? String(x.paymentBankIban) : undefined,
    paymentRef: x.paymentRef ? String(x.paymentRef) : undefined,
    paymentSlip: x.paymentSlip ? String(x.paymentSlip) : undefined,
  };
}

export async function fetchOwnerPublicStoresByUid(ownerUid: string): Promise<PublicStoreSnapshot[]> {
  if (!ownerUid) return [];
  try {
    const snap = await getDocs(
      query(
        collection(firestoreDb, 'publicStores'),
        where('ownerUid', '==', ownerUid),
        limit(30)
      )
    );
    return snap.docs
      .map((d) => d.data() as PublicStoreSnapshot)
      .filter((s) => Boolean(s?.storeSlug));
  } catch {
    return [];
  }
}

export async function verifyOwnedPublicStoreSlug(
  storeSlug: string,
  expectedOwnerUid?: string
): Promise<boolean> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const uid = expectedOwnerUid || auth.currentUser?.uid || '';
  if (!safeSlug || !uid) return false;
  try {
    const snap = await getDoc(doc(firestoreDb, 'publicStores', safeSlug));
    if (!snap.exists()) return false;
    const data = snap.data() as { ownerUid?: string };
    return typeof data?.ownerUid === 'string' && data.ownerUid === uid;
  } catch {
    return false;
  }
}

function sortOrdersNewestFirst(orders: OnlineStoreOrder[]): OnlineStoreOrder[] {
  return [...orders].sort((a, b) => {
    const ka = `${a.date || ''} ${a.placedAt || ''}`.trim();
    const kb = `${b.date || ''} ${b.placedAt || ''}`.trim();
    if (kb !== ka) return kb.localeCompare(ka);
    return (b.orderNo || '').localeCompare(a.orderNo || '');
  });
}

export async function fetchPublicStoreOrdersFromCloud(
  storeSlug: string,
  options?: { skipOwnerCheck?: boolean; ownerUid?: string }
): Promise<OnlineStoreOrder[]> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  if (!safeSlug) return [];
  if (!options?.skipOwnerCheck) {
    const isOwner = await verifyOwnedPublicStoreSlug(safeSlug, options?.ownerUid);
    if (!isOwner) return [];
  }
  const path = `publicStores/${safeSlug}/orders`;
  const ordersCol = collection(firestoreDb, 'publicStores', safeSlug, 'orders');
  try {
    const snap = await getDocs(query(ordersCol, orderBy('createdAt', 'desc'), limit(150)));
    if (!snap.empty) {
      return sortOrdersNewestFirst(snap.docs.map(mapCloudOrderDoc));
    }
    // Fallback query in case any order doc lacks createdAt
    const plainSnap = await getDocs(query(ordersCol, limit(150)));
    return sortOrdersNewestFirst(plainSnap.docs.map(mapCloudOrderDoc));
  } catch (error) {
    try {
      const plainSnap = await getDocs(query(ordersCol, limit(150)));
      return sortOrdersNewestFirst(plainSnap.docs.map(mapCloudOrderDoc));
    } catch {
      handleFirestoreError(error, OperationType.LIST, path);
      return [];
    }
  }
}

export function subscribeOwnerPublicStoreActivity(
  storeSlug: string,
  onOrders: (orders: OnlineStoreOrder[]) => void,
  onFollowers: (followers: OnlineStoreFollower[]) => void,
  onError?: (err: Error) => void,
  expectedOwnerUid?: string
): () => void {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  let cancelled = false;
  let unsubOrders: (() => void) | null = null;
  let unsubFollowers: (() => void) | null = null;

  void verifyOwnedPublicStoreSlug(safeSlug, expectedOwnerUid).then((isOwner) => {
    if (cancelled || !isOwner) return;

    const ordersCol = collection(firestoreDb, 'publicStores', safeSlug, 'orders');
    const attachFallbackOrders = () => {
      if (cancelled) return;
      unsubOrders?.();
      unsubOrders = onSnapshot(
        query(ordersCol, limit(150)),
        (snap) => {
          onOrders(sortOrdersNewestFirst(snap.docs.map(mapCloudOrderDoc)));
        },
        (fallbackErr) => {
          try {
            handleFirestoreError(fallbackErr, OperationType.LIST, `publicStores/${safeSlug}/orders`);
          } catch (e) {
            onError?.(e instanceof Error ? e : new Error('Failed to sync store orders'));
          }
        }
      );
    };

    // Unordered live snapshot captures ALL order docs immediately (including any missing createdAt)
    unsubOrders = onSnapshot(
      query(ordersCol, limit(150)),
      (snap) => {
        onOrders(sortOrdersNewestFirst(snap.docs.map(mapCloudOrderDoc)));
      },
      (error) => {
        if (/permission-denied|Missing or insufficient permissions/i.test(String(error))) {
          try {
            handleFirestoreError(error, OperationType.LIST, `publicStores/${safeSlug}/orders`);
          } catch (e) {
            onError?.(e instanceof Error ? e : new Error('Failed to sync store orders'));
          }
          return;
        }
        attachFallbackOrders();
      }
    );

    unsubFollowers = onSnapshot(
      query(collection(firestoreDb, 'publicStores', safeSlug, 'followers'), limit(300)),
      (snap) => {
        const followers: OnlineStoreFollower[] = snap.docs.map((d) => {
          const x = d.data() as Record<string, unknown>;
          return {
            id: String(x.followerId || d.id),
            name: String(x.name || 'Customer'),
            phone: String(x.phone || ''),
            email: x.email ? String(x.email) : undefined,
            followedAt: String(x.followedAt || ''),
            date: String(x.date || ''),
            notifyWhatsApp: x.notifyWhatsApp !== false,
            notifyBrowser: x.notifyBrowser !== false,
            active: x.active !== false,
            source: 'storefront',
          };
        });
        onFollowers(followers);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, `publicStores/${safeSlug}/followers`);
        } catch (e) {
          onError?.(e instanceof Error ? e : new Error('Failed to sync store followers'));
        }
      }
    );
  });

  return () => {
    cancelled = true;
    unsubOrders?.();
    unsubFollowers?.();
  };
}

export interface CustomerStoreOrderRecord {
  storeSlug: string;
  storeName: string;
  storePhone: string;
  currency: string;
  order: OnlineStoreOrder;
}

export async function fetchCustomerOrdersAcrossStores(
  stores: PublicStoreSnapshot[],
  customerUid: string
): Promise<CustomerStoreOrderRecord[]> {
  if (!customerUid || stores.length === 0) return [];
  const targets = stores.filter((s) => Boolean(s.storeSlug)).slice(0, 25);
  const results = await Promise.all(
    targets.map(async (store) => {
      try {
        const snap = await getDocs(
          query(
            collection(firestoreDb, 'publicStores', store.storeSlug, 'orders'),
            where('customerUid', '==', customerUid),
            limit(30)
          )
        );
        return snap.docs.map((d) => ({
          storeSlug: store.storeSlug,
          storeName: store.storeName || store.storeSlug,
          storePhone: store.phone || '',
          currency: store.currency || 'PKR',
          order: mapCloudOrderDoc(d),
        }));
      } catch {
        return [] as CustomerStoreOrderRecord[];
      }
    })
  );
  const flat = results.flat();
  flat.sort(
    (a, b) =>
      (b.order.date || '').localeCompare(a.order.date || '') ||
      (b.order.placedAt || '').localeCompare(a.order.placedAt || '')
  );
  return flat;
}

export function subscribeCustomerOrdersForSlugs(
  storeSlugs: string[],
  customerUid: string,
  storeLookup: (slug: string) => PublicStoreSnapshot | undefined,
  onOrders: (orders: CustomerStoreOrderRecord[]) => void
): () => void {
  const uniqueSlugs = Array.from(
    new Set(storeSlugs.map((s) => sanitizeStoreSlug(s)).filter(Boolean))
  ).slice(0, 15);
  if (!customerUid || uniqueSlugs.length === 0) {
    return () => {};
  }

  const byStore = new Map<string, CustomerStoreOrderRecord[]>();

  const emit = () => {
    const merged: CustomerStoreOrderRecord[] = [];
    for (const list of byStore.values()) {
      merged.push(...list);
    }
    merged.sort(
      (a, b) =>
        (b.order.date || '').localeCompare(a.order.date || '') ||
        (b.order.placedAt || '').localeCompare(a.order.placedAt || '')
    );
    onOrders(merged);
  };

  const unsubs = uniqueSlugs.map((slug) => {
    const q = query(
      collection(firestoreDb, 'publicStores', slug, 'orders'),
      where('customerUid', '==', customerUid),
      limit(30)
    );
    return onSnapshot(
      q,
      (snap) => {
        const meta = storeLookup(slug);
        const list: CustomerStoreOrderRecord[] = snap.docs.map((d) => ({
          storeSlug: slug,
          storeName: meta?.storeName || slug,
          storePhone: meta?.phone || '',
          currency: meta?.currency || 'PKR',
          order: mapCloudOrderDoc(d),
        }));
        byStore.set(slug, list);
        emit();
      },
      () => {
        // ignore transient offline/permission issues per store
      }
    );
  });

  return () => {
    unsubs.forEach((u) => u());
  };
}

export interface MarketplaceItemEntry extends PublicStoreItemSnapshot {
  storeName: string;
  storeLogo: string;
  currency: string;
  storePhone: string;
  storeAddress: string;
  storeDeliveryChargesEnabled: boolean;
  storeDeliveryCharge: number;
  storeFreeDeliveryMinOrder: number;
  storeAllowPickupNoDelivery: boolean;
}

export interface MarketplaceNotificationEntry extends PublicStoreNotificationSnapshot {
  storeName: string;
  storeLogo: string;
  currency: string;
}

export async function fetchAllMarketplaceData(): Promise<{
  stores: PublicStoreSnapshot[];
  items: MarketplaceItemEntry[];
  notifications: MarketplaceNotificationEntry[];
}> {
  let stores: PublicStoreSnapshot[] = [];
  try {
    const storesQuery = query(
      collection(firestoreDb, 'publicStores'),
      where('active', '==', true),
      limit(100)
    );
    const snap = await getDocs(storesQuery);
    stores = snap.docs
      .map((d) => d.data() as PublicStoreSnapshot)
      .filter((s) => s.active !== false && s.marketConnected !== false && Boolean(s.storeSlug));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'publicStores');
  }

  if (stores.length === 0) {
    return { stores: [], items: [], notifications: [] };
  }

  const perStoreResults = await Promise.all(
    stores.map(async (store) => {
      let storeItems: PublicStoreItemSnapshot[] = [];
      let storeNotifs: PublicStoreNotificationSnapshot[] = [];
      try {
        const itemsSnap = await getDocs(
          query(
            collection(firestoreDb, 'publicStores', store.storeSlug, 'items'),
            where('visible', '==', true),
            limit(300)
          )
        );
        storeItems = itemsSnap.docs.map((d) => d.data() as PublicStoreItemSnapshot);
      } catch {
        // Skip unreadable store items gracefully without breaking whole marketplace
      }
      try {
        const notifsSnap = await getDocs(
          query(
            collection(firestoreDb, 'publicStores', store.storeSlug, 'notifications'),
            where('active', '==', true),
            limit(30)
          )
        );
        storeNotifs = notifsSnap.docs.map(
          (d) => d.data() as PublicStoreNotificationSnapshot
        );
      } catch {
        // Skip unreadable notifications gracefully
      }
      return { store, storeItems, storeNotifs };
    })
  );

  const items: MarketplaceItemEntry[] = [];
  const notifications: MarketplaceNotificationEntry[] = [];

  for (const { store, storeItems, storeNotifs } of perStoreResults) {
    for (const it of storeItems) {
      if (it.visible === false) continue;
      items.push({
        ...it,
        storeName: store.storeName || store.storeSlug,
        storeLogo: store.logo || '',
        currency: store.currency || 'PKR',
        storePhone: store.phone || '',
        storeAddress: store.address || '',
        storeDeliveryChargesEnabled: store.deliveryChargesEnabled !== false,
        storeDeliveryCharge: Number(store.deliveryCharge) || 0,
        storeFreeDeliveryMinOrder: Number(store.freeDeliveryMinOrder) || 0,
        storeAllowPickupNoDelivery: store.allowPickupNoDelivery !== false,
      });
    }
    for (const n of storeNotifs) {
      if (n.active === false) continue;
      notifications.push({
        ...n,
        storeName: store.storeName || store.storeSlug,
        storeLogo: store.logo || '',
        currency: store.currency || 'PKR',
      });
    }
  }

  notifications.sort(
    (a, b) =>
      (b.date || '').localeCompare(a.date || '') ||
      (b.sentAt || '').localeCompare(a.sentAt || '')
  );

  return { stores, items, notifications };
}

export function subscribeActivePublicStoresMeta(
  onStoresChanged: () => void
): () => void {
  let initialized = false;
  let lastSig = '';
  const storesQuery = query(
    collection(firestoreDb, 'publicStores'),
    where('active', '==', true),
    limit(100)
  );
  return onSnapshot(
    storesQuery,
    (snap) => {
      const sig = snap.docs
        .map((d) => {
          const data = d.data() as {
            storeSlug?: string;
            storeName?: string;
            followerCount?: number;
            onlineBanks?: PublicStoreBankAccount[];
            updatedAt?: { seconds?: number; nanoseconds?: number };
          };
          const ts = data.updatedAt?.seconds || 0;
          const banksSig = Array.isArray(data.onlineBanks)
            ? data.onlineBanks.map((b) => b.bankId).join(',')
            : '';
          return `${d.id}:${data.storeName || ''}:${data.followerCount || 0}:${banksSig}:${ts}`;
        })
        .sort()
        .join('|');
      if (!initialized) {
        initialized = true;
        lastSig = sig;
        return;
      }
      if (sig !== lastSig) {
        lastSig = sig;
        onStoresChanged();
      }
    },
    () => {
      // ignore transient listener disconnects gracefully
    }
  );
}

export function subscribeFollowedStoresNotifications(
  storesOrLookup: PublicStoreSnapshot[] | ((slug: string) => PublicStoreSnapshot | undefined),
  followedSlugs: string[],
  callbacks: {
    onNotifications: (list: MarketplaceNotificationEntry[]) => void;
    onNewArrival?: (notif: MarketplaceNotificationEntry) => void;
  }
): () => void {
  const uniqueSlugs = Array.from(
    new Set(followedSlugs.map((s) => sanitizeStoreSlug(s)).filter(Boolean))
  ).slice(0, 15);

  if (uniqueSlugs.length === 0) {
    callbacks.onNotifications([]);
    return () => {};
  }

  const resolveStoreMeta = (slug: string): PublicStoreSnapshot | undefined =>
    typeof storesOrLookup === 'function'
      ? storesOrLookup(slug)
      : storesOrLookup.find((s) => s.storeSlug === slug);

  const byStore = new Map<string, MarketplaceNotificationEntry[]>();
  const knownIds = new Set<string>();
  const initializedStores = new Set<string>();

  const emitCombined = () => {
    const merged: MarketplaceNotificationEntry[] = [];
    for (const list of byStore.values()) {
      merged.push(...list);
    }
    merged.sort(
      (a, b) =>
        (b.date || '').localeCompare(a.date || '') ||
        (b.sentAt || '').localeCompare(a.sentAt || '')
    );
    callbacks.onNotifications(merged.slice(0, 60));
  };

  const unsubs = uniqueSlugs.map((slug) => {
    const q = query(
      collection(firestoreDb, 'publicStores', slug, 'notifications'),
      where('active', '==', true),
      limit(20)
    );
    return onSnapshot(
      q,
      (snap) => {
        const storeMeta = resolveStoreMeta(slug);
        const list: MarketplaceNotificationEntry[] = snap.docs.map((d) => {
          const data = d.data() as PublicStoreNotificationSnapshot;
          return {
            ...data,
            storeName: storeMeta?.storeName || slug,
            storeLogo: storeMeta?.logo || '',
            currency: storeMeta?.currency || 'PKR',
          };
        });
        list.sort(
          (a, b) =>
            (b.date || '').localeCompare(a.date || '') ||
            (b.sentAt || '').localeCompare(a.sentAt || '')
        );

        const wasInit = initializedStores.has(slug);
        if (wasInit) {
          for (const item of list) {
            if (!knownIds.has(item.notifId)) {
              knownIds.add(item.notifId);
              callbacks.onNewArrival?.(item);
            }
          }
        } else {
          initializedStores.add(slug);
          for (const item of list) {
            knownIds.add(item.notifId);
          }
        }

        byStore.set(slug, list);
        emitCombined();
      },
      () => {
        // Ignore individual store permission/offline transient errors
      }
    );
  });

  return () => {
    unsubs.forEach((u) => u());
  };
}

export interface MarketSupportConfig {
  supportName: string;
  supportWhatsApp: string;
  supportEmail: string;
}

export async function fetchMarketSupportConfig(): Promise<MarketSupportConfig> {
  try {
    const snap = await getDoc(doc(firestoreDb, 'appConfig', 'licensing'));
    if (snap.exists()) {
      const data = snap.data() as Partial<MarketSupportConfig>;
      return {
        supportName: clip(data.supportName, 120) || 'IDAI STORES 43 Support',
        supportWhatsApp: clip(data.supportWhatsApp, 40),
        supportEmail: clip(data.supportEmail, 120) || 'idaistores43@gmail.com',
      };
    }
  } catch {
    // non-blocking fallback if licensing doc is absent or restricted
  }
  return {
    supportName: 'IDAI STORES 43 Support',
    supportWhatsApp: '',
    supportEmail: 'idaistores43@gmail.com',
  };
}

export interface MarketPageSlide {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  ctaLabel: string;
  filterGroup: string;
  imageUrl: string;
}

export interface MarketPageConfig {
  configKey: 'marketPage';
  kicker: string;
  headline: string;
  subtitle: string;
  promoBanner: string;
  featuredSectionTitle: string;
  autoSlideSeconds: number;
  slides: MarketPageSlide[];
}

export const DEFAULT_MARKET_PAGE_CONFIG: MarketPageConfig = {
  configKey: 'marketPage',
  kicker: 'MADE FOR EVERYDAY MOMENTS',
  headline: 'Purpose Is More Important Than Need.',
  subtitle:
    'One Store, Many Choices. Discover stationery, gifts, home essentials, and useful little finds for everyday life.',
  promoBanner:
    'Thoughtful finds, delivered to your door · Delivery charges vary based on weight, dimensions, and location.',
  featuredSectionTitle: 'Shop all',
  autoSlideSeconds: 6,
  slides: [
    {
      id: 'slide_idai_hero',
      title: 'Purpose Is More Important Than Need.',
      subtitle:
        'One Store, Many Choices. Discover stationery, gifts, home essentials, and useful little finds for everyday life.',
      tag: 'MADE FOR EVERYDAY MOMENTS',
      ctaLabel: 'Explore the collection',
      filterGroup: 'all',
      imageUrl: 'default:market',
    },
    {
      id: 'slide_beauty',
      title: 'Beauty & Personal Care Essentials.',
      subtitle: 'Thoughtfully picked daily care favorites for a calm, effortless routine.',
      tag: 'BEAUTY & CARE',
      ctaLabel: 'Shop Beauty',
      filterGroup: 'Beauty & Personal Care',
      imageUrl: 'default:beauty',
    },
    {
      id: 'slide_household',
      title: 'Smart Household & Organizers.',
      subtitle: 'Clean storage, racks, and everyday organizers built to tidy your home.',
      tag: 'HOUSEHOLD',
      ctaLabel: 'Shop Organizers',
      filterGroup: 'Household & Organizers',
      imageUrl: 'default:household',
    },
    {
      id: 'slide_kitchen',
      title: 'Warm, Practical Kitchen Items.',
      subtitle: 'Durable cookware, jars, utensils, and table pieces for daily cooking.',
      tag: 'KITCHEN',
      ctaLabel: 'Shop Kitchen',
      filterGroup: 'Kitchen Items',
      imageUrl: 'default:kitchen',
    },
    {
      id: 'slide_homedecor',
      title: 'Home Decoration & Gifting.',
      subtitle: 'Subtle accents, vases, cushions, and gifts that bring warmth to every room.',
      tag: 'HOME DECOR',
      ctaLabel: 'Shop Decor',
      filterGroup: 'Home Decoration',
      imageUrl: 'default:homedecor',
    },
    {
      id: 'slide_bags',
      title: 'Everyday Bags & Backpacks.',
      subtitle: 'School bags, totes, and travel pouches chosen for style and lasting use.',
      tag: 'BAGS',
      ctaLabel: 'Shop Bags',
      filterGroup: 'Bags',
      imageUrl: 'default:bags',
    },
  ],
};

function sanitizeSlide(raw: Partial<MarketPageSlide>, idx: number): MarketPageSlide {
  return {
    id: clip(raw.id, 60) || `slide_${idx + 1}`,
    title: clip(raw.title, 120) || 'Featured Showcase',
    subtitle: clip(raw.subtitle, 240),
    tag: clip(raw.tag, 50) || 'Featured',
    ctaLabel: clip(raw.ctaLabel, 40) || 'Explore',
    filterGroup: clip(raw.filterGroup, 60) || 'all',
    imageUrl: clipMedia(raw.imageUrl, 120000) || 'default:market',
  };
}

export function subscribeMarketPageConfig(
  onUpdate: (cfg: MarketPageConfig) => void
): () => void {
  const ref = doc(firestoreDb, 'appConfig', 'marketPage');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<MarketPageConfig>;
        const rawSlides = Array.isArray(data.slides) ? data.slides : [];
        const slides =
          rawSlides.length > 0
            ? rawSlides.slice(0, 6).map((s, idx) => sanitizeSlide(s, idx))
            : DEFAULT_MARKET_PAGE_CONFIG.slides;
        onUpdate({
          configKey: 'marketPage',
          kicker: clip(data.kicker, 80) || DEFAULT_MARKET_PAGE_CONFIG.kicker,
          headline: clip(data.headline, 160) || DEFAULT_MARKET_PAGE_CONFIG.headline,
          subtitle: clip(data.subtitle, 400) || DEFAULT_MARKET_PAGE_CONFIG.subtitle,
          promoBanner: clip(data.promoBanner, 240) || DEFAULT_MARKET_PAGE_CONFIG.promoBanner,
          featuredSectionTitle:
            clip(data.featuredSectionTitle, 100) || DEFAULT_MARKET_PAGE_CONFIG.featuredSectionTitle,
          autoSlideSeconds:
            typeof data.autoSlideSeconds === 'number'
              ? Math.min(30, Math.max(0, Math.round(data.autoSlideSeconds)))
              : DEFAULT_MARKET_PAGE_CONFIG.autoSlideSeconds,
          slides,
        });
      } else {
        onUpdate({
          ...DEFAULT_MARKET_PAGE_CONFIG,
          slides: DEFAULT_MARKET_PAGE_CONFIG.slides.map((s) => ({ ...s })),
        });
      }
    },
    () => {
      onUpdate({
        ...DEFAULT_MARKET_PAGE_CONFIG,
        slides: DEFAULT_MARKET_PAGE_CONFIG.slides.map((s) => ({ ...s })),
      });
    }
  );
}

export async function fetchMarketPageConfig(): Promise<MarketPageConfig> {
  try {
    const snap = await getDoc(doc(firestoreDb, 'appConfig', 'marketPage'));
    if (snap.exists()) {
      const data = snap.data() as Partial<MarketPageConfig>;
      const rawSlides = Array.isArray(data.slides) ? data.slides : [];
      const slides =
        rawSlides.length > 0
          ? rawSlides.slice(0, 6).map((s, idx) => sanitizeSlide(s, idx))
          : DEFAULT_MARKET_PAGE_CONFIG.slides;
      return {
        configKey: 'marketPage',
        kicker: clip(data.kicker, 80) || DEFAULT_MARKET_PAGE_CONFIG.kicker,
        headline: clip(data.headline, 160) || DEFAULT_MARKET_PAGE_CONFIG.headline,
        subtitle: clip(data.subtitle, 400) || DEFAULT_MARKET_PAGE_CONFIG.subtitle,
        promoBanner: clip(data.promoBanner, 240),
        featuredSectionTitle:
          clip(data.featuredSectionTitle, 100) || DEFAULT_MARKET_PAGE_CONFIG.featuredSectionTitle,
        autoSlideSeconds:
          typeof data.autoSlideSeconds === 'number'
            ? Math.min(30, Math.max(0, Math.round(data.autoSlideSeconds)))
            : DEFAULT_MARKET_PAGE_CONFIG.autoSlideSeconds,
        slides,
      };
    }
  } catch {
    // Fallback to defaults if config doc is not yet created
  }
  return {
    ...DEFAULT_MARKET_PAGE_CONFIG,
    slides: DEFAULT_MARKET_PAGE_CONFIG.slides.map((s) => ({ ...s })),
  };
}

export async function saveMarketPageConfig(cfg: MarketPageConfig): Promise<void> {
  const path = 'appConfig/marketPage';
  const slides = (cfg.slides.length > 0 ? cfg.slides : DEFAULT_MARKET_PAGE_CONFIG.slides)
    .slice(0, 6)
    .map((s, idx) => sanitizeSlide(s, idx));

  const payload = {
    configKey: 'marketPage' as const,
    kicker: clip(cfg.kicker, 80),
    headline: clip(cfg.headline, 160) || DEFAULT_MARKET_PAGE_CONFIG.headline,
    subtitle: clip(cfg.subtitle, 400),
    promoBanner: clip(cfg.promoBanner, 240),
    featuredSectionTitle:
      clip(cfg.featuredSectionTitle, 100) || DEFAULT_MARKET_PAGE_CONFIG.featuredSectionTitle,
    autoSlideSeconds: Math.min(30, Math.max(0, Math.round(Number(cfg.autoSlideSeconds) || 0))),
    slides,
  };

  try {
    const ref = doc(firestoreDb, 'appConfig', 'marketPage');
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface SoftwareGuideModuleItem {
  id: string;
  category: string;
  title: string;
  summary: string;
  highlights: string[];
}

export interface SoftwareGuideStepItem {
  id: string;
  stepNo: string;
  title: string;
  description: string;
}

export interface SoftwareGuideFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface SoftwareGuideConfig {
  configKey: 'softwareGuide';
  eyebrow: string;
  headline: string;
  subtitle: string;
  ctaPrimaryLabel: string;
  ctaSecondaryLabel: string;
  highlightsTitle: string;
  highlightsSubtitle: string;
  modulesSectionTitle: string;
  modulesSectionSubtitle: string;
  guideSectionTitle: string;
  guideSectionSubtitle: string;
  faqSectionTitle: string;
  bottomCtaTitle: string;
  bottomCtaSubtitle: string;
  supportPhone: string;
  supportWhatsApp: string;
  supportEmail: string;
  demoNote: string;
  madeInLabel: string;
  socialFacebook: string;
  socialInstagram: string;
  socialLinkedIn: string;
  socialX: string;
  modules: SoftwareGuideModuleItem[];
  steps: SoftwareGuideStepItem[];
  faqs: SoftwareGuideFaqItem[];
}

export const DEFAULT_SOFTWARE_GUIDE_CONFIG: SoftwareGuideConfig = {
  configKey: 'softwareGuide',
  eyebrow: 'Welcome to IDAI STORES 43',
  headline: 'Simple Business Accounting, Billing & Online Store Software',
  subtitle:
    'Welcome! Manage daily invoices, customer khatas, cash & banks, stock godowns, POS billing, and your live IDAI STORES 43 online website cleanly from one workspace.',
  ctaPrimaryLabel: 'Open Software / Free Demo',
  ctaSecondaryLabel: 'Browse Live Stores',
  highlightsTitle: 'Everything Your Business Needs in One Workspace',
  highlightsSubtitle:
    'Sales, stock, customer balances, bank accounts, and online store orders stay synced automatically.',
  modulesSectionTitle: 'Core Software Modules',
  modulesSectionSubtitle:
    'Clear, fast workflows built for shopkeepers, wholesalers, and multi-branch teams.',
  guideSectionTitle: 'Quick Start Guide',
  guideSectionSubtitle:
    'Launch your business workspace in minutes — from setup to online orders and tax invoices.',
  faqSectionTitle: 'Frequently Asked Questions',
  bottomCtaTitle: 'Ready to Start?',
  bottomCtaSubtitle:
    'Launch your free demo or contact support for instant store onboarding.',
  supportPhone: '',
  supportWhatsApp: '',
  supportEmail: 'idaistores43@gmail.com',
  demoNote: 'Free trial demo, automatic cloud backup & live support.',
  madeInLabel: 'Made in Pakistan',
  socialFacebook: 'https://www.facebook.com/mbsaccounts',
  socialInstagram: 'https://www.instagram.com/mbsaccounts/',
  socialLinkedIn: '',
  socialX: '',
  modules: [
    {
      id: 'mod_accounting',
      category: 'Accounting & Finance',
      title: 'Double-Entry Accounting, Parties & Cash/Bank Ledgers',
      summary:
        'Track every rupee across customers, suppliers, cash drawers, bank accounts, cheques, COD collections, petty cash, and business loans with real-time balances.',
      highlights: [
        'Customer & Supplier Khatas with opening balances and payment reminders',
        'Payment In / Payment Out linked directly against unpaid invoices',
        'Cash Account, Multiple Banks, Post-Dated Cheques & Loan Ledgers',
        'Day Book, Trial Balance, Cash Flow, and Party-Wise Profit & Loss',
      ],
    },
    {
      id: 'mod_invoicing',
      category: 'Billing & Quotations',
      title: 'Multi-Tab Invoicing, Quotations & Controlled Conversion',
      summary:
        'Create Sale Invoices, Purchase Bills, Estimates, Proforma Invoices, Sale Orders, Delivery Challans, and Credit/Debit Notes with full editing before final save.',
      highlights: [
        'Edit items, extra charges, discounts, tax rates & payment splits before saving',
        'Work across multiple open invoice tabs simultaneously without losing drafts',
        'Convert Sale Orders or Quotations into editable invoices with one click',
        'Custom A4, Half-Page & 80mm Thermal invoice themes with instant WhatsApp share',
      ],
    },
    {
      id: 'mod_inventory',
      category: 'Inventory & Godowns',
      title: 'Stock Control, Multi-Godown Transfers & Wholesale Tiers',
      summary:
        'Monitor product stock levels across multiple warehouses, barcode batches, unit conversions, and wholesale price breaks with automatic low-stock alerts.',
      highlights: [
        'Multi-Godown stock quantities and inter-warehouse stock transfer vouchers',
        'Primary & Secondary unit conversion (e.g., Box to Pieces) with barcode labels',
        'Retail price, wholesale reseller pricing, and quantity tier breaks',
        'Bulk CSV / Excel import-export and Recycle Bin recovery protection',
      ],
    },
    {
      id: 'mod_pos',
      category: 'Counter & Retail POS',
      title: 'Fast Touch & Barcode POS Counter Terminal',
      summary:
        'Speed up retail checkout with keyboard shortcuts, barcode scanner support, split payments, hold-bill queues, and instant thermal receipt printing.',
      highlights: [
        'Instant product search by barcode, SKU code, or category tiles',
        'Hold multiple active customer carts simultaneously at the counter',
        'Split payment support across Cash, Bank Transfer, Card, and Loyalty Points',
        'Offline-resilient billing with automatic stock deduction',
      ],
    },
    {
      id: 'mod_onlinestore',
      category: 'Online Store',
      title: 'Live IDAI STORES 43 Online Storefront',
      summary:
        'Publish your products and business services directly to your built-in IDAI STORES 43 online website so retail buyers and resellers can order 24/7.',
      highlights: [
        'Dedicated shareable Store Link (/store/your-shop) synced live',
        'Separate Retail and Approved Wholesale Reseller pricing on online orders',
        'Real-time order notifications routed straight to your Manage Orders screen',
        'Review online orders, adjust delivery charges, and open full invoice editor to save',
      ],
    },
    {
      id: 'mod_delivery',
      category: 'Logistics & Courier',
      title: 'Delivery Partners & COD Reconciliation Ledger',
      summary:
        'Assign courier companies to online or invoice dispatches, calculate weight/parcel charges, track COD settlements, and reconcile courier payouts accurately.',
      highlights: [
        'Custom rate cards per Delivery Partner with COD handling & tax rules',
        'Track Confirmed, Dispatched, Delivered, and Returned parcel statuses',
        'Automatic calculation of net COD receivable from courier companies',
        'Direct shipment tracking link and dispatch sheet printing',
      ],
    },
    {
      id: 'mod_specialized',
      category: 'Specialized Industries',
      title: 'Travel Agency & Tour Package Mode',
      summary:
        'Activate the Travel Agency workspace inside Settings whenever you need ticketing, visa tracking, and Umrah/tour package management.',
      highlights: [
        'Travel Agency: Visa processing, ticketing, Umrah/tour packages & passenger logs',
        'Multi-currency conversion for airline tickets, hotels & supplier bills',
        'Direct customer invoices, quotations & profit tracking per package',
        'Optional live publishing of travel packages to your Online Store',
      ],
    },
    {
      id: 'mod_team',
      category: 'Team & Cloud Control',
      title: 'Multi-Firm Management, Staff Role Permissions & Cloud Sync',
      summary:
        'Operate multiple firms or branches under one account with fine-grained staff access controls, audit logs, HR payroll, and encrypted cloud backup.',
      highlights: [
        'Separate staff logins scoped by role, branch, godown, or business unit',
        'Live staff-to-owner cloud synchronization across PCs and mobile devices',
        'Employee Attendance, Payroll & Salesperson Commission tracking',
        'Complete System Audit Log & passcode lock for invoice edits and deletions',
      ],
    },
  ],
  steps: [
    {
      id: 'step_1',
      stepNo: '01',
      title: 'Sign In & Activate Your Business Workspace',
      description:
        'Sign in with Google on the main portal to launch your free trial demo or activate a verified Business License ID.',
    },
    {
      id: 'step_2',
      stepNo: '02',
      title: 'Add Items, Wholesale Prices & Opening Balances',
      description:
        'Import products via spreadsheet or add items, categories, retail/wholesale prices, godowns, and party balances.',
    },
    {
      id: 'step_3',
      stepNo: '03',
      title: 'Publish Your Online Store & Approve Resellers',
      description:
        'Open Online Store, set delivery charges, click Save & Publish Live, and approve Wholesale Reseller IDs for bulk buyers.',
    },
    {
      id: 'step_4',
      stepNo: '04',
      title: 'Receive Orders & Review Inside the Invoice Editor',
      description:
        'Retail and reseller orders arrive directly under Manage Orders. Click Convert to Sale Invoice to open the full invoice editor, adjust items or extra charges, and save when ready.',
    },
    {
      id: 'step_5',
      stepNo: '05',
      title: 'Monitor Ledgers, Delivery COD & Daily Profit',
      description:
        'Every saved invoice automatically updates stock quantities, customer balances, courier COD ledgers, and financial reports.',
    },
  ],
  faqs: [
    {
      id: 'faq_1',
      question: 'Can multiple branches, cashiers, or sales staff use the software together?',
      answer:
        'Yes. You can create staff accounts in Sync & Share with strict permissions by firm, business unit, and godown so staff work on their own devices while changes sync directly to the owner workspace.',
    },
    {
      id: 'faq_2',
      question: 'How do Wholesale Resellers order at discounted rates on the Online Store?',
      answer:
        'Customers can apply for a Wholesale Reseller ID during Online Store registration. Once approved by the Owner Admin, they automatically see wholesale prices on eligible store items.',
    },
    {
      id: 'faq_3',
      question: 'When an online order arrives, can I add extra items or charges before creating the bill?',
      answer:
        'Yes. Clicking Convert to Sale Invoice on an online order opens the complete Sales Invoice Editor pre-filled with the customer and order lines so you can add products, courier/extra charges, or discounts before saving.',
    },
    {
      id: 'faq_4',
      question: 'Does my business data stay backed up across devices?',
      answer:
        'Yes. Your workspace automatically saves both locally and to your isolated Cloud Workspace whenever you are signed in with a verified Google account.',
    },
  ],
};

function sanitizeGuideModules(rawList: unknown): SoftwareGuideModuleItem[] {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return DEFAULT_SOFTWARE_GUIDE_CONFIG.modules.map((m) => ({
      ...m,
      highlights: [...m.highlights],
    }));
  }
  return rawList.slice(0, 20).map((raw, idx) => {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Partial<SoftwareGuideModuleItem>;
    const rawHighlights = Array.isArray(item.highlights) ? item.highlights : [];
    const highlights = rawHighlights
      .slice(0, 8)
      .map((h) => clip(String(h || ''), 180))
      .filter(Boolean);
    return {
      id: clip(item.id, 60) || `mod_${idx + 1}`,
      category: clip(item.category, 60) || 'General',
      title: clip(item.title, 120) || `Module ${idx + 1}`,
      summary: clip(item.summary, 420),
      highlights: highlights.length > 0 ? highlights : ['Included in MBS Accounts suite'],
    };
  });
}

function sanitizeGuideSteps(rawList: unknown): SoftwareGuideStepItem[] {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return DEFAULT_SOFTWARE_GUIDE_CONFIG.steps.map((s) => ({ ...s }));
  }
  return rawList.slice(0, 8).map((raw, idx) => {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Partial<SoftwareGuideStepItem>;
    return {
      id: clip(item.id, 60) || `step_${idx + 1}`,
      stepNo: clip(item.stepNo, 12) || String(idx + 1).padStart(2, '0'),
      title: clip(item.title, 120) || `Step ${idx + 1}`,
      description: clip(item.description, 420),
    };
  });
}

function sanitizeGuideFaqs(rawList: unknown): SoftwareGuideFaqItem[] {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return DEFAULT_SOFTWARE_GUIDE_CONFIG.faqs.map((f) => ({ ...f }));
  }
  return rawList.slice(0, 12).map((raw, idx) => {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Partial<SoftwareGuideFaqItem>;
    return {
      id: clip(item.id, 60) || `faq_${idx + 1}`,
      question: clip(item.question, 220) || `Question ${idx + 1}`,
      answer: clip(item.answer, 800),
    };
  });
}

export function sanitizeSoftwareGuideConfig(
  raw: Partial<SoftwareGuideConfig> | null | undefined
): SoftwareGuideConfig {
  const src = raw || {};
  return {
    configKey: 'softwareGuide',
    eyebrow: clip(src.eyebrow, 80) || DEFAULT_SOFTWARE_GUIDE_CONFIG.eyebrow,
    headline: clip(src.headline, 180) || DEFAULT_SOFTWARE_GUIDE_CONFIG.headline,
    subtitle: clip(src.subtitle, 500) || DEFAULT_SOFTWARE_GUIDE_CONFIG.subtitle,
    ctaPrimaryLabel:
      clip(src.ctaPrimaryLabel, 60) || DEFAULT_SOFTWARE_GUIDE_CONFIG.ctaPrimaryLabel,
    ctaSecondaryLabel:
      clip(src.ctaSecondaryLabel, 60) || DEFAULT_SOFTWARE_GUIDE_CONFIG.ctaSecondaryLabel,
    highlightsTitle:
      clip(src.highlightsTitle, 140) || DEFAULT_SOFTWARE_GUIDE_CONFIG.highlightsTitle,
    highlightsSubtitle:
      clip(src.highlightsSubtitle, 400) || DEFAULT_SOFTWARE_GUIDE_CONFIG.highlightsSubtitle,
    modulesSectionTitle:
      clip(src.modulesSectionTitle, 140) || DEFAULT_SOFTWARE_GUIDE_CONFIG.modulesSectionTitle,
    modulesSectionSubtitle:
      clip(src.modulesSectionSubtitle, 400) || DEFAULT_SOFTWARE_GUIDE_CONFIG.modulesSectionSubtitle,
    guideSectionTitle:
      clip(src.guideSectionTitle, 140) || DEFAULT_SOFTWARE_GUIDE_CONFIG.guideSectionTitle,
    guideSectionSubtitle:
      clip(src.guideSectionSubtitle, 400) || DEFAULT_SOFTWARE_GUIDE_CONFIG.guideSectionSubtitle,
    faqSectionTitle:
      clip(src.faqSectionTitle, 140) || DEFAULT_SOFTWARE_GUIDE_CONFIG.faqSectionTitle,
    bottomCtaTitle: clip(src.bottomCtaTitle, 160) || DEFAULT_SOFTWARE_GUIDE_CONFIG.bottomCtaTitle,
    bottomCtaSubtitle:
      clip(src.bottomCtaSubtitle, 400) || DEFAULT_SOFTWARE_GUIDE_CONFIG.bottomCtaSubtitle,
    supportPhone: clip(src.supportPhone, 40),
    supportWhatsApp: clip(src.supportWhatsApp, 200),
    supportEmail: clip(src.supportEmail, 120) || DEFAULT_SOFTWARE_GUIDE_CONFIG.supportEmail,
    demoNote: clip(src.demoNote, 240) || DEFAULT_SOFTWARE_GUIDE_CONFIG.demoNote,
    madeInLabel: clip(src.madeInLabel, 60) || DEFAULT_SOFTWARE_GUIDE_CONFIG.madeInLabel,
    socialFacebook:
      clip(src.socialFacebook, 200) || DEFAULT_SOFTWARE_GUIDE_CONFIG.socialFacebook,
    socialInstagram:
      clip(src.socialInstagram, 200) || DEFAULT_SOFTWARE_GUIDE_CONFIG.socialInstagram,
    socialLinkedIn: clip(src.socialLinkedIn, 200),
    socialX: clip(src.socialX, 200),
    modules: sanitizeGuideModules(src.modules),
    steps: sanitizeGuideSteps(src.steps),
    faqs: sanitizeGuideFaqs(src.faqs),
  };
}

export async function fetchSoftwareGuideConfig(): Promise<SoftwareGuideConfig> {
  try {
    const snap = await getDoc(doc(firestoreDb, 'appConfig', 'softwareGuide'));
    if (snap.exists()) {
      return sanitizeSoftwareGuideConfig(snap.data() as Partial<SoftwareGuideConfig>);
    }
  } catch {
    // Fallback cleanly to built-in defaults if not configured yet
  }
  return sanitizeSoftwareGuideConfig(DEFAULT_SOFTWARE_GUIDE_CONFIG);
}

export async function saveSoftwareGuideConfig(cfg: SoftwareGuideConfig): Promise<void> {
  const path = 'appConfig/softwareGuide';
  const payload = sanitizeSoftwareGuideConfig(cfg);
  try {
    const ref = doc(firestoreDb, 'appConfig', 'softwareGuide');
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/* =========================================================
   LIVE CUSTOMER <-> STOREKEEPER SUPPORT CHAT
   ========================================================= */

export interface StoreChatThread {
  chatId: string;
  storeSlug: string;
  storeName: string;
  customerUid: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderNo: string;
  lastMessage: string;
  lastSender: 'customer' | 'owner';
  unreadByOwner: number;
  unreadByCustomer: number;
  updatedAtMs: number;
}

export interface StoreChatMessage {
  msgId: string;
  chatId: string;
  storeSlug: string;
  senderUid: string;
  senderRole: 'customer' | 'owner';
  senderName: string;
  text: string;
  orderNo: string;
  sentAt: string;
  audioUrl?: string;
  audioDuration?: number;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentSize?: number;
}

export interface PublicStoreOffer {
  offerId: string;
  storeSlug: string;
  title: string;
  description: string;
  discountText: string;
  posterUrl: string;
  expiresAt: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

function mapChatDoc(d: QueryDocumentSnapshot | { id: string; data: () => Record<string, unknown> }): StoreChatThread {
  const x = d.data() as Record<string, unknown>;
  const ts = x.updatedAt as { toMillis?: () => number } | undefined;
  return {
    chatId: String(x.chatId || d.id),
    storeSlug: String(x.storeSlug || ''),
    storeName: String(x.storeName || 'Store'),
    customerUid: String(x.customerUid || d.id),
    customerName: String(x.customerName || 'Customer'),
    customerEmail: String(x.customerEmail || ''),
    customerPhone: String(x.customerPhone || ''),
    orderNo: String(x.orderNo || ''),
    lastMessage: String(x.lastMessage || ''),
    lastSender: x.lastSender === 'owner' ? 'owner' : 'customer',
    unreadByOwner: Math.max(0, Number(x.unreadByOwner) || 0),
    unreadByCustomer: Math.max(0, Number(x.unreadByCustomer) || 0),
    updatedAtMs: typeof ts?.toMillis === 'function' ? ts.toMillis() : Date.now(),
  };
}

function mapChatMessageDoc(d: QueryDocumentSnapshot): StoreChatMessage {
  const x = d.data() as Record<string, unknown>;
  return {
    msgId: String(x.msgId || d.id),
    chatId: String(x.chatId || ''),
    storeSlug: String(x.storeSlug || ''),
    senderUid: String(x.senderUid || ''),
    senderRole: x.senderRole === 'owner' ? 'owner' : 'customer',
    senderName: String(x.senderName || 'User'),
    text: String(x.text || ''),
    orderNo: String(x.orderNo || ''),
    sentAt: String(x.sentAt || ''),
    audioUrl: x.audioUrl ? String(x.audioUrl) : undefined,
    audioDuration: typeof x.audioDuration === 'number' ? x.audioDuration : undefined,
    attachmentUrl: x.attachmentUrl ? String(x.attachmentUrl) : undefined,
    attachmentName: x.attachmentName ? String(x.attachmentName) : undefined,
    attachmentType: x.attachmentType ? String(x.attachmentType) : undefined,
    attachmentSize: typeof x.attachmentSize === 'number' ? x.attachmentSize : undefined,
  };
}

export function subscribeOwnerStoreChats(
  storeSlug: string,
  onChats: (threads: StoreChatThread[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const path = `publicStores/${safeSlug}/chats`;
  return onSnapshot(
    query(collection(firestoreDb, 'publicStores', safeSlug, 'chats'), orderBy('updatedAt', 'desc'), limit(120)),
    (snap) => {
      onChats(snap.docs.map(mapChatDoc));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error('Failed to load customer chats.'));
      }
    }
  );
}

export function subscribeCustomerStoreChatThread(
  storeSlug: string,
  customerUid: string,
  onChat: (thread: StoreChatThread | null) => void,
  onError?: (err: Error) => void
): () => void {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeChatId = toSafeFirestoreId(customerUid, 'cust');
  const path = `publicStores/${safeSlug}/chats/${safeChatId}`;
  return onSnapshot(
    doc(firestoreDb, 'publicStores', safeSlug, 'chats', safeChatId),
    (snap) => {
      if (!snap.exists()) {
        onChat(null);
        return;
      }
      onChat(mapChatDoc({ id: snap.id, data: () => snap.data() as Record<string, unknown> }));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error('Failed to sync live chat.'));
      }
    }
  );
}

export async function fetchCustomerChatThreadsAcrossStores(
  storeSlugs: string[],
  customerUid: string
): Promise<StoreChatThread[]> {
  if (!customerUid || storeSlugs.length === 0) return [];
  const safeChatId = toSafeFirestoreId(customerUid, 'cust');
  const results = await Promise.allSettled(
    storeSlugs.slice(0, 40).map(async (slug) => {
      const safeSlug = sanitizeStoreSlug(slug);
      const snap = await getDoc(doc(firestoreDb, 'publicStores', safeSlug, 'chats', safeChatId));
      if (!snap.exists()) return null;
      return mapChatDoc({ id: snap.id, data: () => snap.data() as Record<string, unknown> });
    })
  );
  return results
    .filter((r): r is PromiseFulfilledResult<StoreChatThread | null> => r.status === 'fulfilled' && r.value !== null)
    .map((r) => r.value as StoreChatThread)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function subscribeStoreChatMessages(
  storeSlug: string,
  chatId: string,
  onMessages: (msgs: StoreChatMessage[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeChatId = toSafeFirestoreId(chatId, 'cust');
  const path = `publicStores/${safeSlug}/chats/${safeChatId}/messages`;
  return onSnapshot(
    query(
      collection(firestoreDb, 'publicStores', safeSlug, 'chats', safeChatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(200)
    ),
    (snap) => {
      onMessages(snap.docs.map(mapChatMessageDoc));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error('Failed to load chat messages.'));
      }
    }
  );
}

export async function sendStoreChatMessage(params: {
  storeSlug: string;
  storeName: string;
  customerUid: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  senderUid: string;
  senderRole: 'customer' | 'owner';
  senderName: string;
  text?: string;
  orderNo?: string;
  audioUrl?: string;
  audioDuration?: number;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentSize?: number;
}): Promise<void> {
  const safeSlug = sanitizeStoreSlug(params.storeSlug);
  const safeChatId = toSafeFirestoreId(params.customerUid, 'cust');
  const cleanText = clip(params.text, 1000);
  const cleanAudioUrl = clip(params.audioUrl, 750000);
  const cleanAttachUrl = clip(params.attachmentUrl, 750000);
  if (!cleanText && !cleanAudioUrl && !cleanAttachUrl) return;

  const previewText =
    cleanText ||
    (cleanAudioUrl
      ? 'Voice message'
      : `Attachment: ${clip(params.attachmentName, 80) || 'File'}`);

  const msgId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const chatRef = doc(firestoreDb, 'publicStores', safeSlug, 'chats', safeChatId);
  const msgRef = doc(firestoreDb, 'publicStores', safeSlug, 'chats', safeChatId, 'messages', msgId);
  const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const orderTag = clip(params.orderNo, 40);

  try {
    const existing = await getDoc(chatRef);
    const prev = existing.exists() ? (existing.data() as Record<string, unknown>) : null;
    const prevUnreadOwner = Math.max(0, Number(prev?.unreadByOwner) || 0);
    const prevUnreadCustomer = Math.max(0, Number(prev?.unreadByCustomer) || 0);

    const nextUnreadOwner = params.senderRole === 'customer' ? Math.min(10000, prevUnreadOwner + 1) : 0;
    const nextUnreadCustomer =
      params.senderRole === 'owner' ? Math.min(10000, prevUnreadCustomer + 1) : 0;

    if (!existing.exists()) {
      await setDoc(chatRef, {
        chatId: safeChatId,
        storeSlug: safeSlug,
        storeName: clip(params.storeName, 120) || safeSlug,
        customerUid: clip(params.customerUid, 128),
        customerName: clip(params.customerName, 120) || 'Customer',
        customerEmail: clip(params.customerEmail, 120),
        customerPhone: clip(params.customerPhone, 40),
        orderNo: orderTag,
        lastMessage: clip(previewText, 500),
        lastSender: params.senderRole,
        unreadByOwner: nextUnreadOwner,
        unreadByCustomer: nextUnreadCustomer,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(chatRef, {
        storeName: clip(params.storeName, 120) || String(prev?.storeName || safeSlug),
        customerName:
          params.senderRole === 'customer'
            ? clip(params.customerName, 120) || String(prev?.customerName || 'Customer')
            : String(prev?.customerName || 'Customer'),
        customerEmail:
          params.senderRole === 'customer' && params.customerEmail
            ? clip(params.customerEmail, 120)
            : String(prev?.customerEmail || ''),
        customerPhone:
          params.senderRole === 'customer' && params.customerPhone
            ? clip(params.customerPhone, 40)
            : String(prev?.customerPhone || ''),
        orderNo: orderTag || String(prev?.orderNo || ''),
        lastMessage: clip(previewText, 500),
        lastSender: params.senderRole,
        unreadByOwner: nextUnreadOwner,
        unreadByCustomer: nextUnreadCustomer,
        updatedAt: serverTimestamp(),
      });
    }

    const msgPayload: Record<string, unknown> = {
      msgId,
      chatId: safeChatId,
      storeSlug: safeSlug,
      senderUid: clip(params.senderUid, 128),
      senderRole: params.senderRole,
      senderName: clip(params.senderName, 120) || (params.senderRole === 'owner' ? 'Storekeeper' : 'Customer'),
      text: cleanText,
      orderNo: orderTag,
      sentAt: nowLabel,
      createdAt: serverTimestamp(),
    };
    if (cleanAudioUrl) {
      msgPayload.audioUrl = cleanAudioUrl;
      if (typeof params.audioDuration === 'number' && params.audioDuration >= 0) {
        msgPayload.audioDuration = Math.min(600, Math.round(params.audioDuration));
      }
    }
    if (cleanAttachUrl) {
      msgPayload.attachmentUrl = cleanAttachUrl;
      if (params.attachmentName) msgPayload.attachmentName = clip(params.attachmentName, 200);
      if (params.attachmentType) msgPayload.attachmentType = clip(params.attachmentType, 120);
      if (typeof params.attachmentSize === 'number' && params.attachmentSize >= 0) {
        msgPayload.attachmentSize = Math.min(10485760, Math.round(params.attachmentSize));
      }
    }

    await setDoc(msgRef, msgPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `publicStores/${safeSlug}/chats/${safeChatId}`);
  }
}

export function subscribePublicStoreOffers(
  storeSlug: string,
  onOffers: (offers: PublicStoreOffer[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const path = `publicStores/${safeSlug}/offers`;
  return onSnapshot(
    query(collection(firestoreDb, 'publicStores', safeSlug, 'offers'), orderBy('updatedAt', 'desc'), limit(80)),
    (snap) => {
      onOffers(
        snap.docs.map((d) => {
          const x = d.data() as Record<string, unknown>;
          return {
            offerId: String(x.offerId || d.id),
            storeSlug: String(x.storeSlug || safeSlug),
            title: String(x.title || ''),
            description: String(x.description || ''),
            discountText: String(x.discountText || ''),
            posterUrl: String(x.posterUrl || ''),
            expiresAt: String(x.expiresAt || ''),
            active: x.active !== false,
            createdAt: Number(x.createdAt) || Date.now(),
            updatedAt: Number(x.updatedAt) || Date.now(),
          };
        })
      );
    },
    (error) => {
      onError?.(error instanceof Error ? error : new Error(`Failed to load ${path}`));
    }
  );
}

export async function upsertPublicStoreOfferInCloud(
  storeSlug: string,
  offer: PublicStoreOffer
): Promise<void> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeOfferId = toSafeFirestoreId(offer.offerId, 'off');
  const path = `publicStores/${safeSlug}/offers/${safeOfferId}`;
  try {
    const posterSafe =
      offer.posterUrl.length <= 240000 ? offer.posterUrl : '';
    await setDoc(doc(firestoreDb, 'publicStores', safeSlug, 'offers', safeOfferId), {
      offerId: safeOfferId,
      storeSlug: safeSlug,
      title: clip(offer.title, 160) || 'Special Offer',
      description: clip(offer.description, 1000),
      discountText: clip(offer.discountText, 60),
      posterUrl: posterSafe,
      expiresAt: clip(offer.expiresAt, 30),
      active: Boolean(offer.active),
      createdAt: Number(offer.createdAt) || Date.now(),
      updatedAt: Number(offer.updatedAt) || Date.now(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePublicStoreOfferInCloud(
  storeSlug: string,
  offerId: string
): Promise<void> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeOfferId = toSafeFirestoreId(offerId, 'off');
  const path = `publicStores/${safeSlug}/offers/${safeOfferId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'publicStores', safeSlug, 'offers', safeOfferId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function markStoreChatRead(
  storeSlug: string,
  chatId: string,
  readerRole: 'customer' | 'owner'
): Promise<void> {
  const safeSlug = sanitizeStoreSlug(storeSlug);
  const safeChatId = toSafeFirestoreId(chatId, 'cust');
  const chatRef = doc(firestoreDb, 'publicStores', safeSlug, 'chats', safeChatId);
  try {
    const snap = await getDoc(chatRef);
    if (!snap.exists()) return;
    await updateDoc(chatRef, {
      ...(readerRole === 'owner' ? { unreadByOwner: 0 } : { unreadByCustomer: 0 }),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-blocking read acknowledgement
  }
}




