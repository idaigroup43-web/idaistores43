import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  Check,
  ChefHat,
  Clock,
  Flame,
  MessageSquare,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AppDatabase, RestaurantKotTicket } from '../types';
import { DB_KEY, loadDatabase, saveDatabase } from '../data/store';
import { DEFAULT_RESTAURANT_COOKS, getRestaurantConfig } from '../data/restaurantDefaults';
import {
  applyKdsActionToBusiness,
  fetchKdsStateFromServer,
  playKitchenIncomingBell,
  postKdsActionToServer,
} from '../utils/kdsSync';

interface Props {
  bizId: string;
  initialStation?: string;
}

const QUICK_KITCHEN_CALLS = [
  'Order Ready · Waiter Pickup Now!',
  'Wait 5 Min · Preparing Fresh',
  'Need Waiter at Kitchen Counter',
  'Item Running Low / Out of Stock',
];

function formatElapsed(createdTs?: number, fallbackTime?: string): string {
  if (!createdTs) return fallbackTime || 'Just now';
  const diffMin = Math.max(0, Math.floor((Date.now() - createdTs) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.floor(diffMin / 60)}h ${diffMin % 60}m`;
}

export const StandaloneKitchenScreen: React.FC<Props> = ({
  bizId,
  initialStation = 'All',
}) => {
  const [bizName, setBizName] = useState('Restaurant Kitchen');
  const [stations, setStations] = useState<string[]>([
    'Main Kitchen',
    'BBQ & Grill',
    'Tandoor',
    'Fast Food',
    'Beverages & Bar',
  ]);
  const [cooks, setCooks] = useState<string[]>(DEFAULT_RESTAURANT_COOKS);
  const [kots, setKots] = useState<RestaurantKotTicket[]>([]);
  const [selectedStation, setSelectedStation] = useState<string>(initialStation || 'All');
  const [statusFilter, setStatusFilter] = useState<'active' | 'pending' | 'preparing' | 'ready'>('active');
  const [activeCook, setActiveCook] = useState<string>(DEFAULT_RESTAURANT_COOKS[0]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [customCallText, setCustomCallText] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState('');
  const [newOrderFlash, setNewOrderFlash] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  const seenKotIdsRef = useRef<Set<string> | null>(null);
  const latestActionTsRef = useRef<number>(0);

  // Minute ticker for elapsed kitchen wait timer
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const syncFromLocalDb = () => {
    try {
      const db = loadDatabase();
      const biz = db.businesses.find((b) => b.id === bizId) || db.businesses[0];
      if (!biz) return false;
      const cfg = getRestaurantConfig(biz);
      setBizName(biz.name);
      setStations(cfg.kitchenStations);
      const nextCooks = cfg.cooks && cfg.cooks.length > 0 ? cfg.cooks : DEFAULT_RESTAURANT_COOKS;
      setCooks(nextCooks);
      setActiveCook((prev) => (nextCooks.includes(prev) ? prev : nextCooks[0]));
      if (typeof cfg.soundAlerts === 'boolean') setSoundEnabled(cfg.soundAlerts);
      const localKots = biz.restaurantKots || [];
      if (localKots.length > 0) {
        handleIncomingKots(localKots);
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const handleIncomingKots = (incoming: RestaurantKotTicket[]) => {
    // Ignore stale poll overwriting a very recent cook tap (<1.5s)
    const activeIncoming = incoming || [];
    if (seenKotIdsRef.current === null) {
      seenKotIdsRef.current = new Set(activeIncoming.map((k) => k.id));
    } else {
      const newlyArrived = activeIncoming.filter(
        (k) =>
          !seenKotIdsRef.current!.has(k.id) &&
          k.status !== 'served' &&
          (selectedStation === 'All' ||
            k.kitchenStation === selectedStation ||
            k.kitchenStation.toLowerCase().includes(selectedStation.toLowerCase()))
      );
      for (const k of activeIncoming) {
        seenKotIdsRef.current.add(k.id);
      }
      if (newlyArrived.length > 0) {
        const latest = newlyArrived[0];
        if (soundEnabled) playKitchenIncomingBell();
        setNewOrderFlash(
          `New Order Arrived: ${latest.kotNo} · ${latest.tableName} (${latest.kitchenStation})`
        );
        window.setTimeout(() => setNewOrderFlash(''), 6000);
      }
    }

    if (Date.now() - latestActionTsRef.current > 1200) {
      setKots(activeIncoming);
    }
  };

  // Initial load from localStorage + poll server every 1.8s
  useEffect(() => {
    syncFromLocalDb();

    let cancelled = false;
    const pollServer = async () => {
      const snap = await fetchKdsStateFromServer(bizId);
      if (cancelled || !snap || !snap.ok) return;
      if (snap.bizName) setBizName(snap.bizName);
      if (Array.isArray(snap.kitchenStations) && snap.kitchenStations.length > 0) {
        setStations(snap.kitchenStations);
      }
      if (Array.isArray(snap.cooks) && snap.cooks.length > 0) {
        setCooks(snap.cooks);
      }
      if (Array.isArray(snap.kots) && snap.kots.length > 0) {
        handleIncomingKots(snap.kots);
      } else {
        // Fallback to localStorage if server store hasn't been populated yet
        syncFromLocalDb();
      }
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    };

    void pollServer();
    const timer = window.setInterval(pollServer, 1800);

    const onStorage = (e: StorageEvent) => {
      if (e.key !== DB_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as AppDatabase;
        const biz = parsed.businesses.find((b) => b.id === bizId) || parsed.businesses[0];
        if (biz) {
          handleIncomingKots(biz.restaurantKots || []);
          setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('storage', onStorage);
    };
  }, [bizId, selectedStation, soundEnabled]);

  const applyActionLocallyIfPresent = (
    act: Parameters<typeof applyKdsActionToBusiness>[1]
  ) => {
    try {
      const db = loadDatabase();
      const targetBiz = db.businesses.find((b) => b.id === bizId);
      if (!targetBiz) return;
      const updatedBiz = applyKdsActionToBusiness(targetBiz, act);
      const nextDb: AppDatabase = {
        ...db,
        businesses: db.businesses.map((b) => (b.id === targetBiz.id ? updatedBiz : b)),
      };
      saveDatabase(nextDb);
    } catch {
      // Kitchen tablet might not hold full localStorage DB — server relay handles sync cleanly
    }
  };

  const handleKotStatusChange = async (
    kot: RestaurantKotTicket,
    nextStatus: 'preparing' | 'ready' | 'served'
  ) => {
    latestActionTsRef.current = Date.now();
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Optimistic UI update right away
    setKots((prev) =>
      prev.map((k) =>
        k.id === kot.id
          ? {
              ...k,
              status: nextStatus,
              cookName: activeCook || k.cookName,
              startedAt: nextStatus === 'preparing' ? k.startedAt || nowTime : k.startedAt,
              readyAt: nextStatus === 'ready' ? nowTime : k.readyAt,
              servedAt: nextStatus === 'served' ? nowTime : k.servedAt,
              items:
                nextStatus === 'ready' || nextStatus === 'served'
                  ? k.items.map((it) => ({ ...it, done: true }))
                  : k.items,
            }
          : k
      )
    );

    const action = {
      id: `kds_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'kot_status' as const,
      kotId: kot.id,
      kotNo: kot.kotNo,
      tableName: kot.tableName,
      station: kot.kitchenStation,
      status: nextStatus,
      cookName: activeCook,
      createdAt: nowTime,
      timestamp: Date.now(),
    };

    applyActionLocallyIfPresent(action);
    const res = await postKdsActionToServer(bizId, action);
    if (res.ok && Array.isArray(res.kots)) {
      setKots(res.kots);
    }

    if (nextStatus === 'ready') {
      setFeedbackBanner(
        `Counter Ko Inform Kar Diya: ${kot.kotNo} · ${kot.tableName} (${kot.kitchenStation}) READY hai!`
      );
    } else if (nextStatus === 'preparing') {
      setFeedbackBanner(`Cooking Started: ${kot.kotNo} (${activeCook})`);
    } else {
      setFeedbackBanner(`Marked Served: ${kot.kotNo}`);
    }
    window.setTimeout(() => setFeedbackBanner(''), 5000);
  };

  const handleToggleItemDone = async (kot: RestaurantKotTicket, itemIdx: number) => {
    latestActionTsRef.current = Date.now();
    const nextDone = !kot.items[itemIdx]?.done;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    setKots((prev) =>
      prev.map((k) =>
        k.id === kot.id
          ? {
              ...k,
              cookName: activeCook || k.cookName,
              items: k.items.map((it, idx) => (idx === itemIdx ? { ...it, done: nextDone } : it)),
            }
          : k
      )
    );

    const action = {
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'kot_item_done' as const,
      kotId: kot.id,
      itemIndex: itemIdx,
      done: nextDone,
      cookName: activeCook,
      createdAt: nowTime,
      timestamp: Date.now(),
    };
    applyActionLocallyIfPresent(action);
    await postKdsActionToServer(bizId, action);
  };

  const handleSendCounterCall = async (
    message: string,
    kot?: RestaurantKotTicket
  ) => {
    const clean = message.trim();
    if (!clean) return;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    await postKdsActionToServer(bizId, {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'kitchen_message',
      kotId: kot?.id,
      kotNo: kot?.kotNo,
      tableName: kot?.tableName,
      station: kot?.kitchenStation || (selectedStation === 'All' ? 'Kitchen' : selectedStation),
      cookName: activeCook,
      message: clean,
      createdAt: nowTime,
      timestamp: Date.now(),
    });

    setCustomCallText('');
    setFeedbackBanner(`Message Sent to Counter: "${clean}"`);
    window.setTimeout(() => setFeedbackBanner(''), 4500);
  };

  const filteredKots = useMemo(() => {
    return kots
      .filter((k) => {
        const stationMatch =
          selectedStation === 'All' ||
          k.kitchenStation === selectedStation ||
          k.kitchenStation.toLowerCase().includes(selectedStation.toLowerCase());
        if (!stationMatch) return false;
        if (statusFilter === 'active') return k.status !== 'served';
        return k.status === statusFilter;
      })
      .sort((a, b) => {
        // Pending & Preparing & Rush first, Ready after so cook sees active fire first
        const statusRank = (s: string) =>
          s === 'pending' ? 0 : s === 'preparing' ? 1 : s === 'ready' ? 2 : 3;
        const rDiff = statusRank(a.status) - statusRank(b.status);
        if (rDiff !== 0) return rDiff;
        const priDiff = (b.priority === 'Rush' ? 1 : 0) - (a.priority === 'Rush' ? 1 : 0);
        if (priDiff !== 0) return priDiff;
        return (a.createdTimestamp || 0) - (b.createdTimestamp || 0);
      });
  }, [kots, selectedStation, statusFilter, nowTick]);

  const counts = useMemo(() => {
    const stationScoped = kots.filter(
      (k) =>
        selectedStation === 'All' ||
        k.kitchenStation === selectedStation ||
        k.kitchenStation.toLowerCase().includes(selectedStation.toLowerCase())
    );
    return {
      active: stationScoped.filter((k) => k.status !== 'served').length,
      pending: stationScoped.filter((k) => k.status === 'pending').length,
      preparing: stationScoped.filter((k) => k.status === 'preparing').length,
      ready: stationScoped.filter((k) => k.status === 'ready').length,
    };
  }, [kots, selectedStation]);

  // Aggregated dish totals for Pending + Preparing (so BBQ / Tandoor knows total qty to cook)
  const batchDishSummary = useMemo(() => {
    const map = new Map<string, number>();
    filteredKots
      .filter((k) => k.status === 'pending' || k.status === 'preparing')
      .forEach((k) => {
        k.items.forEach((it) => {
          if (it.done) return;
          const label = `${it.name}${it.variantName ? ` (${it.variantName})` : ''}`;
          map.set(label, (map.get(label) || 0) + it.qty);
        });
      });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredKots]);

  const openFullAppUrl = () => {
    const u = new URL(window.location.href);
    u.searchParams.delete('kds');
    u.searchParams.delete('biz');
    u.searchParams.delete('station');
    window.location.href = u.toString();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Kitchen Header */}
      <header className="px-4 sm:px-6 py-3.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <ChefHat className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-white leading-tight">
              {bizName} — Kitchen Order Screen
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono-num mt-0.5">
              <span>Station: <strong className="text-white">{selectedStation}</strong></span>
              <span>·</span>
              <span>Pending: <strong className="text-rose-400">{counts.pending}</strong></span>
              <span>·</span>
              <span>Cooking: <strong className="text-amber-400">{counts.preparing}</strong></span>
              <span>·</span>
              <span>Ready Sent: <strong className="text-emerald-400">{counts.ready}</strong></span>
              {lastSyncedAt && (
                <>
                  <span>·</span>
                  <span>Live Sync: {lastSyncedAt}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playKitchenIncomingBell();
            }}
            className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              soundEnabled
                ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                : 'border-slate-700 bg-slate-800 text-slate-400'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {soundEnabled ? 'Order Bell ON' : 'Bell Muted'}
          </button>

          <select
            value={activeCook}
            onChange={(e) => setActiveCook(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-white"
          >
            {cooks.map((c) => (
              <option key={c} value={c}>
                Cook: {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openFullAppUrl}
            className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Counter POS
          </button>
        </div>
      </header>

      {/* Station Filter + Status Filter + Quick Call to Counter Bar */}
      <div className="px-4 sm:px-6 py-3 bg-slate-900/70 border-b border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {['All', ...stations].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setSelectedStation(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                  selectedStation === st
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'active', label: `Active (${counts.active})` },
                { id: 'pending', label: `New (${counts.pending})` },
                { id: 'preparing', label: `Cooking (${counts.preparing})` },
                { id: 'ready', label: `Ready (${counts.ready})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-white text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Kitchen -> Counter Call Strip */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <BellRing className="w-3.5 h-3.5 text-amber-400" />
            Call / Inform Counter:
          </span>
          {QUICK_KITCHEN_CALLS.map((msg) => (
            <button
              key={msg}
              type="button"
              onClick={() => void handleSendCounterCall(msg)}
              className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
            >
              {msg}
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendCounterCall(customCallText);
            }}
            className="flex items-center gap-1.5 ml-auto"
          >
            <input
              type="text"
              value={customCallText}
              onChange={(e) => setCustomCallText(e.target.value)}
              placeholder="Custom msg to counter..."
              className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-950 text-xs text-white placeholder-slate-500 w-44 sm:w-56"
            />
            <button
              type="submit"
              className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              Send
            </button>
          </form>
        </div>
      </div>

      {/* Live Alerts */}
      {newOrderFlash && (
        <div className="mx-4 sm:mx-6 mt-3 px-4 py-3 rounded-xl bg-amber-500/20 border border-amber-400 text-amber-200 text-sm font-bold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BellRing className="w-5 h-5 text-amber-400 shrink-0" />
            <span>{newOrderFlash}</span>
          </div>
          <button
            type="button"
            onClick={() => setNewOrderFlash('')}
            className="text-xs text-amber-300 underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {feedbackBanner && (
        <div className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500 text-emerald-200 text-xs font-bold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedbackBanner}</span>
        </div>
      )}

      {/* Aggregated Dish Totals Strip */}
      {batchDishSummary.length > 0 && (
        <div className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center gap-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total Pending Items ({selectedStation}):
          </span>
          {batchDishSummary.map(([name, qty]) => (
            <div
              key={name}
              className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs flex items-center gap-1.5"
            >
              <span className="font-mono-num font-bold text-emerald-400">{qty}×</span>
              <span className="text-slate-100 font-medium">{name}</span>
            </div>
          ))}
        </div>
      )}

      {/* Kitchen KOT Tickets Grid */}
      <main className="flex-1 p-4 sm:p-6">
        {filteredKots.length === 0 ? (
          <div className="h-[55vh] flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
            <ChefHat className="w-12 h-12 text-slate-700" />
            <div className="text-base font-bold text-slate-200">
              Abhi Koi Pending Order Nahi Hai ({selectedStation})
            </div>
            <div className="text-xs max-w-md text-slate-400">
              Counter POS se jab naya KOT bheja jayega, yahan screen par bell bajegi aur saare dishes automatically show ho jayenge.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredKots.map((kot) => {
              const isReady = kot.status === 'ready';
              const isCooking = kot.status === 'preparing';
              return (
                <div
                  key={kot.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-4 bg-slate-900 ${
                    isReady
                      ? 'border-emerald-500'
                      : kot.priority === 'Rush'
                        ? 'border-rose-500'
                        : isCooking
                          ? 'border-amber-500'
                          : 'border-slate-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-base font-bold text-white font-mono-num">
                            {kot.kotNo}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-base font-bold text-emerald-400">
                            {kot.tableName}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 font-mono-num mt-0.5 flex items-center gap-1.5">
                          <span className="font-semibold text-slate-300">{kot.kitchenStation}</span>
                          <span>·</span>
                          <span>{kot.orderType}</span>
                          {kot.waiterName && (
                            <>
                              <span>·</span>
                              <span>{kot.waiterName}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-right">
                        <div
                          className={`text-xs font-bold uppercase flex items-center justify-end gap-1 ${
                            isReady
                              ? 'text-emerald-400'
                              : isCooking
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }`}
                        >
                          {kot.priority === 'Rush' && <Flame className="w-3.5 h-3.5 text-rose-400" />}
                          <span>
                            {kot.priority === 'Rush' ? 'RUSH · ' : ''}
                            {kot.status === 'pending'
                              ? 'NEW'
                              : isCooking
                                ? 'COOKING'
                                : 'READY'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num flex items-center justify-end gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>{formatElapsed(kot.createdTimestamp, kot.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Dish Checklist */}
                    <div className="space-y-1.5">
                      {kot.items.map((it, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => void handleToggleItemDone(kot, idx)}
                          className="w-full text-left flex items-start gap-2.5 p-2 rounded-lg bg-slate-950/60 hover:bg-slate-800 border border-slate-800/80 cursor-pointer"
                        >
                          <span
                            className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                              it.done
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-slate-600 bg-slate-900'
                            }`}
                          >
                            {it.done && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-sm font-semibold ${
                                it.done ? 'line-through text-slate-500' : 'text-white'
                              }`}
                            >
                              <span className="font-mono-num font-bold text-emerald-400 mr-1.5">
                                {it.qty}×
                              </span>
                              <span>
                                {it.name}
                                {it.variantName ? ` (${it.variantName})` : ''}
                              </span>
                            </div>
                            {it.note && (
                              <div className="text-xs text-amber-300 mt-1 flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>{it.note}</span>
                              </div>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Cook Action Controls */}
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    {kot.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void handleKotStatusChange(kot, 'preparing')}
                        className="w-full py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold cursor-pointer"
                      >
                        Start Cooking
                      </button>
                    )}

                    {(kot.status === 'pending' || kot.status === 'preparing') && (
                      <button
                        type="button"
                        onClick={() => void handleKotStatusChange(kot, 'ready')}
                        className="w-full py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Bell className="w-4 h-4" />
                        <span>ORDER READY · INFORM COUNTER</span>
                      </button>
                    )}

                    {isReady && (
                      <div className="space-y-2">
                        <div className="px-3 py-2 rounded-lg bg-emerald-950/80 border border-emerald-600/50 text-emerald-300 text-xs font-semibold flex items-center justify-between">
                          <span>Counter Informed ({kot.readyAt || 'Now'})</span>
                          <span>{kot.cookName || activeCook}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleSendCounterCall(
                                `${kot.kotNo} (${kot.tableName}) Ready Pickup Please!`,
                                kot
                              )
                            }
                            className="py-2 rounded-lg border border-amber-500/60 bg-amber-950/60 hover:bg-amber-900/60 text-amber-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <BellRing className="w-3.5 h-3.5" />
                            Ring Again
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleKotStatusChange(kot, 'served')}
                            className="py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Served / Clear
                          </button>
                        </div>
                      </div>
                    )}

                    {!isReady && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleSendCounterCall(
                            `${kot.kotNo} (${kot.tableName}): 5 min wait / check note`,
                            kot
                          )
                        }
                        className="w-full py-1.5 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Send Delay / Note to Counter
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
