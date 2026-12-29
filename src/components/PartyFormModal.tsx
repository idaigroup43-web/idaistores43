import React, { useState } from 'react';
import { Plus, Save, Trash2, X } from 'lucide-react';
import { BusinessProfile, PartyCustomField, PartyGroup, PartyRecord } from '../types';
import { getBizFirms, getDefaultFirm, todayStr, uid } from '../data/store';
import { getWorkspaceAccessToken, savePartyToGoogleContacts } from '../services/googleWorkspaceService';
import { useGoogleWorkspaceAuth } from './GoogleWorkspaceUI';

const AUTO_SAVE_GC_KEY = 'idai_auto_save_gcontacts_v1';

export function getAutoSaveGoogleContactsPref(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTO_SAVE_GC_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function setAutoSaveGoogleContactsPref(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_SAVE_GC_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

type ModalTab = 'basic' | 'address' | 'credit';

interface PartyFormState {
  name: string;
  country: string;
  state: string;
  gstType: 'Unregistered' | 'Registered';
  phonePrefix: string;
  phoneBody: string;
  email: string;
  contactPerson: string;
  type: 'customer' | 'supplier' | 'both';
  gstNumber: string;
  groupId: string;
  firmId: string;
  billingAddress: string;
  shippingAddress: string;
  sameAsBilling: boolean;
  openingAmount: number;
  balanceDirection: 'receive' | 'pay';
  asOfDate: string;
  loyaltyOpeningBalance: number;
  loyaltyAsOfDate: string;
  creditDays: number;
  creditLimitMode: 'none' | 'custom';
  creditLimit: number;
  partyDiscountBasis: 'sale' | 'mrp';
  partyDiscountPct: number;
  paymentReminders: boolean;
  paymentReminderDays: number;
  loyaltyPointsEnabled: boolean;
  additionalFields: PartyCustomField[];
  paymentTerms: string;
  notes: string;
}

const DEFAULT_STATES: Record<string, string[]> = {
  Pakistan: ['Punjab', 'Sindh', 'Khyber Pakhtunkhwa', 'Balochistan', 'Islamabad', 'Gilgit-Baltistan'],
  UAE: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman'],
  Oman: ['Muscat', 'Sohar', 'Salalah', 'Nizwa'],
  'Saudi Arabia': ['Riyadh', 'Jeddah', 'Dammam', 'Makkah'],
  Other: ['Other'],
};

function buildInitialState(
  p: PartyRecord | null,
  defaultLoyaltyEnabled: boolean,
  defaultFirmId: string
): PartyFormState {
  const today = todayStr();
  if (!p) {
    return {
      name: '',
      country: 'Pakistan',
      state: '',
      gstType: 'Unregistered',
      phonePrefix: '+92',
      phoneBody: '',
      email: '',
      contactPerson: '',
      type: 'both',
      gstNumber: '',
      groupId: '',
      firmId: defaultFirmId,
      billingAddress: '',
      shippingAddress: '',
      sameAsBilling: true,
      openingAmount: 0,
      balanceDirection: 'pay',
      asOfDate: today,
      loyaltyOpeningBalance: 0,
      loyaltyAsOfDate: today,
      creditDays: 0,
      creditLimitMode: 'none',
      creditLimit: 0,
      partyDiscountBasis: 'sale',
      partyDiscountPct: 0,
      paymentReminders: false,
      paymentReminderDays: 7,
      loyaltyPointsEnabled: defaultLoyaltyEnabled,
      additionalFields: [],
      paymentTerms: 'Cash on Delivery',
      notes: '',
    };
  }

  const knownPrefixes = ['+92', '+971', '+968', '+966', '+1', '+44'];
  const matchedPrefix = knownPrefixes.find((pre) => p.phone.startsWith(pre)) || '+92';
  const body = p.phone.startsWith(matchedPrefix)
    ? p.phone.slice(matchedPrefix.length).trim()
    : p.phone;

  return {
    name: p.name,
    country: p.country || 'Pakistan',
    state: p.state || '',
    gstType: p.gstType || 'Unregistered',
    phonePrefix: matchedPrefix,
    phoneBody: body,
    email: p.email || '',
    contactPerson: p.contactPerson || '',
    type: p.type,
    gstNumber: p.gstNumber || '',
    groupId: p.groupId || '',
    firmId: p.firmId || defaultFirmId,
    billingAddress: p.billingAddress || '',
    shippingAddress: p.shippingAddress || '',
    sameAsBilling: !p.shippingAddress || p.shippingAddress === p.billingAddress,
    openingAmount: Math.abs(p.balance),
    balanceDirection:
      p.type === 'supplier'
        ? p.balance >= 0
          ? 'pay'
          : 'receive'
        : p.balance < 0
          ? 'pay'
          : 'receive',
    asOfDate: p.asOfDate || today,
    loyaltyOpeningBalance: p.loyaltyOpeningBalance || 0,
    loyaltyAsOfDate: p.loyaltyAsOfDate || today,
    creditDays: p.creditDays || 0,
    creditLimitMode: p.creditLimitMode || (p.creditLimit && p.creditLimit > 0 ? 'custom' : 'none'),
    creditLimit: p.creditLimit || 0,
    partyDiscountBasis: p.partyDiscountBasis || 'sale',
    partyDiscountPct: p.partyDiscountPct || 0,
    paymentReminders: Boolean(p.paymentReminders),
    paymentReminderDays: p.paymentReminderDays ?? 7,
    loyaltyPointsEnabled: Boolean(p.loyaltyPointsEnabled),
    additionalFields: p.additionalFields ? p.additionalFields.map((f) => ({ ...f })) : [],
    paymentTerms: p.paymentTerms || 'Cash on Delivery',
    notes: p.notes || '',
  };
}

interface PartyFormModalProps {
  biz: BusinessProfile;
  editingParty: PartyRecord | null;
  defaultLoyaltyEnabled?: boolean;
  onClose: () => void;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaved?: (partyId: string, googleContactNotice?: string) => void;
}

export const PartyFormModal: React.FC<PartyFormModalProps> = ({
  biz,
  editingParty,
  defaultLoyaltyEnabled = false,
  onClose,
  onUpdateBiz,
  onSaved,
}) => {
  const groups = biz.partyGroups || [];
  const firms = getBizFirms(biz);
  const defaultFirm = getDefaultFirm(biz);
  const [partyModalTab, setPartyModalTab] = useState<ModalTab>('basic');
  const [partyForm, setPartyForm] = useState<PartyFormState>(() =>
    buildInitialState(editingParty, defaultLoyaltyEnabled, defaultFirm.id)
  );

  // Inline Add Group modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupForm, setGroupForm] = useState({ name: '', description: '' });

  // Auto-save new customer to Google Contacts (for WhatsApp name sync)
  const workspaceAuth = useGoogleWorkspaceAuth();
  const [autoSaveGC, setAutoSaveGC] = useState<boolean>(() => getAutoSaveGoogleContactsPref());

  const availableStates = DEFAULT_STATES[partyForm.country] || DEFAULT_STATES.Other;

  const handleSaveParty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partyForm.name.trim()) return;

    const cleanPhone = partyForm.phoneBody.trim()
      ? `${partyForm.phonePrefix}${partyForm.phoneBody.trim()}`
      : '';
    const computedOpening =
      partyForm.openingAmount > 0
        ? partyForm.balanceDirection === 'pay'
          ? partyForm.type === 'supplier'
            ? Math.abs(partyForm.openingAmount)
            : -Math.abs(partyForm.openingAmount)
          : partyForm.type === 'supplier'
            ? -Math.abs(partyForm.openingAmount)
            : Math.abs(partyForm.openingAmount)
        : 0;

    const cleanFields = partyForm.additionalFields
      .filter((f) => f.label.trim() || f.value.trim())
      .map((f) => ({ label: f.label.trim(), value: f.value.trim() }));

    const rec: PartyRecord = {
      id: editingParty ? editingParty.id : uid(),
      name: partyForm.name.trim().toUpperCase(),
      type: partyForm.type,
      phone: cleanPhone,
      balance: editingParty ? editingParty.balance : computedOpening,
      country: partyForm.country,
      state: partyForm.state,
      gstType: partyForm.gstType,
      gstNumber: partyForm.gstNumber.trim(),
      email: partyForm.email.trim(),
      contactPerson: partyForm.contactPerson.trim(),
      groupId: partyForm.groupId,
      billingAddress: partyForm.billingAddress.trim(),
      shippingAddress: partyForm.sameAsBilling
        ? partyForm.billingAddress.trim()
        : partyForm.shippingAddress.trim(),
      asOfDate: partyForm.asOfDate,
      loyaltyOpeningBalance: Number(partyForm.loyaltyOpeningBalance) || 0,
      loyaltyAsOfDate: partyForm.loyaltyAsOfDate,
      creditDays: Number(partyForm.creditDays) || 0,
      creditLimitMode: partyForm.creditLimitMode,
      creditLimit: partyForm.creditLimitMode === 'custom' ? Number(partyForm.creditLimit) || 0 : 0,
      partyDiscountBasis: partyForm.partyDiscountBasis,
      partyDiscountPct: Number(partyForm.partyDiscountPct) || 0,
      paymentReminders: partyForm.paymentReminders,
      paymentReminderDays: partyForm.paymentReminders
        ? Math.max(1, Number(partyForm.paymentReminderDays) || 7)
        : undefined,
      loyaltyPointsEnabled: partyForm.loyaltyPointsEnabled,
      additionalFields: cleanFields,
      paymentTerms: partyForm.paymentTerms,
      notes: partyForm.notes.trim(),
      firmId: partyForm.firmId || defaultFirm.id,
      firmName: firms.find((f) => f.id === partyForm.firmId)?.name || defaultFirm.name,
    };

    onUpdateBiz((b) => ({
      ...b,
      parties: editingParty
        ? b.parties.map((x) => (x.id === rec.id ? rec : x))
        : [...b.parties, rec],
    }));

    const isNewParty = !editingParty;
    const token = isNewParty && autoSaveGC ? getWorkspaceAccessToken() : null;
    if (token) {
      void savePartyToGoogleContacts(token, rec, biz.name)
        .then(() => {
          if (onSaved) {
            onSaved(
              rec.id,
              `Auto-saved "${rec.name}" to Google Contacts — same name will show on WhatsApp.`
            );
          }
        })
        .catch(() => {
          // non-blocking; party is already saved in software
        });
    }

    if (onSaved) onSaved(rec.id);
    onClose();
  };

  const handleSaveGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupForm.name.trim()) return;
    const rec: PartyGroup = {
      id: uid(),
      name: groupForm.name.trim(),
      description: groupForm.description.trim(),
    };
    onUpdateBiz((b) => ({
      ...b,
      partyGroups: [...(b.partyGroups || []), rec],
    }));
    setPartyForm((p) => ({ ...p, groupId: rec.id }));
    setGroupForm({ name: '', description: '' });
    setGroupModalOpen(false);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
        <form
          onSubmit={handleSaveParty}
          className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
        >
          <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <h3 className="text-base font-bold text-slate-900">
              {editingParty ? 'Edit Party' : 'Add Party'}
            </h3>

            <div className="flex items-center gap-2 mx-auto">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap">
                Firm / Branch:
              </span>
              <select
                value={partyForm.firmId}
                onChange={(e) => setPartyForm((p) => ({ ...p, firmId: e.target.value }))}
                className="px-3 py-1.5 text-xs font-semibold text-slate-800 border border-indigo-200 rounded-lg bg-indigo-50/40 focus:outline-none focus:border-indigo-500 cursor-pointer max-w-[220px]"
              >
                {firms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 overflow-y-auto space-y-5 flex-1">
            <div className="bg-indigo-50/70 p-1 rounded-lg grid grid-cols-3">
              {(
                [
                  { id: 'basic', label: 'Basic Info' },
                  { id: 'address', label: 'Address' },
                  { id: 'credit', label: 'Credit & Settings' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPartyModalTab(t.id)}
                  className={`py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    partyModalTab === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {partyModalTab === 'basic' && (
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Party Details</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sirf Party Name zaroori hai — baqi maloomat optional hain
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Party Name: <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={partyForm.name}
                      onChange={(e) => setPartyForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Enter party name"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Select Country
                    </label>
                    <select
                      value={partyForm.country}
                      onChange={(e) =>
                        setPartyForm((p) => ({ ...p, country: e.target.value, state: '' }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Pakistan">Pakistan</option>
                      <option value="UAE">UAE</option>
                      <option value="Oman">Oman</option>
                      <option value="Saudi Arabia">Saudi Arabia</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">State:</label>
                    <select
                      value={partyForm.state}
                      onChange={(e) => setPartyForm((p) => ({ ...p, state: e.target.value }))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Select state</option>
                      {availableStates.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      GST Type
                    </label>
                    <select
                      value={partyForm.gstType}
                      onChange={(e) =>
                        setPartyForm((p) => ({
                          ...p,
                          gstType: e.target.value as 'Unregistered' | 'Registered',
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Unregistered">Unregistered</option>
                      <option value="Registered">Registered</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={partyForm.phonePrefix}
                        onChange={(e) =>
                          setPartyForm((p) => ({ ...p, phonePrefix: e.target.value }))
                        }
                        className="w-28 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono-num"
                      >
                        <option value="+92">+92 PK</option>
                        <option value="+971">+971 AE</option>
                        <option value="+968">+968 OM</option>
                        <option value="+966">+966 SA</option>
                        <option value="+44">+44 UK</option>
                        <option value="+1">+1 US</option>
                      </select>
                      <input
                        type="text"
                        value={partyForm.phoneBody}
                        onChange={(e) =>
                          setPartyForm((p) => ({ ...p, phoneBody: e.target.value }))
                        }
                        placeholder="Enter phone number"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={partyForm.email}
                      onChange={(e) => setPartyForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="Enter email address"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Contact Person
                    </label>
                    <input
                      type="text"
                      value={partyForm.contactPerson}
                      onChange={(e) =>
                        setPartyForm((p) => ({ ...p, contactPerson: e.target.value }))
                      }
                      placeholder="Enter contact person name"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Party Type
                    </label>
                    <select
                      value={partyForm.type}
                      onChange={(e) =>
                        setPartyForm((p) => ({
                          ...p,
                          type: e.target.value as 'customer' | 'supplier' | 'both',
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="both">Both (Customer &amp; Supplier)</option>
                      <option value="customer">Customer (To Receive)</option>
                      <option value="supplier">Supplier (To Pay)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    GST / NTN Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={partyForm.gstNumber}
                    onChange={(e) => setPartyForm((p) => ({ ...p, gstNumber: e.target.value }))}
                    placeholder="Enter Number"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Group (Optional)</label>
                    <button
                      type="button"
                      onClick={() => {
                        setGroupForm({ name: '', description: '' });
                        setGroupModalOpen(true);
                      }}
                      className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Group
                    </button>
                  </div>
                  <select
                    value={partyForm.groupId}
                    onChange={(e) => setPartyForm((p) => ({ ...p, groupId: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">No Group</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {partyModalTab === 'address' && (
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <h4 className="text-sm font-bold text-slate-900">Address Details</h4>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing Address
                  </label>
                  <textarea
                    rows={3}
                    value={partyForm.billingAddress}
                    onChange={(e) =>
                      setPartyForm((p) => ({ ...p, billingAddress: e.target.value }))
                    }
                    placeholder="Shop / Street / City address..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={partyForm.sameAsBilling}
                    onChange={(e) =>
                      setPartyForm((p) => ({ ...p, sameAsBilling: e.target.checked }))
                    }
                  />
                  Shipping address is same as billing address
                </label>
                {!partyForm.sameAsBilling && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Shipping Address
                    </label>
                    <textarea
                      rows={3}
                      value={partyForm.shippingAddress}
                      onChange={(e) =>
                        setPartyForm((p) => ({ ...p, shippingAddress: e.target.value }))
                      }
                      placeholder="Delivery address..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>
            )}

            {partyModalTab === 'credit' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                <div className="border border-slate-200 rounded-xl p-5 space-y-4 bg-white">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Credit Limit &amp; Balance</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Set opening balance and credit limits
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      Opening Balance
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={Boolean(editingParty)}
                      value={partyForm.openingAmount || ''}
                      placeholder="0.00"
                      onChange={(e) =>
                        setPartyForm((p) => ({
                          ...p,
                          openingAmount: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-50 disabled:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Balance Type
                    </label>
                    <div className="flex items-center gap-6">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="radio"
                          name="balanceDirection"
                          disabled={Boolean(editingParty)}
                          checked={partyForm.balanceDirection === 'pay'}
                          onChange={() =>
                            setPartyForm((p) => ({ ...p, balanceDirection: 'pay' }))
                          }
                          className="accent-indigo-600 w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>To Pay</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="radio"
                          name="balanceDirection"
                          disabled={Boolean(editingParty)}
                          checked={partyForm.balanceDirection === 'receive'}
                          onChange={() =>
                            setPartyForm((p) => ({ ...p, balanceDirection: 'receive' }))
                          }
                          className="accent-indigo-600 w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>To Receive</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      As of Date
                    </label>
                    <input
                      type="date"
                      value={partyForm.asOfDate}
                      onChange={(e) =>
                        setPartyForm((p) => ({ ...p, asOfDate: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      Loyalty Opening Balance
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={partyForm.loyaltyOpeningBalance || ''}
                      placeholder="0.00"
                      onChange={(e) =>
                        setPartyForm((p) => ({
                          ...p,
                          loyaltyOpeningBalance: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      Loyalty Balance As of Date
                    </label>
                    <input
                      type="date"
                      value={partyForm.loyaltyAsOfDate}
                      onChange={(e) =>
                        setPartyForm((p) => ({ ...p, loyaltyAsOfDate: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      Credit Days (Default Due Date)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={partyForm.creditDays || ''}
                      placeholder="0 = due immediately"
                      onChange={(e) =>
                        setPartyForm((p) => ({
                          ...p,
                          creditDays: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Auto-sets due date on new bills (e.g. 30 = Net 30 days)
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      Credit Limit
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={partyForm.creditLimitMode}
                        onChange={(e) =>
                          setPartyForm((p) => ({
                            ...p,
                            creditLimitMode: e.target.value as 'none' | 'custom',
                          }))
                        }
                        className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="none">No Limit</option>
                        <option value="custom">Custom Limit</option>
                      </select>
                      {partyForm.creditLimitMode === 'custom' && (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={partyForm.creditLimit || ''}
                          placeholder={`Amount (${biz.currency})`}
                          onChange={(e) =>
                            setPartyForm((p) => ({
                              ...p,
                              creditLimit: Number(e.target.value) || 0,
                            }))
                          }
                          className="flex-1 min-w-[140px] px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                        />
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      Party Discount Basis
                    </label>
                    <select
                      value={partyForm.partyDiscountBasis}
                      onChange={(e) =>
                        setPartyForm((p) => ({
                          ...p,
                          partyDiscountBasis: e.target.value as 'sale' | 'mrp',
                        }))
                      }
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="sale">Sale Price</option>
                      <option value="mrp">MRP</option>
                    </select>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Whether the discount below is computed off the item&apos;s sale price or its MRP
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      Party Discount (%)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={partyForm.partyDiscountPct || ''}
                      placeholder="0.00"
                      onChange={(e) =>
                        setPartyForm((p) => ({
                          ...p,
                          partyDiscountPct: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Auto-applied on sale documents for this party
                    </p>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl p-5 space-y-5 bg-white flex flex-col">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Additional Settings</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Configure reminders and custom fields
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            Payment Reminders
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Send reminders for overdue payments
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={partyForm.paymentReminders}
                          onClick={() =>
                            setPartyForm((p) => ({
                              ...p,
                              paymentReminders: !p.paymentReminders,
                            }))
                          }
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            partyForm.paymentReminders ? 'bg-indigo-600' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              partyForm.paymentReminders ? 'translate-x-4.5' : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                      </div>

                      {partyForm.paymentReminders && (
                        <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 space-y-1.5">
                          <label className="block text-[11px] font-bold text-indigo-900">
                            Reminder After (Days)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={partyForm.paymentReminderDays}
                            onChange={(e) =>
                              setPartyForm((p) => ({
                                ...p,
                                paymentReminderDays: Math.max(1, Number(e.target.value) || 1),
                              }))
                            }
                            placeholder="Enter days (e.g. 7)"
                            className="w-full px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                          />
                          <p className="text-[10px] text-indigo-700">
                            Payment notification triggers &amp; reminder message will be ready after{' '}
                            {partyForm.paymentReminderDays || 7} day(s) of pending balance.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">Loyalty Points</div>
                        <div className="text-[11px] text-slate-500">
                          Enable loyalty points for this party
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={partyForm.loyaltyPointsEnabled}
                        onClick={() =>
                          setPartyForm((p) => ({
                            ...p,
                            loyaltyPointsEnabled: !p.loyaltyPointsEnabled,
                          }))
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          partyForm.loyaltyPointsEnabled ? 'bg-indigo-600' : 'bg-slate-200'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            partyForm.loyaltyPointsEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">Additional Fields</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPartyForm((p) => ({
                            ...p,
                            additionalFields: [...p.additionalFields, { label: '', value: '' }],
                          }))
                        }
                        className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Field
                      </button>
                    </div>

                    {partyForm.additionalFields.length === 0 ? (
                      <div className="py-6 px-3 text-center text-xs text-slate-500">
                        No additional fields. Click Add Field to create custom fields.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {partyForm.additionalFields.map((fld, idx) => (
                          <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                            <input
                              type="text"
                              value={fld.label}
                              placeholder="Field name"
                              onChange={(e) =>
                                setPartyForm((p) => ({
                                  ...p,
                                  additionalFields: p.additionalFields.map((row, i) =>
                                    i === idx ? { ...row, label: e.target.value } : row
                                  ),
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                            <input
                              type="text"
                              value={fld.value}
                              placeholder="Value"
                              onChange={(e) =>
                                setPartyForm((p) => ({
                                  ...p,
                                  additionalFields: p.additionalFields.map((row, i) =>
                                    i === idx ? { ...row, value: e.target.value } : row
                                  ),
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setPartyForm((p) => ({
                                  ...p,
                                  additionalFields: p.additionalFields.filter((_, i) => i !== idx),
                                }))
                              }
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Remove field"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2 text-[11px] text-slate-600">
              {!editingParty && (
                workspaceAuth.connected ? (
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoSaveGC}
                      onChange={(e) => {
                        setAutoSaveGC(e.target.checked);
                        setAutoSaveGoogleContactsPref(e.target.checked);
                      }}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>Auto-save to Google Contacts (same name on WhatsApp)</span>
                  </label>
                ) : (
                  <span className="text-slate-400">
                    Connect Google Contacts in Parties tab to auto-save new customers for WhatsApp.
                  </span>
                )
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {editingParty ? 'Save Party' : 'Create Party'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {groupModalOpen && (
        <div className="fixed inset-0 z-60 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveGroup}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Party Group</h3>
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
    </>
  );
};
