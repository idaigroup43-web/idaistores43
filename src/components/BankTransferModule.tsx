import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  Landmark,
  Mail,
  Phone,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { BusinessProfile } from '../types';
import { formatCurrency } from '../data/store';
import {
  BankTransferProof,
  BankTransferSettings,
  DEFAULT_BANK_TRANSFER_SETTINGS,
  deleteBankTransferProof,
  fetchAllBankTransferProofs,
  fetchBankTransferSettings,
  saveBankTransferSettings,
  updateBankTransferProof,
} from '../services/bankTransferService';
import { sanitizeStoreSlug } from '../services/publicStoreService';

interface BankTransferModuleProps {
  biz: BusinessProfile;
  onUnreadCountChange?: (count: number) => void;
}

export const BankTransferModule: React.FC<BankTransferModuleProps> = ({
  biz,
  onUnreadCountChange,
}) => {
  const storeSlug = useMemo(
    () =>
      sanitizeStoreSlug(
        biz.onlineStore?.slug || biz.name || 'mybusiness'
      ),
    [biz.onlineStore?.slug, biz.name]
  );
  const currency = biz.currency || 'PKR';

  const [settings, setSettings] = useState<BankTransferSettings>({
    ...DEFAULT_BANK_TRANSFER_SETTINGS,
    storeSlug,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  const [proofs, setProofs] = useState<BankTransferProof[]>([]);
  const [loadingProofs, setLoadingProofs] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'pending' | 'verified' | 'rejected'>('all');
  const [selectedProof, setSelectedProof] = useState<BankTransferProof | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2600);
  };

  const loadData = useCallback(async () => {
    setLoadingProofs(true);
    try {
      const [s, list] = await Promise.all([
        fetchBankTransferSettings(storeSlug),
        fetchAllBankTransferProofs(storeSlug),
      ]);
      setSettings(s);
      setProofs(list);
      onUnreadCountChange?.(list.filter((t) => !t.seenByOwner).length);
    } finally {
      setLoadingProofs(false);
    }
  }, [storeSlug, onUnreadCountChange]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const unreadCount = useMemo(
    () => proofs.filter((p) => !p.seenByOwner).length,
    [proofs]
  );

  useEffect(() => {
    onUnreadCountChange?.(unreadCount);
  }, [unreadCount, onUnreadCountChange]);

  const pendingCount = useMemo(
    () => proofs.filter((p) => p.status === 'pending').length,
    [proofs]
  );

  const filteredProofs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return proofs.filter((p) => {
      if (statusFilter === 'unread' && p.seenByOwner) return false;
      if (statusFilter === 'pending' && p.status !== 'pending') return false;
      if (statusFilter === 'verified' && p.status !== 'verified') return false;
      if (statusFilter === 'rejected' && p.status !== 'rejected') return false;
      if (!q) return true;
      return (
        p.orderNo.toLowerCase().includes(q) ||
        p.orderId.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.customerPhone.toLowerCase().includes(q) ||
        p.customerEmail.toLowerCase().includes(q) ||
        p.note.toLowerCase().includes(q)
      );
    });
  }, [proofs, search, statusFilter]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings.bankName.trim() || !settings.accountNumber.trim()) {
      showToast('Please enter both Bank Name and Account Number.');
      return;
    }
    setSavingSettings(true);
    setSettingsSavedMsg('');
    try {
      const saved = await saveBankTransferSettings({
        ...settings,
        storeSlug,
      });
      setSettings(saved);
      setSettingsSavedMsg('Saved! Live on website checkout immediately.');
      showToast('Bank Transfer details updated live on website!');
      window.setTimeout(() => setSettingsSavedMsg(''), 4000);
    } catch {
      showToast('Could not save bank transfer settings right now.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleOpenProof = async (proof: BankTransferProof) => {
    setSelectedProof(proof);
    if (!proof.seenByOwner) {
      setProofs((prev) =>
        prev.map((p) => (p.transferId === proof.transferId ? { ...p, seenByOwner: true } : p))
      );
      setSelectedProof({ ...proof, seenByOwner: true });
      await updateBankTransferProof(storeSlug, proof.transferId, { seenByOwner: true });
    }
  };

  const handleUpdateStatus = async (
    proof: BankTransferProof,
    nextStatus: 'verified' | 'rejected' | 'pending'
  ) => {
    const reviewedAt = new Date().toISOString();
    setProofs((prev) =>
      prev.map((p) =>
        p.transferId === proof.transferId
          ? { ...p, status: nextStatus, seenByOwner: true, reviewedAt }
          : p
      )
    );
    if (selectedProof?.transferId === proof.transferId) {
      setSelectedProof({ ...proof, status: nextStatus, seenByOwner: true, reviewedAt });
    }
    await updateBankTransferProof(storeSlug, proof.transferId, {
      status: nextStatus,
      seenByOwner: true,
      reviewedAt,
    });
    showToast(
      nextStatus === 'verified'
        ? `Order #${proof.orderNo} payment marked Verified.`
        : nextStatus === 'rejected'
          ? `Order #${proof.orderNo} payment marked Rejected.`
          : `Order #${proof.orderNo} moved back to Pending.`
    );
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId) return;
    const tid = confirmDeleteId;
    setConfirmDeleteId(null);
    setProofs((prev) => prev.filter((p) => p.transferId !== tid));
    if (selectedProof?.transferId === tid) setSelectedProof(null);
    await deleteBankTransferProof(storeSlug, tid);
    showToast('Transfer proof deleted.');
  };

  const handleCopy = (val: string, id: string) => {
    void navigator.clipboard.writeText(val).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(''), 1400);
    });
  };

  const formatDateTime = (iso: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-PK', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#1c1c1a] text-[#DDA93A] flex items-center justify-center shadow-xs relative">
            <Landmark className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
                {unreadCount}
              </span>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">Bank Transfer</h1>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] font-bold">
                  {unreadCount} New
                </span>
              )}
              {pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                  {pendingCount} Pending
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Update your live website bank account details &amp; review customer payment screenshots with order numbers.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingProofs ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Top Editable Bank Account Settings Card (Syncs live to Website Checkout) */}
      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Website Checkout Bank Account Details
            </h2>
            <p className="text-[11px] text-slate-500">
              Whatever Bank Name &amp; Account Number you save here shows immediately on the website when a customer selects Bank Transfer.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
              className="w-4 h-4 rounded accent-[#6B8E3D]"
            />
            <span>Show on Website Checkout</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Bank Name *
            </label>
            <input
              type="text"
              value={settings.bankName}
              onChange={(e) => setSettings((s) => ({ ...s, bankName: e.target.value }))}
              placeholder="e.g. Meezan Bank / Easypaisa / JazzCash"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#6B8E3D]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Account Title / Name
            </label>
            <input
              type="text"
              value={settings.accountTitle}
              onChange={(e) => setSettings((s) => ({ ...s, accountTitle: e.target.value }))}
              placeholder="e.g. IDAI STORES 43"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#6B8E3D]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Account Number *
            </label>
            <input
              type="text"
              value={settings.accountNumber}
              onChange={(e) => setSettings((s) => ({ ...s, accountNumber: e.target.value }))}
              placeholder="e.g. 03006314343 or 0101010..."
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#6B8E3D]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              IBAN (Optional)
            </label>
            <input
              type="text"
              value={settings.iban}
              onChange={(e) => setSettings((s) => ({ ...s, iban: e.target.value }))}
              placeholder="e.g. PK00MEZN0000..."
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#6B8E3D]"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
          <div className="flex-1">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Customer Payment Instructions (shown on checkout)
            </label>
            <input
              type="text"
              value={settings.instructions}
              onChange={(e) => setSettings((s) => ({ ...s, instructions: e.target.value }))}
              placeholder="Transfer the exact order amount and upload your screenshot below."
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#6B8E3D]"
            />
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="h-10 px-5 rounded-xl bg-[#6B8E3D] hover:bg-[#5c7b33] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingSettings ? 'Saving...' : 'Save Bank Details'}</span>
          </button>
        </div>
        {settingsSavedMsg && (
          <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>{settingsSavedMsg}</span>
          </div>
        )}
      </form>

      {/* Submissions Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-4 items-start">
        {/* Left List */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-3 border-b border-slate-200 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order #, name, phone, note..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#6B8E3D]"
              />
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto">
              {(
                [
                  { id: 'all', label: `All (${proofs.length})` },
                  { id: 'unread', label: `New (${unreadCount})` },
                  { id: 'pending', label: 'Pending' },
                  { id: 'verified', label: 'Verified' },
                  { id: 'rejected', label: 'Rejected' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    statusFilter === t.id
                      ? 'bg-[#1c1c1a] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[580px] overflow-y-auto divide-y divide-slate-100">
            {loadingProofs ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Loading bank transfer proofs...
              </div>
            ) : filteredProofs.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No bank transfer submissions found yet.
              </div>
            ) : (
              filteredProofs.map((p) => {
                const active = selectedProof?.transferId === p.transferId;
                return (
                  <button
                    key={p.transferId}
                    type="button"
                    onClick={() => void handleOpenProof(p)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      active ? 'bg-[#f4f7ee] border-l-4 border-l-[#6B8E3D]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {!p.seenByOwner && (
                          <span
                            className="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0 animate-pulse"
                            title="New unread transfer proof"
                          />
                        )}
                        <span className="text-xs font-bold text-slate-900 font-mono truncate">
                          Order #{p.orderNo}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                            p.status === 'verified'
                              ? 'bg-emerald-100 text-emerald-700'
                              : p.status === 'rejected'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-slate-900 font-mono shrink-0">
                        {formatCurrency(currency, p.amount)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span className="truncate font-medium">{p.customerName}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {p.attachmentUrl ? '📎 File attached' : 'No file'}
                      </span>
                    </div>
                    {p.note && (
                      <div className="mt-1 text-[11px] text-slate-500 truncate italic">
                        “{p.note}”
                      </div>
                    )}
                    <div className="mt-1 text-[10px] text-slate-400">
                      {formatDateTime(p.submittedAt)}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail Panel */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs min-h-[380px]">
          {!selectedProof ? (
            <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
              <Landmark className="w-10 h-10 opacity-30" />
              <div className="text-xs font-semibold text-slate-600">
                Select a bank transfer submission on the left
              </div>
              <div className="text-[11px] max-w-xs">
                Inspect the customer screenshot, payment note, and matching website/CMS Order Number before verifying.
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Top Row */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900 font-mono">
                      Order #{selectedProof.orderNo}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleCopy(selectedProof.orderNo, 'ord')}
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                      title="Copy Order Number"
                    >
                      {copiedId === 'ord' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        selectedProof.status === 'verified'
                          ? 'bg-emerald-100 text-emerald-700'
                          : selectedProof.status === 'rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {selectedProof.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                    CMS Order ID: {selectedProof.orderId} · Submitted {formatDateTime(selectedProof.submittedAt)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Order Amount</div>
                  <div className="text-xl font-extrabold text-[#3f5522] font-mono">
                    {formatCurrency(currency, selectedProof.amount)}
                  </div>
                </div>
              </div>

              {/* Customer & Bank Info Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Customer Info</div>
                  <div className="font-bold text-slate-900">{selectedProof.customerName}</div>
                  {selectedProof.customerPhone && (
                    <div className="flex items-center gap-1.5 text-slate-600 font-mono">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{selectedProof.customerPhone}</span>
                    </div>
                  )}
                  {selectedProof.customerEmail && (
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span className="truncate">{selectedProof.customerEmail}</span>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Transfer To Account</div>
                  <div className="font-bold text-slate-900">
                    {selectedProof.bankName || 'Bank Transfer'}
                  </div>
                  {selectedProof.accountTitle && (
                    <div className="text-slate-600">{selectedProof.accountTitle}</div>
                  )}
                  {selectedProof.accountNumber && (
                    <div className="font-mono font-semibold text-slate-800">
                      {selectedProof.accountNumber}
                    </div>
                  )}
                  {selectedProof.iban && (
                    <div className="font-mono text-[11px] text-slate-500">{selectedProof.iban}</div>
                  )}
                </div>
              </div>

              {/* Customer Payment Note */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                <div className="text-[10px] font-bold uppercase text-amber-800 mb-1">
                  Customer Payment Note / Reference
                </div>
                <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {selectedProof.note || 'No note provided by customer.'}
                </div>
              </div>

              {/* Payment Screenshot / File Attachment */}
              <div className="space-y-2">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Uploaded Payment Screenshot / Receipt
                </div>
                {!selectedProof.attachmentUrl ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-400">
                    Customer did not attach a screenshot or receipt file.
                  </div>
                ) : selectedProof.attachmentUrl.startsWith('data:image/') ||
                  selectedProof.attachmentType.startsWith('image/') ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <img
                      src={selectedProof.attachmentUrl}
                      alt={`Payment slip for Order #${selectedProof.orderNo}`}
                      onClick={() => setLightboxUrl(selectedProof.attachmentUrl)}
                      className="max-h-80 w-auto mx-auto rounded-lg object-contain cursor-zoom-in border border-slate-200 bg-white"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 truncate">
                        {selectedProof.attachmentName || 'payment-screenshot.jpg'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(selectedProof.attachmentUrl)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Full
                        </button>
                        <a
                          href={selectedProof.attachmentUrl}
                          download={selectedProof.attachmentName || `order-${selectedProof.orderNo}-slip.jpg`}
                          className="px-3 py-1.5 rounded-lg bg-[#1c1c1a] text-white font-semibold inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </a>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-6 h-6 text-[#6B8E3D] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 truncate">
                          {selectedProof.attachmentName || 'payment-receipt.pdf'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Attached document receipt
                        </div>
                      </div>
                    </div>
                    <a
                      href={selectedProof.attachmentUrl}
                      download={selectedProof.attachmentName || `order-${selectedProof.orderNo}-receipt.pdf`}
                      className="px-3.5 py-2 rounded-xl bg-[#1c1c1a] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleUpdateStatus(selectedProof, 'verified')}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verify Payment
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdateStatus(selectedProof, 'rejected')}
                    className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                  {selectedProof.status !== 'pending' && (
                    <button
                      type="button"
                      onClick={() => void handleUpdateStatus(selectedProof, 'pending')}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Set Pending
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedProof.transferId)}
                  className="px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Payment screenshot full view"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[90vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Delete this payment proof?</h3>
            <p className="text-xs text-slate-600">
              This will remove the uploaded screenshot and note permanently from the Bank Transfer page.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
