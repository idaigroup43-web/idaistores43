import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Edit3,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteMarketCustomerByOwner,
  generateWholesaleId,
  MarketCustomerAccountType,
  MarketCustomerRecord,
  MarketWholesaleStatus,
  saveMarketCustomerByOwner,
  subscribeAllMarketCustomers,
} from '../services/marketCustomerService';
import { buildWhatsAppChatUrl } from '../utils/whatsapp';

interface WholesaleResellersPanelProps {
  onBack: () => void;
  showToast: (msg: string) => void;
  isGoogleOwnerSignedIn: boolean;
  onConnectOwnerGoogle?: () => void;
}

export const WholesaleResellersPanel: React.FC<WholesaleResellersPanelProps> = ({
  onBack,
  showToast,
  isGoogleOwnerSignedIn,
  onConnectOwnerGoogle,
}) => {
  const [customers, setCustomers] = useState<MarketCustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'wholesale' | 'retail'>('all');
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [syncError, setSyncError] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MarketCustomerRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const [cEmail, setCEmail] = useState('');
  const [cName, setCName] = useState('');
  const [cMobile, setCMobile] = useState('');
  const [cAccountType, setCAccountType] = useState<MarketCustomerAccountType>('wholesale');
  const [cWholesaleId, setCWholesaleId] = useState('');
  const [cWholesaleStatus, setCWholesaleStatus] = useState<MarketWholesaleStatus>('approved');
  const [cDiscountPct, setCDiscountPct] = useState('10');
  const [cShopName, setCShopName] = useState('');
  const [cCity, setCCity] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cNotes, setCNotes] = useState('');

  useEffect(() => {
    setLoading(true);
    setSyncError('');
    const unsub = subscribeAllMarketCustomers(
      (list) => {
        setCustomers(list);
        setLoading(false);
        setSyncError('');
      },
      () => {
        setLoading(false);
        setSyncError(
          isGoogleOwnerSignedIn
            ? 'Unable to load wholesale records right now.'
            : 'Sign in with your Owner Google ID to view and manage live Wholesale & Reseller IDs.'
        );
      }
    );
    return () => unsub();
  }, [isGoogleOwnerSignedIn]);

  const metrics = useMemo(() => {
    let approvedCount = 0;
    let pendingCount = 0;
    let retailCount = 0;
    for (const c of customers) {
      if (c.accountType === 'wholesale') {
        if (c.wholesaleStatus === 'approved') approvedCount += 1;
        else if (c.wholesaleStatus === 'pending') pendingCount += 1;
      } else {
        retailCount += 1;
      }
    }
    return { approvedCount, pendingCount, retailCount };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter === 'pending' && !(c.accountType === 'wholesale' && c.wholesaleStatus === 'pending')) {
        return false;
      }
      if (filter === 'approved' && !(c.accountType === 'wholesale' && c.wholesaleStatus === 'approved')) {
        return false;
      }
      if (filter === 'wholesale' && c.accountType !== 'wholesale') return false;
      if (filter === 'retail' && c.accountType === 'wholesale') return false;
      if (!q) return true;
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.mobile || '').toLowerCase().includes(q) ||
        (c.wholesaleId || '').toLowerCase().includes(q) ||
        (c.shopName || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q)
      );
    });
  }, [customers, filter, search]);

  const openAddModal = (defaultType: MarketCustomerAccountType = 'wholesale') => {
    setEditing(null);
    setErrMsg('');
    setCEmail('');
    setCName('');
    setCMobile('');
    setCAccountType(defaultType);
    setCWholesaleId(defaultType === 'wholesale' ? generateWholesaleId() : '');
    setCWholesaleStatus(defaultType === 'wholesale' ? 'approved' : 'none');
    setCDiscountPct('10');
    setCShopName('');
    setCCity('');
    setCAddress('');
    setCNotes('');
    setModalOpen(true);
  };

  const openEditModal = (cust: MarketCustomerRecord) => {
    setEditing(cust);
    setErrMsg('');
    setCEmail(cust.email || '');
    setCName(cust.name || '');
    setCMobile(cust.mobile || '');
    setCAccountType(cust.accountType || 'retail');
    setCWholesaleId(
      cust.wholesaleId || (cust.accountType === 'wholesale' ? generateWholesaleId(cust.email) : '')
    );
    setCWholesaleStatus(
      cust.accountType === 'wholesale'
        ? cust.wholesaleStatus === 'none'
          ? 'approved'
          : cust.wholesaleStatus
        : 'none'
    );
    setCDiscountPct(String(cust.wholesaleDiscountPct ?? 10));
    setCShopName(cust.shopName || '');
    setCCity(cust.city || '');
    setCAddress(cust.address || '');
    setCNotes(cust.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setErrMsg('');
    if (!cEmail.trim() || !cEmail.includes('@')) {
      setErrMsg('Please enter a valid Google email.');
      return;
    }
    if (!cName.trim() || !cMobile.trim()) {
      setErrMsg('Name and Mobile / WhatsApp are required.');
      return;
    }
    setSaving(true);
    try {
      const nextWholesaleId =
        cAccountType === 'wholesale'
          ? cWholesaleId.trim().toUpperCase() || generateWholesaleId(cEmail)
          : cWholesaleId.trim().toUpperCase();
      await saveMarketCustomerByOwner({
        customerId: editing?.customerId,
        email: cEmail.trim(),
        name: cName.trim(),
        mobile: cMobile.trim(),
        accountType: cAccountType,
        wholesaleId: nextWholesaleId,
        wholesaleStatus: cAccountType === 'wholesale' ? cWholesaleStatus : 'none',
        wholesaleDiscountPct: Math.max(0, Math.min(80, Number(cDiscountPct) || 0)),
        shopName: cShopName.trim(),
        city: cCity.trim(),
        address: cAddress.trim(),
        notes: cNotes.trim(),
      });
      setModalOpen(false);
      showToast(editing ? 'Wholesale / Reseller record updated.' : `Issued ID ${nextWholesaleId}`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Could not save record.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickApprove = async (cust: MarketCustomerRecord) => {
    try {
      const nextId = cust.wholesaleId || generateWholesaleId(cust.email);
      const nextDiscount = cust.wholesaleDiscountPct || 10;
      await saveMarketCustomerByOwner({
        customerId: cust.customerId,
        email: cust.email,
        name: cust.name,
        mobile: cust.mobile,
        accountType: 'wholesale',
        wholesaleId: nextId,
        wholesaleStatus: 'approved',
        wholesaleDiscountPct: nextDiscount,
        shopName: cust.shopName,
        city: cust.city,
        address: cust.address,
        notes: cust.notes,
      });
      showToast(`Approved Wholesale ID ${nextId} (${nextDiscount}% extra off)`);
    } catch {
      showToast('Unable to approve Wholesale ID right now.');
    }
  };

  const handleToggleSuspend = async (cust: MarketCustomerRecord) => {
    try {
      const nextStatus: MarketWholesaleStatus =
        cust.wholesaleStatus === 'suspended' ? 'approved' : 'suspended';
      await saveMarketCustomerByOwner({
        customerId: cust.customerId,
        email: cust.email,
        name: cust.name,
        mobile: cust.mobile,
        accountType: 'wholesale',
        wholesaleId: cust.wholesaleId || generateWholesaleId(cust.email),
        wholesaleStatus: nextStatus,
        wholesaleDiscountPct: cust.wholesaleDiscountPct || 10,
        shopName: cust.shopName,
        city: cust.city,
        address: cust.address,
        notes: cust.notes,
      });
      showToast(nextStatus === 'suspended' ? 'Wholesale ID suspended.' : 'Wholesale ID reactivated.');
    } catch {
      showToast('Unable to update status.');
    }
  };

  const handleDelete = async (cust: MarketCustomerRecord) => {
    try {
      await deleteMarketCustomerByOwner(cust.customerId);
      setConfirmDeleteId('');
      showToast(`Deleted ${cust.name}'s record.`);
    } catch {
      showToast('Unable to delete record.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-700 cursor-pointer"
            title="Back to Online Store"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#6A8D39]" />
              <span>Wholesale &amp; Reseller User ID Record</span>
            </h2>
            <p className="text-xs text-slate-500">
              Approve reseller IDs, assign wholesale discounts, and manage your store&apos;s verified buyers.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isGoogleOwnerSignedIn && onConnectOwnerGoogle && (
            <button
              type="button"
              onClick={onConnectOwnerGoogle}
              className="px-3.5 py-2 bg-[#1e2319] hover:bg-[#31382a] text-[#DDA93A] text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Connect Owner ID</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openAddModal('wholesale')}
            className="px-3.5 py-2 bg-[#6A8D39] hover:bg-[#56742d] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Wholesale ID</span>
          </button>
        </div>
      </div>

      {syncError && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>{syncError}</span>
          {!isGoogleOwnerSignedIn && onConnectOwnerGoogle && (
            <button
              type="button"
              onClick={onConnectOwnerGoogle}
              className="px-3 py-1 rounded-lg bg-[#6A8D39] text-white font-bold cursor-pointer"
            >
              Sign in with Owner ID
            </button>
          )}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${customers.length})` },
                { id: 'pending', label: `Pending (${metrics.pendingCount})` },
                { id: 'approved', label: `Approved WHS (${metrics.approvedCount})` },
                { id: 'wholesale', label: 'All Wholesale' },
                { id: 'retail', label: `Retail (${metrics.retailCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-md font-semibold border cursor-pointer transition-colors ${
                  filter === tab.id
                    ? 'bg-[#1e2319] text-white border-[#1e2319]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, WHS ID..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#6A8D39]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-4 text-left font-semibold">Customer &amp; Shop</th>
                <th className="py-2.5 px-4 text-left font-semibold">Email &amp; Mobile</th>
                <th className="py-2.5 px-4 text-left font-semibold">Type &amp; Wholesale ID</th>
                <th className="py-2.5 px-4 text-left font-semibold">Discount &amp; Activity</th>
                <th className="py-2.5 px-4 text-center font-semibold">Status</th>
                <th className="py-2.5 px-4 text-center font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Loading wholesale &amp; reseller records...
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    No Wholesale or Reseller ID records found matching this filter. Click{' '}
                    <strong>Add Wholesale ID</strong> to issue a new reseller ID.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => {
                  const isWhs = c.accountType === 'wholesale';
                  const isPending = isWhs && c.wholesaleStatus === 'pending';
                  const isApproved = isWhs && c.wholesaleStatus === 'approved';
                  const isSuspended = isWhs && c.wholesaleStatus === 'suspended';
                  return (
                    <tr key={c.customerId} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{c.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.shopName ? c.shopName : isWhs ? 'Wholesale Buyer' : 'Retail Visitor'}
                          {c.city ? ` · ${c.city}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono-num font-semibold text-slate-800">{c.email}</div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono-num text-[11px] text-slate-600">{c.mobile}</span>
                          {c.mobile && (
                            <a
                              href={buildWhatsAppChatUrl(
                                c.mobile,
                                `Assalam o Alaikum ${c.name}, regarding your IDAI STORES 43 account${c.wholesaleId ? ` (Wholesale ID: ${c.wholesaleId})` : ''}.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                            >
                              <MessageCircle className="w-3 h-3" /> WhatsApp
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {isWhs ? (
                          <div className="space-y-0.5">
                            <span className="inline-block font-bold text-[#56742d] text-[11px]">
                              Wholesale / Reseller
                            </span>
                            {c.wholesaleId && (
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-[#f3f7ec] border border-[#cbdcb0] font-mono-num font-bold text-[11px] text-[#3d5220]">
                                  {c.wholesaleId}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(c.wholesaleId);
                                    showToast(`Copied ${c.wholesaleId}`);
                                  }}
                                  title="Copy Wholesale ID"
                                  className="text-slate-400 hover:text-[#6A8D39] cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-600 font-semibold">Retail Customer</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-slate-700">
                        <div>
                          {isWhs ? (
                            <span className="font-bold text-emerald-700">
                              {c.wholesaleDiscountPct}% Extra Off
                            </span>
                          ) : (
                            <span className="text-slate-400">Standard Rate</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {c.totalOrders} orders
                          {c.lastLoginAt ? ` · Login ${c.lastLoginAt.slice(0, 10)}` : ' · Pre-registered'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {isApproved ? (
                          <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                            WHS Approved
                          </span>
                        ) : isPending ? (
                          <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-[11px]">
                            Pending
                          </span>
                        ) : isSuspended ? (
                          <span className="px-2.5 py-0.5 rounded-md bg-rose-100 text-rose-700 font-bold text-[11px]">
                            Suspended
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[11px]">
                            Verified
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {confirmDeleteId === c.customerId ? (
                          <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-0.5">
                            <button
                              type="button"
                              onClick={() => void handleDelete(c)}
                              className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-bold cursor-pointer"
                            >
                              Del
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId('')}
                              className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {isPending && (
                              <button
                                type="button"
                                onClick={() => void handleQuickApprove(c)}
                                className="px-2.5 py-1 rounded-lg bg-[#6A8D39] hover:bg-[#56742d] text-white text-[11px] font-bold cursor-pointer"
                              >
                                Approve
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(c)}
                              title="Edit Customer / Wholesale ID"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#6A8D39] hover:bg-[#f3f7ec] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isWhs && !isPending && (
                              <button
                                type="button"
                                onClick={() => void handleToggleSuspend(c)}
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                  isSuspended
                                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                }`}
                              >
                                {isSuspended ? 'Activate' : 'Suspend'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(c.customerId)}
                              title="Delete Record"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Wholesale & Reseller Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editing ? 'Edit Wholesale / Reseller ID' : 'Pre-Register Wholesale / Reseller ID'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 text-xs">
              {errMsg && (
                <div className="px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-semibold">
                  {errMsg}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Google Email *</label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editing)}
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="reseller@gmail.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Name *</label>
                  <input
                    type="text"
                    required
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="e.g. Bilal Ahmed"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mobile / WhatsApp *</label>
                  <input
                    type="text"
                    required
                    value={cMobile}
                    onChange={(e) => setCMobile(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Account Type</label>
                  <select
                    value={cAccountType}
                    onChange={(e) => {
                      const nextType = e.target.value as MarketCustomerAccountType;
                      setCAccountType(nextType);
                      if (nextType === 'wholesale') {
                        if (!cWholesaleId) setCWholesaleId(generateWholesaleId(cEmail));
                        if (cWholesaleStatus === 'none') setCWholesaleStatus('approved');
                      } else {
                        setCWholesaleStatus('none');
                      }
                    }}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="retail">Retail Buyer</option>
                    <option value="wholesale">Wholesale / Reseller</option>
                  </select>
                </div>

                {cAccountType === 'wholesale' && (
                  <>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Status</label>
                      <select
                        value={cWholesaleStatus}
                        onChange={(e) => setCWholesaleStatus(e.target.value as MarketWholesaleStatus)}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="approved">Approved</option>
                        <option value="pending">Pending</option>
                        <option value="suspended">Suspended</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Discount % (0–80)</label>
                      <input
                        type="number"
                        min="0"
                        max="80"
                        step="1"
                        value={cDiscountPct}
                        onChange={(e) => setCDiscountPct(e.target.value)}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                      />
                    </div>
                  </>
                )}
              </div>

              {cAccountType === 'wholesale' && (
                <div className="p-3 rounded-xl bg-[#f3f7ec] border border-[#cbdcb0] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-[#3d5220]">Wholesale Reseller ID</label>
                    <button
                      type="button"
                      onClick={() => setCWholesaleId(generateWholesaleId(cEmail))}
                      className="text-[11px] font-bold text-[#56742d] hover:underline cursor-pointer"
                    >
                      Generate New ID
                    </button>
                  </div>
                  <input
                    type="text"
                    value={cWholesaleId}
                    onChange={(e) => setCWholesaleId(e.target.value.toUpperCase())}
                    placeholder="WHS-XXXXXX"
                    className="w-full px-3 py-2 border border-[#a5c17b] bg-white rounded-lg font-mono-num font-bold text-[#3d5220]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Shop / Business Name</label>
                  <input
                    type="text"
                    value={cShopName}
                    onChange={(e) => setCShopName(e.target.value)}
                    placeholder="e.g. City General Store"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    value={cCity}
                    onChange={(e) => setCCity(e.target.value)}
                    placeholder="e.g. Lahore"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Delivery Address</label>
                <input
                  type="text"
                  value={cAddress}
                  onChange={(e) => setCAddress(e.target.value)}
                  placeholder="Market / Street / Shop Address"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Owner Notes (Optional)</label>
                <input
                  type="text"
                  value={cNotes}
                  onChange={(e) => setCNotes(e.target.value)}
                  placeholder="Reseller tier terms / dealer notes"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 border border-slate-300 bg-white rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-[#6A8D39] hover:bg-[#56742d] text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save & Issue ID'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
