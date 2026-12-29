import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Landmark,
  Phone,
  Plus,
  Search,
  Trash2,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  DeliveryCompanyRecord,
  PaymentLinkedTxn,
  PaymentRecord,
} from '../types';
import {
  calculateCompanyDeliveryFees,
  ComputedDeliveryInvoiceRow,
  computeDeliveryCompanyLedger,
  computeInvoiceDeliveryAmounts,
  DeliveryAccountReceiptRow,
  formatCurrency,
  getDefaultFirm,
  todayStr,
  uid,
} from '../data/store';
import {
  applyDeliveryStatusChangeToBiz,
  isInvoiceCodDelivered,
} from '../utils/txAccounting';
import { syncLinkedOnlineOrderForInvoice } from '../services/publicStoreService';

interface DeliveryCompanyModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

interface CompanyFormState {
  companyName: string;
  contactPerson: string;
  contactNumber: string;
  trackingUrl: string;
  serviceRate: string;
  perKgRate: string;
  perBoxRate: string;
  rateUpTo500g: string;
  rate500gTo1kg: string;
  additionalWeightRate: string;
  additionalWeightUnit: 'per_500g' | 'per_kg' | 'proportional_kg';
  codHandlingPct: string;
  salesTaxPct: string;
  incomeTaxPct: string;
  taxBasis: 'cod_amount' | 'split_gst_fee_wht_cod' | 'delivery_charges';
  returnChargeMode: 'base_delivery' | 'full_delivery' | 'custom' | 'none';
  returnFixedRate: string;
  active: boolean;
}

const EMPTY_FORM: CompanyFormState = {
  companyName: '',
  contactPerson: '',
  contactNumber: '',
  trackingUrl: '',
  serviceRate: '',
  perKgRate: '',
  perBoxRate: '',
  rateUpTo500g: '',
  rate500gTo1kg: '',
  additionalWeightRate: '',
  additionalWeightUnit: 'per_500g',
  codHandlingPct: '',
  salesTaxPct: '',
  incomeTaxPct: '',
  taxBasis: 'cod_amount',
  returnChargeMode: 'base_delivery',
  returnFixedRate: '',
  active: true,
};

function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const DeliveryCompanyModule: React.FC<DeliveryCompanyModuleProps> = ({
  biz,
  onUpdateBiz,
}) => {
  const companies = useMemo(() => biz.deliveryCompanies || [], [biz.deliveryCompanies]);

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('all');
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<
    'all' | 'confirmed' | 'delivered' | 'returned'
  >('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CompanyFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DeliveryCompanyRecord | null>(null);
  const [copiedId, setCopiedId] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Receive / Record Payment Modal (writes unified PaymentRecord synced with Payment In & Cash/Bank)
  const [paymentModalCompany, setPaymentModalCompany] = useState<DeliveryCompanyRecord | null>(
    null
  );
  const [targetInvoiceId, setTargetInvoiceId] = useState<string>('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayStr());
  const [payMode, setPayMode] = useState('Cash');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2500);
  };

  const ledgerByCompany = useMemo(() => computeDeliveryCompanyLedger(biz), [biz]);

  const filteredCompanies = useMemo(() => {
    const q = (appliedSearch || searchInput).trim().toLowerCase();
    return companies.filter((c) => {
      const isActive = c.active !== false;
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'inactive' && isActive) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q) ||
        c.contactNumber.toLowerCase().includes(q) ||
        c.trackingUrl.toLowerCase().includes(q)
      );
    });
  }, [companies, appliedSearch, searchInput, statusFilter]);

  const activeSelectedCompany = useMemo(
    () => companies.find((c) => c.id === selectedCompanyId) || null,
    [companies, selectedCompanyId]
  );

  const detailDeliveries = useMemo(() => {
    const baseRows: ComputedDeliveryInvoiceRow[] = activeSelectedCompany
      ? ledgerByCompany[activeSelectedCompany.id]?.invoices || []
      : filteredCompanies.flatMap((c) => ledgerByCompany[c.id]?.invoices || []);

    const filtered =
      deliveryStatusFilter === 'all'
        ? baseRows
        : baseRows.filter((r) => r.status === deliveryStatusFilter);

    return [...filtered].sort((a, b) => b.inv.date.localeCompare(a.inv.date));
  }, [activeSelectedCompany, filteredCompanies, ledgerByCompany, deliveryStatusFilter]);

  const detailReceipts = useMemo(() => {
    if (activeSelectedCompany) {
      return ledgerByCompany[activeSelectedCompany.id]?.receipts || [];
    }
    const all: DeliveryAccountReceiptRow[] = [];
    for (const c of filteredCompanies) {
      const stats = ledgerByCompany[c.id];
      if (stats) all.push(...stats.receipts);
    }
    return all.sort((a, b) => b.date.localeCompare(a.date));
  }, [activeSelectedCompany, filteredCompanies, ledgerByCompany]);

  const metrics = useMemo(() => {
    const scope = activeSelectedCompany ? [activeSelectedCompany] : filteredCompanies;
    let totalServiceCharges = 0;
    let totalInvoiceAmount = 0;
    let totalCustomerReceived = 0;
    let totalCustomerBalance = 0;
    let totalPayableAmount = 0;
    let totalReceived = 0;
    let totalBalance = 0;
    let totalInvoices = 0;
    let codCount = 0;
    let onlineCount = 0;
    let confirmedCount = 0;
    let confirmedAmount = 0;
    let deliveredCount = 0;
    let deliveredAmount = 0;
    let returnedCount = 0;
    let returnedAmount = 0;
    let returnedFeeDeduction = 0;
    const accountTotals: Record<string, number> = {};

    for (const c of scope) {
      const stats = ledgerByCompany[c.id];
      if (!stats) continue;
      totalInvoices += stats.invoiceCount;
      codCount += stats.codCount;
      onlineCount += stats.onlineCount;
      confirmedCount += stats.confirmedCount;
      confirmedAmount += stats.confirmedAmount;
      deliveredCount += stats.deliveredCount;
      deliveredAmount += stats.deliveredAmount;
      returnedCount += stats.returnedCount;
      returnedAmount += stats.returnedAmount;
      returnedFeeDeduction += stats.returnedFeeDeduction;
      totalServiceCharges += stats.totalServiceCharges;
      totalInvoiceAmount += stats.totalInvoiceAmount;
      totalCustomerReceived += stats.totalCustomerReceived;
      totalCustomerBalance += stats.totalCustomerBalance;
      totalPayableAmount += stats.totalPayableAmount;
      totalReceived += stats.totalReceived;
      totalBalance += stats.balance;
      for (const [acc, amt] of Object.entries(stats.accountTotals)) {
        accountTotals[acc] = (accountTotals[acc] || 0) + amt;
      }
    }
    return {
      totalCompanies: companies.length,
      activeCount: companies.filter((c) => c.active !== false).length,
      totalInvoices,
      codCount,
      onlineCount,
      confirmedCount,
      confirmedAmount,
      deliveredCount,
      deliveredAmount,
      returnedCount,
      returnedAmount,
      returnedFeeDeduction,
      totalServiceCharges,
      totalInvoiceAmount,
      totalCustomerReceived,
      totalCustomerBalance,
      totalPayableAmount,
      totalReceived,
      totalBalance,
      accountTotals,
    };
  }, [activeSelectedCompany, filteredCompanies, companies, ledgerByCompany]);

  const handleSearchCompanySubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchInput.trim().toLowerCase();
    setAppliedSearch(searchInput.trim());
    if (!q) {
      setSelectedCompanyId('all');
      return;
    }
    const exactOrFirst =
      companies.find((c) => c.companyName.toLowerCase() === q) ||
      companies.find(
        (c) =>
          c.companyName.toLowerCase().includes(q) ||
          c.contactPerson.toLowerCase().includes(q) ||
          c.contactNumber.toLowerCase().includes(q)
      );
    if (exactOrFirst) {
      setSelectedCompanyId(exactOrFirst.id);
    }
  };

  const openAddModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (company: DeliveryCompanyRecord) => {
    setEditingId(company.id);
    setForm({
      companyName: company.companyName,
      contactPerson: company.contactPerson,
      contactNumber: company.contactNumber,
      trackingUrl: company.trackingUrl,
      serviceRate: company.serviceRate ? String(company.serviceRate) : '',
      perKgRate: company.perKgRate ? String(company.perKgRate) : '',
      perBoxRate: company.perBoxRate ? String(company.perBoxRate) : '',
      rateUpTo500g: company.rateUpTo500g ? String(company.rateUpTo500g) : '',
      rate500gTo1kg: company.rate500gTo1kg ? String(company.rate500gTo1kg) : '',
      additionalWeightRate: company.additionalWeightRate
        ? String(company.additionalWeightRate)
        : '',
      additionalWeightUnit: company.additionalWeightUnit || 'per_500g',
      codHandlingPct:
        company.codHandlingPct !== undefined && company.codHandlingPct !== 0
          ? String(company.codHandlingPct)
          : '',
      salesTaxPct:
        company.salesTaxPct !== undefined && company.salesTaxPct !== 0
          ? String(company.salesTaxPct)
          : '',
      incomeTaxPct:
        company.incomeTaxPct !== undefined && company.incomeTaxPct !== 0
          ? String(company.incomeTaxPct)
          : '',
      taxBasis: company.taxBasis || 'cod_amount',
      returnChargeMode: company.returnChargeMode || 'base_delivery',
      returnFixedRate: company.returnFixedRate ? String(company.returnFixedRate) : '',
      active: company.active !== false,
    });
    setFormError('');
    setModalOpen(true);
  };

  const modalLiveSample = useMemo(() => {
    const tempCo: DeliveryCompanyRecord = {
      id: 'preview',
      companyName: form.companyName || 'Courier',
      contactPerson: '',
      contactNumber: '',
      trackingUrl: '',
      serviceRate: Math.max(0, Number(form.serviceRate) || 0),
      perKgRate: Math.max(0, Number(form.perKgRate) || 0),
      perBoxRate: Math.max(0, Number(form.perBoxRate) || 0),
      rateUpTo500g: Math.max(0, Number(form.rateUpTo500g) || 0),
      rate500gTo1kg: Math.max(0, Number(form.rate500gTo1kg) || 0),
      additionalWeightRate: Math.max(0, Number(form.additionalWeightRate) || 0),
      additionalWeightUnit: form.additionalWeightUnit,
      codHandlingPct: Math.max(0, Number(form.codHandlingPct) || 0),
      salesTaxPct: Math.max(0, Number(form.salesTaxPct) || 0),
      incomeTaxPct: Math.max(0, Number(form.incomeTaxPct) || 0),
      taxBasis: form.taxBasis,
      returnChargeMode: form.returnChargeMode,
      returnFixedRate: Math.max(0, Number(form.returnFixedRate) || 0),
      createdAt: todayStr(),
    };
    return calculateCompanyDeliveryFees({
      company: tempCo,
      chargeType: 'per_kg',
      weightKg: 0.325,
      codAmount: 5000,
      isCod: true,
    });
  }, [form]);

  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.companyName.trim();
    if (!cleanName) {
      setFormError('Please enter Company Name.');
      return;
    }

    const r500 = Math.max(0, Number(form.rateUpTo500g) || 0);
    const r1kg = Math.max(0, Number(form.rate500gTo1kg) || 0);
    const rExtra = Math.max(0, Number(form.additionalWeightRate) || 0);
    const legacyPerKg = Math.max(0, Number(form.perKgRate) || 0);

    const record: DeliveryCompanyRecord = {
      id: editingId || uid(),
      companyName: cleanName,
      contactPerson: form.contactPerson.trim(),
      contactNumber: form.contactNumber.trim(),
      trackingUrl: form.trackingUrl.trim(),
      serviceRate: Math.max(0, Number(form.serviceRate) || 0),
      perKgRate: legacyPerKg > 0 ? legacyPerKg : r1kg,
      perBoxRate: Math.max(0, Number(form.perBoxRate) || 0),
      rateUpTo500g: r500,
      rate500gTo1kg: r1kg,
      additionalWeightRate: rExtra,
      additionalWeightUnit: form.additionalWeightUnit,
      codHandlingPct: Math.max(0, Number(form.codHandlingPct) || 0),
      salesTaxPct: Math.max(0, Number(form.salesTaxPct) || 0),
      incomeTaxPct: Math.max(0, Number(form.incomeTaxPct) || 0),
      taxBasis: form.taxBasis,
      returnChargeMode: form.returnChargeMode,
      returnFixedRate: Math.max(0, Number(form.returnFixedRate) || 0),
      active: form.active,
      createdAt: editingId
        ? companies.find((c) => c.id === editingId)?.createdAt || todayStr()
        : todayStr(),
    };

    onUpdateBiz((b) => {
      const existing = b.deliveryCompanies || [];
      const next = editingId
        ? existing.map((c) => (c.id === editingId ? record : c))
        : [record, ...existing];
      return { ...b, deliveryCompanies: next };
    });

    setModalOpen(false);
    setForm(EMPTY_FORM);
    setEditingId(null);
    showToast(editingId ? 'Delivery company updated.' : 'Delivery company saved.');
  };

  const handleToggleActive = (companyId: string) => {
    onUpdateBiz((b) => ({
      ...b,
      deliveryCompanies: (b.deliveryCompanies || []).map((c) =>
        c.id === companyId ? { ...c, active: c.active === false } : c
      ),
    }));
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const idToRemove = deleteTarget.id;
    onUpdateBiz((b) => ({
      ...b,
      deliveryCompanies: (b.deliveryCompanies || []).filter((c) => c.id !== idToRemove),
    }));
    if (selectedCompanyId === idToRemove) setSelectedCompanyId('all');
    setDeleteTarget(null);
    showToast('Delivery company removed.');
  };

  const handleCopyTrackingUrl = async (company: DeliveryCompanyRecord) => {
    if (!company.trackingUrl) return;
    try {
      await navigator.clipboard.writeText(company.trackingUrl);
      setCopiedId(company.id);
      setTimeout(() => setCopiedId(''), 1800);
      showToast('Tracking URL copied.');
    } catch {
      showToast(company.trackingUrl);
    }
  };

  const handleChangeDeliveryStatus = (
    invoiceId: string,
    nextStatus: 'confirmed' | 'delivered' | 'returned'
  ) => {
    onUpdateBiz((b) => applyDeliveryStatusChangeToBiz(b, invoiceId, nextStatus));
    void syncLinkedOnlineOrderForInvoice(biz, invoiceId, nextStatus);
    showToast(
      nextStatus === 'delivered'
        ? 'Marked Delivered — Invoice marked Paid; COD receivable transferred to Delivery Co. Account.'
        : nextStatus === 'returned'
          ? 'Marked Returned — Return delivery fee deducted from courier payable.'
          : 'Marked Confirmed (In Transit).'
    );
  };

  const openPaymentModal = (
    company: DeliveryCompanyRecord,
    invoiceRow?: ComputedDeliveryInvoiceRow
  ) => {
    const stats = ledgerByCompany[company.id];
    const suggested = invoiceRow
      ? invoiceRow.courierBalance > 0
        ? String(Number(invoiceRow.courierBalance.toFixed(2)))
        : ''
      : stats && stats.balance > 0
        ? String(Number(stats.balance.toFixed(2)))
        : '';
    setPaymentModalCompany(company);
    setTargetInvoiceId(invoiceRow ? invoiceRow.inv.id : '');
    setPayAmount(suggested);
    setPayDate(todayStr());
    setPayMode('Cash');
    setPayRef('');
    setPayNote(
      invoiceRow
        ? `COD recovery for Inv #${invoiceRow.inv.invNo}`
        : `COD recovery from ${company.companyName}`
    );
    setPayError('');
  };

  const handleSavePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalCompany) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0) {
      setPayError('Enter a valid amount greater than 0.');
      return;
    }

    onUpdateBiz((b) => {
      const firm = getDefaultFirm(b);
      const receivedPayments = (b.payments || []).filter((p) => p.type === 'Received');
      const numericNos = receivedPayments
        .map((p) => parseInt(String(p.receiptNo || ''), 10))
        .filter((n) => !Number.isNaN(n) && n > 0);
      const nextNo = String(
        (numericNos.length > 0 ? Math.max(...numericNos) : receivedPayments.length) + 1
      );

      let linkedTxns: PaymentLinkedTxn[] | undefined;
      let updatedInvoices = b.invoices;

      if (targetInvoiceId) {
        const targetInv = b.invoices.find((inv) => inv.id === targetInvoiceId);
        if (targetInv) {
          linkedTxns = [
            {
              txnId: targetInv.id,
              source: 'invoice',
              docType: 'delivery_cod',
              refNo: `${targetInv.invNo} (${targetInv.partyName})`,
              amount: Number(amt.toFixed(2)),
            },
          ];
          updatedInvoices = b.invoices.map((inv) => {
            if (inv.id !== targetInvoiceId) return inv;
            const nextDeliveryPaid = Number(
              ((Number(inv.deliveryPaidAmount) || 0) + amt).toFixed(2)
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
                  : nextDeliveryPaid >= payableAmount - 0.01
                    ? 'Paid'
                    : nextDeliveryPaid > 0.01
                      ? 'Partial'
                      : 'Unpaid';
            return {
              ...inv,
              deliveryPaidAmount: nextDeliveryPaid,
              ...(codDelivered ? { paidAmount: Number(inv.grandTotal.toFixed(2)) } : {}),
              status: nextStatus,
            };
          });
        }
      }

      const newPayment: PaymentRecord = {
        id: uid(),
        receiptNo: nextNo,
        date: payDate || todayStr(),
        partyId: '',
        partyName: paymentModalCompany.companyName,
        deliveryCompanyId: paymentModalCompany.id,
        deliveryCompanyName: paymentModalCompany.companyName,
        type: 'Received',
        amount: Number(amt.toFixed(2)),
        payMode,
        paymentSplits: [{ id: uid(), method: payMode, amount: Number(amt.toFixed(2)) }],
        reference: payRef.trim() || undefined,
        note: payNote.trim(),
        firmId: firm.id,
        firmName: firm.name,
        linkedTxns,
      };

      const updatedBanks = b.banks.map((bk) =>
        bk.name === payMode || bk.id === payMode ? { ...bk, balance: bk.balance + amt } : bk
      );

      return {
        ...b,
        invoices: updatedInvoices,
        banks: updatedBanks,
        payments: [newPayment, ...(b.payments || [])],
      };
    });

    setPaymentModalCompany(null);
    setTargetInvoiceId('');
    showToast(
      `Recorded ${formatCurrency(biz.currency, amt)} in ${payMode} for ${paymentModalCompany.companyName}.`
    );
  };

  const handleDeleteReceipt = (receipt: DeliveryAccountReceiptRow) => {
    onUpdateBiz((b) => {
      if (receipt.source === 'legacy') {
        return {
          ...b,
          deliveryCompanyPayments: (b.deliveryCompanyPayments || []).filter(
            (p) => p.id !== receipt.id
          ),
        };
      }

      const pay = (b.payments || []).find((p) => p.id === receipt.id);
      if (!pay) return b;

      const splits =
        pay.paymentSplits && pay.paymentSplits.length > 0
          ? pay.paymentSplits
          : [{ id: 'single', method: pay.payMode || 'Cash', amount: pay.amount }];

      const updatedBanks = b.banks.map((bk) => {
        const splitTotal = splits
          .filter((sp) => sp.method === bk.name || sp.method === bk.id)
          .reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
        if (splitTotal === 0) return bk;
        return { ...bk, balance: bk.balance - splitTotal };
      });

      const linkedMap = new Map<string, number>();
      (pay.linkedTxns || []).forEach((lt) =>
        linkedMap.set(lt.txnId, (linkedMap.get(lt.txnId) || 0) + lt.amount)
      );

      const updatedInvoices =
        linkedMap.size > 0
          ? b.invoices.map((inv) => {
              const delta = linkedMap.get(inv.id);
              if (!delta) return inv;
              const nextDeliveryPaid = Math.max(
                0,
                Number(((inv.deliveryPaidAmount || 0) - delta).toFixed(2))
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
                    : nextDeliveryPaid >= payableAmount - 0.01
                      ? 'Paid'
                      : nextDeliveryPaid > 0.01
                        ? 'Partial'
                        : 'Unpaid';
              return {
                ...inv,
                deliveryPaidAmount: nextDeliveryPaid,
                ...(codDelivered ? { paidAmount: Number(inv.grandTotal.toFixed(2)) } : {}),
                status: nextStatus,
              };
            })
          : b.invoices;

      return {
        ...b,
        banks: updatedBanks,
        invoices: updatedInvoices,
        payments: (b.payments || []).filter((p) => p.id !== receipt.id),
      };
    });
    showToast('COD payment entry deleted and balances reversed.');
  };

  const accountEntries = Object.entries(metrics.accountTotals).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-5">
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header + Top Company Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                Delivery Company Setup &amp; COD Accounting
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track COD dispatches, Delivered &amp; Returned orders, courier charges, recoveries synced with Payment In, and exact Cash/Bank account receipts.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Company</span>
          </button>
        </div>

        {/* Top Company Search Bar + Search Button + Quick Company Dropdown */}
        <form
          onSubmit={handleSearchCompanySubmit}
          className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (!e.target.value.trim()) {
                  setAppliedSearch('');
                }
              }}
              placeholder="Search delivery company name to view its details & deliveries..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </button>

          <select
            value={selectedCompanyId}
            onChange={(e) => setSelectedCompanyId(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-800 cursor-pointer min-w-[200px]"
          >
            <option value="all">All Delivery Companies ({companies.length})</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.companyName}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {(['all', 'active', 'inactive'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'All' : tab === 'active' ? 'Active' : 'Inactive'}
              </button>
            ))}
          </div>
        </form>
      </div>

      {/* 8-Point COD & Delivery Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">1. Delivery Companies</div>
          <div className="text-xl font-bold text-slate-900 font-mono-num mt-1">
            {metrics.totalCompanies}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
            {metrics.activeCount} active · COD: {metrics.codCount} · Conf: {metrics.confirmedCount}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">2. Courier Charges &amp; Tax</div>
          <div className="text-xl font-bold text-rose-700 font-mono-num mt-1">
            {formatCurrency(biz.currency, metrics.totalServiceCharges)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
            {metrics.returnedFeeDeduction > 0
              ? `Incl. ${formatCurrency(biz.currency, metrics.returnedFeeDeduction)} return fee cut`
              : 'Weight + COD handling + taxes'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">3. Total Invoices Amount</div>
          <div className="text-xl font-bold text-slate-900 font-mono-num mt-1">
            {formatCurrency(biz.currency, metrics.totalInvoiceAmount)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
            {metrics.totalInvoices - metrics.returnedCount} active · {metrics.returnedCount} returned
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">4. Received From Customer</div>
          <div className="text-xl font-bold text-emerald-700 font-mono-num mt-1">
            {formatCurrency(biz.currency, metrics.totalCustomerReceived)}
          </div>
          <div className="text-[11px] text-amber-700 font-mono-num mt-0.5">
            Cust. Balance: {formatCurrency(biz.currency, metrics.totalCustomerBalance)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">5. Payable Amount (Inv - Svc)</div>
          <div className="text-xl font-bold text-indigo-700 font-mono-num mt-1">
            {formatCurrency(biz.currency, metrics.totalPayableAmount)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Net receivable from courier
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">6. Delivered &amp; Collected</div>
          <div className="text-xl font-bold text-emerald-700 font-mono-num mt-1">
            {metrics.deliveredCount}{' '}
            <span className="text-xs font-semibold text-slate-500">orders</span>
          </div>
          <div className="text-[11px] text-emerald-700 font-mono-num mt-0.5">
            {formatCurrency(biz.currency, metrics.deliveredAmount)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">7a. Courier Remitted (In)</div>
          <div className="text-xl font-bold text-emerald-700 font-mono-num mt-1">
            {formatCurrency(biz.currency, metrics.totalReceived)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {detailReceipts.length} Payment In settlements
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">7b. Remaining Courier Balance</div>
          <div
            className={`text-xl font-bold font-mono-num mt-1 ${
              metrics.totalBalance > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {formatCurrency(biz.currency, metrics.totalBalance)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {activeSelectedCompany
              ? activeSelectedCompany.companyName
              : 'Payable minus remitted'}
          </div>
        </div>
      </div>

      {/* Companies Directory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Delivery Companies ({filteredCompanies.length})
          </h3>
          {activeSelectedCompany && (
            <button
              type="button"
              onClick={() => setSelectedCompanyId('all')}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              Show All Companies
            </button>
          )}
        </div>

        {companies.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Truck className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="text-sm font-bold text-slate-900">No Delivery Companies Added</h3>
              <p className="text-xs text-slate-500">
                Add your courier partners with contact details, tracking URL, service rate, per KG rate, and per box rate.
              </p>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Company</span>
              </button>
            </div>
          </div>
        ) : filteredCompanies.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            No delivery companies match your search or status filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  <th className="py-3 px-4 whitespace-nowrap">Company Name</th>
                  <th className="py-3 px-4 whitespace-nowrap">Contact</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tracking URL</th>
                  <th className="py-3 px-4 whitespace-nowrap">Weight Slabs &amp; COD/Tax %</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Courier Charges</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Invoices Amt</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Cust. Recv</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Payable (Inv - Svc)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Courier Recv</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Balance</th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredCompanies.map((company) => {
                  const isActive = company.active !== false;
                  const isSelected = selectedCompanyId === company.id;
                  const safeHref = normalizeExternalUrl(company.trackingUrl);
                  const stats = ledgerByCompany[company.id];

                  return (
                    <tr
                      key={company.id}
                      onClick={() => setSelectedCompanyId(company.id)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{company.companyName}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          COD {stats?.codCount || 0} · Conf {stats?.confirmedCount || 0} · Del{' '}
                          {stats?.deliveredCount || 0} · Ret {stats?.returnedCount || 0}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <div className="inline-flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{company.contactPerson || '—'}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num mt-0.5 flex items-center gap-1.5">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{company.contactNumber || '—'}</span>
                        </div>
                      </td>
                      <td
                        className="py-3 px-4 max-w-[180px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {company.trackingUrl ? (
                          <div className="flex items-center gap-1.5">
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-indigo-600 hover:text-indigo-800 hover:underline truncate inline-flex items-center gap-1"
                              title={company.trackingUrl}
                            >
                              <span className="truncate">{company.trackingUrl}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopyTrackingUrl(company)}
                              title="Copy Tracking URL"
                              className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer shrink-0"
                            >
                              {copiedId === company.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-[11px] text-slate-700 whitespace-nowrap">
                        <div>
                          {(company.rateUpTo500g || company.rate500gTo1kg) ? (
                            <>
                              500g: {formatCurrency(biz.currency, company.rateUpTo500g || 0)} · 1kg:{' '}
                              {formatCurrency(biz.currency, company.rate500gTo1kg || 0)}
                            </>
                          ) : (
                            <>
                              Svc: {formatCurrency(biz.currency, company.serviceRate)} · KG:{' '}
                              {formatCurrency(biz.currency, company.perKgRate)}
                            </>
                          )}
                        </div>
                        <div className="text-slate-500">
                          COD: {company.codHandlingPct || 0}% · Tax:{' '}
                          {(company.salesTaxPct || 0) + (company.incomeTaxPct || 0)}% (
                          {company.salesTaxPct || 0}%S+{company.incomeTaxPct || 0}%I)
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-rose-700 font-mono-num whitespace-nowrap">
                        {formatCurrency(biz.currency, stats?.totalServiceCharges || 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900 font-mono-num whitespace-nowrap">
                        {formatCurrency(biz.currency, stats?.totalInvoiceAmount || 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-700 font-mono-num whitespace-nowrap">
                        <div>{formatCurrency(biz.currency, stats?.totalCustomerReceived || 0)}</div>
                        <div className="text-[10px] text-amber-700">
                          Bal: {formatCurrency(biz.currency, stats?.totalCustomerBalance || 0)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-indigo-700 font-mono-num whitespace-nowrap">
                        {formatCurrency(biz.currency, stats?.totalPayableAmount || 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-700 font-mono-num whitespace-nowrap">
                        {formatCurrency(biz.currency, stats?.totalReceived || 0)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-bold font-mono-num whitespace-nowrap ${
                          (stats?.balance || 0) > 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(biz.currency, stats?.balance || 0)}
                      </td>
                      <td
                        className="py-3 px-4 text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleActive(company.id)}
                          className={`text-xs font-semibold cursor-pointer hover:underline ${
                            isActive ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openPaymentModal(company)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors"
                            title="Record Received Payment"
                          >
                            <Wallet className="w-3 h-3" />
                            <span>Receive</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedCompanyId(company.id)}
                            className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg cursor-pointer transition-colors"
                            title="View Company Deliveries Below"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(company)}
                            className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg cursor-pointer transition-colors"
                            title="Edit Company"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(company)}
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                            title="Delete Company"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline Company Deliveries & Invoice Breakdown List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {activeSelectedCompany
                ? `${activeSelectedCompany.companyName} — All Deliveries (${detailDeliveries.length})`
                : `All Company Deliveries (${detailDeliveries.length})`}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {activeSelectedCompany
                ? `${activeSelectedCompany.contactPerson || 'No contact'} · ${
                    activeSelectedCompany.contactNumber || 'No phone'
                  }`
                : 'Update delivery status (Confirmed, Delivered & Paid, Returned) or receive COD payments.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'confirmed', 'delivered', 'returned'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setDeliveryStatusFilter(st)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                    deliveryStatusFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all'
                    ? 'All'
                    : st === 'confirmed'
                      ? 'Confirmed'
                      : st === 'delivered'
                        ? 'Delivered'
                        : 'Returned'}
                </button>
              ))}
            </div>
            {activeSelectedCompany && (
              <button
                type="button"
                onClick={() => openPaymentModal(activeSelectedCompany)}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Receive Payment</span>
              </button>
            )}
          </div>
        </div>

        {detailDeliveries.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-slate-400">
            {activeSelectedCompany
              ? `No Sale Invoices match this filter for ${activeSelectedCompany.companyName}.`
              : 'No Sale Invoices match this filter yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  <th className="py-3 px-4 whitespace-nowrap">Invoice No</th>
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  {!activeSelectedCompany && (
                    <th className="py-3 px-4 whitespace-nowrap">Company</th>
                  )}
                  <th className="py-3 px-4 whitespace-nowrap">Customer Name</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tracking ID</th>
                  <th className="py-3 px-4 whitespace-nowrap">Delivery Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Service Charges</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Invoice Amount</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Received (Cust.)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Balance</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Payable (Inv - Svc)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Courier Due</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detailDeliveries.map((row) => {
                  const companyObj = companies.find((c) => c.id === row.inv.deliveryCompanyId);
                  const isReturned = row.status === 'returned';
                  return (
                    <tr
                      key={row.inv.id}
                      className={isReturned ? 'bg-rose-50/40' : 'hover:bg-slate-50/80'}
                    >
                      <td className="py-2.5 px-4 font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        #{row.inv.invNo}
                        {(row.inv.deliveryPaymentMode || row.isCod) && (
                          <span className="ml-1.5 text-[10px] font-semibold text-indigo-700">
                            ({row.inv.deliveryPaymentMode || 'COD'})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                        {row.inv.date}
                      </td>
                      {!activeSelectedCompany && (
                        <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                          {row.companyName}
                        </td>
                      )}
                      <td className="py-2.5 px-4 text-slate-800">
                        <div>{row.inv.partyName}</div>
                        {row.inv.deliveryLocation && (
                          <div className="text-[11px] text-slate-500">
                            {row.inv.deliveryLocation}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                        {row.inv.deliveryTrackingNo || '—'}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <select
                          value={row.status}
                          onChange={(e) =>
                            handleChangeDeliveryStatus(
                              row.inv.id,
                              e.target.value as 'confirmed' | 'delivered' | 'returned'
                            )
                          }
                          className={`px-2 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                            row.status === 'delivered'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : row.status === 'returned'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="delivered">Delivered (Paid)</option>
                          <option value="returned">Returned</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num whitespace-nowrap">
                        <div className="font-semibold text-rose-700">
                          {formatCurrency(biz.currency, row.deliveryCharges)}
                        </div>
                        {!isReturned && (row.codHandlingFee > 0 || row.salesTaxAmt + row.incomeTaxAmt > 0) ? (
                          <div className="text-[10px] text-slate-500">
                            Base {formatCurrency(biz.currency, row.baseDeliveryCharge)}
                            {row.codHandlingFee > 0
                              ? ` + COD ${formatCurrency(biz.currency, row.codHandlingFee)}`
                              : ''}
                            {row.salesTaxAmt + row.incomeTaxAmt > 0
                              ? ` + Tax ${formatCurrency(biz.currency, row.salesTaxAmt + row.incomeTaxAmt)}`
                              : ''}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-500">
                            {isReturned
                              ? 'Return Delivery Fee'
                              : row.inv.deliveryChargeType === 'per_kg' && row.inv.deliveryKg
                                ? `${Number((row.inv.deliveryKg * 1000).toFixed(0))}g (${row.slabLabel})`
                                : row.slabLabel}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(biz.currency, row.invoiceAmount)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-emerald-700 whitespace-nowrap">
                        {formatCurrency(biz.currency, row.receivedFromCustomer)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono-num font-semibold whitespace-nowrap ${
                          row.customerBalance > 0 ? 'text-amber-700' : 'text-slate-500'
                        }`}
                      >
                        {formatCurrency(biz.currency, row.customerBalance)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                          isReturned ? 'text-rose-700' : 'text-indigo-700'
                        }`}
                      >
                        {isReturned ? (
                          <div>
                            <div>{formatCurrency(biz.currency, row.payableAmount)}</div>
                            <div className="text-[10px] font-medium text-rose-600">
                              Cut from settlement
                            </div>
                          </div>
                        ) : (
                          formatCurrency(biz.currency, row.payableAmount)
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                          isReturned
                            ? 'text-rose-600'
                            : row.courierBalance > 0
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        <div>
                          {isReturned
                            ? row.deliveryCharges > 0
                              ? 'Fee Cut'
                              : 'Returned'
                            : formatCurrency(biz.currency, row.courierBalance)}
                        </div>
                        {row.courierPaid > 0 && (
                          <div className="text-[10px] font-normal text-emerald-700">
                            Paid: {formatCurrency(biz.currency, row.courierPaid)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {companyObj && !isReturned && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(companyObj, row)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
                          >
                            Receive
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 8. Account-Wise COD Recovery & Payment History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Landmark className="w-4 h-4 text-emerald-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                8. COD Payment Account Detail &amp; Recovery History ({detailReceipts.length})
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Every recovery from Payment In or Delivery Company Receive updates both the courier balance and your selected Cash / Bank account.
              </p>
            </div>
          </div>
          <div className="text-xs font-bold font-mono-num text-emerald-700">
            Total Recovered: {formatCurrency(biz.currency, metrics.totalReceived)}
          </div>
        </div>

        {/* Account Breakdown Summary */}
        {accountEntries.length > 0 && (
          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mr-1">
              Received In Accounts:
            </span>
            {accountEntries.map(([acc, amt]) => (
              <div
                key={acc}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs flex items-center gap-2"
              >
                <span className="font-semibold text-slate-700">{acc}</span>
                <span className="font-mono-num font-bold text-emerald-700">
                  {formatCurrency(biz.currency, amt)}
                </span>
              </div>
            ))}
          </div>
        )}

        {detailReceipts.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-400">
            No COD settlements recorded yet. Record a recovery using &ldquo;Receive&rdquo; above or from Payment In by selecting a Delivery Company as the Party.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Receipt #</th>
                  <th className="py-2.5 px-4">Delivery Company</th>
                  <th className="py-2.5 px-4">Account Received In</th>
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-4">Note</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detailReceipts.map((rcp) => (
                  <tr key={rcp.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                      {rcp.date}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num font-semibold text-slate-700 whitespace-nowrap">
                      {rcp.receiptNo !== '-' ? `#${rcp.receiptNo}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {rcp.companyName}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                        {rcp.accountLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-600">
                      {rcp.reference}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{rcp.note}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                      {formatCurrency(biz.currency, rcp.amount)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDeleteReceipt(rcp)}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Delete Payment Entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Company Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <Truck className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId ? 'Edit Delivery Company & Rate Card' : 'Add Delivery Company & Rate Card'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCompany} className="p-5 space-y-5 overflow-y-auto">
              {formError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {formError}
                </div>
              )}

              {/* Section 1: Company Info */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Company Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.companyName}
                      onChange={(e) => {
                        setFormError('');
                        setForm((prev) => ({ ...prev, companyName: e.target.value }));
                      }}
                      placeholder="e.g. TCS Express, Leopards, Trax, PostEx"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tracking URL Link
                    </label>
                    <input
                      type="text"
                      value={form.trackingUrl}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, trackingUrl: e.target.value }))
                      }
                      placeholder="https://track.courier.com/?cn="
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Contact Person
                    </label>
                    <input
                      type="text"
                      value={form.contactPerson}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, contactPerson: e.target.value }))
                      }
                      placeholder="Account manager / rider name"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Contact Number
                    </label>
                    <input
                      type="text"
                      value={form.contactNumber}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, contactNumber: e.target.value }))
                      }
                      placeholder="0300-0000000"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Weight Slab Pricing (500g / 1kg / Above 1kg) */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      Weight Slab Pricing (Half-KG &amp; Above)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Automatically picks 0–500g, 500g–1kg, or above 1kg slab based on parcel weight.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      0 – 500g Rate ({biz.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.rateUpTo500g}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, rateUpTo500g: e.target.value }))
                      }
                      placeholder="e.g. 200"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      500g – 1 KG Rate ({biz.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.rate500gTo1kg}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, rate500gTo1kg: e.target.value }))
                      }
                      placeholder="e.g. 300"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Above 1 KG Extra ({biz.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.additionalWeightRate}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, additionalWeightRate: e.target.value }))
                      }
                      placeholder="e.g. 150"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Extra Weight Step
                    </label>
                    <select
                      value={form.additionalWeightUnit}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          additionalWeightUnit: e.target.value as
                            | 'per_500g'
                            | 'per_kg'
                            | 'proportional_kg',
                        }))
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="per_500g">Per 500g Slab</option>
                      <option value="per_kg">Per Full KG</option>
                      <option value="proportional_kg">Exact Weight / KG</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Flat Service Rate ({biz.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.serviceRate}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, serviceRate: e.target.value }))
                      }
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Per Pack / Box Rate ({biz.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.perBoxRate}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, perBoxRate: e.target.value }))
                      }
                      placeholder="0.00"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Fallback Per KG Rate ({biz.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.perKgRate}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, perKgRate: e.target.value }))
                      }
                      placeholder="Used if slabs empty"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: COD Handling Charges, Courier Taxes & Return Fee */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      COD Handling, Sales/Income Tax &amp; Return Parcel Policy
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Example: 1% COD handling + 4% Total Tax (2% Sales + 2% Income) deducted on COD orders.
                    </p>
                  </div>
                  <div className="text-xs font-mono-num font-bold text-indigo-700 whitespace-nowrap">
                    Total Tax:{' '}
                    {Number(
                      ((Number(form.salesTaxPct) || 0) + (Number(form.incomeTaxPct) || 0)).toFixed(2)
                    )}
                    %
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      COD Handling (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.codHandlingPct}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, codHandlingPct: e.target.value }))
                      }
                      placeholder="e.g. 1"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Sales Tax (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.salesTaxPct}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, salesTaxPct: e.target.value }))
                      }
                      placeholder="e.g. 2"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Income Tax (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.incomeTaxPct}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, incomeTaxPct: e.target.value }))
                      }
                      placeholder="e.g. 2"
                      className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Tax Applies On
                    </label>
                    <select
                      value={form.taxBasis}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          taxBasis: e.target.value as
                            | 'cod_amount'
                            | 'split_gst_fee_wht_cod'
                            | 'delivery_charges',
                        }))
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="cod_amount">COD Amount (All Taxes)</option>
                      <option value="split_gst_fee_wht_cod">Sales on Fee · Income on COD</option>
                      <option value="delivery_charges">Courier Charges Only</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Returned Parcel Delivery Charge
                    </label>
                    <select
                      value={form.returnChargeMode}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          returnChargeMode: e.target.value as
                            | 'base_delivery'
                            | 'full_delivery'
                            | 'custom'
                            | 'none',
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="base_delivery">
                        Deduct Base Delivery Charge (Weight/Service)
                      </option>
                      <option value="full_delivery">
                        Deduct Full Delivery + Tax Charge
                      </option>
                      <option value="custom">Custom Fixed Return Charge</option>
                      <option value="none">Free / Waived on Return (0)</option>
                    </select>
                  </div>

                  {form.returnChargeMode === 'custom' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Fixed Return Charge ({biz.currency})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.returnFixedRate}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, returnFixedRate: e.target.value }))
                        }
                        placeholder="e.g. 200"
                        className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  )}
                </div>

                {/* Live 325g / 5,000 COD Sample Preview */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600 font-medium">
                    Sample (325g · {formatCurrency(biz.currency, 5000)} COD):
                  </span>
                  <div className="font-mono-num text-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      Base ({modalLiveSample.slabLabel}):{' '}
                      <strong>{formatCurrency(biz.currency, modalLiveSample.baseCharge)}</strong>
                    </span>
                    <span>
                      COD Fee:{' '}
                      <strong>{formatCurrency(biz.currency, modalLiveSample.codHandlingFee)}</strong>
                    </span>
                    <span>
                      Tax ({modalLiveSample.salesTaxAmt}+{modalLiveSample.incomeTaxAmt}):{' '}
                      <strong>{formatCurrency(biz.currency, modalLiveSample.totalTaxAmt)}</strong>
                    </span>
                    <span className="text-rose-700 font-bold">
                      Total Cut: {formatCurrency(biz.currency, modalLiveSample.totalFee)}
                    </span>
                    <span className="text-slate-600">
                      On Return: {formatCurrency(biz.currency, modalLiveSample.returnCharge)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Company Active</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Save Company
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Received Payment Modal */}
      {paymentModalCompany && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Receive COD Payment — {paymentModalCompany.companyName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPaymentModalCompany(null);
                  setTargetInvoiceId('');
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePayment} className="p-5 space-y-3.5 text-xs">
              {payError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {payError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Apply To</label>
                <select
                  value={targetInvoiceId}
                  onChange={(e) => {
                    const invId = e.target.value;
                    setTargetInvoiceId(invId);
                    if (invId) {
                      const row = ledgerByCompany[paymentModalCompany.id]?.invoices.find(
                        (r) => r.inv.id === invId
                      );
                      if (row && row.balance > 0) {
                        setPayAmount(String(Number(row.balance.toFixed(2))));
                        setPayNote(`COD recovery for Inv #${row.inv.invNo}`);
                      }
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">General Company Settlement</option>
                  {(ledgerByCompany[paymentModalCompany.id]?.invoices || [])
                    .filter((r) => r.status !== 'returned')
                    .map((row) => (
                      <option key={row.inv.id} value={row.inv.id}>
                        Inv #{row.inv.invNo} — {row.inv.partyName} (Bal:{' '}
                        {formatCurrency(biz.currency, row.balance)})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Amount ({biz.currency}) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => {
                      setPayError('');
                      setPayAmount(e.target.value);
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Deposit In Account *
                  </label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Cash">Cash in Hand</option>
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
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Reference No.
                  </label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="Optional receipt / slip no."
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Note</label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Settlement note..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentModalCompany(null);
                    setTargetInvoiceId('');
                  }}
                  className="px-4 py-2 font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Delete Delivery Company</h3>
              <p className="text-xs text-slate-600 mt-1">
                Remove <span className="font-semibold text-slate-900">{deleteTarget.companyName}</span>{' '}
                from your delivery partners list?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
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
