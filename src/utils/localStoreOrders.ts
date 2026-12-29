import type { DiscountCouponRecord, OnlineStoreOrder } from '../types';

export const LOCAL_STORE_ORDERS_KEY = 'idai_local_store_orders_v1';
export const LOCAL_STORE_COUPONS_KEY = 'idai_local_store_coupons_v1';

export function loadLocalStoreOrders(): OnlineStoreOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OnlineStoreOrder[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalStoreOrders(orders: OnlineStoreOrder[]): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = orders.slice(0, 300);
    window.localStorage.setItem(LOCAL_STORE_ORDERS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function upsertLocalStoreOrder(order: OnlineStoreOrder): void {
  if (typeof window === 'undefined' || !order?.id) return;
  const current = loadLocalStoreOrders();
  const idx = current.findIndex((o) => o.id === order.id);
  const stamped: OnlineStoreOrder = {
    ...order,
    updatedAt: order.updatedAt || Date.now(),
  };
  if (idx >= 0) {
    current[idx] = { ...current[idx], ...stamped };
  } else {
    current.unshift(stamped);
  }
  saveLocalStoreOrders(current);
  try {
    window.dispatchEvent(new CustomEvent('idai-orders-updated', { detail: stamped }));
  } catch {
    // ignore
  }
}

export function loadLocalStoreCoupons(): DiscountCouponRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_COUPONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DiscountCouponRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalStoreCoupons(coupons: DiscountCouponRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    const safe = Array.isArray(coupons) ? coupons.filter((c) => !c.deleted) : [];
    window.localStorage.setItem(LOCAL_STORE_COUPONS_KEY, JSON.stringify(safe));
    window.dispatchEvent(new CustomEvent('idai-coupons-updated'));
  } catch {
    // ignore
  }
}

export function validateCouponForSubtotal(
  rawCode: string,
  subtotal: number,
  coupons: DiscountCouponRecord[]
): {
  ok: boolean;
  coupon?: DiscountCouponRecord;
  discountAmount: number;
  error?: string;
} {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    return { ok: false, discountAmount: 0, error: 'Please enter a promo code.' };
  }
  const match = coupons.find(
    (c) => !c.deleted && String(c.code || '').trim().toUpperCase() === code
  );
  if (!match) {
    return { ok: false, discountAmount: 0, error: 'Invalid promo code.' };
  }
  if (!match.active) {
    return { ok: false, discountAmount: 0, error: 'This coupon is currently inactive.' };
  }
  if (match.expiresAt) {
    const today = new Date().toISOString().split('T')[0];
    if (String(match.expiresAt).slice(0, 10) < today) {
      return { ok: false, discountAmount: 0, error: 'This coupon has expired.' };
    }
  }
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const minOrder = Math.max(0, Number(match.minOrder) || 0);
  if (minOrder > 0 && safeSubtotal < minOrder) {
    return {
      ok: false,
      discountAmount: 0,
      error: `Minimum order of PKR ${minOrder.toLocaleString()} required for ${code}.`,
    };
  }
  const pct = Math.max(0, Math.min(100, Number(match.discountPct) || 0));
  let discountAmount = Math.round((safeSubtotal * pct) / 100);
  const maxDiscount = Math.max(0, Number(match.maxDiscount) || 0);
  if (maxDiscount > 0 && discountAmount > maxDiscount) {
    discountAmount = maxDiscount;
  }
  discountAmount = Math.min(safeSubtotal, Math.max(0, discountAmount));
  return { ok: true, coupon: match, discountAmount };
}
