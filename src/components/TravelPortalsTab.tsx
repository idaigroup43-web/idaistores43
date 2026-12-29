import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  CreditCard,
  Edit3,
  Plane,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  TravelAirlinePortal,
  TravelPortalTransaction,
  TravelTicketChangeType,
} from '../types';
import { todayStr, uid } from '../data/store';
import { getCurrencyDecimals } from '../data/currencies';
import {
  cleanAirSector,
  formatAirSectorDisplay,
  splitAirSector,
} from '../data/airports';
import { AirportInput } from './AirportInput';
import {
  computePortalCommission,
  convertTravelCurrency,
  DEFAULT_TRAVEL_RATES_PER_USD,
  formatPortalCommissionLabel,
  formatTravelMoney,
  TRAVEL_CURRENCIES,
} from './TravelPackageModal';

interface TravelPortalsTabProps {
  biz: BusinessProfile;
  search: string;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

const CHANGE_TYPES: TravelTicketChangeType[] = [
  'Date Change',
  'Extra Baggage',
  'Route / Sector Change',
  'Name Correction',
  'Seat / Meal',
  'Other',
];

function roundPortalAmt(val: number, cur: string): number {
  const decimals = getCurrencyDecimals(cur);
  return Number((Number(val) || 0).toFixed(decimals));
}

export const TravelPortalsTab: React.FC<TravelPortalsTabProps> = ({
  biz,
  search,
  onUpdateBiz,
}) => {
  const portals = biz.travelAirlinePortals || [];
  const txns = biz.travelPortalTxns || [];
  const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;

  const [selectedPortalId, setSelectedPortalId] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<
    'all' | 'topup' | 'ticket_issue' | 'ticket_change' | 'cancellation'
  >('all');

  // Add / Edit Portal Modal
  const [portalModalOpen, setPortalModalOpen] = useState(false);
  const [editingPortalId, setEditingPortalId] = useState<string | null>(null);
  const [portalForm, setPortalForm] = useState<{
    portalName: string;
    provider: string;
    currency: string;
    balance: number;
    commissionType: 'none' | 'percent' | 'fixed';
    commissionValue: number;
    notes: string;
  }>({
    portalName: '',
    provider: '',
    currency: biz.currency || 'PKR',
    balance: 0,
    commissionType: 'none',
    commissionValue: 0,
    notes: '',
  });

  // Topup Modal
  const [topupPortal, setTopupPortal] = useState<TravelAirlinePortal | null>(null);
  const [topupForm, setTopupForm] = useState({
    date: todayStr(),
    amount: 0,
    paymentMethod: 'Bank Transfer',
    referenceNo: '',
    notes: '',
  });

  // Issue Ticket Modal (deducts ticket cost & auto-adds portal commission)
  const [issuePortal, setIssuePortal] = useState<TravelAirlinePortal | null>(null);
  const [issueForm, setIssueForm] = useState({
    date: todayStr(),
    airlineName: '',
    pnrCode: '',
    ticketNumber: '',
    sector: '',
    flightDate: '',
    partyName: '',
    referenceNo: '',
    costAmount: 0,
    commissionOverride: null as number | null,
    serviceCharge: 0,
    salePrice: 0,
    notes: '',
  });

  // Ticket Change / Modification Modal (Date Change, Extra Baggage, Service Charge)
  const [changeModalOpen, setChangeModalOpen] = useState(false);
  const [changeForm, setChangeForm] = useState<{
    portalId: string;
    linkedTicketTxnId: string;
    date: string;
    changeType: TravelTicketChangeType;
    airlineName: string;
    pnrCode: string;
    ticketNumber: string;
    sector: string;
    flightDate: string;
    partyName: string;
    referenceNo: string;
    portalFee: number;
    serviceCharge: number;
    customerChargeOverride: number | null;
    notes: string;
  }>({
    portalId: '',
    linkedTicketTxnId: '',
    date: todayStr(),
    changeType: 'Date Change',
    airlineName: '',
    pnrCode: '',
    ticketNumber: '',
    sector: '',
    flightDate: '',
    partyName: '',
    referenceNo: '',
    portalFee: 0,
    serviceCharge: 0,
    customerChargeOverride: null,
    notes: '',
  });

  // Ticket Cancellation & Refund Modal (Non-Refundable vs Partial Refund minus Cancellation Fee)
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelForm, setCancelForm] = useState<{
    portalId: string;
    linkedTicketTxnId: string;
    date: string;
    airlineName: string;
    pnrCode: string;
    ticketNumber: string;
    sector: string;
    partyName: string;
    referenceNo: string;
    isNonRefundable: boolean;
    originalTicketCost: number;
    cancellationFee: number;
    refundOverride: number | null;
    serviceCharge: number;
    notes: string;
  }>({
    portalId: '',
    linkedTicketTxnId: '',
    date: todayStr(),
    airlineName: '',
    pnrCode: '',
    ticketNumber: '',
    sector: '',
    partyName: '',
    referenceNo: '',
    isNonRefundable: false,
    originalTicketCost: 0,
    cancellationFee: 0,
    refundOverride: null,
    serviceCharge: 0,
    notes: '',
  });

  const stats = useMemo(() => {
    let totalBal = 0;
    for (const p of portals) {
      totalBal += convertTravelCurrency(p.balance || 0, p.currency, biz.currency, rates);
    }
    let totalTopups = 0;
    let totalCommission = 0;
    let totalServiceCharges = 0;
    let totalRefundsReturned = 0;
    let totalNetProfit = 0;
    let ticketCount = 0;
    let cancelledCount = 0;

    for (const t of txns) {
      if (t.kind === 'topup') {
        totalTopups += convertTravelCurrency(t.amount || 0, t.currency, biz.currency, rates);
      } else if (t.kind === 'ticket_issue') {
        ticketCount += 1;
        const comm = Number(t.commissionAmount) || 0;
        const svc = Number(t.serviceCharge) || 0;
        const netCost = Math.max(0, (t.amount || 0) - comm);
        const rev = (t.salePrice || 0) + svc;
        totalCommission += convertTravelCurrency(comm, t.currency, biz.currency, rates);
        totalServiceCharges += convertTravelCurrency(svc, t.currency, biz.currency, rates);
        if (t.salePrice || svc) {
          totalNetProfit += convertTravelCurrency(rev - netCost, t.currency, biz.currency, rates);
        }
      } else if (t.kind === 'ticket_change') {
        const svc = Number(t.serviceCharge) || 0;
        const cust = t.customerCharge ?? (t.amount || 0) + svc;
        totalServiceCharges += convertTravelCurrency(svc, t.currency, biz.currency, rates);
        totalNetProfit += convertTravelCurrency(
          cust - (t.amount || 0),
          t.currency,
          biz.currency,
          rates
        );
      } else if (t.kind === 'cancellation' || t.kind === 'refund') {
        cancelledCount += 1;
        const refAmt = Number(t.refundAmount ?? t.amount) || 0;
        const svc = Number(t.serviceCharge) || 0;
        totalRefundsReturned += convertTravelCurrency(refAmt, t.currency, biz.currency, rates);
        totalServiceCharges += convertTravelCurrency(svc, t.currency, biz.currency, rates);
        totalNetProfit += convertTravelCurrency(svc, t.currency, biz.currency, rates);
      }
    }

    return {
      totalBal,
      totalTopups,
      totalCommission,
      totalServiceCharges,
      totalRefundsReturned,
      totalNetProfit,
      ticketCount,
      cancelledCount,
    };
  }, [portals, txns, biz.currency, rates]);

  const filteredTxns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return txns
      .filter((t) => {
        if (selectedPortalId !== 'all' && t.portalId !== selectedPortalId) return false;
        if (kindFilter !== 'all') {
          if (kindFilter === 'cancellation') {
            if (t.kind !== 'cancellation' && t.kind !== 'refund') return false;
          } else if (t.kind !== kindFilter) {
            return false;
          }
        }
        if (!q) return true;
        return [
          t.portalName,
          t.airlineName,
          t.pnrCode,
          t.ticketNumber,
          t.sector,
          t.partyName,
          t.referenceNo,
          t.paymentMethod,
          t.changeType,
          t.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [txns, selectedPortalId, kindFilter, search]);

  const openAddPortal = () => {
    setEditingPortalId(null);
    setPortalForm({
      portalName: '',
      provider: '',
      currency: biz.currency || 'PKR',
      balance: 0,
      commissionType: 'none',
      commissionValue: 0,
      notes: '',
    });
    setPortalModalOpen(true);
  };

  const openEditPortal = (p: TravelAirlinePortal) => {
    setEditingPortalId(p.id);
    setPortalForm({
      portalName: p.portalName,
      provider: p.provider || '',
      currency: p.currency,
      balance: p.balance,
      commissionType: p.commissionType || 'none',
      commissionValue: p.commissionValue || 0,
      notes: p.notes || '',
    });
    setPortalModalOpen(true);
  };

  const handleSavePortal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalForm.portalName.trim()) return;
    const id = editingPortalId || uid();
    const commType = portalForm.commissionType;
    const commVal = commType === 'none' ? 0 : Math.max(0, Number(portalForm.commissionValue) || 0);
    const record: TravelAirlinePortal = {
      id,
      portalName: portalForm.portalName.trim(),
      provider: portalForm.provider.trim() || undefined,
      currency: portalForm.currency,
      balance: Number(portalForm.balance) || 0,
      commissionType: commType,
      commissionValue: commVal,
      notes: portalForm.notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    onUpdateBiz((b) => {
      const existing = b.travelAirlinePortals || [];
      const exists = existing.some((x) => x.id === id);
      const nextPortals = exists
        ? existing.map((x) => (x.id === id ? { ...x, ...record, createdAt: x.createdAt } : x))
        : [record, ...existing];
      let nextTxns = b.travelPortalTxns || [];
      if (!exists && record.balance > 0) {
        const initTxn: TravelPortalTransaction = {
          id: uid(),
          portalId: id,
          portalName: record.portalName,
          date: todayStr(),
          kind: 'topup',
          currency: record.currency,
          amount: record.balance,
          paymentMethod: 'Opening Balance',
          referenceNo: 'OPENING',
          balanceAfter: record.balance,
          notes: 'Initial Portal Balance',
          createdAt: new Date().toISOString(),
        };
        nextTxns = [initTxn, ...nextTxns];
      }
      return {
        ...b,
        travelAirlinePortals: nextPortals,
        travelPortalTxns: nextTxns,
      };
    });
    setPortalModalOpen(false);
  };

  const handleSubmitTopup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topupPortal || topupForm.amount <= 0) return;
    const amt = roundPortalAmt(topupForm.amount, topupPortal.currency);
    const nextBalance = roundPortalAmt((Number(topupPortal.balance) || 0) + amt, topupPortal.currency);
    const txn: TravelPortalTransaction = {
      id: uid(),
      portalId: topupPortal.id,
      portalName: topupPortal.portalName,
      date: topupForm.date || todayStr(),
      kind: 'topup',
      currency: topupPortal.currency,
      amount: amt,
      paymentMethod: topupForm.paymentMethod,
      referenceNo: topupForm.referenceNo.trim() || undefined,
      balanceAfter: nextBalance,
      notes: topupForm.notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    onUpdateBiz((b) => ({
      ...b,
      travelAirlinePortals: (b.travelAirlinePortals || []).map((p) =>
        p.id === topupPortal.id ? { ...p, balance: nextBalance } : p
      ),
      travelPortalTxns: [txn, ...(b.travelPortalTxns || [])],
    }));
    setTopupPortal(null);
  };

  const openIssueTicketForPortal = (pt: TravelAirlinePortal) => {
    setIssuePortal(pt);
    setIssueForm({
      date: todayStr(),
      airlineName: '',
      pnrCode: '',
      ticketNumber: '',
      sector: '',
      flightDate: '',
      partyName: '',
      referenceNo: '',
      costAmount: 0,
      commissionOverride: null,
      serviceCharge: 0,
      salePrice: 0,
      notes: '',
    });
  };

  const issueAutoCommission = useMemo(() => {
    if (!issuePortal) return 0;
    if (issueForm.commissionOverride !== null) {
      return Math.max(0, Number(issueForm.commissionOverride) || 0);
    }
    return computePortalCommission(issuePortal, Number(issueForm.costAmount) || 0);
  }, [issuePortal, issueForm.costAmount, issueForm.commissionOverride]);

  const handleSubmitIssueTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!issuePortal || issueForm.costAmount <= 0) return;
    const cost = roundPortalAmt(issueForm.costAmount, issuePortal.currency);
    const comm = roundPortalAmt(issueAutoCommission, issuePortal.currency);
    const svc = roundPortalAmt(issueForm.serviceCharge, issuePortal.currency);
    const netDeducted = roundPortalAmt(cost - comm, issuePortal.currency);
    const nextBalance = roundPortalAmt(
      (Number(issuePortal.balance) || 0) - netDeducted,
      issuePortal.currency
    );

    const txn: TravelPortalTransaction = {
      id: uid(),
      portalId: issuePortal.id,
      portalName: issuePortal.portalName,
      date: issueForm.date || todayStr(),
      kind: 'ticket_issue',
      currency: issuePortal.currency,
      amount: cost,
      commissionAmount: comm,
      netCostAfterCommission: netDeducted,
      referenceNo: issueForm.referenceNo.trim() || undefined,
      airlineName: issueForm.airlineName.trim() || undefined,
      pnrCode: issueForm.pnrCode.trim().toUpperCase() || undefined,
      ticketNumber: issueForm.ticketNumber.trim() || undefined,
      flightDate: issueForm.flightDate || undefined,
      sector: formatAirSectorDisplay(issueForm.sector).toUpperCase() || undefined,
      partyName: issueForm.partyName.trim() || undefined,
      salePrice: roundPortalAmt(issueForm.salePrice, issuePortal.currency),
      serviceCharge: svc,
      ticketStatus: 'Issued',
      balanceAfter: nextBalance,
      notes: issueForm.notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    onUpdateBiz((b) => ({
      ...b,
      travelAirlinePortals: (b.travelAirlinePortals || []).map((p) =>
        p.id === issuePortal.id ? { ...p, balance: nextBalance } : p
      ),
      travelPortalTxns: [txn, ...(b.travelPortalTxns || [])],
    }));
    setIssuePortal(null);
  };

  const openChangeModal = (ticketTxn?: TravelPortalTransaction) => {
    const defaultPortalId =
      ticketTxn?.portalId ||
      (selectedPortalId !== 'all' ? selectedPortalId : portals[0]?.id || '');
    setChangeForm({
      portalId: defaultPortalId,
      linkedTicketTxnId: ticketTxn?.id || '',
      date: todayStr(),
      changeType: 'Date Change',
      airlineName: ticketTxn?.airlineName || '',
      pnrCode: ticketTxn?.pnrCode || '',
      ticketNumber: ticketTxn?.ticketNumber || '',
      sector: ticketTxn?.sector || '',
      flightDate: ticketTxn?.flightDate || '',
      partyName: ticketTxn?.partyName || '',
      referenceNo: ticketTxn?.referenceNo || '',
      portalFee: 0,
      serviceCharge: 0,
      customerChargeOverride: null,
      notes: '',
    });
    setChangeModalOpen(true);
  };

  const handleSubmitTicketChange = (e: React.FormEvent) => {
    e.preventDefault();
    const portal = portals.find((p) => p.id === changeForm.portalId);
    if (!portal) return;
    const portalFee = roundPortalAmt(Math.max(0, changeForm.portalFee), portal.currency);
    const svc = roundPortalAmt(Math.max(0, changeForm.serviceCharge), portal.currency);
    const custTotal = roundPortalAmt(
      changeForm.customerChargeOverride !== null
        ? Math.max(0, changeForm.customerChargeOverride)
        : portalFee + svc,
      portal.currency
    );
    const nextBalance = roundPortalAmt((Number(portal.balance) || 0) - portalFee, portal.currency);

    const txn: TravelPortalTransaction = {
      id: uid(),
      portalId: portal.id,
      portalName: portal.portalName,
      date: changeForm.date || todayStr(),
      kind: 'ticket_change',
      currency: portal.currency,
      amount: portalFee,
      serviceCharge: svc,
      customerCharge: custTotal,
      salePrice: custTotal,
      changeType: changeForm.changeType,
      linkedTicketTxnId: changeForm.linkedTicketTxnId || undefined,
      airlineName: changeForm.airlineName.trim() || undefined,
      pnrCode: changeForm.pnrCode.trim().toUpperCase() || undefined,
      ticketNumber: changeForm.ticketNumber.trim() || undefined,
      flightDate: changeForm.flightDate || undefined,
      sector: changeForm.sector.trim().toUpperCase() || undefined,
      partyName: changeForm.partyName.trim() || undefined,
      referenceNo: changeForm.referenceNo.trim() || undefined,
      balanceAfter: nextBalance,
      notes: changeForm.notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    onUpdateBiz((b) => ({
      ...b,
      travelAirlinePortals: (b.travelAirlinePortals || []).map((p) =>
        p.id === portal.id ? { ...p, balance: nextBalance } : p
      ),
      travelPortalTxns: [
        txn,
        ...(b.travelPortalTxns || []).map((x) =>
          changeForm.linkedTicketTxnId && x.id === changeForm.linkedTicketTxnId
            ? { ...x, ticketStatus: 'Modified' as const }
            : x
        ),
      ],
    }));
    setChangeModalOpen(false);
  };

  const openCancelModal = (ticketTxn?: TravelPortalTransaction) => {
    const defaultPortalId =
      ticketTxn?.portalId ||
      (selectedPortalId !== 'all' ? selectedPortalId : portals[0]?.id || '');
    const origCost = Number(ticketTxn?.amount) || 0;
    setCancelForm({
      portalId: defaultPortalId,
      linkedTicketTxnId: ticketTxn?.id || '',
      date: todayStr(),
      airlineName: ticketTxn?.airlineName || '',
      pnrCode: ticketTxn?.pnrCode || '',
      ticketNumber: ticketTxn?.ticketNumber || '',
      sector: ticketTxn?.sector || '',
      partyName: ticketTxn?.partyName || '',
      referenceNo: ticketTxn?.referenceNo || '',
      isNonRefundable: false,
      originalTicketCost: origCost,
      cancellationFee: 0,
      refundOverride: null,
      serviceCharge: 0,
      notes: '',
    });
    setCancelModalOpen(true);
  };

  const computedCancelRefund = useMemo(() => {
    if (cancelForm.isNonRefundable) return 0;
    if (cancelForm.refundOverride !== null) {
      return Math.max(0, Number(cancelForm.refundOverride) || 0);
    }
    return Math.max(
      0,
      (Number(cancelForm.originalTicketCost) || 0) - (Number(cancelForm.cancellationFee) || 0)
    );
  }, [
    cancelForm.isNonRefundable,
    cancelForm.originalTicketCost,
    cancelForm.cancellationFee,
    cancelForm.refundOverride,
  ]);

  const handleSubmitTicketCancel = (e: React.FormEvent) => {
    e.preventDefault();
    const portal = portals.find((p) => p.id === cancelForm.portalId);
    if (!portal) return;

    const origCost = roundPortalAmt(Math.max(0, cancelForm.originalTicketCost), portal.currency);
    const refundAmt = roundPortalAmt(computedCancelRefund, portal.currency);
    const feeCut = cancelForm.isNonRefundable
      ? origCost
      : roundPortalAmt(
          Math.max(0, cancelForm.cancellationFee || Math.max(0, origCost - refundAmt)),
          portal.currency
        );
    const svc = roundPortalAmt(Math.max(0, cancelForm.serviceCharge), portal.currency);
    const nextBalance = roundPortalAmt((Number(portal.balance) || 0) + refundAmt, portal.currency);

    const txn: TravelPortalTransaction = {
      id: uid(),
      portalId: portal.id,
      portalName: portal.portalName,
      date: cancelForm.date || todayStr(),
      kind: 'cancellation',
      currency: portal.currency,
      amount: refundAmt,
      originalTicketCost: origCost,
      cancellationFee: feeCut,
      refundAmount: refundAmt,
      isNonRefundable: cancelForm.isNonRefundable,
      serviceCharge: svc,
      linkedTicketTxnId: cancelForm.linkedTicketTxnId || undefined,
      airlineName: cancelForm.airlineName.trim() || undefined,
      pnrCode: cancelForm.pnrCode.trim().toUpperCase() || undefined,
      ticketNumber: cancelForm.ticketNumber.trim() || undefined,
      sector: cancelForm.sector.trim().toUpperCase() || undefined,
      partyName: cancelForm.partyName.trim() || undefined,
      referenceNo: cancelForm.referenceNo.trim() || undefined,
      ticketStatus: 'Cancelled',
      balanceAfter: nextBalance,
      notes: cancelForm.notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    onUpdateBiz((b) => ({
      ...b,
      travelAirlinePortals: (b.travelAirlinePortals || []).map((p) =>
        p.id === portal.id ? { ...p, balance: nextBalance } : p
      ),
      travelPortalTxns: [
        txn,
        ...(b.travelPortalTxns || []).map((x) =>
          cancelForm.linkedTicketTxnId && x.id === cancelForm.linkedTicketTxnId
            ? { ...x, ticketStatus: 'Cancelled' as const }
            : x
        ),
      ],
    }));
    setCancelModalOpen(false);
  };

  const handleDeleteTxn = (txn: TravelPortalTransaction) => {
    onUpdateBiz((b) => {
      let delta = 0;
      if (txn.kind === 'topup') {
        delta = -(Number(txn.amount) || 0);
      } else if (txn.kind === 'ticket_issue') {
        const netDeduct =
          txn.netCostAfterCommission ??
          Math.max(0, (Number(txn.amount) || 0) - (Number(txn.commissionAmount) || 0));
        delta = netDeduct;
      } else if (txn.kind === 'ticket_change') {
        delta = Number(txn.amount) || 0;
      } else if (txn.kind === 'cancellation' || txn.kind === 'refund') {
        delta = -(Number(txn.refundAmount ?? txn.amount) || 0);
      }

      return {
        ...b,
        travelAirlinePortals: (b.travelAirlinePortals || []).map((p) =>
          p.id === txn.portalId
            ? { ...p, balance: roundPortalAmt((Number(p.balance) || 0) + delta, p.currency) }
            : p
        ),
        travelPortalTxns: (b.travelPortalTxns || [])
          .filter((x) => x.id !== txn.id)
          .map((x) =>
            txn.kind === 'cancellation' && txn.linkedTicketTxnId && x.id === txn.linkedTicketTxnId
              ? { ...x, ticketStatus: 'Issued' as const }
              : x
          ),
      };
    });
  };

  const changeModalPortal = portals.find((p) => p.id === changeForm.portalId);
  const cancelModalPortal = portals.find((p) => p.id === cancelForm.portalId);

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Ticket Portals</span>
            <CreditCard className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono-num">
            {portals.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Topups: {formatTravelMoney(biz.currency, stats.totalTopups)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Portal Balance</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-emerald-700 mt-1 font-mono-num">
            {formatTravelMoney(biz.currency, stats.totalBal)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
            Refunds Returned: {formatTravelMoney(biz.currency, stats.totalRefundsReturned)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Commission &amp; Svc Charges</span>
            <ArrowDownLeft className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-xl font-bold text-teal-700 mt-1 font-mono-num">
            {formatTravelMoney(biz.currency, stats.totalCommission + stats.totalServiceCharges)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
            Comm: {formatTravelMoney(biz.currency, stats.totalCommission)} · Svc:{' '}
            {formatTravelMoney(biz.currency, stats.totalServiceCharges)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tickets &amp; Net Profit</span>
            <Plane className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-xl font-bold text-emerald-700 mt-1 font-mono-num">
            {formatTravelMoney(biz.currency, stats.totalNetProfit)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
            {stats.ticketCount} issued · {stats.cancelledCount} cancelled
          </div>
        </div>
      </div>

      {/* Portal Wallets Grid */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Airline Ticketing Portals, Commission &amp; Balances
            </h3>
            <p className="text-xs text-slate-500">
              Configure portal commission (% or fixed amount), issue tickets with auto-commission,
              record Date/Baggage changes with service charges, and process cancellations/refunds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {portals.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => openChangeModal()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Ticket Change / Svc</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCancelModal()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Cancel / Refund</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={openAddPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Airline Portal</span>
            </button>
          </div>
        </div>

        {portals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 space-y-2">
            <div className="font-semibold text-slate-700">No airline portals added yet</div>
            <p>
              Add your ticketing portals (e.g. Sabre, Flynas B2B, Air Arabia) with optional % or
              fixed commission per ticket.
            </p>
            <button
              type="button"
              onClick={openAddPortal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add First Portal</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {portals.map((pt) => {
              const isSelected = selectedPortalId === pt.id;
              const hasComm =
                pt.commissionType && pt.commissionType !== 'none' && (pt.commissionValue || 0) > 0;
              return (
                <div
                  key={pt.id}
                  onClick={() => setSelectedPortalId(isSelected ? 'all' : pt.id)}
                  className={`rounded-xl border p-4 space-y-3 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/30'
                      : 'border-slate-200 bg-slate-50/40 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{pt.portalName}</div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span>
                          {pt.provider || 'Airline Portal'} · {pt.currency}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            hasComm ? 'text-teal-700' : 'text-slate-400'
                          }`}
                        >
                          {formatPortalCommissionLabel(pt)}
                        </span>
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title="Edit Portal"
                        onClick={() => openEditPortal(pt)}
                        className="p-1.5 rounded-md text-slate-500 hover:bg-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete Portal"
                        onClick={() =>
                          onUpdateBiz((b) => ({
                            ...b,
                            travelAirlinePortals: (b.travelAirlinePortals || []).filter(
                              (x) => x.id !== pt.id
                            ),
                          }))
                        }
                        className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-slate-500">Available Balance</div>
                    <div
                      className={`text-xl font-bold font-mono-num ${
                        pt.balance > 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {formatTravelMoney(pt.currency, pt.balance || 0)}
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-2 pt-1 border-t border-slate-200/80"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setTopupPortal(pt);
                        setTopupForm({
                          date: todayStr(),
                          amount: 0,
                          paymentMethod: 'Bank Transfer',
                          referenceNo: '',
                          notes: '',
                        });
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5" />
                      <span>Topup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openIssueTicketForPortal(pt)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>Issue Ticket</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Portal Topup, Issuance, Change & Cancellation Ledger */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Airline Ticketing, Commission, Changes &amp; Refund Ledger ({filteredTxns.length})
            </h3>
            <p className="text-xs text-slate-500">
              Every topup, ticket issuance with auto-commission, date/baggage change service
              charge, and cancellation refund.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedPortalId}
              onChange={(e) => setSelectedPortalId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="all">All Portals</option>
              {portals.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.portalName}
                </option>
              ))}
            </select>
            <select
              value={kindFilter}
              onChange={(e) =>
                setKindFilter(
                  e.target.value as
                    | 'all'
                    | 'topup'
                    | 'ticket_issue'
                    | 'ticket_change'
                    | 'cancellation'
                )
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="all">All Transactions</option>
              <option value="topup">Topups Only</option>
              <option value="ticket_issue">Tickets Issued</option>
              <option value="ticket_change">Ticket Changes &amp; Svc</option>
              <option value="cancellation">Cancellations &amp; Refunds</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="text-left px-3 py-2.5 font-semibold">Date / Portal</th>
                <th className="text-left px-3 py-2.5 font-semibold">Activity</th>
                <th className="text-left px-3 py-2.5 font-semibold">Invoice #</th>
                <th className="text-left px-3 py-2.5 font-semibold">
                  Airline · PNR · Sector
                </th>
                <th className="text-left px-3 py-2.5 font-semibold">PAX / Customer</th>
                <th className="text-right px-3 py-2.5 font-semibold">Cost / Topup</th>
                <th className="text-right px-3 py-2.5 font-semibold">Comm / Fee</th>
                <th className="text-right px-3 py-2.5 font-semibold">Svc Charge</th>
                <th className="text-right px-3 py-2.5 font-semibold">Invoice Amt</th>
                <th className="text-right px-3 py-2.5 font-semibold">Profit</th>
                <th className="text-right px-3 py-2.5 font-semibold">Bal After</th>
                <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTxns.length === 0 ? (
                <tr>
                  <td colSpan={12} className="text-center py-10 text-slate-400">
                    No portal topups, ticket issues, changes, or cancellations recorded yet.
                  </td>
                </tr>
              ) : (
                filteredTxns.map((t) => {
                  const isTopup = t.kind === 'topup';
                  const isIssue = t.kind === 'ticket_issue';
                  const isChange = t.kind === 'ticket_change';
                  const isCancel = t.kind === 'cancellation' || t.kind === 'refund';

                  const comm = Number(t.commissionAmount) || 0;
                  const svc = Number(t.serviceCharge) || 0;
                  const custAmt = isChange
                    ? t.customerCharge ?? (t.amount || 0) + svc
                    : (t.salePrice || 0) + (isIssue ? svc : 0);

                  let profit: number | null = null;
                  if (isIssue && (t.salePrice || svc)) {
                    const netCost = Math.max(0, (t.amount || 0) - comm);
                    profit = custAmt - netCost;
                  } else if (isChange) {
                    profit = custAmt - (t.amount || 0);
                  } else if (isCancel && svc > 0) {
                    profit = svc;
                  }

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{t.portalName}</div>
                        <div className="text-[10px] font-mono-num text-slate-500">{t.date}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {isTopup && (
                          <div className="font-semibold text-emerald-700">+ Topup Deposit</div>
                        )}
                        {isIssue && (
                          <div>
                            <div className="font-semibold text-sky-700">− Ticket Issued</div>
                            {t.ticketStatus && t.ticketStatus !== 'Issued' && (
                              <div
                                className={`text-[10px] font-semibold ${
                                  t.ticketStatus === 'Cancelled'
                                    ? 'text-rose-600'
                                    : 'text-amber-700'
                                }`}
                              >
                                {t.ticketStatus}
                              </div>
                            )}
                          </div>
                        )}
                        {isChange && (
                          <div className="font-semibold text-amber-700">
                            ↻ {t.changeType || 'Ticket Change'}
                          </div>
                        )}
                        {isCancel && (
                          <div className="font-semibold text-rose-700">
                            {t.isNonRefundable ? '✕ Non-Refundable' : '↺ Cancelled & Refunded'}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {t.referenceNo || t.paymentMethod || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {isTopup ? (
                          <span className="text-slate-600">{t.notes || 'Portal Wallet Topup'}</span>
                        ) : (
                          <div>
                            <div className="font-semibold text-slate-800">
                              {[t.airlineName, t.pnrCode ? `PNR ${t.pnrCode}` : '']
                                .filter(Boolean)
                                .join(' · ') || 'Ticket'}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono-num">
                              {[t.sector, t.ticketNumber ? `#${t.ticketNumber}` : '', t.flightDate]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {isTopup ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div>
                            <div className="font-semibold text-slate-800">
                              {t.partyName || 'Walk-in Passenger'}
                            </div>
                            {t.notes && (
                              <div className="text-[10px] text-slate-400 truncate max-w-[160px]">
                                {t.notes}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Cost / Topup */}
                      <td
                        className={`px-3 py-2.5 text-right font-mono-num font-bold whitespace-nowrap ${
                          isTopup || isCancel ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isTopup && `+${formatTravelMoney(t.currency, t.amount || 0)}`}
                        {isIssue && `−${formatTravelMoney(t.currency, t.amount || 0)}`}
                        {isChange &&
                          ((t.amount || 0) > 0
                            ? `−${formatTravelMoney(t.currency, t.amount || 0)}`
                            : formatTravelMoney(t.currency, 0))}
                        {isCancel &&
                          (t.isNonRefundable
                            ? formatTravelMoney(t.currency, 0)
                            : `+${formatTravelMoney(t.currency, t.refundAmount ?? t.amount ?? 0)}`)}
                      </td>

                      {/* Comm (+) / Fee Cut */}
                      <td className="px-3 py-2.5 text-right font-mono-num whitespace-nowrap">
                        {isIssue && comm > 0 && (
                          <span className="font-semibold text-teal-700">
                            +{formatTravelMoney(t.currency, comm)}
                          </span>
                        )}
                        {isCancel && (
                          <span className="text-rose-600 font-semibold">
                            Fee: {formatTravelMoney(t.currency, t.cancellationFee || 0)}
                          </span>
                        )}
                        {!((isIssue && comm > 0) || isCancel) && (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Svc Charge */}
                      <td className="px-3 py-2.5 text-right font-mono-num whitespace-nowrap">
                        {svc > 0 ? (
                          <span className="font-semibold text-indigo-700">
                            {formatTravelMoney(t.currency, svc)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Invoice Amt */}
                      <td className="px-3 py-2.5 text-right font-mono-num text-slate-800 whitespace-nowrap">
                        {!isTopup && !isCancel && custAmt > 0 ? (
                          <div>
                            <div className="font-semibold">
                              {formatTravelMoney(t.currency, custAmt)}
                            </div>
                            {t.invoiceAmountBiz &&
                              t.invoiceCurrency &&
                              t.invoiceCurrency !== t.currency && (
                                <div className="text-[10px] text-slate-500">
                                  ({formatTravelMoney(t.invoiceCurrency, t.invoiceAmountBiz)})
                                </div>
                              )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* Net Profit */}
                      <td
                        className={`px-3 py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                          (profit ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {profit !== null ? formatTravelMoney(t.currency, profit) : '—'}
                      </td>

                      {/* Bal After */}
                      <td className="px-3 py-2.5 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        {formatTravelMoney(t.currency, t.balanceAfter)}
                      </td>

                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {isIssue && t.ticketStatus !== 'Cancelled' && (
                            <>
                              <button
                                type="button"
                                title="Date Change / Extra Baggage / Service Charge"
                                onClick={() => openChangeModal(t)}
                                className="px-2 py-1 rounded text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                              >
                                Change
                              </button>
                              <button
                                type="button"
                                title="Cancel Ticket & Refund / Fee Cut"
                                onClick={() => openCancelModal(t)}
                                className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            title="Reverse & Delete Entry"
                            onClick={() => handleDeleteTxn(t)}
                            className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Airline Portal Modal (with Commission Configuration) */}
      {portalModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePortal}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingPortalId ? 'Edit Airline Portal' : 'Add Airline Ticketing Portal'}
              </h3>
              <button
                type="button"
                onClick={() => setPortalModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Portal Name *</label>
                <input
                  type="text"
                  required
                  value={portalForm.portalName}
                  onChange={(e) => setPortalForm((p) => ({ ...p, portalName: e.target.value }))}
                  placeholder="e.g. Sabre B2B, Flynas Portal, Air Arabia"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Provider / GDS</label>
                  <input
                    type="text"
                    value={portalForm.provider}
                    onChange={(e) => setPortalForm((p) => ({ ...p, provider: e.target.value }))}
                    placeholder="e.g. Sabre / Direct"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Currency</label>
                  <select
                    value={portalForm.currency}
                    onChange={(e) => setPortalForm((p) => ({ ...p, currency: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    {TRAVEL_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Portal Auto-Commission Configuration */}
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-2">
                <div className="font-bold text-teal-900">
                  Ticket Commission Rule (Auto-Added to Balance)
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Commission Type
                    </label>
                    <select
                      value={portalForm.commissionType}
                      onChange={(e) =>
                        setPortalForm((p) => ({
                          ...p,
                          commissionType: e.target.value as 'none' | 'percent' | 'fixed',
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                    >
                      <option value="none">No Commission</option>
                      <option value="percent">Percentage (%) per Ticket</option>
                      <option value="fixed">Fixed Amount per Ticket</option>
                    </select>
                  </div>
                  {portalForm.commissionType !== 'none' && (
                    <div>
                      <label className="block font-semibold text-teal-800 mb-1">
                        {portalForm.commissionType === 'percent'
                          ? 'Commission (%)'
                          : `Amount (${portalForm.currency})`}
                      </label>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={portalForm.commissionValue}
                        onChange={(e) =>
                          setPortalForm((p) => ({
                            ...p,
                            commissionValue: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        placeholder={portalForm.commissionType === 'percent' ? 'e.g. 5' : 'e.g. 3'}
                        className="w-full px-2.5 py-2 rounded-lg border border-teal-300 bg-white font-mono-num font-bold"
                      />
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-teal-800">
                  {portalForm.commissionType === 'none'
                    ? 'This portal does not give commission on ticket issuance.'
                    : portalForm.commissionType === 'percent'
                      ? `${portalForm.commissionValue || 0}% commission will automatically be credited back to this portal balance whenever a ticket is issued.`
                      : `${formatTravelMoney(portalForm.currency, portalForm.commissionValue || 0)} commission will automatically be credited back to this portal balance per issued ticket.`}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {editingPortalId ? 'Current Balance' : 'Opening Balance'} ({portalForm.currency})
                </label>
                <input
                  type="number"
                  step="any"
                  value={portalForm.balance}
                  onChange={(e) =>
                    setPortalForm((p) => ({ ...p, balance: Number(e.target.value) || 0 }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={portalForm.notes}
                  onChange={(e) => setPortalForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Account ID / agent login note..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPortalModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Save Portal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Topup Portal Modal */}
      {topupPortal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitTopup}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Topup Balance — {topupPortal.portalName}
              </h3>
              <button
                type="button"
                onClick={() => setTopupPortal(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 grid grid-cols-2 gap-2 font-mono-num">
                <div>
                  <div className="text-[10px] text-slate-500 font-sans">Current Balance</div>
                  <strong className="text-slate-800">
                    {formatTravelMoney(topupPortal.currency, topupPortal.balance)}
                  </strong>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-500 font-sans">New Balance After Topup</div>
                  <strong className="text-emerald-700">
                    {formatTravelMoney(
                      topupPortal.currency,
                      (Number(topupPortal.balance) || 0) + (Number(topupForm.amount) || 0)
                    )}
                  </strong>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Topup Date</label>
                  <input
                    type="date"
                    value={topupForm.date}
                    onChange={(e) => setTopupForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Topup Amount ({topupPortal.currency}) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0.01}
                    required
                    value={topupForm.amount}
                    onChange={(e) =>
                      setTopupForm((p) => ({ ...p, amount: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-emerald-300 font-mono-num font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Paid Via</label>
                  <select
                    value={topupForm.paymentMethod}
                    onChange={(e) =>
                      setTopupForm((p) => ({ ...p, paymentMethod: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash in Hand">Cash in Hand</option>
                    <option value="Card">Card</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Reference / Slip #</label>
                  <input
                    type="text"
                    value={topupForm.referenceNo}
                    onChange={(e) => setTopupForm((p) => ({ ...p, referenceNo: e.target.value }))}
                    placeholder="Bank slip / Txn ID"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={topupForm.notes}
                  onChange={(e) => setTopupForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Optional note..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTopupPortal(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Add Topup
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Issue Ticket from Portal Modal (Auto-Commission + Service Charge) */}
      {issuePortal &&
        (() => {
          const cost = Number(issueForm.costAmount) || 0;
          const comm = issueAutoCommission;
          const svc = Number(issueForm.serviceCharge) || 0;
          const netDeducted = Math.max(0, cost - comm);
          const nextBal = (Number(issuePortal.balance) || 0) - netDeducted;
          const estProfit = (Number(issueForm.salePrice) || 0) + svc - netDeducted;

          return (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
              <form
                onSubmit={handleSubmitIssueTicket}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Issue Ticket — {issuePortal.portalName}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Rule: {formatPortalCommissionLabel(issuePortal)} · Commission is auto-credited
                      back to portal balance.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIssuePortal(null)}
                    className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-3 text-xs">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-center justify-between">
                    <span className="text-slate-600">Current Portal Balance:</span>
                    <strong className="font-mono-num text-emerald-700">
                      {formatTravelMoney(issuePortal.currency, issuePortal.balance)}
                    </strong>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Issue Date</label>
                      <input
                        type="date"
                        value={issueForm.date}
                        onChange={(e) => setIssueForm((p) => ({ ...p, date: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Airline</label>
                      <input
                        type="text"
                        value={issueForm.airlineName}
                        onChange={(e) =>
                          setIssueForm((p) => ({ ...p, airlineName: e.target.value }))
                        }
                        placeholder="e.g. Saudia, Flynas, PIA"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Flight Date</label>
                      <input
                        type="date"
                        value={issueForm.flightDate}
                        onChange={(e) =>
                          setIssueForm((p) => ({ ...p, flightDate: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3">
                      <label className="block font-semibold text-slate-700 mb-1">PNR</label>
                      <input
                        type="text"
                        value={issueForm.pnrCode}
                        onChange={(e) =>
                          setIssueForm((p) => ({ ...p, pnrCode: e.target.value }))
                        }
                        placeholder="ABC123"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num uppercase"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block font-semibold text-slate-700 mb-1">Ticket #</label>
                      <input
                        type="text"
                        value={issueForm.ticketNumber}
                        onChange={(e) =>
                          setIssueForm((p) => ({ ...p, ticketNumber: e.target.value }))
                        }
                        placeholder="065-1234567"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Departure</label>
                      <AirportInput
                        value={splitAirSector(issueForm.sector)[0]}
                        onChange={(code) => {
                          const [, arr] = splitAirSector(issueForm.sector);
                          setIssueForm((p) => ({
                            ...p,
                            sector: cleanAirSector(code, arr),
                          }));
                        }}
                        placeholder="e.g. MCT"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Arrival</label>
                      <AirportInput
                        value={splitAirSector(issueForm.sector)[1]}
                        onChange={(code) => {
                          const [dep] = splitAirSector(issueForm.sector);
                          setIssueForm((p) => ({
                            ...p,
                            sector: cleanAirSector(dep, code),
                          }));
                        }}
                        placeholder="e.g. JED"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Invoice / Ref #
                      </label>
                      <input
                        type="text"
                        value={issueForm.referenceNo}
                        onChange={(e) =>
                          setIssueForm((p) => ({ ...p, referenceNo: e.target.value }))
                        }
                        placeholder="INV-001"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Customer / PAX Name
                      </label>
                      <input
                        type="text"
                        value={issueForm.partyName}
                        onChange={(e) => setIssueForm((p) => ({ ...p, partyName: e.target.value }))}
                        placeholder="Passenger or Customer name"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                      <input
                        type="text"
                        value={issueForm.notes}
                        onChange={(e) => setIssueForm((p) => ({ ...p, notes: e.target.value }))}
                        placeholder="Baggage / class / remarks"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Ticket Cost ({issuePortal.currency}) *
                      </label>
                      <input
                        type="number"
                        step="any"
                        min={0.01}
                        required
                        value={issueForm.costAmount}
                        onChange={(e) =>
                          setIssueForm((p) => ({
                            ...p,
                            costAmount: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono-num font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-teal-800 mb-1">
                        Commission (+) ({issuePortal.currency})
                      </label>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={issueForm.commissionOverride !== null ? issueForm.commissionOverride : comm}
                        onChange={(e) =>
                          setIssueForm((p) => ({
                            ...p,
                            commissionOverride: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-teal-300 bg-teal-50/40 font-mono-num font-bold text-teal-800"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-indigo-800 mb-1">
                        Service Charge ({issuePortal.currency})
                      </label>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={issueForm.serviceCharge}
                        onChange={(e) =>
                          setIssueForm((p) => ({
                            ...p,
                            serviceCharge: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-indigo-200 font-mono-num font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-emerald-800 mb-1">
                        Ticket Sale ({issuePortal.currency})
                      </label>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={issueForm.salePrice}
                        onChange={(e) =>
                          setIssueForm((p) => ({
                            ...p,
                            salePrice: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-emerald-300 font-mono-num font-bold"
                      />
                    </div>
                  </div>

                  {/* Live Balance & Profit Summary */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-num">
                    <div>
                      <div className="text-[10px] text-slate-500">Net Portal Deduct</div>
                      <div className="font-bold text-rose-700">
                        −{formatTravelMoney(issuePortal.currency, netDeducted)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Auto Commission (+)</div>
                      <div className="font-bold text-teal-700">
                        +{formatTravelMoney(issuePortal.currency, comm)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Portal Balance After</div>
                      <div
                        className={`font-bold ${
                          nextBal >= 0 ? 'text-slate-900' : 'text-rose-600'
                        }`}
                      >
                        {formatTravelMoney(issuePortal.currency, nextBal)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Est. Net Profit</div>
                      <div
                        className={`font-bold ${
                          estProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {formatTravelMoney(issuePortal.currency, estProfit)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIssuePortal(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Deduct &amp; Issue Ticket
                  </button>
                </div>
              </form>
            </div>
          );
        })()}

      {/* Ticket Change / Modification Modal (Date Change, Extra Baggage, Service Charge) */}
      {changeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitTicketChange}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Ticket Change / Modification &amp; Service Charge
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChangeModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Portal *</label>
                  <select
                    required
                    value={changeForm.portalId}
                    onChange={(e) =>
                      setChangeForm((p) => ({ ...p, portalId: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    {portals.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.portalName} ({formatTravelMoney(pt.currency, pt.balance)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Change Type</label>
                  <select
                    value={changeForm.changeType}
                    onChange={(e) =>
                      setChangeForm((p) => ({
                        ...p,
                        changeType: e.target.value as TravelTicketChangeType,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-amber-50/40 font-semibold"
                  >
                    {CHANGE_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Change Date</label>
                  <input
                    type="date"
                    value={changeForm.date}
                    onChange={(e) => setChangeForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">PNR</label>
                  <input
                    type="text"
                    value={changeForm.pnrCode}
                    onChange={(e) => setChangeForm((p) => ({ ...p, pnrCode: e.target.value }))}
                    placeholder="ABC123"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Airline</label>
                  <input
                    type="text"
                    value={changeForm.airlineName}
                    onChange={(e) =>
                      setChangeForm((p) => ({ ...p, airlineName: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Departure</label>
                  <AirportInput
                    value={splitAirSector(changeForm.sector)[0]}
                    onChange={(code) => {
                      const [, arr] = splitAirSector(changeForm.sector);
                      setChangeForm((p) => ({
                        ...p,
                        sector: cleanAirSector(code, arr),
                      }));
                    }}
                    placeholder="e.g. MCT"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Arrival</label>
                  <AirportInput
                    value={splitAirSector(changeForm.sector)[1]}
                    onChange={(code) => {
                      const [dep] = splitAirSector(changeForm.sector);
                      setChangeForm((p) => ({
                        ...p,
                        sector: cleanAirSector(dep, code),
                      }));
                    }}
                    placeholder="e.g. JED"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">New Travel Date</label>
                  <input
                    type="date"
                    value={changeForm.flightDate}
                    onChange={(e) =>
                      setChangeForm((p) => ({ ...p, flightDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Customer / PAX</label>
                  <input
                    type="text"
                    value={changeForm.partyName}
                    onChange={(e) => setChangeForm((p) => ({ ...p, partyName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-rose-800 mb-1">
                    Portal Change Fee ({changeModalPortal?.currency || biz.currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={changeForm.portalFee}
                    onChange={(e) =>
                      setChangeForm((p) => ({
                        ...p,
                        portalFee: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-rose-200 font-mono-num font-bold"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">Deducted from portal</div>
                </div>
                <div>
                  <label className="block font-semibold text-indigo-800 mb-1">
                    Agency Service Charge ({changeModalPortal?.currency || biz.currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={changeForm.serviceCharge}
                    onChange={(e) =>
                      setChangeForm((p) => ({
                        ...p,
                        serviceCharge: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 font-mono-num font-bold"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">Your agency fee</div>
                </div>
                <div>
                  <label className="block font-semibold text-emerald-800 mb-1">
                    Customer Total ({changeModalPortal?.currency || biz.currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={
                      changeForm.customerChargeOverride !== null
                        ? changeForm.customerChargeOverride
                        : changeForm.portalFee + changeForm.serviceCharge
                    }
                    onChange={(e) =>
                      setChangeForm((p) => ({
                        ...p,
                        customerChargeOverride: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-emerald-300 font-mono-num font-bold"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">Billed to customer</div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Change Details / Extra Baggage Note
                </label>
                <input
                  type="text"
                  value={changeForm.notes}
                  onChange={(e) => setChangeForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="e.g. Date moved to 12 Dec · +10 KG Extra Bag added"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setChangeModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                Save Change &amp; Deduct Fee
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ticket Cancellation & Refund Modal (Refundable Fee Cut vs Non-Refundable) */}
      {cancelModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitTicketCancel}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Ban className="w-4 h-4 text-rose-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Ticket Cancellation &amp; Portal Refund
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Portal *</label>
                  <select
                    required
                    value={cancelForm.portalId}
                    onChange={(e) =>
                      setCancelForm((p) => ({ ...p, portalId: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    {portals.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.portalName} ({formatTravelMoney(pt.currency, pt.balance)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cancel Date</label>
                  <input
                    type="date"
                    value={cancelForm.date}
                    onChange={(e) => setCancelForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">PNR</label>
                  <input
                    type="text"
                    value={cancelForm.pnrCode}
                    onChange={(e) => setCancelForm((p) => ({ ...p, pnrCode: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Airline / Sector</label>
                  <input
                    type="text"
                    value={cancelForm.airlineName}
                    onChange={(e) =>
                      setCancelForm((p) => ({ ...p, airlineName: e.target.value }))
                    }
                    placeholder="Airline"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Customer / PAX</label>
                  <input
                    type="text"
                    value={cancelForm.partyName}
                    onChange={(e) => setCancelForm((p) => ({ ...p, partyName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
              </div>

              {/* Refund Policy Toggle */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setCancelForm((p) => ({
                      ...p,
                      isNonRefundable: false,
                      refundOverride: null,
                    }))
                  }
                  className={`px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                    !cancelForm.isNonRefundable
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <div className="font-bold">Refundable (Fee Cut)</div>
                  <div className="text-[11px] opacity-80">
                    Airline cuts fee &amp; returns remaining balance to portal
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCancelForm((p) => ({
                      ...p,
                      isNonRefundable: true,
                      refundOverride: null,
                    }))
                  }
                  className={`px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                    cancelForm.isNonRefundable
                      ? 'border-rose-500 bg-rose-50 text-rose-900'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <div className="font-bold">Non-Refundable</div>
                  <div className="text-[11px] opacity-80">
                    No amount returned by airline (0 added to portal)
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Original Ticket Cost
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={cancelForm.originalTicketCost}
                    onChange={(e) =>
                      setCancelForm((p) => ({
                        ...p,
                        originalTicketCost: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-rose-700 mb-1">
                    Airline Cancel Fee
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    disabled={cancelForm.isNonRefundable}
                    value={
                      cancelForm.isNonRefundable
                        ? cancelForm.originalTicketCost
                        : cancelForm.cancellationFee
                    }
                    onChange={(e) =>
                      setCancelForm((p) => ({
                        ...p,
                        cancellationFee: Math.max(0, Number(e.target.value) || 0),
                        refundOverride: null,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-rose-200 font-mono-num font-bold disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-800 mb-1">
                    Returned to Portal (+)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    disabled={cancelForm.isNonRefundable}
                    value={computedCancelRefund}
                    onChange={(e) =>
                      setCancelForm((p) => ({
                        ...p,
                        refundOverride: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50/40 font-mono-num font-bold text-emerald-800 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-indigo-800 mb-1">
                    Agency Svc Fee
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={cancelForm.serviceCharge}
                    onChange={(e) =>
                      setCancelForm((p) => ({
                        ...p,
                        serviceCharge: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 font-mono-num font-semibold"
                  />
                </div>
              </div>

              {cancelModalPortal && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between font-mono-num">
                  <span className="text-slate-600">
                    Portal Balance After Refund (+
                    {formatTravelMoney(cancelModalPortal.currency, computedCancelRefund)}):
                  </span>
                  <strong className="text-emerald-700">
                    {formatTravelMoney(
                      cancelModalPortal.currency,
                      (Number(cancelModalPortal.balance) || 0) + computedCancelRefund
                    )}
                  </strong>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cancellation Note</label>
                <input
                  type="text"
                  value={cancelForm.notes}
                  onChange={(e) => setCancelForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Reason / airline refund reference..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {cancelForm.isNonRefundable
                  ? 'Mark Non-Refundable Cancelled'
                  : 'Confirm Cancel & Credit Portal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
