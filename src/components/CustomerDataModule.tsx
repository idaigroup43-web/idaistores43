import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { formatCurrency } from '../data/store';
import {
  generateFriendlyPassword,
  StoreCustomerProfile,
} from './StoreAccountView';

interface CustomerDataModuleProps {
  currency?: string;
  onOpenAdminLogin?: () => void;
}

export const CustomerDataModule: React.FC<CustomerDataModuleProps> = ({
  currency = 'PKR',
  onOpenAdminLogin,
}) => {
  const [customers, setCustomers] = useState<StoreCustomerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [authRequired, setAuthRequired] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [revealedPwdIds, setRevealedPwdIds] = useState<Record<string, boolean>>({});

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<StoreCustomerProfile | null>(null);
  const [resetValue, setResetValue] = useState('');
  const [resetShowPwd, setResetShowPwd] = useState(true);
  const [resetSaving, setResetSaving] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');
  const [copiedPwd, setCopiedPwd] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    setAuthRequired(false);
    try {
      const res = await fetch('/api/store/customers', { credentials: 'same-origin' });
      const data = (await res.json()) as {
        ok?: boolean;
        customers?: StoreCustomerProfile[];
        error?: string;
      };
      if (res.status === 401) {
        setAuthRequired(true);
        setError(data.error || 'Admin login required.');
        return;
      }
      if (!res.ok || !data.ok) {
        setError(data.error || 'Unable to load customer data.');
        return;
      }
      setCustomers(Array.isArray(data.customers) ? data.customers : []);
    } catch {
      setError('Unable to reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const addrText = (c.addresses || [])
        .map((a) => `${a.address} ${a.area} ${a.city} ${a.label}`)
        .join(' ')
        .toLowerCase();
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        addrText.includes(q)
      );
    });
  }, [customers, search]);

  const stats = useMemo(() => {
    const totalOrders = customers.reduce((sum, c) => sum + (c.orders?.length || 0), 0);
    const withPassword = customers.filter((c) => c.hasPassword).length;
    return {
      totalCustomers: customers.length,
      totalOrders,
      withPassword,
    };
  }, [customers]);

  const openResetModal = (customer: StoreCustomerProfile) => {
    setResetTarget(customer);
    setResetValue(generateFriendlyPassword());
    setResetShowPwd(true);
    setResetError('');
    setResetSuccess('');
    setCopiedPwd(false);
  };

  const handleCopyPassword = async () => {
    if (!resetValue) return;
    try {
      await navigator.clipboard.writeText(resetValue);
      setCopiedPwd(true);
      window.setTimeout(() => setCopiedPwd(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    const trimmed = resetValue.trim();
    if (trimmed.length < 4) {
      setResetError('Password must be at least 4 characters.');
      return;
    }
    setResetSaving(true);
    setResetError('');
    setResetSuccess('');
    try {
      const res = await fetch(
        `/api/store/customers/${encodeURIComponent(resetTarget.id)}/reset-password`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ password: trimmed }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        customer?: StoreCustomerProfile;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setResetError(data.error || 'Could not reset password.');
        return;
      }
      if (data.customer) {
        setCustomers((prev) =>
          prev.map((c) => (c.id === data.customer!.id ? data.customer! : c))
        );
      }
      setResetSuccess(
        'Password updated securely. Copy and share this new password with the customer before closing.'
      );
    } catch {
      setResetError('Network error while resetting password.');
    } finally {
      setResetSaving(false);
    }
  };

  const toggleRevealPwd = (id: string) => {
    setRevealedPwdIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
            Online Store Accounts
          </div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" />
            Customer Data
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Every website customer who signed up or checked out, with saved addresses, order history, and secure password reset.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCustomers()}
          disabled={loading}
          className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Security Transparency Banner */}
      <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 flex items-start gap-2.5 text-xs text-slate-700">
        <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-900">Password Security:</span>{' '}
          Customer passwords are encrypted with one-way hashing (salted scrypt), so raw passwords are never stored and cannot be viewed directly. Click the eye icon to inspect status or use{' '}
          <span className="font-semibold">Reset Password</span> to assign a new password securely.
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Total Customers
            </div>
            <div className="text-xl font-bold text-slate-900">{stats.totalCustomers}</div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Total Orders
            </div>
            <div className="text-xl font-bold text-slate-900">{stats.totalOrders}</div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Password Protected
            </div>
            <div className="text-xl font-bold text-slate-900">{stats.withPassword}</div>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, city or address..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="text-[11px] font-medium text-slate-500">
            Showing {filtered.length} of {customers.length} customers
          </div>
        </div>

        {error && (
          <div className="p-4 text-xs text-rose-700 bg-rose-50 border-b border-rose-100 flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium">{error}</span>
            {authRequired && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenAdminLogin) {
                    onOpenAdminLogin();
                  } else {
                    window.location.assign('/admin');
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#6A8D39] hover:bg-[#56742d] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin Login
              </button>
            )}
          </div>
        )}

        {loading && customers.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Loading customer records...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-7 h-7 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">
              {authRequired
                ? 'Admin login required to view customer records'
                : customers.length === 0
                ? 'No website customers yet'
                : 'No customers match your search'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {authRequired
                ? 'Sign in with your CMS Admin Email and Password to unlock all website customer accounts, addresses, and orders.'
                : customers.length === 0
                ? 'When customers sign up or place orders on your Online Store website, they will appear here automatically.'
                : 'Try searching with a different name, email, phone, or city.'}
            </p>
            {authRequired && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenAdminLogin) {
                      onOpenAdminLogin();
                    } else {
                      window.location.assign('/admin');
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-[#6A8D39] hover:bg-[#56742d] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Open Admin Login
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Phone & Email</th>
                  <th className="px-4 py-3">Primary Address</th>
                  <th className="px-4 py-3">Orders</th>
                  <th className="px-4 py-3">Password</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((c) => {
                  const isExpanded = expandedId === c.id;
                  const isPwdRevealed = Boolean(revealedPwdIds[c.id]);
                  const defAddr =
                    (c.addresses || []).find((a) => a.isDefault) || (c.addresses || [])[0];
                  const addrSummary = defAddr
                    ? [defAddr.address, defAddr.area, defAddr.city].filter(Boolean).join(', ')
                    : '—';
                  const orderTotal = (c.orders || []).reduce(
                    (s, o) => s + (Number(o.total) || 0),
                    0
                  );

                  return (
                    <React.Fragment key={c.id}>
                      <tr className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold text-slate-900">
                            {c.name || 'Customer'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Joined {c.createdAt ? c.createdAt.slice(0, 10) : '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top space-y-0.5">
                          <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{c.phone || '—'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-500">
                            <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate max-w-[200px]">{c.email || '—'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top max-w-[240px]">
                          <div className="flex items-start gap-1.5 text-slate-600">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">{addrSummary}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top whitespace-nowrap">
                          <div className="font-semibold text-slate-900">
                            {c.orders?.length || 0} orders
                          </div>
                          {orderTotal > 0 && (
                            <div className="text-[11px] text-slate-500">
                              {formatCurrency(currency, orderTotal)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-1.5">
                            {c.hasPassword ? (
                              <>
                                <span
                                  className={`font-mono text-xs ${
                                    isPwdRevealed ? 'text-amber-700 font-sans font-medium text-[11px]' : 'tracking-widest text-slate-700'
                                  }`}
                                >
                                  {isPwdRevealed
                                    ? 'Encrypted (one-way hashed)'
                                    : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleRevealPwd(c.id)}
                                  title={isPwdRevealed ? 'Hide password info' : 'View password info'}
                                  className="p-1 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer shrink-0"
                                >
                                  {isPwdRevealed ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">Not set</span>
                            )}
                          </div>
                          {isPwdRevealed && c.hasPassword && (
                            <div className="text-[10px] text-slate-500 mt-0.5 max-w-[190px] leading-snug">
                              Protected for security — use Reset Password to set a new one.
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openResetModal(c)}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <KeyRound className="w-3 h-3" />
                              Reset Password
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : c.id)}
                              className="px-2 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              {isExpanded ? (
                                <>
                                  Hide <ChevronUp className="w-3 h-3" />
                                </>
                              ) : (
                                <>
                                  Details <ChevronDown className="w-3 h-3" />
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={6} className="px-4 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              {/* Saved Addresses */}
                              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
                                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 text-indigo-600" />
                                  Saved Addresses ({c.addresses?.length || 0})
                                </div>
                                {(c.addresses || []).length === 0 ? (
                                  <p className="text-xs text-slate-400 italic">No saved addresses yet.</p>
                                ) : (
                                  <div className="space-y-2">
                                    {c.addresses.map((addr) => (
                                      <div
                                        key={addr.id}
                                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-0.5"
                                      >
                                        <div className="flex items-center gap-2 font-semibold text-slate-800">
                                          <span>{addr.label || 'Address'}</span>
                                          {addr.isDefault && (
                                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                              Default
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-slate-600">
                                          {[addr.address, addr.area, addr.city].filter(Boolean).join(', ')}
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                          {addr.name} · {addr.phone}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Order History */}
                              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
                                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                                  <Package className="w-3.5 h-3.5 text-indigo-600" />
                                  Order History ({c.orders?.length || 0})
                                </div>
                                {(c.orders || []).length === 0 ? (
                                  <p className="text-xs text-slate-400 italic">No orders placed yet.</p>
                                ) : (
                                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                    {c.orders.map((ord) => (
                                      <div
                                        key={ord.id}
                                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-semibold text-slate-800">
                                            Order #{ord.id.slice(-8)}
                                          </span>
                                          <span className="font-bold text-indigo-700">
                                            {formatCurrency(currency, ord.total || 0)}
                                          </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                                          <span>{ord.date || ord.createdAt?.slice(0, 10) || '—'}</span>
                                          <span className="uppercase">{ord.status || 'pending'}</span>
                                          <span>{ord.paymentMethod || 'COD'}</span>
                                        </div>
                                        {(ord.items || []).length > 0 && (
                                          <div className="text-[11px] text-slate-600 pt-0.5">
                                            {ord.items
                                              .map((it) => `${it.name} × ${it.qty}`)
                                              .join(' · ')}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Secure Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Reset Customer Password</h2>
                  <p className="text-[11px] text-slate-500 truncate max-w-[260px]">
                    {resetTarget.name || 'Customer'} · {resetTarget.phone || resetTarget.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleResetSubmit(e)} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    New Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetValue(generateFriendlyPassword());
                      setResetSuccess('');
                      setCopiedPwd(false);
                    }}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    Generate Password
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={resetShowPwd ? 'text' : 'password'}
                      value={resetValue}
                      onChange={(e) => {
                        setResetValue(e.target.value);
                        setResetSuccess('');
                        setResetError('');
                      }}
                      minLength={4}
                      required
                      placeholder="Enter at least 4 characters"
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setResetShowPwd((v) => !v)}
                      className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      {resetShowPwd ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyPassword()}
                    title="Copy password"
                    className="px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedPwd ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  After saving, the password is immediately encrypted (hashed) on the server.
                </p>
              </div>

              {resetError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {resetError}
                </div>
              )}

              {resetSuccess && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {resetSuccess}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={resetSaving}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {resetSaving ? 'Saving...' : 'Save New Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
