import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  FileText,
  Filter,
  Link2,
  MoreVertical,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  DeliveryCompanyRecord,
  DocumentLinkEntry,
  InvoiceRecord,
  PartyRecord,
  PaymentLinkedTxn,
  PaymentRecord,
  PaymentSplit,
  PettyCashTransaction,
} from '../types';
import {
  computeDeliveryCompanyLedger,
  computeInvoiceDeliveryAmounts,
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  matchesFirmFilter,
  offsetDaysStr,
  todayStr,
  uid,
} from '../data/store';
import { isEditDeletePasscodeEnabled } from '../utils/transactionLocks';
import {
  computeDocumentPaymentStatus,
  findPettyCashWalletByMethod,
  getPettyCashSplitLabel,
} from '../utils/documentLinking';
import { PasscodePromptModal } from './PasscodePromptModal';
import {
  BUSINESS_MODULE_SOURCES,
  BusinessModuleSource,
  getExpenseBusinessSource,
  getInvoiceBusinessSource,
  getPaymentBusinessSource,
  getSalesDocBusinessSource,
} from './reports/reportUtils';
import {
  isInvoiceCod,
  isInvoiceCodDelivered,
} from '../utils/txAccounting';
import {
  convertTravelCurrency,
  DEFAULT_TRAVEL_RATES_PER_USD,
} from './TravelPackageModal';

const BUSINESS_BADGE_STYLE: Record<BusinessModuleSource, string> = {
  'Product Sale': 'bg-slate-100 text-slate-700 border-slate-200',
  'Travel Agency': 'bg-sky-50 text-sky-700 border-sky-200',
  'Printing Press': 'bg-amber-50 text-amber-700 border-amber-200',
  Restaurant: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Pizza Shop': 'bg-orange-50 text-orange-700 border-orange-200',
  Pharmacy: 'bg-teal-50 text-teal-700 border-teal-200',
};

interface PaymentsModuleProps {
  biz: BusinessProfile;
  direction: 'in' | 'out';
  activeUserId?: string;
  activeUserName?: string;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

type DatePreset = '30d' | 'all' | 'today' | '7d' | 'month' | 'custom';

interface LinkableTxnRow {
  txnId: string;
  source: 'invoice' | 'salesDoc' | 'expense' | 'travelSupplierBill';
  docType: string;
  businessUnit: BusinessModuleSource;
  date: string;
  refNo: string;
  total: number;
  balance: number;
}

function formatDateSlash(iso: string): string {
  if (!iso) return '-';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatDateUS(iso: string): string {
  if (!iso) return '-';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[1]}/${parts[2]}/${parts[0]}`;
}

function classifyPaymentMode(pay: PaymentRecord, bankNames: Set<string>): 'cash' | 'bank' | 'other' {
  const splits = pay.paymentSplits || [];
  if (splits.length > 0) {
    const hasBank = splits.some(
      (s) => s.method.toLowerCase() === 'bank' || bankNames.has(s.method.toLowerCase())
    );
    const hasCash = splits.some((s) => s.method.toLowerCase() === 'cash');
    if (hasBank && !hasCash) return 'bank';
    if (hasCash && !hasBank) return 'cash';
    if (hasBank) return 'bank';
    return 'other';
  }
  const raw = (pay.payMode || pay.note || 'cash').toLowerCase();
  if (raw === 'cash') return 'cash';
  if (raw === 'bank' || bankNames.has(raw)) return 'bank';
  if (raw === 'card' || raw === 'cheque') return 'other';
  return 'cash';
}

function getPaymentBadgeLabel(pay: PaymentRecord, bankNames: Set<string>): string {
  const splits = pay.paymentSplits || [];
  if (splits.length > 1) {
    return splits.map((s) => s.method).join(' + ');
  }
  if (splits.length === 1) {
    const m = splits[0].method;
    if (bankNames.has(m.toLowerCase())) return `bank (${m})`;
    return m.toLowerCase();
  }
  const raw = (pay.payMode || '').trim();
  if (raw) {
    if (bankNames.has(raw.toLowerCase())) return `bank (${raw})`;
    return raw.toLowerCase();
  }
  return 'cash';
}

function getInvoiceEffectivePaid(inv: InvoiceRecord): number {
  if (isInvoiceCodDelivered(inv)) return inv.grandTotal;
  return typeof inv.paidAmount === 'number'
    ? inv.paidAmount
    : inv.payMode === 'cash'
      ? inv.grandTotal
      : 0;
}

function getSupplierPayableBalance(p: PartyRecord): number {
  if (p.type === 'both') return Math.max(0, Number((-p.balance).toFixed(2)));
  if (p.type === 'supplier') return Math.max(0, Number(p.balance.toFixed(2)));
  return 0;
}

function getCustomerReceivableBalance(p: PartyRecord): number {
  if (p.type === 'supplier') return 0;
  return Math.max(0, Number(p.balance.toFixed(2)));
}

export const PaymentsModule: React.FC<PaymentsModuleProps> = ({
  biz,
  direction,
  activeUserId,
  activeUserName,
  onUpdateBiz,
}) => {
  const isIn = direction === 'in';
  const targetType: 'Received' | 'Paid' = isIn ? 'Received' : 'Paid';

  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const defaultFirm = useMemo(() => getDefaultFirm(biz), [biz]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [firmFilter, setFirmFilter] = useState('all');
  const [businessFilter, setBusinessFilter] = useState<'all' | BusinessModuleSource>('all');
  const [partyFilter, setPartyFilter] = useState('all');
  const [amountFilter, setAmountFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('30d');
  const [fromDate, setFromDate] = useState(() => offsetDaysStr(-30));
  const [toDate, setToDate] = useState(() => todayStr());

  // Row menus & printing
  const [openMenuId, setOpenMenuId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [printingPayment, setPrintingPayment] = useState<PaymentRecord | null>(null);

  // Payment Form Modal (New / Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(todayStr());
  const [formPartyId, setFormPartyId] = useState('');
  const [formPartyName, setFormPartyName] = useState('');
  const [formDeliveryCompanyId, setFormDeliveryCompanyId] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [partyDropdownOpen, setPartyDropdownOpen] = useState(false);
  const [partyKindFilter, setPartyKindFilter] = useState<'all' | 'parties' | 'delivery'>('all');
  const [formSplits, setFormSplits] = useState<PaymentSplit[]>([
    { id: uid(), method: 'Cash', amount: 0 },
  ]);
  const [formReference, setFormReference] = useState('');
  const [formReceiptNo, setFormReceiptNo] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formFirmId, setFormFirmId] = useState('');
  const [formLinkedTxns, setFormLinkedTxns] = useState<PaymentLinkedTxn[]>([]);
  const [formError, setFormError] = useState('');

  // Link Payment to Txns Modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkFilterType, setLinkFilterType] = useState('all');
  const [linkSearch, setLinkSearch] = useState('');
  const [linkDraftAmounts, setLinkDraftAmounts] = useState<Record<string, number>>({});
  const [inViewTab, setInViewTab] = useState<'payments' | 'receivables'>('payments');
  const [inReceivableFilter, setInReceivableFilter] = useState<'all' | BusinessModuleSource>('all');
  const [outViewTab, setOutViewTab] = useState<'payments' | 'payables'>('payments');
  const [outPayableFilter, setOutPayableFilter] = useState<'all' | BusinessModuleSource>('all');
  const [partyPickerFilter, setPartyPickerFilter] = useState<'all' | 'due' | BusinessModuleSource>('all');
  const [passcodeChallenge, setPasscodeChallenge] = useState<{
    title: string;
    description: string;
    actionLabel: string;
    run: () => void;
  } | null>(null);

  useEffect(() => {
    setOpenMenuId('');
    setConfirmDeleteId('');
    setPartyPickerFilter('all');
  }, [direction]);

  const handleDatePresetChange = (preset: DatePreset) => {
    setDatePreset(preset);
    const today = todayStr();
    if (preset === '30d') {
      setFromDate(offsetDaysStr(-30));
      setToDate(today);
    } else if (preset === '7d') {
      setFromDate(offsetDaysStr(-7));
      setToDate(today);
    } else if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'month') {
      setFromDate(`${today.slice(0, 8)}01`);
      setToDate(today);
    } else if (preset === 'all') {
      setFromDate('');
      setToDate('');
    }
  };

  const bankNameSet = useMemo(
    () => new Set(biz.banks.map((b) => b.name.toLowerCase())),
    [biz.banks]
  );

  // All payments of current direction (Payment In vs Payment Out)
  const dirPayments = useMemo(
    () => biz.payments.filter((p) => p.type === targetType),
    [biz.payments, targetType]
  );

  const deliveryLedger = useMemo(() => computeDeliveryCompanyLedger(biz), [biz]);

  // Party options for filter dropdown (including Delivery Companies for Payment In)
  const filterPartyOptions = useMemo(() => {
    const names = new Map<string, string>();
    biz.parties.forEach((p) => names.set(p.id, p.name));
    if (isIn) {
      (biz.deliveryCompanies || []).forEach((c) => {
        names.set(`delco:${c.id}`, `${c.companyName} (Delivery Co.)`);
      });
    }
    dirPayments.forEach((p) => {
      if (p.deliveryCompanyId) {
        names.set(`delco:${p.deliveryCompanyId}`, `${p.deliveryCompanyName || p.partyName} (Delivery Co.)`);
      } else if (p.partyId && p.partyName) {
        names.set(p.partyId, p.partyName);
      } else if (p.partyName) {
        names.set(p.partyName, p.partyName);
      }
    });
    return Array.from(names.entries()).map(([id, name]) => ({ id, name }));
  }, [biz.parties, biz.deliveryCompanies, dirPayments, isIn]);

  // Filtered payments list
  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const amtQ = amountFilter.trim();

    return [...dirPayments]
      .filter((p) => {
        if (!matchesFirmFilter(p, firmFilter, firms)) return false;
        if (businessFilter !== 'all' && getPaymentBusinessSource(p, biz) !== businessFilter) {
          return false;
        }
        if (datePreset !== 'all') {
          if (fromDate && p.date < fromDate) return false;
          if (toDate && p.date > toDate) return false;
        }
        if (partyFilter !== 'all') {
          if (partyFilter.startsWith('delco:')) {
            const targetCoId = partyFilter.slice(6);
            const coObj = (biz.deliveryCompanies || []).find((c) => c.id === targetCoId);
            const matchCoId = p.deliveryCompanyId === targetCoId;
            const matchCoName =
              coObj && !p.partyId && p.partyName.toLowerCase() === coObj.companyName.toLowerCase();
            if (!matchCoId && !matchCoName) return false;
          } else {
            const matchedParty = filterPartyOptions.find((o) => o.id === partyFilter);
            const matchId = p.partyId === partyFilter;
            const matchName =
              matchedParty && p.partyName.toLowerCase() === matchedParty.name.toLowerCase();
            if (!matchId && !matchName) return false;
          }
        }
        if (modeFilter !== 'all') {
          const cat = classifyPaymentMode(p, bankNameSet);
          if (modeFilter === 'cash' && cat !== 'cash') return false;
          if (modeFilter === 'bank' && cat !== 'bank') return false;
          if (modeFilter !== 'cash' && modeFilter !== 'bank') {
            const splits = p.paymentSplits || [];
            const matchMethod =
              splits.some((s) => s.method.toLowerCase() === modeFilter.toLowerCase()) ||
              (p.payMode || '').toLowerCase() === modeFilter.toLowerCase();
            if (!matchMethod) return false;
          }
        }
        if (amtQ) {
          if (!String(p.amount).includes(amtQ)) return false;
        }
        if (q) {
          const hit =
            (p.receiptNo || '').toLowerCase().includes(q) ||
            (p.reference || '').toLowerCase().includes(q) ||
            p.partyName.toLowerCase().includes(q) ||
            (p.note || '').toLowerCase().includes(q) ||
            getPaymentBusinessSource(p, biz).toLowerCase().includes(q) ||
            (p.linkedTxns || []).some((lt) => lt.refNo.toLowerCase().includes(q));
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    dirPayments,
    biz,
    firmFilter,
    firms,
    businessFilter,
    datePreset,
    fromDate,
    toDate,
    partyFilter,
    filterPartyOptions,
    modeFilter,
    bankNameSet,
    amountFilter,
    searchQuery,
  ]);

  // Summary totals (based on filtered rows)
  const totals = useMemo(() => {
    let total = 0;
    let cash = 0;
    let bank = 0;
    filteredPayments.forEach((p) => {
      total += Number(p.amount) || 0;
      const splits = p.paymentSplits || [];
      if (splits.length > 0) {
        splits.forEach((s) => {
          const m = s.method.toLowerCase();
          if (m === 'cash') cash += Number(s.amount) || 0;
          else if (m === 'bank' || bankNameSet.has(m)) bank += Number(s.amount) || 0;
        });
      } else {
        const cls = classifyPaymentMode(p, bankNameSet);
        if (cls === 'cash') cash += Number(p.amount) || 0;
        else if (cls === 'bank') bank += Number(p.amount) || 0;
      }
    });
    return { total, cash, bank };
  }, [filteredPayments, bankNameSet]);

  // Infer all business modules linked to each party across notes, groups, invoices & salesDocs
  const partyBusinessHints = useMemo(() => {
    const byId = new Map<string, Set<BusinessModuleSource>>();
    const byName = new Map<string, Set<BusinessModuleSource>>();
    const groupTextById = new Map<string, string>();
    (biz.partyGroups || []).forEach((g) => {
      groupTextById.set(g.id, `${g.name || ''} ${g.description || ''}`);
    });

    const addHint = (pid: string | undefined, pname: string | undefined, src: BusinessModuleSource) => {
      if (pid) {
        if (!byId.has(pid)) byId.set(pid, new Set());
        byId.get(pid)!.add(src);
      }
      const norm = (pname || '').trim().toLowerCase();
      if (norm) {
        if (!byName.has(norm)) byName.set(norm, new Set());
        byName.get(norm)!.add(src);
      }
    };

    const detectTextSources = (txt: string): BusinessModuleSource[] => {
      const found: BusinessModuleSource[] = [];
      if (/pizza/i.test(txt)) found.push('Pizza Shop');
      if (/restaurant|kitchen/i.test(txt) && !/pizza/i.test(txt)) found.push('Restaurant');
      if (/travel|airline|visa|umrah|hotel|booking/i.test(txt)) found.push('Travel Agency');
      if (/printing|print job|press|flex|offset/i.test(txt)) found.push('Printing Press');
      if (/pharmacy|medicine|medical|pharma/i.test(txt)) found.push('Pharmacy');
      return found;
    };

    biz.parties.forEach((p) => {
      const groupTxt = p.groupId ? groupTextById.get(p.groupId) || '' : '';
      const combined = `${p.notes || ''} ${p.billingAddress || ''} ${groupTxt}`;
      detectTextSources(combined).forEach((src) => addHint(p.id, p.name, src));
    });

    biz.invoices.forEach((inv) => {
      if (inv.status === 'Cancelled') return;
      const src = getInvoiceBusinessSource(inv, biz);
      addHint(inv.partyId, inv.partyName, src);
    });

    (biz.salesDocs || []).forEach((doc) => {
      if (doc.status === 'Cancelled') return;
      const src = getSalesDocBusinessSource(doc, biz);
      addHint(doc.partyId, doc.partyName, src);
    });

    return { byId, byName };
  }, [biz]);

  const getPartyBusinessSources = (p: PartyRecord): BusinessModuleSource[] => {
    const combined = new Set<BusinessModuleSource>();
    partyBusinessHints.byId.get(p.id)?.forEach((s) => combined.add(s));
    partyBusinessHints.byName.get(p.name.trim().toLowerCase())?.forEach((s) => combined.add(s));
    if (combined.size === 0) combined.add('Product Sale');
    return Array.from(combined);
  };

  const supplierPayablesSummary = useMemo(() => {
    const unpaidBills = biz.invoices
      .filter((inv) => {
        if (inv.type !== 'purchase' || inv.status === 'Cancelled') return false;
        const paid = getInvoiceEffectivePaid(inv);
        return inv.grandTotal - paid > 0.01;
      })
      .map((inv) => {
        const paid = getInvoiceEffectivePaid(inv);
        const due = Math.max(0, Number((inv.grandTotal - paid).toFixed(2)));
        const pNameLower = (inv.partyName || '').trim().toLowerCase();
        const partyObj = biz.parties.find(
          (p) =>
            (inv.partyId && p.id === inv.partyId) ||
            (pNameLower && p.name.trim().toLowerCase() === pNameLower)
        );
        const businessSource = getInvoiceBusinessSource(inv, biz);
        return {
          inv,
          paid,
          due,
          partyObj,
          businessSource,
        };
      })
      .sort((a, b) => b.inv.date.localeCompare(a.inv.date));

    const supplierRows = biz.parties
      .filter((p) => p.type !== 'customer')
      .map((sup) => {
        const supNameLower = sup.name.trim().toLowerCase();
        const myUnpaid = unpaidBills.filter(
          (ub) =>
            (ub.inv.partyId && ub.inv.partyId === sup.id) ||
            (ub.inv.partyName || '').trim().toLowerCase() === supNameLower
        );
        const unpaidBillsTotal = Number(
          myUnpaid.reduce((s, ub) => s + ub.due, 0).toFixed(2)
        );
        const ledgerPayable = getSupplierPayableBalance(sup);
        const srcSet = new Set<BusinessModuleSource>();
        myUnpaid.forEach((ub) => srcSet.add(ub.businessSource));
        partyBusinessHints.byId.get(sup.id)?.forEach((s) => srcSet.add(s));
        partyBusinessHints.byName.get(supNameLower)?.forEach((s) => srcSet.add(s));
        if (srcSet.size === 0) srcSet.add('Product Sale');
        return {
          supplier: sup,
          businessSources: Array.from(srcSet),
          unpaidBills: myUnpaid,
          unpaidCount: myUnpaid.length,
          unpaidBillsTotal,
          ledgerPayable,
          effectiveDue: Math.max(ledgerPayable, unpaidBillsTotal),
        };
      })
      .sort((a, b) => b.effectiveDue - a.effectiveDue || a.supplier.name.localeCompare(b.supplier.name));

    const travelRates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
    const pendingTravelBills = (biz.travelSupplierBills || [])
      .map((bill) => {
        const cost = Number(bill.totalCost) || 0;
        const paid = Number(bill.paidAmount) || 0;
        const rawDue = Math.max(0, Number((cost - paid).toFixed(2)));
        if (rawDue <= 0.01) return null;
        const cur = bill.currency || biz.currency || 'OMR';
        const dueInBiz = Number(
          convertTravelCurrency(rawDue, cur, biz.currency, travelRates).toFixed(2)
        );
        return {
          bill,
          currency: cur,
          totalCost: cost,
          paidAmount: paid,
          rawDue,
          dueInBiz,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => (b.bill.date || '').localeCompare(a.bill.date || ''));

    const bizBillCounts = Object.fromEntries(
      BUSINESS_MODULE_SOURCES.map((s) => [s, 0])
    ) as Record<BusinessModuleSource, number>;
    unpaidBills.forEach((ub) => {
      bizBillCounts[ub.businessSource] = (bizBillCounts[ub.businessSource] || 0) + 1;
    });
    bizBillCounts['Travel Agency'] =
      (bizBillCounts['Travel Agency'] || 0) + pendingTravelBills.length;

    const totalUnpaidDue =
      unpaidBills.reduce((s, b) => s + b.due, 0) +
      pendingTravelBills.reduce((s, tb) => s + tb.dueInBiz, 0);
    const totalSupplierPayable =
      supplierRows.reduce((s, r) => s + r.effectiveDue, 0) +
      pendingTravelBills.reduce((s, tb) => s + tb.dueInBiz, 0);

    return {
      unpaidBills,
      pendingTravelBills,
      supplierRows,
      bizBillCounts,
      totalUnpaidDue,
      totalSupplierPayable,
    };
  }, [biz, partyBusinessHints]);

  const customerReceivablesSummary = useMemo(() => {
    const unpaidBills = biz.invoices
      .filter((inv) => {
        if (inv.type !== 'sale' || inv.status === 'Cancelled') return false;
        if (
          isInvoiceCod(inv) &&
          (inv.deliveryStatus === 'delivered' || inv.deliveryStatus === 'returned')
        ) {
          return false;
        }
        const paid = getInvoiceEffectivePaid(inv);
        return inv.grandTotal - paid > 0.01;
      })
      .map((inv) => {
        const paid = getInvoiceEffectivePaid(inv);
        const due = Math.max(0, Number((inv.grandTotal - paid).toFixed(2)));
        const pNameLower = (inv.partyName || '').trim().toLowerCase();
        const partyObj = biz.parties.find(
          (p) =>
            (inv.partyId && p.id === inv.partyId) ||
            (pNameLower && p.name.trim().toLowerCase() === pNameLower)
        );
        const businessSource = getInvoiceBusinessSource(inv, biz);
        return {
          inv,
          paid,
          due,
          partyObj,
          businessSource,
        };
      })
      .sort((a, b) => b.inv.date.localeCompare(a.inv.date));

    const customerRows = biz.parties
      .filter((p) => p.type !== 'supplier')
      .map((cust) => {
        const custNameLower = cust.name.trim().toLowerCase();
        const myUnpaid = unpaidBills.filter(
          (ub) =>
            (ub.inv.partyId && ub.inv.partyId === cust.id) ||
            (ub.inv.partyName || '').trim().toLowerCase() === custNameLower
        );
        const unpaidBillsTotal = Number(
          myUnpaid.reduce((s, ub) => s + ub.due, 0).toFixed(2)
        );
        const ledgerReceivable = getCustomerReceivableBalance(cust);
        const srcSet = new Set<BusinessModuleSource>();
        myUnpaid.forEach((ub) => srcSet.add(ub.businessSource));
        partyBusinessHints.byId.get(cust.id)?.forEach((s) => srcSet.add(s));
        partyBusinessHints.byName.get(custNameLower)?.forEach((s) => srcSet.add(s));
        if (srcSet.size === 0) srcSet.add('Product Sale');
        return {
          customer: cust,
          businessSources: Array.from(srcSet),
          unpaidBills: myUnpaid,
          unpaidCount: myUnpaid.length,
          unpaidBillsTotal,
          ledgerReceivable,
          effectiveDue: Math.max(ledgerReceivable, unpaidBillsTotal),
        };
      })
      .sort((a, b) => b.effectiveDue - a.effectiveDue || a.customer.name.localeCompare(b.customer.name));

    const pendingDeliveryCos = (biz.deliveryCompanies || [])
      .map((company) => ({
        company,
        stats: deliveryLedger[company.id],
      }))
      .filter((entry) => (entry.stats?.balance || 0) > 0.01);

    const bizBillCounts = Object.fromEntries(
      BUSINESS_MODULE_SOURCES.map((s) => [s, 0])
    ) as Record<BusinessModuleSource, number>;
    unpaidBills.forEach((ub) => {
      bizBillCounts[ub.businessSource] = (bizBillCounts[ub.businessSource] || 0) + 1;
    });

    const totalUnpaidDue = unpaidBills.reduce((s, b) => s + b.due, 0);
    const totalCustomerReceivable = customerRows.reduce((s, r) => s + r.effectiveDue, 0);
    const totalDeliveryCodReceivable = pendingDeliveryCos.reduce(
      (s, entry) => s + (entry.stats?.balance || 0),
      0
    );

    return {
      unpaidBills,
      customerRows,
      pendingDeliveryCos,
      bizBillCounts,
      totalUnpaidDue,
      totalCustomerReceivable,
      totalDeliveryCodReceivable,
    };
  }, [biz, partyBusinessHints, deliveryLedger]);

  // Parties searchable dropdown inside modal (for both Customers & Suppliers across all businesses)
  const selectableParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    return biz.parties.filter((p) => {
      const roleMatch = isIn ? p.type !== 'supplier' : p.type !== 'customer';
      if (!q) {
        if (!roleMatch) return false;
        if (partyPickerFilter === 'due') {
          if (isIn) {
            const row = customerReceivablesSummary.customerRows.find((r) => r.customer.id === p.id);
            if (!row || row.effectiveDue <= 0.01) return false;
          } else {
            const row = supplierPayablesSummary.supplierRows.find((r) => r.supplier.id === p.id);
            if (!row || row.effectiveDue <= 0.01) return false;
          }
        } else if (partyPickerFilter !== 'all') {
          const sources = isIn
            ? customerReceivablesSummary.customerRows.find((r) => r.customer.id === p.id)?.businessSources
            : supplierPayablesSummary.supplierRows.find((r) => r.supplier.id === p.id)?.businessSources;
          const partySources = sources || getPartyBusinessSources(p);
          if (!partySources.includes(partyPickerFilter)) return false;
        }
      }
      const textMatch =
        !q || p.name.toLowerCase().includes(q) || (p.phone || '').toLowerCase().includes(q);
      return q ? textMatch : roleMatch;
    });
  }, [
    biz.parties,
    partySearch,
    isIn,
    partyPickerFilter,
    supplierPayablesSummary,
    customerReceivablesSummary,
    partyBusinessHints,
  ]);

  // Delivery Companies searchable inside Payment In modal
  const selectableDeliveryCompanies = useMemo(() => {
    if (!isIn) return [];
    const q = partySearch.trim().toLowerCase();
    return (biz.deliveryCompanies || []).filter((c) => {
      if (c.active === false && c.id !== formDeliveryCompanyId) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        (c.contactPerson || '').toLowerCase().includes(q) ||
        (c.contactNumber || '').toLowerCase().includes(q)
      );
    });
  }, [biz.deliveryCompanies, partySearch, isIn, formDeliveryCompanyId]);

  const nextReceiptNumber = (): string => {
    const numericNos = dirPayments
      .map((p) => parseInt(String(p.receiptNo || ''), 10))
      .filter((n) => !Number.isNaN(n) && n > 0);
    const maxNo = numericNos.length > 0 ? Math.max(...numericNos) : dirPayments.length;
    return String(maxNo + 1);
  };

  const openNewModal = () => {
    setEditingPayment(null);
    setFormAmount('');
    setFormDate(todayStr());
    setFormPartyId('');
    setFormPartyName('');
    setFormDeliveryCompanyId('');
    setPartySearch('');
    setPartyKindFilter('all');
    setPartyPickerFilter('all');
    setPartyDropdownOpen(false);
    setFormSplits([{ id: uid(), method: 'Cash', amount: 0 }]);
    setFormReference('');
    setFormReceiptNo(nextReceiptNumber());
    setFormNote('');
    setFormFirmId(defaultFirm.id);
    setFormLinkedTxns([]);
    setFormError('');
    setModalOpen(true);
  };

  const openPayInForCustomer = (party: PartyRecord, focusInv?: InvoiceRecord) => {
    const row = customerReceivablesSummary.customerRows.find((r) => r.customer.id === party.id);
    const linked: PaymentLinkedTxn[] = [];
    let defaultAmt = 0;

    if (focusInv) {
      const paid = getInvoiceEffectivePaid(focusInv);
      const due = Math.max(0, Number((focusInv.grandTotal - paid).toFixed(2)));
      if (due > 0.01) {
        linked.push({
          txnId: focusInv.id,
          source: 'invoice',
          docType: 'sale_invoice',
          refNo: focusInv.invNo,
          amount: due,
        });
        defaultAmt = due;
      }
    } else if (row && row.unpaidBills.length > 0) {
      row.unpaidBills.forEach((ub) => {
        linked.push({
          txnId: ub.inv.id,
          source: 'invoice',
          docType: 'sale_invoice',
          refNo: ub.inv.invNo,
          amount: ub.due,
        });
      });
      defaultAmt = row.unpaidBillsTotal;
    } else if (row && row.ledgerReceivable > 0.01) {
      defaultAmt = row.ledgerReceivable;
    } else {
      defaultAmt = getCustomerReceivableBalance(party);
    }

    const bizTag = focusInv ? getInvoiceBusinessSource(focusInv, biz) : '';
    setEditingPayment(null);
    setFormAmount(defaultAmt > 0 ? String(Number(defaultAmt.toFixed(2))) : '');
    setFormDate(todayStr());
    setFormPartyId(party.id);
    setFormPartyName(party.name);
    setFormDeliveryCompanyId('');
    setPartySearch('');
    setPartyKindFilter('all');
    setPartyPickerFilter('all');
    setPartyDropdownOpen(false);
    setFormSplits([{ id: uid(), method: 'Cash', amount: Number(defaultAmt.toFixed(2)) || 0 }]);
    setFormReference('');
    setFormReceiptNo(nextReceiptNumber());
    setFormNote(
      focusInv
        ? `Payment received against ${bizTag} Inv #${focusInv.invNo} (${party.name})`
        : linked.length > 0
          ? `Customer receipt (${linked.map((l) => `#${l.refNo}`).join(', ')})`
          : `Customer account receipt (${party.name})`
    );
    setFormFirmId(focusInv?.firmId || defaultFirm.id);
    setFormLinkedTxns(linked);
    setFormError('');
    setModalOpen(true);
  };

  const openPayInForWalkInInv = (inv: InvoiceRecord) => {
    const paid = getInvoiceEffectivePaid(inv);
    const due = Math.max(0, Number((inv.grandTotal - paid).toFixed(2)));
    const bizTag = getInvoiceBusinessSource(inv, biz);
    setEditingPayment(null);
    setFormAmount(due > 0 ? String(due) : '');
    setFormDate(todayStr());
    setFormPartyId(inv.partyId || '');
    setFormPartyName(inv.partyName || 'Walk-in Customer');
    setFormDeliveryCompanyId('');
    setPartySearch('');
    setPartyKindFilter('all');
    setPartyPickerFilter('all');
    setPartyDropdownOpen(false);
    setFormSplits([{ id: uid(), method: 'Cash', amount: due }]);
    setFormReference('');
    setFormReceiptNo(nextReceiptNumber());
    setFormNote(`Payment received against ${bizTag} Inv #${inv.invNo}`);
    setFormFirmId(inv.firmId || defaultFirm.id);
    setFormLinkedTxns([
      {
        txnId: inv.id,
        source: 'invoice',
        docType: 'sale_invoice',
        refNo: inv.invNo,
        amount: due,
      },
    ]);
    setFormError('');
    setModalOpen(true);
  };

  const openPayInForDeliveryCompany = (company: DeliveryCompanyRecord) => {
    const stats = deliveryLedger[company.id];
    const bal = Math.max(0, Number((stats?.balance || 0).toFixed(2)));
    const linked: PaymentLinkedTxn[] = [];
    (stats?.invoices || []).forEach((row) => {
      if (row.status === 'returned') return;
      const due = Math.max(0, Number((row.payableAmount - row.courierPaid).toFixed(2)));
      if (due > 0.01) {
        linked.push({
          txnId: row.inv.id,
          source: 'invoice',
          docType: 'delivery_cod',
          refNo: `${row.inv.invNo} (${row.inv.partyName})`,
          amount: due,
        });
      }
    });
    setEditingPayment(null);
    setFormAmount(bal > 0 ? String(bal) : '');
    setFormDate(todayStr());
    setFormPartyId('');
    setFormPartyName(company.companyName);
    setFormDeliveryCompanyId(company.id);
    setPartySearch('');
    setPartyKindFilter('all');
    setPartyPickerFilter('all');
    setPartyDropdownOpen(false);
    setFormSplits([{ id: uid(), method: 'Cash', amount: bal }]);
    setFormReference('');
    setFormReceiptNo(nextReceiptNumber());
    setFormNote(`COD recovery from ${company.companyName}`);
    setFormFirmId(defaultFirm.id);
    setFormLinkedTxns(linked);
    setFormError('');
    setModalOpen(true);
  };

  const openPayOutForSupplier = (party: PartyRecord, focusInv?: InvoiceRecord) => {
    const supNameLower = party.name.trim().toLowerCase();
    const row = supplierPayablesSummary.supplierRows.find((r) => r.supplier.id === party.id);
    const linked: PaymentLinkedTxn[] = [];
    let defaultAmt = 0;

    if (focusInv) {
      const paid = getInvoiceEffectivePaid(focusInv);
      const due = Math.max(0, Number((focusInv.grandTotal - paid).toFixed(2)));
      if (due > 0.01) {
        linked.push({
          txnId: focusInv.id,
          source: 'invoice',
          docType: 'purchase_invoice',
          refNo: focusInv.invNo,
          amount: due,
        });
        defaultAmt = due;
      }
    } else if (row && row.unpaidBills.length > 0) {
      row.unpaidBills.forEach((ub) => {
        linked.push({
          txnId: ub.inv.id,
          source: 'invoice',
          docType: 'purchase_invoice',
          refNo: ub.inv.invNo,
          amount: ub.due,
        });
      });
      defaultAmt = row.unpaidBillsTotal;
    } else if (row && row.ledgerPayable > 0.01) {
      defaultAmt = row.ledgerPayable;
    } else if (supNameLower) {
      defaultAmt = getSupplierPayableBalance(party);
    }

    const bizTag = focusInv ? getInvoiceBusinessSource(focusInv, biz) : '';
    setEditingPayment(null);
    setFormAmount(defaultAmt > 0 ? String(Number(defaultAmt.toFixed(2))) : '');
    setFormDate(todayStr());
    setFormPartyId(party.id);
    setFormPartyName(party.name);
    setFormDeliveryCompanyId('');
    setPartySearch('');
    setPartyKindFilter('all');
    setPartyPickerFilter('all');
    setPartyDropdownOpen(false);
    setFormSplits([{ id: uid(), method: 'Cash', amount: Number(defaultAmt.toFixed(2)) || 0 }]);
    setFormReference('');
    setFormReceiptNo(nextReceiptNumber());
    setFormNote(
      focusInv
        ? `Payment against ${bizTag} Bill #${focusInv.invNo} (${party.name})`
        : linked.length > 0
          ? `Supplier payment (${linked.map((l) => `#${l.refNo}`).join(', ')})`
          : `Supplier account payment (${party.name})`
    );
    setFormFirmId(focusInv?.firmId || defaultFirm.id);
    setFormLinkedTxns(linked);
    setFormError('');
    setModalOpen(true);
  };

  const openPayOutForWalkInBill = (inv: InvoiceRecord) => {
    const paid = getInvoiceEffectivePaid(inv);
    const due = Math.max(0, Number((inv.grandTotal - paid).toFixed(2)));
    const bizTag = getInvoiceBusinessSource(inv, biz);
    setEditingPayment(null);
    setFormAmount(due > 0 ? String(due) : '');
    setFormDate(todayStr());
    setFormPartyId(inv.partyId || '');
    setFormPartyName(inv.partyName || 'Cash Supplier');
    setFormDeliveryCompanyId('');
    setPartySearch('');
    setPartyKindFilter('all');
    setPartyPickerFilter('all');
    setPartyDropdownOpen(false);
    setFormSplits([{ id: uid(), method: 'Cash', amount: due }]);
    setFormReference('');
    setFormReceiptNo(nextReceiptNumber());
    setFormNote(`Payment against ${bizTag} Bill #${inv.invNo}`);
    setFormFirmId(inv.firmId || defaultFirm.id);
    setFormLinkedTxns([
      {
        txnId: inv.id,
        source: 'invoice',
        docType: 'purchase_invoice',
        refNo: inv.invNo,
        amount: due,
      },
    ]);
    setFormError('');
    setModalOpen(true);
  };

  const openPayOutForTravelSupplierBill = (
    entry: (typeof supplierPayablesSummary.pendingTravelBills)[number]
  ) => {
    const { bill, currency, dueInBiz } = entry;
    const dueStr = dueInBiz > 0 ? String(dueInBiz) : '';
    setEditingPayment(null);
    setFormAmount(dueStr);
    setFormDate(todayStr());
    setFormPartyId('');
    setFormPartyName(bill.supplierName || 'Travel Supplier');
    setFormDeliveryCompanyId('');
    setPartySearch('');
    setPartyKindFilter('all');
    setPartyPickerFilter('all');
    setPartyDropdownOpen(false);
    setFormSplits([{ id: uid(), method: 'Cash', amount: dueInBiz }]);
    setFormReference(bill.invoiceNo || '');
    setFormReceiptNo(nextReceiptNumber());
    setFormNote(
      `Travel ${bill.category.toUpperCase()} payment — ${bill.supplierName}${bill.invoiceNo ? ` (${bill.invoiceNo})` : ''} [${currency}]`
    );
    setFormFirmId(defaultFirm.id);
    setFormLinkedTxns([
      {
        txnId: bill.id,
        source: 'travelSupplierBill',
        docType: bill.category,
        refNo: bill.invoiceNo || bill.packageName || bill.supplierName,
        amount: dueInBiz,
      },
    ]);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (pay: PaymentRecord) => {
    setEditingPayment(pay);
    setFormAmount(String(pay.amount));
    setFormDate(pay.date);
    setFormPartyId(pay.partyId);
    setFormPartyName(pay.partyName);
    setFormDeliveryCompanyId(pay.deliveryCompanyId || '');
    setPartySearch('');
    setPartyKindFilter('all');
    setPartyPickerFilter('all');
    setPartyDropdownOpen(false);
    setFormSplits(
      pay.paymentSplits && pay.paymentSplits.length > 0
        ? pay.paymentSplits.map((s) => ({ ...s }))
        : [{ id: uid(), method: pay.payMode || 'Cash', amount: pay.amount }]
    );
    setFormReference(pay.reference || '');
    setFormReceiptNo(pay.receiptNo || '');
    setFormNote(pay.note || '');
    setFormFirmId(pay.firmId || defaultFirm.id);
    setFormLinkedTxns(pay.linkedTxns ? pay.linkedTxns.map((l) => ({ ...l })) : []);
    setFormError('');
    setOpenMenuId('');
    setModalOpen(true);
  };

  const handleSelectParty = (party: PartyRecord) => {
    setFormPartyId(party.id);
    setFormPartyName(party.name);
    setFormDeliveryCompanyId('');
    setPartySearch('');
    setPartyDropdownOpen(false);
    setFormLinkedTxns([]);
  };

  const handleSelectDeliveryCompany = (company: DeliveryCompanyRecord) => {
    setFormDeliveryCompanyId(company.id);
    setFormPartyId('');
    setFormPartyName(company.companyName);
    setPartySearch('');
    setPartyDropdownOpen(false);
    setFormLinkedTxns([]);
    const stats = deliveryLedger[company.id];
    if (!formAmount && stats && stats.balance > 0) {
      const balStr = String(Number(stats.balance.toFixed(2)));
      setFormAmount(balStr);
      if (formSplits.length === 1) {
        setFormSplits([{ ...formSplits[0], amount: Number(balStr) }]);
      }
    }
    if (!formNote) {
      setFormNote(`COD recovery from ${company.companyName}`);
    }
  };

  // Sync single split amount when Amount input changes
  const handleAmountChange = (val: string) => {
    setFormAmount(val);
    const num = Number(val) || 0;
    if (formSplits.length === 1) {
      setFormSplits([{ ...formSplits[0], amount: num }]);
    }
  };

  // Build linkable transactions for the currently selected party or delivery company
  const linkableTransactions = useMemo<LinkableTxnRow[]>(() => {
    if (!formPartyId && !formPartyName && !formDeliveryCompanyId) return [];

    // Account for already linked amounts in the payment currently being edited
    const previouslyLinkedMap = new Map<string, number>();
    if (editingPayment?.linkedTxns) {
      editingPayment.linkedTxns.forEach((lt) => {
        previouslyLinkedMap.set(lt.txnId, (previouslyLinkedMap.get(lt.txnId) || 0) + lt.amount);
      });
    }

    const rows: LinkableTxnRow[] = [];

    if (formDeliveryCompanyId) {
      const stats = deliveryLedger[formDeliveryCompanyId];
      (stats?.invoices || []).forEach((row) => {
        if (row.status === 'returned') return;
        const effectivePaid = Math.max(
          0,
          row.courierPaid - (previouslyLinkedMap.get(row.inv.id) || 0)
        );
        const balance = Math.max(0, Number((row.payableAmount - effectivePaid).toFixed(2)));
        if (balance > 0.01 || previouslyLinkedMap.has(row.inv.id)) {
          rows.push({
            txnId: row.inv.id,
            source: 'invoice',
            docType: 'delivery_cod',
            businessUnit: getInvoiceBusinessSource(row.inv, biz),
            date: row.inv.date,
            refNo: `${row.inv.invNo} (${row.inv.partyName})`,
            total: row.payableAmount,
            balance,
          });
        }
      });
      return rows.sort((a, b) => b.date.localeCompare(a.date));
    }

    const matchesParty = (pid?: string, pname?: string) =>
      (formPartyId && pid === formPartyId) ||
      (formPartyName &&
        (pname || '').trim().toLowerCase() === formPartyName.trim().toLowerCase());

    // 1. Invoices (Sale Invoices & Purchase Bills across ALL Business Units)
    biz.invoices.forEach((inv) => {
      if (inv.status === 'Cancelled') return;
      if (
        inv.type === 'sale' &&
        isInvoiceCod(inv) &&
        (inv.deliveryStatus === 'delivered' || inv.deliveryStatus === 'returned') &&
        !previouslyLinkedMap.has(inv.id)
      ) {
        return;
      }
      if (!matchesParty(inv.partyId, inv.partyName)) return;
      const basePaid = getInvoiceEffectivePaid(inv);
      const effectivePaid = Math.max(0, basePaid - (previouslyLinkedMap.get(inv.id) || 0));
      const balance = Math.max(0, Number((inv.grandTotal - effectivePaid).toFixed(2)));
      if (balance > 0.01 || previouslyLinkedMap.has(inv.id)) {
        rows.push({
          txnId: inv.id,
          source: 'invoice',
          docType: inv.type === 'purchase' ? 'purchase_invoice' : 'sale_invoice',
          businessUnit: getInvoiceBusinessSource(inv, biz),
          date: inv.date,
          refNo: inv.invNo,
          total: inv.grandTotal,
          balance,
        });
      }
    });

    // 2. SalesDocs (Returns, Orders, Challans, Quotations, Proforma, Job Work)
    (biz.salesDocs || []).forEach((doc) => {
      if (doc.status === 'Cancelled' || doc.status === 'Converted') return;
      if (!matchesParty(doc.partyId, doc.partyName)) return;
      const effectivePaid = Math.max(
        0,
        (doc.paidAmount || 0) - (previouslyLinkedMap.get(doc.id) || 0)
      );
      const balance = Math.max(0, Number((doc.grandTotal - effectivePaid).toFixed(2)));
      if (balance > 0.01 || previouslyLinkedMap.has(doc.id)) {
        rows.push({
          txnId: doc.id,
          source: 'salesDoc',
          docType: doc.docType,
          businessUnit: getSalesDocBusinessSource(doc, biz),
          date: doc.date,
          refNo: doc.docNo,
          total: doc.grandTotal,
          balance,
        });
      }
    });

    // 3. Expenses linked to this party
    biz.expenses.forEach((exp) => {
      if (!matchesParty(exp.partyId, exp.partyName)) return;
      const basePaid =
        exp.paidAmount !== undefined
          ? exp.paidAmount
          : exp.payMode === 'credit'
            ? 0
            : exp.amount;
      const effectivePaid = Math.max(0, basePaid - (previouslyLinkedMap.get(exp.id) || 0));
      const balance = Math.max(0, Number((exp.amount - effectivePaid).toFixed(2)));
      if (balance > 0.01 || previouslyLinkedMap.has(exp.id)) {
        rows.push({
          txnId: exp.id,
          source: 'expense',
          docType: 'expense',
          businessUnit: getExpenseBusinessSource(exp),
          date: exp.date,
          refNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
          total: exp.amount,
          balance,
        });
      }
    });

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [
    biz,
    formPartyId,
    formPartyName,
    formDeliveryCompanyId,
    deliveryLedger,
    editingPayment,
  ]);

  const openLinkModal = () => {
    const draft: Record<string, number> = {};
    formLinkedTxns.forEach((lt) => {
      draft[lt.txnId] = lt.amount;
    });
    setLinkDraftAmounts(draft);
    setLinkFilterType('all');
    setLinkSearch('');
    setLinkModalOpen(true);
  };

  const filteredLinkRows = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return linkableTransactions.filter((r) => {
      if (linkFilterType !== 'all' && r.docType !== linkFilterType) return false;
      if (q) {
        return (
          r.refNo.toLowerCase().includes(q) ||
          r.docType.toLowerCase().includes(q) ||
          r.date.includes(q)
        );
      }
      return true;
    });
  }, [linkableTransactions, linkFilterType, linkSearch]);

  const totalDraftLinked = useMemo(
    () => Object.values(linkDraftAmounts).reduce((s, v) => s + (Number(v) || 0), 0),
    [linkDraftAmounts]
  );

  const toggleLinkRow = (row: LinkableTxnRow) => {
    setLinkDraftAmounts((prev) => {
      const next = { ...prev };
      if ((next[row.txnId] || 0) > 0) {
        delete next[row.txnId];
      } else {
        const enteredAmt = Number(formAmount) || 0;
        const alreadyLinked = Object.values(prev).reduce((s, v) => s + (Number(v) || 0), 0);
        const remaining = enteredAmt > 0 ? Math.max(0, enteredAmt - alreadyLinked) : row.balance;
        next[row.txnId] =
          remaining > 0 ? Number(Math.min(row.balance, remaining).toFixed(2)) : row.balance;
      }
      return next;
    });
  };

  const applyLinkDone = () => {
    const nextLinked: PaymentLinkedTxn[] = [];
    linkableTransactions.forEach((row) => {
      const amt = Number(linkDraftAmounts[row.txnId]) || 0;
      if (amt > 0) {
        nextLinked.push({
          txnId: row.txnId,
          source: row.source,
          docType: row.docType,
          refNo: row.refNo,
          amount: Number(amt.toFixed(2)),
        });
      }
    });
    setFormLinkedTxns(nextLinked);

    const linkedSum = nextLinked.reduce((s, l) => s + l.amount, 0);
    const currentAmt = Number(formAmount) || 0;
    if (linkedSum > 0 && (currentAmt <= 0 || linkedSum > currentAmt)) {
      const newTotal = Number(linkedSum.toFixed(2));
      setFormAmount(String(newTotal));
      if (formSplits.length === 1) {
        setFormSplits([{ ...formSplits[0], amount: newTotal }]);
      }
    }
    setLinkModalOpen(false);
  };

  // Apply or reverse payment effects on business state (parties, banks, linked invoices/docs/expenses)
  const applyPaymentEffects = (
    b: BusinessProfile,
    pay: PaymentRecord,
    sign: 1 | -1
  ): BusinessProfile => {
    // 1. Update party balance
    const updatedParties = pay.partyId
      ? b.parties.map((p) => {
          if (p.id !== pay.partyId) return p;
          const baseDelta = p.type === 'both' && pay.type === 'Paid' ? pay.amount : -pay.amount;
          return { ...p, balance: p.balance + sign * baseDelta };
        })
      : b.parties;

    // 2. Update bank & petty cash wallet balances
    const splits =
      pay.paymentSplits && pay.paymentSplits.length > 0
        ? pay.paymentSplits
        : [{ id: 'single', method: pay.payMode || 'Cash', amount: pay.amount }];
    const dirSign = pay.type === 'Received' ? 1 : -1;
    const updatedBanks = b.banks.map((bk) => {
      const splitTotal = splits
        .filter((sp) => sp.method === bk.name || sp.method === bk.id)
        .reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
      if (splitTotal === 0) return bk;
      return { ...bk, balance: bk.balance + sign * dirSign * splitTotal };
    });

    const pairId = `pay-${pay.id}`;
    let updatedWallets = [...(b.pettyCashWallets || [])];
    let updatedPettyTxs: PettyCashTransaction[] = [...(b.pettyCashTransactions || [])];
    if (sign === -1) {
      const existingPaired = updatedPettyTxs.filter((t) => t.pairId === pairId);
      if (existingPaired.length > 0) {
        const refundMap = new Map<string, number>();
        existingPaired.forEach((t) =>
          refundMap.set(t.walletId, (refundMap.get(t.walletId) || 0) - t.amount)
        );
        updatedWallets = updatedWallets.map((w) => {
          const refund = refundMap.get(w.id);
          return refund ? { ...w, balance: Number((w.balance + refund).toFixed(2)) } : w;
        });
        updatedPettyTxs = updatedPettyTxs.filter((t) => t.pairId !== pairId);
      }
    } else if (updatedWallets.length > 0) {
      const deltaMap = new Map<string, number>();
      splits.forEach((sp) => {
        const amt = Number(sp.amount) || 0;
        if (amt <= 0.0001) return;
        const matched = findPettyCashWalletByMethod(updatedWallets, sp.method);
        if (!matched) return;
        const signedAmt = dirSign * amt;
        deltaMap.set(matched.id, (deltaMap.get(matched.id) || 0) + signedAmt);
        updatedPettyTxs.push({
          id: uid(),
          walletId: matched.id,
          date: pay.date,
          type: signedAmt >= 0 ? 'deposit' : 'Expense',
          description:
            pay.note?.trim() ||
            `${pay.type === 'Received' ? 'Payment In' : 'Payment Out'} #${pay.receiptNo || ''} — ${pay.partyName}`.trim(),
          head: pay.type === 'Received' ? 'Payment In' : 'Payment Out',
          amount: Number(signedAmt.toFixed(2)),
          pairId,
          firmId: pay.firmId,
          firmName: pay.firmName,
        });
      });
      if (deltaMap.size > 0) {
        updatedWallets = updatedWallets.map((w) => {
          const delta = deltaMap.get(w.id);
          return delta ? { ...w, balance: Number((w.balance + delta).toFixed(2)) } : w;
        });
      }
    }

    // 3. Update linked txns
    const linked = pay.linkedTxns || [];
    if (linked.length === 0) {
      return {
        ...b,
        parties: updatedParties,
        banks: updatedBanks,
        pettyCashWallets: updatedWallets,
        pettyCashTransactions: updatedPettyTxs,
      };
    }

    const linkedMap = new Map<string, number>();
    linked.forEach((l) => linkedMap.set(l.txnId, (linkedMap.get(l.txnId) || 0) + l.amount));

    const syncDocLinkAdjustments = (
      existing: DocumentLinkEntry[] | undefined,
      linkedAmt: number
    ): DocumentLinkEntry[] | undefined => {
      const rest = (existing || []).filter((e) => e.targetId !== pay.id);
      if (sign > 0 && linkedAmt > 0.005) {
        rest.push({
          targetId: pay.id,
          targetSource: 'payment',
          targetDocType: pay.type === 'Received' ? 'payment_in' : 'payment_out',
          refNo: pay.receiptNo || `PAY-${pay.id.slice(-4).toUpperCase()}`,
          date: pay.date,
          amount: Number(linkedAmt.toFixed(2)),
        });
      }
      return rest.length > 0 ? rest : undefined;
    };

    const updatedInvoices = b.invoices.map((inv) => {
      const delta = linkedMap.get(inv.id);
      if (!delta) return inv;

      if (pay.deliveryCompanyId) {
        const nextDeliveryPaid = Math.max(
          0,
          Number(((inv.deliveryPaidAmount || 0) + sign * delta).toFixed(2))
        );
        const company = (b.deliveryCompanies || []).find(
          (c) => c.id === inv.deliveryCompanyId
        );
        const payableAmount = computeInvoiceDeliveryAmounts(inv, company).payableAmount;
        const codDelivered = isInvoiceCodDelivered(inv);
        const nextStatus: 'Paid' | 'Partial' | 'Unpaid' | 'Cancelled' =
          inv.status === 'Cancelled'
            ? 'Cancelled'
            : codDelivered
              ? 'Paid'
              : (computeDocumentPaymentStatus(
                  payableAmount,
                  nextDeliveryPaid,
                  inv.status,
                  false
                ) as 'Paid' | 'Partial' | 'Unpaid');
        return {
          ...inv,
          deliveryPaidAmount: nextDeliveryPaid,
          ...(codDelivered ? { paidAmount: Number(inv.grandTotal.toFixed(2)) } : {}),
          status: nextStatus,
        };
      }

      const basePaid =
        inv.paidAmount !== undefined
          ? inv.paidAmount
          : inv.payMode === 'cash'
            ? inv.grandTotal
            : 0;
      const nextPaid = Math.max(0, Math.min(inv.grandTotal, basePaid + sign * delta));
      const nextStatus: 'Paid' | 'Partial' | 'Unpaid' | 'Cancelled' =
        inv.status === 'Cancelled'
          ? 'Cancelled'
          : (computeDocumentPaymentStatus(
              inv.grandTotal,
              nextPaid,
              inv.status,
              false
            ) as 'Paid' | 'Partial' | 'Unpaid');
      return {
        ...inv,
        paidAmount: Number(nextPaid.toFixed(2)),
        status: nextStatus,
        linkedAdjustments: syncDocLinkAdjustments(inv.linkedAdjustments, delta),
      };
    });

    const updatedSalesDocs = (b.salesDocs || []).map((doc) => {
      const delta = linkedMap.get(doc.id);
      if (!delta) return doc;
      const nextPaid = Math.max(0, Math.min(doc.grandTotal, (doc.paidAmount || 0) + sign * delta));
      const isOrderLike =
        doc.docType !== 'sale_return' && doc.docType !== 'purchase_return';
      const nextStatus =
        doc.status === 'Cancelled' || doc.status === 'Converted'
          ? doc.status
          : computeDocumentPaymentStatus(doc.grandTotal, nextPaid, doc.status, isOrderLike);
      return {
        ...doc,
        paidAmount: Number(nextPaid.toFixed(2)),
        status: nextStatus,
        linkedAdjustments: syncDocLinkAdjustments(doc.linkedAdjustments, delta),
      };
    });

    const updatedExpenses = b.expenses.map((exp) => {
      const delta = linkedMap.get(exp.id);
      if (!delta) return exp;
      const basePaid =
        exp.paidAmount !== undefined
          ? exp.paidAmount
          : exp.payMode === 'credit'
            ? 0
            : exp.amount;
      const nextPaid = Math.max(0, Math.min(exp.amount, basePaid + sign * delta));
      return {
        ...exp,
        paidAmount: Number(nextPaid.toFixed(2)),
        status: computeDocumentPaymentStatus(exp.amount, nextPaid, exp.status, false) as
          | 'Paid'
          | 'Partial'
          | 'Unpaid',
        linkedAdjustments: syncDocLinkAdjustments(exp.linkedAdjustments, delta),
      };
    });

    const travelRates = b.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
    const travelBillMap = new Map<string, number>();
    linked.forEach((l) => {
      if (l.source === 'travelSupplierBill') {
        travelBillMap.set(l.txnId, (travelBillMap.get(l.txnId) || 0) + l.amount);
      }
    });
    const updatedTravelSupplierBills =
      travelBillMap.size > 0 && b.travelSupplierBills
        ? b.travelSupplierBills.map((bill) => {
            const amtBiz = travelBillMap.get(bill.id);
            if (!amtBiz) return bill;
            const billCur = bill.currency || b.currency || 'OMR';
            const deltaInBillCur = convertTravelCurrency(
              amtBiz,
              b.currency,
              billCur,
              travelRates
            );
            const nextPaid = Math.max(
              0,
              Math.min(
                Number(bill.totalCost) || 0,
                Number(((Number(bill.paidAmount) || 0) + sign * deltaInBillCur).toFixed(2))
              )
            );
            return {
              ...bill,
              paidAmount: nextPaid,
            };
          })
        : b.travelSupplierBills;

    return {
      ...b,
      parties: updatedParties,
      banks: updatedBanks,
      pettyCashWallets: updatedWallets,
      pettyCashTransactions: updatedPettyTxs,
      invoices: updatedInvoices,
      salesDocs: updatedSalesDocs,
      expenses: updatedExpenses,
      ...(updatedTravelSupplierBills !== undefined
        ? { travelSupplierBills: updatedTravelSupplierBills }
        : {}),
    };
  };

  const handleSavePayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(formAmount) || 0;
    if (amountNum <= 0) {
      setFormError('Please enter a valid payment amount.');
      return;
    }

    const cleanSplits =
      formSplits.length === 1
        ? [{ ...formSplits[0], amount: amountNum }]
        : formSplits.filter((s) => (Number(s.amount) || 0) > 0);

    if (cleanSplits.length === 0) {
      setFormError('Please enter at least one payment method amount.');
      return;
    }

    const primaryMethod =
      cleanSplits.length > 1 ? 'Split' : cleanSplits[0]?.method || 'Cash';

    const selectedFirm = firms.find((f) => f.id === formFirmId) || defaultFirm;
    const matchedDeliveryCo = (biz.deliveryCompanies || []).find(
      (c) => c.id === formDeliveryCompanyId
    );
    const newPay: PaymentRecord = {
      id: editingPayment?.id || uid(),
      receiptNo: formReceiptNo.trim() || nextReceiptNumber(),
      date: formDate || todayStr(),
      firmId: selectedFirm.id,
      firmName: selectedFirm.name,
      partyId: matchedDeliveryCo ? '' : formPartyId,
      partyName:
        matchedDeliveryCo?.companyName ||
        formPartyName.trim() ||
        partySearch.trim() ||
        (isIn ? 'Walk-in Customer' : 'Cash Supplier'),
      deliveryCompanyId: matchedDeliveryCo?.id || undefined,
      deliveryCompanyName: matchedDeliveryCo?.companyName || undefined,
      type: targetType,
      payMode: primaryMethod,
      paymentSplits: cleanSplits,
      reference: formReference.trim() || undefined,
      amount: Number(amountNum.toFixed(2)),
      note: formNote.trim(),
      linkedTxns: formLinkedTxns.length > 0 ? formLinkedTxns : undefined,
      createdByUserId: editingPayment?.createdByUserId || activeUserId || 'ADMIN',
      createdByName: editingPayment?.createdByName || activeUserName || 'Owner',
    };

    onUpdateBiz((b) => {
      let nextBiz = b;
      if (editingPayment) {
        nextBiz = applyPaymentEffects(nextBiz, editingPayment, -1);
      }
      nextBiz = applyPaymentEffects(nextBiz, newPay, 1);
      const nextPayments = editingPayment
        ? nextBiz.payments.map((p) => (p.id === editingPayment.id ? newPay : p))
        : [...nextBiz.payments, newPay];
      return { ...nextBiz, payments: nextPayments };
    });

    setModalOpen(false);
    setEditingPayment(null);
  };

  const handleDeletePayment = (pay: PaymentRecord) => {
    onUpdateBiz((b) => {
      const reversed = applyPaymentEffects(b, pay, -1);
      return {
        ...reversed,
        payments: reversed.payments.filter((p) => p.id !== pay.id),
        recycleBin: [
          {
            id: uid(),
            entityType: 'payment',
            txnDate: pay.date,
            refNo: pay.receiptNo || `PAY-${pay.id.slice(-4).toUpperCase()}`,
            partyName: pay.partyName,
            label: 'Payment',
            payMode: pay.payMode || 'cash',
            amount: pay.amount,
            deletedOn: new Date().toISOString(),
            payload: pay as unknown as Record<string, unknown>,
          },
          ...(reversed.recycleBin || []),
        ],
      };
    });
    setConfirmDeleteId('');
    setOpenMenuId('');
  };

  const handleExportExcel = () => {
    const header = ['Date', 'Business Unit', 'Party', 'Type', 'Receipt No.', 'Reference', 'Description', 'Amount'];
    const rows = filteredPayments.map((p) => {
      const linkedRefs =
        p.linkedTxns && p.linkedTxns.length > 0
          ? `Linked (${p.linkedTxns.length}): ${p.linkedTxns
              .map((lt) => (lt.refNo.startsWith('#') ? lt.refNo : `#${lt.refNo}`))
              .join(', ')}`
          : '';
      const desc = [p.note, linkedRefs].filter(Boolean).join(' · ') || 'No description';
      return [
        formatDateSlash(p.date),
        getPaymentBusinessSource(p, biz),
        p.partyName,
        getPaymentBadgeLabel(p, bankNameSet),
        p.receiptNo || '-',
        p.reference || '-',
        desc,
        p.amount.toFixed(2),
      ];
    });
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${isIn ? 'payment-in' : 'payment-out'}-${todayStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTriggerPrintList = () => {
    setPrintingPayment(null);
    setTimeout(() => window.print(), 60);
  };

  const handleTriggerPrintSingle = (pay: PaymentRecord) => {
    setOpenMenuId('');
    setPrintingPayment(pay);
    setTimeout(() => window.print(), 80);
  };

  const selectedPartyObj = biz.parties.find((p) => p.id === formPartyId);
  const selectedDeliveryCompanyObj = (biz.deliveryCompanies || []).find(
    (c) => c.id === formDeliveryCompanyId
  );
  const selectedDeliveryStats = selectedDeliveryCompanyObj
    ? deliveryLedger[selectedDeliveryCompanyObj.id]
    : undefined;
  const unusedLinkAmount = Math.max(0, (Number(formAmount) || 0) - totalDraftLinked);

  return (
    <div className="space-y-4">
      {/* MAIN ON-SCREEN VIEW */}
      <div className="no-print bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        {/* TOP HEADER + TOTALS + ACTION BUTTONS */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isIn ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-500'
              }`}
            >
              {isIn ? (
                <ArrowDownLeft className="w-5 h-5" />
              ) : (
                <ArrowUpRight className="w-5 h-5" />
              )}
            </div>

            <div>
              <h2 className="text-base font-bold text-slate-900 leading-tight">
                {isIn ? 'Payment Received' : 'Payments Out'}
              </h2>
              <p className="text-xs text-slate-500">
                {isIn
                  ? 'Customer receipts & payment history'
                  : 'Supplier payments & payout history'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 ml-1">
              <span
                className={`px-2.5 py-1 rounded-lg border text-xs font-bold font-mono-num ${
                  isIn
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                Total: {formatCurrency(biz.currency, totals.total)}
              </span>
              {totals.cash > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold font-mono-num">
                  Cash: {formatCurrency(biz.currency, totals.cash)}
                </span>
              )}
              {totals.bank > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold font-mono-num">
                  Bank: {formatCurrency(biz.currency, totals.bank)}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTriggerPrintList}
              className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Export Excel
            </button>
            <button
              type="button"
              onClick={handleTriggerPrintList}
              className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-rose-600" /> Export PDF
            </button>
            <button
              type="button"
              onClick={openNewModal}
              className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" /> New Payment
            </button>
          </div>
        </div>

        {/* UNIFIED SUB-TABS & RECEIVABLES / PAYABLES BANNER FOR ALL BUSINESSES */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {isIn ? (
              <>
                <button
                  type="button"
                  onClick={() => setInViewTab('payments')}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                    inViewTab === 'payments'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Payment In History ({filteredPayments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setInViewTab('receivables')}
                  className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer ${
                    inViewTab === 'receivables'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    Customers &amp; Unpaid Sale Invoices ({customerReceivablesSummary.unpaidBills.length})
                  </span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setOutViewTab('payments')}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                    outViewTab === 'payments'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Payment Out History ({filteredPayments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOutViewTab('payables')}
                  className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer ${
                    outViewTab === 'payables'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>
                    Suppliers &amp; Unpaid Credit Bills ({supplierPayablesSummary.unpaidBills.length})
                  </span>
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isIn ? (
              <>
                <span className="text-slate-600">
                  Total Receivable:{' '}
                  <strong className="font-mono-num text-emerald-700">
                    {formatCurrency(biz.currency, customerReceivablesSummary.totalCustomerReceivable)}
                  </strong>
                </span>
                {customerReceivablesSummary.totalDeliveryCodReceivable > 0.01 && (
                  <span className="text-slate-600">
                    COD Co. Due:{' '}
                    <strong className="font-mono-num text-amber-700">
                      {formatCurrency(
                        biz.currency,
                        customerReceivablesSummary.totalDeliveryCodReceivable
                      )}
                    </strong>
                  </span>
                )}
                {inViewTab === 'payments' &&
                  customerReceivablesSummary.unpaidBills.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setInViewTab('receivables')}
                      className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-100 cursor-pointer"
                    >
                      Collect {customerReceivablesSummary.unpaidBills.length} Unpaid Sale Invoice
                      {customerReceivablesSummary.unpaidBills.length > 1 ? 's' : ''} &rarr;
                    </button>
                  )}
              </>
            ) : (
              <>
                <span className="text-slate-600">
                  Total Supplier Payable:{' '}
                  <strong className="font-mono-num text-rose-700">
                    {formatCurrency(biz.currency, supplierPayablesSummary.totalSupplierPayable)}
                  </strong>
                </span>
                {outViewTab === 'payments' && supplierPayablesSummary.unpaidBills.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOutViewTab('payables')}
                    className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer"
                  >
                    Pay {supplierPayablesSummary.unpaidBills.length} Unpaid Credit Bill
                    {supplierPayablesSummary.unpaidBills.length > 1 ? 's' : ''} &rarr;
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {isIn && inViewTab === 'receivables' ? (
          <div className="p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setInReceivableFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    inReceivableFilter === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  All Businesses ({customerReceivablesSummary.unpaidBills.length})
                </button>
                {BUSINESS_MODULE_SOURCES.map((src) => {
                  const billCount = customerReceivablesSummary.bizBillCounts[src] || 0;
                  const active = inReceivableFilter === src;
                  return (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setInReceivableFilter(src)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : BUSINESS_BADGE_STYLE[src]
                      }`}
                    >
                      {src} ({billCount})
                    </button>
                  );
                })}
              </div>
              <div className="text-xs text-slate-500">
                Unpaid Sale Invoices Due:{' '}
                <strong className="font-mono-num text-emerald-700">
                  {formatCurrency(biz.currency, customerReceivablesSummary.totalUnpaidDue)}
                </strong>
              </div>
            </div>

            {customerReceivablesSummary.pendingDeliveryCos.length > 0 && (
              <div className="border border-indigo-200 bg-indigo-50/40 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-indigo-900">
                  <span className="inline-flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-indigo-600" />
                    Pending Delivery Company COD Settlements (
                    {customerReceivablesSummary.pendingDeliveryCos.length})
                  </span>
                  <span className="font-mono-num">
                    {formatCurrency(
                      biz.currency,
                      customerReceivablesSummary.totalDeliveryCodReceivable
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {customerReceivablesSummary.pendingDeliveryCos.map(({ company, stats }) => (
                    <div
                      key={company.id}
                      className="flex items-center gap-3 px-3 py-2 bg-white border border-indigo-200 rounded-lg text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900 uppercase">{company.companyName}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          Due: {formatCurrency(biz.currency, stats?.balance || 0)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openPayInForDeliveryCompany(company)}
                        className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Collect COD
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Unpaid Sale Invoices Table (All Business Units) */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Unpaid &amp; Partial Sale Invoices (All Business Units)
                </span>
                <span className="text-[11px] text-slate-500">
                  Click &ldquo;Receive Payment&rdquo; to settle directly
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-white border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Inv #</th>
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Business Unit</th>
                      <th className="py-2.5 px-3 font-semibold">Customer</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Received</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Balance Due</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const rows = customerReceivablesSummary.unpaidBills.filter(
                        (ub) =>
                          inReceivableFilter === 'all' || ub.businessSource === inReceivableFilter
                      );
                      if (rows.length === 0) {
                        return (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              No unpaid or partial sale invoices found for the selected business.
                            </td>
                          </tr>
                        );
                      }
                      return rows.map((ub) => (
                        <tr key={ub.inv.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">
                            {ub.inv.invNo}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-500">
                            {formatDateSlash(ub.inv.date)}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${BUSINESS_BADGE_STYLE[ub.businessSource]}`}
                            >
                              {ub.businessSource}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 uppercase">
                            {ub.partyObj?.name || ub.inv.partyName || 'Walk-in Customer'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                            {formatCurrency(biz.currency, ub.inv.grandTotal)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">
                            {formatCurrency(biz.currency, ub.paid)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold text-amber-700">
                            {formatCurrency(biz.currency, ub.due)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                ub.partyObj
                                  ? openPayInForCustomer(ub.partyObj, ub.inv)
                                  : openPayInForWalkInInv(ub.inv)
                              }
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Receive Payment
                            </button>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Customers Directory & Receivable Balance */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                <span className="text-xs font-bold text-slate-900">
                  Customers List &amp; Receivable Balances
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-white border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Customer Name</th>
                      <th className="py-2.5 px-3 font-semibold">Phone</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Unpaid Bills</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Bills Due</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Receivable</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customerReceivablesSummary.customerRows
                      .filter(
                        (r) =>
                          inReceivableFilter === 'all' ||
                          r.businessSources.includes(inReceivableFilter)
                      )
                      .map((r) => (
                        <tr key={r.customer.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-bold text-slate-900 uppercase">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{r.customer.name}</span>
                              {r.businessSources.map((src) => (
                                <span
                                  key={src}
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-bold normal-case ${BUSINESS_BADGE_STYLE[src]}`}
                                >
                                  {src}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 font-mono-num">
                            {r.customer.phone || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                            {r.unpaidCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-amber-700 font-semibold">
                            {formatCurrency(biz.currency, r.unpaidBillsTotal)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                              r.effectiveDue > 0.01 ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {formatCurrency(biz.currency, r.effectiveDue)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => openPayInForCustomer(r.customer)}
                              className="px-3 py-1 rounded-lg bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Receive Payment
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : !isIn && outViewTab === 'payables' ? (
          <div className="p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOutPayableFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    outPayableFilter === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  All Businesses ({supplierPayablesSummary.unpaidBills.length + supplierPayablesSummary.pendingTravelBills.length})
                </button>
                {BUSINESS_MODULE_SOURCES.map((src) => {
                  const billCount = supplierPayablesSummary.bizBillCounts[src] || 0;
                  const active = outPayableFilter === src;
                  return (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setOutPayableFilter(src)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : BUSINESS_BADGE_STYLE[src]
                      }`}
                    >
                      {src} ({billCount})
                    </button>
                  );
                })}
              </div>
              <div className="text-xs text-slate-500">
                Unpaid Credit Bills Due:{' '}
                <strong className="font-mono-num text-rose-700">
                  {formatCurrency(biz.currency, supplierPayablesSummary.totalUnpaidDue)}
                </strong>
              </div>
            </div>

            {/* Unpaid Purchase Credit Bills Table (All Business Units) */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Unpaid Credit Purchase Bills (All Business Units)
                </span>
                <span className="text-[11px] text-slate-500">
                  Click &ldquo;Pay Bill&rdquo; to settle directly
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-white border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Bill #</th>
                      <th className="py-2.5 px-3 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Business Unit</th>
                      <th className="py-2.5 px-3 font-semibold">Supplier Party</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Paid</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Credit Due</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const rows = supplierPayablesSummary.unpaidBills.filter(
                        (ub) =>
                          outPayableFilter === 'all' || ub.businessSource === outPayableFilter
                      );
                      if (rows.length === 0) {
                        return (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              No unpaid credit purchase bills found for the selected business.
                            </td>
                          </tr>
                        );
                      }
                      return rows.map((ub) => (
                        <tr key={ub.inv.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">
                            {ub.inv.invNo}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-500">
                            {formatDateSlash(ub.inv.date)}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${BUSINESS_BADGE_STYLE[ub.businessSource]}`}
                            >
                              {ub.businessSource}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 uppercase">
                            {ub.partyObj?.name || ub.inv.partyName || 'Walk-in Supplier'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                            {formatCurrency(biz.currency, ub.inv.grandTotal)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">
                            {formatCurrency(biz.currency, ub.paid)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold text-rose-700">
                            {formatCurrency(biz.currency, ub.due)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                ub.partyObj
                                  ? openPayOutForSupplier(ub.partyObj, ub.inv)
                                  : openPayOutForWalkInBill(ub.inv)
                              }
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Pay Bill
                            </button>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Travel Agency Supplier Bills (Visa / Bus / Hotel / Ziyarat) */}
            {(outPayableFilter === 'all' || outPayableFilter === 'Travel Agency') &&
              supplierPayablesSummary.pendingTravelBills.length > 0 && (
                <div className="border border-sky-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-sky-50 border-b border-sky-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-900">
                      Travel Agency Supplier Bills (Visa / Bus / Hotel / Ziyarat)
                    </span>
                    <span className="text-[11px] text-sky-700 font-semibold">
                      Converted automatically to {biz.currency}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-white border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Ref / Bill #</th>
                          <th className="py-2.5 px-3 font-semibold">Date</th>
                          <th className="py-2.5 px-3 font-semibold">Category</th>
                          <th className="py-2.5 px-3 font-semibold">Supplier</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Bill Balance</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Due ({biz.currency})</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {supplierPayablesSummary.pendingTravelBills.map((entry) => (
                          <tr key={entry.bill.id} className="hover:bg-sky-50/40">
                            <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">
                              {entry.bill.invoiceNo || entry.bill.packageName || '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono-num text-slate-500">
                              {formatDateSlash(entry.bill.date || '')}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded border text-[10px] font-bold bg-sky-50 text-sky-700 border-sky-200 uppercase">
                                {entry.bill.category}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900 uppercase">
                              {entry.bill.supplierName}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                              {entry.currency} {entry.rawDue.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num font-bold text-rose-700">
                              {formatCurrency(biz.currency, entry.dueInBiz)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => openPayOutForTravelSupplierBill(entry)}
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Pay Bill
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            {/* Suppliers Directory & Payable Balance */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                <span className="text-xs font-bold text-slate-900">
                  Suppliers List &amp; Payable Balances
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-white border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Supplier Name</th>
                      <th className="py-2.5 px-3 font-semibold">Type / Phone</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Unpaid Bills</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Bills Due</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Payable</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {supplierPayablesSummary.supplierRows
                      .filter(
                        (r) =>
                          outPayableFilter === 'all' ||
                          r.businessSources.includes(outPayableFilter)
                      )
                      .map((r) => (
                        <tr key={r.supplier.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-bold text-slate-900 uppercase">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{r.supplier.name}</span>
                              {r.businessSources.map((src) => (
                                <span
                                  key={src}
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-bold normal-case ${BUSINESS_BADGE_STYLE[src]}`}
                                >
                                  {src}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 font-mono-num">
                            {r.supplier.phone || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                            {r.unpaidCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-amber-700 font-semibold">
                            {formatCurrency(biz.currency, r.unpaidBillsTotal)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                              r.effectiveDue > 0.01 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatCurrency(biz.currency, r.effectiveDue)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => openPayOutForSupplier(r.supplier)}
                              className="px-3 py-1 rounded-lg bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Pay Supplier
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <>

        {/* FILTER BAR */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center gap-2.5 text-xs">
          <div className="flex items-center gap-1.5 text-slate-500 font-semibold mr-1">
            <Filter className="w-3.5 h-3.5" />
            <span>Filters:</span>
          </div>

          <div className="relative min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Receipt / Ref No..."
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={businessFilter}
            onChange={(e) =>
              setBusinessFilter(e.target.value as 'all' | BusinessModuleSource)
            }
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer"
            title="Filter by Business Unit"
          >
            <option value="all">All Businesses</option>
            {BUSINESS_MODULE_SOURCES.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

          <select
            value={firmFilter}
            onChange={(e) => setFirmFilter(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer max-w-[170px]"
            title="Filter by Firm"
          >
            {firms.length !== 1 && <option value="all">All Firms</option>}
            {firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>

          <select
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer"
          >
            <option value="all">All parties</option>
            {filterPartyOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={amountFilter}
            onChange={(e) => setAmountFilter(e.target.value)}
            placeholder="Amount..."
            className="w-28 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono-num focus:outline-none focus:border-indigo-500"
          />

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer"
          >
            <option value="all">All Modes</option>
            <option value="cash">Cash</option>
            <option value="bank">Bank (All)</option>
            <option value="card">Card</option>
            <option value="cheque">Cheque</option>
            {biz.banks.map((bk) => (
              <option key={bk.id} value={bk.name}>
                {bk.name}
              </option>
            ))}
          </select>

          <select
            value={datePreset}
            onChange={(e) => handleDatePresetChange(e.target.value as DatePreset)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer"
          >
            <option value="30d">Last 30 Days</option>
            <option value="7d">Last 7 Days</option>
            <option value="today">Today</option>
            <option value="month">This Month</option>
            <option value="all">All Time</option>
            <option value="custom">Custom</option>
          </select>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">From:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setDatePreset('custom');
              }}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono-num"
            />
            <span className="text-slate-500">To:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setDatePreset('custom');
              }}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono-num"
            />
          </div>
        </div>

        {/* TRANSACTIONS TABLE */}
        <div className="overflow-x-auto min-h-[380px]">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-white border-b border-slate-200 text-slate-500">
                <th className="py-3 px-4 text-left font-semibold">Date</th>
                <th className="py-3 px-4 text-left font-semibold">Business Unit</th>
                <th className="py-3 px-4 text-left font-semibold">Party</th>
                <th className="py-3 px-4 text-left font-semibold">Type</th>
                <th className="py-3 px-4 text-left font-semibold">Receipt No.</th>
                <th className="py-3 px-4 text-left font-semibold">Reference</th>
                <th className="py-3 px-4 text-left font-semibold">Description</th>
                <th className="py-3 px-4 text-right font-semibold">Amount</th>
                <th className="py-3 px-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-24 text-center">
                    <div className="text-sm font-bold text-slate-800">
                      No payments match your filters
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Looking for older records? Try selecting{' '}
                      <button
                        type="button"
                        onClick={() => handleDatePresetChange('all')}
                        className="text-indigo-600 font-semibold hover:underline cursor-pointer"
                      >
                        All Time
                      </button>{' '}
                      in the date filter.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredPayments.map((pay) => {
                  const modeClass = classifyPaymentMode(pay, bankNameSet);
                  const modeLabel = getPaymentBadgeLabel(pay, bankNameSet);
                  const bizSource = getPaymentBusinessSource(pay, biz);
                  return (
                    <tr key={pay.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono-num text-slate-700 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {formatDateSlash(pay.date)}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold ${BUSINESS_BADGE_STYLE[bizSource]}`}
                        >
                          {bizSource}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 uppercase">
                        <span className="inline-flex items-center gap-1.5 flex-wrap">
                          {pay.deliveryCompanyId ? (
                            <Truck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          ) : (
                            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span>{pay.partyName}</span>
                          {pay.deliveryCompanyId && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-indigo-50 text-indigo-700 border border-indigo-200 normal-case">
                              Delivery Co.
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${
                            modeClass === 'bank'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : modeClass === 'cash'
                                ? 'bg-blue-50 border-blue-200 text-blue-700'
                                : 'bg-amber-50 border-amber-200 text-amber-700'
                          }`}
                        >
                          {modeLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono-num font-semibold text-slate-800">
                        {pay.receiptNo || '-'}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-slate-600">
                        {pay.reference || '-'}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={pay.note ? 'text-slate-700' : 'text-slate-400'}>
                            {pay.note || 'No description'}
                          </span>
                          {pay.linkedTxns && pay.linkedTxns.length > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                              Linked ({pay.linkedTxns.length}):{' '}
                              {pay.linkedTxns
                                .map((lt) => (lt.refNo.startsWith('#') ? lt.refNo : `#${lt.refNo}`))
                                .join(', ')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                          isIn ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 justify-end">
                          {isIn ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          {formatCurrency(biz.currency, pay.amount)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center relative">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId('');
                            setOpenMenuId((prev) => (prev === pay.id ? '' : pay.id));
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {openMenuId === pay.id && (
                          <div className="absolute right-3 top-10 z-30 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-left text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId('');
                                if (isEditDeletePasscodeEnabled(biz)) {
                                  setPasscodeChallenge({
                                    title: 'Passcode Required to Edit Payment',
                                    description: `Enter your Edit / Delete passcode to edit ${pay.receiptNo || 'this payment'}.`,
                                    actionLabel: 'Unlock & Edit',
                                    run: () => openEditModal(pay),
                                  });
                                } else {
                                  openEditModal(pay);
                                }
                              }}
                              className="w-full px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-indigo-600" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTriggerPrintSingle(pay)}
                              className="w-full px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5 text-slate-500" /> Print Receipt
                            </button>
                            <div className="my-1 border-t border-slate-100" />
                            {confirmDeleteId === pay.id ? (
                              <div className="px-3.5 py-2 bg-rose-50 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-rose-700">
                                  Confirm?
                                </span>
                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isEditDeletePasscodeEnabled(biz)) {
                                        setPasscodeChallenge({
                                          title: 'Passcode Required to Delete Payment',
                                          description: `Enter your Edit / Delete passcode to delete ${pay.receiptNo || 'this payment'}.`,
                                          actionLabel: 'Unlock & Delete',
                                          run: () => handleDeletePayment(pay),
                                        });
                                      } else {
                                        handleDeletePayment(pay);
                                      }
                                    }}
                                    className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId('')}
                                    className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(pay.id)}
                                className="w-full px-3.5 py-2 hover:bg-rose-50 flex items-center gap-2 text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Delete
                              </button>
                            )}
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

        {/* FOOTER BAR */}
        <div className="px-5 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong className="text-slate-800">{filteredPayments.length}</strong> of{' '}
            <strong className="text-slate-800">{dirPayments.length}</strong> transactions
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" /> All records loaded
          </span>
        </div>
          </>
        )}
      </div>

      {/* NEW / EDIT PAYMENT MODAL */}
      {modalOpen && (
        <div className="no-print fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePayment}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">
                {editingPayment
                  ? isIn
                    ? 'Edit Payment In'
                    : 'Edit Payment Out'
                  : isIn
                    ? 'New Payment In'
                    : 'New Payment Out'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
              {/* Basic Info Tab Pill */}
              <div className="inline-flex bg-slate-100 p-1 rounded-lg">
                <span className="px-3 py-1 bg-white rounded-md font-bold text-slate-900 shadow-2xs">
                  Basic Info
                </span>
              </div>

              {formError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {formError}
                </div>
              )}

              {/* Amount & Payment Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Amount <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formAmount}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-num focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Payment Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-num focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Party/Customer or Delivery Company Search */}
              <div className="relative">
                <label className="block font-bold text-slate-800 mb-1.5">
                  {isIn ? 'Party / Customer / Delivery Company' : 'Party/Supplier'}
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={partySearch}
                    onFocus={() => setPartyDropdownOpen(true)}
                    onChange={(e) => {
                      setPartySearch(e.target.value);
                      setPartyDropdownOpen(true);
                    }}
                    placeholder={
                      isIn
                        ? 'Search customer or delivery company name...'
                        : 'Search supplier/party by name or phone'
                    }
                    className="w-full pl-9 pr-4 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {partyDropdownOpen && (
                  <div className="mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100 z-20">
                    <div className="px-3 py-2 bg-slate-50 space-y-1.5 sticky top-0 border-b border-slate-200">
                      {isIn && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {(['all', 'parties', 'delivery'] as const).map((tab) => (
                            <button
                              key={tab}
                              type="button"
                              onClick={() => setPartyKindFilter(tab)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                                partyKindFilter === tab
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {tab === 'all'
                                ? 'All'
                                : tab === 'parties'
                                  ? 'Customers'
                                  : `Delivery Co. (${selectableDeliveryCompanies.length})`}
                            </button>
                          ))}
                        </div>
                      )}
                      {(!isIn || partyKindFilter !== 'delivery') && (
                        <div className="flex flex-wrap items-center gap-1">
                          {(
                            [
                              { id: 'all', label: isIn ? 'All Customers' : 'All Suppliers' },
                              { id: 'due', label: isIn ? 'Receivable Due' : 'Payable Due' },
                              ...BUSINESS_MODULE_SOURCES.map((src) => ({ id: src, label: src })),
                            ] as Array<{ id: 'all' | 'due' | BusinessModuleSource; label: string }>
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setPartyPickerFilter(tab.id)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                                partyPickerFilter === tab.id
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {isIn &&
                      partyKindFilter !== 'parties' &&
                      selectableDeliveryCompanies.map((c) => {
                        const stats = deliveryLedger[c.id];
                        const bal = stats?.balance || 0;
                        return (
                          <button
                            key={`delco-${c.id}`}
                            type="button"
                            onClick={() => handleSelectDeliveryCompany(c)}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-indigo-50/70 flex items-center justify-between cursor-pointer"
                          >
                            <div>
                              <div className="font-bold text-slate-900 uppercase flex items-center gap-1.5">
                                <Truck className="w-3.5 h-3.5 text-indigo-600" />
                                <span>{c.companyName}</span>
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-50 text-indigo-700 border border-indigo-200 normal-case">
                                  Delivery Co.
                                </span>
                              </div>
                              {c.contactNumber && (
                                <div className="text-[11px] text-slate-500 font-mono-num">
                                  {c.contactNumber} · {stats?.codCount || 0} COD inv
                                </div>
                              )}
                            </div>
                            <span
                              className={`text-[11px] font-mono-num font-bold ${
                                bal > 0 ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              Bal: {formatCurrency(biz.currency, bal)}
                            </span>
                          </button>
                        );
                      })}

                    {partyKindFilter !== 'delivery' &&
                      selectableParties.map((p) => {
                        const custRow = isIn
                          ? customerReceivablesSummary.customerRows.find((r) => r.customer.id === p.id)
                          : undefined;
                        const supRow = !isIn
                          ? supplierPayablesSummary.supplierRows.find((r) => r.supplier.id === p.id)
                          : undefined;
                        const displayBal = !isIn && supRow ? supRow.effectiveDue : custRow ? custRow.effectiveDue : p.balance;
                        const businessSources =
                          (isIn ? custRow?.businessSources : supRow?.businessSources) ||
                          getPartyBusinessSources(p);
                        const unpaidCnt = isIn ? custRow?.unpaidCount || 0 : supRow?.unpaidCount || 0;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectParty(p)}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-indigo-50/60 flex items-center justify-between cursor-pointer"
                          >
                            <div>
                              <div className="font-bold text-slate-900 uppercase flex items-center gap-1.5 flex-wrap">
                                <span>{p.name}</span>
                                {businessSources.map((src) => (
                                  <span
                                    key={src}
                                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border normal-case ${BUSINESS_BADGE_STYLE[src]}`}
                                  >
                                    {src}
                                  </span>
                                ))}
                                {unpaidCnt > 0 && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-rose-50 text-rose-700 border border-rose-200 normal-case">
                                    {unpaidCnt} unpaid bill{unpaidCnt > 1 ? 's' : ''}
                                  </span>
                                )}
                              </div>
                              {p.phone && (
                                <div className="text-[11px] text-slate-500 font-mono-num">
                                  {p.phone}
                                </div>
                              )}
                            </div>
                            <span
                              className={`text-[11px] font-mono-num font-semibold ${
                                displayBal > 0.01
                                  ? isIn
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {!isIn ? 'Payable: ' : 'Receivable: '}
                              {formatCurrency(biz.currency, displayBal)}
                            </span>
                          </button>
                        );
                      })}

                    {(partyKindFilter === 'delivery'
                      ? selectableDeliveryCompanies.length === 0
                      : partyKindFilter === 'parties'
                        ? selectableParties.length === 0
                        : selectableParties.length === 0 &&
                          selectableDeliveryCompanies.length === 0) && (
                      <div className="p-3 text-slate-400 text-center">
                        {isIn
                          ? 'No matching customer or delivery company found'
                          : 'No matching supplier found'}
                      </div>
                    )}
                  </div>
                )}

                {formPartyName && (
                  <div className="mt-2 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-500">Selected: </span>
                      <strong className="text-slate-900 uppercase">{formPartyName}</strong>
                      {selectedDeliveryCompanyObj && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold">
                          Delivery Company
                        </span>
                      )}
                      {selectedPartyObj && (
                        <span className="ml-1 text-[11px] text-slate-500 font-mono-num">
                          (Balance: {formatCurrency(biz.currency, selectedPartyObj.balance)})
                        </span>
                      )}
                      {selectedDeliveryCompanyObj && selectedDeliveryStats && (
                        <span className="ml-1 text-[11px] text-amber-700 font-mono-num font-semibold">
                          (Receivable Bal: {formatCurrency(biz.currency, selectedDeliveryStats.balance)})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormPartyId('');
                        setFormPartyName('');
                        setFormDeliveryCompanyId('');
                        setFormLinkedTxns([]);
                      }}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Payment Type Splits */}
              <div className="space-y-2">
                <label className="block font-bold text-slate-800">
                  Payment Type <span className="text-rose-500">*</span>
                </label>

                {formSplits.map((sp, idx) => (
                  <div key={sp.id} className="flex items-center gap-2">
                    <select
                      value={sp.method}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormSplits((prev) =>
                          prev.map((row) => (row.id === sp.id ? { ...row, method: val } : row))
                        );
                      }}
                      className="px-3 py-2 border border-slate-300 rounded-xl bg-white text-xs font-medium min-w-[160px] cursor-pointer"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Card">Card</option>
                      <option value="Cheque">Cheque</option>
                      {biz.banks.length > 0 && (
                        <optgroup label="Bank Accounts">
                          {biz.banks.map((bk) => (
                            <option key={bk.id} value={bk.name}>
                              {bk.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {(biz.pettyCashWallets || []).length > 0 && (
                        <optgroup label="Petty Cash Accounts">
                          {(biz.pettyCashWallets || []).map((wl) => {
                            const labelVal = getPettyCashSplitLabel(wl);
                            return (
                              <option key={wl.id} value={labelVal}>
                                {wl.name}
                              </option>
                            );
                          })}
                        </optgroup>
                      )}
                    </select>

                    {formSplits.length > 1 && (
                      <>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={sp.amount || ''}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setFormSplits((prev) => {
                              const next = prev.map((row) =>
                                row.id === sp.id ? { ...row, amount: val } : row
                              );
                              const sum = next.reduce((s, r) => s + (Number(r.amount) || 0), 0);
                              setFormAmount(String(Number(sum.toFixed(2))));
                              return next;
                            });
                          }}
                          placeholder="Amount"
                          className="w-32 px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
                        />
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormSplits((prev) => {
                                const next = prev.filter((r) => r.id !== sp.id);
                                if (next.length === 1) {
                                  const totalAmt = Number(formAmount) || next[0].amount || 0;
                                  return [{ ...next[0], amount: totalAmt }];
                                }
                                return next;
                              });
                            }}
                            className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setFormSplits((prev) => [
                      ...prev,
                      { id: uid(), method: biz.banks[0]?.name || 'Cash', amount: 0 },
                    ])
                  }
                  className="text-xs font-semibold text-[var(--app-primary)] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Payment Type
                </button>
              </div>

              {/* Reference No */}
              <div>
                <label className="block font-bold text-slate-800 mb-1.5">Reference No.</label>
                <input
                  type="text"
                  value={formReference}
                  onChange={(e) => setFormReference(e.target.value)}
                  placeholder="Transaction reference"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Receipt No & Firm / Branch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Receipt No.</label>
                  <input
                    type="text"
                    value={formReceiptNo}
                    onChange={(e) => setFormReceiptNo(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl font-mono-num focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Firm / Branch</label>
                  <select
                    value={formFirmId || defaultFirm.id}
                    onChange={(e) => setFormFirmId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-indigo-500"
                  >
                    {firms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Notes/Description */}
              <div>
                <label className="block font-bold text-slate-800 mb-1.5">Notes/Description</label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Add notes or description"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500"
                />
              </div>

              {formLinkedTxns.length > 0 && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs space-y-1">
                  <div className="font-bold text-blue-900 flex items-center justify-between">
                    <span>Linked Transactions ({formLinkedTxns.length})</span>
                    <span className="font-mono-num">
                      {formatCurrency(
                        biz.currency,
                        formLinkedTxns.reduce((s, l) => s + l.amount, 0)
                      )}
                    </span>
                  </div>
                  <div className="text-[11px] text-blue-700 flex flex-wrap gap-1.5">
                    {formLinkedTxns.map((lt) => (
                      <span
                        key={lt.txnId}
                        className="px-2 py-0.5 rounded bg-white border border-blue-200 font-mono-num"
                      >
                        #{lt.refNo}: {formatCurrency(biz.currency, lt.amount)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* FOOTER WITH LINK PAYMENT + CANCEL + SAVE PAYMENT */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
              <div>
                {(formPartyId || formPartyName) && (
                  <button
                    type="button"
                    onClick={openLinkModal}
                    className="px-4 py-2.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>
                      Link Payment
                      {formLinkedTxns.length > 0 ? ` (${formLinkedTxns.length})` : ''}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  Save Payment
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* LINK PAYMENT TO TXNS MODAL */}
      {linkModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Link Payment to Txns</h3>
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 flex-1 overflow-y-auto text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-700">Party: </span>
                  <span className="font-semibold text-slate-900 uppercase">
                    {formPartyName || '—'}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-slate-600 font-semibold">
                    Total Linked:{' '}
                    <strong className="font-mono-num text-emerald-600">
                      {formatCurrency(biz.currency, totalDraftLinked)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const enteredAmt = Number(formAmount) || 0;
                      let rem = enteredAmt > 0 ? enteredAmt : Infinity;
                      const ordered = [...linkableTransactions].sort((a, b) =>
                        a.date.localeCompare(b.date)
                      );
                      const autoDraft: Record<string, number> = {};
                      for (const row of ordered) {
                        if (rem <= 0.005) break;
                        const alloc = Number(Math.min(row.balance, rem).toFixed(2));
                        if (alloc > 0) {
                          autoDraft[row.txnId] = alloc;
                          if (Number.isFinite(rem)) rem = Math.max(0, rem - alloc);
                        }
                      }
                      setLinkDraftAmounts(autoDraft);
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-lg uppercase cursor-pointer"
                  >
                    AUTO LINK
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkDraftAmounts({})}
                    title="Reset linked amounts"
                    className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                  value={linkFilterType}
                  onChange={(e) => setLinkFilterType(e.target.value)}
                  className="px-3.5 py-2 border border-slate-200 rounded-xl bg-white text-xs min-w-[180px] cursor-pointer"
                >
                  <option value="all">All transactions</option>
                  <option value="sale_invoice">Sale Invoices</option>
                  <option value="purchase_invoice">Purchase Bills</option>
                  <option value="sale_order">Sale Orders</option>
                  <option value="purchase_order">Purchase Orders</option>
                  <option value="sale_return">Sale Return</option>
                  <option value="purchase_return">Purchase Return</option>
                  <option value="expense">Expenses</option>
                </select>

                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={linkSearch}
                    onChange={(e) => setLinkSearch(e.target.value)}
                    placeholder="Search..."
                    className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="py-2.5 px-3 text-left font-bold">Date</th>
                      <th className="py-2.5 px-3 text-left font-bold">Business</th>
                      <th className="py-2.5 px-3 text-left font-bold">Type</th>
                      <th className="py-2.5 px-3 text-left font-bold">Ref/Inv No.</th>
                      <th className="py-2.5 px-3 text-right font-bold">Total</th>
                      <th className="py-2.5 px-3 text-right font-bold">Balance</th>
                      <th className="py-2.5 px-3 text-right font-bold">Linked Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLinkRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 px-4 text-center text-slate-500 space-y-2">
                          <div>No unpaid invoices or bills found for this party.</div>
                          {((!isIn &&
                            selectedPartyObj &&
                            getSupplierPayableBalance(selectedPartyObj) > 0.01) ||
                            (isIn &&
                              selectedPartyObj &&
                              getCustomerReceivableBalance(selectedPartyObj) > 0.01)) && (
                            <div className="inline-flex flex-col items-center gap-2 mt-2 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                              <span className="font-semibold">
                                {isIn
                                  ? 'Customer has Opening / Unbilled Receivable Balance:'
                                  : 'Supplier has Opening / Unbilled Payable Balance:'}{' '}
                                <strong className="font-mono-num">
                                  {formatCurrency(
                                    biz.currency,
                                    isIn
                                      ? getCustomerReceivableBalance(selectedPartyObj)
                                      : getSupplierPayableBalance(selectedPartyObj)
                                  )}
                                </strong>
                              </span>
                              <span className="text-[11px] text-amber-800">
                                Is party ke separate bills nahi hain — Opening Balance settle karne ke liye amount enter kar ke direct Save Payment karein.
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const bal = isIn
                                    ? getCustomerReceivableBalance(selectedPartyObj)
                                    : getSupplierPayableBalance(selectedPartyObj);
                                  handleAmountChange(String(bal));
                                  setLinkModalOpen(false);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Fill{' '}
                                {formatCurrency(
                                  biz.currency,
                                  isIn
                                    ? getCustomerReceivableBalance(selectedPartyObj)
                                    : getSupplierPayableBalance(selectedPartyObj)
                                )}{' '}
                                &amp; Close
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredLinkRows.map((row) => {
                        const linkedVal = linkDraftAmounts[row.txnId] || 0;
                        const checked = linkedVal > 0;
                        return (
                          <tr
                            key={row.txnId}
                            className={checked ? 'bg-indigo-50/40' : 'hover:bg-slate-50'}
                          >
                            <td className="py-2.5 px-3 font-mono-num text-slate-700">
                              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleLinkRow(row)}
                                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                                />
                                <span>{formatDateUS(row.date)}</span>
                              </label>
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${BUSINESS_BADGE_STYLE[row.businessUnit]}`}
                              >
                                {row.businessUnit}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">{row.docType}</td>
                            <td className="py-2.5 px-3 font-mono-num text-slate-800 font-semibold">
                              {row.refNo}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                              {row.total.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                              {row.balance.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max={row.balance}
                                value={linkedVal > 0 ? linkedVal : ''}
                                onChange={(e) => {
                                  const raw = Number(e.target.value) || 0;
                                  const clamped = Math.max(0, Math.min(row.balance, raw));
                                  setLinkDraftAmounts((prev) => {
                                    const next = { ...prev };
                                    if (clamped <= 0) delete next[row.txnId];
                                    else next[row.txnId] = clamped;
                                    return next;
                                  });
                                }}
                                placeholder="0.00"
                                className="w-28 px-2.5 py-1.5 text-right border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500 bg-white"
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-4 text-xs">
              <div className="text-slate-700 font-semibold">
                Unused Amount:{' '}
                <strong className="font-mono-num text-slate-900">
                  {unusedLinkAmount.toFixed(2)}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyLinkDone}
                className="px-5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-xl font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE RECEIPT / LIST AREA (portaled to document.body outside .no-print) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="hidden print:block p-8 text-slate-900 bg-white">
            {printingPayment ? (
              <div className="max-w-lg mx-auto border border-slate-300 rounded-lg p-6 space-y-4">
                <div className="text-center border-b border-slate-300 pb-3">
                  <h1 className="text-lg font-bold uppercase">{biz.name}</h1>
                  {biz.address && <p className="text-xs text-slate-600">{biz.address}</p>}
                  {biz.phone && <p className="text-xs text-slate-600">Phone: {biz.phone}</p>}
                  <div className="mt-2 text-sm font-bold uppercase tracking-wide">
                    {printingPayment.type === 'Received'
                      ? 'Payment Receipt (In)'
                      : 'Payment Voucher (Out)'}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <strong>Receipt No:</strong> {printingPayment.receiptNo || '-'}
                  </div>
                  <div className="text-right">
                    <strong>Date:</strong> {formatDateSlash(printingPayment.date)}
                  </div>
                  <div>
                    <strong>Party:</strong> {printingPayment.partyName}
                  </div>
                  <div className="text-right">
                    <strong>Mode:</strong> {getPaymentBadgeLabel(printingPayment, bankNameSet)}
                  </div>
                  {printingPayment.reference && (
                    <div className="col-span-2">
                      <strong>Reference:</strong> {printingPayment.reference}
                    </div>
                  )}
                  {printingPayment.note && (
                    <div className="col-span-2">
                      <strong>Notes:</strong> {printingPayment.note}
                    </div>
                  )}
                </div>
                <div className="border-t border-b border-slate-300 py-3 flex justify-between text-base font-bold">
                  <span>Amount {printingPayment.type}:</span>
                  <span className="font-mono-num">
                    {formatCurrency(biz.currency, printingPayment.amount)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex justify-between items-end border-b border-slate-300 pb-3">
                  <div>
                    <h1 className="text-lg font-bold uppercase">{biz.name}</h1>
                    <p className="text-xs text-slate-600">
                      {isIn ? 'Payment Received Report' : 'Payments Out Report'}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <div>
                      <strong>Total:</strong> {formatCurrency(biz.currency, totals.total)}
                    </div>
                    <div>
                      <strong>Date:</strong> {formatDateSlash(todayStr())}
                    </div>
                  </div>
                </div>
                <table className="w-full text-xs border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 py-1.5 px-2 text-left">Date</th>
                      <th className="border border-slate-300 py-1.5 px-2 text-left">Business</th>
                      <th className="border border-slate-300 py-1.5 px-2 text-left">Party</th>
                      <th className="border border-slate-300 py-1.5 px-2 text-left">Mode</th>
                      <th className="border border-slate-300 py-1.5 px-2 text-left">Receipt No</th>
                      <th className="border border-slate-300 py-1.5 px-2 text-left">Reference</th>
                      <th className="border border-slate-300 py-1.5 px-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="border border-slate-300 py-1 px-2">
                          {formatDateSlash(p.date)}
                        </td>
                        <td className="border border-slate-300 py-1 px-2">
                          {getPaymentBusinessSource(p, biz)}
                        </td>
                        <td className="border border-slate-300 py-1 px-2">{p.partyName}</td>
                        <td className="border border-slate-300 py-1 px-2">
                          {getPaymentBadgeLabel(p, bankNameSet)}
                        </td>
                        <td className="border border-slate-300 py-1 px-2">{p.receiptNo || '-'}</td>
                        <td className="border border-slate-300 py-1 px-2">{p.reference || '-'}</td>
                        <td className="border border-slate-300 py-1 px-2 text-right font-mono-num">
                          {formatCurrency(biz.currency, p.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>,
          document.body
        )}

      <PasscodePromptModal
        open={Boolean(passcodeChallenge)}
        title={passcodeChallenge?.title}
        description={passcodeChallenge?.description}
        actionLabel={passcodeChallenge?.actionLabel}
        biz={biz}
        onVerified={() => {
          const fn = passcodeChallenge?.run;
          setPasscodeChallenge(null);
          fn?.();
        }}
        onCancel={() => setPasscodeChallenge(null)}
      />
    </div>
  );
};
