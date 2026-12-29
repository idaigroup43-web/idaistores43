import {
  BusinessProfile,
  KdsActionPayload,
  RestaurantKotTicket,
  RestaurantOrder,
  RestaurantTable,
} from '../types';
import { getRestaurantConfig } from '../data/restaurantDefaults';

export interface KdsServerSnapshot {
  ok: boolean;
  bizId: string;
  bizName: string;
  kitchenStations: string[];
  cooks: string[];
  soundAlerts: boolean;
  kots: RestaurantKotTicket[];
  updatedAt: number;
  latestSeq: number;
  recentMessages?: KdsActionPayload[];
}

export function playCounterReadyBell(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.38);
    });
  } catch {
    // Ignore Web Audio restriction errors until user interacts
  }
}

export function playKitchenIncomingBell(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    // Crisp double kitchen service chime for incoming KOT orders
    const pattern = [659.25, 987.77];
    pattern.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // Ignore Web Audio restriction errors until user interacts
  }
}

export function buildKitchenScreenUrl(bizId: string, station?: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('kds', '1');
  url.searchParams.set('biz', bizId);
  if (station && station !== 'All') {
    url.searchParams.set('station', station);
  }
  return url.toString();
}

export async function pushKdsStateToServer(
  biz: BusinessProfile,
  ackSeq = 0
): Promise<{ latestSeq: number } | null> {
  try {
    const cfg = getRestaurantConfig(biz);
    const res = await fetch(`/api/kds/${encodeURIComponent(biz.id)}/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bizName: biz.name,
        kitchenStations: cfg.kitchenStations,
        cooks: cfg.cooks,
        soundAlerts: cfg.soundAlerts !== false,
        kots: biz.restaurantKots || [],
        ackSeq,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return { latestSeq: Number(data.latestSeq || 0) };
  } catch {
    return null;
  }
}

export async function fetchKdsStateFromServer(
  bizId: string
): Promise<KdsServerSnapshot | null> {
  try {
    const res = await fetch(`/api/kds/${encodeURIComponent(bizId)}/state`);
    if (!res.ok) return null;
    return (await res.json()) as KdsServerSnapshot;
  } catch {
    return null;
  }
}

export async function postKdsActionToServer(
  bizId: string,
  action: Omit<KdsActionPayload, 'seq'>
): Promise<{ ok: boolean; kots?: RestaurantKotTicket[]; latestSeq?: number }> {
  try {
    const res = await fetch(`/api/kds/${encodeURIComponent(bizId)}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(action),
    });
    if (!res.ok) return { ok: false };
    return await res.json();
  } catch {
    return { ok: false };
  }
}

export async function fetchKdsActionsFromServer(
  bizId: string,
  sinceSeq: number
): Promise<{ latestSeq: number; actions: KdsActionPayload[] } | null> {
  try {
    const res = await fetch(
      `/api/kds/${encodeURIComponent(bizId)}/actions?since=${encodeURIComponent(String(sinceSeq))}`
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function applyKdsActionToBusiness(
  biz: BusinessProfile,
  action: KdsActionPayload
): BusinessProfile {
  const currentKots = biz.restaurantKots || [];
  const currentOrders = biz.restaurantOrders || [];
  const currentTables = biz.restaurantTables || [];
  const timeLabel =
    action.createdAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (action.type === 'kot_item_done' && action.kotId && typeof action.itemIndex === 'number') {
    const nextKots = currentKots.map((k) => {
      if (k.id !== action.kotId) return k;
      return {
        ...k,
        cookName: action.cookName || k.cookName,
        items: k.items.map((it, idx) =>
          idx === action.itemIndex
            ? { ...it, done: typeof action.done === 'boolean' ? action.done : !it.done }
            : it
        ),
      };
    });
    return { ...biz, restaurantKots: nextKots };
  }

  if (action.type === 'kot_status' && action.kotId && action.status) {
    const targetKot = currentKots.find((k) => k.id === action.kotId);
    if (!targetKot) return biz;
    const status = action.status;

    const nextKots: RestaurantKotTicket[] = currentKots.map((k) =>
      k.id === action.kotId
        ? {
            ...k,
            status,
            cookName: action.cookName || k.cookName,
            startedAt: status === 'preparing' ? k.startedAt || timeLabel : k.startedAt,
            readyAt: status === 'ready' ? timeLabel : k.readyAt,
            servedAt: status === 'served' ? timeLabel : k.servedAt,
            counterAcknowledged: status === 'served' ? true : k.counterAcknowledged,
            items:
              status === 'ready' || status === 'served'
                ? k.items.map((it) => ({ ...it, done: true }))
                : k.items,
          }
        : k
    );

    const siblingKots = nextKots.filter((k) => k.orderId === targetKot.orderId);
    const derivedOrderStatus: RestaurantOrder['status'] =
      siblingKots.every((k) => k.status === 'served')
        ? 'ready'
        : siblingKots.some((k) => k.status === 'ready') &&
            siblingKots.every((k) => k.status === 'ready' || k.status === 'served')
          ? 'ready'
          : siblingKots.some((k) => k.status === 'preparing' || k.status === 'ready')
            ? 'preparing'
            : 'kot_sent';

    const targetOrderItemIds = new Set(
      targetKot.items.map((i) => i.orderItemId).filter(Boolean) as string[]
    );
    const targetItemNames = new Set(targetKot.items.map((i) => `${i.name}::${i.variantName || ''}`));

    const nextOrders: RestaurantOrder[] = currentOrders.map((o) => {
      if (o.id !== targetKot.orderId) return o;
      return {
        ...o,
        status: o.status === 'billed' || o.status === 'cancelled' ? o.status : derivedOrderStatus,
        items: o.items.map((it) => {
          const matched =
            targetOrderItemIds.size > 0
              ? targetOrderItemIds.has(it.id)
              : targetItemNames.has(`${it.name}::${it.variantName || ''}`);
          return matched ? { ...it, status: status } : it;
        }),
      };
    });

    const nextTables: RestaurantTable[] = currentTables.map((t) =>
      t.activeOrderId === targetKot.orderId && t.status !== 'billing'
        ? { ...t, status: 'occupied' }
        : t
    );

    return {
      ...biz,
      restaurantKots: nextKots,
      restaurantOrders: nextOrders,
      restaurantTables: nextTables,
    };
  }

  return biz;
}
