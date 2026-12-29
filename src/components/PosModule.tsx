import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Banknote,
  Camera,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Lock,
  Minus,
  Package,
  Plus,
  Printer,
  Search,
  Settings,
  Star,
  Trash2,
  Unlock,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  BusinessUnitTag,
  InvoiceLine,
  InvoiceRecord,
  ItemRecord,
  PaymentSplit,
  PosShiftRecord,
  SalesDocumentRecord,
} from '../types';
import {
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  getNextFormattedInvoiceNo,
  nowTimeStr,
  todayStr,
  uid,
} from '../data/store';
import { PartyFormModal } from './PartyFormModal';
import { CameraBarcodeScannerModal } from './CameraBarcodeScannerModal';
import { QuickItemSetupModal } from './QuickItemSetupModal';
import { getBizAppSettings } from './SettingsModule';

interface PosModuleProps {
  biz: BusinessProfile;
  allowedBusinessUnits?: BusinessUnitTag[] | null;
  onSaveInvoice: (inv: InvoiceRecord) => void;
  onSaveQuotation?: (doc: SalesDocumentRecord) => void;
  onPrintInvoice?: (inv: InvoiceRecord, docTitle?: string, autoPrint?: boolean) => void;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onNewProductUploaded?: (item: ItemRecord, notifyFollowers: boolean) => void;
  onClose: () => void;
}

interface PosCartLine extends InvoiceLine {
  key: string;
}

type BillTaxOption = 'None' | 'GST@17%' | 'Exempt';

interface PosTab {
  tabId: string;
  label: string;
  invNo: string;
  date: string;
  firmId: string;
  firmName: string;
  partyId: string;
  partyQuery: string;
  phone: string;
  billingAddress: string;
  payMode: 'cash' | 'credit';
  salesperson: string;
  remarks: string;
  billTaxType: BillTaxOption;
  billTaxRate: number;
  billDiscPct: number;
  billDiscAmt: number;
  roundOff: boolean;
  cart: PosCartLine[];
}

function nextPosInvNo(biz: BusinessProfile, offset = 0): string {
  return getNextFormattedInvoiceNo(biz, 'sale', offset);
}

function makePosTab(biz: BusinessProfile, index: number): PosTab {
  const defaultRate = Number(biz.taxRate) || 0;
  const defaultFirm = getDefaultFirm(biz);
  return {
    tabId: uid(),
    label: `POS ${index}`,
    invNo: nextPosInvNo(biz, Math.max(0, index - 1)),
    date: todayStr(),
    firmId: defaultFirm.id,
    firmName: defaultFirm.name,
    partyId: '',
    partyQuery: '',
    phone: '',
    billingAddress: '',
    payMode: 'cash',
    salesperson:
      biz.activePosShift?.status === 'open' ? biz.activePosShift.salespersonName : '',
    remarks: '',
    billTaxType: defaultRate === 17 ? 'GST@17%' : 'None',
    billTaxRate: defaultRate,
    billDiscPct: 0,
    billDiscAmt: 0,
    roundOff: false,
    cart: [],
  };
}

interface PosOperatorOption {
  id: string;
  name: string;
  userId: string;
  phone: string;
  password: string;
  source: 'staff' | 'user';
  roleLabel: string;
}

export const PosModule: React.FC<PosModuleProps> = ({
  biz,
  allowedBusinessUnits = null,
  onSaveInvoice,
  onSaveQuotation,
  onPrintInvoice,
  onUpdateBiz,
  onNewProductUploaded,
  onClose,
}) => {
  const isProductSaleAllowed =
    !allowedBusinessUnits ||
    allowedBusinessUnits.length === 0 ||
    allowedBusinessUnits.includes('Product Sale');
  const [tabs, setTabs] = useState<PosTab[]>(() => [makePosTab(biz, 1)]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].tabId);

  if (!isProductSaleAllowed) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">
            Product Sale POS Disabled
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Aapke user role me general <strong>Product Sale</strong> business unit off hai. Sirf allowed Business Units (jaise Travel Agency) use ki ja sakti hain.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Allowed Modules</span>
          </button>
        </div>
      </div>
    );
  }

  // Left category sidebar state
  const [showSubCategories, setShowSubCategories] = useState(false);
  const [catQuery, setCatQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all'); // 'all' | 'favourites' | categoryId
  const catListRef = useRef<HTMLDivElement | null>(null);

  // Item grid search & cart selection
  const [itemSearch, setItemSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const scanBufferRef = useRef<{ chars: string; lastTime: number }>({ chars: '', lastTime: 0 });
  const [selectedCartKey, setSelectedCartKey] = useState<string>('');
  const [partyDropdownOpen, setPartyDropdownOpen] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [pendingPartyId, setPendingPartyId] = useState('');
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [quickItemModalCode, setQuickItemModalCode] = useState<string | null>(null);
  const [mobileHeaderExpanded, setMobileHeaderExpanded] = useState(false);

  // Notices & POS Action Modals
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err'; missingCode?: string } | null>(null);

  const [qtyModal, setQtyModal] = useState<{
    lineKey: string;
    itemName: string;
    primaryUnit: string;
    secUnit: string;
    convRate: number;
    primaryQty: string;
    secQty: string;
  } | null>(null);

  const [rateModal, setRateModal] = useState<{
    lineKey: string;
    itemName: string;
    price: string;
  } | null>(null);

  const [itemDiscModal, setItemDiscModal] = useState<{
    lineKey: string;
    itemName: string;
    itemValue: number;
    discPct: string;
    discAmt: string;
  } | null>(null);

  const [billTaxModalOpen, setBillTaxModalOpen] = useState(false);
  const [billTaxSelection, setBillTaxSelection] = useState<BillTaxOption>('None');

  const [billDiscModalOpen, setBillDiscModalOpen] = useState(false);
  const [billDiscPctInput, setBillDiscPctInput] = useState('0');
  const [billDiscAmtInput, setBillDiscAmtInput] = useState('0');

  const [salespersonPopoverOpen, setSalespersonPopoverOpen] = useState(false);

  const [remarksModalOpen, setRemarksModalOpen] = useState(false);
  const [remarksDraft, setRemarksDraft] = useState('');

  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditPaidInput, setCreditPaidInput] = useState('0');
  const [creditNoteInput, setCreditNoteInput] = useState('');

  const [settleOpen, setSettleOpen] = useState(false);
  const [settleSplits, setSettleSplits] = useState<PaymentSplit[]>([]);
  const [thermalWidth, setThermalWidth] = useState<'80mm' | '58mm'>('80mm');
  const [autoShowReceipt, setAutoShowReceipt] = useState(true);

  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffFormOpen, setStaffFormOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffUserId, setNewStaffUserId] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');

  const [shiftAuthModal, setShiftAuthModal] = useState<PosOperatorOption | null>(null);
  const [shiftPasswordInput, setShiftPasswordInput] = useState('');
  const [shiftPasswordShow, setShiftPasswordShow] = useState(false);
  const [shiftPasswordError, setShiftPasswordError] = useState('');

  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [receiptInv, setReceiptInv] = useState<InvoiceRecord | null>(null);
  const posThermalMeasureRef = useRef<HTMLDivElement | null>(null);
  const [posThermalHeightMm, setPosThermalHeightMm] = useState<number>(110);

  useLayoutEffect(() => {
    if (!receiptInv) return;
    const el = posThermalMeasureRef.current;
    if (!el) return;
    const px = el.scrollHeight || el.offsetHeight || 280;
    setPosThermalHeightMm(Math.max(55, Math.ceil((px * 25.4) / 96) + 6));
  }, [receiptInv, thermalWidth]);

  const activeShift =
    biz.activePosShift && biz.activePosShift.status === 'open' ? biz.activePosShift : null;

  const posOperators = useMemo<PosOperatorOption[]>(() => {
    const list: PosOperatorOption[] = biz.employees.map((emp) => ({
      id: emp.id,
      name: emp.name,
      userId: emp.userId || emp.name.toLowerCase().replace(/[^a-z0-9]+/g, ''),
      phone: emp.phone || '',
      password: emp.password || '',
      source: 'staff',
      roleLabel: emp.role || 'Salesperson',
    }));
    for (const u of biz.syncedUsers || []) {
      if (!u.active) continue;
      const alreadyExists = list.some(
        (x) =>
          (u.userId && x.userId.toLowerCase() === u.userId.toLowerCase()) ||
          x.name.toLowerCase() === u.name.toLowerCase()
      );
      if (!alreadyExists) {
        list.push({
          id: u.id,
          name: u.name,
          userId: u.userId,
          phone: u.phone || '',
          password: u.password || '',
          source: 'user',
          roleLabel: u.roleName || 'User ID',
        });
      }
    }
    return list;
  }, [biz.employees, biz.syncedUsers]);

  const activeTab = tabs.find((t) => t.tabId === activeTabId) || tabs[0];

  const updateTab = (updater: (t: PosTab) => PosTab) => {
    setTabs((prev) => prev.map((t) => (t.tabId === activeTab.tabId ? updater(t) : t)));
  };

  useEffect(() => {
    if (!pendingPartyId) return;
    const found = biz.parties.find((p) => p.id === pendingPartyId);
    if (!found) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.tabId === activeTab.tabId
          ? {
              ...t,
              partyId: found.id,
              partyQuery: found.name,
              phone: found.phone || '',
              billingAddress: found.billingAddress || '',
            }
          : t
      )
    );
    setPendingPartyId('');
  }, [pendingPartyId, biz.parties, activeTab.tabId]);

  const showToast = (msg: string, tone: 'ok' | 'err' = 'ok', missingCode?: string) => {
    setToast({ msg, tone, missingCode });
    setTimeout(() => setToast(null), missingCode ? 5000 : 2600);
  };

  const firms = useMemo(() => getBizFirms(biz), [biz]);

  const favIds = useMemo(() => new Set(biz.favouriteItemIds || []), [biz.favouriteItemIds]);

  const customers = useMemo(
    () => biz.parties.filter((p) => p.type === 'customer' || p.type === 'both'),
    [biz.parties]
  );

  const filteredParties = useMemo(() => {
    const q = activeTab.partyQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.phone || '').toLowerCase().includes(q)
    );
  }, [customers, activeTab.partyQuery]);

  // Visible categories
  const visibleCategories = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    return biz.categories.filter((c) => {
      if (!showSubCategories && c.parentId) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q);
    });
  }, [biz.categories, showSubCategories, catQuery]);

  const appSettings = useMemo(() => getBizAppSettings(biz), [biz]);

  // Filtered items
  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return biz.items.filter((it) => {
      if (
        appSettings.general.posShowOnlyInStock &&
        it.type === 'product' &&
        it.stock <= 0
      ) {
        return false;
      }
      if (activeCategory === 'favourites' && !favIds.has(it.id)) return false;
      if (activeCategory !== 'all' && activeCategory !== 'favourites') {
        const subIds = biz.categories
          .filter((c) => c.parentId === activeCategory)
          .map((c) => c.id);
        if (it.categoryId !== activeCategory && !subIds.includes(it.categoryId)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.code.toLowerCase().includes(q) ||
        String(it.sellPrice).includes(q)
      );
    });
  }, [
    biz.items,
    biz.categories,
    activeCategory,
    favIds,
    itemSearch,
    appSettings.general.posShowOnlyInStock,
  ]);

  // Calculations for active cart
  const totals = useMemo(() => {
    const totalItems = activeTab.cart.length;
    let totalQty = 0;
    let subtotalBeforeBillDisc = 0;

    for (const line of activeTab.cart) {
      totalQty += line.qty;
      subtotalBeforeBillDisc += line.total;
    }

    const billDiscAmt =
      activeTab.billDiscAmt > 0
        ? Math.min(subtotalBeforeBillDisc, activeTab.billDiscAmt)
        : activeTab.billDiscPct > 0
          ? (subtotalBeforeBillDisc * activeTab.billDiscPct) / 100
          : 0;
    const afterDisc = Math.max(0, subtotalBeforeBillDisc - billDiscAmt);
    const taxAmt =
      activeTab.billTaxRate > 0 ? (afterDisc * activeTab.billTaxRate) / 100 : 0;
    const rawTotal = afterDisc + taxAmt;
    const finalTotal = activeTab.roundOff ? Math.round(rawTotal) : rawTotal;
    const roundOffAmt = activeTab.roundOff ? finalTotal - rawTotal : 0;

    return {
      totalItems,
      totalQty,
      subtotal: subtotalBeforeBillDisc,
      billDiscAmt,
      taxAmt,
      roundOffAmt,
      grandTotal: finalTotal,
    };
  }, [activeTab]);

  const selectedLine =
    activeTab.cart.find((l) => l.key === selectedCartKey) ||
    activeTab.cart[activeTab.cart.length - 1] ||
    null;

  const toggleFavourite = (e: React.MouseEvent, itemId: string) => {
    e.stopPropagation();
    onUpdateBiz((b) => {
      const current = new Set(b.favouriteItemIds || []);
      if (current.has(itemId)) current.delete(itemId);
      else current.add(itemId);
      return { ...b, favouriteItemIds: Array.from(current) };
    });
  };

  const addItemToCart = (item: ItemRecord) => {
    if (appSettings.general.blockNegativeStock && item.type === 'product') {
      const inCart = activeTab.cart.find((l) => l.itemId === item.id)?.qty || 0;
      if (inCart + 1 > item.stock) {
        showToast(
          `Insufficient stock for ${item.name} (Available: ${item.stock} ${item.unit}).`,
          'err'
        );
        return;
      }
    }
    updateTab((t) => {
      const idx = t.cart.findIndex((l) => l.itemId === item.id);
      if (idx >= 0) {
        const nextCart = t.cart.map((l, i) => {
          if (i !== idx) return l;
          const nextQty = l.qty + 1;
          const gross = nextQty * l.price;
          const discAmt = l.discPct ? (gross * l.discPct) / 100 : 0;
          return { ...l, qty: nextQty, discAmt, total: Math.max(0, gross - discAmt) };
        });
        setSelectedCartKey(nextCart[idx].key);
        return { ...t, cart: nextCart };
      }
      const key = uid();
      const gross = item.sellPrice;
      const discPct = item.discType === 'pct' ? item.discVal || 0 : 0;
      const discAmt = discPct > 0 ? (gross * discPct) / 100 : item.discType === 'flat' ? item.discVal || 0 : 0;
      const newLine: PosCartLine = {
        key,
        itemId: item.id,
        name: item.name,
        qty: 1,
        unit: item.unit,
        price: item.sellPrice,
        discPct,
        discAmt,
        total: Math.max(0, gross - discAmt),
      };
      setSelectedCartKey(key);
      return { ...t, cart: [...t.cart, newLine] };
    });
  };

  const adjustLineQty = (key: string, delta: number) => {
    updateTab((t) => {
      const nextCart = t.cart
        .map((l) => {
          if (l.key !== key) return l;
          const nextQty = l.qty + delta;
          if (nextQty <= 0) return null;
          const gross = nextQty * l.price;
          const discAmt = l.discPct ? (gross * l.discPct) / 100 : l.discAmt || 0;
          return { ...l, qty: nextQty, discAmt, total: Math.max(0, gross - discAmt) };
        })
        .filter((x): x is PosCartLine => x !== null);
      return { ...t, cart: nextCart };
    });
  };

  const removeLine = (key: string) => {
    updateTab((t) => ({
      ...t,
      cart: t.cart.filter((l) => l.key !== key),
    }));
  };

  const moveSelection = (dir: -1 | 1) => {
    if (activeTab.cart.length === 0) return;
    const curIdx = activeTab.cart.findIndex((l) => l.key === (selectedLine?.key || ''));
    const nextIdx = Math.max(0, Math.min(activeTab.cart.length - 1, curIdx + dir));
    setSelectedCartKey(activeTab.cart[nextIdx].key);
  };

  const handleNewTab = () => {
    const nextTab = makePosTab(biz, tabs.length + 1);
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(nextTab.tabId);
    setSelectedCartKey('');
  };

  const handleCloseTab = (tabId: string) => {
    if (tabs.length <= 1) {
      updateTab(() => makePosTab(biz, 1));
      setSelectedCartKey('');
      return;
    }
    const remaining = tabs.filter((t) => t.tabId !== tabId);
    setTabs(remaining);
    if (activeTabId === tabId) {
      setActiveTabId(remaining[remaining.length - 1].tabId);
    }
  };

  const handleResetTransaction = () => {
    updateTab((t) => ({
      ...makePosTab(biz, 1),
      tabId: t.tabId,
      label: t.label,
    }));
    setSelectedCartKey('');
    setItemSearch('');
    searchInputRef.current?.focus();
    showToast('Ready for new POS bill.');
  };

  const ensureShiftActive = (): boolean => {
    if (activeShift) return true;
    showToast('Select Salesperson & enter password to start Shift ON before billing.', 'err');
    setSalespersonPopoverOpen(true);
    return false;
  };

  const openShiftAuthForOperator = (op: PosOperatorOption) => {
    setSalespersonPopoverOpen(false);
    setStaffModalOpen(false);
    setShiftAuthModal(op);
    setShiftPasswordInput('');
    setShiftPasswordShow(false);
    setShiftPasswordError('');
  };

  const handleConfirmStartShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftAuthModal) return;
    const entered = shiftPasswordInput.trim();
    if (!entered) {
      setShiftPasswordError('Please enter password.');
      return;
    }

    if (shiftAuthModal.password && entered !== shiftAuthModal.password) {
      setShiftPasswordError('Incorrect password. Please try again.');
      return;
    }

    const nowStamp = `${todayStr()} ${nowTimeStr()}`;
    const newShift: PosShiftRecord = {
      id: uid(),
      salespersonId: shiftAuthModal.id,
      salespersonName: shiftAuthModal.name,
      userId: shiftAuthModal.userId,
      date: todayStr(),
      startedAt: nowStamp,
      status: 'open',
      invoiceIds: [],
    };

    onUpdateBiz((b) => {
      const updatedEmployees =
        shiftAuthModal.source === 'staff' && !shiftAuthModal.password
          ? b.employees.map((emp) =>
              emp.id === shiftAuthModal.id
                ? { ...emp, password: entered, userId: emp.userId || shiftAuthModal.userId }
                : emp
            )
          : b.employees;

      const prevOpen =
        b.activePosShift && b.activePosShift.status === 'open' ? b.activePosShift : null;
      const updatedHistory = prevOpen
        ? [
            { ...prevOpen, status: 'closed' as const, closedAt: nowStamp },
            ...(b.posShiftHistory || []),
          ]
        : b.posShiftHistory || [];

      return {
        ...b,
        employees: updatedEmployees,
        activePosShift: newShift,
        posShiftHistory: updatedHistory,
      };
    });

    setTabs((prev) => prev.map((t) => ({ ...t, salesperson: shiftAuthModal.name })));
    showToast(`Shift ON for ${shiftAuthModal.name}.`);
    setShiftAuthModal(null);
    setShiftPasswordInput('');
    setShiftPasswordError('');
  };

  const handleCloseActiveShift = () => {
    if (!activeShift) {
      setShiftModalOpen(false);
      return;
    }
    const closedStamp = `${todayStr()} ${nowTimeStr()}`;
    const closedCount = shiftReportStats.invoices.length;
    const closedTotal = shiftReportStats.total;
    const closedName = activeShift.salespersonName;

    onUpdateBiz((b) => {
      const prevOpen =
        b.activePosShift && b.activePosShift.status === 'open' ? b.activePosShift : null;
      if (!prevOpen) return b;
      const closedRecord: PosShiftRecord = {
        ...prevOpen,
        status: 'closed',
        closedAt: closedStamp,
      };
      return {
        ...b,
        activePosShift: null,
        posShiftHistory: [closedRecord, ...(b.posShiftHistory || [])],
      };
    });

    setTabs((prev) => prev.map((t) => ({ ...t, salesperson: '' })));
    setShiftModalOpen(false);
    showToast(
      `Shift closed for ${closedName}: ${closedCount} invoice(s), ${formatCurrency(
        biz.currency,
        closedTotal
      )}.`
    );
  };

  const completeSale = (
    mode: 'cash' | 'credit',
    paidAmt?: number,
    splitsOverride?: PaymentSplit[],
    forceReceipt?: boolean,
    extraNote?: string
  ) => {
    if (!ensureShiftActive()) return;
    if (activeTab.cart.length === 0) {
      showToast('Add at least 1 item to complete sale.', 'err');
      return;
    }

    const effectivePaid =
      mode === 'cash'
        ? Number((paidAmt ?? totals.grandTotal).toFixed(2))
        : Math.max(0, Math.min(totals.grandTotal, Number(paidAmt) || 0));

    const balanceDue = Math.max(0, totals.grandTotal - effectivePaid);
    if (mode === 'credit' && balanceDue > 0.01 && !activeTab.partyId) {
      showToast('Select a saved customer Party for Credit Sale.', 'err');
      return;
    }

    const party = biz.parties.find((p) => p.id === activeTab.partyId);
    const defaultFirm = getDefaultFirm(biz);
    const chosenFirm = firms.find((f) => f.id === activeTab.firmId) || defaultFirm;
    const activeOperatorName = activeShift?.salespersonName || activeTab.salesperson;
    const normalizedSplits: PaymentSplit[] =
      splitsOverride && splitsOverride.length > 0
        ? splitsOverride.map((sp) => {
            const rawMethod = (sp.method || '').replace(/^bank:/i, '');
            const matchedBank = biz.banks.find(
              (bk) => bk.id === rawMethod || bk.name === rawMethod
            );
            return {
              ...sp,
              method: matchedBank ? matchedBank.name : rawMethod || 'Cash',
            };
          })
        : effectivePaid > 0
          ? [{ id: uid(), method: 'Cash', amount: Math.min(totals.grandTotal, effectivePaid) }]
          : [];

    const inv: InvoiceRecord = {
      id: uid(),
      invNo: activeTab.invNo || nextPosInvNo(biz, 1),
      type: 'sale',
      date: activeTab.date || todayStr(),
      time: nowTimeStr(),
      firmId: chosenFirm.id,
      firmName: chosenFirm.name,
      partyId: activeTab.partyId,
      partyName: party ? party.name : activeTab.partyQuery.trim() || 'Cash Sale',
      phone: activeTab.phone || party?.phone || '',
      billingAddress: activeTab.billingAddress || party?.billingAddress || '',
      payMode: mode,
      salesperson: activeOperatorName || undefined,
      shiftId: activeShift?.id,
      lines: activeTab.cart.map(({ key: _k, ...rest }) => rest),
      subtotal: Number(totals.subtotal.toFixed(2)),
      discount: Number(totals.billDiscAmt.toFixed(2)),
      additionalDiscPct: activeTab.billDiscPct,
      additionalDiscAmt: Number(totals.billDiscAmt.toFixed(2)),
      tax: Number(totals.taxAmt.toFixed(2)),
      invoiceTaxRate: activeTab.billTaxRate,
      invoiceTaxAmt: Number(totals.taxAmt.toFixed(2)),
      roundOffEnabled: activeTab.roundOff,
      roundOffAmt: Number(totals.roundOffAmt.toFixed(2)),
      grandTotal: Number(totals.grandTotal.toFixed(2)),
      paidAmount: Math.min(totals.grandTotal, effectivePaid),
      status: balanceDue <= 0.01 ? 'Paid' : 'Unpaid',
      paymentSplits: normalizedSplits,
      notes: [
        activeOperatorName ? `Staff: ${activeOperatorName}` : '',
        extraNote ?? activeTab.remarks,
      ]
        .filter(Boolean)
        .join(' · '),
    };

    onSaveInvoice(inv);
    if (activeShift) {
      onUpdateBiz((b) =>
        b.activePosShift && b.activePosShift.id === activeShift.id
          ? {
              ...b,
              activePosShift: {
                ...b.activePosShift,
                invoiceIds: [...b.activePosShift.invoiceIds, inv.id],
              },
            }
          : b
      );
    }
    setSettleOpen(false);
    setCreditModalOpen(false);
    if (forceReceipt ?? autoShowReceipt) {
      if (onPrintInvoice) {
        onPrintInvoice(inv, 'POS', false);
      } else {
        setReceiptInv(inv);
      }
    } else {
      showToast(`POS Bill #${inv.invNo} saved!`);
    }

    // Reset current tab for next customer
    const justUsedNo = Number(String(inv.invNo).replace(/\D+/g, ''));
    const nextFallbackStr = nextPosInvNo(biz, 1);
    const nextFallbackNum = Number(nextFallbackStr.replace(/\D+/g, ''));
    const nextNo =
      Number.isFinite(justUsedNo) && justUsedNo > 0
        ? Math.max(justUsedNo + 1, nextFallbackNum)
        : nextFallbackNum;
    updateTab((t) => ({
      ...makePosTab(biz, 1),
      tabId: t.tabId,
      label: t.label,
      invNo: String(nextNo).padStart(4, '0'),
      firmId: t.firmId,
      firmName: t.firmName,
      salesperson: activeOperatorName,
    }));
    setSelectedCartKey('');
  };

  const handleSaveAsQuotation = () => {
    if (activeTab.cart.length === 0) {
      showToast('Add items before saving a Quotation.', 'err');
      return;
    }
    const party = biz.parties.find((p) => p.id === activeTab.partyId);
    const defaultFirm = getDefaultFirm(biz);
    const chosenFirm = firms.find((f) => f.id === activeTab.firmId) || defaultFirm;
    const qtnCount = (biz.salesDocs || []).filter((d) => d.docType === 'sale_quotation').length;
    const docRec: SalesDocumentRecord = {
      id: uid(),
      docType: 'sale_quotation',
      docNo: `QTN-${1001 + qtnCount}`,
      date: activeTab.date || todayStr(),
      time: nowTimeStr(),
      firmId: chosenFirm.id,
      firmName: chosenFirm.name,
      partyId: activeTab.partyId,
      partyName: party ? party.name : activeTab.partyQuery.trim() || 'Cash Sale',
      phone: activeTab.phone || party?.phone || '',
      billingAddress: activeTab.billingAddress || '',
      payMode: activeTab.payMode,
      lines: activeTab.cart.map(({ key: _k, ...rest }) => rest),
      subtotal: Number(totals.subtotal.toFixed(2)),
      discount: Number(totals.billDiscAmt.toFixed(2)),
      tax: Number(totals.taxAmt.toFixed(2)),
      grandTotal: Number(totals.grandTotal.toFixed(2)),
      paidAmount: 0,
      status: 'Open',
      notes: activeTab.remarks || undefined,
    };

    if (onSaveQuotation) {
      onSaveQuotation(docRec);
    } else {
      onUpdateBiz((b) => ({ ...b, salesDocs: [...(b.salesDocs || []), docRec] }));
    }
    showToast(`Saved as Quotation ${docRec.docNo}!`);
  };

  const openQtyModal = () => {
    if (!selectedLine) {
      showToast('Select an item in the cart first.', 'err');
      return;
    }
    const itemMeta = biz.items.find((it) => it.id === selectedLine.itemId);
    setQtyModal({
      lineKey: selectedLine.key,
      itemName: selectedLine.name,
      primaryUnit: selectedLine.unit || itemMeta?.unit || 'PCS',
      secUnit: itemMeta?.secUnit || selectedLine.unit || itemMeta?.unit || 'PCS',
      convRate: itemMeta?.convRate || 0,
      primaryQty: String(selectedLine.qty),
      secQty: '0',
    });
  };

  const openRateModal = () => {
    if (!selectedLine) {
      showToast('Select an item in the cart first.', 'err');
      return;
    }
    setRateModal({
      lineKey: selectedLine.key,
      itemName: selectedLine.name,
      price: String(selectedLine.price),
    });
  };

  const openItemDiscModal = () => {
    if (!selectedLine) {
      showToast('Select an item in the cart first.', 'err');
      return;
    }
    const gross = selectedLine.qty * selectedLine.price;
    setItemDiscModal({
      lineKey: selectedLine.key,
      itemName: selectedLine.name,
      itemValue: gross,
      discPct: String(Number((selectedLine.discPct || 0).toFixed(2))),
      discAmt: String(Number((selectedLine.discAmt || 0).toFixed(2))),
    });
  };

  const openBillTaxModal = () => {
    setBillTaxSelection(activeTab.billTaxType);
    setBillTaxModalOpen(true);
  };

  const openBillDiscModal = () => {
    setBillDiscPctInput(String(Number(activeTab.billDiscPct.toFixed(2))));
    setBillDiscAmtInput(String(Number(totals.billDiscAmt.toFixed(2))));
    setBillDiscModalOpen(true);
  };

  const openRemarksModal = () => {
    setRemarksDraft(activeTab.remarks);
    setRemarksModalOpen(true);
  };

  const openCreditModal = () => {
    if (!ensureShiftActive()) return;
    if (activeTab.cart.length === 0) {
      showToast('Add items to cart first.', 'err');
      return;
    }
    setCreditPaidInput('0');
    setCreditNoteInput(activeTab.remarks);
    setCreditModalOpen(true);
  };

  const openSettleModal = () => {
    if (!ensureShiftActive()) return;
    if (activeTab.cart.length === 0) {
      showToast('Add items to cart before settling.', 'err');
      return;
    }
    setSettleSplits([
      { id: uid(), method: 'Cash', amount: Number(totals.grandTotal.toFixed(2)) },
    ]);
    setSettleOpen(true);
  };

  // Keyboard shortcuts matching the keypad labels
  useEffect(() => {
    const anyModalOpen = Boolean(
      qtyModal ||
        rateModal ||
        itemDiscModal ||
        billTaxModalOpen ||
        billDiscModalOpen ||
        remarksModalOpen ||
        creditModalOpen ||
        settleOpen ||
        partyModalOpen ||
        staffModalOpen ||
        shiftAuthModal ||
        shiftModalOpen ||
        receiptInv
    );

    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen) {
        if (e.key === 'Escape') {
          setQtyModal(null);
          setRateModal(null);
          setItemDiscModal(null);
          setBillTaxModalOpen(false);
          setBillDiscModalOpen(false);
          setRemarksModalOpen(false);
          setCreditModalOpen(false);
          setSettleOpen(false);
          setStaffModalOpen(false);
          setShiftAuthModal(null);
          setShiftModalOpen(false);
          setReceiptInv(null);
        }
        return;
      }

      if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F2') {
        e.preventDefault();
        openQtyModal();
      } else if (e.key === 'F3') {
        e.preventDefault();
        openItemDiscModal();
      } else if (e.key === 'F5') {
        e.preventDefault();
        openBillTaxModal();
      } else if (e.key === 'F6') {
        e.preventDefault();
        openRateModal();
      } else if (e.key === 'F9') {
        e.preventDefault();
        openBillDiscModal();
      } else if (e.key === 'F10') {
        e.preventDefault();
        openSettleModal();
      } else if (e.key === 'F12') {
        e.preventDefault();
        openRemarksModal();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleNewTab();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        openCreditModal();
        return;
      }

      // Global USB / Bluetooth hardware barcode wedge scanner support when not typing in inputs
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toLowerCase() || '';
      const isTextFocused =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(activeEl?.isContentEditable);

      if (!isTextFocused) {
        const now = Date.now();
        if (
          (e.key === 'Enter' || e.key === 'Tab') &&
          scanBufferRef.current.chars.length >= 2 &&
          now - scanBufferRef.current.lastTime <= 180
        ) {
          e.preventDefault();
          const scannedRaw = scanBufferRef.current.chars.trim();
          const q = scannedRaw.toLowerCase();
          scanBufferRef.current = { chars: '', lastTime: 0 };
          const found =
            biz.items.find((it) => it.code.trim().toLowerCase() === q) ||
            biz.items.find((it) => it.name.trim().toLowerCase() === q);
          if (found) {
            addItemToCart(found);
            showToast(`Scanned: ${found.name}`, 'ok');
          } else {
            showToast(`No item found for barcode "${scannedRaw}".`, 'err');
          }
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (now - scanBufferRef.current.lastTime > 120) {
            scanBufferRef.current = { chars: e.key, lastTime: now };
          } else {
            scanBufferRef.current = {
              chars: scanBufferRef.current.chars + e.key,
              lastTime: now,
            };
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const shiftReportStats = useMemo(() => {
    const today = todayStr();
    const list = activeShift
      ? biz.invoices.filter(
          (i) =>
            i.type === 'sale' &&
            i.status !== 'Cancelled' &&
            (i.shiftId === activeShift.id || activeShift.invoiceIds.includes(i.id))
        )
      : biz.invoices.filter(
          (i) => i.type === 'sale' && i.date === today && i.status !== 'Cancelled'
        );

    let cash = 0;
    let onlineBank = 0;
    let credit = 0;
    let totalItems = 0;

    for (const inv of list) {
      totalItems += inv.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0);
      if (inv.payMode === 'credit') {
        const paid = Math.max(0, Number(inv.paidAmount) || 0);
        const due = Math.max(0, inv.grandTotal - paid);
        credit += due;
        if (paid > 0) {
          const cashSplit = (inv.paymentSplits || [])
            .filter((sp) => sp.method.toLowerCase() === 'cash')
            .reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
          cash += cashSplit;
          onlineBank += Math.max(0, paid - cashSplit);
        }
      } else if (inv.paymentSplits && inv.paymentSplits.length > 0) {
        const cashSplit = inv.paymentSplits
          .filter((sp) => sp.method.toLowerCase() === 'cash')
          .reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
        const otherSplit = Math.max(0, inv.grandTotal - cashSplit);
        cash += cashSplit;
        onlineBank += otherSplit;
      } else {
        cash += inv.grandTotal;
      }
    }

    const total = list.reduce((s, i) => s + i.grandTotal, 0);
    return { invoices: list, count: list.length, cash, onlineBank, credit, totalItems, total };
  }, [biz.invoices, activeShift]);

  const handleSaveStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffName.trim()) return;
    const name = newStaffName.trim();
    const phone = newStaffPhone.trim();
    const userId = newStaffUserId.trim() || name.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const password = newStaffPassword.trim();
    if (editingStaffId) {
      onUpdateBiz((b) => ({
        ...b,
        employees: b.employees.map((emp) =>
          emp.id === editingStaffId ? { ...emp, name, phone, userId, password } : emp
        ),
      }));
    } else {
      onUpdateBiz((b) => ({
        ...b,
        employees: [
          ...b.employees,
          { id: uid(), name, role: 'Salesperson', phone, salary: 0, userId, password },
        ],
      }));
    }
    setStaffFormOpen(false);
    setEditingStaffId('');
    setNewStaffName('');
    setNewStaffPhone('');
    setNewStaffUserId('');
    setNewStaffPassword('');
  };

  const handleDeleteStaff = (id: string) => {
    onUpdateBiz((b) => ({
      ...b,
      employees: b.employees.filter((emp) => emp.id !== id),
    }));
  };

  const renderShortcutKeypad = (gridClasses: string) => (
    <div className={`bg-[var(--app-sidebar)] rounded-xl p-2 gap-1.5 shrink-0 ${gridClasses}`}>
      <button
        type="button"
        onClick={handleResetTransaction}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer"
      >
        <div className="text-[11px] font-bold leading-tight">New Trans</div>
        <div className="text-[9px] text-slate-500 font-mono-num">[F1]</div>
      </button>

      <button
        type="button"
        onClick={() => searchInputRef.current?.focus()}
        className="bg-slate-700 hover:bg-slate-600 text-white rounded-md py-1.5 px-1 text-center cursor-pointer flex items-center justify-center"
      >
        <span className="text-[11px] font-semibold leading-tight">Scan Items</span>
      </button>

      <button
        type="button"
        onClick={openQtyModal}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer"
      >
        <div className="text-[11px] font-bold leading-tight">Change Qty</div>
        <div className="text-[9px] text-slate-500 font-mono-num">[F2]</div>
      </button>

      <button
        type="button"
        onClick={openRateModal}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer"
      >
        <div className="text-[11px] font-bold leading-tight">Change Rate</div>
        <div className="text-[9px] text-slate-500 font-mono-num">[F6]</div>
      </button>

      <button
        type="button"
        onClick={openItemDiscModal}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer"
      >
        <div className="text-[11px] font-bold leading-tight">Item Disc</div>
        <div className="text-[9px] text-slate-500 font-mono-num">[F3]</div>
      </button>

      <button
        type="button"
        onClick={openBillTaxModal}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer"
      >
        <div className="text-[11px] font-bold leading-tight">Bill Tax</div>
        <div className="text-[9px] text-slate-500 font-mono-num">[F5]</div>
      </button>

      <button
        type="button"
        onClick={openBillDiscModal}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer"
      >
        <div className="text-[11px] font-bold leading-tight">Bill Disc</div>
        <div className="text-[9px] text-slate-500 font-mono-num">[F9]</div>
      </button>

      <button
        type="button"
        onClick={() => setSalespersonPopoverOpen((v) => !v)}
        className={`w-full h-full rounded-md py-1.5 px-1 text-center cursor-pointer flex flex-col items-center justify-center ${
          activeShift
            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300'
            : 'bg-white hover:bg-indigo-50 text-[var(--app-primary)]'
        }`}
      >
        <div className="text-[11px] font-bold leading-tight truncate max-w-full flex items-center gap-1">
          {activeShift ? (
            <Unlock className="w-2.5 h-2.5 text-emerald-700 shrink-0" />
          ) : (
            <Lock className="w-2.5 h-2.5 text-amber-600 shrink-0" />
          )}
          <span className="truncate">{activeShift?.salespersonName || 'Select Salesman'}</span>
        </div>
        <ChevronDown className="w-3 h-3 text-slate-500 mt-0.5" />
      </button>

      <button
        type="button"
        onClick={openRemarksModal}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer"
      >
        <div className="text-[11px] font-bold leading-tight">Remarks</div>
        <div className="text-[9px] text-slate-500 font-mono-num">[F12]</div>
      </button>

      <button
        type="button"
        onClick={openCreditModal}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer"
      >
        <div className="text-[11px] font-bold leading-tight">Credit Sale</div>
        <div className="text-[9px] text-slate-600 font-mono-num">[Ctrl+M]</div>
      </button>

      <button
        type="button"
        onClick={handleSaveAsQuotation}
        className="bg-slate-700 hover:bg-slate-600 text-white rounded-md py-1.5 px-1 text-center cursor-pointer flex items-center justify-center"
      >
        <span className="text-[11px] font-semibold leading-tight">Quotation</span>
      </button>

      <button
        type="button"
        onClick={() => showToast('Cash drawer opened.')}
        className="bg-slate-700 hover:bg-slate-600 text-white rounded-md py-1.5 px-1 text-center cursor-pointer flex items-center justify-center"
      >
        <span className="text-[10px] font-semibold leading-tight">Open Cash Drawer</span>
      </button>

      <button
        type="button"
        onClick={() => setShiftModalOpen(true)}
        className="bg-slate-700 hover:bg-slate-600 text-white rounded-md py-1.5 px-1 text-center cursor-pointer flex items-center justify-center"
      >
        <span className="text-[11px] font-semibold leading-tight">Close Shift</span>
      </button>

      <button
        type="button"
        onClick={() => setStaffModalOpen(true)}
        className="bg-white hover:bg-indigo-50 text-slate-900 rounded-md py-1.5 px-1 text-center cursor-pointer flex flex-col items-center justify-center"
      >
        <span className="text-[11px] font-bold leading-tight">Manage</span>
        <span className="text-[9px] text-slate-500 leading-tight">Staff</span>
      </button>
    </div>
  );

  return (
    <>
      {receiptInv && (
        <style>{`
          @media print {
            @page {
              size: ${thermalWidth === '58mm' ? 58 : 80}mm ${posThermalHeightMm}mm;
              margin: 0mm !important;
            }
            html, body {
              width: ${thermalWidth === '58mm' ? 58 : 80}mm !important;
              height: auto !important;
              min-height: 0 !important;
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
            }
            .pos-thermal-sheet,
            .pos-thermal-sheet * {
              color: #000000 !important;
              border-color: #000000 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
          }
        `}</style>
      )}

      <div className="no-print fixed inset-0 z-40 bg-[var(--app-canvas)] flex flex-col overflow-hidden">
        {/* TOP MULTI-TAB POS BAR */}
        <div className="min-h-10 bg-white border-b border-slate-200 px-2 sm:px-3 py-1 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto min-w-0 max-w-full h-8">
            <button
              type="button"
              onClick={onClose}
              title="Go Back"
              className="px-2 sm:px-2.5 py-1 mr-1 rounded-md bg-slate-100 hover:bg-[var(--app-sidebar)] hover:text-white text-slate-700 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            {tabs.map((t) => {
              const isActive = t.tabId === activeTab.tabId;
              return (
                <div
                  key={t.tabId}
                  onClick={() => setActiveTabId(t.tabId)}
                  className={`h-full px-2.5 sm:px-3.5 flex items-center gap-1.5 text-xs font-semibold cursor-pointer border-r border-slate-200 whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-indigo-50 text-slate-900 border-b-2 border-b-[var(--app-sidebar)]'
                      : 'text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  {tabs.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCloseTab(t.tabId);
                      }}
                      className="text-slate-400 hover:text-slate-700 ml-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleNewTab}
              className="px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-[var(--app-sidebar)] hover:bg-slate-100 rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> New{' '}
              <span className="hidden md:inline text-slate-400 font-normal">Ctrl+T</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 ml-auto shrink-0">
            {activeShift ? (
              <button
                type="button"
                onClick={() => setShiftModalOpen(true)}
                title="View Active Shift & Close Shift"
                className="px-2 sm:px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-emerald-100 whitespace-nowrap"
              >
                <Unlock className="w-3 h-3 shrink-0" />
                <span className="sm:hidden">
                  {activeShift.salespersonName} ({shiftReportStats.count})
                </span>
                <span className="hidden sm:inline">
                  Shift ON: {activeShift.salespersonName} ({shiftReportStats.count} inv)
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSalespersonPopoverOpen(true)}
                title="Select Salesperson to turn Shift ON"
                className="px-2 sm:px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-amber-100 whitespace-nowrap"
              >
                <Lock className="w-3 h-3 shrink-0" />
                <span className="sm:hidden">Shift OFF</span>
                <span className="hidden sm:inline">Shift OFF — Select Salesperson</span>
              </button>
            )}

            <label className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={autoShowReceipt}
                onChange={(e) => setAutoShowReceipt(e.target.checked)}
                className="accent-[var(--app-sidebar)]"
              />
              <span>Auto Receipt ({thermalWidth})</span>
            </label>

            <button
              type="button"
              onClick={onClose}
              title="Close POS"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* TOP HEADER INPUT BAR */}
        <div className="bg-[var(--app-sidebar)] border-b border-slate-200 px-2.5 sm:px-3 py-2 shrink-0">
          {/* Mobile compact invoice summary toggle */}
          <div className="flex lg:hidden items-center justify-between gap-2 mb-1.5">
            <button
              type="button"
              onClick={() => setMobileHeaderExpanded((v) => !v)}
              className="px-2 py-1 rounded bg-white/90 text-black text-[11px] font-bold flex items-center gap-1.5 min-w-0 truncate cursor-pointer"
            >
              <span className="font-mono-num">#{activeTab.invNo || '---'}</span>
              <span>•</span>
              <span className="truncate">{activeTab.firmName || 'Branch'}</span>
              <span>•</span>
              <span className="font-mono-num">{activeTab.date}</span>
              {mobileHeaderExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
            <label className="flex items-center gap-1 text-[11px] font-bold text-black bg-white/85 px-2 py-1 rounded cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={autoShowReceipt}
                onChange={(e) => setAutoShowReceipt(e.target.checked)}
                className="accent-[var(--app-sidebar)]"
              />
              <span>{thermalWidth}</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[100px_145px_1.05fr_1.15fr_0.85fr_1.05fr] gap-2 sm:gap-2.5 items-end">
            <div className={mobileHeaderExpanded ? 'block' : 'hidden lg:block'}>
              <label className="block text-[11px] font-bold text-black mb-1">Inv No.</label>
              <input
                type="text"
                value={activeTab.invNo}
                onChange={(e) => updateTab((t) => ({ ...t, invNo: e.target.value }))}
                className="w-full h-8 sm:h-9 px-2.5 text-xs font-bold font-mono-num bg-white text-slate-900 border border-slate-200 rounded-md focus:outline-none"
              />
            </div>

            <div className={mobileHeaderExpanded ? 'block' : 'hidden lg:block'}>
              <label className="block text-[11px] font-bold text-black mb-1">Inv Date</label>
              <input
                type="date"
                value={activeTab.date}
                onChange={(e) => updateTab((t) => ({ ...t, date: e.target.value }))}
                className="w-full h-8 sm:h-9 px-2.5 text-xs font-semibold font-mono-num bg-white text-slate-900 border border-slate-200 rounded-md focus:outline-none"
              />
            </div>

            <div className={`col-span-2 sm:col-span-1 ${mobileHeaderExpanded ? 'block' : 'hidden lg:block'}`}>
              <label className="block text-[11px] font-bold text-black mb-1">Firm / Branch</label>
              <select
                value={activeTab.firmId}
                onChange={(e) => {
                  const fId = e.target.value;
                  const found = firms.find((f) => f.id === fId);
                  updateTab((t) => ({ ...t, firmId: fId, firmName: found?.name || '' }));
                }}
                className="w-full h-8 sm:h-9 px-2 text-xs font-semibold bg-white text-slate-900 border border-slate-200 rounded-md focus:outline-none cursor-pointer"
              >
                {firms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative col-span-2 sm:col-span-3 lg:col-span-1">
              <label className="hidden lg:block text-[11px] font-bold text-black mb-1">
                Party Name
              </label>
              <div className="flex h-8 sm:h-9 bg-white border border-slate-200 rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPartyModalOpen(true)}
                  title="Quick Add Customer"
                  className="w-8 sm:w-9 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="text"
                  value={activeTab.partyQuery}
                  onFocus={() => setPartyDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setPartyDropdownOpen(false), 180)}
                  onChange={(e) =>
                    updateTab((t) => ({ ...t, partyQuery: e.target.value, partyId: '' }))
                  }
                  placeholder="Customer Name"
                  className="flex-1 min-w-0 px-2.5 text-xs text-slate-900 focus:outline-none"
                />
              </div>

              {partyDropdownOpen && filteredParties.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-52 overflow-y-auto z-50 divide-y divide-slate-100">
                  {filteredParties.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={() => {
                        updateTab((t) => ({
                          ...t,
                          partyId: p.id,
                          partyQuery: p.name,
                          phone: p.phone || '',
                          billingAddress: p.billingAddress || '',
                        }));
                        setPartyDropdownOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-indigo-50 flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-semibold text-slate-800">{p.name}</span>
                      <span className="text-[11px] text-slate-500 font-mono-num">{p.phone}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className={`col-span-2 sm:col-span-1 ${mobileHeaderExpanded ? 'block' : 'hidden lg:block'}`}>
              <label className="block text-[11px] font-bold text-black mb-1">Phone</label>
              <input
                type="text"
                value={activeTab.phone}
                onChange={(e) => updateTab((t) => ({ ...t, phone: e.target.value }))}
                placeholder="Phone"
                className="w-full h-8 sm:h-9 px-2.5 text-xs bg-white text-slate-900 border border-slate-200 rounded-md focus:outline-none"
              />
            </div>

            <div className={`col-span-2 sm:col-span-2 lg:col-span-1 ${mobileHeaderExpanded ? 'block' : 'hidden lg:block'}`}>
              <label className="block text-[11px] font-bold text-black mb-1">
                Billing Address
              </label>
              <input
                type="text"
                value={activeTab.billingAddress}
                onChange={(e) => updateTab((t) => ({ ...t, billingAddress: e.target.value }))}
                placeholder="Billing Address"
                className="w-full h-8 sm:h-9 px-2.5 text-xs bg-white text-slate-900 border border-slate-200 rounded-md focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* TOAST BANNER */}
        {toast && (
          <div
            className={`fixed top-12 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-lg text-xs font-bold flex items-center gap-2 ${
              toast.tone === 'err' ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
            }`}
          >
            <span>{toast.msg}</span>
            {toast.missingCode && (
              <button
                type="button"
                onClick={() => {
                  const code = toast.missingCode || '';
                  setToast(null);
                  setQuickItemModalCode(code);
                }}
                className="px-2 py-0.5 rounded bg-white text-rose-700 hover:bg-rose-50 text-[11px] font-bold cursor-pointer"
              >
                + Add Item
              </button>
            )}
          </div>
        )}

        {/* MAIN 3-COLUMN POS BODY */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden p-2 gap-2 pb-6 lg:pb-2">
          {/* LEFT: CATEGORIES SIDEBAR */}
          <aside className="w-full lg:w-44 bg-white border border-slate-200 rounded-lg p-2 flex flex-col gap-1.5 lg:gap-2 shrink-0">
            <div className="flex items-center justify-between gap-2 lg:flex-col lg:items-stretch">
              <div className="flex items-center justify-between gap-1.5 px-0.5 shrink-0">
                <span className="text-[11px] font-semibold text-slate-700 leading-tight whitespace-nowrap">
                  Sub-cats
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showSubCategories}
                  onClick={() => setShowSubCategories((v) => !v)}
                  className={`relative inline-flex h-4 w-8 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                    showSubCategories ? 'bg-[var(--app-sidebar)]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                      showSubCategories ? 'translate-x-4.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="relative flex-1 lg:flex-none min-w-0">
                <input
                  type="text"
                  value={catQuery}
                  onChange={(e) => setCatQuery(e.target.value)}
                  placeholder="Search Category"
                  className="w-full pl-2.5 pr-7 py-1 lg:py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[var(--app-sidebar)]"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => catListRef.current?.scrollBy({ top: -120, behavior: 'smooth' })}
              className="hidden lg:flex w-full py-1 bg-slate-200 hover:bg-slate-300 text-slate-600 rounded-full items-center justify-center cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>

            <div
              ref={catListRef}
              className="flex flex-row lg:flex-col items-center lg:items-stretch gap-1.5 lg:gap-0 lg:space-y-1.5 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto lg:flex-1 pb-0.5 lg:pb-0 lg:pr-0.5"
            >
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`shrink-0 w-auto lg:w-full px-3 py-1.5 lg:py-2 text-left text-xs font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  activeCategory === 'all'
                    ? 'bg-[var(--app-sidebar)] text-white border-[var(--app-sidebar)]'
                    : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                }`}
              >
                All
              </button>

              <button
                type="button"
                onClick={() => setActiveCategory('favourites')}
                className={`shrink-0 w-auto lg:w-full px-3 py-1.5 lg:py-2 text-left text-xs font-semibold rounded-md border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeCategory === 'favourites'
                    ? 'bg-[var(--app-sidebar)] text-white border-[var(--app-sidebar)]'
                    : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                <span>Favourites</span>
              </button>

              {visibleCategories.map((c) => {
                const active = activeCategory === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveCategory(c.id)}
                    className={`shrink-0 w-auto lg:w-full px-3 py-1.5 lg:py-2 text-left text-xs font-semibold rounded-md border transition-colors cursor-pointer lg:truncate whitespace-nowrap ${
                      active
                        ? 'bg-[var(--app-sidebar)] text-white border-[var(--app-sidebar)]'
                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {c.parentId ? `↳ ${c.name}` : c.name}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => catListRef.current?.scrollBy({ top: 120, behavior: 'smooth' })}
              className="hidden lg:flex w-full py-1 bg-[#c5a443] hover:bg-[#b59436] text-white rounded-full items-center justify-center cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </aside>

          {/* CENTER: ITEM SEARCH + PRODUCT GRID + KEYPAD */}
          <div className="flex-none lg:flex-1 flex flex-col gap-2 min-w-0 lg:overflow-hidden">
            {/* Search input */}
            <div className="bg-white border border-slate-200 rounded-lg px-2.5 sm:px-3 py-2 flex items-center gap-2 shrink-0">
              <input
                ref={searchInputRef}
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && itemSearch.trim()) {
                    e.preventDefault();
                    const q = itemSearch.trim().toLowerCase();
                    const exact = biz.items.find((it) => it.code.trim().toLowerCase() === q);
                    const target = exact || filteredItems[0];
                    if (target) {
                      addItemToCart(target);
                      setItemSearch('');
                    } else {
                      showToast(`No matching item found for "${itemSearch.trim()}".`, 'err');
                    }
                  }
                }}
                placeholder="Search by item name, code, hsn, price... [F1]"
                className="flex-1 min-w-0 text-xs text-slate-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCameraScannerOpen(true)}
                className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                title="Scan Barcode with Camera"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Scan</span>
              </button>
              <Search className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
            </div>

            {/* Product grid */}
            <div className="h-[245px] sm:h-[290px] lg:h-auto lg:flex-1 bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3 overflow-y-auto">
              {filteredItems.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs py-6 text-center">
                  <Package className="w-8 h-8 mb-2 text-slate-300" />
                  <span>
                    {activeCategory === 'favourites'
                      ? 'No favourite items yet. Click the star icon on any item to add it here.'
                      : 'No items found matching your filter.'}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-2.5">
                  {filteredItems.map((item) => {
                    const isFav = favIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        onClick={() => addItemToCart(item)}
                        className="group relative border border-slate-200 hover:border-[var(--app-sidebar)] hover:bg-indigo-50/40 rounded-lg p-2 sm:p-2.5 flex flex-col justify-between transition-colors cursor-pointer bg-white"
                      >
                        <button
                          type="button"
                          onClick={(e) => toggleFavourite(e, item.id)}
                          title={isFav ? 'Remove Favourite' : 'Add to Favourites'}
                          className="absolute top-1.5 right-1.5 p-1 rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              isFav ? 'text-amber-400 fill-amber-400' : 'text-slate-300'
                            }`}
                          />
                        </button>

                        <div className="flex items-start gap-2 pr-5">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              className="w-8 h-8 sm:w-9 sm:h-9 rounded object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                              <Package className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                              {item.name}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono-num truncate">
                              {item.code || item.unit}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1">
                          <div>
                            <span className="text-xs font-bold text-[var(--app-sidebar)] font-mono-num">
                              {formatCurrency(biz.currency, item.sellPrice)}
                            </span>
                            {(appSettings.general.posShowPurchasePrice ||
                              appSettings.general.posShowMrpLabel) && (
                              <div className="text-[9px] text-slate-400 font-mono-num leading-tight mt-0.5">
                                {appSettings.general.posShowPurchasePrice && (
                                  <span>Cost: {formatCurrency(biz.currency, item.buyPrice)}</span>
                                )}
                                {appSettings.general.posShowPurchasePrice &&
                                  appSettings.general.posShowMrpLabel &&
                                  item.mrp > 0 && <span> • </span>}
                                {appSettings.general.posShowMrpLabel && item.mrp > 0 && (
                                  <span>MRP: {formatCurrency(biz.currency, item.mrp)}</span>
                                )}
                              </div>
                            )}
                          </div>
                          <span
                            className={`text-[10px] font-semibold font-mono-num shrink-0 ${
                              item.type === 'service' || item.stock > 0
                                ? 'text-emerald-700'
                                : 'text-rose-600'
                            }`}
                          >
                            {item.type === 'service' ? 'SRV' : `${item.stock} ${item.unit}`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* DESKTOP BOTTOM DARK INDIGO SHORTCUT KEYPAD */}
            {renderShortcutKeypad('hidden lg:grid grid-cols-7')}
          </div>

          {/* RIGHT: CART + VERTICAL ACTION STRIP + TOTALS + CHECKOUT */}
          <div className="w-full lg:w-[420px] xl:w-[450px] flex flex-col gap-2 shrink-0 lg:min-h-0">
            {/* Cart Container */}
            <div className="flex-none lg:flex-1 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden min-h-[210px] max-h-[300px] lg:max-h-none lg:min-h-[260px]">
              {/* Dark indigo table header */}
              <div className="bg-[var(--app-sidebar)] text-white grid grid-cols-[32px_minmax(0,1.5fr)_40px_60px_68px] sm:grid-cols-[40px_1.5fr_56px_76px_80px] text-[11px] font-bold py-2 px-2 shrink-0">
                <div />
                <div>Item ({totals.totalItems})</div>
                <div className="text-center">Qty</div>
                <div className="text-right">Rate</div>
                <div className="text-right">Total</div>
              </div>

              <div className="flex-1 flex min-h-0 overflow-hidden">
                {/* Vertical Action Rail */}
                <div className="w-8 sm:w-10 border-r border-slate-200 bg-slate-50/70 py-2 flex flex-col items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!selectedLine}
                    onClick={() => selectedLine && adjustLineQty(selectedLine.key, 1)}
                    title="Increase Qty"
                    className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-slate-200 hover:bg-[var(--app-sidebar)] hover:text-white text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!selectedLine}
                    onClick={() => selectedLine && adjustLineQty(selectedLine.key, -1)}
                    title="Decrease Qty"
                    className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-slate-200 hover:bg-[var(--app-sidebar)] hover:text-white text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!selectedLine}
                    onClick={() => selectedLine && removeLine(selectedLine.key)}
                    title="Remove Item"
                    className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-slate-200 hover:bg-rose-600 hover:text-white text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeTab.cart.length === 0}
                    onClick={() => moveSelection(-1)}
                    title="Move Up"
                    className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-slate-200 hover:bg-[var(--app-sidebar)] hover:text-white text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeTab.cart.length === 0}
                    onClick={() => moveSelection(1)}
                    title="Move Down"
                    className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-slate-200 hover:bg-[var(--app-sidebar)] hover:text-white text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Cart Lines */}
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {activeTab.cart.length === 0 ? (
                    <div className="h-full min-h-[120px] flex items-center justify-center text-xs text-slate-400">
                      No items added — tap any item above
                    </div>
                  ) : (
                    activeTab.cart.map((line) => {
                      const isSel = selectedLine?.key === line.key;
                      return (
                        <div
                          key={line.key}
                          onClick={() => setSelectedCartKey(line.key)}
                          className={`grid grid-cols-[minmax(0,1.5fr)_40px_60px_68px] sm:grid-cols-[1.5fr_56px_76px_80px] items-center px-2 sm:px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                            isSel ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0 pr-1">
                            <div className="font-bold text-slate-900 truncate">{line.name}</div>
                            {(line.discAmt || 0) > 0 && (
                              <div className="text-[10px] text-emerald-700 font-mono-num">
                                Disc: -{line.discAmt?.toFixed(2)}
                              </div>
                            )}
                          </div>
                          <div className="text-center font-mono-num font-bold text-slate-800">
                            {line.qty}
                          </div>
                          <div className="text-right font-mono-num text-slate-700">
                            {line.price.toFixed(2)}
                          </div>
                          <div className="text-right font-mono-num font-bold text-slate-900">
                            {line.total.toFixed(2)}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Totals Footer inside cart card */}
              <div className="border-t border-slate-200 px-3 py-2 bg-white space-y-1 shrink-0">
                <div className="flex items-start justify-between text-xs">
                  <div className="space-y-0.5 text-[var(--app-sidebar)] font-bold font-mono-num">
                    <div>I: {totals.totalItems}</div>
                    <div>Q: {totals.totalQty}</div>
                  </div>
                  <div className="text-right space-y-0.5">
                    {totals.billDiscAmt > 0 && (
                      <div className="text-[11px] text-emerald-700 font-mono-num">
                        Bill Disc ({activeTab.billDiscPct}%): -
                        {formatCurrency(biz.currency, totals.billDiscAmt)}
                      </div>
                    )}
                    <div className="text-[11px] font-semibold text-slate-700">
                      Total VAT {activeTab.billTaxRate > 0 ? `(${activeTab.billTaxRate}%)` : ''}
                    </div>
                    <div className="text-xs font-bold font-mono-num text-slate-900">
                      {formatCurrency(biz.currency, totals.taxAmt)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeTab.roundOff}
                      onChange={(e) =>
                        updateTab((t) => ({ ...t, roundOff: e.target.checked }))
                      }
                      className="accent-[var(--app-sidebar)]"
                    />
                    <span>Round Off</span>
                    {activeTab.roundOff && (
                      <span className="font-mono-num text-[11px] text-slate-500">
                        ({totals.roundOffAmt >= 0 ? '+' : ''}
                        {totals.roundOffAmt.toFixed(2)})
                      </span>
                    )}
                  </label>

                  <div className="text-xl sm:text-2xl font-bold font-mono-num text-emerald-600">
                    {formatCurrency(biz.currency, totals.grandTotal)}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Checkout Action Buttons */}
            <div className="space-y-2 shrink-0">
              <button
                type="button"
                onClick={() => completeSale(activeTab.payMode)}
                className="w-full py-2.5 sm:py-3 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-sm font-bold rounded-lg transition-colors cursor-pointer shadow-xs"
              >
                {activeTab.payMode === 'credit'
                  ? 'Save Credit Bill [Enter]'
                  : 'Quick Cash [Enter]'}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={openSettleModal}
                  className="py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Settle Bill [F10]
                </button>

                <button
                  type="button"
                  onClick={openCreditModal}
                  className="py-2.5 bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Credit Sale
                </button>
              </div>
            </div>

            {/* MOBILE SHORTCUT KEYPAD (BELOW CHECKOUT SO ITEMS & CART STAY FIRST) */}
            {renderShortcutKeypad('grid lg:hidden grid-cols-3 sm:grid-cols-4')}
          </div>
        </div>
      </div>

      {/* SALESPERSON PICKER OVERLAY (WORKS ON BOTH MOBILE & DESKTOP) */}
      {salespersonPopoverOpen && (
        <div
          onClick={() => setSalespersonPopoverOpen(false)}
          className="no-print fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden text-left"
          >
            <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Select Salesman (Shift ON)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSalespersonPopoverOpen(false);
                    setStaffModalOpen(true);
                  }}
                  title="Manage Salespersons"
                  className="text-slate-600 hover:text-[var(--app-primary)] cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSalespersonPopoverOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {posOperators.length === 0 ? (
                <div className="p-4 text-[11px] text-slate-400 text-center">
                  No salesperson added. Click the gear icon to add staff.
                </div>
              ) : (
                posOperators.map((op) => {
                  const isCurrentShift = activeShift?.salespersonId === op.id;
                  return (
                    <button
                      key={`${op.source}-${op.id}`}
                      type="button"
                      onClick={() => openShiftAuthForOperator(op)}
                      className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-indigo-50/70 transition-colors cursor-pointer ${
                        isCurrentShift ? 'bg-emerald-50/70' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-full text-white flex items-center justify-center shrink-0 ${
                            isCurrentShift ? 'bg-emerald-600' : 'bg-[var(--app-primary)]'
                          }`}
                        >
                          <User className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 text-left">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {op.name}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num truncate">
                            ID: {op.userId}
                            {op.phone ? ` · ${op.phone}` : ''}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold shrink-0 ${
                          isCurrentShift ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {isCurrentShift ? 'ON' : op.password ? 'Locked' : 'Set Pass'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 1. CHANGE QUANTITY MODAL */}
      {qtyModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const prim = Math.max(0, Number(qtyModal.primaryQty) || 0);
              const sec = Math.max(0, Number(qtyModal.secQty) || 0);
              const finalQty =
                qtyModal.convRate > 0 && sec > 0
                  ? prim + sec / qtyModal.convRate
                  : prim > 0
                    ? prim
                    : sec > 0
                      ? sec
                      : 1;
              updateTab((t) => ({
                ...t,
                cart: t.cart.map((l) => {
                  if (l.key !== qtyModal.lineKey) return l;
                  const gross = finalQty * l.price;
                  const discAmt = l.discPct ? (gross * l.discPct) / 100 : l.discAmt || 0;
                  return {
                    ...l,
                    qty: Number(finalQty.toFixed(2)),
                    discAmt,
                    total: Math.max(0, gross - discAmt),
                  };
                }),
              }));
              setQtyModal(null);
            }}
            className="bg-white rounded-xl shadow-2xl w-full max-w-xs overflow-hidden"
          >
            <div className="bg-[var(--app-primary)] text-white px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Change Quantity</h3>
              <button
                type="button"
                onClick={() => setQtyModal(null)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="bg-indigo-50 rounded-lg px-3 py-2 text-[var(--app-primary)] font-medium">
                Item Name: <span className="font-bold">{qtyModal.itemName}</span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Enter New Quantity ({qtyModal.primaryUnit})
                </label>
                <input
                  autoFocus
                  type="number"
                  step="0.01"
                  value={qtyModal.primaryQty}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setQtyModal((m) => (m ? { ...m, primaryQty: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-[var(--app-primary)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Enter New Quantity ({qtyModal.secUnit})
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={qtyModal.secQty}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setQtyModal((m) => (m ? { ...m, secQty: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-[var(--app-primary)]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#c5a443] hover:bg-[#b59436] text-white font-bold rounded-lg cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setQtyModal(null)}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 2. CHANGE PRICE PER UNIT MODAL */}
      {rateModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextPrice = Math.max(0, Number(rateModal.price) || 0);
              updateTab((t) => ({
                ...t,
                cart: t.cart.map((l) => {
                  if (l.key !== rateModal.lineKey) return l;
                  const gross = l.qty * nextPrice;
                  const discAmt = l.discPct ? (gross * l.discPct) / 100 : l.discAmt || 0;
                  return {
                    ...l,
                    price: nextPrice,
                    discAmt,
                    total: Math.max(0, gross - discAmt),
                  };
                }),
              }));
              setRateModal(null);
            }}
            className="bg-white rounded-xl shadow-2xl w-full max-w-xs overflow-hidden"
          >
            <div className="bg-[var(--app-primary)] text-white px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Change Price Per Unit</h3>
              <button
                type="button"
                onClick={() => setRateModal(null)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="bg-indigo-50 rounded-lg px-3 py-2 text-[var(--app-primary)] font-medium">
                Item Name: <span className="font-bold">{rateModal.itemName}</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Enter New Price Per Unit
                </label>
                <input
                  autoFocus
                  type="number"
                  step="0.01"
                  value={rateModal.price}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setRateModal((m) => (m ? { ...m, price: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:border-[var(--app-primary)]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#c5a443] hover:bg-[#b59436] text-white font-bold rounded-lg cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setRateModal(null)}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 3. ITEM DISCOUNT MODAL */}
      {itemDiscModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const pct = Math.max(0, Math.min(100, Number(itemDiscModal.discPct) || 0));
              const amt = Math.max(0, Math.min(itemDiscModal.itemValue, Number(itemDiscModal.discAmt) || 0));
              updateTab((t) => ({
                ...t,
                cart: t.cart.map((l) => {
                  if (l.key !== itemDiscModal.lineKey) return l;
                  return {
                    ...l,
                    discPct: Number(pct.toFixed(2)),
                    discAmt: Number(amt.toFixed(2)),
                    total: Math.max(0, itemDiscModal.itemValue - amt),
                  };
                }),
              }));
              setItemDiscModal(null);
            }}
            className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden"
          >
            <div className="bg-[var(--app-primary)] text-white px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Item Discount</h3>
              <button
                type="button"
                onClick={() => setItemDiscModal(null)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="bg-indigo-50 rounded-lg px-3 py-2.5 space-y-1 text-[var(--app-primary)]">
                <div>
                  Item Name: <span className="font-bold">{itemDiscModal.itemName}</span>
                </div>
                <div>
                  Item Value:{' '}
                  <span className="font-bold font-mono-num">
                    {itemDiscModal.itemValue.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Discount %</label>
                  <input
                    autoFocus
                    type="number"
                    step="0.01"
                    value={itemDiscModal.discPct}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const pct = Number(e.target.value) || 0;
                      const amt = (itemDiscModal.itemValue * pct) / 100;
                      setItemDiscModal((m) =>
                        m
                          ? { ...m, discPct: e.target.value, discAmt: String(Number(amt.toFixed(2))) }
                          : null
                      );
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Discount P</label>
                  <input
                    type="number"
                    step="0.01"
                    value={itemDiscModal.discAmt}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const amt = Number(e.target.value) || 0;
                      const pct =
                        itemDiscModal.itemValue > 0 ? (amt / itemDiscModal.itemValue) * 100 : 0;
                      setItemDiscModal((m) =>
                        m
                          ? { ...m, discAmt: e.target.value, discPct: String(Number(pct.toFixed(2))) }
                          : null
                      );
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#c5a443] hover:bg-[#b59436] text-white font-bold rounded-lg cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setItemDiscModal(null)}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 4. BILL TAX MODAL */}
      {billTaxModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextRate = billTaxSelection === 'GST@17%' ? 17 : 0;
              updateTab((t) => ({
                ...t,
                billTaxType: billTaxSelection,
                billTaxRate: nextRate,
              }));
              setBillTaxModalOpen(false);
            }}
            className="bg-white rounded-xl shadow-2xl w-full max-w-xs overflow-hidden"
          >
            <div className="bg-[var(--app-primary)] text-white px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Bill Tax</h3>
              <button
                type="button"
                onClick={() => setBillTaxModalOpen(false)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="bg-indigo-50 rounded-lg px-3 py-2 text-[var(--app-primary)] font-medium">
                Current Tax: <span className="font-bold">{activeTab.billTaxType}</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Tax Type</label>
                <select
                  value={billTaxSelection}
                  onChange={(e) => setBillTaxSelection(e.target.value as BillTaxOption)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[var(--app-primary)]"
                >
                  <option value="None">None</option>
                  <option value="GST@17%">GST@17%</option>
                  <option value="Exempt">Exempt</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#c5a443] hover:bg-[#b59436] text-white font-bold rounded-lg cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setBillTaxModalOpen(false)}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 5. ADDITIONAL DISCOUNT MODAL (Bill Disc) */}
      {billDiscModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const pct = Math.max(0, Math.min(100, Number(billDiscPctInput) || 0));
              const amt = Math.max(0, Math.min(totals.subtotal, Number(billDiscAmtInput) || 0));
              updateTab((t) => ({
                ...t,
                billDiscPct: Number(pct.toFixed(2)),
                billDiscAmt: Number(amt.toFixed(2)),
              }));
              setBillDiscModalOpen(false);
            }}
            className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden"
          >
            <div className="bg-[var(--app-primary)] text-white px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Additional Discount</h3>
              <button
                type="button"
                onClick={() => setBillDiscModalOpen(false)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="space-y-1 text-slate-800">
                <div>
                  Document Number: <span className="font-bold font-mono-num">{activeTab.invNo}</span>
                </div>
                <div>
                  Total: <span className="font-bold font-mono-num">{totals.subtotal.toFixed(2)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Discount %</label>
                  <input
                    autoFocus
                    type="number"
                    step="0.01"
                    value={billDiscPctInput}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const pct = Number(e.target.value) || 0;
                      const amt = (totals.subtotal * pct) / 100;
                      setBillDiscPctInput(e.target.value);
                      setBillDiscAmtInput(String(Number(amt.toFixed(2))));
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Discount P</label>
                  <input
                    type="number"
                    step="0.01"
                    value={billDiscAmtInput}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const amt = Number(e.target.value) || 0;
                      const pct = totals.subtotal > 0 ? (amt / totals.subtotal) * 100 : 0;
                      setBillDiscAmtInput(e.target.value);
                      setBillDiscPctInput(String(Number(pct.toFixed(2))));
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#c5a443] hover:bg-[#b59436] text-white font-bold rounded-lg cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setBillDiscModalOpen(false)}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 6. REMARKS MODAL */}
      {remarksModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateTab((t) => ({ ...t, remarks: remarksDraft }));
              setRemarksModalOpen(false);
            }}
            className="bg-white rounded-xl shadow-2xl w-full max-w-xs overflow-hidden"
          >
            <div className="bg-[var(--app-primary)] text-white px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Remarks</h3>
              <button
                type="button"
                onClick={() => setRemarksModalOpen(false)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Remarks</label>
                <textarea
                  autoFocus
                  rows={4}
                  value={remarksDraft}
                  onChange={(e) => setRemarksDraft(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[var(--app-primary)]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#c5a443] hover:bg-[#b59436] text-white font-bold rounded-lg cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setRemarksModalOpen(false)}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 7. OTHER / CREDIT PAYMENT MODAL */}
      {creditModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="bg-[var(--app-primary)] text-white px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Other/Credit Payment</h3>
              <button
                type="button"
                onClick={() => setCreditModalOpen(false)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4 text-xs">
              <div className="bg-indigo-50 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <label className="font-semibold text-[var(--app-primary)]">Paid Amount</label>
                  <input
                    autoFocus
                    type="number"
                    step="0.01"
                    value={creditPaidInput}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setCreditPaidInput(e.target.value)}
                    className="w-40 px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[var(--app-primary)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bill Note / Remarks
                  </label>
                  <textarea
                    rows={3}
                    value={creditNoteInput}
                    onChange={(e) => setCreditNoteInput(e.target.value)}
                    placeholder="Enter any notes here..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[var(--app-primary)]"
                  />
                </div>
              </div>

              <div className="space-y-2 px-1 text-sm font-semibold">
                <div className="flex items-center justify-between">
                  <span className="text-slate-700">Total Amount:</span>
                  <span className="font-bold font-mono-num text-[var(--app-primary)]">
                    {formatCurrency(biz.currency, totals.grandTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-700">Balance Amount:</span>
                  <span className="font-bold font-mono-num text-[var(--app-primary)]">
                    {formatCurrency(
                      biz.currency,
                      Math.max(0, totals.grandTotal - (Number(creditPaidInput) || 0))
                    )}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    completeSale(
                      'credit',
                      Number(creditPaidInput) || 0,
                      undefined,
                      true,
                      creditNoteInput
                    )
                  }
                  className="px-5 py-2 bg-[#c5a443] hover:bg-[#b59436] text-white font-bold rounded-lg cursor-pointer"
                >
                  Save &amp; Print
                </button>
                <button
                  type="button"
                  onClick={() =>
                    completeSale(
                      'credit',
                      Number(creditPaidInput) || 0,
                      undefined,
                      false,
                      creditNoteInput
                    )
                  }
                  className="px-5 py-2 bg-white border border-slate-300 text-slate-900 font-bold rounded-lg cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 8. SETTLE BILL MODAL */}
      {settleOpen && (() => {
        const totalPaid = settleSplits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
        const changeAmt = Math.max(0, totalPaid - totals.grandTotal);
        const balanceAmt = Math.max(0, totals.grandTotal - totalPaid);
        const bankNames = new Set(biz.banks.map((bk) => bk.name));

        const setModeOnFirstOrAdd = (mode: 'Cash' | 'Card' | 'Bank' | 'Cheque') => {
          const resolvedMethod =
            mode === 'Bank' ? biz.banks[0]?.name || 'Bank' : mode;
          setSettleSplits((prev) => {
            if (prev.length === 0) {
              return [
                {
                  id: uid(),
                  method: resolvedMethod,
                  amount: Number(totals.grandTotal.toFixed(2)),
                  reference: '',
                },
              ];
            }
            return prev.map((sp, idx) =>
              idx === 0 ? { ...sp, method: resolvedMethod } : sp
            );
          });
        };

        const firstMethod = settleSplits[0]?.method || 'Cash';
        const activeTile: 'Cash' | 'Card' | 'Bank' | 'Cheque' =
          firstMethod === 'Bank' || bankNames.has(firstMethod)
            ? 'Bank'
            : firstMethod === 'Card'
              ? 'Card'
              : firstMethod === 'Cheque'
                ? 'Cheque'
                : 'Cash';

        return (
          <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
              <div className="bg-[var(--app-primary)] text-white px-5 py-3 flex items-center justify-between">
                <h3 className="text-sm font-bold">Settle Bill</h3>
                <button
                  type="button"
                  onClick={() => setSettleOpen(false)}
                  className="text-indigo-200 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <div className="bg-slate-50 rounded-xl border border-slate-200 py-4 text-center">
                  <div className="text-slate-500 font-medium">Total Amount</div>
                  <div className="text-2xl font-bold font-mono-num text-[var(--app-primary)] mt-1">
                    {formatCurrency(biz.currency, totals.grandTotal)}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'Cash', bg: 'bg-[#00b140]', icon: <Banknote className="w-4 h-4" /> },
                      { id: 'Card', bg: 'bg-[#2b7fff]', icon: <CreditCard className="w-4 h-4" /> },
                      { id: 'Bank', bg: 'bg-[#a855f7]', icon: <Landmark className="w-4 h-4" /> },
                      { id: 'Cheque', bg: 'bg-[#f97316]', icon: <FileText className="w-4 h-4" /> },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModeOnFirstOrAdd(m.id)}
                      className={`${m.bg} text-white rounded-xl py-3 flex flex-col items-center justify-center gap-1 font-bold cursor-pointer transition-all ${
                        activeTile === m.id
                          ? 'ring-2 ring-[var(--app-primary)] ring-offset-2'
                          : 'opacity-90 hover:opacity-100'
                      }`}
                    >
                      {m.icon}
                      <span>{m.id}</span>
                    </button>
                  ))}
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {settleSplits.map((sp) => (
                    <div
                      key={sp.id}
                      className="p-2.5 border border-slate-200 rounded-xl bg-white space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <select
                          value={sp.method}
                          onChange={(e) =>
                            setSettleSplits((prev) =>
                              prev.map((x) =>
                                x.id === sp.id ? { ...x, method: e.target.value } : x
                              )
                            )
                          }
                          className="flex-1 min-w-0 px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-medium text-slate-900 focus:outline-none focus:border-[var(--app-primary)]"
                        >
                          <option value="Cash">Cash</option>
                          <option value="Card">Card</option>
                          <option value="Cheque">Cheque</option>
                          <optgroup label="Bank Accounts">
                            {biz.banks.length > 0 ? (
                              biz.banks.map((bk) => (
                                <option key={bk.id} value={bk.name}>
                                  {bk.name}
                                </option>
                              ))
                            ) : (
                              <option value="Bank">Bank</option>
                            )}
                          </optgroup>
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          value={sp.amount}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            setSettleSplits((prev) =>
                              prev.map((x) =>
                                x.id === sp.id
                                  ? { ...x, amount: Number(e.target.value) || 0 }
                                  : x
                              )
                            )
                          }
                          className="w-28 px-2.5 py-2 text-right text-xs font-bold font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-[var(--app-primary)]"
                        />
                        {settleSplits.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSettleSplits((prev) => prev.filter((x) => x.id !== sp.id))
                            }
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        value={sp.reference || ''}
                        onChange={(e) =>
                          setSettleSplits((prev) =>
                            prev.map((x) =>
                              x.id === sp.id ? { ...x, reference: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Reference / Transaction No. (optional)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[var(--app-primary)]"
                      />
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setSettleSplits((prev) => [
                      ...prev,
                      { id: uid(), method: biz.banks[0]?.name || 'Card', amount: balanceAmt, reference: '' },
                    ])
                  }
                  className="text-xs font-bold text-[var(--app-primary)] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Split Payment (Add Another Mode)
                </button>

                <div className="border-t border-slate-200 pt-3 space-y-1">
                  <div className="flex items-center justify-between text-sm font-bold">
                    <span className="text-slate-600">Total Paid</span>
                    <span className="font-mono-num text-slate-900">
                      {formatCurrency(biz.currency, totalPaid)}
                    </span>
                  </div>
                  {changeAmt > 0.01 && (
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-600">
                      <span>Change Return</span>
                      <span className="font-mono-num">{formatCurrency(biz.currency, changeAmt)}</span>
                    </div>
                  )}
                  {balanceAmt > 0.01 && (
                    <div className="flex items-center justify-between text-xs font-bold text-amber-600">
                      <span>Remaining Balance</span>
                      <span className="font-mono-num">
                        {formatCurrency(biz.currency, balanceAmt)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSettleOpen(false)}
                    className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const mode: 'cash' | 'credit' = balanceAmt > 0.01 ? 'credit' : 'cash';
                      completeSale(mode, totalPaid, settleSplits);
                    }}
                    className="px-5 py-2 text-xs font-bold bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg cursor-pointer"
                  >
                    Confirm Payment
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 9. MANAGE SALESPERSONS MODAL */}
      {staffModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-[var(--app-primary)] text-white px-5 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Manage Salespersons</h3>
              <button
                type="button"
                onClick={() => {
                  setStaffModalOpen(false);
                  setStaffFormOpen(false);
                }}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">
                  {biz.employees.length} salesperson(s)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingStaffId('');
                    setNewStaffName('');
                    setNewStaffPhone('');
                    setNewStaffUserId('');
                    setNewStaffPassword('');
                    setStaffFormOpen((v) => !v);
                  }}
                  className="px-3.5 py-2 bg-[#c5a443] hover:bg-[#b59436] text-white font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add New
                </button>
              </div>

              {staffFormOpen && (
                <form
                  onSubmit={handleSaveStaff}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      autoFocus
                      type="text"
                      required
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      placeholder="Salesperson Name *"
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      value={newStaffPhone}
                      onChange={(e) => setNewStaffPhone(e.target.value)}
                      placeholder="Phone Number"
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-num"
                    />
                    <input
                      type="text"
                      value={newStaffUserId}
                      onChange={(e) => setNewStaffUserId(e.target.value)}
                      placeholder="User ID (e.g. ali01)"
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-num"
                    />
                    <input
                      type="password"
                      required
                      value={newStaffPassword}
                      onChange={(e) => setNewStaffPassword(e.target.value)}
                      placeholder="Shift Password *"
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setStaffFormOpen(false)}
                      className="px-3 py-1 bg-white border border-slate-300 rounded-lg font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1 bg-[var(--app-primary)] text-white rounded-lg font-bold cursor-pointer"
                    >
                      {editingStaffId ? 'Update' : 'Save'}
                    </button>
                  </div>
                </form>
              )}

              <div className="max-h-60 overflow-y-auto space-y-2">
                {biz.employees.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
                    No salesperson added yet. Click &quot;+ Add New&quot;.
                  </div>
                ) : (
                  biz.employees.map((emp) => (
                    <div
                      key={emp.id}
                      className="px-4 py-3 bg-slate-50/70 border border-slate-200/80 rounded-xl flex items-center justify-between"
                    >
                      <div
                        onClick={() =>
                          openShiftAuthForOperator({
                            id: emp.id,
                            name: emp.name,
                            userId: emp.userId || emp.name.toLowerCase().replace(/[^a-z0-9]+/g, ''),
                            phone: emp.phone || '',
                            password: emp.password || '',
                            source: 'staff',
                            roleLabel: emp.role || 'Salesperson',
                          })
                        }
                        className="cursor-pointer flex-1 min-w-0"
                      >
                        <div className="font-bold text-slate-900 uppercase">{emp.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          ID: {emp.userId || '—'} · {emp.phone || emp.role}{' '}
                          {emp.password ? '· Password Protected' : '· No Password'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStaffId(emp.id);
                            setNewStaffName(emp.name);
                            setNewStaffPhone(emp.phone || '');
                            setNewStaffUserId(emp.userId || '');
                            setNewStaffPassword(emp.password || '');
                            setStaffFormOpen(true);
                          }}
                          title="Edit Salesperson"
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStaff(emp.id)}
                          title="Delete Salesperson"
                          className="p-1.5 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStaffModalOpen(false);
                    setStaffFormOpen(false);
                  }}
                  className="px-4 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 10. SALESPERSON SHIFT PASSWORD AUTH MODAL */}
      {shiftAuthModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmStartShift}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden"
          >
            <div className="bg-[var(--app-primary)] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-300" />
                <h3 className="text-sm font-bold">
                  {shiftAuthModal.password ? 'Enter Password to Start Shift' : 'Set Shift Password'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShiftAuthModal(null)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="font-bold text-slate-900 text-sm">{shiftAuthModal.name}</div>
                <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                  ID: {shiftAuthModal.userId} · {shiftAuthModal.roleLabel}
                </div>
              </div>

              {activeShift && activeShift.salespersonId !== shiftAuthModal.id && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                  Active shift for <strong>{activeShift.salespersonName}</strong> will close automatically once you start this shift.
                </div>
              )}

              {shiftPasswordError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {shiftPasswordError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {shiftAuthModal.password
                    ? 'User Password *'
                    : 'Create Shift Password for This Salesperson *'}
                </label>
                <div className="relative">
                  <input
                    autoFocus
                    type={shiftPasswordShow ? 'text' : 'password'}
                    required
                    value={shiftPasswordInput}
                    onChange={(e) => {
                      setShiftPasswordError('');
                      setShiftPasswordInput(e.target.value);
                    }}
                    placeholder="Enter password..."
                    className="w-full px-3 py-2 pr-9 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[var(--app-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShiftPasswordShow((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {shiftPasswordShow ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShiftAuthModal(null)}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Turn Shift ON</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* CLOSE SHIFT FULL ALL-INVOICE REPORT MODAL */}
      {shiftModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeShift
                    ? `Close Shift Report — ${activeShift.salespersonName}`
                    : "Today's POS Sales Summary (No Active Shift)"}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                  {activeShift
                    ? `ID: ${activeShift.userId || '—'} · Started: ${activeShift.startedAt}`
                    : 'Select a Salesperson with password to turn Shift ON'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShiftModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">Invoices Built</div>
                  <div className="text-lg font-bold font-mono-num text-slate-900 mt-0.5">
                    {shiftReportStats.count}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">Total Items Qty</div>
                  <div className="text-lg font-bold font-mono-num text-slate-900 mt-0.5">
                    {shiftReportStats.totalItems}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">Cash Sale</div>
                  <div className="text-base font-bold font-mono-num text-emerald-700 mt-0.5">
                    {formatCurrency(biz.currency, shiftReportStats.cash)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">Bank / Online</div>
                  <div className="text-base font-bold font-mono-num text-indigo-700 mt-0.5">
                    {formatCurrency(biz.currency, shiftReportStats.onlineBank)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="text-[11px] text-slate-500">Total Shift Sale</div>
                  <div className="text-base font-bold font-mono-num text-[var(--app-sidebar)] mt-0.5">
                    {formatCurrency(biz.currency, shiftReportStats.total)}
                  </div>
                </div>
              </div>

              {/* All Invoices Built in Shift */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-bold text-slate-800">
                    All Shift Invoices ({shiftReportStats.invoices.length})
                  </h4>
                  {shiftReportStats.credit > 0 && (
                    <span className="text-[11px] font-semibold text-amber-700 font-mono-num">
                      Credit / Due: {formatCurrency(biz.currency, shiftReportStats.credit)}
                    </span>
                  )}
                </div>

                {shiftReportStats.invoices.length === 0 ? (
                  <div className="border border-dashed border-slate-200 rounded-lg p-8 text-center text-slate-400">
                    No sale invoices built in this shift yet.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">Invoice No</th>
                          <th className="py-2 px-3">Time</th>
                          <th className="py-2 px-3">Party / Customer</th>
                          <th className="py-2 px-3 text-right">Items</th>
                          <th className="py-2 px-3">Mode</th>
                          <th className="py-2 px-3 text-right">Sale Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {shiftReportStats.invoices.map((inv, idx) => (
                          <tr key={inv.id} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-mono-num text-slate-500">{idx + 1}</td>
                            <td className="py-2 px-3 font-mono-num font-semibold text-slate-900">
                              #{inv.invNo}
                            </td>
                            <td className="py-2 px-3 font-mono-num text-slate-600">
                              {inv.time || inv.date}
                            </td>
                            <td className="py-2 px-3 text-slate-800">{inv.partyName}</td>
                            <td className="py-2 px-3 text-right font-mono-num text-slate-600">
                              {inv.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0)}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-700 capitalize">
                              {inv.paymentSplits && inv.paymentSplits.length > 0
                                ? inv.paymentSplits.map((sp) => sp.method).join(', ')
                                : inv.payMode}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num font-bold text-slate-900">
                              {formatCurrency(biz.currency, inv.grandTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShiftModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg cursor-pointer"
              >
                {activeShift ? 'Keep Shift Open' : 'Close'}
              </button>
              <div className="flex items-center gap-2">
                {activeShift ? (
                  <button
                    type="button"
                    onClick={handleCloseActiveShift}
                    className="px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Close Shift &amp; Lock POS</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShiftModalOpen(false);
                      setSalespersonPopoverOpen(true);
                    }}
                    className="px-4 py-2 text-xs font-bold bg-[var(--app-sidebar)] text-white rounded-lg cursor-pointer"
                  >
                    Select Salesperson to Start Shift
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POS THERMAL RECEIPT PREVIEW MODAL */}
      {receiptInv && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900">POS Receipt</span>
                <select
                  value={thermalWidth}
                  onChange={(e) => setThermalWidth(e.target.value as '80mm' | '58mm')}
                  className="px-2 py-1 text-[11px] border border-slate-200 rounded bg-white"
                >
                  <option value="80mm">80mm Thermal</option>
                  <option value="58mm">58mm Mini</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setReceiptInv(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto bg-slate-100 flex justify-center">
              <div
                className="pos-thermal-sheet bg-white p-3 shadow border border-slate-200 text-[11px] text-black"
                style={{
                  width: thermalWidth === '58mm' ? '230px' : '305px',
                  fontFamily: '"JetBrains Mono", "Consolas", "Courier New", monospace',
                  fontWeight: 500,
                }}
              >
                <div className="text-center border-b border-dashed border-black pb-2 mb-2">
                  <div className="font-bold text-sm uppercase">{receiptInv.firmName || biz.name}</div>
                  {biz.address && <div className="text-[10px]">{biz.address}</div>}
                  {biz.phone && <div className="text-[10px]">Ph: {biz.phone}</div>}
                </div>
                <div className="flex justify-between text-[10px] mb-1">
                  <span><strong>Bill:</strong> {receiptInv.invNo}</span>
                  <span>
                    {receiptInv.date} {receiptInv.time}
                  </span>
                </div>
                <div className="text-[10px] mb-2">Party: <strong>{receiptInv.partyName}</strong></div>
                <table className="w-full border-t border-b border-dashed border-black py-1 mb-2 text-[10px]">
                  <thead>
                    <tr className="border-b border-black font-bold">
                      <th className="text-left py-1">Item</th>
                      <th className="text-right py-1">Qty</th>
                      <th className="text-right py-1">Price</th>
                      <th className="text-right py-1">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receiptInv.lines.map((l, idx) => (
                      <tr key={idx} className="border-b border-dotted border-black/40">
                        <td className="py-1 pr-1 font-semibold">{l.name}</td>
                        <td className="text-right font-mono-num">{l.qty}</td>
                        <td className="text-right font-mono-num">{l.price.toFixed(2)}</td>
                        <td className="text-right font-mono-num font-bold">{l.total.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-between font-bold text-xs">
                  <span>TOTAL</span>
                  <span className="font-mono-num">
                    {formatCurrency(biz.currency, receiptInv.grandTotal)}
                  </span>
                </div>
                <div className="text-center text-[10px] font-semibold mt-2.5 pt-2 border-t border-dashed border-black">
                  Thank you! Visit Again.
                </div>
                <div className="text-center text-[9px] text-slate-400 mt-1.5 pt-1 border-t border-dashed border-slate-300">
                  paper cut here ({thermalWidth} × ~{posThermalHeightMm}mm)
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2 bg-white">
              <button
                type="button"
                onClick={() => setReceiptInv(null)}
                className="px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-bold bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OFF-SCREEN POS THERMAL HEIGHT MEASUREMENT */}
      {receiptInv && (
        <div
          aria-hidden="true"
          className="no-print fixed -left-[9999px] top-0 pointer-events-none"
        >
          <div
            ref={posThermalMeasureRef}
            className="pos-thermal-sheet mx-auto p-2.5 text-[11px] text-black bg-white"
            style={{
              width: thermalWidth === '58mm' ? '58mm' : '80mm',
              fontFamily: '"JetBrains Mono", "Consolas", "Courier New", monospace',
              fontWeight: 500,
            }}
          >
            <div className="text-center border-b border-dashed border-black pb-1.5 mb-1.5">
              <div className="font-bold text-sm uppercase">{receiptInv.firmName || biz.name}</div>
              {biz.address && <div className="text-[10px]">{biz.address}</div>}
              {biz.phone && <div className="text-[10px]">Ph: {biz.phone}</div>}
            </div>
            <div className="flex justify-between text-[10px] mb-1">
              <span><strong>Bill:</strong> {receiptInv.invNo}</span>
              <span>
                {receiptInv.date} {receiptInv.time}
              </span>
            </div>
            <div className="text-[10px] mb-1.5">Party: <strong>{receiptInv.partyName}</strong></div>
            <table className="w-full border-t border-b border-dashed border-black mb-1.5 text-[10px]">
              <thead>
                <tr className="border-b border-black font-bold">
                  <th className="text-left py-1">Item</th>
                  <th className="text-right py-1">Qty</th>
                  <th className="text-right py-1">Price</th>
                  <th className="text-right py-1">Total</th>
                </tr>
              </thead>
              <tbody>
                {receiptInv.lines.map((l, idx) => (
                  <tr key={idx}>
                    <td className="py-0.5 pr-1 font-semibold">{l.name}</td>
                    <td className="text-right font-mono-num">{l.qty}</td>
                    <td className="text-right font-mono-num">{l.price.toFixed(2)}</td>
                    <td className="text-right font-mono-num font-bold">{l.total.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-between font-bold text-xs">
              <span>TOTAL</span>
              <span className="font-mono-num">
                {formatCurrency(biz.currency, receiptInv.grandTotal)}
              </span>
            </div>
            <div className="text-center text-[10px] font-semibold mt-2 pt-1.5 border-t border-dashed border-black">
              Thank you! Visit Again.
            </div>
            <div
              className="pt-[14mm] pb-1 text-center text-[8px] leading-none text-slate-400"
              aria-hidden="true"
            >
              <div className="border-t border-dotted border-black/30 pt-1">· · ·</div>
            </div>
          </div>
        </div>
      )}

      {/* THERMAL PRINT-ONLY MIRROR */}
      {receiptInv && (
        <div className="hidden print-only bg-white">
          <div
            className="pos-thermal-sheet mx-auto p-2.5 text-[11px] text-black bg-white"
            style={{
              width: thermalWidth === '58mm' ? '58mm' : '80mm',
              fontFamily: '"JetBrains Mono", "Consolas", "Courier New", monospace',
              fontWeight: 500,
              WebkitFontSmoothing: 'none',
            }}
          >
            <div className="text-center border-b border-dashed border-black pb-1.5 mb-1.5">
              <div className="font-bold text-sm uppercase">{receiptInv.firmName || biz.name}</div>
              {biz.address && <div className="text-[10px]">{biz.address}</div>}
              {biz.phone && <div className="text-[10px]">Ph: {biz.phone}</div>}
            </div>
            <div className="flex justify-between text-[10px] mb-1">
              <span><strong>Bill:</strong> {receiptInv.invNo}</span>
              <span>
                {receiptInv.date} {receiptInv.time}
              </span>
            </div>
            <div className="text-[10px] mb-1.5">Party: <strong>{receiptInv.partyName}</strong></div>
            <table className="w-full border-t border-b border-dashed border-black mb-1.5 text-[10px]">
              <thead>
                <tr className="border-b border-black font-bold">
                  <th className="text-left py-1">Item</th>
                  <th className="text-right py-1">Qty</th>
                  <th className="text-right py-1">Price</th>
                  <th className="text-right py-1">Total</th>
                </tr>
              </thead>
              <tbody>
                {receiptInv.lines.map((l, idx) => (
                  <tr key={idx}>
                    <td className="py-0.5 pr-1 font-semibold">{l.name}</td>
                    <td className="text-right font-mono-num">{l.qty}</td>
                    <td className="text-right font-mono-num">{l.price.toFixed(2)}</td>
                    <td className="text-right font-mono-num font-bold">{l.total.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-between font-bold text-xs">
              <span>TOTAL</span>
              <span className="font-mono-num">
                {formatCurrency(biz.currency, receiptInv.grandTotal)}
              </span>
            </div>
            <div className="text-center text-[10px] font-semibold mt-2 pt-1.5 border-t border-dashed border-black">
              Thank you! Visit Again.
            </div>
            <div
              className="pt-[14mm] pb-1 text-center text-[8px] leading-none text-slate-400"
              aria-hidden="true"
            >
              <div className="border-t border-dotted border-black/30 pt-1">· · ·</div>
            </div>
          </div>
        </div>
      )}

      {/* INLINE ADD CUSTOMER MODAL */}
      {partyModalOpen && (
        <PartyFormModal
          biz={biz}
          editingParty={null}
          onUpdateBiz={onUpdateBiz}
          onClose={() => setPartyModalOpen(false)}
          onSaved={(newPartyId) => setPendingPartyId(newPartyId)}
        />
      )}

      <CameraBarcodeScannerModal
        open={cameraScannerOpen}
        title="POS Mobile Barcode Scanner"
        subtitle="Scan product barcode to add directly to POS cart"
        onDetected={(raw) => {
          const code = raw.trim();
          const q = code.toLowerCase();
          const found =
            biz.items.find((it) => it.code.trim().toLowerCase() === q) ||
            biz.items.find((it) => it.name.trim().toLowerCase() === q);
          if (found) {
            addItemToCart(found);
            showToast(`Added: ${found.name}`, 'ok');
          } else {
            showToast(`No item found for barcode "${code}"`, 'err', code);
          }
        }}
        onClose={() => setCameraScannerOpen(false)}
      />

      <QuickItemSetupModal
        open={quickItemModalCode !== null}
        biz={biz}
        initialCode={quickItemModalCode || ''}
        defaultFirmId={activeTab.firmId}
        onUpdateBiz={onUpdateBiz}
        onNewProductUploaded={onNewProductUploaded}
        onSaved={(newItem) => {
          addItemToCart(newItem);
          showToast(`Created & Added: ${newItem.name}`, 'ok');
          setQuickItemModalCode(null);
        }}
        onClose={() => setQuickItemModalCode(null)}
      />
    </>
  );
};
