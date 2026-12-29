import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Percent,
  Plus,
  RefreshCw,
  Search,
  Tag,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import type { BusinessProfile, DiscountCouponRecord } from '../types';
import { formatCurrency } from '../data/store';
import { saveLocalStoreCoupons } from '../utils/localStoreOrders';

interface CouponsModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

interface CouponFormState {
  id?: string;
  code: string;
  discountPct: string;
  minOrder: string;
  maxDiscount: string;
  expiresAt: string;
  note: string;
  active: boolean;
}

const EMPTY_FORM: CouponFormState = {
  code: '',
  discountPct: '10',
  minOrder: '',
  maxDiscount: '',
  expiresAt: '',
  note: '',
  active: true,
};

export const CouponsModule: React.FC<CouponsModuleProps> = ({ biz, onUpdateBiz }) => {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CouponFormState>(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const currency = biz.currency || 'PKR';
  const coupons = useMemo(
    () => (Array.isArray(biz.discountCoupons) ? biz.discountCoupons.filter((c) => !c.deleted) : []),
    [biz.discountCoupons]
  );

  // Sync server coupons -> CMS on mount so both stay aligned
  const loadFromServer = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/store/admin/coupons');
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; coupons?: DiscountCouponRecord[] };
      if (!data.ok || !Array.isArray(data.coupons)) return;
      const serverList = data.coupons;
      onUpdateBiz((b) => {
        const localActive = (b.discountCoupons || []).filter((c) => !c.deleted);
        const byId = new Map<string, DiscountCouponRecord>();
        for (const c of localActive) byId.set(c.id, c);
        for (const sc of serverList) {
          const prev = byId.get(sc.id);
          if (!prev || (Number(sc.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
            byId.set(sc.id, sc);
          }
        }
        const merged = Array.from(byId.values()).sort(
          (a, b2) => (Number(b2.updatedAt) || 0) - (Number(a.updatedAt) || 0)
        );
        saveLocalStoreCoupons(merged);
        return { ...b, discountCoupons: merged };
      });
    } catch {
      // ignore network failure in offline mode
    } finally {
      setRefreshing(false);
    }
  }, [onUpdateBiz]);

  useEffect(() => {
    void loadFromServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncCouponsToServer = useCallback(async (nextList: DiscountCouponRecord[]) => {
    saveLocalStoreCoupons(nextList);
    try {
      const res = await fetch('/api/store/admin/coupons/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coupons: nextList.filter((c) => !c.deleted) }),
      });
      if (res.ok) {
        setSyncStatus('Synced with live checkout');
        window.setTimeout(() => setSyncStatus(''), 2500);
      }
    } catch {
      // local mirror already updated
    }
  }, []);

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (coupon: DiscountCouponRecord) => {
    setForm({
      id: coupon.id,
      code: coupon.code,
      discountPct: String(coupon.discountPct),
      minOrder: coupon.minOrder ? String(coupon.minOrder) : '',
      maxDiscount: coupon.maxDiscount ? String(coupon.maxDiscount) : '',
      expiresAt: coupon.expiresAt || '',
      note: coupon.note || '',
      active: coupon.active !== false,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = form.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const pct = Number(form.discountPct);
    if (!cleanCode || cleanCode.length < 2) {
      setError('Enter a valid promo code (letters or numbers, min 2 characters).');
      return;
    }
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      setError('Discount percentage must be between 1% and 100%.');
      return;
    }
    const conflict = coupons.find(
      (c) => c.code.toUpperCase() === cleanCode && c.id !== form.id
    );
    if (conflict) {
      setError(`Code "${cleanCode}" already exists.`);
      return;
    }

    setSaving(true);
    setError('');
    const now = Date.now();
    const existing = form.id ? coupons.find((c) => c.id === form.id) : undefined;
    const record: DiscountCouponRecord = {
      id: form.id || `cpn_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      code: cleanCode,
      discountPct: Math.round(pct * 100) / 100,
      active: form.active,
      minOrder: Math.max(0, Number(form.minOrder) || 0),
      maxDiscount: Math.max(0, Number(form.maxDiscount) || 0),
      expiresAt: form.expiresAt.trim(),
      usageCount: existing?.usageCount || 0,
      note: form.note.trim().slice(0, 180),
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: now,
    };

    const nextActive = form.id
      ? coupons.map((c) => (c.id === form.id ? record : c))
      : [record, ...coupons];

    onUpdateBiz((b) => {
      const all = Array.isArray(b.discountCoupons) ? b.discountCoupons : [];
      const exists = all.some((c) => c.id === record.id);
      return {
        ...b,
        discountCoupons: exists
          ? all.map((c) => (c.id === record.id ? record : c))
          : [record, ...all],
      };
    });
    await syncCouponsToServer(nextActive);
    setSaving(false);
    setModalOpen(false);
  };

  const handleToggleActive = async (coupon: DiscountCouponRecord) => {
    const updated: DiscountCouponRecord = {
      ...coupon,
      active: !coupon.active,
      updatedAt: Date.now(),
    };
    const nextActive = coupons.map((c) => (c.id === coupon.id ? updated : c));
    onUpdateBiz((b) => ({
      ...b,
      discountCoupons: (b.discountCoupons || []).map((c) =>
        c.id === coupon.id ? updated : c
      ),
    }));
    await syncCouponsToServer(nextActive);
  };

  const handleDelete = async (coupon: DiscountCouponRecord) => {
    const now = Date.now();
    const nextActive = coupons.filter((c) => c.id !== coupon.id);
    onUpdateBiz((b) => ({
      ...b,
      discountCoupons: (b.discountCoupons || []).map((c) =>
        c.id === coupon.id ? { ...c, deleted: true, deletedAt: now, updatedAt: now } : c
      ),
    }));
    try {
      await fetch(`/api/store/admin/coupons/${encodeURIComponent(coupon.id)}`, {
        method: 'DELETE',
      });
    } catch {
      // fallback via sync
    }
    await syncCouponsToServer(nextActive);
  };

  const handleCopyCode = (coupon: DiscountCouponRecord) => {
    try {
      void navigator.clipboard.writeText(coupon.code);
    } catch {
      // ignore
    }
    setCopiedId(coupon.id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const today = new Date().toISOString().split('T')[0];

  const stats = useMemo(() => {
    const activeCount = coupons.filter(
      (c) => c.active && (!c.expiresAt || c.expiresAt >= today)
    ).length;
    const totalUsed = coupons.reduce((sum, c) => sum + (Number(c.usageCount) || 0), 0);
    const highestPct = coupons.reduce((max, c) => Math.max(max, Number(c.discountPct) || 0), 0);
    return { total: coupons.length, activeCount, totalUsed, highestPct };
  }, [coupons, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return coupons;
    return coupons.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        (c.note || '').toLowerCase().includes(q) ||
        String(c.discountPct).includes(q)
    );
  }, [coupons, search]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-[#1e293b] border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-5 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#6B8E3D]/12 text-[#5B7A31] dark:bg-[#6B8E3D]/25 dark:text-[#b4d67e] flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              Discount Coupons
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Create percentage (%) promo codes for IDAI STORES 43 checkout.
            </p>
            {syncStatus && (
              <p className="text-xs font-medium text-[#5B7A31] dark:text-[#b4d67e] mt-1">
                {syncStatus}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadFromServer()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-sm font-medium transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Sync
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#6B8E3D] hover:bg-[#5B7A31] text-white text-sm font-semibold shadow-sm transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            New Coupon
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#1e293b] border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Coupons</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{stats.total}</div>
        </div>
        <div className="bg-white dark:bg-[#1e293b] border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Now</div>
          <div className="text-2xl font-bold text-[#5B7A31] dark:text-[#b4d67e] mt-1">
            {stats.activeCount}
          </div>
        </div>
        <div className="bg-white dark:bg-[#1e293b] border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Highest Discount</div>
          <div className="text-2xl font-bold text-[#b8861e] dark:text-[#DDA93A] mt-1">
            {stats.highestPct}%
          </div>
        </div>
        <div className="bg-white dark:bg-[#1e293b] border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Redemptions</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {stats.totalUsed}
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white dark:bg-[#1e293b] border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search coupon code, %, or note..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50/70 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/35 focus:border-[#6B8E3D]"
          />
        </div>

        {/* Coupon Table / Cards */}
        {filtered.length === 0 ? (
          <div className="text-center py-14">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#6B8E3D]/10 text-[#6B8E3D] flex items-center justify-center mb-3">
              <Percent className="w-7 h-7" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {coupons.length === 0 ? 'No discount coupons yet' : 'No matching coupons found'}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              Create your first percentage promo code (e.g. WELCOME10 or EID15) and customers can apply it directly on the checkout page.
            </p>
            {coupons.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#6B8E3D] hover:bg-[#5B7A31] text-white text-sm font-semibold transition-colors"
              >
                <Plus className="w-4 h-4" />
                Create First Coupon
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filtered.map((c) => {
              const expired = Boolean(c.expiresAt && c.expiresAt.slice(0, 10) < today);
              const isLive = c.active && !expired;
              return (
                <div
                  key={c.id}
                  className={`rounded-2xl border p-4 transition-all ${
                    isLive
                      ? 'border-[#6B8E3D]/35 bg-[#f9fbf5] dark:bg-[#1a241b] dark:border-[#6B8E3D]/40'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 opacity-85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-extrabold tracking-wider text-slate-900 dark:text-white">
                          {c.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(c)}
                          title="Copy code"
                          className="p-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-500 hover:text-[#6B8E3D] transition-colors"
                        >
                          {copiedId === c.id ? (
                            <Check className="w-3.5 h-3.5 text-[#5B7A31]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <div className="text-xl font-black text-[#5B7A31] dark:text-[#b4d67e] mt-1">
                        {c.discountPct}% OFF
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-md ${
                        expired
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                          : c.active
                          ? 'bg-[#6B8E3D]/15 text-[#4e6a29] dark:bg-[#6B8E3D]/30 dark:text-[#c7e493]'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {expired ? 'Expired' : c.active ? 'Active' : 'Paused'}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {c.minOrder ? (
                      <div>Min order: {formatCurrency(currency, c.minOrder)}</div>
                    ) : (
                      <div>No minimum order</div>
                    )}
                    {c.maxDiscount ? (
                      <div>Max discount cap: {formatCurrency(currency, c.maxDiscount)}</div>
                    ) : null}
                    <div>
                      Expiry: {c.expiresAt ? c.expiresAt : 'No expiry date'} · Used:{' '}
                      <strong className="text-slate-900 dark:text-white">{c.usageCount || 0}</strong> times
                    </div>
                    {c.note && (
                      <div className="italic text-slate-500 dark:text-slate-400 pt-0.5">
                        {c.note}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(c)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#5B7A31] transition-colors"
                    >
                      {c.active ? (
                        <>
                          <ToggleRight className="w-5 h-5 text-[#6B8E3D]" />
                          Enabled
                        </>
                      ) : (
                        <>
                          <ToggleLeft className="w-5 h-5 text-slate-400" />
                          Disabled
                        </>
                      )}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#5B7A31] hover:bg-white dark:hover:bg-slate-700 transition-colors"
                        title="Edit coupon"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(c)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors"
                        title="Delete coupon"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-[#6B8E3D]" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {form.id ? 'Edit Discount Coupon' : 'Create Discount Coupon'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="p-5 space-y-4">
              {error && (
                <div className="text-xs font-medium text-rose-700 bg-rose-50 dark:bg-rose-900/30 dark:text-rose-200 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Coupon Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                      }))
                    }
                    placeholder="WELCOME10"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm font-mono font-bold uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/35 focus:border-[#6B8E3D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Discount (%) *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="100"
                    step="0.5"
                    value={form.discountPct}
                    onChange={(e) => setForm((prev) => ({ ...prev, discountPct: e.target.value }))}
                    placeholder="10"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/35 focus:border-[#6B8E3D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Min Order ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.minOrder}
                    onChange={(e) => setForm((prev) => ({ ...prev, minOrder: e.target.value }))}
                    placeholder="Optional (0)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/35 focus:border-[#6B8E3D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Max Discount Cap ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.maxDiscount}
                    onChange={(e) => setForm((prev) => ({ ...prev, maxDiscount: e.target.value }))}
                    placeholder="Optional (No cap)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/35 focus:border-[#6B8E3D]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Expiry Date (optional)
                </label>
                <input
                  type="date"
                  value={form.expiresAt}
                  onChange={(e) => setForm((prev) => ({ ...prev, expiresAt: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/35 focus:border-[#6B8E3D]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Internal Note (optional)
                </label>
                <input
                  type="text"
                  value={form.note}
                  onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
                  placeholder="e.g. First order welcome discount"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6B8E3D]/35 focus:border-[#6B8E3D]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                  className="w-4 h-4 rounded accent-[#6B8E3D]"
                />
                Coupon is active and usable at checkout
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-600 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#6B8E3D] hover:bg-[#5B7A31] disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-colors"
                >
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Create Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
