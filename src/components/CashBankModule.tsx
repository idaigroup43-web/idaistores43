import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  CreditCard,
  Edit3,
  FileText,
  Filter,
  Landmark,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  BankAccount,
  BankTransaction,
  BusinessProfile,
  ChequeRecord,
  LoanAccount,
  LoanTransaction,
  PaymentLinkedTxn,
  PaymentRecord,
  PettyCashTransaction,
  PettyCashWallet,
} from '../types';
import {
  computeCodAccountSummary,
  computeInvoiceDeliveryAmounts,
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  matchesFirmFilter,
  todayStr,
  uid,
} from '../data/store';
import {
  applyDeliveryStatusChangeToBiz,
  isInvoiceCodDelivered,
} from '../utils/txAccounting';
import { syncLinkedOnlineOrderForInvoice } from '../services/publicStoreService';

export type CashBankSection =
  | 'bank'
  | 'cash_payments'
  | 'cod_account'
  | 'petty_cash'
  | 'cheque'
  | 'loan_account';

interface CashBankModuleProps {
  biz: BusinessProfile;
  section: CashBankSection;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onForcePublishStore?: () => Promise<string>;
  isCloudStoreWritable?: boolean;
}

function formatDateSlash(iso: string): string {
  if (!iso) return '-';
  const p = iso.split('-');
  if (p.length !== 3) return iso;
  return `${p[2]}/${p[1]}/${p[0]}`;
}

export const CashBankModule: React.FC<CashBankModuleProps> = ({
  biz,
  section,
  onUpdateBiz,
  onForcePublishStore,
  isCloudStoreWritable = false,
}) => {
  /* =========================================================
     1. BANK ACCOUNT STATE
     ========================================================= */
  const [bankSearch, setBankSearch] = useState('');
  const [selectedBankId, setSelectedBankId] = useState<string>(() => biz.banks[0]?.id || '');
  const [bankMenuId, setBankMenuId] = useState('');
  const [confirmDeleteBankId, setConfirmDeleteBankId] = useState('');
  const [bankTxSearch, setBankTxSearch] = useState('');
  const [addTxMenuOpen, setAddTxMenuOpen] = useState(false);

  // Add / Edit Bank Account Modal
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<BankAccount | null>(null);
  const [bkName, setBkName] = useState('');
  const [bkOpening, setBkOpening] = useState('0');
  const [bkAsOf, setBkAsOf] = useState(todayStr());
  const [bkNotes, setBkNotes] = useState('');
  const [bkPrintOnInv, setBkPrintOnInv] = useState(false);
  const [bkShowOnOnline, setBkShowOnOnline] = useState(false);
  const [bkOwner, setBkOwner] = useState('');
  const [bkNumber, setBkNumber] = useState('');
  const [bkIban, setBkIban] = useState('');
  const [bkQrUrl, setBkQrUrl] = useState('');
  const [bankSyncToast, setBankSyncToast] = useState('');
  const [syncingBankOnline, setSyncingBankOnline] = useState(false);

  const flashBankToast = (msg: string) => {
    setBankSyncToast(msg);
    window.setTimeout(() => setBankSyncToast(''), 4000);
  };

  // Bank Add / Edit Transaction Modal
  const [bankTxModalType, setBankTxModalType] = useState<BankTransaction['type'] | null>(null);
  const [editingBankTx, setEditingBankTx] = useState<BankTransaction | null>(null);
  const [btxTransferIncoming, setBtxTransferIncoming] = useState(false);
  const [confirmDeleteBankTxId, setConfirmDeleteBankTxId] = useState('');
  const [btxAmount, setBtxAmount] = useState('');
  const [btxDate, setBtxDate] = useState(todayStr());
  const [btxTargetBankId, setBtxTargetBankId] = useState('');
  const [btxTargetWalletId, setBtxTargetWalletId] = useState('');
  const [btxAdjustMode, setBtxAdjustMode] = useState<'increase' | 'decrease'>('increase');
  const [btxDetails, setBtxDetails] = useState('');
  const [btxFirmId, setBtxFirmId] = useState('');

  /* =========================================================
     2. CASH PAYMENTS STATE
     ========================================================= */
  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const [cashFirmFilter, setCashFirmFilter] = useState('all');
  const [cashGodown, setCashGodown] = useState('all');
  const [cashRange, setCashRange] = useState<'month' | '30d' | 'today' | 'all' | 'custom'>('month');
  const [cashStartDate, setCashStartDate] = useState(() => `${todayStr().slice(0, 8)}01`);
  const [cashEndDate, setCashEndDate] = useState(() => todayStr());
  const [cashModePill, setCashModePill] = useState<'all' | 'cash' | 'card'>('all');

  /* =========================================================
     3. PETTY CASH STATE
     ========================================================= */
  const wallets = biz.pettyCashWallets || [];
  const [walletSearch, setWalletSearch] = useState('');
  const [selectedWalletId, setSelectedWalletId] = useState<string>(() => wallets[0]?.id || '');
  const [walletMenuId, setWalletMenuId] = useState('');
  const [confirmDeleteWalletId, setConfirmDeleteWalletId] = useState('');
  const [pettyTxSearch, setPettyTxSearch] = useState('');
  const [pettyStartDate, setPettyStartDate] = useState('');
  const [pettyEndDate, setPettyEndDate] = useState('');
  const [pettyMenuOpen, setPettyMenuOpen] = useState(false);

  // Create/Edit Wallet Modal
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<PettyCashWallet | null>(null);
  const [wlName, setWlName] = useState('');
  const [wlBalance, setWlBalance] = useState('0');
  const [wlAsOf, setWlAsOf] = useState(todayStr());
  const [wlProject, setWlProject] = useState('');
  const [wlOwner, setWlOwner] = useState('');
  const [wlNotes, setWlNotes] = useState('');

  // Petty Cash Transaction Modal
  const [pettyTxModalMode, setPettyTxModalMode] = useState<
    'deposit' | 'expense' | 'transfer' | 'adjust' | null
  >(null);
  const [ptxAmount, setPtxAmount] = useState('');
  const [ptxDate, setPtxDate] = useState(todayStr());
  const [ptxHead, setPtxHead] = useState('');
  const [ptxDesc, setPtxDesc] = useState('');
  const [ptxAccountSource, setPtxAccountSource] = useState('Cash');
  const [ptxAdjustDir, setPtxAdjustDir] = useState<'increase' | 'decrease'>('increase');

  /* =========================================================
     4. CHEQUE STATE
     ========================================================= */
  const [chequeSearch, setChequeSearch] = useState('');
  const [chequeTypeFilter, setChequeTypeFilter] = useState<'all' | 'Received' | 'Paid'>('all');
  const [chequeStatusFilter, setChequeStatusFilter] = useState<
    'all' | 'Pending' | 'Cleared' | 'Bounced'
  >('all');
  const [chequeModalOpen, setChequeModalOpen] = useState(false);
  const [chqType, setChqType] = useState<'Received' | 'Paid'>('Received');
  const [chqParty, setChqParty] = useState('');
  const [chqNo, setChqNo] = useState('');
  const [chqBank, setChqBank] = useState('');
  const [chqDate, setChqDate] = useState(todayStr());
  const [chqAmount, setChqAmount] = useState('');
  const [chqStatus, setChqStatus] = useState<'Pending' | 'Cleared' | 'Bounced'>('Pending');

  /* =========================================================
     5. LOAN ACCOUNT STATE
     ========================================================= */
  const loanAccounts = biz.loanAccounts || [];
  const [loanSearch, setLoanSearch] = useState('');
  const [selectedLoanId, setSelectedLoanId] = useState<string>(() => loanAccounts[0]?.id || '');
  const [loanMenuId, setLoanMenuId] = useState('');
  const [confirmDeleteLoanId, setConfirmDeleteLoanId] = useState('');
  const [loanTxSearch, setLoanTxSearch] = useState('');
  const [loanActionMenuOpen, setLoanActionMenuOpen] = useState(false);

  // Add / Edit Loan Account Modal
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanAccount | null>(null);
  const [lnPartyId, setLnPartyId] = useState('');
  const [lnPartyName, setLnPartyName] = useState('');
  const [lnPartyDropOpen, setLnPartyDropOpen] = useState(false);
  const [lnLenderBank, setLnLenderBank] = useState('');
  const [lnAccNum, setLnAccNum] = useState('');
  const [lnDesc, setLnDesc] = useState('');
  const [lnBalance, setLnBalance] = useState('0');
  const [lnAsOf, setLnAsOf] = useState(todayStr());
  const [lnReceivedIn, setLnReceivedIn] = useState('Cash');
  const [lnUpdateBankCash, setLnUpdateBankCash] = useState(true);
  const [lnInterestRate, setLnInterestRate] = useState('0');
  const [lnTermMonths, setLnTermMonths] = useState('0');
  const [lnProcessingFee, setLnProcessingFee] = useState('0');
  const [lnFeePaidFrom, setLnFeePaidFrom] = useState('Cash');

  // Loan Action Modal (Make Payment / Take more loan / Charges on Loan)
  const [loanTxModalType, setLoanTxModalType] = useState<
    'Make Payment' | 'Take more loan' | 'Charges on Loan' | null
  >(null);
  const [ltxPrincipal, setLtxPrincipal] = useState('0');
  const [ltxInterest, setLtxInterest] = useState('0');
  const [ltxDate, setLtxDate] = useState(todayStr());
  const [ltxAccountMethod, setLtxAccountMethod] = useState('Cash');
  const [ltxNote, setLtxNote] = useState('');

  /* =========================================================
     6. COD ACCOUNT STATE
     ========================================================= */
  const [codCompanyFilter, setCodCompanyFilter] = useState('all');
  const [codStatusFilter, setCodStatusFilter] = useState<
    'all' | 'confirmed' | 'delivered' | 'returned'
  >('all');
  const [codRange, setCodRange] = useState<'all' | 'month' | '30d' | 'today' | 'custom'>('all');
  const [codStartDate, setCodStartDate] = useState('');
  const [codEndDate, setCodEndDate] = useState('');
  const [codSearch, setCodSearch] = useState('');
  const [codViewTab, setCodViewTab] = useState<'invoices' | 'ledger'>('invoices');
  const [codReceiveOpen, setCodReceiveOpen] = useState(false);
  const [codPayCompanyId, setCodPayCompanyId] = useState('');
  const [codPayInvoiceId, setCodPayInvoiceId] = useState('');
  const [codPayAmount, setCodPayAmount] = useState('');
  const [codPayDate, setCodPayDate] = useState(todayStr());
  const [codPayMode, setCodPayMode] = useState('Cash');
  const [codPayRef, setCodPayRef] = useState('');
  const [codPayNote, setCodPayNote] = useState('');
  const [codPayError, setCodPayError] = useState('');
  const [codToast, setCodToast] = useState('');

  // Keep selections valid when arrays change
  useEffect(() => {
    if (!selectedBankId || !biz.banks.some((b) => b.id === selectedBankId)) {
      setSelectedBankId(biz.banks[0]?.id || '');
    }
  }, [biz.banks, selectedBankId]);

  useEffect(() => {
    if (!selectedWalletId || !wallets.some((w) => w.id === selectedWalletId)) {
      setSelectedWalletId(wallets[0]?.id || '');
    }
  }, [wallets, selectedWalletId]);

  useEffect(() => {
    if (!selectedLoanId || !loanAccounts.some((l) => l.id === selectedLoanId)) {
      setSelectedLoanId(loanAccounts[0]?.id || '');
    }
  }, [loanAccounts, selectedLoanId]);

  /* =========================================================
     1. BANK ACCOUNTS LOGIC
     ========================================================= */
  const filteredBanks = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    if (!q) return biz.banks;
    return biz.banks.filter((b) => b.name.toLowerCase().includes(q));
  }, [biz.banks, bankSearch]);

  const activeBank = biz.banks.find((b) => b.id === selectedBankId) || biz.banks[0] || null;

  const activeBankTransactions = useMemo(() => {
    if (!activeBank) return [];
    const list: {
      id: string;
      date: string;
      type: string;
      details: string;
      counterparty: string;
      amount: number;
      manual?: boolean;
      rawTx?: BankTransaction;
      sourceHint?: string;
      firmName?: string;
    }[] = [];

    // Manual bank transactions
    (biz.bankTransactions || [])
      .filter((t) => t.bankId === activeBank.id)
      .forEach((t) => {
        list.push({
          id: t.id,
          date: t.date,
          type: t.type,
          details: t.details,
          counterparty: t.counterparty,
          amount: t.amount,
          manual: true,
          rawTx: t,
          firmName: t.firmName,
        });
      });

    // Automatic invoice payment splits
    biz.invoices.forEach((inv) => {
      if (inv.status === 'Cancelled') return;
      (inv.paymentSplits || []).forEach((sp, idx) => {
        if (sp.method === activeBank.name || sp.method === activeBank.id) {
          const amt = inv.type === 'sale' ? sp.amount : -sp.amount;
          list.push({
            id: `inv-${inv.id}-${idx}`,
            date: inv.date,
            type: inv.type === 'sale' ? 'Sale Receipt' : 'Purchase Payment',
            details: `${inv.invNo}${sp.reference ? ` (${sp.reference})` : ''}`,
            counterparty: inv.partyName,
            amount: amt,
          });
        }
      });
    });

    // Automatic Payment In / Out splits
    biz.payments.forEach((pay) => {
      (pay.paymentSplits || []).forEach((sp, idx) => {
        if (sp.method === activeBank.name || sp.method === activeBank.id) {
          const amt = pay.type === 'Received' ? sp.amount : -sp.amount;
          list.push({
            id: `pay-${pay.id}-${idx}`,
            date: pay.date,
            type: pay.type === 'Received' ? 'Payment In' : 'Payment Out',
            details: `Rcpt #${pay.receiptNo || '-'}${pay.reference ? ` · ${pay.reference}` : ''}`,
            counterparty: pay.partyName,
            amount: amt,
          });
        }
      });
    });

    // Automatic Expense splits
    biz.expenses.forEach((exp) => {
      (exp.paymentSplits || []).forEach((sp, idx) => {
        if (sp.method === activeBank.name || sp.method === activeBank.id) {
          list.push({
            id: `exp-${exp.id}-${idx}`,
            date: exp.date,
            type: 'Expense',
            details: exp.note || exp.category,
            counterparty: exp.partyName || exp.category,
            amount: -Math.abs(sp.amount),
          });
        }
      });
    });

    const q = bankTxSearch.trim().toLowerCase();
    return list
      .filter((t) => {
        if (!q) return true;
        return (
          t.type.toLowerCase().includes(q) ||
          t.details.toLowerCase().includes(q) ||
          t.counterparty.toLowerCase().includes(q) ||
          t.date.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activeBank, biz.bankTransactions, biz.invoices, biz.payments, biz.expenses, bankTxSearch]);

  const openAddBankModal = (bk?: BankAccount) => {
    setEditingBank(bk || null);
    setBkName(bk?.name || '');
    setBkOpening(bk ? String(bk.balance) : '0');
    setBkAsOf(bk?.asOfDate || todayStr());
    setBkNotes(bk?.notes || '');
    setBkPrintOnInv(Boolean(bk?.printOnInvoices));
    setBkShowOnOnline(
      Boolean(bk?.showOnOnlineStore) ||
        Boolean(bk?.id && (biz.onlineStore?.onlineBankIds || []).includes(bk.id))
    );
    setBkOwner(bk?.accountOwner || '');
    setBkNumber(bk?.accountNumber || '');
    setBkIban(bk?.iban || '');
    setBkQrUrl(bk?.qrUrl || '');
    setBankMenuId('');
    setBankModalOpen(true);
  };

  const handleSaveBankAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bkName.trim()) return;
    const cleanName = bkName.trim().toUpperCase();
    const balNum = Number(bkOpening) || 0;
    const nextId = editingBank?.id || uid();

    const bankObj: BankAccount = {
      id: nextId,
      name: cleanName,
      balance: balNum,
      accountOwner: bkOwner.trim() || undefined,
      accountNumber: bkNumber.trim() || undefined,
      iban: bkIban.trim() || undefined,
      qrUrl: bkQrUrl.trim() || undefined,
      asOfDate: bkAsOf || todayStr(),
      notes: bkNotes.trim() || undefined,
      printOnInvoices: bkPrintOnInv,
      showOnOnlineStore: bkShowOnOnline,
    };

    onUpdateBiz((b) => {
      const nextBanks = editingBank
        ? b.banks.map((bk) => (bk.id === editingBank.id ? bankObj : bk))
        : [...b.banks, bankObj];

      const onlineIds = new Set<string>(b.onlineStore?.onlineBankIds || []);
      if (bkShowOnOnline) onlineIds.add(nextId);
      else onlineIds.delete(nextId);
      for (const bk of nextBanks) {
        if (bk.showOnOnlineStore) onlineIds.add(bk.id);
      }
      const nextOnlineBankIds = Array.from(onlineIds).filter((id) =>
        nextBanks.some((bk) => bk.id === id)
      );
      const baseSlug =
        b.onlineStore?.slug ||
        b.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '')
          .slice(0, 24) ||
        'mystore';

      return {
        ...b,
        banks: nextBanks,
        onlineStore: {
          slug: baseSlug,
          storeName: b.onlineStore?.storeName || b.name,
          description:
            b.onlineStore?.description ||
            'SCHOOL | BEAUTY | GIFT | TOYS | HOUSE HOLD | PLASTIC | MORE',
          address: b.onlineStore?.address ?? b.address ?? '',
          gstNumber: b.onlineStore?.gstNumber || b.appSettings?.additional?.taxNumber || '',
          phone: b.onlineStore?.phone ?? b.phone ?? '',
          email: b.onlineStore?.email || '',
          logo: b.onlineStore?.logo || '',
          storeViews: b.onlineStore?.storeViews ?? 0,
          deliveryChargesEnabled: b.onlineStore?.deliveryChargesEnabled ?? true,
          deliveryCharge: Math.max(0, Number(b.onlineStore?.deliveryCharge ?? 0) || 0),
          freeDeliveryMinOrder: Math.max(
            0,
            Number(b.onlineStore?.freeDeliveryMinOrder ?? 0) || 0
          ),
          allowPickupNoDelivery: b.onlineStore?.allowPickupNoDelivery ?? true,
          deliveryNote: b.onlineStore?.deliveryNote || '',
          active: b.onlineStore?.active !== false,
          syncServicesToStore: b.onlineStore?.syncServicesToStore === true,
          ...(b.onlineStore || {}),
          onlineBankIds: nextOnlineBankIds,
        },
        printSettings:
          bkPrintOnInv && b.printSettings
            ? { ...b.printSettings, showBankDetails: true, selectedBankId: nextId }
            : b.printSettings,
      };
    });
    setSelectedBankId(nextId);
    setBankModalOpen(false);
    if (onForcePublishStore && isCloudStoreWritable) {
      setSyncingBankOnline(true);
      void onForcePublishStore()
        .then(() => {
          flashBankToast(
            bkShowOnOnline
              ? `"${bankObj.name}" saved & synced live to Online Store!`
              : `"${bankObj.name}" saved & Online Store bank list updated.`
          );
        })
        .catch((err) => {
          flashBankToast(
            err instanceof Error
              ? `Saved locally. Live sync note: ${err.message}`
              : 'Saved locally. Click Save & Publish Live in Online Store to sync.'
          );
        })
        .finally(() => setSyncingBankOnline(false));
    } else {
      flashBankToast(
        bkShowOnOnline
          ? `"${bankObj.name}" enabled for Online Store.`
          : `"${bankObj.name}" updated.`
      );
    }
  };

  const handleToggleBankOnlineStore = (targetBank: BankAccount) => {
    const currentlyOnline =
      Boolean(targetBank.showOnOnlineStore) ||
      (biz.onlineStore?.onlineBankIds || []).includes(targetBank.id);
    const nextOnline = !currentlyOnline;

    onUpdateBiz((b) => {
      const nextBanks = b.banks.map((bk) =>
        bk.id === targetBank.id ? { ...bk, showOnOnlineStore: nextOnline } : bk
      );
      const onlineIds = new Set<string>(b.onlineStore?.onlineBankIds || []);
      if (nextOnline) onlineIds.add(targetBank.id);
      else onlineIds.delete(targetBank.id);
      for (const bk of nextBanks) {
        if (bk.showOnOnlineStore) onlineIds.add(bk.id);
      }
      const nextOnlineBankIds = Array.from(onlineIds).filter((id) =>
        nextBanks.some((bk) => bk.id === id)
      );
      const baseSlug =
        b.onlineStore?.slug ||
        b.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '')
          .slice(0, 24) ||
        'mystore';

      return {
        ...b,
        banks: nextBanks,
        onlineStore: {
          slug: baseSlug,
          storeName: b.onlineStore?.storeName || b.name,
          description:
            b.onlineStore?.description ||
            'SCHOOL | BEAUTY | GIFT | TOYS | HOUSE HOLD | PLASTIC | MORE',
          address: b.onlineStore?.address ?? b.address ?? '',
          gstNumber: b.onlineStore?.gstNumber || b.appSettings?.additional?.taxNumber || '',
          phone: b.onlineStore?.phone ?? b.phone ?? '',
          email: b.onlineStore?.email || '',
          logo: b.onlineStore?.logo || '',
          storeViews: b.onlineStore?.storeViews ?? 0,
          deliveryChargesEnabled: b.onlineStore?.deliveryChargesEnabled ?? true,
          deliveryCharge: Math.max(0, Number(b.onlineStore?.deliveryCharge ?? 0) || 0),
          freeDeliveryMinOrder: Math.max(
            0,
            Number(b.onlineStore?.freeDeliveryMinOrder ?? 0) || 0
          ),
          allowPickupNoDelivery: b.onlineStore?.allowPickupNoDelivery ?? true,
          deliveryNote: b.onlineStore?.deliveryNote || '',
          active: b.onlineStore?.active !== false,
          syncServicesToStore: b.onlineStore?.syncServicesToStore === true,
          ...(b.onlineStore || {}),
          onlineBankIds: nextOnlineBankIds,
        },
      };
    });

    if (onForcePublishStore && isCloudStoreWritable) {
      setSyncingBankOnline(true);
      void onForcePublishStore()
        .then(() => {
          flashBankToast(
            nextOnline
              ? `"${targetBank.name}" is now ACTIVE on Online Store!`
              : `"${targetBank.name}" removed from Online Store.`
          );
        })
        .catch((err) => {
          flashBankToast(
            err instanceof Error
              ? `Updated locally. Live sync note: ${err.message}`
              : 'Updated locally. Please check your cloud connection.'
          );
        })
        .finally(() => setSyncingBankOnline(false));
    } else {
      flashBankToast(
        nextOnline
          ? `"${targetBank.name}" enabled for Online Store.`
          : `"${targetBank.name}" hidden from Online Store.`
      );
    }
  };

  const handleDeleteBank = (bankId: string) => {
    onUpdateBiz((b) => ({
      ...b,
      banks: b.banks.filter((bk) => bk.id !== bankId),
      bankTransactions: (b.bankTransactions || []).filter((t) => t.bankId !== bankId),
      onlineStore: b.onlineStore
        ? {
            ...b.onlineStore,
            onlineBankIds: (b.onlineStore.onlineBankIds || []).filter((id) => id !== bankId),
          }
        : b.onlineStore,
    }));
    setConfirmDeleteBankId('');
    setBankMenuId('');
  };

  const openBankTxModal = (type: BankTransaction['type']) => {
    setAddTxMenuOpen(false);
    setEditingBankTx(null);
    setBtxTransferIncoming(false);
    setConfirmDeleteBankTxId('');
    setBankTxModalType(type);
    setBtxAmount('');
    setBtxDate(todayStr());
    const defaultFirm = firms.find((f) => f.isDefault) || firms[0];
    setBtxFirmId(defaultFirm?.id || '');
    setBtxTargetBankId(biz.banks.find((b) => b.id !== activeBank?.id)?.id || '');
    setBtxTargetWalletId(wallets[0]?.id || '');
    setBtxAdjustMode('increase');
    setBtxDetails('');
  };

  const openEditBankTxModal = (tx: BankTransaction) => {
    setAddTxMenuOpen(false);
    setConfirmDeleteBankTxId('');
    setEditingBankTx(tx);
    setBankTxModalType(tx.type);
    setBtxAmount(String(Math.abs(tx.amount)));
    setBtxDate(tx.date || todayStr());
    setBtxDetails(tx.details || '');

    const matchedFirm =
      (tx.firmId && firms.find((f) => f.id === tx.firmId)) ||
      (tx.firmName && firms.find((f) => f.name.toLowerCase() === tx.firmName!.toLowerCase())) ||
      firms.find((f) => f.isDefault) ||
      firms[0];
    setBtxFirmId(matchedFirm?.id || '');

    const partnerBank = biz.banks.find(
      (b) => b.id !== tx.bankId && b.name.toUpperCase() === tx.counterparty.toUpperCase()
    );
    setBtxTargetBankId(
      partnerBank?.id || biz.banks.find((b) => b.id !== tx.bankId)?.id || ''
    );
    setBtxTransferIncoming(tx.type === 'Bank To Bank Transfer' && tx.amount >= 0);

    const partnerWallet = wallets.find(
      (w) => w.name.toUpperCase() === tx.counterparty.toUpperCase()
    );
    setBtxTargetWalletId(partnerWallet?.id || wallets[0]?.id || '');
    setBtxAdjustMode(tx.amount >= 0 ? 'increase' : 'decrease');
  };

  const reverseAndRemoveManualBankTx = (b: BusinessProfile, targetTx: BankTransaction) => {
    const oldBank = b.banks.find((bk) => bk.id === targetTx.bankId);
    let nextBanks = b.banks.map((bk) =>
      bk.id === targetTx.bankId ? { ...bk, balance: bk.balance - targetTx.amount } : bk
    );
    let nextBankTxs = (b.bankTransactions || []).filter((t) => t.id !== targetTx.id);
    let nextWallets = [...(b.pettyCashWallets || [])];
    let nextPettyTxs = [...(b.pettyCashTransactions || [])];

    if (targetTx.type === 'Bank To Bank Transfer') {
      let partnerTx = targetTx.pairId
        ? nextBankTxs.find((t) => t.pairId === targetTx.pairId)
        : undefined;

      if (!partnerTx) {
        const partnerBank = b.banks.find(
          (bk) =>
            bk.id !== targetTx.bankId &&
            bk.name.toUpperCase() === targetTx.counterparty.toUpperCase()
        );
        if (partnerBank) {
          partnerTx = nextBankTxs.find(
            (t) =>
              t.type === 'Bank To Bank Transfer' &&
              t.bankId === partnerBank.id &&
              t.date === targetTx.date &&
              Math.abs(t.amount + targetTx.amount) < 0.001 &&
              (!oldBank || t.counterparty.toUpperCase() === oldBank.name.toUpperCase())
          );
        }
      }

      if (partnerTx) {
        nextBanks = nextBanks.map((bk) =>
          bk.id === partnerTx!.bankId ? { ...bk, balance: bk.balance - partnerTx!.amount } : bk
        );
        nextBankTxs = nextBankTxs.filter((t) => t.id !== partnerTx!.id);
      }
    } else if (
      targetTx.type === 'Transfer to Petty Cash' ||
      targetTx.type === 'Receive from Petty Cash'
    ) {
      let partnerPetty = targetTx.pairId
        ? nextPettyTxs.find((pt) => pt.pairId === targetTx.pairId)
        : undefined;

      if (!partnerPetty) {
        const partnerWallet = nextWallets.find(
          (w) => w.name.toUpperCase() === targetTx.counterparty.toUpperCase()
        );
        partnerPetty = nextPettyTxs.find(
          (pt) =>
            (!partnerWallet || pt.walletId === partnerWallet.id) &&
            pt.date === targetTx.date &&
            Math.abs(pt.amount + targetTx.amount) < 0.001 &&
            (!oldBank || pt.head.toUpperCase() === oldBank.name.toUpperCase())
        );
      }

      if (partnerPetty) {
        nextWallets = nextWallets.map((w) =>
          w.id === partnerPetty!.walletId ? { ...w, balance: w.balance - partnerPetty!.amount } : w
        );
        nextPettyTxs = nextPettyTxs.filter((pt) => pt.id !== partnerPetty!.id);
      }
    }

    return { nextBanks, nextBankTxs, nextWallets, nextPettyTxs };
  };

  const handleDeleteBankTransaction = (txId: string) => {
    onUpdateBiz((b) => {
      const targetTx = (b.bankTransactions || []).find((t) => t.id === txId);
      if (!targetTx) return b;
      const { nextBanks, nextBankTxs, nextWallets, nextPettyTxs } = reverseAndRemoveManualBankTx(
        b,
        targetTx
      );
      return {
        ...b,
        banks: nextBanks,
        bankTransactions: nextBankTxs,
        pettyCashWallets: nextWallets,
        pettyCashTransactions: nextPettyTxs,
      };
    });
    setConfirmDeleteBankTxId('');
  };

  const handleSaveBankTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBank || !bankTxModalType) return;
    const amt = Math.abs(Number(btxAmount) || 0);
    if (amt <= 0) return;

    const targetBank = biz.banks.find((b) => b.id === btxTargetBankId);
    const targetWallet = wallets.find((w) => w.id === btxTargetWalletId);
    const selectedFirm =
      firms.find((f) => f.id === btxFirmId) || firms.find((f) => f.isDefault) || firms[0];
    const firmIdVal = selectedFirm?.id;
    const firmNameVal = selectedFirm?.name;
    const primaryTxId = editingBankTx?.id || uid();
    const pairGroupId = uid();

    onUpdateBiz((b) => {
      let nextBanks = [...b.banks];
      let newTxs: BankTransaction[] = [...(b.bankTransactions || [])];
      let nextWallets = [...(b.pettyCashWallets || [])];
      let nextPettyTxs = [...(b.pettyCashTransactions || [])];

      if (editingBankTx) {
        const reversed = reverseAndRemoveManualBankTx(b, editingBankTx);
        nextBanks = reversed.nextBanks;
        newTxs = reversed.nextBankTxs;
        nextWallets = reversed.nextWallets;
        nextPettyTxs = reversed.nextPettyTxs;
      }

      if (bankTxModalType === 'Bank To Cash Transfer') {
        nextBanks = nextBanks.map((bk) =>
          bk.id === activeBank.id ? { ...bk, balance: bk.balance - amt } : bk
        );
        newTxs.push({
          id: primaryTxId,
          bankId: activeBank.id,
          date: btxDate,
          type: bankTxModalType,
          details: btxDetails.trim() || 'Cash withdrawal from bank',
          counterparty: firmNameVal ? `Cash (${firmNameVal})` : 'Cash',
          amount: -amt,
          firmId: firmIdVal,
          firmName: firmNameVal,
        });
      } else if (bankTxModalType === 'Cash To Bank Transfer') {
        nextBanks = nextBanks.map((bk) =>
          bk.id === activeBank.id ? { ...bk, balance: bk.balance + amt } : bk
        );
        newTxs.push({
          id: primaryTxId,
          bankId: activeBank.id,
          date: btxDate,
          type: bankTxModalType,
          details: btxDetails.trim() || 'Cash to Bank deposit',
          counterparty: firmNameVal ? `Cash (${firmNameVal})` : 'Cash',
          amount: amt,
          firmId: firmIdVal,
          firmName: firmNameVal,
        });
      } else if (bankTxModalType === 'Bank To Bank Transfer' && targetBank) {
        const fromBank = btxTransferIncoming ? targetBank : activeBank;
        const toBank = btxTransferIncoming ? activeBank : targetBank;
        nextBanks = nextBanks.map((bk) => {
          if (bk.id === fromBank.id) return { ...bk, balance: bk.balance - amt };
          if (bk.id === toBank.id) return { ...bk, balance: bk.balance + amt };
          return bk;
        });
        const cleanDetails = btxDetails.trim();
        newTxs.push(
          {
            id: btxTransferIncoming ? uid() : primaryTxId,
            bankId: fromBank.id,
            date: btxDate,
            type: bankTxModalType,
            details: cleanDetails || `Transfer to ${toBank.name}`,
            counterparty: toBank.name,
            amount: -amt,
            pairId: pairGroupId,
            firmId: firmIdVal,
            firmName: firmNameVal,
          },
          {
            id: btxTransferIncoming ? primaryTxId : uid(),
            bankId: toBank.id,
            date: btxDate,
            type: bankTxModalType,
            details: cleanDetails || `Transfer from ${fromBank.name}`,
            counterparty: fromBank.name,
            amount: amt,
            pairId: pairGroupId,
            firmId: firmIdVal,
            firmName: firmNameVal,
          }
        );
      } else if (bankTxModalType === 'Transfer to Petty Cash' && targetWallet) {
        nextBanks = nextBanks.map((bk) =>
          bk.id === activeBank.id ? { ...bk, balance: bk.balance - amt } : bk
        );
        nextWallets = nextWallets.map((wl) =>
          wl.id === targetWallet.id ? { ...wl, balance: wl.balance + amt } : wl
        );
        newTxs.push({
          id: primaryTxId,
          bankId: activeBank.id,
          date: btxDate,
          type: bankTxModalType,
          details: btxDetails.trim() || `Transfer to ${targetWallet.name}`,
          counterparty: targetWallet.name,
          amount: -amt,
          pairId: pairGroupId,
          firmId: firmIdVal,
          firmName: firmNameVal,
        });
        nextPettyTxs.push({
          id: uid(),
          walletId: targetWallet.id,
          date: btxDate,
          type: 'deposit',
          description: btxDetails.trim() || `Received from ${activeBank.name}`,
          head: activeBank.name,
          amount: amt,
          pairId: pairGroupId,
          firmId: firmIdVal,
          firmName: firmNameVal,
        });
      } else if (bankTxModalType === 'Receive from Petty Cash' && targetWallet) {
        nextBanks = nextBanks.map((bk) =>
          bk.id === activeBank.id ? { ...bk, balance: bk.balance + amt } : bk
        );
        nextWallets = nextWallets.map((wl) =>
          wl.id === targetWallet.id ? { ...wl, balance: wl.balance - amt } : wl
        );
        newTxs.push({
          id: primaryTxId,
          bankId: activeBank.id,
          date: btxDate,
          type: bankTxModalType,
          details: btxDetails.trim() || `Received from ${targetWallet.name}`,
          counterparty: targetWallet.name,
          amount: amt,
          pairId: pairGroupId,
          firmId: firmIdVal,
          firmName: firmNameVal,
        });
        nextPettyTxs.push({
          id: uid(),
          walletId: targetWallet.id,
          date: btxDate,
          type: 'transfer',
          description: btxDetails.trim() || `Transferred to ${activeBank.name}`,
          head: activeBank.name,
          amount: -amt,
          pairId: pairGroupId,
          firmId: firmIdVal,
          firmName: firmNameVal,
        });
      } else if (bankTxModalType === 'Adjust Bank Balance') {
        const signed = btxAdjustMode === 'increase' ? amt : -amt;
        nextBanks = nextBanks.map((bk) =>
          bk.id === activeBank.id ? { ...bk, balance: bk.balance + signed } : bk
        );
        newTxs.push({
          id: primaryTxId,
          bankId: activeBank.id,
          date: btxDate,
          type: bankTxModalType,
          details:
            btxDetails.trim() ||
            (btxAdjustMode === 'increase' ? 'Balance increase' : 'Balance reduction'),
          counterparty: editingBankTx?.counterparty || 'Adjustment',
          amount: signed,
          firmId: firmIdVal,
          firmName: firmNameVal,
        });
      }

      return {
        ...b,
        banks: nextBanks,
        bankTransactions: newTxs,
        pettyCashWallets: nextWallets,
        pettyCashTransactions: nextPettyTxs,
      };
    });

    setEditingBankTx(null);
    setBankTxModalType(null);
  };

  /* =========================================================
     2. CASH PAYMENTS LOGIC
     ========================================================= */
  const handleCashRangeChange = (val: 'month' | '30d' | 'today' | 'all' | 'custom') => {
    setCashRange(val);
    const t = todayStr();
    if (val === 'month') {
      setCashStartDate(`${t.slice(0, 8)}01`);
      setCashEndDate(t);
    } else if (val === '30d') {
      const d = new Date(t + 'T00:00:00');
      d.setDate(d.getDate() - 30);
      setCashStartDate(d.toISOString().split('T')[0]);
      setCashEndDate(t);
    } else if (val === 'today') {
      setCashStartDate(t);
      setCashEndDate(t);
    } else if (val === 'all') {
      setCashStartDate('');
      setCashEndDate('');
    }
  };

  const allCashTransactions = useMemo(() => {
    const primaryFirm = firms.find((f) => f.isDefault) || firms[0];
    const resolveFirm = (firmId?: string, firmName?: string) => {
      const matched =
        (firmId && firms.find((f) => f.id === firmId)) ||
        (firmName && firms.find((f) => f.name.toLowerCase() === firmName.toLowerCase())) ||
        primaryFirm;
      return {
        firmId: matched?.id || primaryFirm?.id,
        firmName: firmName || matched?.name || primaryFirm?.name || biz.name,
      };
    };

    const rows: {
      id: string;
      date: string;
      receiptNo: string;
      type: string;
      party: string;
      amount: number;
      description: string;
      mode: 'cash' | 'card';
      godown?: string;
      firmId?: string;
      firmName?: string;
    }[] = [];

    // Invoices (cash / card paid portions — exclude COD pending courier recovery)
    biz.invoices.forEach((inv) => {
      if (inv.status === 'Cancelled') return;
      const firmMeta = resolveFirm(inv.firmId, inv.firmName);
      const splits = inv.paymentSplits || [];
      const hasCodSplit = splits.some((sp) => sp.method.toLowerCase() === 'cod');
      if (splits.length > 0) {
        splits.forEach((sp, idx) => {
          const m = sp.method.toLowerCase();
          if (m === 'cash' || m === 'card') {
            rows.push({
              id: `ci-${inv.id}-${idx}`,
              date: inv.date,
              receiptNo: inv.invNo,
              type: inv.type === 'sale' ? 'Sale' : 'Purchase',
              party: inv.partyName,
              amount: inv.type === 'sale' ? sp.amount : -sp.amount,
              description: inv.notes || '-',
              mode: m as 'cash' | 'card',
              godown: inv.godown,
              ...firmMeta,
            });
          }
        });
      } else if (inv.payMode === 'cash' && inv.deliveryPaymentMode !== 'COD' && !hasCodSplit) {
        rows.push({
          id: `ci-${inv.id}`,
          date: inv.date,
          receiptNo: inv.invNo,
          type: inv.type === 'sale' ? 'Sale' : 'Purchase',
          party: inv.partyName,
          amount: inv.type === 'sale' ? inv.grandTotal : -inv.grandTotal,
          description: inv.notes || '-',
          mode: 'cash',
          godown: inv.godown,
          ...firmMeta,
        });
      }
    });

    // Payments In / Out (cash / card)
    biz.payments.forEach((pay) => {
      const firmMeta = resolveFirm(pay.firmId, pay.firmName);
      const splits = pay.paymentSplits || [];
      if (splits.length > 0) {
        splits.forEach((sp, idx) => {
          const m = sp.method.toLowerCase();
          if (m === 'cash' || m === 'card') {
            rows.push({
              id: `cp-${pay.id}-${idx}`,
              date: pay.date,
              receiptNo: pay.receiptNo || '-',
              type: pay.type === 'Received' ? 'Payment In' : 'Payment Out',
              party: pay.partyName,
              amount: pay.type === 'Received' ? sp.amount : -sp.amount,
              description: pay.note || '-',
              mode: m as 'cash' | 'card',
              ...firmMeta,
            });
          }
        });
      } else if (!pay.payMode || pay.payMode.toLowerCase() === 'cash') {
        rows.push({
          id: `cp-${pay.id}`,
          date: pay.date,
          receiptNo: pay.receiptNo || '-',
          type: pay.type === 'Received' ? 'Payment In' : 'Payment Out',
          party: pay.partyName,
          amount: pay.type === 'Received' ? pay.amount : -pay.amount,
          description: pay.note || '-',
          mode: 'cash',
          ...firmMeta,
        });
      }
    });

    // Expenses (cash / card)
    biz.expenses.forEach((exp) => {
      const firmMeta = resolveFirm(exp.firmId, exp.firmName);
      const splits = exp.paymentSplits || [];
      if (splits.length > 0) {
        splits.forEach((sp, idx) => {
          const m = sp.method.toLowerCase();
          if (m === 'cash' || m === 'card') {
            rows.push({
              id: `ce-${exp.id}-${idx}`,
              date: exp.date,
              receiptNo: exp.expNo || '-',
              type: 'Expense',
              party: exp.partyName || exp.category,
              amount: -Math.abs(sp.amount),
              description: exp.note || exp.category,
              mode: m as 'cash' | 'card',
              godown: exp.godown,
              ...firmMeta,
            });
          }
        });
      } else if (exp.payMode !== 'credit') {
        rows.push({
          id: `ce-${exp.id}`,
          date: exp.date,
          receiptNo: exp.expNo || '-',
          type: 'Expense',
          party: exp.partyName || exp.category,
          amount: -Math.abs(exp.amount),
          description: exp.note || exp.category,
          mode: 'cash',
          godown: exp.godown,
          ...firmMeta,
        });
      }
    });

    // Bank <-> Cash Transfers (opposite sign for cash drawer)
    (biz.bankTransactions || []).forEach((bt) => {
      if (bt.type === 'Bank To Cash Transfer' || bt.type === 'Cash To Bank Transfer') {
        const firmMeta = resolveFirm(bt.firmId, bt.firmName);
        rows.push({
          id: `cbt-${bt.id}`,
          date: bt.date,
          receiptNo: '-',
          type: bt.type,
          party: bt.counterparty,
          amount: bt.type === 'Bank To Cash Transfer' ? Math.abs(bt.amount) : -Math.abs(bt.amount),
          description: bt.details,
          mode: 'cash',
          ...firmMeta,
        });
      }
    });

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [biz.invoices, biz.payments, biz.expenses, biz.bankTransactions, biz.name, firms]);

  const firmScopedCashTransactions = useMemo(
    () => allCashTransactions.filter((r) => matchesFirmFilter(r, cashFirmFilter, firms)),
    [allCashTransactions, cashFirmFilter, firms]
  );

  const filteredCashRows = useMemo(() => {
    return firmScopedCashTransactions.filter((r) => {
      if (cashGodown !== 'all' && r.godown && r.godown !== cashGodown) return false;
      if (cashModePill !== 'all' && r.mode !== cashModePill) return false;
      if (cashRange !== 'all') {
        if (cashStartDate && r.date < cashStartDate) return false;
        if (cashEndDate && r.date > cashEndDate) return false;
      }
      return true;
    });
  }, [
    firmScopedCashTransactions,
    cashGodown,
    cashModePill,
    cashRange,
    cashStartDate,
    cashEndDate,
  ]);

  const cashBalanceMetrics = useMemo(() => {
    const netAll = firmScopedCashTransactions.reduce((s, r) => s + r.amount, 0);
    const opening = filteredCashRows.reduce((acc, r) => acc - r.amount, netAll);
    return { closing: netAll, opening };
  }, [firmScopedCashTransactions, filteredCashRows]);

  const firmCashBreakdown = useMemo(() => {
    return firms.map((firm) => {
      const firmRows = allCashTransactions.filter((r) =>
        matchesFirmFilter(r, firm.id, firms)
      );
      const cashIn = firmRows
        .filter((r) => r.amount > 0)
        .reduce((s, r) => s + r.amount, 0);
      const cashOut = firmRows
        .filter((r) => r.amount < 0)
        .reduce((s, r) => s + Math.abs(r.amount), 0);
      return {
        firm,
        cashIn,
        cashOut,
        net: cashIn - cashOut,
        count: firmRows.length,
      };
    });
  }, [firms, allCashTransactions]);

  /* =========================================================
     3. PETTY CASH LOGIC
     ========================================================= */
  const filteredWallets = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    if (!q) return wallets;
    return wallets.filter((w) => w.name.toLowerCase().includes(q));
  }, [wallets, walletSearch]);

  const activeWallet = wallets.find((w) => w.id === selectedWalletId) || wallets[0] || null;

  const activeWalletTxs = useMemo(() => {
    if (!activeWallet) return [];
    const q = pettyTxSearch.trim().toLowerCase();
    return (biz.pettyCashTransactions || [])
      .filter((t) => t.walletId === activeWallet.id)
      .filter((t) => {
        if (pettyStartDate && t.date < pettyStartDate) return false;
        if (pettyEndDate && t.date > pettyEndDate) return false;
        if (!q) return true;
        return (
          t.type.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.head.toLowerCase().includes(q) ||
          t.date.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activeWallet, biz.pettyCashTransactions, pettyTxSearch, pettyStartDate, pettyEndDate]);

  const activeWalletSummary = useMemo(() => {
    if (!activeWallet) {
      return { totalReceived: 0, totalUsed: 0, balance: 0, isDateFiltered: false };
    }
    const isDateFiltered = Boolean(pettyStartDate || pettyEndDate);
    const allWalletTxs = (biz.pettyCashTransactions || []).filter(
      (t) => t.walletId === activeWallet.id
    );
    const scopedTxs = isDateFiltered
      ? allWalletTxs.filter((t) => {
          if (pettyStartDate && t.date < pettyStartDate) return false;
          if (pettyEndDate && t.date > pettyEndDate) return false;
          return true;
        })
      : allWalletTxs;

    let txReceived = 0;
    let totalUsed = 0;
    scopedTxs.forEach((t) => {
      if (t.amount >= 0) {
        txReceived += t.amount;
      } else {
        totalUsed += Math.abs(t.amount);
      }
    });
    const balance = activeWallet.balance;
    const totalReceived = isDateFiltered
      ? txReceived
      : allWalletTxs.length > 0
        ? Math.max(txReceived, balance + totalUsed)
        : Math.max(0, balance);
    return { totalReceived, totalUsed, balance, isDateFiltered };
  }, [activeWallet, biz.pettyCashTransactions, pettyStartDate, pettyEndDate]);

  const openWalletModal = (wl?: PettyCashWallet) => {
    setEditingWallet(wl || null);
    setWlName(wl?.name || '');
    setWlBalance(wl ? String(wl.balance) : '0');
    setWlAsOf(wl?.asOfDate || todayStr());
    setWlProject(wl?.projectName || '');
    setWlOwner(wl?.ownerName || '');
    setWlNotes(wl?.notes || '');
    setWalletMenuId('');
    setWalletModalOpen(true);
  };

  const handleSaveWallet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wlName.trim()) return;
    const nextId = editingWallet?.id || uid();
    const bal = Number(wlBalance) || 0;
    const wlObj: PettyCashWallet = {
      id: nextId,
      name: wlName.trim().toUpperCase(),
      balance: bal,
      asOfDate: wlAsOf || todayStr(),
      projectName: wlProject.trim() || undefined,
      ownerName: wlOwner.trim() || undefined,
      notes: wlNotes.trim() || undefined,
    };

    onUpdateBiz((b) => {
      const prev = b.pettyCashWallets || [];
      const next = editingWallet
        ? prev.map((w) => (w.id === editingWallet.id ? wlObj : w))
        : [...prev, wlObj];
      const nextTxs =
        !editingWallet && bal !== 0
          ? [
              ...(b.pettyCashTransactions || []),
              {
                id: uid(),
                walletId: nextId,
                date: wlAsOf || todayStr(),
                type: 'deposit' as const,
                description: 'Opening Balance',
                head: 'Deposit',
                amount: bal,
              },
            ]
          : b.pettyCashTransactions;
      return { ...b, pettyCashWallets: next, pettyCashTransactions: nextTxs };
    });
    setSelectedWalletId(nextId);
    setWalletModalOpen(false);
  };

  const handleDeleteWallet = (walletId: string) => {
    onUpdateBiz((b) => ({
      ...b,
      pettyCashWallets: (b.pettyCashWallets || []).filter((w) => w.id !== walletId),
      pettyCashTransactions: (b.pettyCashTransactions || []).filter(
        (t) => t.walletId !== walletId
      ),
    }));
    setConfirmDeleteWalletId('');
    setWalletMenuId('');
  };

  const handleSavePettyTx = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWallet || !pettyTxModalMode) return;
    const amt = Math.abs(Number(ptxAmount) || 0);
    if (amt <= 0) return;

    onUpdateBiz((b) => {
      let nextWallets = [...(b.pettyCashWallets || [])];
      let nextBanks = [...b.banks];
      let nextExpenses = [...b.expenses];
      const nextTxs: PettyCashTransaction[] = [...(b.pettyCashTransactions || [])];
      let nextBankTxs = [...(b.bankTransactions || [])];

      if (pettyTxModalMode === 'deposit') {
        const pairId = uid();
        nextWallets = nextWallets.map((w) =>
          w.id === activeWallet.id ? { ...w, balance: w.balance + amt } : w
        );
        const bankMatch = b.banks.find((bk) => bk.name === ptxAccountSource);
        if (bankMatch) {
          nextBanks = nextBanks.map((bk) =>
            bk.id === bankMatch.id ? { ...bk, balance: bk.balance - amt } : bk
          );
          nextBankTxs.push({
            id: uid(),
            bankId: bankMatch.id,
            date: ptxDate,
            type: 'Transfer to Petty Cash',
            details: ptxDesc.trim() || `Transfer to ${activeWallet.name}`,
            counterparty: activeWallet.name,
            amount: -amt,
            pairId,
          });
        }
        nextTxs.push({
          id: uid(),
          walletId: activeWallet.id,
          date: ptxDate,
          type: 'deposit',
          description: ptxDesc.trim() || `${ptxAccountSource} to Petty Cash`,
          head: ptxAccountSource === 'Cash' ? 'Deposit' : ptxAccountSource,
          amount: amt,
          pairId: bankMatch ? pairId : undefined,
        });
      } else if (pettyTxModalMode === 'expense') {
        const expHead = ptxHead.trim() || 'Petty Cash Expense';
        nextWallets = nextWallets.map((w) =>
          w.id === activeWallet.id ? { ...w, balance: w.balance - amt } : w
        );
        nextTxs.push({
          id: uid(),
          walletId: activeWallet.id,
          date: ptxDate,
          type: 'Expense',
          description: ptxDesc.trim() || expHead,
          head: expHead,
          amount: -amt,
        });
        nextExpenses.push({
          id: uid(),
          expNo: String(100 + nextExpenses.length + 1),
          date: ptxDate,
          category: expHead,
          partyName: activeWallet.name,
          payMode: 'cash',
          amount: amt,
          paidAmount: amt,
          status: 'Paid',
          note: ptxDesc.trim() || `Paid from ${activeWallet.name}`,
        });
      } else if (pettyTxModalMode === 'transfer') {
        const pairId = uid();
        nextWallets = nextWallets.map((w) =>
          w.id === activeWallet.id ? { ...w, balance: w.balance - amt } : w
        );
        const bankMatch = b.banks.find((bk) => bk.name === ptxAccountSource);
        if (bankMatch) {
          nextBanks = nextBanks.map((bk) =>
            bk.id === bankMatch.id ? { ...bk, balance: bk.balance + amt } : bk
          );
          nextBankTxs.push({
            id: uid(),
            bankId: bankMatch.id,
            date: ptxDate,
            type: 'Receive from Petty Cash',
            details: ptxDesc.trim() || `Received from ${activeWallet.name}`,
            counterparty: activeWallet.name,
            amount: amt,
            pairId,
          });
        }
        nextTxs.push({
          id: uid(),
          walletId: activeWallet.id,
          date: ptxDate,
          type: 'transfer',
          description: ptxDesc.trim() || `Petty Cash to ${ptxAccountSource}`,
          head: ptxAccountSource,
          amount: -amt,
          pairId: bankMatch ? pairId : undefined,
        });
      } else if (pettyTxModalMode === 'adjust') {
        const signed = ptxAdjustDir === 'increase' ? amt : -amt;
        nextWallets = nextWallets.map((w) =>
          w.id === activeWallet.id ? { ...w, balance: w.balance + signed } : w
        );
        nextTxs.push({
          id: uid(),
          walletId: activeWallet.id,
          date: ptxDate,
          type: signed >= 0 ? 'deposit' : 'transfer',
          description: ptxDesc.trim() || 'Wallet Balance Adjustment',
          head: 'Adjustment',
          amount: signed,
        });
      }

      return {
        ...b,
        pettyCashWallets: nextWallets,
        pettyCashTransactions: nextTxs,
        banks: nextBanks,
        bankTransactions: nextBankTxs,
        expenses: nextExpenses,
      };
    });
    setPettyTxModalMode(null);
  };

  const handleDeletePettyTx = (tx: PettyCashTransaction) => {
    onUpdateBiz((b) => {
      let nextBanks = b.banks;
      let nextBankTxs = b.bankTransactions || [];
      if (tx.pairId) {
        const pairedBankTx = nextBankTxs.find((bt) => bt.pairId === tx.pairId);
        if (pairedBankTx) {
          nextBanks = nextBanks.map((bk) =>
            bk.id === pairedBankTx.bankId
              ? { ...bk, balance: bk.balance - pairedBankTx.amount }
              : bk
          );
          nextBankTxs = nextBankTxs.filter((bt) => bt.id !== pairedBankTx.id);
        }
      }
      return {
        ...b,
        pettyCashWallets: (b.pettyCashWallets || []).map((w) =>
          w.id === tx.walletId ? { ...w, balance: w.balance - tx.amount } : w
        ),
        pettyCashTransactions: (b.pettyCashTransactions || []).filter((t) => t.id !== tx.id),
        banks: nextBanks,
        bankTransactions: nextBankTxs,
      };
    });
  };

  /* =========================================================
     4. CHEQUE LOGIC
     ========================================================= */
  const allCheques = useMemo(() => {
    const list: (ChequeRecord & { manual?: boolean })[] = (biz.cheques || []).map((c) => ({
      ...c,
      manual: true,
    }));

    biz.invoices.forEach((inv) => {
      if (inv.status === 'Cancelled') return;
      (inv.paymentSplits || []).forEach((sp, idx) => {
        if (sp.method.toLowerCase() === 'cheque') {
          list.push({
            id: `inv-chq-${inv.id}-${idx}`,
            date: inv.date,
            type: inv.type === 'sale' ? 'Received' : 'Paid',
            partyName: inv.partyName,
            chequeNo: sp.reference || inv.invNo,
            bankName: '-',
            amount: sp.amount,
            status: 'Cleared',
            note: inv.notes,
          });
        }
      });
    });

    biz.payments.forEach((pay) => {
      (pay.paymentSplits || []).forEach((sp, idx) => {
        if (sp.method.toLowerCase() === 'cheque') {
          list.push({
            id: `pay-chq-${pay.id}-${idx}`,
            date: pay.date,
            type: pay.type,
            partyName: pay.partyName,
            chequeNo: sp.reference || pay.reference || pay.receiptNo || '-',
            bankName: '-',
            amount: sp.amount,
            status: 'Cleared',
            note: pay.note,
          });
        }
      });
    });

    const q = chequeSearch.trim().toLowerCase();
    return list
      .filter((c) => {
        if (chequeTypeFilter !== 'all' && c.type !== chequeTypeFilter) return false;
        if (chequeStatusFilter !== 'all' && c.status !== chequeStatusFilter) return false;
        if (q) {
          return (
            c.partyName.toLowerCase().includes(q) ||
            c.chequeNo.toLowerCase().includes(q) ||
            (c.bankName || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [biz.cheques, biz.invoices, biz.payments, chequeSearch, chequeTypeFilter, chequeStatusFilter]);

  const handleSaveCheque = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(chqAmount) || 0;
    if (!chqParty.trim() || amt <= 0) return;
    const rec: ChequeRecord = {
      id: uid(),
      date: chqDate || todayStr(),
      type: chqType,
      partyName: chqParty.trim().toUpperCase(),
      chequeNo: chqNo.trim() || '-',
      bankName: chqBank.trim() || '-',
      amount: amt,
      status: chqStatus,
    };
    onUpdateBiz((b) => ({
      ...b,
      cheques: [...(b.cheques || []), rec],
    }));
    setChequeModalOpen(false);
    setChqParty('');
    setChqNo('');
    setChqBank('');
    setChqAmount('');
  };

  /* =========================================================
     5. LOAN ACCOUNT LOGIC
     ========================================================= */
  const filteredLoans = useMemo(() => {
    const q = loanSearch.trim().toLowerCase();
    if (!q) return loanAccounts;
    return loanAccounts.filter(
      (l) => l.partyName.toLowerCase().includes(q) || String(l.balance).includes(q)
    );
  }, [loanAccounts, loanSearch]);

  const activeLoan =
    loanAccounts.find((l) => l.id === selectedLoanId) || loanAccounts[0] || null;

  const activeLoanTxs = useMemo(() => {
    if (!activeLoan) return [];
    const q = loanTxSearch.trim().toLowerCase();
    return (biz.loanTransactions || [])
      .filter((t) => t.loanId === activeLoan.id)
      .filter((t) => {
        if (!q) return true;
        return (
          t.type.toLowerCase().includes(q) ||
          t.date.includes(q) ||
          String(t.totalAmount).includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activeLoan, biz.loanTransactions, loanTxSearch]);

  const openAddLoanModal = (ln?: LoanAccount) => {
    setEditingLoan(ln || null);
    setLnPartyId(ln?.partyId || '');
    setLnPartyName(ln?.partyName || '');
    setLnPartyDropOpen(false);
    setLnLenderBank(ln?.lenderBank || '');
    setLnAccNum(ln?.accountNumber || '');
    setLnDesc(ln?.description || '');
    setLnBalance(ln ? String(ln.balance) : '0');
    setLnAsOf(ln?.asOfDate || todayStr());
    setLnReceivedIn(ln?.loanReceivedIn || 'Cash');
    setLnUpdateBankCash(ln?.updateBankCash ?? true);
    setLnInterestRate(ln?.interestRate ? String(ln.interestRate) : '0');
    setLnTermMonths(ln?.termMonths ? String(ln.termMonths) : '0');
    setLnProcessingFee(ln?.processingFee ? String(ln.processingFee) : '0');
    setLnFeePaidFrom(ln?.processingFeePaidFrom || 'Cash');
    setLoanMenuId('');
    setLoanModalOpen(true);
  };

  const handleSaveLoanAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const partyTitle = (lnPartyName || '').trim().toUpperCase();
    if (!partyTitle) return;
    const bal = Number(lnBalance) || 0;
    const fee = Number(lnProcessingFee) || 0;
    const nextId = editingLoan?.id || uid();

    const loanObj: LoanAccount = {
      id: nextId,
      partyName: partyTitle,
      partyId: lnPartyId || undefined,
      lenderBank: lnLenderBank.trim() || undefined,
      accountNumber: lnAccNum.trim() || undefined,
      description: lnDesc.trim() || undefined,
      balance: bal,
      asOfDate: lnAsOf || todayStr(),
      loanReceivedIn: lnReceivedIn,
      updateBankCash: lnUpdateBankCash,
      interestRate: Number(lnInterestRate) || 0,
      termMonths: Number(lnTermMonths) || 0,
      processingFee: fee,
      processingFeePaidFrom: lnFeePaidFrom,
    };

    onUpdateBiz((b) => {
      const prevLoans = b.loanAccounts || [];
      const nextLoans = editingLoan
        ? prevLoans.map((l) => (l.id === editingLoan.id ? loanObj : l))
        : [...prevLoans, loanObj];

      let nextBanks = [...b.banks];
      let nextLoanTxs = [...(b.loanTransactions || [])];

      if (!editingLoan) {
        nextLoanTxs.push({
          id: uid(),
          loanId: nextId,
          type: 'Opening Loan',
          date: lnAsOf || todayStr(),
          principal: bal,
          interestAndCharges: fee,
          totalAmount: bal,
          accountMethod: lnReceivedIn,
          note: lnDesc.trim() || undefined,
        });

        if (lnUpdateBankCash) {
          if (bal > 0) {
            nextBanks = nextBanks.map((bk) =>
              bk.name === lnReceivedIn ? { ...bk, balance: bk.balance + bal } : bk
            );
          }
          if (fee > 0) {
            nextBanks = nextBanks.map((bk) =>
              bk.name === lnFeePaidFrom ? { ...bk, balance: bk.balance - fee } : bk
            );
          }
        }
      }

      return {
        ...b,
        loanAccounts: nextLoans,
        loanTransactions: nextLoanTxs,
        banks: nextBanks,
      };
    });

    setSelectedLoanId(nextId);
    setLoanModalOpen(false);
  };

  const handleDeleteLoanAccount = (loanId: string) => {
    onUpdateBiz((b) => ({
      ...b,
      loanAccounts: (b.loanAccounts || []).filter((l) => l.id !== loanId),
      loanTransactions: (b.loanTransactions || []).filter((t) => t.loanId !== loanId),
    }));
    setConfirmDeleteLoanId('');
    setLoanMenuId('');
  };

  const openLoanTxModal = (type: 'Make Payment' | 'Take more loan' | 'Charges on Loan') => {
    setLoanActionMenuOpen(false);
    setLoanTxModalType(type);
    setLtxPrincipal('0');
    setLtxInterest('0');
    setLtxDate(todayStr());
    setLtxAccountMethod('Cash');
    setLtxNote('');
  };

  const handleSaveLoanTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLoan || !loanTxModalType) return;
    const pAmt = Math.abs(Number(ltxPrincipal) || 0);
    const iAmt = Math.abs(Number(ltxInterest) || 0);
    const totalAmt = pAmt + iAmt;
    if (totalAmt <= 0) return;

    onUpdateBiz((b) => {
      const tx: LoanTransaction = {
        id: uid(),
        loanId: activeLoan.id,
        type: loanTxModalType,
        date: ltxDate || todayStr(),
        principal: loanTxModalType === 'Charges on Loan' ? 0 : pAmt,
        interestAndCharges: loanTxModalType === 'Charges on Loan' ? totalAmt : iAmt,
        totalAmount: totalAmt,
        accountMethod: ltxAccountMethod,
        note: ltxNote.trim() || undefined,
      };

      const nextLoans = (b.loanAccounts || []).map((l) => {
        if (l.id !== activeLoan.id) return l;
        if (loanTxModalType === 'Make Payment') {
          return { ...l, balance: Math.max(0, l.balance - pAmt) };
        }
        if (loanTxModalType === 'Take more loan') {
          return { ...l, balance: l.balance + pAmt };
        }
        return { ...l, balance: l.balance + totalAmt };
      });

      const nextBanks = b.banks.map((bk) => {
        if (bk.name !== ltxAccountMethod) return bk;
        if (loanTxModalType === 'Make Payment') {
          return { ...bk, balance: bk.balance - totalAmt };
        }
        if (loanTxModalType === 'Take more loan') {
          return { ...bk, balance: bk.balance + pAmt };
        }
        return bk;
      });

      return {
        ...b,
        loanAccounts: nextLoans,
        loanTransactions: [...(b.loanTransactions || []), tx],
        banks: nextBanks,
      };
    });

    setLoanTxModalType(null);
  };

  const handleDeleteLoanTx = (tx: LoanTransaction) => {
    onUpdateBiz((b) => {
      const nextLoans = (b.loanAccounts || []).map((l) => {
        if (l.id !== tx.loanId) return l;
        if (tx.type === 'Make Payment') return { ...l, balance: l.balance + tx.principal };
        if (tx.type === 'Take more loan')
          return { ...l, balance: Math.max(0, l.balance - tx.principal) };
        if (tx.type === 'Charges on Loan')
          return { ...l, balance: Math.max(0, l.balance - tx.totalAmount) };
        return l;
      });
      return {
        ...b,
        loanAccounts: nextLoans,
        loanTransactions: (b.loanTransactions || []).filter((t) => t.id !== tx.id),
      };
    });
  };

  /* =========================================================
     6. COD ACCOUNT LOGIC
     ========================================================= */
  const codSummary = useMemo(() => computeCodAccountSummary(biz), [biz]);

  const handleCodRangeChange = (val: 'all' | 'month' | '30d' | 'today' | 'custom') => {
    setCodRange(val);
    const t = todayStr();
    if (val === 'month') {
      setCodStartDate(`${t.slice(0, 8)}01`);
      setCodEndDate(t);
    } else if (val === '30d') {
      const d = new Date(t + 'T00:00:00');
      d.setDate(d.getDate() - 30);
      setCodStartDate(d.toISOString().split('T')[0]);
      setCodEndDate(t);
    } else if (val === 'today') {
      setCodStartDate(t);
      setCodEndDate(t);
    } else if (val === 'all') {
      setCodStartDate('');
      setCodEndDate('');
    }
  };

  const filteredCodInvoices = useMemo(() => {
    const q = codSearch.trim().toLowerCase();
    return codSummary.codInvoices.filter((row) => {
      if (codCompanyFilter !== 'all' && row.companyId !== codCompanyFilter) return false;
      if (codStatusFilter !== 'all' && row.status !== codStatusFilter) return false;
      if (codRange !== 'all') {
        if (codStartDate && row.inv.date < codStartDate) return false;
        if (codEndDate && row.inv.date > codEndDate) return false;
      }
      if (q) {
        const hit =
          row.inv.invNo.toLowerCase().includes(q) ||
          row.inv.partyName.toLowerCase().includes(q) ||
          row.companyName.toLowerCase().includes(q) ||
          (row.inv.deliveryTrackingNo || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [
    codSummary.codInvoices,
    codCompanyFilter,
    codStatusFilter,
    codRange,
    codStartDate,
    codEndDate,
    codSearch,
  ]);

  const filteredCodLedgerWithBalance = useMemo(() => {
    const q = codSearch.trim().toLowerCase();
    const scoped = codSummary.ledgerEvents.filter((ev) => {
      if (codCompanyFilter !== 'all' && ev.companyId !== codCompanyFilter) return false;
      if (codRange !== 'all') {
        if (codStartDate && ev.date < codStartDate) return false;
        if (codEndDate && ev.date > codEndDate) return false;
      }
      if (q) {
        const hit =
          ev.refNo.toLowerCase().includes(q) ||
          ev.companyName.toLowerCase().includes(q) ||
          ev.partyOrAccount.toLowerCase().includes(q) ||
          ev.note.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
    let running = 0;
    return scoped.map((ev) => {
      running = Number((running + ev.amountIn - ev.amountOut).toFixed(2));
      return { ...ev, runningBalance: running };
    });
  }, [
    codSummary.ledgerEvents,
    codCompanyFilter,
    codRange,
    codStartDate,
    codEndDate,
    codSearch,
  ]);

  const handleCodStatusChange = (
    invoiceId: string,
    nextStatus: 'confirmed' | 'delivered' | 'returned'
  ) => {
    onUpdateBiz((b) => applyDeliveryStatusChangeToBiz(b, invoiceId, nextStatus));
    void syncLinkedOnlineOrderForInvoice(biz, invoiceId, nextStatus);
    setCodToast(
      nextStatus === 'delivered'
        ? 'Marked Delivered — Invoice marked Paid & COD shifted to Delivery Co. Account.'
        : nextStatus === 'returned'
          ? 'Marked Returned — Return delivery fee deducted from courier payable.'
          : 'Marked Confirmed (In Transit).'
    );
    setTimeout(() => setCodToast(''), 2500);
  };

  const openCodReceiveModal = (companyId?: string, invoiceId?: string, suggestedAmt?: number) => {
    const companiesList = biz.deliveryCompanies || [];
    const chosenCompanyId =
      companyId && companyId !== '__direct__'
        ? companyId
        : codCompanyFilter !== 'all' && codCompanyFilter !== '__direct__'
          ? codCompanyFilter
          : companiesList[0]?.id || '';
    const companyObj = companiesList.find((c) => c.id === chosenCompanyId);
    const bucket = codSummary.companyBreakdown.find((b) => b.companyId === chosenCompanyId);
    const amtVal =
      suggestedAmt !== undefined
        ? suggestedAmt
        : bucket && bucket.netBalanceDue > 0
          ? bucket.netBalanceDue
          : 0;
    setCodPayCompanyId(chosenCompanyId);
    setCodPayInvoiceId(invoiceId || '');
    setCodPayAmount(amtVal > 0 ? String(Number(amtVal.toFixed(2))) : '');
    setCodPayDate(todayStr());
    setCodPayMode('Cash');
    setCodPayRef('');
    setCodPayNote(
      invoiceId
        ? `COD settlement for invoice`
        : companyObj
          ? `COD recovery from ${companyObj.companyName}`
          : 'COD settlement'
    );
    setCodPayError('');
    setCodReceiveOpen(true);
  };

  const handleSaveCodReceive = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(codPayAmount) || 0;
    if (amt <= 0) {
      setCodPayError('Enter a valid settlement amount greater than 0.');
      return;
    }
    const company = (biz.deliveryCompanies || []).find((c) => c.id === codPayCompanyId);
    if (!company) {
      setCodPayError('Please select a Delivery Company.');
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

      if (codPayInvoiceId) {
        const targetInv = b.invoices.find((inv) => inv.id === codPayInvoiceId);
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
            if (inv.id !== codPayInvoiceId) return inv;
            const nextDeliveryPaid = Number(
              ((Number(inv.deliveryPaidAmount) || 0) + amt).toFixed(2)
            );
            const co = (b.deliveryCompanies || []).find((c) => c.id === inv.deliveryCompanyId);
            const payableAmount = computeInvoiceDeliveryAmounts(inv, co).payableAmount;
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
        date: codPayDate || todayStr(),
        partyId: '',
        partyName: company.companyName,
        deliveryCompanyId: company.id,
        deliveryCompanyName: company.companyName,
        type: 'Received',
        amount: Number(amt.toFixed(2)),
        payMode: codPayMode,
        paymentSplits: [{ id: uid(), method: codPayMode, amount: Number(amt.toFixed(2)) }],
        reference: codPayRef.trim() || undefined,
        note: codPayNote.trim() || `COD recovery from ${company.companyName}`,
        firmId: firm.id,
        firmName: firm.name,
        linkedTxns,
      };

      const updatedBanks = b.banks.map((bk) =>
        bk.name === codPayMode || bk.id === codPayMode ? { ...bk, balance: bk.balance + amt } : bk
      );

      return {
        ...b,
        invoices: updatedInvoices,
        banks: updatedBanks,
        payments: [newPayment, ...(b.payments || [])],
      };
    });

    setCodReceiveOpen(false);
    setCodPayInvoiceId('');
    setCodToast(
      `Transferred ${formatCurrency(biz.currency, amt)} from ${company.companyName} COD Account to ${codPayMode}.`
    );
    setTimeout(() => setCodToast(''), 3000);
  };

  /* =========================================================
     RENDER SECTION: 1. BANK ACCOUNT
     ========================================================= */
  if (section === 'bank') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">Bank Accounts</h2>
          {bankSyncToast && (
            <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{bankSyncToast}</span>
            </div>
          )}
        </div>

        <div className="flex flex-col lg:flex-row gap-4 items-stretch min-h-[560px]">
          {/* LEFT PANEL: BANKS LIST */}
          <div className="w-full lg:w-80 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden shrink-0">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Banks</h3>
                <button
                  type="button"
                  onClick={() => openAddBankModal()}
                  className="px-3 py-1.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> New Account
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  placeholder="Search banks..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Account</span>
              <span>Balance</span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredBanks.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">No bank accounts found</div>
              ) : (
                filteredBanks.map((bk) => {
                  const isActive = activeBank?.id === bk.id;
                  return (
                    <div
                      key={bk.id}
                      onClick={() => {
                        setSelectedBankId(bk.id);
                        setBankMenuId('');
                      }}
                      className={`relative px-4 py-3 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                        isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CreditCard className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span className="font-semibold text-slate-900 truncate uppercase">
                          {bk.name}
                        </span>
                        {(bk.showOnOnlineStore ||
                          (biz.onlineStore?.onlineBankIds || []).includes(bk.id)) && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-bold shrink-0">
                            Online
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono-num font-bold ${
                            bk.balance >= 0 ? 'text-slate-900' : 'text-slate-900'
                          }`}
                        >
                          {bk.balance < 0
                            ? `-${formatCurrency(biz.currency, Math.abs(bk.balance))}`
                            : formatCurrency(biz.currency, bk.balance)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteBankId('');
                            setBankMenuId((prev) => (prev === bk.id ? '' : bk.id));
                          }}
                          className="p-1 rounded hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {bankMenuId === bk.id && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-3 top-10 z-30 w-40 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => openAddBankModal(bk)}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-indigo-600" /> Edit Account
                          </button>
                          {confirmDeleteBankId === bk.id ? (
                            <div className="px-3 py-2 bg-rose-50 flex items-center justify-between gap-1">
                              <span className="text-[11px] font-semibold text-rose-700">Delete?</span>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBank(bk.id)}
                                  className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteBankId('')}
                                  className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBankId(bk.id)}
                              className="w-full px-3 py-2 text-left hover:bg-rose-50 flex items-center gap-2 text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT PANEL: BANK DETAILS + ALL BANK TRANSACTIONS */}
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 uppercase">
                      {activeBank?.name || 'Select a Bank'}
                    </h3>
                    {activeBank &&
                      (activeBank.showOnOnlineStore ||
                        (biz.onlineStore?.onlineBankIds || []).includes(activeBank.id)) && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                          Shown on Online Store
                        </span>
                      )}
                  </div>
                  {activeBank && (
                    <div className="text-sm font-mono-num text-slate-500 mt-0.5">
                      {activeBank.balance < 0
                        ? `-${formatCurrency(biz.currency, Math.abs(activeBank.balance))}`
                        : formatCurrency(biz.currency, activeBank.balance)}
                    </div>
                  )}
                </div>

                {activeBank && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {(() => {
                      const isOnlineActive =
                        Boolean(activeBank.showOnOnlineStore) ||
                        (biz.onlineStore?.onlineBankIds || []).includes(activeBank.id);
                      return (
                        <button
                          type="button"
                          disabled={syncingBankOnline}
                          onClick={() => handleToggleBankOnlineStore(activeBank)}
                          title="Show or hide this bank account on Online Store checkout"
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
                            isOnlineActive
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <Landmark className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            {syncingBankOnline
                              ? 'Syncing...'
                              : isOnlineActive
                                ? 'Online Store: Active'
                                : 'Show on Online Store'}
                          </span>
                          <span
                            className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                              isOnlineActive ? 'bg-emerald-600' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                                isOnlineActive ? 'translate-x-3.5' : 'translate-x-0.5'
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })()}

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setAddTxMenuOpen((v) => !v)}
                        className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-2 cursor-pointer shadow-xs"
                      >
                        <span>Add Transaction</span>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>

                    {addTxMenuOpen && (
                      <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-30 text-xs">
                        <button
                          type="button"
                          onClick={() => openBankTxModal('Bank To Cash Transfer')}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5 text-orange-500" />
                          <span>Bank To Cash Transfer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openBankTxModal('Cash To Bank Transfer')}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 cursor-pointer"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Cash To Bank Transfer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openBankTxModal('Bank To Bank Transfer')}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                          <span>Bank To Bank Transfer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openBankTxModal('Transfer to Petty Cash')}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5 text-purple-600" />
                          <span>Transfer to Petty Cash</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openBankTxModal('Receive from Petty Cash')}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 cursor-pointer"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Receive from Petty Cash</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openBankTxModal('Adjust Bank Balance')}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 cursor-pointer"
                        >
                          <Calculator className="w-3.5 h-3.5 text-fuchsia-600" />
                          <span>Adjust Bank Balance</span>
                        </button>
                      </div>
                    )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs pt-1">
                <div>
                  <div className="text-slate-500">Account Owner</div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {activeBank?.accountOwner || 'Not specified'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Account Number</div>
                  <div className="font-semibold text-slate-800 mt-0.5 font-mono-num">
                    {activeBank?.accountNumber || 'Not specified'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">IBAN / Bank Code</div>
                  <div className="font-semibold text-slate-800 mt-0.5 font-mono-num">
                    {activeBank?.iban || 'Not specified'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Details Payment Qr Url</div>
                  <div className="font-semibold text-slate-800 mt-0.5 truncate">
                    {activeBank?.qrUrl || 'Not specified'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex-1 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-sm font-bold text-slate-900">All Bank Transactions</h4>
                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bankTxSearch}
                    onChange={(e) => setBankTxSearch(e.target.value)}
                    placeholder="Search transactions..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 text-left font-semibold">Date</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Type</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Details</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Counterparty</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Amount</th>
                      <th className="py-2.5 px-4 text-center font-semibold w-28">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeBankTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-16 text-center text-slate-400">
                          No transactions recorded for this bank yet.
                        </td>
                      </tr>
                    ) : (
                      activeBankTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono-num text-slate-600">
                            {formatDateSlash(tx.date)}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-800">
                            <div>{tx.type}</div>
                            {tx.firmName && (
                              <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                                {tx.firmName}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">{tx.details}</td>
                          <td className="py-2.5 px-4 font-medium text-slate-700 uppercase">
                            {tx.counterparty}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono-num font-bold ${
                              tx.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {tx.amount >= 0 ? '+' : '-'}
                            {formatCurrency(biz.currency, Math.abs(tx.amount))}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            {tx.manual && tx.rawTx ? (
                              confirmDeleteBankTxId === tx.id ? (
                                <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBankTransaction(tx.id)}
                                    className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-bold cursor-pointer"
                                  >
                                    Del
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBankTxId('')}
                                    className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[11px] font-semibold text-slate-600 cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditBankTxModal(tx.rawTx!)}
                                    title="Edit Transaction"
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer transition-colors"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBankTxId(tx.id)}
                                    title="Delete Transaction"
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )
                            ) : (
                              <span
                                title="Auto-synced from Sale, Purchase, Payment or Expense"
                                className="text-[10px] font-semibold text-slate-400"
                              >
                                Synced
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* ADD / EDIT BANK ACCOUNT MODAL (matching image_c1229e1d.png) */}
        {bankModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveBankAccount}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingBank ? 'Edit Bank Account' : 'Add Bank Account'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Fields marked with * are required
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBankModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4 text-xs">
                <div className="p-4 border border-slate-200 rounded-xl space-y-3.5">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1.5">
                      Account Display Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={bkName}
                        onChange={(e) => setBkName(e.target.value)}
                        placeholder="Enter display name"
                        className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-800 mb-1.5">
                        Opening Balance
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={bkOpening}
                        onChange={(e) => setBkOpening(e.target.value)}
                        className="w-full px-3 py-2.5 border border-slate-200 rounded-xl font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1.5">As Of Date</label>
                      <input
                        type="date"
                        value={bkAsOf}
                        onChange={(e) => setBkAsOf(e.target.value)}
                        className="w-full px-3 py-2.5 border border-slate-200 rounded-xl font-mono-num"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">
                        Account Owner (Optional)
                      </label>
                      <input
                        type="text"
                        value={bkOwner}
                        onChange={(e) => setBkOwner(e.target.value)}
                        placeholder="Owner name"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">
                        Account Number (Optional)
                      </label>
                      <input
                        type="text"
                        value={bkNumber}
                        onChange={(e) => setBkNumber(e.target.value)}
                        placeholder="Account no."
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-num"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">
                        IBAN / Bank Code (Optional)
                      </label>
                      <input
                        type="text"
                        value={bkIban}
                        onChange={(e) => setBkIban(e.target.value)}
                        placeholder="IBAN / Swift"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">
                        Payment QR URL (Optional)
                      </label>
                      <input
                        type="text"
                        value={bkQrUrl}
                        onChange={(e) => setBkQrUrl(e.target.value)}
                        placeholder="QR link"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1.5">Notes (Optional)</label>
                    <input
                      type="text"
                      value={bkNotes}
                      onChange={(e) => setBkNotes(e.target.value)}
                      placeholder="Add any notes about this account"
                      className="w-full px-3 py-2.5 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="p-4 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-800">Print Bank Details on Invoices</div>
                    <div className="text-[11px] text-slate-500">
                      Optional: Show account information on your invoices
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBkPrintOnInv((v) => !v)}
                    className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                      bkPrintOnInv ? 'bg-[var(--app-primary)]' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 bg-white rounded-full shadow absolute top-0.5 transition-transform ${
                        bkPrintOnInv ? 'left-5.5' : 'left-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-4 border border-emerald-200 bg-emerald-50/40 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-800">
                      Show Bank Account on Online Store
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Display full bank details to customers selecting Bank Transfer on your Online Store
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBkShowOnOnline((v) => !v)}
                    className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                      bkShowOnOnline ? 'bg-emerald-600' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 bg-white rounded-full shadow absolute top-0.5 transition-transform ${
                        bkShowOnOnline ? 'left-5.5' : 'left-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setBankModalOpen(false)}
                  className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  {editingBank ? 'Save Account' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* BANK TRANSACTION MODAL */}
        {bankTxModalType && activeBank && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveBankTransaction}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingBankTx ? `Edit ${bankTxModalType}` : bankTxModalType}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBankTx(null);
                    setBankTxModalType(null);
                  }}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Firm / Branch *
                  </label>
                  <select
                    value={btxFirmId}
                    onChange={(e) => setBtxFirmId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-slate-900"
                  >
                    {firms.map((f) => {
                      const fCash = firmCashBreakdown.find((fc) => fc.firm.id === f.id);
                      return (
                        <option key={f.id} value={f.id}>
                          {f.name}
                          {fCash !== undefined
                            ? ` (Cash: ${formatCurrency(biz.currency, fCash.net)})`
                            : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="px-3 py-2 bg-indigo-50 border border-indigo-100 rounded-lg font-semibold text-indigo-900 flex items-center justify-between gap-2">
                  <span>
                    {bankTxModalType === 'Bank To Bank Transfer' && btxTransferIncoming
                      ? `To Receiving Account: ${activeBank.name}`
                      : bankTxModalType === 'Cash To Bank Transfer'
                        ? `To Account: ${activeBank.name}`
                        : `Account: ${activeBank.name}`}
                  </span>
                  <span className="font-mono-num text-[11px] text-indigo-700">
                    {formatCurrency(biz.currency, activeBank.balance)}
                  </span>
                </div>

                {bankTxModalType === 'Bank To Bank Transfer' && (
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      {btxTransferIncoming ? 'From Bank Account *' : 'Target Bank Account *'}
                    </label>
                    <select
                      required
                      value={btxTargetBankId}
                      onChange={(e) => setBtxTargetBankId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Select bank</option>
                      {biz.banks
                        .filter((b) => b.id !== activeBank.id)
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {(bankTxModalType === 'Transfer to Petty Cash' ||
                  bankTxModalType === 'Receive from Petty Cash') && (
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Petty Cash Wallet *
                    </label>
                    {wallets.length === 0 ? (
                      <div className="text-rose-600 font-semibold">
                        Please create a Petty Cash wallet first.
                      </div>
                    ) : (
                      <select
                        required
                        value={btxTargetWalletId}
                        onChange={(e) => setBtxTargetWalletId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {bankTxModalType === 'Adjust Bank Balance' && (
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Adjustment Type
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setBtxAdjustMode('increase')}
                        className={`py-2 rounded-lg border font-semibold cursor-pointer ${
                          btxAdjustMode === 'increase'
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        + Increase Balance
                      </button>
                      <button
                        type="button"
                        onClick={() => setBtxAdjustMode('decrease')}
                        className={`py-2 rounded-lg border font-semibold cursor-pointer ${
                          btxAdjustMode === 'decrease'
                            ? 'bg-rose-50 border-rose-500 text-rose-700'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        - Reduce Balance
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Amount *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      autoFocus
                      value={btxAmount}
                      onChange={(e) => setBtxAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Date</label>
                    <input
                      type="date"
                      value={btxDate}
                      onChange={(e) => setBtxDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Details / Note
                  </label>
                  <input
                    type="text"
                    value={btxDetails}
                    onChange={(e) => setBtxDetails(e.target.value)}
                    placeholder="Optional note or reference"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingBankTx(null);
                    setBankTxModalType(null);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-bold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
                >
                  {editingBankTx ? 'Update Transaction' : 'Save Transaction'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  /* =========================================================
     RENDER SECTION: 2. CASH PAYMENTS
     ========================================================= */
  if (section === 'cash_payments') {
    return (
      <div className="space-y-4">
        {/* TOP CLOSING CASH BALANCE CARD */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500">Closing Cash Balance</div>
              <div className="text-2xl font-bold text-slate-900 font-mono-num mt-0.5">
                {formatCurrency(biz.currency, cashBalanceMetrics.closing)}
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                Opening: {formatCurrency(biz.currency, cashBalanceMetrics.opening)}
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-xs text-slate-500 font-mono-num">
              {filteredCashRows.length} Cash Transactions
            </div>
            <div
              className={`inline-flex items-center gap-1 text-xs font-bold mt-1 ${
                cashBalanceMetrics.closing >= 0 ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              {cashBalanceMetrics.closing >= 0 ? 'Positive Balance' : 'Negative Balance'}
            </div>
          </div>
        </div>

        {/* FIRM-WISE CASH DETAIL BREAKDOWN */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-600" />
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Firm-wise Cash Detail
              </h3>
            </div>
            {cashFirmFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setCashFirmFilter('all')}
                className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                Show All Firms
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {firmCashBreakdown.map((item) => {
              const isSelected = cashFirmFilter === item.firm.id;
              return (
                <button
                  key={item.firm.id}
                  type="button"
                  onClick={() =>
                    setCashFirmFilter((cur) => (cur === item.firm.id ? 'all' : item.firm.id))
                  }
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-300'
                      : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {item.firm.name}
                    </span>
                    <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                      {item.count} txns
                    </span>
                  </div>
                  <div
                    className={`text-sm font-bold font-mono-num mt-1.5 ${
                      item.net >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {formatCurrency(biz.currency, item.net)}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono-num">
                    <span className="text-emerald-600">
                      In: +{formatCurrency(biz.currency, item.cashIn)}
                    </span>
                    <span className="text-rose-600">
                      Out: -{formatCurrency(biz.currency, item.cashOut)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* FILTER CARD */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex flex-wrap items-end gap-4 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Firm</label>
            <select
              value={cashFirmFilter}
              onChange={(e) => setCashFirmFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white min-w-[170px] max-w-[210px] cursor-pointer"
            >
              <option value="all">All Firms</option>
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Godown</label>
            <select
              value={cashGodown}
              onChange={(e) => setCashGodown(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white min-w-[160px] cursor-pointer"
            >
              <option value="all">All Godowns</option>
              {(biz.godowns || []).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Date Range
            </label>
            <select
              value={cashRange}
              onChange={(e) =>
                handleCashRangeChange(
                  e.target.value as 'month' | '30d' | 'today' | 'all' | 'custom'
                )
              }
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white min-w-[160px] cursor-pointer"
            >
              <option value="month">This Month</option>
              <option value="30d">Last 30 Days</option>
              <option value="today">Today</option>
              <option value="all">All Time</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={cashStartDate}
              onChange={(e) => {
                setCashStartDate(e.target.value);
                setCashRange('custom');
              }}
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">End Date</label>
            <input
              type="date"
              value={cashEndDate}
              onChange={(e) => {
                setCashEndDate(e.target.value);
                setCashRange('custom');
              }}
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
            />
          </div>
        </div>

        {/* CASH TRANSACTIONS TABLE */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">Cash Transactions</h3>
            <div className="flex items-center gap-1.5 text-xs">
              {(['all', 'cash', 'card'] as const).map((pill) => (
                <button
                  key={pill}
                  type="button"
                  onClick={() => setCashModePill(pill)}
                  className={`px-3 py-1 rounded-full font-semibold capitalize cursor-pointer border transition-colors ${
                    cashModePill === pill
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pill === 'all' ? 'All' : pill === 'cash' ? 'Cash' : 'Card'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2.5 px-4 text-left font-semibold">DATE</th>
                  <th className="py-2.5 px-4 text-left font-semibold">FIRM / BRANCH</th>
                  <th className="py-2.5 px-4 text-left font-semibold">RECEIPT #</th>
                  <th className="py-2.5 px-4 text-left font-semibold">TYPE</th>
                  <th className="py-2.5 px-4 text-left font-semibold">PARTY</th>
                  <th className="py-2.5 px-4 text-right font-semibold">AMOUNT</th>
                  <th className="py-2.5 px-4 text-left font-semibold">DESCRIPTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCashRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-16 text-center text-slate-400">
                      No cash or card transactions in this date range.
                    </td>
                  </tr>
                ) : (
                  filteredCashRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono-num text-slate-700">
                        {formatDateSlash(row.date)}
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {row.firmName || '-'}
                      </td>
                      <td className="py-3 px-4 font-mono-num font-bold text-slate-900">
                        {row.receiptNo}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          {row.type}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-800">{row.party}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-bold ${
                          row.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {row.amount >= 0 ? '+' : '-'}
                        {formatCurrency(biz.currency, Math.abs(row.amount))}
                      </td>
                      <td className="py-3 px-4 text-slate-500">{row.description}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  /* =========================================================
     RENDER SECTION: 2B. COD ACCOUNT
     ========================================================= */
  if (section === 'cod_account') {
    return (
      <div className="space-y-4">
        {codToast && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{codToast}</span>
          </div>
        )}

        {/* TOP CLOSING COD ACCOUNT CARD */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500">
                Closing COD Account Balance (Due From Couriers)
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono-num mt-0.5">
                {formatCurrency(biz.currency, codSummary.closingCodBalance)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-num mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                <span>
                  Delivered Payable:{' '}
                  <strong className="text-emerald-700">
                    {formatCurrency(biz.currency, codSummary.deliveredPayableAmount)}
                  </strong>
                </span>
                <span>
                  In-Transit:{' '}
                  <strong className="text-amber-700">
                    {formatCurrency(biz.currency, codSummary.confirmedPayableAmount)}
                  </strong>
                </span>
                <span>
                  Remitted to Cash/Bank:{' '}
                  <strong className="text-indigo-700">
                    {formatCurrency(biz.currency, codSummary.totalRemitted)}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {(biz.deliveryCompanies || []).length > 0 && (
              <button
                type="button"
                onClick={() => openCodReceiveModal()}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Wallet className="w-4 h-4" />
                <span>Receive to Cash / Bank</span>
              </button>
            )}
          </div>
        </div>

        {/* 5 SUMMARY CARDS */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Total COD Invoices</div>
            <div className="text-base font-bold text-slate-900 font-mono-num mt-1">
              {formatCurrency(biz.currency, codSummary.totalInvoiceAmount)}
            </div>
            <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
              {codSummary.codInvoices.length} COD orders
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Service Charges Deducted</div>
            <div className="text-base font-bold text-rose-700 font-mono-num mt-1">
              {formatCurrency(biz.currency, codSummary.totalServiceCharges)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Courier fee deducted</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Collected From Customer</div>
            <div className="text-base font-bold text-emerald-700 font-mono-num mt-1">
              {formatCurrency(biz.currency, codSummary.totalCollectedFromCustomer)}
            </div>
            <div className="text-[10px] text-amber-700 font-mono-num mt-0.5">
              Pending: {formatCurrency(biz.currency, codSummary.totalCustomerBalance)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Payable (Inv - Svc)</div>
            <div className="text-base font-bold text-indigo-700 font-mono-num mt-1">
              {formatCurrency(biz.currency, codSummary.totalPayableAmount)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Expected from couriers</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Transferred To Cash/Bank</div>
            <div className="text-base font-bold text-emerald-700 font-mono-num mt-1">
              {formatCurrency(biz.currency, codSummary.totalRemitted)}
            </div>
            <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
              {codSummary.receipts.length} Payment In settlements
            </div>
          </div>
        </div>

        {/* PENDING ONLINE STORE COD ORDERS */}
        {(() => {
          const pendingOnlineCod = (biz.onlineOrders || []).filter(
            (o) =>
              o.status !== 'Cancelled' &&
              !o.convertedToSale &&
              (o.paymentMethod === 'cod' || !o.paymentMethod)
          );
          if (pendingOnlineCod.length === 0) return null;
          const pendingCodTotal = pendingOnlineCod.reduce((s, o) => s + (Number(o.total) || 0), 0);
          return (
            <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                  <Truck className="w-4 h-4 text-amber-700" />
                  <span>
                    Incoming Online Store COD Orders ({pendingOnlineCod.length} Pending Invoice)
                  </span>
                </div>
                <div className="text-xs font-bold font-mono-num text-amber-900">
                  Expected COD: {formatCurrency(biz.currency, pendingCodTotal)}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {pendingOnlineCod.slice(0, 6).map((ord) => (
                  <div
                    key={ord.id}
                    className="bg-white border border-amber-200 rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate font-mono-num">
                        Order #{ord.orderNo} · {ord.customerName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {ord.placedAt} · {ord.deliveryType === 'pickup' ? 'Pickup' : 'COD Delivery'}
                      </div>
                    </div>
                    <span className="font-bold font-mono-num text-amber-800 shrink-0">
                      {formatCurrency(biz.currency, ord.total)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-amber-900">
                Convert these orders in <strong>Online Store → Manage Orders</strong> to post their COD Sale Invoice into the courier COD ledger automatically.
              </div>
            </div>
          );
        })()}

        {/* COMPANY-WISE COD BREAKDOWN */}
        {codSummary.companyBreakdown.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-indigo-600" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Delivery Company-wise COD Account
                </h3>
              </div>
              {codCompanyFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCodCompanyFilter('all')}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Show All Companies
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {codSummary.companyBreakdown.map((item) => {
                const isSelected = codCompanyFilter === item.companyId;
                return (
                  <button
                    key={item.companyId}
                    type="button"
                    onClick={() =>
                      setCodCompanyFilter((cur) =>
                        cur === item.companyId ? 'all' : item.companyId
                      )
                    }
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-300'
                        : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {item.companyName}
                      </span>
                      <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                        {item.invoiceCount} inv
                      </span>
                    </div>
                    <div
                      className={`text-sm font-bold font-mono-num mt-1.5 ${
                        item.netBalanceDue > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      Due: {formatCurrency(biz.currency, item.netBalanceDue)}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono-num">
                      <span className="text-indigo-700">
                        Payable: {formatCurrency(biz.currency, item.totalPayableAmount)}
                      </span>
                      <span className="text-emerald-600">
                        In: {formatCurrency(biz.currency, item.remittedToAccounts)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* FILTER CARD */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex flex-wrap items-end gap-3 text-xs">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Search</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={codSearch}
                onChange={(e) => setCodSearch(e.target.value)}
                placeholder="Invoice #, Customer, Tracking ID..."
                className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Delivery Company
            </label>
            <select
              value={codCompanyFilter}
              onChange={(e) => setCodCompanyFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white min-w-[170px] cursor-pointer"
            >
              <option value="all">All Companies</option>
              {codSummary.companyBreakdown.map((c) => (
                <option key={c.companyId} value={c.companyId}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </div>

          {codViewTab === 'invoices' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status</label>
              <select
                value={codStatusFilter}
                onChange={(e) =>
                  setCodStatusFilter(
                    e.target.value as 'all' | 'confirmed' | 'delivered' | 'returned'
                  )
                }
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
              >
                <option value="all">All Status</option>
                <option value="confirmed">Confirmed</option>
                <option value="delivered">Delivered (Paid)</option>
                <option value="returned">Returned</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Date Range
            </label>
            <select
              value={codRange}
              onChange={(e) =>
                handleCodRangeChange(
                  e.target.value as 'all' | 'month' | '30d' | 'today' | 'custom'
                )
              }
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
            >
              <option value="all">All Time</option>
              <option value="month">This Month</option>
              <option value="30d">Last 30 Days</option>
              <option value="today">Today</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">From</label>
            <input
              type="date"
              value={codStartDate}
              onChange={(e) => {
                setCodStartDate(e.target.value);
                setCodRange('custom');
              }}
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">To</label>
            <input
              type="date"
              value={codEndDate}
              onChange={(e) => {
                setCodEndDate(e.target.value);
                setCodRange('custom');
              }}
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
            />
          </div>
        </div>

        {/* COD TABLE CARD WITH VIEW SWITCH */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              {codViewTab === 'invoices'
                ? `COD Invoices & Customer Collections (${filteredCodInvoices.length})`
                : `COD Account Ledger Statement (${filteredCodLedgerWithBalance.length})`}
            </h3>
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setCodViewTab('invoices')}
                className={`px-3 py-1 rounded-full font-semibold cursor-pointer border transition-colors ${
                  codViewTab === 'invoices'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                COD Invoices
              </button>
              <button
                type="button"
                onClick={() => setCodViewTab('ledger')}
                className={`px-3 py-1 rounded-full font-semibold cursor-pointer border transition-colors ${
                  codViewTab === 'ledger'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                COD Statement Ledger
              </button>
            </div>
          </div>

          {codViewTab === 'invoices' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                    <th className="py-2.5 px-4 text-left font-semibold">Invoice #</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Date</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Delivery Company</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Customer</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Tracking ID</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Status</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Service</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Invoice Amt</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Cust. Recv</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Payable (Inv-Svc)</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Remitted</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Due</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCodInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-16 text-center text-slate-400">
                        No COD sale invoices match your filters. Create a Sale Invoice with COD payment mode to track it here.
                      </td>
                    </tr>
                  ) : (
                    filteredCodInvoices.map((row) => {
                      const isReturned = row.status === 'returned';
                      return (
                        <tr
                          key={row.inv.id}
                          className={isReturned ? 'bg-rose-50/40' : 'hover:bg-slate-50'}
                        >
                          <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900 whitespace-nowrap">
                            #{row.inv.invNo}
                          </td>
                          <td className="py-2.5 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                            {formatDateSlash(row.inv.date)}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                            {row.companyName}
                          </td>
                          <td className="py-2.5 px-4 text-slate-800">{row.inv.partyName}</td>
                          <td className="py-2.5 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                            {row.inv.deliveryTrackingNo || '—'}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <select
                              value={row.status}
                              onChange={(e) =>
                                handleCodStatusChange(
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
                          <td className="py-2.5 px-4 text-right font-mono-num text-rose-700 whitespace-nowrap">
                            {formatCurrency(biz.currency, row.deliveryCharges)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                            {formatCurrency(biz.currency, row.invoiceAmount)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-emerald-700 whitespace-nowrap">
                            {formatCurrency(biz.currency, row.receivedFromCustomer)}
                          </td>
                          <td className={`py-2.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${isReturned ? 'text-rose-700' : 'text-indigo-700'}`}>
                            {isReturned
                              ? row.payableAmount < 0
                                ? `${formatCurrency(biz.currency, row.payableAmount)} (Ret. Fee)`
                                : formatCurrency(biz.currency, 0)
                              : formatCurrency(biz.currency, row.payableAmount)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 whitespace-nowrap">
                            {formatCurrency(biz.currency, row.courierPaid)}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                              row.courierBalance > 0 ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatCurrency(biz.currency, row.courierBalance)}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            {!isReturned && row.companyId !== '__direct__' && (
                              <button
                                type="button"
                                onClick={() =>
                                  openCodReceiveModal(
                                    row.companyId,
                                    row.inv.id,
                                    row.courierBalance
                                  )
                                }
                                className="px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
                              >
                                Receive
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                    <th className="py-2.5 px-4 text-left font-semibold">Date</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Ref #</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Type</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Courier Company</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Party / Account</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Details</th>
                    <th className="py-2.5 px-4 text-right font-semibold">COD In (+)</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Remitted (-)</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCodLedgerWithBalance.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-16 text-center text-slate-400">
                        No COD ledger entries found for selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredCodLedgerWithBalance.map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                          {formatDateSlash(ev.date)}
                        </td>
                        <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900 whitespace-nowrap">
                          {ev.refNo}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              ev.kind === 'remitted_to_account'
                                ? 'bg-emerald-50 text-emerald-700'
                                : ev.kind === 'cod_collected'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : ev.kind === 'cod_returned_fee'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {ev.kind === 'remitted_to_account'
                              ? 'To Cash/Bank'
                              : ev.kind === 'cod_collected'
                                ? 'Delivered COD'
                                : ev.kind === 'cod_returned_fee'
                                  ? 'Returned Fee Cut'
                                  : 'Confirmed COD'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                          {ev.companyName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                          {ev.partyOrAccount}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">{ev.note}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-indigo-700 whitespace-nowrap">
                          {ev.amountIn > 0 ? `+${formatCurrency(biz.currency, ev.amountIn)}` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-emerald-700 whitespace-nowrap">
                          {ev.amountOut > 0
                            ? `-${formatCurrency(biz.currency, ev.amountOut)}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(biz.currency, ev.runningBalance)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* RECEIVE COD TO CASH / BANK MODAL */}
        {codReceiveOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Receive COD Payment into Cash / Bank
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCodReceiveOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveCodReceive} className="p-5 space-y-3.5 text-xs">
                {codPayError && (
                  <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                    {codPayError}
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Delivery Company *
                  </label>
                  <select
                    value={codPayCompanyId}
                    onChange={(e) => {
                      const nextCid = e.target.value;
                      setCodPayCompanyId(nextCid);
                      setCodPayInvoiceId('');
                      const bucket = codSummary.companyBreakdown.find(
                        (b) => b.companyId === nextCid
                      );
                      if (bucket && bucket.netBalanceDue > 0) {
                        setCodPayAmount(String(Number(bucket.netBalanceDue.toFixed(2))));
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {(biz.deliveryCompanies || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName}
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
                      value={codPayAmount}
                      onChange={(e) => {
                        setCodPayError('');
                        setCodPayAmount(e.target.value);
                      }}
                      className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Date</label>
                    <input
                      type="date"
                      value={codPayDate}
                      onChange={(e) => setCodPayDate(e.target.value)}
                      className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Deposit In Account *
                    </label>
                    <select
                      value={codPayMode}
                      onChange={(e) => setCodPayMode(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Cash">Cash in Hand</option>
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
                    <label className="block font-semibold text-slate-700 mb-1">Reference</label>
                    <input
                      type="text"
                      value={codPayRef}
                      onChange={(e) => setCodPayRef(e.target.value)}
                      placeholder="Slip / Transfer Ref"
                      className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Note</label>
                  <input
                    type="text"
                    value={codPayNote}
                    onChange={(e) => setCodPayNote(e.target.value)}
                    placeholder="Recovery note..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCodReceiveOpen(false)}
                    className="px-4 py-2 font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                  >
                    Save Payment In
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* =========================================================
     RENDER SECTION: 3. PETTY CASH
     ========================================================= */
  if (section === 'petty_cash') {
    return (
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row gap-4 items-stretch min-h-[560px]">
          {/* LEFT PANEL: MY WALLETS */}
          <div className="w-full lg:w-80 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden shrink-0">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">My Wallets</h3>
                <button
                  type="button"
                  onClick={() => openWalletModal()}
                  className="px-3 py-1.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Wallet
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={walletSearch}
                  onChange={(e) => setWalletSearch(e.target.value)}
                  placeholder="Search wallets..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Wallet Name</span>
              <span>Balance</span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredWallets.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No petty cash wallets yet. Click <strong>+ Add Wallet</strong> to create one.
                </div>
              ) : (
                filteredWallets.map((wl) => {
                  const isActive = activeWallet?.id === wl.id;
                  return (
                    <div
                      key={wl.id}
                      onClick={() => {
                        setSelectedWalletId(wl.id);
                        setWalletMenuId('');
                      }}
                      className={`relative px-4 py-3 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                        isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Wallet className="w-4 h-4 text-indigo-500 shrink-0" />
                        <span className="font-semibold text-slate-900 truncate uppercase">
                          {wl.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono-num font-bold text-slate-900">
                          {wl.balance < 0
                            ? `-${formatCurrency(biz.currency, Math.abs(wl.balance))}`
                            : formatCurrency(biz.currency, wl.balance)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteWalletId('');
                            setWalletMenuId((prev) => (prev === wl.id ? '' : wl.id));
                          }}
                          className="p-1 rounded hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {walletMenuId === wl.id && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-3 top-10 z-30 w-40 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => openWalletModal(wl)}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-indigo-600" /> Edit Wallet
                          </button>
                          {confirmDeleteWalletId === wl.id ? (
                            <div className="px-3 py-2 bg-rose-50 flex items-center justify-between gap-1">
                              <span className="text-[11px] font-semibold text-rose-700">Delete?</span>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteWallet(wl.id)}
                                  className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteWalletId('')}
                                  className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteWalletId(wl.id)}
                              className="w-full px-3 py-2 text-left hover:bg-rose-50 flex items-center gap-2 text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT PANEL: SELECTED WALLET + TRANSACTIONS */}
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 uppercase">
                    {activeWallet?.name || 'No Wallet Selected'}
                  </h3>
                  <div className="text-xs text-slate-500 mt-1">
                    Owner/Handler:{' '}
                    <span className="font-semibold text-slate-800">
                      {activeWallet?.ownerName || activeWallet?.projectName || 'Not specified'}
                    </span>
                  </div>
                </div>

                {activeWallet && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setPettyMenuOpen((v) => !v)}
                      className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-2 cursor-pointer shadow-xs"
                    >
                      <span>New Transaction</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>

                    {pettyMenuOpen && (
                      <div className="absolute right-0 mt-2 w-52 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-30 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setPettyMenuOpen(false);
                            setPettyTxModalMode('deposit');
                            setPtxAmount('');
                            setPtxDate(todayStr());
                            setPtxAccountSource('Cash');
                            setPtxDesc('');
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 text-slate-800 flex items-center gap-2 cursor-pointer"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" /> Deposit Money
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPettyMenuOpen(false);
                            setPettyTxModalMode('expense');
                            setPtxAmount('');
                            setPtxDate(todayStr());
                            setPtxHead('');
                            setPtxDesc('');
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 text-slate-800 flex items-center gap-2 cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" /> Record Expense
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPettyMenuOpen(false);
                            setPettyTxModalMode('transfer');
                            setPtxAmount('');
                            setPtxDate(todayStr());
                            setPtxAccountSource('Cash');
                            setPtxDesc('');
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 text-slate-800 flex items-center gap-2 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-blue-600" /> Transfer to Cash/Bank
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPettyMenuOpen(false);
                            setPettyTxModalMode('adjust');
                            setPtxAmount('');
                            setPtxDate(todayStr());
                            setPtxAdjustDir('increase');
                            setPtxDesc('');
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 text-slate-800 flex items-center gap-2 cursor-pointer"
                        >
                          <Calculator className="w-3.5 h-3.5 text-indigo-600" /> Adjust Balance
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {activeWallet && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wide flex items-center justify-between gap-1">
                      <span>Total Received</span>
                      {activeWalletSummary.isDateFiltered && (
                        <span className="text-[10px] font-medium lowercase">(filtered)</span>
                      )}
                    </div>
                    <div className="text-base font-bold font-mono-num text-emerald-700 mt-0.5">
                      {formatCurrency(biz.currency, activeWalletSummary.totalReceived)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/50 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-rose-700 uppercase tracking-wide flex items-center justify-between gap-1">
                      <span>Used</span>
                      {activeWalletSummary.isDateFiltered && (
                        <span className="text-[10px] font-medium lowercase">(filtered)</span>
                      )}
                    </div>
                    <div className="text-base font-bold font-mono-num text-rose-600 mt-0.5">
                      {formatCurrency(biz.currency, activeWalletSummary.totalUsed)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                      Balance
                    </div>
                    <div
                      className={`text-base font-bold font-mono-num mt-0.5 ${
                        activeWalletSummary.balance < 0 ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {activeWalletSummary.balance < 0
                        ? `-${formatCurrency(biz.currency, Math.abs(activeWalletSummary.balance))}`
                        : formatCurrency(biz.currency, activeWalletSummary.balance)}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex-1 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-sm font-bold text-slate-900">Transactions</h4>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-[11px] font-semibold text-slate-500">From:</span>
                    <input
                      type="date"
                      value={pettyStartDate}
                      onChange={(e) => setPettyStartDate(e.target.value)}
                      className="px-2 py-1 text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                    />
                    <span className="text-[11px] font-semibold text-slate-500">To:</span>
                    <input
                      type="date"
                      value={pettyEndDate}
                      onChange={(e) => setPettyEndDate(e.target.value)}
                      className="px-2 py-1 text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const t = todayStr();
                        setPettyStartDate(t);
                        setPettyEndDate(t);
                      }}
                      className="px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      Today
                    </button>
                    {(pettyStartDate || pettyEndDate) && (
                      <button
                        type="button"
                        onClick={() => {
                          setPettyStartDate('');
                          setPettyEndDate('');
                        }}
                        className="px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="relative w-52">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pettyTxSearch}
                      onChange={(e) => setPettyTxSearch(e.target.value)}
                      placeholder="Search transactions..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 text-left font-semibold">Date</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Type</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Description</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Party/Head</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Amount</th>
                      <th className="py-2.5 px-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeWalletTxs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-16 text-center text-slate-400">
                          No transactions in this petty cash wallet yet.
                        </td>
                      </tr>
                    ) : (
                      activeWalletTxs.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono-num text-slate-600">
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-slate-400" />
                              {formatDateSlash(tx.date)}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                                tx.type === 'Expense'
                                  ? 'bg-red-600 text-white'
                                  : tx.type === 'deposit'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}
                            >
                              {tx.type === 'Expense' ? (
                                <ArrowUpRight className="w-3 h-3" />
                              ) : (
                                <ArrowDownLeft className="w-3 h-3" />
                              )}
                              {tx.type}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-800">{tx.description}</td>
                          <td className="py-3 px-4 text-slate-700 uppercase">{tx.head}</td>
                          <td
                            className={`py-3 px-4 text-right font-mono-num font-bold ${
                              tx.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {tx.amount >= 0 ? '↙ + ' : '↗ - '}
                            {formatCurrency(biz.currency, Math.abs(tx.amount))}
                          </td>
                          <td className="py-3 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeletePettyTx(tx)}
                              title="Delete Transaction"
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* CREATE / EDIT WALLET MODAL (matching image_34d27c1e.png) */}
        {walletModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveWallet}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingWallet ? 'Edit Wallet' : 'Create Wallet'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Fields marked with * are required
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWalletModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 text-xs">
                <div className="p-4 border border-slate-200 rounded-xl space-y-3.5">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1.5">
                      Wallet Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={wlName}
                      onChange={(e) => setWlName(e.target.value)}
                      placeholder="e.g. Office Expenses Wallet"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-800 mb-1.5">
                        Opening Balance
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={wlBalance}
                        onChange={(e) => setWlBalance(e.target.value)}
                        className="w-full px-3 py-2.5 border border-slate-200 rounded-xl font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-800 mb-1.5">As Of Date</label>
                      <input
                        type="date"
                        value={wlAsOf}
                        onChange={(e) => setWlAsOf(e.target.value)}
                        className="w-full px-3 py-2.5 border border-slate-200 rounded-xl font-mono-num"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1.5">
                      Project Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={wlProject}
                      onChange={(e) => setWlProject(e.target.value)}
                      placeholder="e.g. Site A Construction"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Link this wallet to a specific project.
                    </p>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1.5">Notes (Optional)</label>
                    <input
                      type="text"
                      value={wlNotes}
                      onChange={(e) => setWlNotes(e.target.value)}
                      placeholder="Add any notes about this account"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setWalletModalOpen(false)}
                  className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  {editingWallet ? 'Save Wallet' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* PETTY CASH TRANSACTION MODAL */}
        {pettyTxModalMode && activeWallet && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSavePettyTx}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {pettyTxModalMode === 'deposit'
                    ? 'Deposit to Petty Cash'
                    : pettyTxModalMode === 'expense'
                      ? 'Record Petty Cash Expense'
                      : pettyTxModalMode === 'transfer'
                        ? 'Transfer from Petty Cash'
                        : 'Adjust Wallet Balance'}
                </h3>
                <button
                  type="button"
                  onClick={() => setPettyTxModalMode(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3.5 text-xs">
                <div className="px-3 py-2 bg-indigo-50 rounded-lg font-semibold text-indigo-900">
                  Wallet: {activeWallet.name}
                </div>

                {pettyTxModalMode === 'adjust' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPtxAdjustDir('increase')}
                      className={`py-2 rounded-lg border font-semibold cursor-pointer ${
                        ptxAdjustDir === 'increase'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      + Increase
                    </button>
                    <button
                      type="button"
                      onClick={() => setPtxAdjustDir('decrease')}
                      className={`py-2 rounded-lg border font-semibold cursor-pointer ${
                        ptxAdjustDir === 'decrease'
                          ? 'bg-rose-50 border-rose-500 text-rose-700'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      - Decrease
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Amount *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      autoFocus
                      value={ptxAmount}
                      onChange={(e) => setPtxAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Date</label>
                    <input
                      type="date"
                      value={ptxDate}
                      onChange={(e) => setPtxDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                </div>

                {(pettyTxModalMode === 'deposit' || pettyTxModalMode === 'transfer') && (
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      {pettyTxModalMode === 'deposit' ? 'From Account' : 'To Account'}
                    </label>
                    <select
                      value={ptxAccountSource}
                      onChange={(e) => setPtxAccountSource(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Cash">Cash</option>
                      {biz.banks.map((bk) => (
                        <option key={bk.id} value={bk.name}>
                          {bk.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {pettyTxModalMode === 'expense' && (
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Expense Category / Head *
                    </label>
                    <input
                      type="text"
                      required
                      value={ptxHead}
                      onChange={(e) => setPtxHead(e.target.value)}
                      placeholder="e.g. FOOD EXP, RAKSHA KARAYA"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Description</label>
                  <input
                    type="text"
                    value={ptxDesc}
                    onChange={(e) => setPtxDesc(e.target.value)}
                    placeholder="Details..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPettyTxModalMode(null)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-bold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
                >
                  Save Transaction
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  /* =========================================================
     RENDER SECTION: 4. CHEQUE DETAILS
     ========================================================= */
  if (section === 'cheque') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-5 h-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">Cheque Details</h2>
          </div>
          <button
            type="button"
            onClick={() => setChequeModalOpen(true)}
            className="px-3.5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Cheque
          </button>
        </div>

        {/* FILTER ROW */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="relative w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={chequeSearch}
              onChange={(e) => setChequeSearch(e.target.value)}
              placeholder="Search by name, cheque no..."
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>

          <Filter className="w-4 h-4 text-slate-400" />

          <select
            value={chequeTypeFilter}
            onChange={(e) => setChequeTypeFilter(e.target.value as 'all' | 'Received' | 'Paid')}
            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs cursor-pointer"
          >
            <option value="all">All Types</option>
            <option value="Received">Received</option>
            <option value="Paid">Paid</option>
          </select>

          <select
            value={chequeStatusFilter}
            onChange={(e) =>
              setChequeStatusFilter(e.target.value as 'all' | 'Pending' | 'Cleared' | 'Bounced')
            }
            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs cursor-pointer"
          >
            <option value="all">All Status</option>
            <option value="Pending">Pending</option>
            <option value="Cleared">Cleared</option>
            <option value="Bounced">Bounced</option>
          </select>
        </div>

        {/* TRANSACTIONS CARD */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden min-h-[380px] flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Transactions</h3>
          </div>

          {allCheques.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-20 text-slate-400">
              <FileText className="w-10 h-10 mb-3 text-slate-300" />
              <div className="text-xs font-medium text-slate-500">No cheque transactions found</div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-semibold">Date</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Type</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Party Name</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Cheque No.</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Bank</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Status</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Amount</th>
                    <th className="py-2.5 px-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allCheques.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono-num text-slate-600">
                        {formatDateSlash(c.date)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                            c.type === 'Received'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {c.type}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 uppercase">{c.partyName}</td>
                      <td className="py-3 px-4 font-mono-num text-slate-700">{c.chequeNo}</td>
                      <td className="py-3 px-4 text-slate-600">{c.bankName || '-'}</td>
                      <td className="py-3 px-4">
                        {c.manual ? (
                          <select
                            value={c.status}
                            onChange={(e) => {
                              const nextStatus = e.target.value as 'Pending' | 'Cleared' | 'Bounced';
                              onUpdateBiz((b) => ({
                                ...b,
                                cheques: (b.cheques || []).map((x) =>
                                  x.id === c.id ? { ...x, status: nextStatus } : x
                                ),
                              }));
                            }}
                            className="px-2 py-1 border border-slate-200 rounded bg-white text-[11px] font-semibold cursor-pointer"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Cleared">Cleared</option>
                            <option value="Bounced">Bounced</option>
                          </select>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                            {c.status}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                        {formatCurrency(biz.currency, c.amount)}
                      </td>
                      <td className="py-3 px-2 text-center">
                        {c.manual && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateBiz((b) => ({
                                ...b,
                                cheques: (b.cheques || []).filter((x) => x.id !== c.id),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ADD CHEQUE MODAL */}
        {chequeModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveCheque}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Add Cheque Entry</h3>
                <button
                  type="button"
                  onClick={() => setChequeModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Type</label>
                    <select
                      value={chqType}
                      onChange={(e) => setChqType(e.target.value as 'Received' | 'Paid')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Received">Received</option>
                      <option value="Paid">Paid</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Status</label>
                    <select
                      value={chqStatus}
                      onChange={(e) =>
                        setChqStatus(e.target.value as 'Pending' | 'Cleared' | 'Bounced')
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Cleared">Cleared</option>
                      <option value="Bounced">Bounced</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Party Name *</label>
                  <input
                    type="text"
                    required
                    value={chqParty}
                    onChange={(e) => setChqParty(e.target.value)}
                    placeholder="Customer / Supplier name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Cheque No.</label>
                    <input
                      type="text"
                      value={chqNo}
                      onChange={(e) => setChqNo(e.target.value)}
                      placeholder="Cheque #"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Bank Name</label>
                    <input
                      type="text"
                      value={chqBank}
                      onChange={(e) => setChqBank(e.target.value)}
                      placeholder="Bank name"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Date</label>
                    <input
                      type="date"
                      value={chqDate}
                      onChange={(e) => setChqDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Amount *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={chqAmount}
                      onChange={(e) => setChqAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                </div>
              </div>
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setChequeModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-bold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
                >
                  Save Cheque
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  /* =========================================================
     RENDER SECTION: 5. LOAN ACCOUNT
     ========================================================= */
  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row gap-4 items-stretch min-h-[560px]">
        {/* LEFT PANEL: LOAN ACCOUNTS LIST */}
        <div className="w-full lg:w-80 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden shrink-0">
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Loan Accounts</h3>
              <button
                type="button"
                onClick={() => openAddLoanModal()}
                className="px-3 py-1.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Loan Account
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={loanSearch}
                onChange={(e) => setLoanSearch(e.target.value)}
                placeholder="Search by Account/Amount"
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Party Name</span>
            <span>Amount</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredLoans.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No loan accounts yet. Click <strong>+ Add Loan Account</strong> to create one.
              </div>
            ) : (
              filteredLoans.map((ln) => {
                const isActive = activeLoan?.id === ln.id;
                return (
                  <div
                    key={ln.id}
                    onClick={() => {
                      setSelectedLoanId(ln.id);
                      setLoanMenuId('');
                    }}
                    className={`relative px-4 py-3 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                      isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CreditCard className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="font-bold text-slate-900 truncate uppercase">
                        {ln.partyName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono-num font-semibold text-slate-900">
                        {formatCurrency(biz.currency, ln.balance)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteLoanId('');
                          setLoanMenuId((prev) => (prev === ln.id ? '' : ln.id));
                        }}
                        className="p-1 rounded hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {loanMenuId === ln.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-3 top-10 z-30 w-40 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => openAddLoanModal(ln)}
                          className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-indigo-600" /> Edit Loan
                        </button>
                        {confirmDeleteLoanId === ln.id ? (
                          <div className="px-3 py-2 bg-rose-50 flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-rose-700">Delete?</span>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteLoanAccount(ln.id)}
                                className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLoanId('')}
                                className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLoanId(ln.id)}
                            className="w-full px-3 py-2 text-left hover:bg-rose-50 flex items-center gap-2 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANEL: LOAN DETAILS + TRANSACTIONS */}
        <div className="flex-1 flex flex-col gap-4 min-w-0">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900 uppercase">
                {activeLoan?.partyName || 'Select a Loan Account'}
              </h3>

              {activeLoan && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setLoanActionMenuOpen((v) => !v)}
                    className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 flex items-center gap-2 cursor-pointer shadow-2xs"
                  >
                    <span>Make Payment</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {loanActionMenuOpen && (
                    <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-30 text-xs">
                      <button
                        type="button"
                        onClick={() => openLoanTxModal('Make Payment')}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                      >
                        Make Payment
                      </button>
                      <button
                        type="button"
                        onClick={() => openLoanTxModal('Take more loan')}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                      >
                        Take more loan
                      </button>
                      <button
                        type="button"
                        onClick={() => openLoanTxModal('Charges on Loan')}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                      >
                        Charges on Loan
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-slate-50/70 border border-slate-100 rounded-xl space-y-3">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Landmark className="w-4 h-4 text-indigo-600" />
                  <span>Lender Information</span>
                </div>
                <div>
                  <div className="text-slate-500">Lending Bank / Agency</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {activeLoan?.lenderBank || 'Not specified'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Account Number</div>
                  <div className="font-bold text-slate-900 mt-0.5 font-mono-num">
                    {activeLoan?.accountNumber || 'Not specified'}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50/70 border border-slate-100 rounded-xl space-y-3">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Wallet className="w-4 h-4 text-indigo-600" />
                  <span>Balance &amp; Interest</span>
                </div>
                <div>
                  <div className="text-slate-500">Balance Amount</div>
                  <div className="text-sm font-bold text-red-600 font-mono-num mt-0.5">
                    {activeLoan ? formatCurrency(biz.currency, activeLoan.balance) : 'PKR 0.00'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">% Interest Rate</div>
                  <div className="font-bold text-slate-900 mt-0.5 font-mono-num">
                    {activeLoan?.interestRate ? `${activeLoan.interestRate}%` : 'Not specified'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-slate-500" />
                <h4 className="text-sm font-bold text-slate-900">Transactions</h4>
              </div>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={loanTxSearch}
                  onChange={(e) => setLoanTxSearch(e.target.value)}
                  placeholder="Search transactions..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-semibold">Type</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Date</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Principal</th>
                    <th className="py-2.5 px-4 text-left font-semibold">
                      Interest &amp; Other Charges
                    </th>
                    <th className="py-2.5 px-4 text-right font-semibold">Total Amount</th>
                    <th className="py-2.5 px-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeLoanTxs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-16 text-center text-slate-400">
                        No loan transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    activeLoanTxs.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${
                              tx.type === 'Opening Loan'
                                ? 'bg-purple-50 text-purple-700'
                                : tx.type === 'Take more loan'
                                  ? 'bg-blue-50 text-blue-700'
                                  : tx.type === 'Make Payment'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {tx.type}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono-num text-slate-700">
                          {formatDateSlash(tx.date)}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-slate-800">
                          {formatCurrency(biz.currency, tx.principal)}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-slate-600">
                          {formatCurrency(biz.currency, tx.interestAndCharges)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                          {formatCurrency(biz.currency, tx.totalAmount)}
                        </td>
                        <td className="py-3 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteLoanTx(tx)}
                            title="Delete Transaction"
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* ADD / EDIT LOAN ACCOUNT MODAL (matching image_e40aae44.png) */}
      {loanModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLoanAccount}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingLoan ? 'Edit Loan Account' : 'Add Loan Account'}
              </h3>
              <button
                type="button"
                onClick={() => setLoanModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="relative">
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Party Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={lnPartyName}
                      onFocus={() => setLnPartyDropOpen(true)}
                      onChange={(e) => {
                        setLnPartyName(e.target.value);
                        setLnPartyId('');
                        setLnPartyDropOpen(true);
                      }}
                      placeholder="Select Party..."
                      className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  {lnPartyDropOpen && biz.parties.length > 0 && (
                    <div className="absolute left-0 right-0 mt-1 max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg z-20 divide-y divide-slate-100">
                      {biz.parties
                        .filter(
                          (p) =>
                            !lnPartyName.trim() ||
                            p.name.toLowerCase().includes(lnPartyName.toLowerCase())
                        )
                        .map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setLnPartyId(p.id);
                              setLnPartyName(p.name);
                              setLnPartyDropOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-indigo-50 font-semibold text-slate-800 uppercase cursor-pointer"
                          >
                            {p.name}
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Lender Bank</label>
                  <input
                    type="text"
                    value={lnLenderBank}
                    onChange={(e) => setLnLenderBank(e.target.value)}
                    placeholder="Lender Bank"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Account Number</label>
                  <input
                    type="text"
                    value={lnAccNum}
                    onChange={(e) => setLnAccNum(e.target.value)}
                    placeholder="Account Number"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-num"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Description</label>
                  <input
                    type="text"
                    value={lnDesc}
                    onChange={(e) => setLnDesc(e.target.value)}
                    placeholder="Description"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Current Balance <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={lnBalance}
                    onChange={(e) => setLnBalance(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Balance as of</label>
                  <input
                    type="date"
                    value={lnAsOf}
                    onChange={(e) => setLnAsOf(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Loan received In
                  </label>
                  <select
                    value={lnReceivedIn}
                    onChange={(e) => setLnReceivedIn(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white cursor-pointer"
                  >
                    <option value="Cash">Cash</option>
                    {biz.banks.map((bk) => (
                      <option key={bk.id} value={bk.name}>
                        {bk.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-slate-900">Update Bank/Cash Account</div>
                  <div className="text-[11px] text-slate-500">
                    When off, no transactions will reflect in bank/cash
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLnUpdateBankCash((v) => !v)}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                    lnUpdateBankCash ? 'bg-[var(--app-primary)]' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`w-5 h-5 bg-white rounded-full shadow absolute top-0.5 transition-transform ${
                      lnUpdateBankCash ? 'left-5.5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Interest Rate % per annum
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={lnInterestRate}
                    onChange={(e) => setLnInterestRate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Term Duration (in Months)
                  </label>
                  <input
                    type="number"
                    value={lnTermMonths}
                    onChange={(e) => setLnTermMonths(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Processing Fee</label>
                  <input
                    type="number"
                    step="0.01"
                    value={lnProcessingFee}
                    onChange={(e) => setLnProcessingFee(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Processing Fee Paid from
                  </label>
                  <select
                    value={lnFeePaidFrom}
                    onChange={(e) => setLnFeePaidFrom(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white cursor-pointer"
                  >
                    <option value="Cash">Cash</option>
                    {biz.banks.map((bk) => (
                      <option key={bk.id} value={bk.name}>
                        {bk.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="submit"
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                SAVE
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LOAN ACTION MODAL: MAKE PAYMENT / TAKE MORE LOAN / CHARGES ON LOAN (matching image_a3559aaa.png) */}
      {loanTxModalType && activeLoan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLoanTransaction}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{loanTxModalType}</h3>
              <button
                type="button"
                onClick={() => setLoanTxModalType(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-3.5 text-xs">
              {loanTxModalType !== 'Charges on Loan' && (
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Principal Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    autoFocus
                    value={ltxPrincipal}
                    onChange={(e) => setLtxPrincipal(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-indigo-400 rounded-xl font-mono-num focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-800 mb-1.5">
                  {loanTxModalType === 'Charges on Loan'
                    ? 'Charges / Interest Amount'
                    : 'Interest Amount'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={ltxInterest}
                  onChange={(e) => setLtxInterest(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl font-mono-num"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1.5">Total Amount</label>
                <input
                  type="text"
                  readOnly
                  value={((Number(ltxPrincipal) || 0) + (Number(ltxInterest) || 0)).toFixed(2)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-slate-50 font-mono-num font-bold text-slate-800"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1.5">Date</label>
                <input
                  type="date"
                  value={ltxDate}
                  onChange={(e) => setLtxDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl font-mono-num"
                />
              </div>

              {loanTxModalType !== 'Charges on Loan' && (
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    {loanTxModalType === 'Make Payment' ? 'Paid From' : 'Received In'}
                  </label>
                  <select
                    value={ltxAccountMethod}
                    onChange={(e) => setLtxAccountMethod(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl bg-white cursor-pointer"
                  >
                    <option value="Cash">Cash</option>
                    {biz.banks.map((bk) => (
                      <option key={bk.id} value={bk.name}>
                        {bk.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-800 mb-1.5">Notes (Optional)</label>
                <input
                  type="text"
                  value={ltxNote}
                  onChange={(e) => setLtxNote(e.target.value)}
                  placeholder="Optional note"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setLoanTxModalType(null)}
                className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-rose-500 hover:bg-rose-600 text-white rounded-xl text-xs font-bold cursor-pointer"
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
