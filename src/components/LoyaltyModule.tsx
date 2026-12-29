import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, SlidersHorizontal, Users, X } from 'lucide-react';
import { BusinessProfile, LoyaltySettings, PartyRecord } from '../types';
import { formatCurrency, todayStr, uid } from '../data/store';
import { PartyFormModal } from './PartyFormModal';

interface LoyaltyModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  enabled: false,
  spendAmount: 1000,
  earnAmount: 10,
  minInvoiceForEarn: 1000,
  maxRedeemPct: 10,
  minInvoiceForRedeem: 1000,
};

export const LoyaltyModule: React.FC<LoyaltyModuleProps> = ({ biz, onUpdateBiz }) => {
  const settings = biz.loyaltySettings || DEFAULT_LOYALTY_SETTINGS;
  const transactions = biz.loyaltyTransactions || [];

  // Add Party Modal
  const [addPartyOpen, setAddPartyOpen] = useState(false);

  // Loyalty Settings 2-Step Wizard Modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);
  const [draftSettings, setDraftSettings] = useState<LoyaltySettings>(settings);

  // Manual Award / Redeem Modal
  const [adjustParty, setAdjustParty] = useState<PartyRecord | null>(null);
  const [adjustType, setAdjustType] = useState<'earned' | 'redeemed'>('earned');
  const [adjustAmount, setAdjustAmount] = useState<number>(0);
  const [adjustNote, setAdjustNote] = useState('');

  // Compute per-party loyalty balances
  const partyRows = useMemo(() => {
    return biz.parties
      .map((party) => {
        const opening = Number(party.loyaltyOpeningBalance) || 0;
        const txEarned = transactions
          .filter((t) => t.partyId === party.id && t.type === 'earned')
          .reduce((sum, t) => sum + t.amount, 0);
        const txRedeemed = transactions
          .filter((t) => t.partyId === party.id && t.type === 'redeemed')
          .reduce((sum, t) => sum + t.amount, 0);
        const totalEarned = opening + txEarned;
        const available = Math.max(0, totalEarned - txRedeemed);
        const isLoyaltyMember =
          Boolean(party.loyaltyPointsEnabled) ||
          opening > 0 ||
          txEarned > 0 ||
          txRedeemed > 0;

        return {
          party,
          isLoyaltyMember,
          totalEarned,
          totalRedeemed: txRedeemed,
          available,
        };
      })
      .filter((r) => r.isLoyaltyMember);
  }, [biz.parties, transactions]);

  const totalAwarded = partyRows.reduce((s, r) => s + r.totalEarned, 0);
  const totalRedeemed = partyRows.reduce((s, r) => s + r.totalRedeemed, 0);
  const activeCount = partyRows.filter(
    (r) => Boolean(r.party.loyaltyPointsEnabled) || r.available > 0
  ).length;

  const openLoyaltySettings = () => {
    setDraftSettings(biz.loyaltySettings || DEFAULT_LOYALTY_SETTINGS);
    setWizardStep(1);
    setSettingsOpen(true);
  };

  const handleFinishSetup = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateBiz((b) => ({
      ...b,
      loyaltySettings: {
        enabled: draftSettings.enabled,
        spendAmount: Math.max(1, Number(draftSettings.spendAmount) || 1000),
        earnAmount: Math.max(0, Number(draftSettings.earnAmount) || 0),
        minInvoiceForEarn: Math.max(0, Number(draftSettings.minInvoiceForEarn) || 0),
        maxRedeemPct: Math.min(100, Math.max(0, Number(draftSettings.maxRedeemPct) || 0)),
        minInvoiceForRedeem: Math.max(0, Number(draftSettings.minInvoiceForRedeem) || 0),
      },
    }));
    setSettingsOpen(false);
  };

  const openAdjustModal = (party: PartyRecord, mode: 'earned' | 'redeemed', available = 0) => {
    setAdjustParty(party);
    setAdjustType(mode);
    setAdjustAmount(mode === 'redeemed' && available > 0 ? Math.min(available, available) : 0);
    setAdjustNote(
      mode === 'earned' ? 'Loyalty Points Bonus' : 'Invoice Purchase Redemption (No Cash)'
    );
  };

  const adjustPartyAvailable = useMemo(() => {
    if (!adjustParty) return 0;
    const row = partyRows.find((r) => r.party.id === adjustParty.id);
    return row ? row.available : 0;
  }, [adjustParty, partyRows]);

  const handleSaveAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustParty || adjustAmount <= 0) return;
    const finalAmt =
      adjustType === 'redeemed'
        ? Math.min(adjustPartyAvailable, Number(adjustAmount))
        : Number(adjustAmount);
    if (finalAmt <= 0) return;
    onUpdateBiz((b) => ({
      ...b,
      loyaltyTransactions: [
        ...(b.loyaltyTransactions || []),
        {
          id: uid(),
          date: todayStr(),
          partyId: adjustParty.id,
          partyName: adjustParty.name,
          type: adjustType,
          amount: finalAmt,
          note:
            adjustNote.trim() ||
            (adjustType === 'earned'
              ? 'Loyalty Points Bonus'
              : 'Invoice Purchase Redemption (No Cash)'),
        },
      ],
    }));
    setAdjustParty(null);
    setAdjustAmount(0);
  };

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Loyalty Program</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Status:{' '}
            <span
              className={`font-semibold ${
                settings.enabled ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              {settings.enabled
                ? `Active (${biz.currency} ${settings.earnAmount} cashback per ${biz.currency} ${settings.spendAmount})`
                : 'Disabled — Click Loyalty Settings to enable'}
            </span>
          </p>
        </div>
      </div>

      {/* 3 KPI Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Total Cashback Awarded</span>
            <ArrowUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono-num mt-4">
            {formatCurrency(biz.currency, totalAwarded)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Total Cashback Redeemed</span>
            <ArrowDown className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono-num mt-4">
            {formatCurrency(biz.currency, totalRedeemed)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Active Loyalty Parties</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono-num mt-4">{activeCount}</div>
        </div>
      </div>

      {/* Purchase-Only Policy Notice */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">
          Purchase-Only Redemption Policy: Customers use earned Loyalty Points directly against
          their next Sale Invoice purchase.{' '}
          <strong className="underline">No cash payout is given.</strong>
        </span>
      </div>

      {/* Party Balances Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900">Party Balances</h3>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={openLoyaltySettings}
              className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              Loyalty Settings
            </button>
            <button
              type="button"
              onClick={() => setAddPartyOpen(true)}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Party
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-3 px-4 text-left font-semibold">Party Name</th>
                <th className="py-3 px-4 text-right font-semibold">Total Earned</th>
                <th className="py-3 px-4 text-right font-semibold">Total Redeemed</th>
                <th className="py-3 px-4 text-right font-semibold">Available Balance</th>
                <th className="py-3 px-4 text-right font-semibold">Party Account Balance</th>
                <th className="py-3 px-4 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {partyRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No loyalty parties yet. Click &quot;+ Add Party&quot; to add a customer with
                    Loyalty Points enabled.
                  </td>
                </tr>
              ) : (
                partyRows.map((row) => (
                  <tr key={row.party.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{row.party.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                            row.party.loyaltyPointsEnabled
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {row.party.loyaltyPointsEnabled ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      {row.party.phone && (
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          {row.party.phone}
                        </div>
                      )}
                      {row.party.loyaltyPointsEnabled && settings.enabled && (
                        <div className="text-[10px] text-emerald-700 font-medium mt-0.5">
                          Earn {formatCurrency(biz.currency, settings.earnAmount)} per{' '}
                          {formatCurrency(biz.currency, settings.spendAmount)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-emerald-700">
                      {formatCurrency(biz.currency, row.totalEarned)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-red-600">
                      {formatCurrency(biz.currency, row.totalRedeemed)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-indigo-700">
                      {formatCurrency(biz.currency, row.available)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-800">
                      {formatCurrency(biz.currency, row.party.balance)}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openAdjustModal(row.party, 'earned')}
                        className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded text-[11px] font-semibold cursor-pointer"
                      >
                        + Award
                      </button>
                      <button
                        type="button"
                        onClick={() => openAdjustModal(row.party, 'redeemed', row.available)}
                        disabled={row.available <= 0}
                        className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-40 text-indigo-700 border border-indigo-200 rounded text-[11px] font-semibold cursor-pointer disabled:cursor-not-allowed"
                      >
                        Use / Adjust
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ADD PARTY MODAL (Defaults Loyalty Points = ON) */}
      {addPartyOpen && (
        <PartyFormModal
          biz={biz}
          editingParty={null}
          defaultLoyaltyEnabled={true}
          onClose={() => setAddPartyOpen(false)}
          onUpdateBiz={onUpdateBiz}
        />
      )}

      {/* LOYALTY SETTINGS 2-STEP WIZARD MODAL (MATCHING SCREENSHOTS 2 & 3) */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleFinishSetup}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 pt-5 pb-3 flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {wizardStep === 1 ? 'Step 1: Reward Setup' : 'Step 2: Redeem Setup'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {wizardStep === 1
                    ? 'Define how your customers will earn loyalty cashback.'
                    : 'Set the rules for how customers can redeem their loyalty cashback.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {wizardStep === 1 ? (
              <div className="px-6 pb-6 space-y-5">
                {/* Master Enable Card */}
                <div className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">Enable Loyalty Program</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      This is the master switch for the entire loyalty feature.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftSettings.enabled}
                    onClick={() =>
                      setDraftSettings((s) => ({ ...s, enabled: !s.enabled }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      draftSettings.enabled ? 'bg-indigo-600' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        draftSettings.enabled ? 'translate-x-5.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div className="border-t border-slate-200" />

                {/* Loyalty Earning Rate */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-800">
                    Loyalty Earning Rate <span className="text-red-500">*</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-semibold text-slate-800">Spend</span>
                    <div className="relative w-32">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 pointer-events-none">
                        {biz.currency}
                      </span>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        required
                        value={draftSettings.spendAmount}
                        onChange={(e) =>
                          setDraftSettings((s) => ({
                            ...s,
                            spendAmount: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full pl-11 pr-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <span className="text-xs font-semibold text-slate-800">to Earn</span>
                    <div className="relative w-32">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 pointer-events-none">
                        {biz.currency}
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={draftSettings.earnAmount}
                        onChange={(e) =>
                          setDraftSettings((s) => ({
                            ...s,
                            earnAmount: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full pl-11 pr-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">
                    Award {formatCurrency(biz.currency, draftSettings.earnAmount)} in cashback for
                    every {formatCurrency(biz.currency, draftSettings.spendAmount)} spent.
                  </p>
                </div>

                {/* Minimum Value of Invoice for Earning Points */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Minimum Value of Invoice for Earning Points
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 pointer-events-none">
                      {biz.currency}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={draftSettings.minInvoiceForEarn}
                      onChange={(e) =>
                        setDraftSettings((s) => ({
                          ...s,
                          minInvoiceForEarn: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full pl-11 pr-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setWizardStep(2)}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Proceed to Redeem Setup
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-6 pb-6 space-y-5">
                {/* Maximum % of Invoice Value */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Maximum % of Invoice Value
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={draftSettings.maxRedeemPct}
                      onChange={(e) =>
                        setDraftSettings((s) => ({
                          ...s,
                          maxRedeemPct: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full pl-3 pr-8 py-2 text-xs border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 pointer-events-none">
                      %
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Maximum loyalty discount redeemed will be {draftSettings.maxRedeemPct}% of
                    invoice value.
                  </p>
                </div>

                {/* Minimum Invoice Value to Redeem */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Minimum Invoice Value to Redeem
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 pointer-events-none">
                      {biz.currency}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={draftSettings.minInvoiceForRedeem}
                      onChange={(e) =>
                        setDraftSettings((s) => ({
                          ...s,
                          minInvoiceForRedeem: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full pl-11 pr-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Customers cannot redeem cashback on invoices below this amount.
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setWizardStep(1)}
                    className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    Back to Reward Setup
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Finish Setup
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* MANUAL AWARD / REDEEM CASHBACK MODAL */}
      {adjustParty && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAdjust}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {adjustType === 'earned'
                  ? 'Award Loyalty Points'
                  : 'Purchase Redemption (No Cash)'}
                : {adjustParty.name}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustParty(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {adjustType === 'redeemed' && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium">
                  Available balance:{' '}
                  <strong className="font-mono-num">
                    {formatCurrency(biz.currency, adjustPartyAvailable)}
                  </strong>
                  . Loyalty points are for product/service purchasing only — never paid in cash.
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Amount ({biz.currency}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={adjustType === 'redeemed' ? adjustPartyAvailable : undefined}
                  required
                  value={adjustAmount || ''}
                  onChange={(e) => setAdjustAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Note</label>
                <input
                  type="text"
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustParty(null)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
