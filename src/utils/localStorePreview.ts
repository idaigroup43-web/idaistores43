import { BusinessProfile } from '../types';

export const LOCAL_STORE_PREVIEW_KEY = 'idai_local_store_preview_v1';

export type LocalStorePreviewSnapshot = Pick<
  BusinessProfile,
  | 'id'
  | 'name'
  | 'phone'
  | 'email'
  | 'address'
  | 'gstNumber'
  | 'logoUrl'
  | 'currency'
  | 'taxRate'
  | 'items'
  | 'categories'
  | 'units'
  | 'banks'
  | 'onlineStore'
  | 'onlineFollowers'
  | 'discountCoupons'
  | 'appSettings'
  | 'travelPackages'
> & {
  updatedAt: number;
};

export function saveLocalStorePreview(biz: BusinessProfile | null | undefined): void {
  if (typeof window === 'undefined' || !biz) return;
  try {
    const snapshot: LocalStorePreviewSnapshot = {
      id: biz.id,
      name: biz.name,
      phone: biz.phone,
      email: biz.email,
      address: biz.address,
      gstNumber: biz.gstNumber,
      logoUrl: biz.logoUrl,
      currency: biz.currency,
      taxRate: biz.taxRate,
      items: Array.isArray(biz.items) ? biz.items.filter((it) => it.deleted !== true) : [],
      categories: Array.isArray(biz.categories) ? biz.categories : [],
      units: Array.isArray(biz.units) ? biz.units : [],
      banks: Array.isArray(biz.banks) ? biz.banks : [],
      onlineStore: biz.onlineStore,
      onlineFollowers: Array.isArray(biz.onlineFollowers) ? biz.onlineFollowers : [],
      discountCoupons: Array.isArray(biz.discountCoupons)
        ? biz.discountCoupons.filter((c) => c.deleted !== true)
        : [],
      appSettings: biz.appSettings,
      travelPackages: biz.travelPackages,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(LOCAL_STORE_PREVIEW_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function loadLocalStorePreview(): BusinessProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_PREVIEW_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalStorePreviewSnapshot;
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.items)) {
        return parsed as unknown as BusinessProfile;
      }
    }

    // Fallback: locate any pre-existing local/demo workspace saved before /admin sync existed
    let bestBiz: BusinessProfile | null = null;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (!key.startsWith('apna_account_') && !key.startsWith('mybusiness')) continue;
      try {
        const val = window.localStorage.getItem(key);
        if (!val || !val.includes('"items"')) continue;
        const db = JSON.parse(val) as {
          activeBizId?: string;
          businesses?: BusinessProfile[];
        };
        if (!Array.isArray(db.businesses) || db.businesses.length === 0) continue;
        const active =
          db.businesses.find((b) => b.id === db.activeBizId) || db.businesses[0];
        if (!active || !Array.isArray(active.items)) continue;
        if (
          !bestBiz ||
          active.items.filter((x) => x.deleted !== true).length >
            (bestBiz.items?.filter((x) => x.deleted !== true).length || 0)
        ) {
          bestBiz = {
            ...active,
            items: active.items.filter((x) => x.deleted !== true),
          };
        }
      } catch {
        // skip unreadable entry
      }
    }
    return bestBiz;
  } catch {
    return null;
  }
}
