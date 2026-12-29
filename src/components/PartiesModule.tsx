import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  Clock,
  Contact,
  Edit2,
  Eye,
  FolderOpen,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { BusinessProfile, PartyGroup, PartyRecord } from '../types';
import {
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  matchesFirmFilter,
  todayStr,
  uid,
} from '../data/store';
import {
  getAutoSaveGoogleContactsPref,
  PartyFormModal,
  setAutoSaveGoogleContactsPref,
} from './PartyFormModal';
import { getBizAppSettings } from './SettingsModule';
import {
  buildWhatsAppChatUrl,
  fetchWaStatus,
  normalizePhoneForWhatsApp,
  sendWaTextViaBackend,
} from '../utils/whatsapp';
import {
  bulkSavePartiesToGoogleContacts,
  savePartyToGoogleContacts,
} from '../services/googleWorkspaceService';
import {
  GoogleWorkspaceConnectButton,
  useGoogleWorkspaceAuth,
  WorkspaceConfirmModal,
} from './GoogleWorkspaceUI';

interface PartiesModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

type PartiesTab = 'name' | 'group';
type PartyFilter = 'all' | 'customer' | 'supplier';

export const PartiesModule: React.FC<PartiesModuleProps> = ({ biz, onUpdateBiz }) => {
  const groups = biz.partyGroups || [];
  const firms = useMemo(() => getBizFirms(biz), [biz]);

  const [mainTab, setMainTab] = useState<PartiesTab>('name');

  // Name tab state
  const [searchQuery, setSearchQuery] = useState('');
  const [firmFilter, setFirmFilter] = useState<string>('all');
  const [filterType, setFilterType] = useState<PartyFilter>('all');
  const [sortBy, setSortBy] = useState<'name' | 'balance'>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedPartyId, setSelectedPartyId] = useState<string>(biz.parties[0]?.id || '');
  const [txSearch, setTxSearch] = useState('');
  const [reminderParty, setReminderParty] = useState<PartyRecord | null>(null);
  const [reminderPhone, setReminderPhone] = useState('');
  const [reminderMsg, setReminderMsg] = useState('');
  const [reminderCopied, setReminderCopied] = useState(false);
  const [reminderSendingDirect, setReminderSendingDirect] = useState(false);
  const [reminderDirectNotice, setReminderDirectNotice] = useState('');
  const [reminderDirectError, setReminderDirectError] = useState('');
  const [waConnectedLive, setWaConnectedLive] = useState(false);
  const appSettings = useMemo(() => getBizAppSettings(biz), [biz]);

  // Group tab state
  const [groupSearch, setGroupSearch] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  // Add / Edit Party Modal
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<PartyRecord | null>(null);

  // Add / Edit Group Modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupForm, setGroupForm] = useState({ name: '', description: '' });

  // Receive / Pay Modal
  const [payModalParty, setPayModalParty] = useState<PartyRecord | null>(null);
  const [payAction, setPayAction] = useState<'Received' | 'Paid'>('Received');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payNote, setPayNote] = useState('Cash');

  // Google Contacts Sync state
  const workspaceAuth = useGoogleWorkspaceAuth();
  const [gcConfirmBulkOpen, setGcConfirmBulkOpen] = useState(false);
  const [gcBusy, setGcBusy] = useState(false);
  const [gcSingleBusyId, setGcSingleBusyId] = useState<string | null>(null);
  const [gcProgress, setGcProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [gcNotice, setGcNotice] = useState('');
  const [gcError, setGcError] = useState('');
  const [gcAutoSave, setGcAutoSave] = useState<boolean>(() => getAutoSaveGoogleContactsPref());

  const handleSaveSingleToGoogleContacts = async (party: PartyRecord) => {
    if (!workspaceAuth.accessToken) {
      setGcError('Please click "Connect Google" first to save contacts.');
      return;
    }
    setGcSingleBusyId(party.id);
    setGcError('');
    setGcNotice('');
    try {
      await savePartyToGoogleContacts(workspaceAuth.accessToken, party, biz.name);
      setGcNotice(`Saved "${party.name}" to Google Contacts.`);
    } catch (err) {
      setGcError(err instanceof Error ? err.message : 'Failed to save contact to Google.');
    } finally {
      setGcSingleBusyId(null);
    }
  };

  const handleConfirmBulkGoogleContacts = async () => {
    if (!workspaceAuth.accessToken) {
      setGcConfirmBulkOpen(false);
      setGcError('Please reconnect your Google account.');
      return;
    }
    setGcBusy(true);
    setGcError('');
    setGcNotice('');
    setGcProgress({ done: 0, total: biz.parties.length, name: '' });
    try {
      const result = await bulkSavePartiesToGoogleContacts(
        workspaceAuth.accessToken,
        biz.parties,
        { businessName: biz.name, skipDuplicates: true },
        (done, total, currentName) => {
          setGcProgress({ done, total, name: currentName });
        }
      );
      const summary = `Google Contacts sync complete: ${result.created} saved, ${result.skipped} skipped (duplicates/blank)${
        result.failed.length > 0 ? `, ${result.failed.length} failed` : ''
      }.`;
      setGcNotice(summary);
      if (result.failed.length > 0) {
        setGcError(`Some contacts failed: ${result.failed.slice(0, 3).map((f) => `${f.name} (${f.error})`).join(', ')}`);
      }
      setGcConfirmBulkOpen(false);
    } catch (err) {
      setGcError(err instanceof Error ? err.message : 'Bulk Google Contacts sync failed.');
      setGcConfirmBulkOpen(false);
    } finally {
      setGcBusy(false);
      setGcProgress(null);
    }
  };

  const getGroupName = (groupId?: string) => {
    if (!groupId) return 'No Group';
    return groups.find((g) => g.id === groupId)?.name || 'No Group';
  };

  // Filtered & sorted parties
  const filteredParties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = biz.parties.filter((p) => {
      if (!matchesFirmFilter(p, firmFilter, firms)) return false;
      if (filterType === 'customer' && p.type === 'supplier') return false;
      if (filterType === 'supplier' && p.type === 'customer') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        (p.contactPerson || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      }
      return sortAsc ? a.balance - b.balance : b.balance - a.balance;
    });
  }, [biz.parties, firmFilter, firms, searchQuery, filterType, sortBy, sortAsc]);

  const activeParty = biz.parties.find((p) => p.id === selectedPartyId) || null;

  // Party Transaction History
  const partyTransactions = useMemo(() => {
    if (!activeParty) return [];
    const entries: {
      id: string;
      type: string;
      invNo: string;
      date: string;
      payMode: string;
      total: number;
      delta: number;
      status: string;
    }[] = [];

    for (const inv of biz.invoices) {
      if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (inv.status === 'Cancelled') continue;
      if (inv.partyId === activeParty.id || inv.partyName.toLowerCase() === activeParty.name.toLowerCase()) {
        const linkedSum = (inv.linkedAdjustments || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
        const paidAmt = inv.paidAmount ?? (inv.payMode === 'cash' ? inv.grandTotal : 0);
        const directPaid = Math.max(0, paidAmt - linkedSum);
        const ledgerDue = Math.max(0, inv.grandTotal - directPaid);
        const delta =
          ledgerDue > 0.005
            ? inv.type === 'sale'
              ? activeParty.type === 'supplier'
                ? -ledgerDue
                : ledgerDue
              : activeParty.type === 'supplier'
                ? ledgerDue
                : -ledgerDue
            : 0;
        const statusText =
          inv.status === 'Paid' || inv.grandTotal - paidAmt <= 0.01
            ? linkedSum > 0.01
              ? 'Settled (Linked)'
              : 'Paid'
            : paidAmt > 0.01
              ? 'Partial'
              : 'Unpaid';
        entries.push({
          id: inv.id,
          type: inv.type === 'sale' ? 'Sale' : 'Purchase',
          invNo: inv.invNo,
          date: inv.date,
          payMode: linkedSum > 0.01 ? 'Credit / Linked' : inv.payMode === 'credit' ? 'Credit' : 'Cash',
          total: inv.grandTotal,
          delta,
          status: statusText,
        });
      }
    }

    for (const sd of biz.salesDocs || []) {
      if (!matchesFirmFilter(sd, firmFilter, firms)) continue;
      if (sd.status === 'Cancelled') continue;
      if (sd.docType !== 'sale_return' && sd.docType !== 'purchase_return') continue;
      if (sd.partyId === activeParty.id || sd.partyName.toLowerCase() === activeParty.name.toLowerCase()) {
        const linkedSum = (sd.linkedAdjustments || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
        const isCredit = sd.payMode === 'credit' || linkedSum > 0.01;
        const delta = isCredit
          ? sd.docType === 'sale_return'
            ? activeParty.type === 'supplier'
              ? sd.grandTotal
              : -sd.grandTotal
            : activeParty.type === 'supplier'
              ? -sd.grandTotal
              : sd.grandTotal
          : 0;
        entries.push({
          id: sd.id,
          type: sd.docType === 'sale_return' ? 'Sale Return' : 'Purchase Return',
          invNo: sd.docNo,
          date: sd.date,
          payMode: linkedSum > 0.01 ? 'Linked' : sd.payMode === 'credit' ? 'Credit' : 'Cash',
          total: sd.grandTotal,
          delta,
          status: sd.status || 'Open',
        });
      }
    }

    for (const pay of biz.payments) {
      if (!matchesFirmFilter(pay, firmFilter, firms)) continue;
      if (pay.partyId === activeParty.id || pay.partyName.toLowerCase() === activeParty.name.toLowerCase()) {
        const payDelta =
          activeParty.type === 'both' && pay.type === 'Paid' ? pay.amount : -pay.amount;
        entries.push({
          id: pay.id,
          type: pay.type === 'Received' ? 'Payment In' : 'Payment Out',
          invNo: pay.receiptNo || 'PAY-' + pay.id.slice(-4).toUpperCase(),
          date: pay.date,
          payMode: pay.note || pay.payMode || 'Cash',
          total: pay.amount,
          delta: payDelta,
          status: pay.linkedTxns && pay.linkedTxns.length > 0 ? `Linked (${pay.linkedTxns.length})` : 'Completed',
        });
      }
    }

    entries.sort((a, b) => a.date.localeCompare(b.date));

    let running = 0;
    const withRunning = entries.map((e, idx) => {
      running += e.delta;
      return { ...e, index: idx + 1, runningBalance: running };
    });

    const q = txSearch.trim().toLowerCase();
    const reversed = [...withRunning].reverse();
    if (!q) return reversed;
    return reversed.filter(
      (r) =>
        r.invNo.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        r.payMode.toLowerCase().includes(q) ||
        r.date.includes(q)
    );
  }, [activeParty, biz.invoices, biz.salesDocs, biz.payments, txSearch, firmFilter, firms]);

  // --- PARTY MODAL HANDLERS ---
  const openAddParty = () => {
    setEditingParty(null);
    setPartyModalOpen(true);
  };

  const openEditParty = (p: PartyRecord) => {
    setEditingParty(p);
    setPartyModalOpen(true);
  };

  const deleteParty = (id: string) => {
    if (!window.confirm('Kya aap yeh party delete karna chahte hain?')) return;
    onUpdateBiz((b) => ({ ...b, parties: b.parties.filter((p) => p.id !== id) }));
    if (selectedPartyId === id) setSelectedPartyId('');
  };

  // --- PAYMENT HANDLER ---
  const openPayModal = (p: PartyRecord) => {
    setPayModalParty(p);
    setPayAction(p.type === 'supplier' ? 'Paid' : 'Received');
    setPayAmount(0);
    setPayNote('Cash');
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalParty || payAmount <= 0) return;
    const defaultFirm = getDefaultFirm(biz);
    onUpdateBiz((b) => ({
      ...b,
      parties: b.parties.map((p) => {
        if (p.id !== payModalParty.id) return p;
        const nextBalance =
          p.type === 'both' && payAction === 'Paid' ? p.balance + payAmount : p.balance - payAmount;
        return { ...p, balance: nextBalance };
      }),
      payments: [
        ...b.payments,
        {
          id: uid(),
          date: todayStr(),
          partyId: payModalParty.id,
          partyName: payModalParty.name,
          type: payAction,
          amount: payAmount,
          note: payNote.trim() || 'Cash',
          firmId: payModalParty.firmId || defaultFirm.id,
          firmName: payModalParty.firmName || defaultFirm.name,
        },
      ],
    }));
    setPayModalParty(null);
    setPayAmount(0);
  };

  // --- GROUP HANDLERS ---
  const openAddGroup = () => {
    setEditingGroupId(null);
    setGroupForm({ name: '', description: '' });
    setGroupModalOpen(true);
  };

  const openEditGroup = (g: PartyGroup) => {
    setEditingGroupId(g.id);
    setGroupForm({ name: g.name, description: g.description });
    setGroupModalOpen(true);
  };

  const handleSaveGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupForm.name.trim()) return;
    const rec: PartyGroup = {
      id: editingGroupId || uid(),
      name: groupForm.name.trim(),
      description: groupForm.description.trim(),
    };
    onUpdateBiz((b) => {
      const prevGroups = b.partyGroups || [];
      return {
        ...b,
        partyGroups: editingGroupId
          ? prevGroups.map((g) => (g.id === rec.id ? rec : g))
          : [...prevGroups, rec],
      };
    });
    setSelectedGroupId(rec.id);
    setGroupModalOpen(false);
  };

  const deleteGroup = (id: string) => {
    if (!window.confirm('Delete this party group? Parties will stay under No Group.')) return;
    onUpdateBiz((b) => ({
      ...b,
      partyGroups: (b.partyGroups || []).filter((g) => g.id !== id),
      parties: b.parties.map((p) => (p.groupId === id ? { ...p, groupId: '' } : p)),
    }));
    if (selectedGroupId === id) setSelectedGroupId(null);
  };

  const filteredGroups = groups.filter((g) =>
    g.name.toLowerCase().includes(groupSearch.trim().toLowerCase())
  );

  const selectedGroupParties = useMemo(() => {
    if (!selectedGroupId) return [];
    if (selectedGroupId === '__nogroup__') {
      return biz.parties.filter((p) => !p.groupId);
    }
    return biz.parties.filter((p) => p.groupId === selectedGroupId);
  }, [selectedGroupId, biz.parties]);

  const toggleSort = (col: 'name' | 'balance') => {
    if (sortBy === col) setSortAsc((v) => !v);
    else {
      setSortBy(col);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-3">
      {/* Google Contacts Sync Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
            <Contact className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900">Google Contacts Sync</div>
            <div className="text-[11px] text-slate-500">
              Save individual parties or all {biz.parties.length} party records directly to your Google Contacts.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GoogleWorkspaceConnectButton
            compact
            label="Connect Google Contacts"
            onError={(msg) => setGcError(msg)}
          />
          {workspaceAuth.connected && (
            <>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer select-none px-2">
                <input
                  type="checkbox"
                  checked={gcAutoSave}
                  onChange={(e) => {
                    setGcAutoSave(e.target.checked);
                    setAutoSaveGoogleContactsPref(e.target.checked);
                  }}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Auto-save new customers</span>
              </label>
              <button
                type="button"
                disabled={gcBusy || biz.parties.length === 0}
                onClick={() => setGcConfirmBulkOpen(true)}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Contact className="w-3.5 h-3.5" />
                {gcBusy ? 'Syncing...' : `Save All Parties (${biz.parties.length})`}
              </button>
            </>
          )}
        </div>
      </div>

      {gcProgress && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 text-xs text-blue-800 space-y-1.5">
          <div className="flex items-center justify-between font-semibold">
            <span>
              Syncing {gcProgress.done} / {gcProgress.total}
              {gcProgress.name ? ` · ${gcProgress.name}` : ''}
            </span>
            <span className="font-mono-num">
              {gcProgress.total > 0 ? Math.round((gcProgress.done / gcProgress.total) * 100) : 0}%
            </span>
          </div>
          <div className="w-full h-1.5 bg-blue-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all"
              style={{
                width: `${gcProgress.total > 0 ? (gcProgress.done / gcProgress.total) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      )}

      {gcNotice && (
        <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
          <span>{gcNotice}</span>
          <button
            type="button"
            onClick={() => setGcNotice('')}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {gcError && (
        <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center justify-between gap-2">
          <span>{gcError}</span>
          <button
            type="button"
            onClick={() => setGcError('')}
            className="text-rose-700 hover:text-rose-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top 2 Sub-Tabs: NAME | GROUP */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 overflow-hidden">
        {(
          [
            { id: 'name', label: 'NAME' },
            { id: 'group', label: 'GROUP' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMainTab(tab.id)}
            className={`py-3 text-xs font-bold tracking-wider border-b-2 transition-colors cursor-pointer ${
              mainTab === tab.id
                ? 'text-slate-900 border-slate-900 bg-slate-50/50'
                : 'text-slate-400 border-transparent hover:text-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: NAME (Party Directory + Transaction History) */}
      {mainTab === 'name' && (
        <div className="grid grid-cols-1 lg:grid-cols-[345px_1fr] gap-3.5 items-stretch min-h-[560px]">
          {/* Left Panel: Party Directory */}
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Party Directory</h3>
              <button
                type="button"
                onClick={openAddParty}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Party
              </button>
            </div>

            <div className="p-2.5 border-b border-slate-100 space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search parties..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <select
                  value={firmFilter}
                  onChange={(e) => setFirmFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 max-w-[125px] cursor-pointer focus:outline-none focus:border-indigo-500"
                  title="Filter by Firm"
                >
                  <option value="all">All Firms</option>
                  {firms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Easy 3-Button Filter Bar */}
              <div className="grid grid-cols-3 bg-slate-100 p-0.5 rounded-lg gap-0.5">
                <button
                  type="button"
                  onClick={() => setFilterType('all')}
                  className={`py-1.5 text-[11px] font-semibold rounded-md cursor-pointer ${
                    filterType === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('customer')}
                  className={`py-1 text-[10px] leading-tight font-semibold rounded-md cursor-pointer ${
                    filterType === 'customer'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  To Receive
                  <span className="block text-[9px] text-slate-400 font-normal">Customer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('supplier')}
                  className={`py-1 text-[10px] leading-tight font-semibold rounded-md cursor-pointer ${
                    filterType === 'supplier'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  To Pay
                  <span className="block text-[9px] text-slate-400 font-normal">Supplier</span>
                </button>
              </div>
            </div>

            {/* Sort Header */}
            <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              <button
                type="button"
                onClick={() => toggleSort('name')}
                className="flex items-center gap-1 hover:text-slate-800 cursor-pointer"
              >
                <span>PARTY</span>
                <ArrowUpDown className="w-3 h-3" />
                <span className="text-indigo-600 lowercase">{sortBy === 'name' ? (sortAsc ? 'a-z' : 'z-a') : ''}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleSort('balance')}
                className="flex items-center gap-1 hover:text-slate-800 cursor-pointer"
              >
                <span>BALANCE</span>
                <ArrowUpDown className="w-3 h-3" />
              </button>
            </div>

            {/* Parties List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[460px]">
              {filteredParties.length === 0 ? (
                <div className="py-14 px-4 text-center text-xs text-slate-400">
                  <Users className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                  <p>No parties found.</p>
                </div>
              ) : (
                filteredParties.map((party) => {
                  const isSelected = activeParty?.id === party.id;
                  return (
                    <div
                      key={party.id}
                      onClick={() => setSelectedPartyId(party.id)}
                      className={`px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{party.name}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {party.gstType || 'Unregistered'}
                          {party.phone ? ` · ${party.phone}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-bold font-mono-num ${
                            party.balance > 0
                              ? party.type === 'supplier'
                                ? 'text-red-600'
                                : 'text-emerald-600'
                              : party.balance < 0
                                ? party.type === 'supplier'
                                  ? 'text-emerald-600'
                                  : 'text-red-600'
                                : 'text-slate-600'
                          }`}
                        >
                          {formatCurrency(biz.currency, Math.abs(party.balance))}
                        </span>
                        <Eye className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: Transaction History */}
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Clock className="w-4 h-4 text-slate-500" />
                <span>Transaction History</span>
              </div>
              <div className="relative w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search transactions..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {!activeParty ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400">
                <Users className="w-10 h-10 mb-2 text-slate-300" />
                <p className="text-xs font-medium text-slate-500">
                  Select a party to view their transaction history
                </p>
              </div>
            ) : (
              <>
                {/* Selected Party Summary & Quick Actions */}
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{activeParty.name}</h3>
                      <span className="text-[11px] text-slate-500 capitalize">
                        · {activeParty.type === 'both' ? 'Customer & Supplier' : activeParty.type}
                      </span>
                      {(activeParty.paymentReminders || appSettings.general.paymentReminderEnabled) && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                          Reminder: {activeParty.paymentReminderDays || appSettings.general.paymentReminderDays || 7}d
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {activeParty.phone || 'No phone'}
                      {activeParty.groupId ? ` · ${getGroupName(activeParty.groupId)}` : ''}
                      {activeParty.billingAddress ? ` · ${activeParty.billingAddress}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-right mr-2">
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">
                        Current Balance
                      </div>
                      <div
                        className={`text-sm font-bold font-mono-num ${
                          activeParty.balance > 0
                            ? activeParty.type === 'supplier'
                              ? 'text-red-600'
                              : 'text-emerald-700'
                            : 'text-slate-800'
                        }`}
                      >
                        {formatCurrency(biz.currency, activeParty.balance)}
                      </div>
                    </div>

                    {activeParty.balance > 0 && activeParty.type !== 'supplier' && (
                      <button
                        type="button"
                        onClick={() => {
                          const days =
                            activeParty.paymentReminderDays ||
                            appSettings.general.paymentReminderDays ||
                            7;
                          const tpl =
                            appSettings.general.paymentReminderTemplate ||
                            'Dear {{customerName}}, your payment of {{amount}} is pending since {{days}} days. Kindly clear your balance. Thank you — {{businessName}}';
                          const filled = tpl
                            .replace(/\{\{customerName\}\}/g, activeParty.name)
                            .replace(
                              /\{\{amount\}\}/g,
                              formatCurrency(biz.currency, activeParty.balance)
                            )
                            .replace(/\{\{days\}\}/g, String(days))
                            .replace(/\{\{businessName\}\}/g, biz.name);
                          setReminderPhone(activeParty.phone || '');
                          setReminderMsg(filled);
                          setReminderCopied(false);
                          setReminderParty(activeParty);
                        }}
                        className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> Send Reminder
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openPayModal(activeParty)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      {activeParty.type === 'supplier' ? (
                        <>
                          <ArrowUpRight className="w-3.5 h-3.5" /> Pay
                        </>
                      ) : (
                        <>
                          <ArrowDownLeft className="w-3.5 h-3.5" /> Receive / Pay
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={gcSingleBusyId === activeParty.id}
                      onClick={() => void handleSaveSingleToGoogleContacts(activeParty)}
                      className="px-3 py-1.5 border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      title={
                        workspaceAuth.connected
                          ? 'Save this party to Google Contacts'
                          : 'Connect Google first to save this party'
                      }
                    >
                      <Contact className="w-3.5 h-3.5" />
                      {gcSingleBusyId === activeParty.id ? 'Saving...' : 'Save Contact'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditParty(activeParty)}
                      className="px-3 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteParty(activeParty.id)}
                      className="p-1.5 border border-red-200 bg-white hover:bg-red-50 text-red-600 rounded-lg cursor-pointer"
                      title="Delete Party"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Transactions Table matching screenshot columns */}
                <div className="flex-1 overflow-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-3 text-left font-semibold">#</th>
                        <th className="py-2.5 px-3 text-left font-semibold">Type</th>
                        <th className="py-2.5 px-3 text-left font-semibold">Invoice No.</th>
                        <th className="py-2.5 px-3 text-left font-semibold">Date</th>
                        <th className="py-2.5 px-3 text-left font-semibold">Payment Mode</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Total</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Balance</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {partyTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-slate-400">
                            No transactions recorded for this party yet.
                          </td>
                        </tr>
                      ) : (
                        partyTransactions.map((tx) => (
                          <tr key={tx.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono-num text-slate-500">{tx.index}</td>
                            <td className="py-2.5 px-3 font-semibold text-slate-800">{tx.type}</td>
                            <td className="py-2.5 px-3 font-mono-num font-semibold text-indigo-700">
                              {tx.invNo}
                            </td>
                            <td className="py-2.5 px-3 font-mono-num text-slate-600">{tx.date}</td>
                            <td className="py-2.5 px-3 text-slate-600">{tx.payMode}</td>
                            <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                              {formatCurrency(biz.currency, tx.total)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                              {formatCurrency(biz.currency, tx.runningBalance)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold">
                              <span
                                className={
                                  tx.status === 'Unpaid'
                                    ? 'text-rose-600'
                                    : tx.status === 'Partial'
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                }
                              >
                                {tx.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GROUP */}
      {mainTab === 'group' && (
        <div className="grid grid-cols-1 lg:grid-cols-[345px_1fr] gap-3.5 items-stretch min-h-[560px]">
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <FolderOpen className="w-4 h-4 text-indigo-600" />
                <span>Party Groups</span>
              </div>
              <button
                type="button"
                onClick={openAddGroup}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Group
              </button>
            </div>

            <div className="p-2.5 border-b border-slate-100">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  placeholder="Search groups..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              <div
                onClick={() => setSelectedGroupId('__nogroup__')}
                className={`px-3 py-2.5 flex items-center justify-between cursor-pointer ${
                  selectedGroupId === '__nogroup__' ? 'bg-indigo-50' : 'hover:bg-slate-50'
                }`}
              >
                <span className="text-xs font-semibold text-slate-600">No Group</span>
                <span className="text-xs font-mono-num text-slate-500">
                  {biz.parties.filter((p) => !p.groupId).length}
                </span>
              </div>

              {filteredGroups.map((grp) => (
                <div
                  key={grp.id}
                  onClick={() => setSelectedGroupId(grp.id)}
                  className={`px-3 py-2.5 flex items-center justify-between cursor-pointer ${
                    selectedGroupId === grp.id ? 'bg-indigo-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">{grp.name}</div>
                    {grp.description && (
                      <div className="text-[11px] text-slate-400 truncate">{grp.description}</div>
                    )}
                  </div>
                  <span className="text-xs font-mono-num font-semibold text-slate-600">
                    {biz.parties.filter((p) => p.groupId === grp.id).length}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            {!selectedGroupId ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400">
                <FolderOpen className="w-10 h-10 mb-2 text-slate-300" />
                <p className="text-xs font-medium text-slate-500">
                  Select a party group from the left panel to view its parties
                </p>
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {selectedGroupId === '__nogroup__'
                        ? 'No Group'
                        : getGroupName(selectedGroupId)}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono-num">
                      {selectedGroupParties.length} party(s)
                    </p>
                  </div>
                  {selectedGroupId !== '__nogroup__' && (
                    <div className="flex items-center gap-2">
                      {(() => {
                        const grpObj = groups.find((g) => g.id === selectedGroupId);
                        if (!grpObj) return null;
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditGroup(grpObj)}
                              className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-50 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteGroup(grpObj.id)}
                              className="p-1.5 border border-red-200 hover:bg-red-50 text-red-600 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-4 text-left font-semibold">Party Name</th>
                        <th className="py-2.5 px-4 text-left font-semibold">Phone</th>
                        <th className="py-2.5 px-4 text-left font-semibold">Type</th>
                        <th className="py-2.5 px-4 text-right font-semibold">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedGroupParties.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-12 text-center text-slate-400">
                            No parties assigned to this group.
                          </td>
                        </tr>
                      ) : (
                        selectedGroupParties.map((p) => (
                          <tr
                            key={p.id}
                            onClick={() => {
                              setSelectedPartyId(p.id);
                              setMainTab('name');
                            }}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-2.5 px-4 font-bold text-slate-800">{p.name}</td>
                            <td className="py-2.5 px-4 font-mono-num text-slate-600">
                              {p.phone || '—'}
                            </td>
                            <td className="py-2.5 px-4 capitalize text-slate-600">{p.type}</td>
                            <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">
                              {formatCurrency(biz.currency, p.balance)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {partyModalOpen && (
        <PartyFormModal
          biz={biz}
          editingParty={editingParty}
          onClose={() => setPartyModalOpen(false)}
          onUpdateBiz={onUpdateBiz}
          onSaved={(id, googleContactNotice) => {
            setSelectedPartyId(id);
            if (googleContactNotice) setGcNotice(googleContactNotice);
          }}
        />
      )}

      {/* ADD / EDIT GROUP MODAL */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveGroup}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingGroupId ? 'Edit Group' : 'Add Party Group'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Group Name *
                </label>
                <input
                  type="text"
                  required
                  value={groupForm.name}
                  onChange={(e) => setGroupForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Wholesale Customers"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={groupForm.description}
                  onChange={(e) => setGroupForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Save Group
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RECEIVE / PAY MODAL */}
      {payModalParty && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmPayment}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Payment: {payModalParty.name}
              </h3>
              <button
                type="button"
                onClick={() => setPayModalParty(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-500">
                Current Balance:{' '}
                <strong className="font-mono-num text-slate-900">
                  {formatCurrency(biz.currency, payModalParty.balance)}
                </strong>
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayAction('Received')}
                  className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    payAction === 'Received'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Payment In (Receive)
                </button>
                <button
                  type="button"
                  onClick={() => setPayAction('Paid')}
                  className={`py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    payAction === 'Paid'
                      ? 'bg-blue-50 border-blue-500 text-blue-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Payment Out (Pay)
                </button>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Amount *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Payment Mode / Note
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayModalParty(null)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg cursor-pointer"
              >
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PAYMENT REMINDER MODAL */}
      {reminderParty && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onMouseEnter={() => {
            fetchWaStatus(biz.id).then((st) => {
              if (st) setWaConnectedLive(st.status === 'connected');
            });
          }}
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Payment Reminder — {reminderParty.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReminderParty(null);
                  setReminderDirectNotice('');
                  setReminderDirectError('');
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  Customer WhatsApp / Phone Number
                </label>
                <input
                  type="text"
                  value={reminderPhone}
                  onChange={(e) => setReminderPhone(e.target.value)}
                  placeholder="e.g. 03001234567 or +923001234567"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
                {reminderPhone.trim() && (
                  <div className="mt-1 text-[11px] text-slate-500 font-mono-num">
                    WhatsApp Format: +{normalizePhoneForWhatsApp(reminderPhone, biz.country) || 'invalid'}
                  </div>
                )}
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Reminder Message</label>
                <textarea
                  rows={4}
                  value={reminderMsg}
                  onChange={(e) => setReminderMsg(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              {reminderCopied && (
                <div className="text-emerald-700 font-semibold">
                  Reminder message copied to clipboard!
                </div>
              )}
              {reminderDirectNotice && (
                <div className="text-emerald-700 font-semibold">{reminderDirectNotice}</div>
              )}
              {reminderDirectError && (
                <div className="text-rose-600 font-semibold">{reminderDirectError}</div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(reminderMsg);
                  setReminderCopied(true);
                }}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white hover:bg-slate-100 cursor-pointer"
              >
                Copy Message
              </button>
              <a
                href={buildWhatsAppChatUrl(reminderPhone, reminderMsg, biz.country, true)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setReminderParty(null)}
                className="px-3.5 py-1.5 text-xs font-semibold border border-emerald-600 text-emerald-700 bg-white hover:bg-emerald-50 rounded-lg inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Open WhatsApp
              </a>
              {(waConnectedLive || biz.whatsappSession?.connected) && (
                <button
                  type="button"
                  disabled={reminderSendingDirect}
                  onClick={async () => {
                    setReminderSendingDirect(true);
                    setReminderDirectNotice('');
                    setReminderDirectError('');
                    const res = await sendWaTextViaBackend({
                      bizId: biz.id,
                      phone: reminderPhone,
                      country: biz.country,
                      text: reminderMsg,
                    });
                    setReminderSendingDirect(false);
                    if (res.ok) {
                      setReminderDirectNotice('Sent directly via connected WhatsApp!');
                      setTimeout(() => {
                        setReminderParty(null);
                        setReminderDirectNotice('');
                        setReminderDirectError('');
                      }, 1200);
                    } else {
                      setReminderDirectError(res.error || 'Could not send directly.');
                    }
                  }}
                  className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  {reminderSendingDirect ? 'Sending...' : 'Send Direct'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <WorkspaceConfirmModal
        open={gcConfirmBulkOpen}
        title="Save All Parties to Google Contacts"
        description={`This will check your existing Google Contacts and add any new parties from "${biz.name}" to your Google account (${workspaceAuth.email || 'connected account'}).`}
        details={[
          `Total parties in software: ${biz.parties.length}`,
          'Existing contacts matching phone number or email will be skipped automatically.',
          'Includes name, phone, email, address, firm, party type, and notes.',
        ]}
        confirmLabel="Start Google Contacts Sync"
        busy={gcBusy}
        onConfirm={() => void handleConfirmBulkGoogleContacts()}
        onCancel={() => !gcBusy && setGcConfirmBulkOpen(false)}
      />
    </div>
  );
};
