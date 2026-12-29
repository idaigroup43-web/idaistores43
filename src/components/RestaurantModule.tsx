import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  FileText,
  Flame,
  LayoutGrid,
  List,
  Maximize2,
  Minimize2,
  MinusCircle,
  Package,
  Phone,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Smartphone,
  Trash2,
  Truck,
  UserPlus,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  InvoiceLine,
  InvoiceRecord,
  ItemRecord,
  KitchenCallAlert,
  PartyRecord,
  PaymentLinkedTxn,
  PaymentRecord,
  PaymentSplit,
  ReportTab,
  RestaurantKotTicket,
  RestaurantMenuItem,
  RestaurantMenuVariant,
  RestaurantOrder,
  RestaurantOrderItem,
  RestaurantOrderType,
  RestaurantRecipeIngredient,
  RestaurantTable,
  RestaurantTableStatus,
} from '../types';
import {
  formatCurrency,
  getDefaultFirm,
  getNextFormattedInvoiceNo,
  nowTimeStr,
  todayStr,
  uid,
} from '../data/store';
import {
  applySavePaymentOutToBiz,
  getInvoiceDirectPaid,
} from '../utils/txAccounting';
import {
  computeRestaurantOrderTotals,
  createDefaultRestaurantMenu,
  createDefaultRestaurantTables,
  DEFAULT_QUICK_KITCHEN_NOTES,
  DEFAULT_RESTAURANT_COOKS,
  DEFAULT_RESTAURANT_WAITERS,
  getRestaurantConfig,
  STARTER_KITCHEN_ITEMS,
} from '../data/restaurantDefaults';
import { buildKitchenScreenUrl } from '../utils/kdsSync';

interface RestaurantModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveInvoice: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onPrintInvoice: (inv: InvoiceRecord, docTitle?: string, autoPrint?: boolean) => void;
  onOpenSettings?: () => void;
  onOpenReports?: (tab: ReportTab) => void;
  onOpenPurchaseBill?: (existingInv?: InvoiceRecord) => void;
  onOpenAllPurchases?: () => void;
  kitchenCallAlerts?: KitchenCallAlert[];
  onDismissCallAlert?: (id: string) => void;
  onClearAllCallAlerts?: () => void;
}

type RestaurantTab = 'tables' | 'pos' | 'kitchen' | 'menu' | 'purchases' | 'orders';

const TABLE_STATUS_META: Record<
  RestaurantTableStatus,
  { label: string; border: string; bg: string; text: string }
> = {
  available: {
    label: 'Available',
    border: 'border-emerald-200 hover:border-emerald-400',
    bg: 'bg-white',
    text: 'text-emerald-700',
  },
  occupied: {
    label: 'Occupied',
    border: 'border-amber-300 hover:border-amber-400',
    bg: 'bg-amber-50/40',
    text: 'text-amber-700',
  },
  reserved: {
    label: 'Reserved',
    border: 'border-sky-300 hover:border-sky-400',
    bg: 'bg-sky-50/40',
    text: 'text-sky-700',
  },
  billing: {
    label: 'Bill Printed',
    border: 'border-rose-300 hover:border-rose-400',
    bg: 'bg-rose-50/40',
    text: 'text-rose-700',
  },
};

function createNextSequentialNo(prefix: string, existingNos: string[], startAt = 1001): string {
  const maxNum = existingNos.reduce((max, raw) => {
    const digits = Number(String(raw || '').replace(/\D+/g, ''));
    return Number.isFinite(digits) && digits > max ? digits : max;
  }, startAt - 1);
  return `${prefix}${maxNum + 1}`;
}

function playKitchenReadyBell() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // ignore WebAudio restrictions
  }
}

function formatElapsedMinutes(createdTimestamp?: number, createdAt?: string): string {
  if (createdTimestamp && Number.isFinite(createdTimestamp)) {
    const diffMin = Math.max(0, Math.floor((Date.now() - createdTimestamp) / 60000));
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m`;
    const hrs = Math.floor(diffMin / 60);
    return `${hrs}h ${diffMin % 60}m`;
  }
  return createdAt || '';
}

function printKotAndClose(onCloseModal: () => void) {
  let closed = false;
  let fallbackTimer: number | undefined;

  const finish = () => {
    if (closed) return;
    closed = true;
    if (fallbackTimer) window.clearTimeout(fallbackTimer);
    window.removeEventListener('afterprint', finish);
    window.removeEventListener('focus', onFocusReturn);
    onCloseModal();
  };

  const onFocusReturn = () => {
    window.setTimeout(finish, 220);
  };

  window.addEventListener('afterprint', finish, { once: true });
  window.addEventListener('focus', onFocusReturn, { once: true });
  window.print();
  // Synchronous print() returns after the print dialog closes in desktop browsers; auto-close immediately
  fallbackTimer = window.setTimeout(finish, 180);
}

export const RestaurantModule: React.FC<RestaurantModuleProps> = ({
  biz,
  onUpdateBiz,
  onSaveInvoice,
  onPrintInvoice,
  onOpenSettings,
  onOpenReports,
  onOpenPurchaseBill,
  onOpenAllPurchases,
  kitchenCallAlerts = [],
  onDismissCallAlert,
  onClearAllCallAlerts,
}) => {
  const config = useMemo(() => getRestaurantConfig(biz), [biz]);
  const waiters = useMemo(
    () =>
      biz.restaurantWaiters && biz.restaurantWaiters.length > 0
        ? biz.restaurantWaiters
        : DEFAULT_RESTAURANT_WAITERS,
    [biz.restaurantWaiters]
  );
  const cooks = useMemo(
    () =>
      config.cooks && config.cooks.length > 0
        ? config.cooks
        : DEFAULT_RESTAURANT_COOKS,
    [config.cooks]
  );

  // Auto-seed starter tables & menu once if undefined
  useEffect(() => {
    if (biz.restaurantTables === undefined || biz.restaurantMenu === undefined) {
      onUpdateBiz((b) => ({
        ...b,
        restaurantTables:
          b.restaurantTables !== undefined ? b.restaurantTables : createDefaultRestaurantTables(),
        restaurantMenu:
          b.restaurantMenu !== undefined ? b.restaurantMenu : createDefaultRestaurantMenu(b.currency),
        restaurantWaiters:
          b.restaurantWaiters && b.restaurantWaiters.length > 0
            ? b.restaurantWaiters
            : [...DEFAULT_RESTAURANT_WAITERS],
      }));
    }
  }, [biz.restaurantTables, biz.restaurantMenu, onUpdateBiz]);

  const tables = useMemo(() => biz.restaurantTables || [], [biz.restaurantTables]);
  const menu = useMemo(() => biz.restaurantMenu || [], [biz.restaurantMenu]);
  const orders = useMemo(() => biz.restaurantOrders || [], [biz.restaurantOrders]);
  const kots = useMemo(() => biz.restaurantKots || [], [biz.restaurantKots]);

  const [activeTab, setActiveTab] = useState<RestaurantTab>('tables');
  const [notice, setNotice] = useState('');

  // Floor Plan filters & modals
  const [zoneFilter, setZoneFilter] = useState<string>('All');
  const [tableStatusFilter, setTableStatusFilter] = useState<'all' | RestaurantTableStatus>('all');
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [tableForm, setTableForm] = useState<{
    name: string;
    zone: string;
    capacity: number;
    shape: 'square' | 'round' | 'booth';
  }>({
    name: '',
    zone: config.floorZones[0] || 'Main Hall',
    capacity: 4,
    shape: 'square',
  });

  // Reservation & Transfer Modals
  const [reserveTableTarget, setReserveTableTarget] = useState<RestaurantTable | null>(null);
  const [reserveName, setReserveName] = useState('');
  const [reservePhone, setReservePhone] = useState('');
  const [reserveTime, setReserveTime] = useState('19:30');
  const [reserveGuests, setReserveGuests] = useState(4);

  const [transferSourceTable, setTransferSourceTable] = useState<RestaurantTable | null>(null);
  const [transferTargetTableId, setTransferTargetTableId] = useState('');

  // POS Active Order state
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCategoryFilter, setMenuCategoryFilter] = useState('All');
  const [showStockCatalog, setShowStockCatalog] = useState(false);
  const [variantPickerItem, setVariantPickerItem] = useState<RestaurantMenuItem | null>(null);
  const [noteEditingItemId, setNoteEditingItemId] = useState<string | null>(null);
  const [noteInputVal, setNoteInputVal] = useState('');

  // Draft Order fields (for new unsaved order or live bound order)
  const [draftOrderType, setDraftOrderType] = useState<RestaurantOrderType>(config.defaultOrderType);
  const [draftTableId, setDraftTableId] = useState<string>('');
  const [draftGuestCount, setDraftGuestCount] = useState<number>(2);
  const [draftWaiter, setDraftWaiter] = useState<string>(waiters[0] || 'Counter Self-Service');
  const [draftCustomerId, setDraftCustomerId] = useState<string>('');
  const [draftCustomerName, setDraftCustomerName] = useState<string>('Walk-in Guest');
  const [draftCustomerPhone, setDraftCustomerPhone] = useState<string>('');
  const [draftDeliveryAddress, setDraftDeliveryAddress] = useState<string>('');
  const [draftDeliveryRider, setDraftDeliveryRider] = useState<string>('');
  const [draftDiscountPct, setDraftDiscountPct] = useState<number>(0);
  const [draftItems, setDraftItems] = useState<RestaurantOrderItem[]>([]);
  const [draftOrderNote, setDraftOrderNote] = useState<string>('');
  const [draftPriority, setDraftPriority] = useState<'Normal' | 'Rush'>('Normal');

  // Settle & Billing Modal
  const [settleModalOrder, setSettleModalOrder] = useState<RestaurantOrder | null>(null);
  const [settlePayMode, setSettlePayMode] = useState<'cash' | 'bank' | 'credit' | 'split'>('cash');
  const [settleBankName, setSettleBankName] = useState<string>(biz.banks[0]?.name || 'Bank');
  const [settlePartyId, setSettlePartyId] = useState<string>('');
  const [settleCashAmt, setSettleCashAmt] = useState<string>('');
  const [settleBankAmt, setSettleBankAmt] = useState<string>('');
  const [settleCashTendered, setSettleCashTendered] = useState<string>('');
  const [settleDiscountAmt, setSettleDiscountAmt] = useState<string>('0');

  // KOT Print Modal (single or batch)
  const [kotSlipPreview, setKotSlipPreview] = useState<RestaurantKotTicket | null>(null);
  const [kotBatchSlipPreview, setKotBatchSlipPreview] = useState<RestaurantKotTicket[] | null>(null);

  // Kitchen Display Filters & Cook State
  const [kitchenStationFilter, setKitchenStationFilter] = useState('All');
  const [kitchenStatusFilter, setKitchenStatusFilter] = useState<
    'active' | 'pending' | 'preparing' | 'ready' | 'served'
  >('active');
  const [kitchenViewMode, setKitchenViewMode] = useState<'board' | 'cards' | 'table'>('board');
  const [activeCook, setActiveCook] = useState<string>(cooks[0] || DEFAULT_RESTAURANT_COOKS[0]);
  const [kdsFullscreen, setKdsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(config.soundAlerts !== false);
  const [kdsLinkModalOpen, setKdsLinkModalOpen] = useState(false);
  const [kdsLinkStation, setKdsLinkStation] = useState<string>('All');
  const [kdsQrDataUrl, setKdsQrDataUrl] = useState<string>('');
  const [kdsLinkCopied, setKdsLinkCopied] = useState(false);
  const [, setTimerTick] = useState(0);

  const activeKdsShareUrl = useMemo(
    () => buildKitchenScreenUrl(biz.id, kdsLinkStation),
    [biz.id, kdsLinkStation]
  );

  useEffect(() => {
    if (!kdsLinkModalOpen) return;
    let cancelled = false;
    QRCode.toDataURL(activeKdsShareUrl, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setKdsQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setKdsQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [kdsLinkModalOpen, activeKdsShareUrl]);

  // Menu Management state
  const [menuMgmtSearch, setMenuMgmtSearch] = useState('');
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenuId, setEditingMenuId] = useState<string | null>(null);
  const [menuForm, setMenuForm] = useState<{
    name: string;
    code: string;
    category: string;
    kitchenStation: string;
    price: number;
    costPrice: number;
    prepMinutes: number;
    available: boolean;
    linkedItemId: string;
    variants: RestaurantMenuVariant[];
    ingredients: RestaurantRecipeIngredient[];
  }>({
    name: '',
    code: '',
    category: 'Main Course',
    kitchenStation: config.kitchenStations[0] || 'Main Kitchen',
    price: 0,
    costPrice: 0,
    prepMinutes: 15,
    available: true,
    linkedItemId: '',
    variants: [],
    ingredients: [],
  });

  // Kitchen Purchase, Supplier & Ledger state
  const [purchasePeriodFilter, setPurchasePeriodFilter] = useState<'today' | 'month' | 'all'>('month');
  const [purchaseSubTab, setPurchaseSubTab] = useState<'stock_bills' | 'suppliers' | 'ledger'>('stock_bills');
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [selectedLedgerSupplierId, setSelectedLedgerSupplierId] = useState('');
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState<{
    date: string;
    dueDate: string;
    partyId: string;
    payMode: 'cash' | 'petty_cash' | 'bank' | 'credit';
    bankName: string;
    pettyCashName: string;
    paidAmount: string;
    notes: string;
    lines: {
      rowId: string;
      itemId: string;
      name: string;
      unit: string;
      qty: number;
      price: number;
    }[];
  }>({
    date: todayStr(),
    dueDate: '',
    partyId: '',
    payMode: 'credit',
    bankName: biz.banks[0]?.name || 'Bank',
    pettyCashName: (biz.pettyCashWallets || [])[0]?.name || 'Petty Cash',
    paidAmount: '0',
    notes: '',
    lines: [],
  });
  const [quickSupplierOpen, setQuickSupplierOpen] = useState(false);
  const [quickSupName, setQuickSupName] = useState('');
  const [quickSupPhone, setQuickSupPhone] = useState('');
  const [quickSupAddress, setQuickSupAddress] = useState('');

  // Full Add / Edit Kitchen Supplier Modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supplierForm, setSupplierForm] = useState<{
    name: string;
    phone: string;
    billingAddress: string;
    creditDays: string;
    openingBalance: string;
    notes: string;
  }>({
    name: '',
    phone: '',
    billingAddress: '',
    creditDays: '15',
    openingBalance: '0',
    notes: '',
  });

  // Supplier Payment Out Modal (Settle Credit Bills / Ledger Payable)
  const [payOutModalOpen, setPayOutModalOpen] = useState(false);
  const [payOutForm, setPayOutForm] = useState<{
    date: string;
    partyId: string;
    amount: string;
    payMode: 'cash' | 'bank' | 'petty_cash';
    bankName: string;
    pettyCashName: string;
    reference: string;
    note: string;
    linkedBillAmounts: Record<string, number>;
  }>({
    date: todayStr(),
    partyId: '',
    amount: '0',
    payMode: 'cash',
    bankName: biz.banks[0]?.name || 'Bank',
    pettyCashName: (biz.pettyCashWallets || [])[0]?.name || 'Petty Cash',
    reference: '',
    note: '',
    linkedBillAmounts: {},
  });

  const [quickItemOpen, setQuickItemOpen] = useState(false);
  const [quickItemName, setQuickItemName] = useState('');
  const [quickItemUnit, setQuickItemUnit] = useState('KG');
  const [quickItemBuy, setQuickItemBuy] = useState('0');
  const [quickItemMin, setQuickItemMin] = useState('5');
  const [wastageTargetItem, setWastageTargetItem] = useState<ItemRecord | null>(null);
  const [wastageQty, setWastageQty] = useState('1');
  const [wastageNote, setWastageNote] = useState('Kitchen spoilage / wastage');

  // Orders History filters
  const [ordersSearch, setOrdersSearch] = useState('');
  const [ordersStatusFilter, setOrdersStatusFilter] = useState<
    'all' | 'open' | 'billed' | 'cancelled'
  >('all');

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3800);
  };

  // Refresh elapsed kitchen timers every 30s
  useEffect(() => {
    const id = window.setInterval(() => setTimerTick((t) => t + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Watch for newly READY KOTs (including cross-tab updates) to alert Counter with bell sound
  const readyKotIdsRef = useRef<Set<string>>(
    new Set(kots.filter((k) => k.status === 'ready').map((k) => k.id))
  );
  useEffect(() => {
    const currentReady = kots.filter((k) => k.status === 'ready');
    const newlyReady = currentReady.filter((k) => !readyKotIdsRef.current.has(k.id));
    if (newlyReady.length > 0 && soundEnabled) {
      playKitchenReadyBell();
    }
    readyKotIdsRef.current = new Set(currentReady.map((k) => k.id));
  }, [kots, soundEnabled]);

  const activeOrder = useMemo(
    () => (activeOrderId ? orders.find((o) => o.id === activeOrderId) || null : null),
    [activeOrderId, orders]
  );

  // Keep POS draft item kitchen status synchronized when Kitchen updates KOTs
  useEffect(() => {
    if (!activeOrder) return;
    setDraftItems((prev) => {
      let changed = false;
      const orderItemMap = new Map(activeOrder.items.map((it) => [it.id, it]));
      const next = prev.map((it) => {
        const remote = orderItemMap.get(it.id);
        if (remote && (remote.status !== it.status || remote.kotSentQty !== it.kotSentQty)) {
          changed = true;
          return {
            ...it,
            status: remote.status,
            kotSentQty: Math.max(it.kotSentQty, remote.kotSentQty),
          };
        }
        return it;
      });
      return changed ? next : prev;
    });
  }, [activeOrder]);

  // Sync draft state whenever switching to an existing activeOrder
  const loadOrderIntoPos = (order: RestaurantOrder) => {
    setActiveOrderId(order.id);
    setDraftOrderType(order.orderType);
    setDraftTableId(order.tableId || '');
    setDraftGuestCount(order.guestCount || 2);
    setDraftWaiter(order.waiterName || waiters[0] || '');
    setDraftCustomerId(order.customerId || '');
    setDraftCustomerName(order.customerName || 'Walk-in Guest');
    setDraftCustomerPhone(order.customerPhone || '');
    setDraftDeliveryAddress(order.deliveryAddress || '');
    setDraftDeliveryRider(order.deliveryRider || '');
    setDraftDiscountPct(order.discountPct || 0);
    setDraftItems(order.items.map((it) => ({ ...it })));
    setDraftOrderNote(order.notes || '');
    setActiveTab('pos');
  };

  const startNewPosOrder = (
    orderType: RestaurantOrderType,
    table?: RestaurantTable,
    guestOverrides?: { name?: string; phone?: string; guests?: number }
  ) => {
    setActiveOrderId(null);
    setDraftOrderType(orderType);
    setDraftTableId(table?.id || '');
    setDraftGuestCount(guestOverrides?.guests || table?.capacity || 2);
    setDraftWaiter(waiters[0] || 'Counter Self-Service');
    setDraftCustomerId('');
    setDraftCustomerName(
      guestOverrides?.name ||
        (orderType === 'Dine-In'
          ? table
            ? `${table.name} Guest`
            : 'Dine-In Guest'
          : orderType === 'Takeaway'
            ? 'Takeaway Counter'
            : 'Delivery Customer')
    );
    setDraftCustomerPhone(guestOverrides?.phone || '');
    setDraftDeliveryAddress('');
    setDraftDeliveryRider(waiters[0] || '');
    setDraftDiscountPct(0);
    setDraftItems([]);
    setDraftOrderNote('');
    setActiveTab('pos');
  };

  const draftTotals = useMemo(
    () =>
      computeRestaurantOrderTotals({
        items: draftItems,
        orderType: draftOrderType,
        discountPct: draftDiscountPct,
        config,
      }),
    [draftItems, draftOrderType, draftDiscountPct, config]
  );

  const unsentItemCount = useMemo(
    () =>
      draftItems.reduce((sum, it) => sum + Math.max(0, it.qty - it.kotSentQty), 0),
    [draftItems]
  );

  // KPI metrics
  const today = todayStr();
  const dashboardStats = useMemo(() => {
    const todayOrders = orders.filter((o) => o.date === today && o.status !== 'cancelled');
    const billedToday = todayOrders.filter((o) => o.status === 'billed');
    const todayRevenue = billedToday.reduce((s, o) => s + o.grandTotal, 0);
    const dineInRev = billedToday
      .filter((o) => o.orderType === 'Dine-In')
      .reduce((s, o) => s + o.grandTotal, 0);
    const otherRev = todayRevenue - dineInRev;
    const estCost = billedToday.reduce(
      (s, o) => s + o.items.reduce((ls, li) => ls + li.qty * (li.costPrice || 0), 0),
      0
    );
    const occupiedCount = tables.filter(
      (t) => t.status === 'occupied' || t.status === 'billing'
    ).length;
    const activeKotsCount = kots.filter((k) => k.status !== 'served').length;
    return {
      occupiedCount,
      totalTables: tables.length,
      activeKotsCount,
      todayRevenue,
      dineInRev,
      otherRev,
      estProfit: Math.max(0, todayRevenue - estCost),
    };
  }, [orders, tables, kots, today]);

  // Menu Categories & filtered list
  const menuCategories = useMemo(() => {
    const cats = Array.from(new Set(menu.map((m) => m.category).filter(Boolean)));
    return ['All', ...cats];
  }, [menu]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menu.filter((m) => {
      if (menuCategoryFilter !== 'All' && m.category !== menuCategoryFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.code || '').toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [menu, menuSearch, menuCategoryFilter]);

  const filteredStockItems = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return biz.items.filter((it) => {
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        (it.code || '').toLowerCase().includes(q)
      );
    });
  }, [biz.items, menuSearch]);

  const computeRecipeCost = (ingredients?: RestaurantRecipeIngredient[]): number => {
    if (!ingredients || ingredients.length === 0) return 0;
    const itemMap = new Map(biz.items.map((it) => [it.id, it]));
    return Number(
      ingredients
        .reduce((sum, ing) => {
          const item = itemMap.get(ing.itemId);
          return sum + (Number(item?.buyPrice) || 0) * (Number(ing.qtyPerDish) || 0);
        }, 0)
        .toFixed(2)
    );
  };

  // Add item to current POS draft
  const handleAddMenuItemToDraft = (
    item: RestaurantMenuItem,
    variant?: RestaurantMenuVariant
  ) => {
    if (!item.available) {
      flashNotice(`${item.name} is marked Sold Out (Unavailable).`);
      return;
    }
    const unitPrice = variant ? variant.price : item.price;
    const variantName = variant ? variant.name : undefined;
    const recipeCost = computeRecipeCost(item.ingredients);
    const linkedCost = item.linkedItemId
      ? Number(biz.items.find((x) => x.id === item.linkedItemId)?.buyPrice) || 0
      : 0;
    const resolvedCost = item.costPrice > 0 ? item.costPrice : recipeCost || linkedCost || 0;

    setDraftItems((prev) => {
      const idx = prev.findIndex(
        (x) => x.menuItemId === item.id && (x.variantName || '') === (variantName || '') && !x.note
      );
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      }
      const nextLine: RestaurantOrderItem = {
        id: uid(),
        menuItemId: item.id,
        linkedItemId: item.linkedItemId,
        name: item.name,
        variantName,
        kitchenStation: item.kitchenStation || config.kitchenStations[0] || 'Main Kitchen',
        qty: 1,
        price: unitPrice,
        costPrice: resolvedCost,
        kotSentQty: 0,
        status: 'pending',
      };
      return [...prev, nextLine];
    });
  };

  const handleAddBusinessItemToDraft = (itemId: string) => {
    const invItem = biz.items.find((i) => i.id === itemId);
    if (!invItem) return;
    setDraftItems((prev) => {
      const idx = prev.findIndex((x) => x.linkedItemId === invItem.id && !x.note);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      }
      return [
        ...prev,
        {
          id: uid(),
          menuItemId: `inv-${invItem.id}`,
          linkedItemId: invItem.id,
          name: invItem.name,
          kitchenStation: config.kitchenStations[0] || 'Main Kitchen',
          qty: 1,
          price: invItem.sellPrice || 0,
          costPrice: invItem.buyPrice || 0,
          kotSentQty: 0,
          status: 'pending',
        },
      ];
    });
  };

  // Persist current draft as an Order (creates or updates RestaurantOrder + binds Table)
  const persistDraftOrder = (
    overrideItems?: RestaurantOrderItem[],
    overrideStatus?: RestaurantOrder['status']
  ): RestaurantOrder => {
    const targetItems = overrideItems || draftItems;
    const totals = computeRestaurantOrderTotals({
      items: targetItems,
      orderType: draftOrderType,
      discountPct: draftDiscountPct,
      config,
    });
    const boundTable =
      draftOrderType === 'Dine-In'
        ? tables.find((t) => t.id === draftTableId)
        : undefined;

    const orderId = activeOrder?.id || uid();
    const orderNo =
      activeOrder?.orderNo ||
      createNextSequentialNo(
        config.billPrefix || 'RES-',
        orders.map((o) => o.orderNo),
        1001
      );

    const nextOrder: RestaurantOrder = {
      id: orderId,
      orderNo,
      date: activeOrder?.date || todayStr(),
      createdAt: activeOrder?.createdAt || nowTimeStr(),
      orderType: draftOrderType,
      tableId: boundTable?.id,
      tableName: boundTable?.name,
      guestCount: draftOrderType === 'Dine-In' ? draftGuestCount : undefined,
      waiterName: draftWaiter,
      customerId: draftCustomerId || undefined,
      customerName: draftCustomerName.trim() || 'Walk-in Guest',
      customerPhone: draftCustomerPhone.trim() || undefined,
      deliveryAddress:
        draftOrderType === 'Delivery' ? draftDeliveryAddress.trim() : undefined,
      deliveryRider:
        draftOrderType === 'Delivery' ? draftDeliveryRider.trim() : undefined,
      status: overrideStatus || activeOrder?.status || 'open',
      items: targetItems,
      subtotal: totals.subtotal,
      discountPct: draftDiscountPct,
      discountAmt: totals.discountAmt,
      serviceChargeAmt: totals.serviceChargeAmt,
      packagingAmt: totals.packagingAmt,
      deliveryFeeAmt: totals.deliveryFeeAmt,
      taxAmt: totals.taxAmt,
      grandTotal: totals.grandTotal,
      paidAmount: activeOrder?.paidAmount || 0,
      payMode: activeOrder?.payMode || 'cash',
      notes: draftOrderNote.trim() || undefined,
    };

    onUpdateBiz((b) => {
      const existingOrders = b.restaurantOrders || [];
      const exists = existingOrders.some((o) => o.id === nextOrder.id);
      const updatedOrders = exists
        ? existingOrders.map((o) => (o.id === nextOrder.id ? nextOrder : o))
        : [nextOrder, ...existingOrders];

      const updatedTables = (b.restaurantTables || []).map((t) => {
        // Release old table if order switched table
        if (t.activeOrderId === nextOrder.id && t.id !== boundTable?.id) {
          return { ...t, status: 'available' as const, activeOrderId: undefined, guestCount: undefined };
        }
        if (boundTable && t.id === boundTable.id) {
          return {
            ...t,
            status: (t.status === 'billing' ? 'billing' : 'occupied') as RestaurantTableStatus,
            activeOrderId: nextOrder.id,
            guestCount: draftGuestCount,
            reservationName: undefined,
            reservationPhone: undefined,
            reservationTime: undefined,
          };
        }
        return t;
      });

      return {
        ...b,
        restaurantOrders: updatedOrders,
        restaurantTables: updatedTables,
      };
    });

    setActiveOrderId(nextOrder.id);
    return nextOrder;
  };

  // Send KOT for newly added / unsent quantities — splits automatically by Kitchen Station!
  const handleSendKot = () => {
    if (draftItems.length === 0) {
      flashNotice('Add at least one dish before sending KOT.');
      return;
    }
    if (draftOrderType === 'Dine-In' && !draftTableId) {
      flashNotice('Please select a dining table for Dine-In order.');
      return;
    }

    const deltaItems = draftItems
      .map((it) => ({ item: it, delta: it.qty - it.kotSentQty }))
      .filter((x) => x.delta > 0);

    if (deltaItems.length === 0) {
      flashNotice('All current items are already sent to kitchen.');
      return;
    }

    const updatedItems: RestaurantOrderItem[] = draftItems.map((it) => ({
      ...it,
      kotSentQty: it.qty,
      status: it.status === 'served' ? 'served' : 'pending',
    }));

    const savedOrder = persistDraftOrder(updatedItems, 'kot_sent');
    setDraftItems(updatedItems);

    // Group unsent items by Kitchen Station (Main Kitchen, BBQ & Grill, Tandoor, Fast Food, Beverages & Bar)
    const groupedByStation = new Map<string, { item: RestaurantOrderItem; delta: number }[]>();
    for (const entry of deltaItems) {
      const station = entry.item.kitchenStation || config.kitchenStations[0] || 'Main Kitchen';
      const arr = groupedByStation.get(station) || [];
      arr.push(entry);
      groupedByStation.set(station, arr);
    }

    const menuById = new Map(menu.map((m) => [m.id, m]));
    const baseKotDigits = kots.reduce((max, raw) => {
      const digits = Number(String(raw.kotNo || '').replace(/\D+/g, ''));
      return Number.isFinite(digits) && digits > max ? digits : max;
    }, 100);
    const prefix = config.kotPrefix || 'KOT-';
    const batchNo = `${prefix}${baseKotDigits + 1}`;
    const nowTs = Date.now();
    const nowClock = nowTimeStr();

    const newKots: RestaurantKotTicket[] = [];
    let seqOffset = 1;
    groupedByStation.forEach((entries, station) => {
      const kotNo = `${prefix}${baseKotDigits + seqOffset}`;
      seqOffset += 1;
      newKots.push({
        id: uid(),
        kotNo,
        kotBatchNo: batchNo,
        orderId: savedOrder.id,
        orderNo: savedOrder.orderNo,
        tableName: savedOrder.tableName || savedOrder.orderType,
        orderType: savedOrder.orderType,
        waiterName: savedOrder.waiterName,
        kitchenStation: station,
        priority: draftPriority,
        createdAt: nowClock,
        createdTimestamp: nowTs,
        counterAcknowledged: false,
        status: 'pending',
        items: entries.map(({ item, delta }) => ({
          orderItemId: item.id,
          name: item.name,
          variantName: item.variantName,
          station,
          qty: delta,
          prepMinutes: menuById.get(item.menuItemId)?.prepMinutes || 15,
          note: item.note,
          isAddon: item.kotSentQty > 0,
          done: false,
        })),
      });
    });

    onUpdateBiz((b) => ({
      ...b,
      restaurantKots: [...newKots, ...(b.restaurantKots || [])],
    }));

    const stationNames = Array.from(groupedByStation.keys()).join(', ');
    const totalQty = deltaItems.reduce((s, x) => s + x.delta, 0);
    flashNotice(
      `Sent ${newKots.length} KOT${newKots.length > 1 ? 's' : ''} (${totalQty} items) -> ${stationNames}.`
    );
    setDraftPriority('Normal');
    if (config.kotAutoPrint) {
      if (newKots.length === 1) {
        setKotSlipPreview(newKots[0]);
      } else {
        setKotBatchSlipPreview(newKots);
      }
    }
  };

  // Cook / Kitchen Status Update -> Syncs to Order Items & Alerts Counter when Ready
  const updateKotStatus = (
    kotId: string,
    nextStatus: 'pending' | 'preparing' | 'ready' | 'served',
    cookOverride?: string
  ) => {
    const target = kots.find((k) => k.id === kotId);
    if (!target) return;
    const nowClock = nowTimeStr();
    const assignedCook = cookOverride || target.cookName || activeCook || 'Kitchen Chef';

    onUpdateBiz((b) => {
      const updatedKots: RestaurantKotTicket[] = (b.restaurantKots || []).map((k) => {
        if (k.id !== kotId) return k;
        return {
          ...k,
          status: nextStatus,
          cookName: assignedCook,
          startedAt:
            nextStatus === 'preparing' || nextStatus === 'ready' || nextStatus === 'served'
              ? k.startedAt || nowClock
              : k.startedAt,
          readyAt: nextStatus === 'ready' ? nowClock : k.readyAt,
          servedAt: nextStatus === 'served' ? nowClock : k.servedAt,
          counterAcknowledged: nextStatus === 'ready' ? false : nextStatus === 'served' ? true : k.counterAcknowledged,
          counterAckAt: nextStatus === 'served' ? k.counterAckAt || nowClock : k.counterAckAt,
          items: k.items.map((it) => ({
            ...it,
            done: nextStatus === 'ready' || nextStatus === 'served' ? true : it.done,
          })),
        };
      });

      // Sync Order items & overall Order kitchen status
      const orderKotsAfter = updatedKots.filter((k) => k.orderId === target.orderId);
      const touchedItemIds = new Set(
        target.items.map((x) => x.orderItemId).filter((v): v is string => Boolean(v))
      );

      const updatedOrders: RestaurantOrder[] = (b.restaurantOrders || []).map((o) => {
        if (o.id !== target.orderId) return o;
        const nextItems = o.items.map((oi) => {
          const matchesId = touchedItemIds.size > 0 && touchedItemIds.has(oi.id);
          const matchesFallback =
            touchedItemIds.size === 0 &&
            (oi.kitchenStation === target.kitchenStation ||
              target.items.some((ki) => ki.name === oi.name && (ki.variantName || '') === (oi.variantName || '')));
          if (!matchesId && !matchesFallback) return oi;
          return { ...oi, status: nextStatus };
        });

        let nextOrderStatus = o.status;
        if (o.status !== 'billed' && o.status !== 'cancelled' && orderKotsAfter.length > 0) {
          const hasPendingOrPrep = orderKotsAfter.some(
            (k) => k.status === 'pending' || k.status === 'preparing'
          );
          const hasReady = orderKotsAfter.some((k) => k.status === 'ready');
          const allServed = orderKotsAfter.every((k) => k.status === 'served');
          if (allServed) {
            nextOrderStatus = 'ready';
          } else if (hasReady && !hasPendingOrPrep) {
            nextOrderStatus = 'ready';
          } else if (orderKotsAfter.some((k) => k.status === 'preparing')) {
            nextOrderStatus = 'preparing';
          } else {
            nextOrderStatus = 'kot_sent';
          }
        }
        return { ...o, items: nextItems, status: nextOrderStatus };
      });

      return {
        ...b,
        restaurantKots: updatedKots,
        restaurantOrders: updatedOrders,
      };
    });

    if (nextStatus === 'ready') {
      if (soundEnabled) playKitchenReadyBell();
      flashNotice(
        `READY! ${target.kitchenStation} (${target.kotNo} · ${target.tableName}) — Counter notified.`
      );
    } else if (nextStatus === 'served') {
      flashNotice(`Served & Picked up: ${target.kotNo} (${target.tableName}).`);
    }
  };

  const toggleKotItemDone = (kotId: string, itemIdx: number) => {
    const target = kots.find((k) => k.id === kotId);
    if (!target) return;
    const nowClock = nowTimeStr();
    const nextDone = !target.items[itemIdx]?.done;

    onUpdateBiz((b) => {
      const updatedKots = (b.restaurantKots || []).map((k) => {
        if (k.id !== kotId) return k;
        const nextItems = k.items.map((it, i) => (i === itemIdx ? { ...it, done: nextDone } : it));
        const nextStatus = k.status === 'pending' && nextDone ? 'preparing' : k.status;
        return {
          ...k,
          status: nextStatus,
          cookName: k.cookName || activeCook,
          startedAt: k.startedAt || (nextDone ? nowClock : undefined),
          items: nextItems,
        };
      });
      return { ...b, restaurantKots: updatedKots };
    });
  };

  const acknowledgeReadyKot = (kotId: string) => {
    const nowClock = nowTimeStr();
    onUpdateBiz((b) => ({
      ...b,
      restaurantKots: (b.restaurantKots || []).map((k) =>
        k.id === kotId ? { ...k, counterAcknowledged: true, counterAckAt: nowClock } : k
      ),
    }));
  };

  // Mark Pre-Bill & Open Preview
  const handlePrintPreBill = () => {
    if (draftItems.length === 0) {
      flashNotice('Add dishes to print a pre-bill.');
      return;
    }
    const saved = persistDraftOrder();
    if (saved.tableId) {
      onUpdateBiz((b) => ({
        ...b,
        restaurantTables: (b.restaurantTables || []).map((t) =>
          t.id === saved.tableId ? { ...t, status: 'billing' as const } : t
        ),
      }));
    }
    const preInv: InvoiceRecord = buildInvoiceFromRestaurantOrder(saved, 0, 'cash', []);
    onPrintInvoice(preInv, 'Pre-Bill / Table Check', false);
  };

  const buildInvoiceFromRestaurantOrder = (
    order: RestaurantOrder,
    paidAmount: number,
    payMode: 'cash' | 'credit',
    paymentSplits: PaymentSplit[],
    discountAmtOverride?: number
  ): InvoiceRecord => {
    const firm = getDefaultFirm(biz);
    const lines: InvoiceLine[] = order.items.map((it) => ({
      itemId: it.linkedItemId || '',
      name: `${it.name}${it.variantName ? ` (${it.variantName})` : ''}`,
      qty: it.qty,
      unit: 'SRV',
      price: it.price,
      total: Number((it.qty * it.price).toFixed(2)),
      description: it.note || undefined,
    }));

    if (order.serviceChargeAmt > 0) {
      lines.push({
        itemId: '',
        name: `Service Charge (${config.serviceChargePct}%)`,
        qty: 1,
        unit: 'CHG',
        price: Number(order.serviceChargeAmt.toFixed(2)),
        total: Number(order.serviceChargeAmt.toFixed(2)),
      });
    }
    if (order.packagingAmt > 0) {
      lines.push({
        itemId: '',
        name: 'Takeaway / Packaging Charges',
        qty: 1,
        unit: 'CHG',
        price: Number(order.packagingAmt.toFixed(2)),
        total: Number(order.packagingAmt.toFixed(2)),
      });
    }
    if (order.deliveryFeeAmt > 0) {
      lines.push({
        itemId: '',
        name: 'Delivery Charges',
        qty: 1,
        unit: 'CHG',
        price: Number(order.deliveryFeeAmt.toFixed(2)),
        total: Number(order.deliveryFeeAmt.toFixed(2)),
      });
    }

    const discAmt =
      discountAmtOverride !== undefined ? discountAmtOverride : order.discountAmt;
    const grandTotal = Math.max(
      0,
      order.subtotal -
        discAmt +
        order.serviceChargeAmt +
        order.packagingAmt +
        order.deliveryFeeAmt +
        order.taxAmt
    );
    const status: 'Paid' | 'Unpaid' =
      paidAmount >= grandTotal - 0.01 ? 'Paid' : 'Unpaid';

    // Aggregate recipe raw material deductions (Chicken, Beef, Sabzi, Oil, etc.) from dish recipes
    const menuById = new Map(menu.map((m) => [m.id, m]));
    const deductionMap = new Map<string, { itemId: string; name: string; qty: number }>();
    for (const oi of order.items) {
      const menuRec = menuById.get(oi.menuItemId);
      if (!menuRec?.ingredients?.length) continue;
      for (const ing of menuRec.ingredients) {
        if (!ing.itemId || ing.qtyPerDish <= 0) continue;
        // Skip if the dish already deducts the exact same linkedItemId 1:1 on the invoice line
        if (oi.linkedItemId && oi.linkedItemId === ing.itemId) continue;
        const amt = Number((ing.qtyPerDish * oi.qty).toFixed(4));
        const prev = deductionMap.get(ing.itemId);
        if (prev) {
          prev.qty = Number((prev.qty + amt).toFixed(4));
        } else {
          deductionMap.set(ing.itemId, { itemId: ing.itemId, name: ing.name, qty: amt });
        }
      }
    }
    const ingredientDeductions = Array.from(deductionMap.values());

    return {
      id: uid(),
      invNo: order.linkedInvNo || getNextFormattedInvoiceNo(biz, 'sale'),
      type: 'sale',
      date: order.date,
      time: nowTimeStr(),
      partyId: order.customerId || '',
      partyName: order.customerName || 'Walk-in Guest',
      phone: order.customerPhone,
      billingAddress: order.deliveryAddress,
      payMode,
      firmId: firm.id,
      firmName: firm.name,
      salesperson: order.waiterName,
      lines,
      ...(ingredientDeductions.length > 0 ? { ingredientDeductions } : {}),
      subtotal: Number(
        (order.subtotal + order.serviceChargeAmt + order.packagingAmt + order.deliveryFeeAmt).toFixed(2)
      ),
      discount: Number(discAmt.toFixed(2)),
      tax: Number(order.taxAmt.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
      paidAmount: Number(paidAmount.toFixed(2)),
      status,
      paymentSplits,
      notes: [
        `Restaurant ${order.orderType} (${order.orderNo})`,
        order.tableName ? `Table: ${order.tableName}` : '',
        order.waiterName ? `Staff: ${order.waiterName}` : '',
        order.notes || '',
      ]
        .filter(Boolean)
        .join(' · '),
    };
  };

  const openSettleModal = () => {
    if (draftItems.length === 0) {
      flashNotice('Add at least one item before settling bill.');
      return;
    }
    const saved = persistDraftOrder();
    setSettleModalOrder(saved);
    setSettlePayMode('cash');
    setSettleBankName(biz.banks[0]?.name || 'Bank');
    setSettlePartyId(saved.customerId || biz.parties.find((p) => p.type !== 'supplier')?.id || '');
    setSettleDiscountAmt(String(saved.discountAmt.toFixed(2)));
    setSettleCashAmt(String(saved.grandTotal.toFixed(2)));
    setSettleBankAmt('0');
    setSettleCashTendered(String(saved.grandTotal.toFixed(2)));
  };

  const handleConfirmSettleBill = () => {
    if (!settleModalOrder) return;
    const discOverride = Math.max(0, Number(settleDiscountAmt) || 0);
    const finalTotal = Math.max(
      0,
      settleModalOrder.subtotal -
        discOverride +
        settleModalOrder.serviceChargeAmt +
        settleModalOrder.packagingAmt +
        settleModalOrder.deliveryFeeAmt +
        settleModalOrder.taxAmt
    );

    let payMode: 'cash' | 'credit' = 'cash';
    let paidAmount = finalTotal;
    const splits: PaymentSplit[] = [];
    let partyId = settleModalOrder.customerId || '';
    let partyName = settleModalOrder.customerName || 'Walk-in Guest';

    if (settlePayMode === 'cash') {
      splits.push({ id: uid(), method: 'Cash', amount: finalTotal });
    } else if (settlePayMode === 'bank') {
      splits.push({ id: uid(), method: settleBankName || 'Bank', amount: finalTotal });
    } else if (settlePayMode === 'split') {
      const cashPart = Math.max(0, Number(settleCashAmt) || 0);
      const bankPart = Math.max(0, Number(settleBankAmt) || 0);
      if (cashPart > 0) splits.push({ id: uid(), method: 'Cash', amount: cashPart });
      if (bankPart > 0) splits.push({ id: uid(), method: settleBankName || 'Bank', amount: bankPart });
      paidAmount = Math.min(finalTotal, cashPart + bankPart);
      if (paidAmount < finalTotal - 0.01) payMode = 'credit';
    } else if (settlePayMode === 'credit') {
      payMode = 'credit';
      paidAmount = 0;
      const chosenParty = biz.parties.find((p) => p.id === settlePartyId);
      if (!chosenParty) {
        flashNotice('Select a Customer Party for Credit Bill.');
        return;
      }
      partyId = chosenParty.id;
      partyName = chosenParty.name;
    }

    const orderForInv: RestaurantOrder = {
      ...settleModalOrder,
      customerId: partyId || undefined,
      customerName: partyName,
      discountAmt: discOverride,
      grandTotal: finalTotal,
      paidAmount,
      payMode,
      paymentSplits: splits,
      status: 'billed',
    };

    const inv = buildInvoiceFromRestaurantOrder(
      orderForInv,
      paidAmount,
      payMode,
      splits,
      discOverride
    );

    // Save real Sale Invoice (updates stock, Cash/Bank, Party ledger)
    onSaveInvoice(inv, false, true);

    // Update Restaurant Order, mark KOTs served, and free up Table
    onUpdateBiz((b) => ({
      ...b,
      restaurantOrders: (b.restaurantOrders || []).map((o) =>
        o.id === orderForInv.id
          ? {
              ...orderForInv,
              linkedInvoiceId: inv.id,
              linkedInvNo: inv.invNo,
            }
          : o
      ),
      restaurantTables: (b.restaurantTables || []).map((t) =>
        t.activeOrderId === orderForInv.id || t.id === orderForInv.tableId
          ? {
              ...t,
              status: 'available' as const,
              activeOrderId: undefined,
              guestCount: undefined,
            }
          : t
      ),
      restaurantKots: (b.restaurantKots || []).map((k) =>
        k.orderId === orderForInv.id
          ? {
              ...k,
              status: 'served' as const,
              servedAt: k.servedAt || nowTimeStr(),
              counterAcknowledged: true,
            }
          : k
      ),
    }));

    setSettleModalOrder(null);
    setActiveOrderId(null);
    setDraftItems([]);
    setActiveTab('tables');
    flashNotice(`Bill ${inv.invNo} settled (${formatCurrency(biz.currency, finalTotal)}).`);
    onPrintInvoice(inv, 'Restaurant Bill', false);
  };

  // Counter Notification: All KOT tickets currently READY for pickup/serving
  const readyCounterAlerts = useMemo(
    () => kots.filter((k) => k.status === 'ready'),
    [kots]
  );

  // Station Live Queue Breakdown ("Main Kitchen, BBQ, Tandoor py kya kya order gya howa hai")
  const stationLoadSummary = useMemo(() => {
    const stationsList = [...config.kitchenStations];
    // Include any extra stations appearing on existing active KOTs
    kots.forEach((k) => {
      if (k.status !== 'served' && k.kitchenStation && !stationsList.includes(k.kitchenStation)) {
        stationsList.push(k.kitchenStation);
      }
    });

    return stationsList.map((station) => {
      const stationKots = kots.filter(
        (k) =>
          k.status !== 'served' &&
          (k.kitchenStation === station ||
            k.kitchenStation.toLowerCase().includes(station.toLowerCase()))
      );
      const pendingCount = stationKots.filter((k) => k.status === 'pending').length;
      const preparingCount = stationKots.filter((k) => k.status === 'preparing').length;
      const readyCount = stationKots.filter((k) => k.status === 'ready').length;

      // Aggregate active dishes queued/cooking on this station
      const dishMap = new Map<string, { label: string; qty: number; readyQty: number }>();
      stationKots.forEach((k) => {
        k.items.forEach((it) => {
          if (it.station && it.station !== station && k.kitchenStation.includes('/')) return;
          const label = `${it.name}${it.variantName ? ` (${it.variantName})` : ''}`;
          const prev = dishMap.get(label) || { label, qty: 0, readyQty: 0 };
          prev.qty += it.qty;
          if (k.status === 'ready' || it.done) prev.readyQty += it.qty;
          dishMap.set(label, prev);
        });
      });

      return {
        station,
        totalKots: stationKots.length,
        pendingCount,
        preparingCount,
        readyCount,
        dishes: Array.from(dishMap.values()).sort((a, b) => b.qty - a.qty),
        tickets: stationKots,
      };
    });
  }, [config.kitchenStations, kots]);

  // Station-wise & Dish-wise Today Report Summary
  const stationSalesSummary = useMemo(() => {
    const map = new Map<string, { station: string; qty: number; sales: number; cost: number }>();
    config.kitchenStations.forEach((st) => {
      map.set(st, { station: st, qty: 0, sales: 0, cost: 0 });
    });
    orders
      .filter((o) => o.date === today && o.status === 'billed')
      .forEach((o) => {
        o.items.forEach((it) => {
          const st = it.kitchenStation || 'Main Kitchen';
          const row = map.get(st) || { station: st, qty: 0, sales: 0, cost: 0 };
          row.qty += it.qty;
          row.sales += it.qty * it.price;
          row.cost += it.qty * (it.costPrice || 0);
          map.set(st, row);
        });
      });
    return Array.from(map.values());
  }, [orders, today, config.kitchenStations]);

  const topDishesSummary = useMemo(() => {
    const map = new Map<string, { name: string; station: string; qty: number; revenue: number }>();
    orders
      .filter((o) => o.date === today && o.status === 'billed')
      .forEach((o) => {
        o.items.forEach((it) => {
          const key = `${it.name}${it.variantName ? ` (${it.variantName})` : ''}`;
          const prev = map.get(key) || { name: key, station: it.kitchenStation, qty: 0, revenue: 0 };
          prev.qty += it.qty;
          prev.revenue += it.qty * it.price;
          map.set(key, prev);
        });
      });
    return Array.from(map.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 8);
  }, [orders, today]);

  // Active Order KOT tickets for POS tracking strip
  const activeOrderKots = useMemo(
    () => (activeOrder ? kots.filter((k) => k.orderId === activeOrder.id) : []),
    [activeOrder, kots]
  );

  // Floor Plan Filtering
  const visibleTables = useMemo(() => {
    return tables.filter((t) => {
      if (zoneFilter !== 'All' && t.zone !== zoneFilter) return false;
      if (tableStatusFilter !== 'all' && t.status !== tableStatusFilter) return false;
      return true;
    });
  }, [tables, zoneFilter, tableStatusFilter]);

  // Kitchen Display Filtering
  const visibleKots = useMemo(() => {
    return kots.filter((k) => {
      if (
        kitchenStationFilter !== 'All' &&
        k.kitchenStation !== kitchenStationFilter &&
        !k.kitchenStation.toLowerCase().includes(kitchenStationFilter.toLowerCase())
      ) {
        return false;
      }
      if (kitchenStatusFilter === 'active') return k.status !== 'served';
      return k.status === kitchenStatusFilter;
    });
  }, [kots, kitchenStationFilter, kitchenStatusFilter]);

  // Orders History Filtering
  const visibleOrders = useMemo(() => {
    const q = ordersSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (ordersStatusFilter === 'open') {
        if (o.status === 'billed' || o.status === 'cancelled') return false;
      } else if (ordersStatusFilter !== 'all' && o.status !== ordersStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        o.orderNo.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.tableName || '').toLowerCase().includes(q) ||
        (o.waiterName || '').toLowerCase().includes(q)
      );
    });
  }, [orders, ordersSearch, ordersStatusFilter]);

  // Table Save / Delete Handlers
  const handleSaveTable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableForm.name.trim()) return;
    onUpdateBiz((b) => {
      const existing = b.restaurantTables || [];
      if (editingTableId) {
        return {
          ...b,
          restaurantTables: existing.map((t) =>
            t.id === editingTableId
              ? {
                  ...t,
                  name: tableForm.name.trim(),
                  zone: tableForm.zone,
                  capacity: Math.max(1, Number(tableForm.capacity) || 4),
                  shape: tableForm.shape,
                }
              : t
          ),
        };
      }
      const created: RestaurantTable = {
        id: uid(),
        name: tableForm.name.trim(),
        zone: tableForm.zone,
        capacity: Math.max(1, Number(tableForm.capacity) || 4),
        shape: tableForm.shape,
        status: 'available',
      };
      return { ...b, restaurantTables: [...existing, created] };
    });
    setTableModalOpen(false);
    setEditingTableId(null);
  };

  // Menu Save Handler
  const handleSaveMenuItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!menuForm.name.trim()) return;
    onUpdateBiz((b) => {
      const existing = b.restaurantMenu || [];
      const cleanIngredients = menuForm.ingredients.filter((ing) => ing.itemId && ing.qtyPerDish > 0);
      const recipeUnitCost = computeRecipeCost(cleanIngredients);
      const finalCostPrice =
        Number(menuForm.costPrice) > 0 ? Number(menuForm.costPrice) : recipeUnitCost;
      const payload: RestaurantMenuItem = {
        id: editingMenuId || uid(),
        name: menuForm.name.trim(),
        code: menuForm.code.trim() || undefined,
        category: menuForm.category.trim() || 'Main Course',
        kitchenStation: menuForm.kitchenStation || config.kitchenStations[0] || 'Main Kitchen',
        price: Math.max(0, Number(menuForm.price) || 0),
        costPrice: Math.max(0, finalCostPrice),
        prepMinutes: Math.max(1, Number(menuForm.prepMinutes) || 15),
        available: menuForm.available,
        linkedItemId: menuForm.linkedItemId || undefined,
        variants: menuForm.variants.filter((v) => v.name.trim()),
        ingredients: cleanIngredients.length > 0 ? cleanIngredients : undefined,
      };
      return {
        ...b,
        restaurantMenu: editingMenuId
          ? existing.map((m) => (m.id === editingMenuId ? payload : m))
          : [payload, ...existing],
      };
    });
    setMenuModalOpen(false);
    setEditingMenuId(null);
    flashNotice('Menu item saved.');
  };

  // Kitchen Purchase & Raw Material Stock Computation
  const getInvEffectivePaid = (i: InvoiceRecord) =>
    typeof i.paidAmount === 'number'
      ? i.paidAmount
      : i.payMode === 'cash'
        ? i.grandTotal
        : 0;

  const kitchenPurchaseData = useMemo(() => {
    const monthPrefix = today.slice(0, 7);
    const inPeriod = (d: string) => {
      if (purchasePeriodFilter === 'today') return d === today;
      if (purchasePeriodFilter === 'month') return (d || '').startsWith(monthPrefix);
      return true;
    };

    const seedKitchenIds = new Set<string>();
    for (const it of biz.items) {
      if (/kitchen|restaurant/i.test(it.location || '') && !/pizza/i.test(it.location || '')) {
        seedKitchenIds.add(it.id);
      }
    }
    for (const m of menu) {
      if (m.linkedItemId) seedKitchenIds.add(m.linkedItemId);
      for (const ing of m.ingredients || []) {
        if (ing.itemId) seedKitchenIds.add(ing.itemId);
      }
    }

    const isRestaurantPurchaseInv = (i: InvoiceRecord) =>
      i.type === 'purchase' &&
      i.status !== 'Cancelled' &&
      i.businessUnit !== 'Pizza Shop' &&
      !/pizza/i.test(i.godown || '') &&
      (i.businessUnit === 'Restaurant' ||
        /restaurant|kitchen/i.test(i.notes || '') ||
        /kitchen/i.test(i.godown || '') ||
        i.lines.some((l) => Boolean(l.itemId && seedKitchenIds.has(l.itemId))));

    const allRestPurchases = biz.invoices
      .filter(isRestaurantPurchaseInv)
      .sort((a, b) => b.date.localeCompare(a.date));

    const purchaseBills = allRestPurchases.filter((i) => inPeriod(i.date));
    const unpaidRestPurchases = allRestPurchases.filter(
      (i) => i.grandTotal - getInvEffectivePaid(i) > 0.01
    );

    const periodOrders = orders.filter((o) => o.status !== 'cancelled' && inPeriod(o.date));
    const totalSales = periodOrders.reduce((s, o) => s + (Number(o.grandTotal) || 0), 0);

    const menuMap = new Map(menu.map((m) => [m.id, m]));
    const itemMap = new Map(biz.items.map((it) => [it.id, it]));
    const consumedCost = periodOrders.reduce(
      (s, o) =>
        s +
        o.items.reduce((ls, li) => {
          const m = menuMap.get(li.menuItemId);
          const rc = (m?.ingredients || []).reduce(
            (rs, ing) => rs + (Number(itemMap.get(ing.itemId)?.buyPrice) || 0) * ing.qtyPerDish,
            0
          );
          const lc = m?.linkedItemId ? Number(itemMap.get(m.linkedItemId)?.buyPrice) || 0 : 0;
          const uc = Number(li.costPrice) || Number(m?.costPrice) || rc || lc || 0;
          return ls + li.qty * uc;
        }, 0),
      0
    );

    const kitchenExpenses = biz.expenses
      .filter((e) => {
        if (!inPeriod(e.date)) return false;
        const txt = `${e.category || ''} ${e.note || ''} ${e.partyName || ''}`.toLowerCase();
        return /\b(restaurant|kitchen|kot|tandoor|bbq|waiter|dining|chef|gas|coal|cylinder)\b/.test(txt);
      })
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);

    const totalPurchased = purchaseBills.reduce((s, p) => s + (Number(p.grandTotal) || 0), 0);
    const totalPurchasePaid = purchaseBills.reduce((s, p) => s + getInvEffectivePaid(p), 0);

    // Identify all raw ingredients / kitchen items
    const kitchenIds = new Set<string>(seedKitchenIds);
    for (const it of biz.items) {
      if (/kitchen|restaurant/i.test(it.location || '')) kitchenIds.add(it.id);
    }
    for (const m of menu) {
      if (m.linkedItemId) kitchenIds.add(m.linkedItemId);
      for (const ing of m.ingredients || []) {
        if (ing.itemId) kitchenIds.add(ing.itemId);
      }
    }
    for (const p of allRestPurchases) {
      for (const ln of p.lines) {
        if (ln.itemId) kitchenIds.add(ln.itemId);
      }
    }

    // Qty purchased & consumed per item inside selected period
    const purchasedQtyMap = new Map<string, number>();
    for (const p of purchaseBills) {
      for (const ln of p.lines) {
        if (!ln.itemId) continue;
        purchasedQtyMap.set(ln.itemId, (purchasedQtyMap.get(ln.itemId) || 0) + (Number(ln.qty) || 0));
      }
    }
    const consumedQtyMap = new Map<string, number>();
    for (const o of periodOrders) {
      for (const oi of o.items) {
        const m = menuMap.get(oi.menuItemId);
        if (oi.linkedItemId) {
          consumedQtyMap.set(oi.linkedItemId, (consumedQtyMap.get(oi.linkedItemId) || 0) + oi.qty);
        }
        for (const ing of m?.ingredients || []) {
          if (!ing.itemId || oi.linkedItemId === ing.itemId) continue;
          consumedQtyMap.set(
            ing.itemId,
            (consumedQtyMap.get(ing.itemId) || 0) + oi.qty * (Number(ing.qtyPerDish) || 0)
          );
        }
      }
    }

    const q = purchaseSearch.trim().toLowerCase();
    const kitchenItems = biz.items
      .filter((it) => kitchenIds.has(it.id))
      .map((it) => {
        const stock = Number(it.stock) || 0;
        const buyPrice = Number(it.buyPrice) || 0;
        return {
          item: it,
          purchasedQty: Number((purchasedQtyMap.get(it.id) || 0).toFixed(2)),
          consumedQty: Number((consumedQtyMap.get(it.id) || 0).toFixed(2)),
          stockValue: Number((Math.max(0, stock) * buyPrice).toFixed(2)),
          isLow: it.minStock > 0 && stock <= it.minStock,
        };
      })
      .filter((row) =>
        !q
          ? true
          : row.item.name.toLowerCase().includes(q) ||
            (row.item.code || '').toLowerCase().includes(q) ||
            (row.item.location || '').toLowerCase().includes(q)
      );

    const closingStockValue = biz.items
      .filter((it) => kitchenIds.has(it.id))
      .reduce((s, it) => s + Math.max(0, Number(it.stock) || 0) * (Number(it.buyPrice) || 0), 0);

    const lowStockCount = biz.items.filter(
      (it) => kitchenIds.has(it.id) && it.minStock > 0 && it.stock <= it.minStock
    ).length;

    const netProfit = totalSales - consumedCost - kitchenExpenses;

    return {
      purchaseBills,
      unpaidRestPurchases,
      totalPurchased,
      totalPurchasePaid,
      closingStockValue,
      totalSales,
      consumedCost,
      kitchenExpenses,
      netProfit,
      kitchenItems,
      allKitchenCount: kitchenIds.size,
      lowStockCount,
    };
  }, [biz.invoices, biz.items, biz.expenses, orders, menu, today, purchasePeriodFilter, purchaseSearch]);

  const handleLoadStarterKitchenItems = () => {
    let added = 0;
    onUpdateBiz((b) => {
      const existingNames = new Set(b.items.map((x) => x.name.trim().toLowerCase()));
      const newItems: ItemRecord[] = [];
      let codeNum = b.items.length + 201;
      for (const st of STARTER_KITCHEN_ITEMS) {
        if (existingNames.has(st.name.trim().toLowerCase())) continue;
        added += 1;
        codeNum += 1;
        newItems.push({
          id: uid(),
          type: 'product',
          name: st.name,
          code: `KIT-${codeNum}`,
          categoryId: '',
          unit: st.unit,
          secUnit: '',
          convRate: 1,
          buyPrice: st.buyPrice,
          sellPrice: st.sellPrice,
          mrp: st.sellPrice,
          taxMode: 'without',
          discVal: 0,
          discType: 'pct',
          stock: 0,
          minStock: st.minStock,
          expiry: '',
          location: 'Kitchen Store',
          image: '',
        });
      }
      return { ...b, items: [...b.items, ...newItems] };
    });
    flashNotice(
      added > 0
        ? `Added ${added} starter raw material items to Kitchen Store.`
        : 'All starter Kitchen items already exist.'
    );
  };

  // Suppliers Directory, Balances & Running Payable Ledger
  const allSuppliers = useMemo(
    () =>
      biz.parties
        .filter((p) => p.type !== 'customer')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [biz.parties]
  );

  const supplierSummaries = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    return allSuppliers
      .map((sup) => {
        const supNameLower = sup.name.trim().toLowerCase();
        const matchesSup = (partyId?: string, partyName?: string) =>
          (partyId && partyId === sup.id) ||
          ((partyName || '').trim().toLowerCase() === supNameLower);

        const bills = biz.invoices.filter(
          (i) =>
            i.type === 'purchase' &&
            i.status !== 'Cancelled' &&
            matchesSup(i.partyId, i.partyName)
        );
        const kitchenBills = bills.filter(
          (i) =>
            i.businessUnit === 'Restaurant' ||
            /restaurant|kitchen/i.test(`${i.notes || ''} ${i.godown || ''}`)
        );
        const payOuts = biz.payments.filter(
          (p) => p.type === 'Paid' && matchesSup(p.partyId, p.partyName)
        );
        const totalPurchased = bills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
        const kitchenPurchased = kitchenBills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
        const directPaidOnBills = bills.reduce((s, b) => s + getInvoiceDirectPaid(b), 0);
        const totalPaidOut = payOuts.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const totalSettled = directPaidOnBills + totalPaidOut;
        const unpaidBills = bills.filter(
          (b) => b.grandTotal - getInvEffectivePaid(b) > 0.01
        );
        const currentPayable =
          sup.type === 'both'
            ? Number(Math.max(0, -sup.balance).toFixed(2))
            : Number(Math.max(0, sup.balance).toFixed(2));

        return {
          supplier: sup,
          billCount: bills.length,
          kitchenBillCount: kitchenBills.length,
          unpaidCount: unpaidBills.length,
          totalPurchased,
          kitchenPurchased,
          totalSettled,
          currentPayable,
        };
      })
      .filter((row) =>
        !q
          ? true
          : row.supplier.name.toLowerCase().includes(q) ||
            (row.supplier.phone || '').toLowerCase().includes(q) ||
            (row.supplier.billingAddress || '').toLowerCase().includes(q)
      );
  }, [allSuppliers, biz.invoices, biz.payments, supplierSearch]);

  const totalSupplierPayable = useMemo(
    () =>
      allSuppliers.reduce(
        (s, sup) => s + (sup.type === 'both' ? Math.max(0, -sup.balance) : Math.max(0, sup.balance)),
        0
      ),
    [allSuppliers]
  );

  const activeLedgerSupplier = useMemo(
    () =>
      allSuppliers.find((s) => s.id === selectedLedgerSupplierId) ||
      allSuppliers[0] ||
      null,
    [allSuppliers, selectedLedgerSupplierId]
  );

  const activeSupplierLedger = useMemo(() => {
    if (!activeLedgerSupplier) return null;
    const sup = activeLedgerSupplier;
    const supNameLower = sup.name.trim().toLowerCase();
    const matchesSup = (partyId?: string, partyName?: string) =>
      (partyId && partyId === sup.id) ||
      ((partyName || '').trim().toLowerCase() === supNameLower);

    const bills = biz.invoices.filter(
      (i) => i.type === 'purchase' && i.status !== 'Cancelled' && matchesSup(i.partyId, i.partyName)
    );
    const payOuts = biz.payments.filter(
      (p) => p.type === 'Paid' && matchesSup(p.partyId, p.partyName)
    );

    type RawLedgerEvent = {
      id: string;
      date: string;
      sortOrder: number;
      kind: 'purchase' | 'payment_out';
      refNo: string;
      description: string;
      mode: string;
      billAmount: number;
      paidAmount: number;
      netDelta: number;
      statusLabel: string;
      invoice?: InvoiceRecord;
      dueAmount?: number;
    };

    const events: RawLedgerEvent[] = [];
    bills.forEach((b) => {
      const directPaid = getInvoiceDirectPaid(b);
      const totalPaidOnBill = b.paidAmount !== undefined ? b.paidAmount : b.payMode === 'cash' ? b.grandTotal : 0;
      const dueAmt = Math.max(0, Number((b.grandTotal - totalPaidOnBill).toFixed(2)));
      const netDelta = Number((b.grandTotal - directPaid).toFixed(2));
      const modeText =
        b.paymentSplits && b.paymentSplits.length > 0
          ? b.paymentSplits.map((s) => `${s.method} (${formatCurrency(biz.currency, s.amount)})`).join(' + ')
          : b.payMode === 'credit'
            ? 'Credit / Udhar'
            : 'Cash';
      events.push({
        id: `inv-${b.id}`,
        date: b.date,
        sortOrder: 0,
        kind: 'purchase',
        refNo: b.invNo,
        description:
          b.lines.map((l) => `${l.qty} ${l.unit} ${l.name}`).join(', ') || b.notes || 'Purchase Bill',
        mode: directPaid > 0 && dueAmt > 0.01 ? `${modeText} + Credit` : dueAmt > 0.01 ? 'Credit / Udhar' : modeText,
        billAmount: b.grandTotal,
        paidAmount: directPaid,
        netDelta,
        statusLabel: dueAmt <= 0.01 ? 'Paid' : totalPaidOnBill > 0.01 ? 'Partial' : 'Credit / Unpaid',
        invoice: b,
        dueAmount: dueAmt,
      });
    });

    payOuts.forEach((p) => {
      const linkedRefs = (p.linkedTxns || []).map((lt) => lt.refNo).filter(Boolean).join(', ');
      const modeText =
        p.paymentSplits && p.paymentSplits.length > 0
          ? p.paymentSplits.map((s) => s.method).join(' + ')
          : p.payMode || 'Cash';
      events.push({
        id: `pay-${p.id}`,
        date: p.date,
        sortOrder: 1,
        kind: 'payment_out',
        refNo: p.receiptNo || `PAY-${p.id.slice(-4).toUpperCase()}`,
        description: [
          p.note || 'Supplier Payment Out',
          linkedRefs ? `Against: ${linkedRefs}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        mode: modeText,
        billAmount: 0,
        paidAmount: p.amount,
        netDelta: -Number(p.amount.toFixed(2)),
        statusLabel: 'Paid Out',
      });
    });

    events.sort(
      (a, b) => a.date.localeCompare(b.date) || a.sortOrder - b.sortOrder || a.refNo.localeCompare(b.refNo)
    );

    const currentPayable = sup.type === 'both' ? -sup.balance : sup.balance;
    const txnNet = events.reduce((s, e) => s + e.netDelta, 0);
    const openingBalance = Number((currentPayable - txnNet).toFixed(2));

    let running = openingBalance;
    const rows = events.map((ev) => {
      running = Number((running + ev.netDelta).toFixed(2));
      return { ...ev, runningBalance: running };
    });

    return {
      supplier: sup,
      openingBalance,
      totalPurchased: events.reduce((s, e) => s + e.billAmount, 0),
      totalPaid: events.reduce((s, e) => s + e.paidAmount, 0),
      closingPayable: Number(running.toFixed(2)),
      rows,
    };
  }, [activeLedgerSupplier, biz.invoices, biz.payments, biz.currency]);

  const handleOpenSupplierModal = (sup?: PartyRecord) => {
    if (sup) {
      setEditingSupplierId(sup.id);
      setSupplierForm({
        name: sup.name,
        phone: sup.phone || '',
        billingAddress: sup.billingAddress || '',
        creditDays: String(sup.creditDays ?? 15),
        openingBalance: String(sup.balance || 0),
        notes: sup.notes || '',
      });
    } else {
      setEditingSupplierId(null);
      setSupplierForm({
        name: '',
        phone: '',
        billingAddress: '',
        creditDays: '15',
        openingBalance: '0',
        notes: '',
      });
    }
    setSupplierModalOpen(true);
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = supplierForm.name.trim();
    if (!cleanName) return;
    const creditDaysNum = Math.max(0, Number(supplierForm.creditDays) || 0);
    const openBalNum = Number(supplierForm.openingBalance) || 0;

    if (editingSupplierId) {
      onUpdateBiz((b) => ({
        ...b,
        parties: b.parties.map((p) =>
          p.id === editingSupplierId
            ? {
                ...p,
                name: cleanName,
                phone: supplierForm.phone.trim(),
                billingAddress: supplierForm.billingAddress.trim(),
                creditDays: creditDaysNum,
                notes: supplierForm.notes.trim(),
              }
            : p
        ),
      }));
      flashNotice(`Supplier "${cleanName}" updated.`);
    } else {
      const created: PartyRecord = {
        id: uid(),
        name: cleanName,
        type: 'supplier',
        phone: supplierForm.phone.trim(),
        balance: openBalNum,
        asOfDate: todayStr(),
        billingAddress: supplierForm.billingAddress.trim(),
        creditDays: creditDaysNum,
        notes: supplierForm.notes.trim() || 'Restaurant Kitchen Supplier',
      };
      onUpdateBiz((b) => ({ ...b, parties: [created, ...b.parties] }));
      setSelectedLedgerSupplierId(created.id);
      flashNotice(`Supplier "${cleanName}" added to Suppliers & Ledger.`);
    }
    setSupplierModalOpen(false);
  };

  const handleQuickCreateSupplier = () => {
    const cleanName = quickSupName.trim();
    if (!cleanName) return;
    const created: PartyRecord = {
      id: uid(),
      name: cleanName,
      type: 'supplier',
      phone: quickSupPhone.trim(),
      balance: 0,
      asOfDate: todayStr(),
      billingAddress: quickSupAddress.trim(),
      creditDays: 15,
      notes: 'Restaurant Kitchen Supplier',
    };
    onUpdateBiz((b) => ({ ...b, parties: [created, ...b.parties] }));
    setPurchaseForm((p) => ({ ...p, partyId: created.id }));
    setQuickSupName('');
    setQuickSupPhone('');
    setQuickSupAddress('');
    setQuickSupplierOpen(false);
    flashNotice(`Supplier "${cleanName}" created & selected on invoice.`);
  };

  const openPayOutModal = (partyId?: string, focusInvoice?: InvoiceRecord) => {
    const matchedByName =
      !partyId && focusInvoice?.partyName
        ? allSuppliers.find(
            (s) =>
              s.name.trim().toLowerCase() ===
              (focusInvoice.partyName || '').trim().toLowerCase()
          )?.id
        : '';
    const targetPartyId =
      partyId ||
      focusInvoice?.partyId ||
      matchedByName ||
      allSuppliers[0]?.id ||
      '';
    const linkedBillAmounts: Record<string, number> = {};
    let defaultAmt = 0;

    if (focusInvoice) {
      const rem = Math.max(
        0,
        Number((focusInvoice.grandTotal - getInvEffectivePaid(focusInvoice)).toFixed(2))
      );
      if (rem > 0.01) {
        linkedBillAmounts[focusInvoice.id] = rem;
        defaultAmt = rem;
      }
    } else if (targetPartyId) {
      const sup = allSuppliers.find((s) => s.id === targetPartyId);
      const supNameLower = (sup?.name || '').trim().toLowerCase();
      const unpaid = biz.invoices
        .filter(
          (i) =>
            i.type === 'purchase' &&
            i.status !== 'Cancelled' &&
            ((i.partyId && i.partyId === targetPartyId) ||
              (i.partyName || '').trim().toLowerCase() === supNameLower)
        )
        .filter((i) => i.grandTotal - getInvEffectivePaid(i) > 0.01)
        .sort((a, b) => a.date.localeCompare(b.date));
      for (const b of unpaid) {
        const rem = Number((b.grandTotal - getInvEffectivePaid(b)).toFixed(2));
        linkedBillAmounts[b.id] = rem;
        defaultAmt = Number((defaultAmt + rem).toFixed(2));
      }
      if (defaultAmt === 0 && sup) {
        defaultAmt = sup.type === 'both' ? Math.max(0, -sup.balance) : Math.max(0, sup.balance);
      }
    }

    setPayOutForm({
      date: todayStr(),
      partyId: targetPartyId,
      amount: defaultAmt > 0 ? String(defaultAmt.toFixed(2)) : '',
      payMode: 'cash',
      bankName: biz.banks[0]?.name || 'Bank',
      pettyCashName: (biz.pettyCashWallets || [])[0]?.name || 'Petty Cash',
      reference: '',
      note: focusInvoice ? `Payment against ${focusInvoice.invNo}` : '',
      linkedBillAmounts,
    });
    setPayOutModalOpen(true);
  };

  const handleSavePayOut = (e: React.FormEvent) => {
    e.preventDefault();
    const sup = allSuppliers.find((s) => s.id === payOutForm.partyId);
    if (!sup) {
      flashNotice('Please select a supplier party first.');
      return;
    }
    const amt = Math.max(0, Number(payOutForm.amount) || 0);
    if (amt <= 0) {
      flashNotice('Enter payment amount greater than 0.');
      return;
    }

    const firm = getDefaultFirm(biz);
    const methodLabel =
      payOutForm.payMode === 'bank'
        ? payOutForm.bankName || 'Bank'
        : payOutForm.payMode === 'petty_cash'
          ? payOutForm.pettyCashName || 'Petty Cash'
          : 'Cash';

    const linkedTxns: PaymentLinkedTxn[] = [];
    Object.entries(payOutForm.linkedBillAmounts).forEach(([invId, linkAmt]) => {
      if (linkAmt <= 0.005) return;
      const inv = biz.invoices.find((x) => x.id === invId);
      if (!inv) return;
      linkedTxns.push({
        txnId: inv.id,
        source: 'invoice',
        docType: 'purchase_bill',
        refNo: inv.invNo,
        amount: Number(linkAmt.toFixed(2)),
      });
    });

    const maxPayNo = biz.payments.reduce((max, p) => {
      const n = Number(String(p.receiptNo || '').replace(/\D+/g, ''));
      return Number.isFinite(n) && n > max ? n : max;
    }, 100);

    const newPay: PaymentRecord = {
      id: uid(),
      receiptNo: `POUT-${maxPayNo + 1}`,
      date: payOutForm.date || todayStr(),
      firmId: firm.id,
      firmName: firm.name,
      partyId: sup.id,
      partyName: sup.name,
      type: 'Paid',
      payMode: methodLabel,
      paymentSplits: [{ id: uid(), method: methodLabel, amount: Number(amt.toFixed(2)) }],
      reference: payOutForm.reference.trim() || undefined,
      amount: Number(amt.toFixed(2)),
      note:
        payOutForm.note.trim() ||
        `Restaurant Supplier Payment (${methodLabel})${
          linkedTxns.length > 0 ? ` — ${linkedTxns.map((l) => l.refNo).join(', ')}` : ''
        }`,
      linkedTxns: linkedTxns.length > 0 ? linkedTxns : undefined,
    };

    onUpdateBiz((b) => applySavePaymentOutToBiz(b, newPay, uid));
    setPayOutModalOpen(false);
    setSelectedLedgerSupplierId(sup.id);
    flashNotice(
      `Paid ${formatCurrency(biz.currency, amt)} to ${sup.name} (${newPay.receiptNo}). Ledger & Bills updated!`
    );
  };

  const openNewKitchenPurchaseModal = (preselectPartyId?: string) => {
    const firstKitchenItem = kitchenPurchaseData.kitchenItems[0]?.item || biz.items[0];
    const defaultPartyId =
      preselectPartyId !== undefined
        ? preselectPartyId
        : allSuppliers[0]?.id || '';
    setPurchaseForm({
      date: todayStr(),
      dueDate: '',
      partyId: defaultPartyId,
      payMode: defaultPartyId ? 'credit' : 'cash',
      bankName: biz.banks[0]?.name || 'Bank',
      pettyCashName: (biz.pettyCashWallets || [])[0]?.name || 'Petty Cash',
      paidAmount: '0',
      notes: '',
      lines: firstKitchenItem
        ? [
            {
              rowId: uid(),
              itemId: firstKitchenItem.id,
              name: firstKitchenItem.name,
              unit: firstKitchenItem.unit || 'KG',
              qty: 1,
              price: Number(firstKitchenItem.buyPrice) || 0,
            },
          ]
        : [],
    });
    setQuickItemOpen(false);
    setQuickSupplierOpen(false);
    setPurchaseModalOpen(true);
  };

  const handleQuickCreateKitchenItem = () => {
    const cleanName = quickItemName.trim();
    if (!cleanName) return;
    const newItemId = uid();
    const buyNum = Math.max(0, Number(quickItemBuy) || 0);
    const minNum = Math.max(0, Number(quickItemMin) || 0);
    const unitClean = quickItemUnit.trim() || 'KG';
    const createdItem: ItemRecord = {
      id: newItemId,
      type: 'product',
      name: cleanName,
      code: `KIT-${biz.items.length + 201}`,
      categoryId: '',
      unit: unitClean,
      secUnit: '',
      convRate: 1,
      buyPrice: buyNum,
      sellPrice: 0,
      mrp: 0,
      taxMode: 'without',
      discVal: 0,
      discType: 'pct',
      stock: 0,
      minStock: minNum,
      expiry: '',
      location: 'Kitchen Store',
      image: '',
    };
    onUpdateBiz((b) => ({ ...b, items: [createdItem, ...b.items] }));
    setPurchaseForm((prev) => ({
      ...prev,
      lines: [
        ...prev.lines,
        {
          rowId: uid(),
          itemId: createdItem.id,
          name: createdItem.name,
          unit: createdItem.unit,
          qty: 1,
          price: buyNum,
        },
      ],
    }));
    setQuickItemName('');
    setQuickItemBuy('0');
    setQuickItemOpen(false);
    flashNotice(`Created Kitchen Item "${cleanName}" and added to bill.`);
  };

  const handleSaveKitchenPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    const validLines = purchaseForm.lines.filter((l) => l.itemId && l.qty > 0);
    if (validLines.length === 0) {
      flashNotice('Add at least one kitchen item with quantity > 0.');
      return;
    }
    const subtotal = Number(
      validLines.reduce((s, l) => s + l.qty * l.price, 0).toFixed(2)
    );
    const firm = getDefaultFirm(biz);
    const supplier = biz.parties.find((p) => p.id === purchaseForm.partyId);

    if (purchaseForm.payMode === 'credit' && !supplier) {
      flashNotice('Please select or create a Supplier Party for a Credit Purchase Bill.');
      return;
    }

    const splits: PaymentSplit[] = [];
    let paidAmount = subtotal;
    let invPayMode: 'cash' | 'credit' = 'cash';

    if (purchaseForm.payMode === 'credit') {
      invPayMode = 'credit';
      paidAmount = Math.min(subtotal, Math.max(0, Number(purchaseForm.paidAmount) || 0));
      if (paidAmount > 0) {
        splits.push({ id: uid(), method: 'Cash', amount: paidAmount });
      }
    } else if (purchaseForm.payMode === 'bank') {
      splits.push({ id: uid(), method: purchaseForm.bankName || 'Bank', amount: subtotal });
    } else if (purchaseForm.payMode === 'petty_cash') {
      splits.push({
        id: uid(),
        method: purchaseForm.pettyCashName || 'Petty Cash',
        amount: subtotal,
      });
    } else {
      splits.push({ id: uid(), method: 'Cash', amount: subtotal });
    }

    const invStatus: 'Paid' | 'Partial' | 'Unpaid' =
      paidAmount >= subtotal - 0.01 ? 'Paid' : paidAmount > 0.01 ? 'Partial' : 'Unpaid';

    const inv: InvoiceRecord = {
      id: uid(),
      invNo: getNextFormattedInvoiceNo(biz, 'purchase'),
      type: 'purchase',
      date: purchaseForm.date || todayStr(),
      time: nowTimeStr(),
      dueDate: purchaseForm.dueDate || undefined,
      partyId: supplier?.id || '',
      partyName: supplier?.name || 'Mandi / Cash Vendor',
      phone: supplier?.phone,
      billingAddress: supplier?.billingAddress,
      payMode: invPayMode,
      firmId: firm.id,
      firmName: firm.name,
      godown: 'Kitchen Store',
      lines: validLines.map((l) => ({
        itemId: l.itemId,
        name: l.name,
        qty: l.qty,
        unit: l.unit,
        price: l.price,
        total: Number((l.qty * l.price).toFixed(2)),
      })),
      subtotal,
      discount: 0,
      tax: 0,
      grandTotal: subtotal,
      paidAmount: Number(paidAmount.toFixed(2)),
      status: invStatus,
      paymentSplits: splits,
      notes: [
        'Restaurant Kitchen Purchase',
        purchaseForm.notes.trim(),
      ]
        .filter(Boolean)
        .join(' · '),
    };

    onSaveInvoice(inv, false, true);
    if (supplier) setSelectedLedgerSupplierId(supplier.id);
    setPurchaseModalOpen(false);
    const due = Math.max(0, subtotal - paidAmount);
    flashNotice(
      due > 0.01
        ? `Credit Bill ${inv.invNo} saved for ${supplier?.name} (Balance Due: ${formatCurrency(biz.currency, due)}). Stock & Ledger updated!`
        : `Kitchen Purchase ${inv.invNo} saved (${formatCurrency(biz.currency, subtotal)}). Stock updated!`
    );
  };

  const handleRecordWastage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wastageTargetItem) return;
    const qty = Math.max(0, Number(wastageQty) || 0);
    if (qty <= 0) return;
    onUpdateBiz((b) => ({
      ...b,
      items: b.items.map((it) =>
        it.id === wastageTargetItem.id
          ? { ...it, stock: Number(Math.max(0, it.stock - qty).toFixed(4)) }
          : it
      ),
    }));
    flashNotice(`Adjusted -${qty} ${wastageTargetItem.unit} from ${wastageTargetItem.name} (${wastageNote}).`);
    setWastageTargetItem(null);
  };

  const handleImportItemsFromInventory = () => {
    if (biz.items.length === 0) {
      flashNotice('No inventory items found to import.');
      return;
    }
    let added = 0;
    onUpdateBiz((b) => {
      const existing = b.restaurantMenu || [];
      const linkedSet = new Set(existing.map((m) => m.linkedItemId).filter(Boolean));
      const newOnes: RestaurantMenuItem[] = [];
      for (const it of b.items) {
        if (linkedSet.has(it.id)) continue;
        added += 1;
        newOnes.push({
          id: uid(),
          name: it.name,
          code: it.code || undefined,
          category: 'Inventory Menu',
          kitchenStation: config.kitchenStations[0] || 'Main Kitchen',
          price: it.sellPrice || 0,
          costPrice: it.buyPrice || 0,
          prepMinutes: 10,
          available: true,
          linkedItemId: it.id,
        });
      }
      return { ...b, restaurantMenu: [...existing, ...newOnes] };
    });
    flashNotice(
      added > 0
        ? `Imported ${added} items from business inventory into Restaurant Menu.`
        : 'All business inventory items are already in the menu.'
    );
  };

  return (
    <div className="space-y-4">
      {(kotSlipPreview || (kotBatchSlipPreview && kotBatchSlipPreview.length > 0)) && (
        <style>{`
          @media print {
            @page { size: 80mm auto; margin: 2mm; }
            body * { visibility: hidden !important; }
            .kot-print-area, .kot-print-area * { visibility: visible !important; }
            .kot-print-area {
              position: fixed !important;
              left: 0 !important;
              top: 0 !important;
              width: 76mm !important;
              max-width: none !important;
              max-height: none !important;
              overflow: visible !important;
              background: #ffffff !important;
              border: none !important;
              box-shadow: none !important;
              padding: 4px !important;
            }
          }
        `}</style>
      )}
      {/* Header & Top Quick Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <UtensilsCrossed className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-lg font-bold text-slate-900">Restaurant POS &amp; Kitchen (KOT)</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono-num">
            <span>
              Occupied: <strong className="text-slate-900">{dashboardStats.occupiedCount}/{dashboardStats.totalTables}</strong> Tables
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Kitchen Queue: <strong className="text-slate-900">{dashboardStats.activeKotsCount}</strong> Active KOTs
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Ready Pickup: <strong className={readyCounterAlerts.length > 0 ? 'text-emerald-700' : 'text-slate-900'}>{readyCounterAlerts.length}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Today Sales: <strong className="text-emerald-700">{formatCurrency(biz.currency, dashboardStats.todayRevenue)}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            title="Toggle Kitchen Ready Sound Bell"
            className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              soundEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundEnabled ? 'Bell On' : 'Bell Muted'}
          </button>
          <button
            type="button"
            onClick={() => {
              setKdsLinkStation('All');
              setKdsLinkModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
            Kitchen Mobile / QR Link
          </button>
          <button
            type="button"
            onClick={() => setKdsFullscreen(true)}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5 text-amber-600" />
            Kitchen Screen
          </button>
          <button
            type="button"
            onClick={() => startNewPosOrder('Takeaway')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-amber-600" />
            New Takeaway
          </button>
          <button
            type="button"
            onClick={() => startNewPosOrder('Delivery')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Truck className="w-3.5 h-3.5 text-sky-600" />
            New Delivery
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTableId(null);
              setTableForm({
                name: `Table ${tables.length + 1}`,
                zone: config.floorZones[0] || 'Main Hall',
                capacity: 4,
                shape: 'square',
              });
              setTableModalOpen(true);
            }}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Table
          </button>
          {onOpenReports && (
            <button
              type="button"
              onClick={() => onOpenReports('restaurant_report')}
              className="px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Reports &amp; P&amp;L
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Restaurant Settings"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Kitchen Staff Messages / Call Counter Alerts */}
      {kitchenCallAlerts.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-950 text-xs font-bold">
              <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Messages from Kitchen Screen ({kitchenCallAlerts.length})</span>
            </div>
            {onClearAllCallAlerts && (
              <button
                type="button"
                onClick={onClearAllCallAlerts}
                className="text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {kitchenCallAlerts.map((al) => (
              <div
                key={al.id}
                className="bg-white border border-amber-200 rounded-lg px-3 py-1.5 text-xs flex items-center gap-2.5"
              >
                <div>
                  <span className="font-bold text-slate-900">{al.message}</span>
                  <span className="ml-2 text-[11px] text-slate-500 font-mono-num">
                    {al.station ? `${al.station} · ` : ''}
                    {al.cookName ? `${al.cookName} · ` : ''}
                    {al.createdAt}
                  </span>
                </div>
                {onDismissCallAlert && (
                  <button
                    type="button"
                    onClick={() => onDismissCallAlert(al.id)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Counter Ready-to-Serve Notification Bar (Kitchen -> Counter Inform) */}
      {readyCounterAlerts.length > 0 && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-900">
              <BellRing className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="text-xs font-bold">
                Kitchen Ready Alert — {readyCounterAlerts.length} Order{readyCounterAlerts.length > 1 ? 's' : ''} Ready for Counter Pickup &amp; Serving
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab('kitchen');
                setKitchenStatusFilter('ready');
              }}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer whitespace-nowrap"
            >
              View Ready Queue
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {readyCounterAlerts.map((rk) => {
              const linkedOrd = orders.find((o) => o.id === rk.orderId);
              return (
                <div
                  key={rk.id}
                  className="bg-white border border-emerald-200 rounded-lg px-3 py-2.5 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 font-mono-num">
                        {rk.kotNo} · {rk.tableName}
                      </span>
                      <span className="text-[11px] font-bold text-emerald-700 uppercase">
                        {rk.kitchenStation}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {rk.items.map((it) => `${it.qty}× ${it.name}${it.variantName ? ` (${it.variantName})` : ''}`).join(', ')}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                      Cook: {rk.cookName || 'Chef'} · Ready: {rk.readyAt || rk.createdAt}
                      {rk.waiterName ? ` · ${rk.waiterName}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => updateKotStatus(rk.id, 'served')}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Served / Picked Up
                    </button>
                    {linkedOrd && linkedOrd.status !== 'billed' && (
                      <button
                        type="button"
                        onClick={() => loadOrderIntoPos(linkedOrd)}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Open Bill
                      </button>
                    )}
                    {!rk.counterAcknowledged && (
                      <button
                        type="button"
                        onClick={() => acknowledgeReadyKot(rk.id)}
                        className="px-2 py-1 rounded text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        Ack
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {notice && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Workspace Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 w-fit">
        {(
          [
            { id: 'tables', label: `Floor Plan & Tables (${tables.length})`, icon: <Users className="w-3.5 h-3.5" /> },
            { id: 'pos', label: activeOrder ? `Order Terminal (${activeOrder.orderNo})` : 'POS Order & KOT', icon: <UtensilsCrossed className="w-3.5 h-3.5" /> },
            { id: 'kitchen', label: `Kitchen Display (${dashboardStats.activeKotsCount})`, icon: <ChefHat className="w-3.5 h-3.5" /> },
            { id: 'menu', label: `Menu Setup (${menu.length})`, icon: <FileText className="w-3.5 h-3.5" /> },
            { id: 'purchases', label: `Kitchen Purchase & Stock (${kitchenPurchaseData.allKitchenCount})`, icon: <Package className="w-3.5 h-3.5" /> },
            { id: 'orders', label: `Orders & Daily Report (${orders.length})`, icon: <Clock className="w-3.5 h-3.5" /> },
          ] as { id: RestaurantTab; label: string; icon: React.ReactNode }[]
        ).map((tab) => {
          const isAct = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isAct
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* =================================================================
          TAB 1: FLOOR PLAN & TABLES
         ================================================================= */}
      {activeTab === 'tables' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-1.5">
              {['All', ...config.floorZones].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoneFilter(z)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                    zoneFilter === z
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {z}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Status' },
                  { id: 'available', label: 'Available' },
                  { id: 'occupied', label: 'Occupied' },
                  { id: 'reserved', label: 'Reserved' },
                  { id: 'billing', label: 'Bill Printed' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setTableStatusFilter(st.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                    tableStatusFilter === st.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {visibleTables.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">No tables match this filter.</p>
              <button
                type="button"
                onClick={() => {
                  setZoneFilter('All');
                  setTableStatusFilter('all');
                }}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Show All Tables
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {visibleTables.map((t) => {
                const meta = TABLE_STATUS_META[t.status];
                const runningOrder = t.activeOrderId
                  ? orders.find((o) => o.id === t.activeOrderId)
                  : undefined;
                return (
                  <div
                    key={t.id}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${meta.border} ${meta.bg}`}
                  >
                    <div
                      onClick={() => {
                        if (runningOrder) {
                          loadOrderIntoPos(runningOrder);
                        } else if (t.status === 'reserved') {
                          startNewPosOrder('Dine-In', t, {
                            name: t.reservationName,
                            phone: t.reservationPhone,
                            guests: t.guestCount,
                          });
                        } else {
                          startNewPosOrder('Dine-In', t);
                        }
                      }}
                      className="cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-sm text-slate-900">{t.name}</div>
                        <span className={`text-[11px] font-bold ${meta.text}`}>
                          {meta.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 font-mono-num">
                        <span>{t.zone}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t.capacity} Seats</span>
                      </div>

                      {runningOrder ? (
                        <div className="pt-2 border-t border-slate-200/80 space-y-0.5 text-xs">
                          <div className="flex items-center justify-between font-mono-num">
                            <span className="text-slate-600">{runningOrder.orderNo}</span>
                            <span className="font-bold text-slate-900">
                              {formatCurrency(biz.currency, runningOrder.grandTotal)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {runningOrder.items.length} items · {runningOrder.waiterName || 'Staff'}
                          </div>
                          {(() => {
                            const tblKots = kots.filter((k) => k.orderId === runningOrder.id);
                            if (tblKots.length === 0) return null;
                            const readyKots = tblKots.filter((k) => k.status === 'ready');
                            const activePrep = tblKots.filter(
                              (k) => k.status === 'pending' || k.status === 'preparing'
                            );
                            return (
                              <div className="text-[11px] font-semibold pt-0.5">
                                {readyKots.length > 0 && (
                                  <span className="text-emerald-700">
                                    READY: {readyKots.map((x) => x.kitchenStation).join(', ')}
                                  </span>
                                )}
                                {readyKots.length > 0 && activePrep.length > 0 && (
                                  <span className="text-slate-400"> · </span>
                                )}
                                {activePrep.length > 0 && (
                                  <span className="text-amber-700">
                                    Cooking: {activePrep.map((x) => x.kitchenStation).join(', ')}
                                  </span>
                                )}
                                {readyKots.length === 0 && activePrep.length === 0 && (
                                  <span className="text-slate-500">All Served</span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      ) : t.status === 'reserved' ? (
                        <div className="pt-2 border-t border-sky-200/70 text-[11px] text-sky-900 space-y-0.5">
                          <div className="font-semibold truncate">{t.reservationName}</div>
                          <div className="font-mono-num text-sky-700">
                            {t.reservationTime || 'Booked'} · {t.guestCount || t.capacity} Guests
                          </div>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-slate-100 text-[11px] text-emerald-700 font-medium">
                          Click to start Dine-In order
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200/60 text-[11px]">
                      {runningOrder ? (
                        <>
                          <button
                            type="button"
                            onClick={() => loadOrderIntoPos(runningOrder)}
                            className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                          >
                            Open Order
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTransferSourceTable(t);
                              setTransferTargetTableId('');
                            }}
                            className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 font-medium cursor-pointer"
                          >
                            Move
                          </button>
                        </>
                      ) : t.status === 'reserved' ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              startNewPosOrder('Dine-In', t, {
                                name: t.reservationName,
                                phone: t.reservationPhone,
                                guests: t.guestCount,
                              })
                            }
                            className="px-2 py-1 rounded bg-sky-600 text-white font-semibold cursor-pointer"
                          >
                            Seat Guests
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateBiz((b) => ({
                                ...b,
                                restaurantTables: (b.restaurantTables || []).map((x) =>
                                  x.id === t.id
                                    ? {
                                        ...x,
                                        status: 'available',
                                        reservationName: undefined,
                                        reservationPhone: undefined,
                                        reservationTime: undefined,
                                      }
                                    : x
                                ),
                              }))
                            }
                            className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-600 cursor-pointer"
                          >
                            Clear
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setReserveTableTarget(t);
                              setReserveName('');
                              setReservePhone('');
                              setReserveTime('19:30');
                              setReserveGuests(t.capacity);
                            }}
                            className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                          >
                            Reserve
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTableId(t.id);
                                setTableForm({
                                  name: t.name,
                                  zone: t.zone,
                                  capacity: t.capacity,
                                  shape: t.shape,
                                });
                                setTableModalOpen(true);
                              }}
                              title="Edit Table"
                              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateBiz((b) => ({
                                  ...b,
                                  restaurantTables: (b.restaurantTables || []).filter(
                                    (x) => x.id !== t.id
                                  ),
                                }))
                              }
                              title="Delete Table"
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 2: POS ORDER & KOT TERMINAL
         ================================================================= */}
      {activeTab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4 items-start">
          {/* Left: Menu Catalog */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Search dish name or code..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-emerald-600"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowStockCatalog((s) => !s)}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  showStockCatalog
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {showStockCatalog ? 'Menu Dishes' : 'Inventory Items'}
              </button>
            </div>

            {!showStockCatalog && (
              <div className="flex flex-wrap gap-1.5 pb-1">
                {menuCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setMenuCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      menuCategoryFilter === cat
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            {!showStockCatalog ? (
              filteredMenu.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No menu dishes found. Add dishes under Menu Setup.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[560px] overflow-y-auto pr-1">
                  {filteredMenu.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!item.available}
                      onClick={() => {
                        if (item.variants && item.variants.length > 0) {
                          setVariantPickerItem(item);
                        } else {
                          handleAddMenuItemToDraft(item);
                        }
                      }}
                      className={`text-left rounded-xl border p-3 transition-colors flex flex-col justify-between gap-2 ${
                        item.available
                          ? 'border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/30 cursor-pointer'
                          : 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900 line-clamp-2">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {item.code ? `#${item.code} · ` : ''}
                          {item.kitchenStation}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
                        <span className="text-xs font-bold text-emerald-700 font-mono-num">
                          {formatCurrency(biz.currency, item.price)}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">
                          {!item.available
                            ? 'Sold Out'
                            : item.variants && item.variants.length > 0
                              ? `${item.variants.length} Sizes`
                              : '+ Add'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[560px] overflow-y-auto pr-1">
                {filteredStockItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => handleAddBusinessItemToDraft(it.id)}
                    className="text-left rounded-xl border border-slate-200 bg-white hover:border-emerald-400 p-3 flex flex-col justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 line-clamp-2">{it.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                        Stock: {it.stock} {it.unit}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
                      <span className="text-xs font-bold text-emerald-700 font-mono-num">
                        {formatCurrency(biz.currency, it.sellPrice)}
                      </span>
                      <span className="text-[11px] text-slate-500">+ Add</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Active Order / KOT & Billing Ticket */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div className="text-sm font-bold text-slate-900">
                {activeOrder ? `Running Order ${activeOrder.orderNo}` : 'New Restaurant Order'}
              </div>
              {activeOrder && (
                <button
                  type="button"
                  onClick={() => startNewPosOrder(config.defaultOrderType)}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  + New Blank Order
                </button>
              )}
            </div>

            {/* Order Type Switch */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Dine-In', 'Takeaway', 'Delivery'] as RestaurantOrderType[]).map((ot) => (
                <button
                  key={ot}
                  type="button"
                  onClick={() => {
                    setDraftOrderType(ot);
                    if (ot !== 'Dine-In') setDraftTableId('');
                  }}
                  className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    draftOrderType === ot
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ot}
                </button>
              ))}
            </div>

            {/* Table / Waiter / Customer Details */}
            <div className="grid grid-cols-2 gap-2">
              {draftOrderType === 'Dine-In' ? (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Table *
                    </label>
                    <select
                      value={draftTableId}
                      onChange={(e) => setDraftTableId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="">Select Table...</option>
                      {tables
                        .filter(
                          (t) =>
                            t.status === 'available' ||
                            t.id === activeOrder?.tableId ||
                            t.id === draftTableId
                        )
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.zone})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Waiter / Steward
                    </label>
                    <select
                      value={draftWaiter}
                      onChange={(e) => setDraftWaiter(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      {waiters.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Customer / Regular Party
                    </label>
                    <input
                      type="text"
                      list="res-party-list"
                      value={draftCustomerName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftCustomerName(val);
                        const match = biz.parties.find(
                          (p) => p.name.toLowerCase() === val.trim().toLowerCase()
                        );
                        if (match) {
                          setDraftCustomerId(match.id);
                          if (match.phone) setDraftCustomerPhone(match.phone);
                          const partyAddr = match.shippingAddress || match.billingAddress;
                          if (partyAddr) setDraftDeliveryAddress(partyAddr);
                        } else {
                          setDraftCustomerId('');
                        }
                      }}
                      placeholder="Customer / Guest"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                    <datalist id="res-party-list">
                      {biz.parties
                        .filter((p) => p.type !== 'supplier')
                        .map((p) => (
                          <option key={p.id} value={p.name} />
                        ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={draftCustomerPhone}
                      onChange={(e) => setDraftCustomerPhone(e.target.value)}
                      placeholder="0300-..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                    />
                  </div>
                </>
              )}

              {draftOrderType === 'Delivery' && (
                <>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Delivery Address
                    </label>
                    <input
                      type="text"
                      value={draftDeliveryAddress}
                      onChange={(e) => setDraftDeliveryAddress(e.target.value)}
                      placeholder="Street / Sector / House #"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Rider / Staff
                    </label>
                    <input
                      type="text"
                      value={draftDeliveryRider}
                      onChange={(e) => setDraftDeliveryRider(e.target.value)}
                      placeholder="Rider name"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Order Items List */}
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {draftItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Click dishes on the left to build order.
                </div>
              ) : (
                draftItems.map((it) => {
                  const newDelta = Math.max(0, it.qty - it.kotSentQty);
                  return (
                    <div key={it.id} className="px-3 py-2 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {it.name}
                            {it.variantName ? ` (${it.variantName})` : ''}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-num flex flex-wrap items-center gap-1">
                            <span>{formatCurrency(biz.currency, it.price)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{it.kitchenStation}</span>
                            <span aria-hidden="true">·</span>
                            <span>Sent: {it.kotSentQty}</span>
                            {newDelta > 0 && (
                              <span className="text-amber-700 font-semibold">· New: +{newDelta}</span>
                            )}
                            {it.kotSentQty > 0 && (
                              <span
                                className={`font-semibold uppercase ${
                                  it.status === 'ready'
                                    ? 'text-emerald-700'
                                    : it.status === 'preparing'
                                      ? 'text-amber-700'
                                      : it.status === 'served'
                                        ? 'text-slate-500'
                                        : 'text-rose-700'
                                }`}
                              >
                                · {it.status === 'ready' ? 'READY' : it.status}
                              </span>
                            )}
                          </div>
                          {it.note && (
                            <div className="text-[11px] text-amber-700">Note: {it.note}</div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setNoteEditingItemId(it.id);
                              setNoteInputVal(it.note || '');
                            }}
                            title="Kitchen Note"
                            className="px-1.5 py-1 rounded border border-slate-200 text-[10px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Note
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev
                                  .map((x) =>
                                    x.id === it.id ? { ...x, qty: x.qty - 1 } : x
                                  )
                                  .filter((x) => x.qty > 0)
                              )
                            }
                            className="w-6 h-6 rounded border border-slate-300 flex items-center justify-center text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            -
                          </button>
                          <span className="w-6 text-center text-xs font-bold font-mono-num">
                            {it.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev.map((x) =>
                                  x.id === it.id ? { ...x, qty: x.qty + 1 } : x
                                )
                              )
                            }
                            className="w-6 h-6 rounded border border-slate-300 flex items-center justify-center text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            +
                          </button>
                          <span className="w-16 text-right text-xs font-bold text-slate-900 font-mono-num">
                            {formatCurrency(biz.currency, it.qty * it.price)}
                          </span>
                        </div>
                      </div>

                      {noteEditingItemId === it.id && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex flex-wrap gap-1">
                            {DEFAULT_QUICK_KITCHEN_NOTES.map((qn) => (
                              <button
                                key={qn}
                                type="button"
                                onClick={() =>
                                  setNoteInputVal((prev) =>
                                    prev.trim()
                                      ? prev.includes(qn)
                                        ? prev
                                        : `${prev.trim()}, ${qn}`
                                      : qn
                                  )
                                }
                                className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-medium text-slate-700 cursor-pointer"
                              >
                                + {qn}
                              </button>
                            ))}
                          </div>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={noteInputVal}
                              onChange={(e) => setNoteInputVal(e.target.value)}
                              placeholder="e.g. Less spicy, No onion, Extra sauce"
                              className="flex-1 px-2 py-1 rounded border border-slate-300 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setDraftItems((prev) =>
                                  prev.map((x) =>
                                    x.id === it.id
                                      ? { ...x, note: noteInputVal.trim() || undefined }
                                      : x
                                  )
                                );
                                setNoteEditingItemId(null);
                              }}
                              className="px-2.5 py-1 rounded bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Live KOT Status Strip for Running Order */}
            {activeOrderKots.length > 0 && (
              <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/70 space-y-1">
                <div className="text-[11px] font-bold text-slate-700">
                  Kitchen Station Tracking ({activeOrderKots.length} KOT{activeOrderKots.length > 1 ? 's' : ''})
                </div>
                <div className="divide-y divide-slate-200/70">
                  {activeOrderKots.map((k) => (
                    <div
                      key={k.id}
                      className="py-1 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-slate-700 truncate font-mono-num">
                        <strong>{k.kotNo}</strong> · {k.kitchenStation} ({k.items.reduce((s, x) => s + x.qty, 0)} qty)
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-bold uppercase ${
                            k.status === 'ready'
                              ? 'text-emerald-700'
                              : k.status === 'preparing'
                                ? 'text-amber-700'
                                : k.status === 'served'
                                  ? 'text-slate-500'
                                  : 'text-rose-700'
                          }`}
                        >
                          {k.status}
                        </span>
                        {k.status === 'ready' && (
                          <button
                            type="button"
                            onClick={() => updateKotStatus(k.id, 'served')}
                            className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold cursor-pointer"
                          >
                            Served
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Totals Breakdown */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono-num font-semibold text-slate-900">
                  {formatCurrency(biz.currency, draftTotals.subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600 gap-2">
                <span>Discount (%)</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={draftDiscountPct}
                    onChange={(e) =>
                      setDraftDiscountPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                    }
                    className="w-16 px-2 py-0.5 rounded border border-slate-300 bg-white text-right text-xs font-mono-num"
                  />
                  <span className="font-mono-num text-rose-600">
                    -{formatCurrency(biz.currency, draftTotals.discountAmt)}
                  </span>
                </div>
              </div>
              {draftTotals.serviceChargeAmt > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Service Charge ({config.serviceChargePct}%)</span>
                  <span className="font-mono-num">
                    {formatCurrency(biz.currency, draftTotals.serviceChargeAmt)}
                  </span>
                </div>
              )}
              {draftTotals.packagingAmt > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Packaging Fee</span>
                  <span className="font-mono-num">
                    {formatCurrency(biz.currency, draftTotals.packagingAmt)}
                  </span>
                </div>
              )}
              {draftTotals.deliveryFeeAmt > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Delivery Fee</span>
                  <span className="font-mono-num">
                    {formatCurrency(biz.currency, draftTotals.deliveryFeeAmt)}
                  </span>
                </div>
              )}
              {draftTotals.taxAmt > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Tax / GST ({config.taxPct}%)</span>
                  <span className="font-mono-num">
                    {formatCurrency(biz.currency, draftTotals.taxAmt)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Grand Total</span>
                <span className="font-mono-num text-emerald-700">
                  {formatCurrency(biz.currency, draftTotals.grandTotal)}
                </span>
              </div>
            </div>

            {/* KOT Priority + POS Action Buttons */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[11px] font-semibold text-slate-600">KOT Priority:</span>
              <div className="flex gap-1 p-0.5 bg-slate-100 rounded-lg">
                {(['Normal', 'Rush'] as const).map((pr) => (
                  <button
                    key={pr}
                    type="button"
                    onClick={() => setDraftPriority(pr)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      draftPriority === pr
                        ? pr === 'Rush'
                          ? 'bg-rose-600 text-white'
                          : 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {pr === 'Rush' ? 'Rush / Urgent' : 'Normal'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleSendKot}
                className="px-3 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Flame className="w-3.5 h-3.5" />
                Send KOT{unsentItemCount > 0 ? ` (+${unsentItemCount})` : ''}
              </button>
              <button
                type="button"
                onClick={handlePrintPreBill}
                className="px-3 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Pre-Bill
              </button>
              <button
                type="button"
                onClick={openSettleModal}
                className="px-3 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <CreditCard className="w-3.5 h-3.5" />
                Settle &amp; Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 3: KITCHEN DISPLAY (KOT) — MULTI-STATION LIVE QUEUE
         ================================================================= */}
      {activeTab === 'kitchen' && (
        <div className="space-y-4">
          {/* Station Live Summary Strip ("Main Kitchen, BBQ, Tandoor py kya kya order gya howa hai") */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {stationLoadSummary.map((st) => {
              const selected = kitchenStationFilter === st.station;
              return (
                <button
                  key={st.station}
                  type="button"
                  onClick={() =>
                    setKitchenStationFilter((cur) => (cur === st.station ? 'All' : st.station))
                  }
                  className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                    selected
                      ? 'border-emerald-600 bg-emerald-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900">{st.station}</div>
                    <span className="text-xs font-bold font-mono-num text-slate-900">
                      {st.totalKots} KOT
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num">
                    <span className="text-rose-700 font-semibold">
                      Pending: {st.pendingCount}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-amber-700 font-semibold">
                      Cook: {st.preparingCount}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-emerald-700 font-semibold">
                      Ready: {st.readyCount}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-1">
                    {st.dishes.length === 0 ? (
                      <div className="text-[11px] text-slate-400">No pending items</div>
                    ) : (
                      st.dishes.slice(0, 4).map((d) => (
                        <div
                          key={d.label}
                          className="flex items-center justify-between gap-2 text-[11px] text-slate-700"
                        >
                          <span className="truncate">{d.label}</span>
                          <span className="font-mono-num font-bold text-slate-900 shrink-0">
                            {d.qty}×
                          </span>
                        </div>
                      ))
                    )}
                    {st.dishes.length > 4 && (
                      <div className="text-[10px] text-emerald-700 font-semibold">
                        +{st.dishes.length - 4} more dishes...
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            {/* Kitchen Controls: Station Filters, Cook Identity, Status, View Mode */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-1.5">
                {['All', ...config.kitchenStations].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setKitchenStationFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      kitchenStationFilter === st
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">Cook:</span>
                  <select
                    value={activeCook}
                    onChange={(e) => setActiveCook(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800"
                  >
                    {cooks.map((ck) => (
                      <option key={ck} value={ck}>
                        {ck}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setKitchenViewMode('board')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                      kitchenViewMode === 'board'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <LayoutGrid className="w-3 h-3" />
                    Stations Board
                  </button>
                  <button
                    type="button"
                    onClick={() => setKitchenViewMode('cards')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                      kitchenViewMode === 'cards'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <ChefHat className="w-3 h-3" />
                    Tickets
                  </button>
                  <button
                    type="button"
                    onClick={() => setKitchenViewMode('table')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                      kitchenViewMode === 'table'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <List className="w-3 h-3" />
                    Order Sheet
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'active', label: 'Active' },
                      { id: 'pending', label: 'Pending' },
                      { id: 'preparing', label: 'Cooking' },
                      { id: 'ready', label: 'Ready' },
                      { id: 'served', label: 'Served' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setKitchenStatusFilter(s.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                        kitchenStatusFilter === s.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setKdsLinkStation(kitchenStationFilter);
                    setKdsLinkModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Chef Mobile / Screen Link
                </button>
              </div>
            </div>

            {visibleKots.length === 0 ? (
              <div className="py-12 text-center space-y-2 text-xs text-slate-500">
                <p className="font-semibold text-slate-700 text-sm">
                  No Kitchen Order Tickets in this view.
                </p>
                <p>
                  Counter sy koi bhi order Send KOT karein — yahan station-wise (Main Kitchen, BBQ, Tandoor, Beverages) live aa jayega.
                </p>
              </div>
            ) : kitchenViewMode === 'board' ? (
              /* MODE 1: MULTI-STATION COLUMNS BOARD */
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
                {(kitchenStationFilter === 'All'
                  ? stationLoadSummary
                  : stationLoadSummary.filter((s) => s.station === kitchenStationFilter)
                ).map((col) => {
                  const colTickets = visibleKots.filter(
                    (k) =>
                      k.kitchenStation === col.station ||
                      k.kitchenStation.toLowerCase().includes(col.station.toLowerCase())
                  );
                  return (
                    <div
                      key={col.station}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden"
                    >
                      <div className="px-3.5 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between">
                        <div>
                          <div className="text-xs font-bold text-slate-900">{col.station}</div>
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            {colTickets.length} Ticket{colTickets.length === 1 ? '' : 's'}
                            {col.dishes.length > 0 ? ` · ${col.dishes.reduce((s, d) => s + d.qty, 0)} Total Qty` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] font-bold font-mono-num text-emerald-700">
                          {col.readyCount} Ready
                        </span>
                      </div>

                      <div className="p-2.5 space-y-2.5 max-h-[540px] overflow-y-auto">
                        {colTickets.length === 0 ? (
                          <div className="py-8 text-center text-[11px] text-slate-400">
                            No {kitchenStatusFilter === 'active' ? 'active' : kitchenStatusFilter} tickets for {col.station}.
                          </div>
                        ) : (
                          colTickets.map((kot) => (
                            <div
                              key={kot.id}
                              className={`rounded-lg border p-3 bg-white space-y-2.5 ${
                                kot.status === 'ready'
                                  ? 'border-emerald-300'
                                  : kot.priority === 'Rush'
                                    ? 'border-rose-300'
                                    : 'border-slate-200'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                                <div>
                                  <div className="text-xs font-bold text-slate-900 font-mono-num flex items-center gap-1.5">
                                    <span>{kot.kotNo}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{kot.tableName}</span>
                                    {kot.priority === 'Rush' && (
                                      <span className="text-[10px] font-bold text-rose-700 uppercase">
                                        RUSH
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono-num">
                                    {kot.orderNo} · {kot.orderType} · {formatElapsedMinutes(kot.createdTimestamp, kot.createdAt)}
                                    {kot.waiterName ? ` · ${kot.waiterName}` : ''}
                                  </div>
                                </div>
                                <span
                                  className={`text-[11px] font-bold uppercase ${
                                    kot.status === 'ready'
                                      ? 'text-emerald-700'
                                      : kot.status === 'preparing'
                                        ? 'text-amber-700'
                                        : kot.status === 'served'
                                          ? 'text-slate-500'
                                          : 'text-rose-700'
                                  }`}
                                >
                                  {kot.status === 'preparing' ? 'Cooking' : kot.status}
                                </span>
                              </div>

                              <div className="space-y-1">
                                {kot.items.map((it, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    disabled={kot.status === 'served'}
                                    onClick={() => toggleKotItemDone(kot.id, idx)}
                                    className="w-full text-left flex items-start justify-between gap-2 py-1 px-1.5 rounded hover:bg-slate-50 cursor-pointer"
                                  >
                                    <div className="flex items-start gap-2 min-w-0">
                                      <span
                                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                          it.done
                                            ? 'bg-emerald-600 border-emerald-600 text-white'
                                            : 'border-slate-300 bg-white'
                                        }`}
                                      >
                                        {it.done && <Check className="w-3 h-3" />}
                                      </span>
                                      <div className={it.done ? 'line-through text-slate-400' : ''}>
                                        <span className="font-bold font-mono-num mr-1.5 text-slate-900">
                                          {it.qty}×
                                        </span>
                                        <span className="text-xs font-medium text-slate-800">
                                          {it.name}
                                          {it.variantName ? ` (${it.variantName})` : ''}
                                        </span>
                                        {it.isAddon && (
                                          <span className="ml-1.5 text-[10px] font-bold text-amber-700">
                                            ADDON
                                          </span>
                                        )}
                                        {it.note && (
                                          <div className="text-[11px] text-rose-700">
                                            Note: {it.note}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </button>
                                ))}
                              </div>

                              {(kot.cookName || kot.readyAt) && (
                                <div className="text-[11px] text-slate-500 font-mono-num">
                                  {kot.cookName ? `Cook: ${kot.cookName}` : ''}
                                  {kot.startedAt ? ` · Start: ${kot.startedAt}` : ''}
                                  {kot.readyAt ? ` · Ready: ${kot.readyAt}` : ''}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                                <div className="flex items-center gap-1.5">
                                  {kot.status === 'pending' && (
                                    <button
                                      type="button"
                                      onClick={() => updateKotStatus(kot.id, 'preparing')}
                                      className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      Start Cooking
                                    </button>
                                  )}
                                  {(kot.status === 'pending' || kot.status === 'preparing') && (
                                    <button
                                      type="button"
                                      onClick={() => updateKotStatus(kot.id, 'ready')}
                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <Bell className="w-3 h-3" />
                                      Ready · Inform Counter
                                    </button>
                                  )}
                                  {kot.status === 'ready' && (
                                    <button
                                      type="button"
                                      onClick={() => updateKotStatus(kot.id, 'served')}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      Mark Served
                                    </button>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setKotSlipPreview(kot)}
                                  className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" />
                                  Slip
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : kitchenViewMode === 'cards' ? (
              /* MODE 2: FLAT TICKET CARDS GRID */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {visibleKots.map((kot) => (
                  <div
                    key={kot.id}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                      kot.status === 'ready'
                        ? 'border-emerald-300 bg-emerald-50/30'
                        : kot.priority === 'Rush'
                          ? 'border-rose-300 bg-rose-50/20'
                          : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200">
                        <div>
                          <div className="text-sm font-bold text-slate-900 font-mono-num">
                            {kot.kotNo} · {kot.tableName}
                            {kot.priority === 'Rush' ? ' [RUSH]' : ''}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {kot.orderNo} · {kot.orderType} · {kot.kitchenStation} · {formatElapsedMinutes(kot.createdTimestamp, kot.createdAt)}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold uppercase ${
                            kot.status === 'ready'
                              ? 'text-emerald-700'
                              : kot.status === 'preparing'
                                ? 'text-amber-700'
                                : kot.status === 'served'
                                  ? 'text-slate-500'
                                  : 'text-rose-700'
                          }`}
                        >
                          {kot.status === 'preparing' ? 'Cooking' : kot.status}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {kot.items.map((it, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={kot.status === 'served'}
                            onClick={() => toggleKotItemDone(kot.id, idx)}
                            className="w-full text-left text-xs flex items-start gap-2 py-0.5 cursor-pointer"
                          >
                            <span
                              className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                it.done
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {it.done && <Check className="w-3 h-3" />}
                            </span>
                            <div className={it.done ? 'line-through text-slate-400' : ''}>
                              <span className="font-bold text-slate-900 font-mono-num mr-1.5">
                                {it.qty}×
                              </span>
                              <span className="font-medium text-slate-800">
                                {it.name}
                                {it.variantName ? ` (${it.variantName})` : ''}
                              </span>
                              {it.isAddon && (
                                <span className="ml-1.5 text-[10px] font-bold text-amber-700">
                                  ADDON
                                </span>
                              )}
                              {it.note && (
                                <div className="text-[11px] text-rose-700">Note: {it.note}</div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>

                      {(kot.cookName || kot.readyAt) && (
                        <div className="text-[11px] text-slate-500 font-mono-num pt-1">
                          Cook: {kot.cookName || activeCook}
                          {kot.readyAt ? ` · Ready at ${kot.readyAt}` : ''}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <div className="flex items-center gap-1.5">
                        {kot.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => updateKotStatus(kot.id, 'preparing')}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Start Cooking
                          </button>
                        )}
                        {(kot.status === 'pending' || kot.status === 'preparing') && (
                          <button
                            type="button"
                            onClick={() => updateKotStatus(kot.id, 'ready')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            Ready · Inform Counter
                          </button>
                        )}
                        {kot.status === 'ready' && (
                          <button
                            type="button"
                            onClick={() => updateKotStatus(kot.id, 'served')}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            Mark Served
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setKotSlipPreview(kot)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print KOT
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* MODE 3: DETAILED STATION ORDER SHEET TABLE */
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">KOT / Order</th>
                      <th className="py-2.5 px-3 font-semibold">Table / Type</th>
                      <th className="py-2.5 px-3 font-semibold">Station</th>
                      <th className="py-2.5 px-3 font-semibold">Dishes &amp; Notes</th>
                      <th className="py-2.5 px-3 font-semibold">Waiter / Cook</th>
                      <th className="py-2.5 px-3 font-semibold">Time</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Kitchen Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleKots.map((kot) => (
                      <tr key={kot.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900 whitespace-nowrap">
                          {kot.kotNo}
                          <div className="text-[11px] font-normal text-slate-500">{kot.orderNo}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                          <div className="font-semibold">{kot.tableName}</div>
                          <div className="text-[11px] text-slate-500">{kot.orderType}</div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                          {kot.kitchenStation}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="space-y-0.5">
                            {kot.items.map((it, i) => (
                              <div key={i} className="text-slate-800">
                                <span className="font-mono-num font-bold">{it.qty}×</span>{' '}
                                {it.name}
                                {it.variantName ? ` (${it.variantName})` : ''}
                                {it.note ? <span className="text-rose-700"> — {it.note}</span> : ''}
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          <div>{kot.waiterName || 'Counter'}</div>
                          {kot.cookName && (
                            <div className="text-[11px] text-emerald-700">Cook: {kot.cookName}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-500 whitespace-nowrap">
                          <div>Sent: {kot.createdAt}</div>
                          {kot.readyAt && (
                            <div className="text-emerald-700">Ready: {kot.readyAt}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-bold uppercase whitespace-nowrap">
                          <span
                            className={
                              kot.status === 'ready'
                                ? 'text-emerald-700'
                                : kot.status === 'preparing'
                                  ? 'text-amber-700'
                                  : kot.status === 'served'
                                    ? 'text-slate-500'
                                    : 'text-rose-700'
                            }
                          >
                            {kot.status === 'preparing' ? 'Cooking' : kot.status}
                          </span>
                          {kot.status === 'ready' && (
                            <div className="text-[10px] font-normal text-emerald-700 normal-case">
                              Counter Informed
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                          {kot.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => updateKotStatus(kot.id, 'preparing')}
                              className="px-2.5 py-1 rounded bg-amber-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Cook
                            </button>
                          )}
                          {(kot.status === 'pending' || kot.status === 'preparing') && (
                            <button
                              type="button"
                              onClick={() => updateKotStatus(kot.id, 'ready')}
                              className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Ready
                            </button>
                          )}
                          {kot.status === 'ready' && (
                            <button
                              type="button"
                              onClick={() => updateKotStatus(kot.id, 'served')}
                              className="px-2.5 py-1 rounded bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Served
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setKotSlipPreview(kot)}
                            className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold cursor-pointer"
                          >
                            Slip
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 4: MENU & RECIPE SETUP
         ================================================================= */}
      {activeTab === 'menu' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={menuMgmtSearch}
                onChange={(e) => setMenuMgmtSearch(e.target.value)}
                placeholder="Search menu dishes, categories, stations..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleImportItemsFromInventory}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Import From Inventory
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingMenuId(null);
                  setMenuForm({
                    name: '',
                    code: '',
                    category: 'Main Course',
                    kitchenStation: config.kitchenStations[0] || 'Main Kitchen',
                    price: 0,
                    costPrice: 0,
                    prepMinutes: 15,
                    available: true,
                    linkedItemId: '',
                    variants: [],
                    ingredients: [],
                  });
                  setMenuModalOpen(true);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Menu Dish
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Code</th>
                  <th className="py-2.5 px-3 font-semibold">Dish Name</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold">Kitchen Station</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Food Cost</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Sale Price</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Availability</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {menu
                  .filter((m) => {
                    const q = menuMgmtSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      m.name.toLowerCase().includes(q) ||
                      m.category.toLowerCase().includes(q) ||
                      m.kitchenStation.toLowerCase().includes(q) ||
                      (m.code || '').toLowerCase().includes(q)
                    );
                  })
                  .map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono-num text-slate-500">
                        {m.code || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{m.name}</div>
                        {m.variants && m.variants.length > 0 && (
                          <div className="text-[11px] text-slate-500">
                            Sizes: {m.variants.map((v) => `${v.name} (${v.price})`).join(', ')}
                          </div>
                        )}
                        {m.ingredients && m.ingredients.length > 0 && (
                          <div className="text-[11px] text-emerald-700">
                            Recipe: {m.ingredients.map((ing) => `${ing.qtyPerDish} ${ing.unit} ${ing.name}`).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{m.category}</td>
                      <td className="py-2.5 px-3 text-slate-600">{m.kitchenStation}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                        {formatCurrency(
                          biz.currency,
                          m.costPrice > 0 ? m.costPrice : computeRecipeCost(m.ingredients)
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900">
                        {formatCurrency(biz.currency, m.price)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBiz((b) => ({
                              ...b,
                              restaurantMenu: (b.restaurantMenu || []).map((x) =>
                                x.id === m.id ? { ...x, available: !x.available } : x
                              ),
                            }))
                          }
                          className={`text-xs font-semibold cursor-pointer ${
                            m.available ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {m.available ? 'Available' : 'Sold Out'}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMenuId(m.id);
                            setMenuForm({
                              name: m.name,
                              code: m.code || '',
                              category: m.category,
                              kitchenStation: m.kitchenStation,
                              price: m.price,
                              costPrice: m.costPrice,
                              prepMinutes: m.prepMinutes || 15,
                              available: m.available,
                              linkedItemId: m.linkedItemId || '',
                              variants: m.variants ? [...m.variants] : [],
                              ingredients: m.ingredients ? m.ingredients.map((g) => ({ ...g })) : [],
                            });
                            setMenuModalOpen(true);
                          }}
                          className="text-slate-500 hover:text-emerald-700 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBiz((b) => ({
                              ...b,
                              restaurantMenu: (b.restaurantMenu || []).filter(
                                (x) => x.id !== m.id
                              ),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 4B: KITCHEN PURCHASE, SUPPLIERS, LEDGER & PROFIT/LOSS
         ================================================================= */}
      {activeTab === 'purchases' && (
        <div className="space-y-4">
          {/* Action Header + Sub-Tabs + Period Filter */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-emerald-700" />
                  Kitchen Purchase, Suppliers, Credit Bills &amp; Ledger
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Supplier parties ke sath Cash ya Credit (Udhar) purchase invoices banayein, baad mein Payment Out se pay karein, aur har supplier ka running khata/ledger dekhein.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  {(
                    [
                      { id: 'today', label: 'Today' },
                      { id: 'month', label: 'This Month' },
                      { id: 'all', label: 'All Time' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPurchasePeriodFilter(p.id)}
                      className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                        purchasePeriodFilter === p.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenSupplierModal()}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5 text-sky-700" />
                  Add Supplier
                </button>
                <button
                  type="button"
                  onClick={() => openPayOutModal(selectedLedgerSupplierId || allSuppliers[0]?.id)}
                  className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-900 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Wallet className="w-3.5 h-3.5 text-amber-700" />
                  Pay Supplier (Out)
                </button>
                {onOpenAllPurchases && (
                  <button
                    type="button"
                    onClick={onOpenAllPurchases}
                    className="px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-indigo-600" />
                    All Purchase Invoices
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenPurchaseBill) onOpenPurchaseBill();
                    else openNewKitchenPurchaseModal();
                  }}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Purchase Bill
                </button>
              </div>
            </div>

            {/* Sub-Navigation Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'stock_bills',
                      label: `Purchase Bills & Stock (${kitchenPurchaseData.purchaseBills.length})`,
                      icon: <Package className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'suppliers',
                      label: `Suppliers Data & Payable (${allSuppliers.length})`,
                      icon: <Building2 className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'ledger',
                      label: 'Supplier Ledger (Khata)',
                      icon: <BookOpen className="w-3.5 h-3.5" />,
                    },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setPurchaseSubTab(st.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      purchaseSubTab === st.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {st.icon}
                    <span>{st.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleLoadStarterKitchenItems}
                className="text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:underline cursor-pointer"
              >
                + Load Starter Kitchen Items
              </button>
            </div>
          </div>

          {/* Purchase vs Stock vs Payable vs Sale Profit & Loss Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Kitchen Purchases</div>
              <div className="text-lg font-bold text-amber-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, kitchenPurchaseData.totalPurchased)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {kitchenPurchaseData.purchaseBills.length} bills · Paid:{' '}
                {formatCurrency(biz.currency, kitchenPurchaseData.totalPurchasePaid)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Total Supplier Payable</div>
              <div className="text-lg font-bold text-rose-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, totalSupplierPayable)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Credit / Udhar Baaki ({allSuppliers.length} suppliers)
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Closing Kitchen Stock</div>
              <div className="text-lg font-bold text-sky-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, kitchenPurchaseData.closingStockValue)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {kitchenPurchaseData.allKitchenCount} items ·{' '}
                {kitchenPurchaseData.lowStockCount > 0 ? (
                  <span className="text-rose-600 font-semibold">
                    {kitchenPurchaseData.lowStockCount} Low Stock
                  </span>
                ) : (
                  'Stock Healthy'
                )}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Restaurant Sales</div>
              <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">
                {formatCurrency(biz.currency, kitchenPurchaseData.totalSales)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Dishes &amp; Drinks Sold</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Consumed + Expenses</div>
              <div className="text-lg font-bold text-rose-600 font-mono-num mt-1">
                {formatCurrency(
                  biz.currency,
                  kitchenPurchaseData.consumedCost + kitchenPurchaseData.kitchenExpenses
                )}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Food: {formatCurrency(biz.currency, kitchenPurchaseData.consumedCost)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Net Profit / Loss</div>
              <div
                className={`text-lg font-bold font-mono-num mt-1 ${
                  kitchenPurchaseData.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatCurrency(biz.currency, kitchenPurchaseData.netProfit)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Sales - Food Cost - Expenses</div>
            </div>
          </div>

          {/* SUB-TAB 1: PURCHASE BILLS (WITH CREDIT/PAY NOW) & STOCK */}
          {purchaseSubTab === 'stock_bills' && (
            <div className="space-y-4">
              {kitchenPurchaseData.unpaidRestPurchases.length > 0 && (
                <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-rose-900">
                      Pending Unpaid Kitchen Credit Bills ({kitchenPurchaseData.unpaidRestPurchases.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => openPayOutModal()}
                      className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Pay Supplier Now
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {kitchenPurchaseData.unpaidRestPurchases.map((ub) => {
                      const rem = Math.max(0, Number((ub.grandTotal - getInvEffectivePaid(ub)).toFixed(2)));
                      const matchedSup = allSuppliers.find(
                        (s) =>
                          (ub.partyId && s.id === ub.partyId) ||
                          (ub.partyName || '').trim().toLowerCase() === s.name.trim().toLowerCase()
                      );
                      return (
                        <div
                          key={ub.id}
                          className="bg-white border border-rose-200 rounded-lg px-3 py-2 text-xs flex items-center gap-3"
                        >
                          <div>
                            <div className="font-bold text-slate-900 font-mono-num">
                              {ub.invNo} · {ub.partyName || 'Supplier'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {ub.date} · Due:{' '}
                              <strong className="text-rose-700 font-mono-num">
                                {formatCurrency(biz.currency, rem)}
                              </strong>
                            </div>
                          </div>
                          {(ub.partyId || matchedSup) && (
                            <button
                              type="button"
                              onClick={() => openPayOutModal(ub.partyId || matchedSup?.id, ub)}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Pay Now
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Kitchen Purchase Bills Register */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900">
                    Kitchen Purchase Bills ({kitchenPurchaseData.purchaseBills.length})
                  </div>
                  {onOpenReports && (
                    <button
                      type="button"
                      onClick={() => onOpenReports('restaurant_report')}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Open Full Restaurant P&amp;L Report &rarr;
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Bill #</th>
                        <th className="py-2.5 px-3 font-semibold">Date</th>
                        <th className="py-2.5 px-3 font-semibold">Supplier Party</th>
                        <th className="py-2.5 px-3 font-semibold">Purchased Items</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Paid</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Credit Balance</th>
                        <th className="py-2.5 px-3 font-semibold text-center">Status</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {kitchenPurchaseData.purchaseBills.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-slate-400">
                            No kitchen purchase bills recorded in this period. Click &ldquo;+ New Purchase Bill&rdquo; above.
                          </td>
                        </tr>
                      ) : (
                        kitchenPurchaseData.purchaseBills.map((pb) => {
                          const paidVal = getInvEffectivePaid(pb);
                          const balDue = Math.max(0, Number((pb.grandTotal - paidVal).toFixed(2)));
                          const statusTxt =
                            balDue <= 0.01 ? 'Paid' : paidVal > 0.01 ? 'Partial' : 'Unpaid';
                          const matchedSupObj = allSuppliers.find(
                            (s) =>
                              (pb.partyId && s.id === pb.partyId) ||
                              (pb.partyName || '').trim().toLowerCase() === s.name.trim().toLowerCase()
                          );
                          return (
                            <tr key={pb.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">
                                {pb.invNo}
                              </td>
                              <td className="py-2.5 px-3 font-mono-num text-slate-500">
                                {pb.date}
                                {pb.dueDate && balDue > 0.01 && (
                                  <div className="text-[10px] text-amber-700">Due: {pb.dueDate}</div>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                {pb.partyId ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedLedgerSupplierId(pb.partyId);
                                      setPurchaseSubTab('ledger');
                                    }}
                                    className="font-semibold text-sky-700 hover:underline cursor-pointer text-left"
                                  >
                                    {pb.partyName || 'Supplier'}
                                  </button>
                                ) : (
                                  <span className="text-slate-800">{pb.partyName || 'Mandi Cash'}</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">
                                {pb.lines.map((l) => `${l.qty} ${l.unit} ${l.name}`).join(', ')}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900">
                                {formatCurrency(biz.currency, pb.grandTotal)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">
                                {formatCurrency(biz.currency, paidVal)}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                                  balDue > 0.01 ? 'text-rose-700' : 'text-slate-400'
                                }`}
                              >
                                {balDue > 0.01 ? formatCurrency(biz.currency, balDue) : '0'}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                    statusTxt === 'Paid'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : statusTxt === 'Partial'
                                        ? 'bg-amber-50 text-amber-700'
                                        : 'bg-rose-50 text-rose-700'
                                  }`}
                                >
                                  {statusTxt}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                                {balDue > 0.01 && (pb.partyId || matchedSupObj) && (
                                  <button
                                    type="button"
                                    onClick={() => openPayOutModal(pb.partyId || matchedSupObj?.id, pb)}
                                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Pay Now
                                  </button>
                                )}
                                {onOpenPurchaseBill && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPurchaseBill(pb)}
                                    className="text-indigo-700 hover:underline font-semibold cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onPrintInvoice(pb, 'Kitchen Purchase Bill', false)}
                                  className="text-slate-700 hover:underline font-semibold cursor-pointer"
                                >
                                  Print
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Kitchen Raw Material Stock & Consumption Table */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-bold text-slate-900">
                    Kitchen Stock In Hand &amp; Recipe Consumption ({kitchenPurchaseData.kitchenItems.length})
                  </div>
                  <div className="relative min-w-[220px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={purchaseSearch}
                      onChange={(e) => setPurchaseSearch(e.target.value)}
                      placeholder="Search chicken, beef, sabzi..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Item / Material</th>
                        <th className="py-2.5 px-3 font-semibold">Store / Unit</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Purchased (Period)</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Used / Sold</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Stock In Hand</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Last Buy Rate</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Stock Value</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Wastage / Adj</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {kitchenPurchaseData.kitchenItems.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-400">
                            Click &ldquo;+ Load Starter Kitchen Items&rdquo; or &ldquo;+ New Purchase Bill&rdquo; to track Chicken, Beef, Sabzi, Kabab, and Cold Drinks.
                          </td>
                        </tr>
                      ) : (
                        kitchenPurchaseData.kitchenItems.map((row) => (
                          <tr key={row.item.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {row.item.name}
                              {row.isLow && (
                                <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                  LOW STOCK
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">
                              {row.item.location || 'Kitchen Store'} · {row.item.unit || 'KG'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-semibold">
                              +{row.purchasedQty}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-amber-700 font-semibold">
                              -{row.consumedQty}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                                row.item.stock <= 0
                                  ? 'text-rose-700'
                                  : row.isLow
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                              }`}
                            >
                              {row.item.stock} {row.item.unit}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                              {formatCurrency(biz.currency, row.item.buyPrice)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900">
                              {formatCurrency(biz.currency, row.stockValue)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setWastageTargetItem(row.item);
                                  setWastageQty('1');
                                  setWastageNote('Kitchen spoilage / manual usage');
                                }}
                                className="text-rose-600 hover:underline font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <MinusCircle className="w-3.5 h-3.5" />
                                Adjust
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
          )}

          {/* SUB-TAB 2: SUPPLIERS DIRECTORY & PAYABLE */}
          {purchaseSubTab === 'suppliers' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={supplierSearch}
                    onChange={(e) => setSupplierSearch(e.target.value)}
                    placeholder="Search supplier name, phone, address..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenSupplierModal()}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add New Supplier
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Supplier Party Name</th>
                      <th className="py-2.5 px-3 font-semibold">Phone &amp; Address</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Bills</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Purchased</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Paid</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Balance Payable</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {supplierSummaries.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400">
                          No suppliers added yet. Click &ldquo;Add New Supplier&rdquo; to save chicken, meat, sabzi, or beverage vendor details.
                        </td>
                      </tr>
                    ) : (
                      supplierSummaries.map((row) => (
                        <tr key={row.supplier.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{row.supplier.name}</div>
                            {row.unpaidCount > 0 && (
                              <div className="text-[11px] text-rose-600 font-semibold">
                                {row.unpaidCount} unpaid credit bill{row.unpaidCount > 1 ? 's' : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {row.supplier.phone ? (
                              <div className="flex items-center gap-1 font-mono-num">
                                <Phone className="w-3 h-3 text-slate-400" />
                                {row.supplier.phone}
                              </div>
                            ) : (
                              '—'
                            )}
                            {row.supplier.billingAddress && (
                              <div className="text-[11px] text-slate-500">
                                {row.supplier.billingAddress}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                            {row.billCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                            {formatCurrency(biz.currency, row.totalPurchased)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700">
                            {formatCurrency(biz.currency, row.totalSettled)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                              row.currentPayable > 0.01 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatCurrency(biz.currency, row.currentPayable)}
                          </td>
                          <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openNewKitchenPurchaseModal(row.supplier.id)}
                              className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              + Credit Bill
                            </button>
                            {row.currentPayable > 0.01 && (
                              <button
                                type="button"
                                onClick={() => openPayOutModal(row.supplier.id)}
                                className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Pay Out
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLedgerSupplierId(row.supplier.id);
                                setPurchaseSubTab('ledger');
                              }}
                              className="text-sky-700 hover:underline font-semibold cursor-pointer"
                            >
                              Ledger
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenSupplierModal(row.supplier)}
                              className="text-slate-500 hover:text-emerald-700 cursor-pointer"
                              title="Edit Supplier"
                            >
                              <Edit3 className="w-3.5 h-3.5 inline" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-TAB 3: SUPPLIER RUNNING LEDGER (KHATA) */}
          {purchaseSubTab === 'ledger' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Select Supplier Party
                    </label>
                    <select
                      value={activeLedgerSupplier?.id || ''}
                      onChange={(e) => setSelectedLedgerSupplierId(e.target.value)}
                      className="min-w-[240px] px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                    >
                      {allSuppliers.length === 0 ? (
                        <option value="">No Suppliers Created</option>
                      ) : (
                        allSuppliers.map((sup) => {
                          const bal = sup.type === 'both' ? Math.max(0, -sup.balance) : Math.max(0, sup.balance);
                          return (
                            <option key={sup.id} value={sup.id}>
                              {sup.name} ({bal > 0.01 ? `Payable: ${formatCurrency(biz.currency, bal)}` : 'Settled'})
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>
                  {activeLedgerSupplier && (
                    <div className="text-xs text-slate-600 space-y-0.5 pt-3 sm:pt-0">
                      {activeLedgerSupplier.phone && (
                        <div>
                          Phone: <span className="font-mono-num font-semibold text-slate-800">{activeLedgerSupplier.phone}</span>
                        </div>
                      )}
                      {activeLedgerSupplier.billingAddress && (
                        <div>Address: {activeLedgerSupplier.billingAddress}</div>
                      )}
                    </div>
                  )}
                </div>

                {activeLedgerSupplier && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openNewKitchenPurchaseModal(activeLedgerSupplier.id)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      + New Credit Purchase
                    </button>
                    <button
                      type="button"
                      onClick={() => openPayOutModal(activeLedgerSupplier.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      Pay Supplier Now
                    </button>
                  </div>
                )}
              </div>

              {!activeSupplierLedger ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Add a supplier first to view their detailed Purchase &amp; Payment Ledger.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">Opening Balance</div>
                      <div className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
                        {formatCurrency(biz.currency, activeSupplierLedger.openingBalance)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">Total Purchased</div>
                      <div className="text-sm font-bold font-mono-num text-amber-700 mt-0.5">
                        {formatCurrency(biz.currency, activeSupplierLedger.totalPurchased)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">Total Paid (Cash/Bank/Out)</div>
                      <div className="text-sm font-bold font-mono-num text-emerald-700 mt-0.5">
                        {formatCurrency(biz.currency, activeSupplierLedger.totalPaid)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                      <div className="text-[11px] text-rose-700 font-semibold">Closing Balance Payable</div>
                      <div className="text-base font-bold font-mono-num text-rose-800 mt-0.5">
                        {formatCurrency(biz.currency, activeSupplierLedger.closingPayable)}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Date</th>
                          <th className="py-2.5 px-3 font-semibold">Type &amp; Ref #</th>
                          <th className="py-2.5 px-3 font-semibold">Details / Items</th>
                          <th className="py-2.5 px-3 font-semibold">Payment Mode</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Purchase (+)</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Paid (-)</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Running Payable</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {Math.abs(activeSupplierLedger.openingBalance) > 0.01 && (
                          <tr className="bg-slate-50/70">
                            <td className="py-2 px-3 font-mono-num text-slate-500">Opening</td>
                            <td className="py-2 px-3 font-semibold text-slate-700">Opening Balance</td>
                            <td className="py-2 px-3 text-slate-500">Brought forward balance</td>
                            <td className="py-2 px-3 text-slate-500">—</td>
                            <td className="py-2 px-3 text-right font-mono-num">—</td>
                            <td className="py-2 px-3 text-right font-mono-num">—</td>
                            <td className="py-2 px-3 text-right font-mono-num font-bold text-slate-900">
                              {formatCurrency(biz.currency, activeSupplierLedger.openingBalance)}
                            </td>
                            <td className="py-2 px-3" />
                          </tr>
                        )}
                        {activeSupplierLedger.rows.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              No purchase bills or payments recorded for this supplier yet.
                            </td>
                          </tr>
                        ) : (
                          activeSupplierLedger.rows.map((ev) => (
                            <tr key={ev.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-mono-num text-slate-500">{ev.date}</td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`font-mono-num font-bold ${
                                    ev.kind === 'purchase' ? 'text-slate-900' : 'text-emerald-700'
                                  }`}
                                >
                                  {ev.refNo}
                                </span>
                                <div className="text-[10px] text-slate-500">{ev.statusLabel}</div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 max-w-xs">{ev.description}</td>
                              <td className="py-2.5 px-3 text-slate-600">{ev.mode}</td>
                              <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                                {ev.billAmount > 0 ? formatCurrency(biz.currency, ev.billAmount) : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-emerald-700">
                                {ev.paidAmount > 0 ? formatCurrency(biz.currency, ev.paidAmount) : '—'}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                                  ev.runningBalance > 0.01 ? 'text-rose-700' : 'text-emerald-700'
                                }`}
                              >
                                {formatCurrency(biz.currency, ev.runningBalance)}
                              </td>
                              <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                                {ev.invoice && (ev.dueAmount || 0) > 0.01 && (
                                  <button
                                    type="button"
                                    onClick={() => openPayOutModal(activeLedgerSupplier?.id, ev.invoice)}
                                    className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Pay Bill
                                  </button>
                                )}
                                {ev.invoice && (
                                  <button
                                    type="button"
                                    onClick={() => onPrintInvoice(ev.invoice!, 'Kitchen Purchase Bill', false)}
                                    className="text-slate-600 hover:underline font-semibold cursor-pointer"
                                  >
                                    Print
                                  </button>
                                )}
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
          )}
        </div>
      )}

      {/* =================================================================
          TAB 5: ORDERS HISTORY & DAILY REPORT
         ================================================================= */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Today Total Sales</div>
              <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">
                {formatCurrency(biz.currency, dashboardStats.todayRevenue)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Dine-In Revenue</div>
              <div className="text-lg font-bold text-emerald-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, dashboardStats.dineInRev)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Takeaway &amp; Delivery</div>
              <div className="text-lg font-bold text-sky-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, dashboardStats.otherRev)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Est. Kitchen Margin</div>
              <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">
                {formatCurrency(biz.currency, dashboardStats.estProfit)}
              </div>
            </div>
          </div>

          {/* Station-Wise Kitchen Sales & Top Selling Dishes Today */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900">
                  Today Sales by Kitchen Station (Kitchen / BBQ / Tandoor)
                </h3>
                <span className="text-[11px] text-slate-500 font-mono-num">{today}</span>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Station</th>
                      <th className="py-2 px-3 font-semibold text-right">Qty Sold</th>
                      <th className="py-2 px-3 font-semibold text-right">Sales</th>
                      <th className="py-2 px-3 font-semibold text-right">Est. Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stationSalesSummary.map((row) => (
                      <tr key={row.station}>
                        <td className="py-2 px-3 font-semibold text-slate-800">{row.station}</td>
                        <td className="py-2 px-3 text-right font-mono-num text-slate-600">{row.qty}</td>
                        <td className="py-2 px-3 text-right font-mono-num font-bold text-slate-900">
                          {formatCurrency(biz.currency, row.sales)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-emerald-700">
                          {formatCurrency(biz.currency, Math.max(0, row.sales - row.cost))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900">Top Selling Dishes Today</h3>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Summary
                </button>
              </div>
              {topDishesSummary.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Settle restaurant bills today to view top selling dishes.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Dish</th>
                        <th className="py-2 px-3 font-semibold">Station</th>
                        <th className="py-2 px-3 font-semibold text-right">Qty</th>
                        <th className="py-2 px-3 font-semibold text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topDishesSummary.map((d) => (
                        <tr key={d.name}>
                          <td className="py-2 px-3 font-semibold text-slate-800">{d.name}</td>
                          <td className="py-2 px-3 text-slate-500">{d.station}</td>
                          <td className="py-2 px-3 text-right font-mono-num font-bold text-slate-900">{d.qty}</td>
                          <td className="py-2 px-3 text-right font-mono-num text-emerald-700">
                            {formatCurrency(biz.currency, d.revenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ordersSearch}
                  onChange={(e) => setOrdersSearch(e.target.value)}
                  placeholder="Search order #, table, guest, waiter..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div className="flex gap-1.5">
                {(['all', 'open', 'billed', 'cancelled'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrdersStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      ordersStatusFilter === st
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Order #</th>
                    <th className="py-2.5 px-3 font-semibold">Date / Time</th>
                    <th className="py-2.5 px-3 font-semibold">Type &amp; Table</th>
                    <th className="py-2.5 px-3 font-semibold">Guest / Customer</th>
                    <th className="py-2.5 px-3 font-semibold">Items</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleOrders.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No restaurant orders recorded yet.
                      </td>
                    </tr>
                  ) : (
                    visibleOrders.map((o) => {
                      const inv = o.linkedInvoiceId
                        ? biz.invoices.find((x) => x.id === o.linkedInvoiceId)
                        : undefined;
                      return (
                        <tr key={o.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">
                            {o.orderNo}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-500">
                            {o.date} · {o.createdAt}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {o.orderType}
                            {o.tableName ? ` · ${o.tableName}` : ''}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">{o.customerName}</td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-600">
                            {o.items.reduce((s, x) => s + x.qty, 0)} items
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900">
                            {formatCurrency(biz.currency, o.grandTotal)}
                          </td>
                          <td className="py-2.5 px-3 font-semibold capitalize">
                            <span
                              className={
                                o.status === 'billed'
                                  ? 'text-emerald-700'
                                  : o.status === 'cancelled'
                                    ? 'text-rose-600'
                                    : 'text-amber-700'
                              }
                            >
                              {o.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                            {o.status !== 'billed' && o.status !== 'cancelled' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => loadOrderIntoPos(o)}
                                  className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                                >
                                  Resume
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateBiz((b) => ({
                                      ...b,
                                      restaurantOrders: (b.restaurantOrders || []).map((x) =>
                                        x.id === o.id ? { ...x, status: 'cancelled' } : x
                                      ),
                                      restaurantTables: (b.restaurantTables || []).map((t) =>
                                        t.activeOrderId === o.id
                                          ? {
                                              ...t,
                                              status: 'available',
                                              activeOrderId: undefined,
                                              guestCount: undefined,
                                            }
                                          : t
                                      ),
                                    }));
                                  }}
                                  className="text-rose-600 hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                            {inv && (
                              <button
                                type="button"
                                onClick={() => onPrintInvoice(inv, 'Restaurant Bill', false)}
                                className="text-slate-700 font-semibold hover:underline cursor-pointer"
                              >
                                Print / WhatsApp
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
          </div>
        </div>
      )}

      {/* =================================================================
          MODALS
         ================================================================= */}

      {/* Variant Picker Modal */}
      {variantPickerItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">
                Select Size / Portion — {variantPickerItem.name}
              </div>
              <button
                type="button"
                onClick={() => setVariantPickerItem(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              {(variantPickerItem.variants || []).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    handleAddMenuItemToDraft(variantPickerItem, v);
                    setVariantPickerItem(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40 flex items-center justify-between text-xs font-semibold cursor-pointer"
                >
                  <span>{v.name}</span>
                  <span className="font-mono-num text-emerald-700">
                    {formatCurrency(biz.currency, v.price)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Settle & Print Bill Modal */}
      {settleModalOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Settle Bill — {settleModalOrder.orderNo}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {settleModalOrder.orderType}
                  {settleModalOrder.tableName ? ` · ${settleModalOrder.tableName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettleModalOrder(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {(() => {
                const disc = Math.max(0, Number(settleDiscountAmt) || 0);
                const payable = Math.max(
                  0,
                  settleModalOrder.subtotal -
                    disc +
                    settleModalOrder.serviceChargeAmt +
                    settleModalOrder.packagingAmt +
                    settleModalOrder.deliveryFeeAmt +
                    settleModalOrder.taxAmt
                );
                const tendered = Math.max(0, Number(settleCashTendered) || 0);
                const change = Math.max(0, tendered - payable);
                return (
                  <>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600">Net Payable</span>
                      <span className="text-lg font-bold text-emerald-700 font-mono-num">
                        {formatCurrency(biz.currency, payable)}
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Discount Amount ({biz.currency})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={settleDiscountAmt}
                        onChange={(e) => {
                          setSettleDiscountAmt(e.target.value);
                          const d = Math.max(0, Number(e.target.value) || 0);
                          const nextNet = Math.max(
                            0,
                            settleModalOrder.subtotal -
                              d +
                              settleModalOrder.serviceChargeAmt +
                              settleModalOrder.packagingAmt +
                              settleModalOrder.deliveryFeeAmt +
                              settleModalOrder.taxAmt
                          );
                          setSettleCashTendered(String(nextNet.toFixed(2)));
                          setSettleCashAmt(String(nextNet.toFixed(2)));
                        }}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                        Payment Mode
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'cash', label: 'Cash' },
                            { id: 'bank', label: 'Card / Bank' },
                            { id: 'split', label: 'Split' },
                            { id: 'credit', label: 'Credit' },
                          ] as const
                        ).map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setSettlePayMode(pm.id)}
                            className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                              settlePayMode === pm.id
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {settlePayMode === 'cash' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Cash Received
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={settleCashTendered}
                            onChange={(e) => setSettleCashTendered(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                          />
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                          <div className="text-[11px] text-slate-500">Change Return</div>
                          <div className="text-sm font-bold text-slate-900 font-mono-num">
                            {formatCurrency(biz.currency, change)}
                          </div>
                        </div>
                      </div>
                    )}

                    {(settlePayMode === 'bank' || settlePayMode === 'split') && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Card POS / Bank Account
                        </label>
                        <select
                          value={settleBankName}
                          onChange={(e) => setSettleBankName(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        >
                          {biz.banks.map((bk) => (
                            <option key={bk.id} value={bk.name}>
                              {bk.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {settlePayMode === 'split' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Cash Portion
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={settleCashAmt}
                            onChange={(e) => setSettleCashAmt(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Card / Bank Portion
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={settleBankAmt}
                            onChange={(e) => setSettleBankAmt(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                          />
                        </div>
                      </div>
                    )}

                    {settlePayMode === 'credit' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Customer Account (Khata) *
                        </label>
                        <select
                          value={settlePartyId}
                          onChange={(e) => setSettlePartyId(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        >
                          <option value="">Select Customer...</option>
                          {biz.parties
                            .filter((p) => p.type !== 'supplier')
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettleModalOrder(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSettleBill}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm &amp; Print Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Table Modal */}
      {tableModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTable}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingTableId ? 'Edit Dining Table' : 'Add Dining Table'}
              </h3>
              <button
                type="button"
                onClick={() => setTableModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Table Name / Number *
                </label>
                <input
                  type="text"
                  required
                  value={tableForm.name}
                  onChange={(e) => setTableForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Table 11 or VIP-2"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Hall / Zone
                </label>
                <select
                  value={tableForm.zone}
                  onChange={(e) => setTableForm((p) => ({ ...p, zone: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {config.floorZones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Seating Capacity
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={tableForm.capacity}
                    onChange={(e) =>
                      setTableForm((p) => ({ ...p, capacity: Number(e.target.value) || 4 }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Table Style
                  </label>
                  <select
                    value={tableForm.shape}
                    onChange={(e) =>
                      setTableForm((p) => ({
                        ...p,
                        shape: e.target.value as 'square' | 'round' | 'booth',
                      }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="square">Standard</option>
                    <option value="round">Round</option>
                    <option value="booth">Family Booth</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTableModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Save Table
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reserve Table Modal */}
      {reserveTableTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Reserve {reserveTableTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setReserveTableTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Guest Name *
                </label>
                <input
                  type="text"
                  value={reserveName}
                  onChange={(e) => setReserveName(e.target.value)}
                  placeholder="Guest full name"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={reservePhone}
                    onChange={(e) => setReservePhone(e.target.value)}
                    placeholder="0300-..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Time &amp; Guests
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="time"
                      value={reserveTime}
                      onChange={(e) => setReserveTime(e.target.value)}
                      className="flex-1 px-2 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="number"
                      min={1}
                      value={reserveGuests}
                      onChange={(e) => setReserveGuests(Number(e.target.value) || 2)}
                      className="w-14 px-2 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReserveTableTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!reserveName.trim()) return;
                  onUpdateBiz((b) => ({
                    ...b,
                    restaurantTables: (b.restaurantTables || []).map((t) =>
                      t.id === reserveTableTarget.id
                        ? {
                            ...t,
                            status: 'reserved',
                            reservationName: reserveName.trim(),
                            reservationPhone: reservePhone.trim(),
                            reservationTime: reserveTime,
                            guestCount: reserveGuests,
                          }
                        : t
                    ),
                  }));
                  setReserveTableTarget(null);
                  flashNotice(`${reserveTableTarget.name} reserved for ${reserveName.trim()}.`);
                }}
                className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Reservation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Table Modal */}
      {transferSourceTable && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Move Order From {transferSourceTable.name}
              </h3>
              <button
                type="button"
                onClick={() => setTransferSourceTable(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <label className="block text-xs font-semibold text-slate-600">
                Select Available Destination Table
              </label>
              <select
                value={transferTargetTableId}
                onChange={(e) => setTransferTargetTableId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Choose Table...</option>
                {tables
                  .filter((t) => t.status === 'available')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.zone})
                    </option>
                  ))}
              </select>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferSourceTable(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const dest = tables.find((t) => t.id === transferTargetTableId);
                  if (!dest || !transferSourceTable.activeOrderId) return;
                  const ordId = transferSourceTable.activeOrderId;
                  onUpdateBiz((b) => ({
                    ...b,
                    restaurantOrders: (b.restaurantOrders || []).map((o) =>
                      o.id === ordId
                        ? { ...o, tableId: dest.id, tableName: dest.name }
                        : o
                    ),
                    restaurantTables: (b.restaurantTables || []).map((t) => {
                      if (t.id === transferSourceTable.id) {
                        return { ...t, status: 'available', activeOrderId: undefined };
                      }
                      if (t.id === dest.id) {
                        return {
                          ...t,
                          status: transferSourceTable.status,
                          activeOrderId: ordId,
                          guestCount: transferSourceTable.guestCount,
                        };
                      }
                      return t;
                    }),
                  }));
                  flashNotice(`Order moved from ${transferSourceTable.name} to ${dest.name}.`);
                  setTransferSourceTable(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Move Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Menu Dish Modal */}
      {menuModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMenuItem}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingMenuId ? 'Edit Menu Dish' : 'Add Menu Dish'}
              </h3>
              <button
                type="button"
                onClick={() => setMenuModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Dish Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={menuForm.name}
                    onChange={(e) => setMenuForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Chicken Handi"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Short Code
                  </label>
                  <input
                    type="text"
                    value={menuForm.code}
                    onChange={(e) => setMenuForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="e.g. 105"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Menu Category
                  </label>
                  <input
                    type="text"
                    value={menuForm.category}
                    onChange={(e) => setMenuForm((p) => ({ ...p, category: e.target.value }))}
                    placeholder="e.g. BBQ & Grill"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kitchen Station (KOT)
                  </label>
                  <select
                    value={menuForm.kitchenStation}
                    onChange={(e) =>
                      setMenuForm((p) => ({ ...p, kitchenStation: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {config.kitchenStations.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Sale Price ({biz.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={menuForm.price}
                    onChange={(e) =>
                      setMenuForm((p) => ({ ...p, price: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Food Cost ({biz.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={menuForm.costPrice}
                    onChange={(e) =>
                      setMenuForm((p) => ({ ...p, costPrice: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Prep Time (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={menuForm.prepMinutes}
                    onChange={(e) =>
                      setMenuForm((p) => ({ ...p, prepMinutes: Number(e.target.value) || 15 }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Link to Inventory Item (Optional Auto-Stock Deduct)
                </label>
                <select
                  value={menuForm.linkedItemId}
                  onChange={(e) => setMenuForm((p) => ({ ...p, linkedItemId: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">None (Kitchen Dish)</option>
                  {biz.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} (Stock: {it.stock})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Portion / Size Variants (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setMenuForm((p) => ({
                        ...p,
                        variants: [
                          ...p.variants,
                          { id: uid(), name: '', price: p.price || 0 },
                        ],
                      }))
                    }
                    className="text-xs font-semibold text-emerald-700 cursor-pointer"
                  >
                    + Add Size
                  </button>
                </div>
                {menuForm.variants.map((v, idx) => (
                  <div key={v.id} className="grid grid-cols-[1fr_110px_auto] gap-2">
                    <input
                      type="text"
                      value={v.name}
                      onChange={(e) =>
                        setMenuForm((p) => ({
                          ...p,
                          variants: p.variants.map((x, i) =>
                            i === idx ? { ...x, name: e.target.value } : x
                          ),
                        }))
                      }
                      placeholder="e.g. Half / Full / Large"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={v.price}
                      onChange={(e) =>
                        setMenuForm((p) => ({
                          ...p,
                          variants: p.variants.map((x, i) =>
                            i === idx ? { ...x, price: Number(e.target.value) || 0 } : x
                          ),
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setMenuForm((p) => ({
                          ...p,
                          variants: p.variants.filter((_, i) => i !== idx),
                        }))
                      }
                      className="px-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  ))}
              </div>

              {/* Recipe Ingredients for Auto Stock Deduction */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-700">
                      Dish Recipe / Raw Ingredients (Auto Stock Deduct)
                    </span>
                    <div className="text-[11px] text-slate-500">
                      e.g. 1 Chicken Karahi = 0.8 KG Chicken + 0.3 KG Sabzi + 0.15 LTR Oil
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {menuForm.ingredients.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setMenuForm((p) => ({
                            ...p,
                            costPrice: computeRecipeCost(p.ingredients),
                          }))
                        }
                        className="text-[11px] font-semibold px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-pointer"
                      >
                        Use Recipe Cost ({formatCurrency(biz.currency, computeRecipeCost(menuForm.ingredients))})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const firstItem = biz.items[0];
                        setMenuForm((p) => ({
                          ...p,
                          ingredients: [
                            ...p.ingredients,
                            {
                              itemId: firstItem?.id || '',
                              name: firstItem?.name || '',
                              unit: firstItem?.unit || 'KG',
                              qtyPerDish: 0.25,
                            },
                          ],
                        }));
                      }}
                      className="text-xs font-semibold text-emerald-700 cursor-pointer whitespace-nowrap"
                    >
                      + Add Ingredient
                    </button>
                  </div>
                </div>
                {menuForm.ingredients.map((ing, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_95px_auto] gap-2 items-center">
                    <select
                      value={ing.itemId}
                      onChange={(e) => {
                        const chosen = biz.items.find((x) => x.id === e.target.value);
                        setMenuForm((p) => ({
                          ...p,
                          ingredients: p.ingredients.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  itemId: e.target.value,
                                  name: chosen?.name || '',
                                  unit: chosen?.unit || 'KG',
                                }
                              : x
                          ),
                        }));
                      }}
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Select Raw Item...</option>
                      {biz.items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name} ({it.unit} · {formatCurrency(biz.currency, it.buyPrice)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={ing.qtyPerDish}
                      onChange={(e) =>
                        setMenuForm((p) => ({
                          ...p,
                          ingredients: p.ingredients.map((x, i) =>
                            i === idx ? { ...x, qtyPerDish: Number(e.target.value) || 0 } : x
                          ),
                        }))
                      }
                      title={`Qty per dish (${ing.unit})`}
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setMenuForm((p) => ({
                          ...p,
                          ingredients: p.ingredients.filter((_, i) => i !== idx),
                        }))
                      }
                      className="px-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMenuModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Save Dish
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Thermal 80mm KOT Slip Preview & Print Modal (Single Station KOT) */}
      {kotSlipPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between print:hidden">
              <span className="text-xs font-bold text-slate-900">
                Kitchen Order Ticket (80mm)
              </span>
              <button
                type="button"
                onClick={() => setKotSlipPreview(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="kot-print-area p-4 font-mono text-xs text-slate-900 space-y-2 bg-white">
              <div className="text-center border-b border-dashed border-slate-400 pb-2">
                <div className="font-bold text-sm">{biz.name}</div>
                <div className="font-bold">KOT — {kotSlipPreview.kitchenStation.toUpperCase()}</div>
                <div>{kotSlipPreview.kotNo} · {kotSlipPreview.orderNo}</div>
                {kotSlipPreview.priority === 'Rush' && (
                  <div className="font-bold text-rose-700">*** RUSH / URGENT ***</div>
                )}
              </div>
              <div className="space-y-0.5 text-[11px] border-b border-dashed border-slate-400 pb-2">
                <div>Type: <strong>{kotSlipPreview.orderType}</strong> ({kotSlipPreview.tableName})</div>
                <div>Station: <strong>{kotSlipPreview.kitchenStation}</strong></div>
                <div>Staff: {kotSlipPreview.waiterName || 'Counter'}</div>
                <div>Time: {kotSlipPreview.createdAt}</div>
              </div>
              <div className="space-y-1.5 border-b border-dashed border-slate-400 pb-2">
                {kotSlipPreview.items.map((it, idx) => (
                  <div key={idx}>
                    <div className="flex justify-between font-bold">
                      <span>
                        {it.qty} × {it.name}{it.variantName ? ` (${it.variantName})` : ''}
                      </span>
                      {it.isAddon && <span>[ADD]</span>}
                    </div>
                    {it.note && <div className="text-[11px] pl-4">* {it.note}</div>}
                  </div>
                ))}
              </div>
              <div className="text-center text-[10px] text-slate-500">
                Total Qty: {kotSlipPreview.items.reduce((s, x) => s + x.qty, 0)}
              </div>
            </div>
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setKotSlipPreview(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => printKotAndClose(() => setKotSlipPreview(null))}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print KOT Slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Station Batch KOT Preview Modal (when 1 order splits across Main Kitchen, BBQ, Tandoor, etc.) */}
      {kotBatchSlipPreview && kotBatchSlipPreview.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between print:hidden">
              <span className="text-xs font-bold text-slate-900">
                Station KOTs Sent ({kotBatchSlipPreview.length} Stations)
              </span>
              <button
                type="button"
                onClick={() => setKotBatchSlipPreview(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="kot-print-area p-4 max-h-[72vh] overflow-y-auto space-y-4 bg-slate-100">
              {kotBatchSlipPreview.map((ks) => (
                <div
                  key={ks.id}
                  className="p-3.5 bg-white border border-slate-200 rounded-lg font-mono text-xs text-slate-900 space-y-2"
                >
                  <div className="text-center border-b border-dashed border-slate-400 pb-1.5">
                    <div className="font-bold text-sm">{biz.name}</div>
                    <div className="font-bold">{ks.kitchenStation.toUpperCase()}</div>
                    <div>
                      {ks.kotNo} · {ks.orderNo} · {ks.tableName} ({ks.orderType})
                    </div>
                  </div>
                  <div className="space-y-1">
                    {ks.items.map((it, idx) => (
                      <div key={idx}>
                        <div className="font-bold">
                          {it.qty} × {it.name}
                          {it.variantName ? ` (${it.variantName})` : ''}
                        </div>
                        {it.note && <div className="text-[11px] pl-4">* {it.note}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setKotBatchSlipPreview(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => printKotAndClose(() => setKotBatchSlipPreview(null))}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print All Station KOTs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Kitchen Display System (KDS) for Chef / Cook Tablet or Monitor */}
      {kdsFullscreen && (
        <div className="fixed inset-0 z-[95] bg-slate-950 text-slate-100 flex flex-col">
          <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ChefHat className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <div className="text-sm font-bold text-white">
                  {biz.name} — Live Kitchen Screen (KDS)
                </div>
                <div className="text-xs text-slate-400 font-mono-num">
                  Active Queue: {dashboardStats.activeKotsCount} · Ready for Counter: {readyCounterAlerts.length}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={kitchenStationFilter}
                onChange={(e) => setKitchenStationFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-white"
              >
                {['All', ...config.kitchenStations].map((st) => (
                  <option key={st} value={st}>
                    Station: {st}
                  </option>
                ))}
              </select>

              <select
                value={activeCook}
                onChange={(e) => setActiveCook(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-white"
              >
                {cooks.map((ck) => (
                  <option key={ck} value={ck}>
                    Cook: {ck}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setKdsFullscreen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                Exit Kitchen Screen
              </button>
            </div>
          </div>

          {/* KDS Station Totals Strip */}
          <div className="px-5 py-2.5 bg-slate-900/60 border-b border-slate-800 flex flex-wrap items-center gap-4 text-xs">
            {stationLoadSummary.map((st) => (
              <button
                key={st.station}
                type="button"
                onClick={() =>
                  setKitchenStationFilter((cur) => (cur === st.station ? 'All' : st.station))
                }
                className={`px-3 py-1.5 rounded-lg border text-left cursor-pointer ${
                  kitchenStationFilter === st.station
                    ? 'border-emerald-500 bg-emerald-950/60 text-white'
                    : 'border-slate-800 bg-slate-900 text-slate-300'
                }`}
              >
                <span className="font-bold">{st.station}</span>
                <span className="ml-2 font-mono-num text-amber-400">{st.pendingCount + st.preparingCount} Cook</span>
                <span className="ml-2 font-mono-num text-emerald-400">{st.readyCount} Ready</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {kots.filter(
              (k) =>
                k.status !== 'served' &&
                (kitchenStationFilter === 'All' ||
                  k.kitchenStation === kitchenStationFilter ||
                  k.kitchenStation.toLowerCase().includes(kitchenStationFilter.toLowerCase()))
            ).length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
                <ChefHat className="w-10 h-10 text-slate-600" />
                <div className="text-base font-semibold text-slate-200">
                  Kitchen Clear — No Pending Orders
                </div>
                <div className="text-xs">
                  New orders sent from Counter POS will appear here automatically.
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {kots
                  .filter(
                    (k) =>
                      k.status !== 'served' &&
                      (kitchenStationFilter === 'All' ||
                        k.kitchenStation === kitchenStationFilter ||
                        k.kitchenStation.toLowerCase().includes(kitchenStationFilter.toLowerCase()))
                  )
                  .map((kot) => (
                    <div
                      key={kot.id}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 bg-slate-900 ${
                        kot.status === 'ready'
                          ? 'border-emerald-500'
                          : kot.priority === 'Rush'
                            ? 'border-rose-500'
                            : 'border-slate-800'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800">
                          <div>
                            <div className="text-sm font-bold text-white font-mono-num flex items-center gap-2">
                              <span>{kot.kotNo}</span>
                              <span>·</span>
                              <span>{kot.tableName}</span>
                            </div>
                            <div className="text-xs text-slate-400 font-mono-num mt-0.5">
                              {kot.kitchenStation} · {kot.orderType} · {formatElapsedMinutes(kot.createdTimestamp, kot.createdAt)}
                            </div>
                          </div>
                          <span
                            className={`text-xs font-bold uppercase ${
                              kot.status === 'ready'
                                ? 'text-emerald-400'
                                : kot.status === 'preparing'
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                            }`}
                          >
                            {kot.priority === 'Rush' ? 'RUSH · ' : ''}
                            {kot.status === 'preparing' ? 'Cooking' : kot.status}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          {kot.items.map((it, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => toggleKotItemDone(kot.id, idx)}
                              className="w-full text-left flex items-start gap-2.5 py-1.5 px-2 rounded-lg hover:bg-slate-800 cursor-pointer"
                            >
                              <span
                                className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                  it.done
                                    ? 'bg-emerald-500 border-emerald-500 text-white'
                                    : 'border-slate-600 bg-slate-950'
                                }`}
                              >
                                {it.done && <Check className="w-3 h-3" />}
                              </span>
                              <div className={it.done ? 'line-through text-slate-500' : 'text-slate-100'}>
                                <span className="font-bold font-mono-num mr-1.5 text-emerald-400">
                                  {it.qty}×
                                </span>
                                <span className="text-sm font-semibold">
                                  {it.name}
                                  {it.variantName ? ` (${it.variantName})` : ''}
                                </span>
                                {it.note && (
                                  <div className="text-xs text-amber-400 mt-0.5 flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    <span>{it.note}</span>
                                  </div>
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-800 flex items-center gap-2">
                        {kot.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => updateKotStatus(kot.id, 'preparing')}
                            className="flex-1 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                          >
                            Start Cooking
                          </button>
                        )}
                        {(kot.status === 'pending' || kot.status === 'preparing') && (
                          <button
                            type="button"
                            onClick={() => updateKotStatus(kot.id, 'ready')}
                            className="flex-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            Ready · Inform Counter
                          </button>
                        )}
                        {kot.status === 'ready' && (
                          <button
                            type="button"
                            onClick={() => updateKotStatus(kot.id, 'served')}
                            className="flex-1 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Mark Served
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Kitchen Mobile / Tablet Link & QR Code (For Cook, BBQ & Tandoor Stations) */}
      {kdsLinkModalOpen && (
        <div className="fixed inset-0 z-[96] bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-700" />
                  Kitchen Screen Link &amp; QR Code (Chef / BBQ / Tandoor)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kitchen wale ke mobile, tablet ya monitor par yeh link khol dein — naye orders bell ke sath aayenge aur wo 1 click mein Order Ready inform kar sakenge.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKdsLinkModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                Select Kitchen Station Screen
              </label>
              <div className="flex flex-wrap gap-1.5">
                {['All', ...config.kitchenStations].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setKdsLinkStation(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      kdsLinkStation === st
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {st === 'All' ? 'All Kitchen Stations' : st}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row items-center gap-4">
              {kdsQrDataUrl ? (
                <img
                  src={kdsQrDataUrl}
                  alt="Kitchen Screen QR Code"
                  className="w-36 h-36 rounded-lg border border-slate-200 bg-white p-1.5 shrink-0"
                />
              ) : (
                <div className="w-36 h-36 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-xs text-slate-400 shrink-0">
                  Generating QR...
                </div>
              )}

              <div className="flex-1 min-w-0 space-y-2.5 w-full">
                <div>
                  <div className="text-[11px] font-semibold text-slate-600 mb-1">
                    Live Kitchen URL ({kdsLinkStation === 'All' ? 'All Stations' : kdsLinkStation}):
                  </div>
                  <div className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-[11px] font-mono-num text-slate-700 break-all">
                    {activeKdsShareUrl}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeKdsShareUrl);
                      setKdsLinkCopied(true);
                      window.setTimeout(() => setKdsLinkCopied(false), 2500);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 flex items-center gap-1.5 cursor-pointer"
                  >
                    {kdsLinkCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied Link!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Link
                      </>
                    )}
                  </button>

                  <a
                    href={activeKdsShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Kitchen Screen
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal: New Kitchen Purchase Bill */}
      {purchaseModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveKitchenPurchase}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  New Kitchen Purchase Bill (Cash / Credit / Party Invoice)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Party ke name par Cash ya Credit (Udhar) invoice banayein — baad mein Pay Out se settle karein.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPurchaseModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Bill Date
                  </label>
                  <input
                    type="date"
                    value={purchaseForm.date}
                    onChange={(e) => setPurchaseForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Supplier Party Name {purchaseForm.payMode === 'credit' ? '*' : ''}
                    </label>
                    <button
                      type="button"
                      onClick={() => setQuickSupplierOpen((v) => !v)}
                      className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                    >
                      {quickSupplierOpen ? 'Hide New Supplier' : '+ Add New Supplier'}
                    </button>
                  </div>
                  <select
                    value={purchaseForm.partyId}
                    onChange={(e) => setPurchaseForm((p) => ({ ...p, partyId: e.target.value }))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Mandi / Cash Walk-in Vendor (No Party Ledger)</option>
                    {allSuppliers.map((p) => {
                      const payable = p.type === 'both' ? Math.max(0, -p.balance) : Math.max(0, p.balance);
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.phone ? ` · ${p.phone}` : ''}
                          {payable > 0.01 ? ` (Payable: ${formatCurrency(biz.currency, payable)})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {quickSupplierOpen && (
                <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                      Supplier Name *
                    </label>
                    <input
                      type="text"
                      value={quickSupName}
                      onChange={(e) => setQuickSupName(e.target.value)}
                      placeholder="e.g. Al-Madina Chicken"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                      Phone
                    </label>
                    <input
                      type="text"
                      value={quickSupPhone}
                      onChange={(e) => setQuickSupPhone(e.target.value)}
                      placeholder="0300-..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                      Address / Shop
                    </label>
                    <input
                      type="text"
                      value={quickSupAddress}
                      onChange={(e) => setQuickSupAddress(e.target.value)}
                      placeholder="Mandi / Market"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleQuickCreateSupplier}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Save Supplier
                  </button>
                </div>
              )}

              {/* Selected Supplier Snapshot */}
              {(() => {
                const chosenSup = allSuppliers.find((s) => s.id === purchaseForm.partyId);
                if (!chosenSup) return null;
                const bal =
                  chosenSup.type === 'both'
                    ? Math.max(0, -chosenSup.balance)
                    : Math.max(0, chosenSup.balance);
                return (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-700">
                      <strong>{chosenSup.name}</strong>
                      {chosenSup.phone ? ` · ${chosenSup.phone}` : ''}
                      {chosenSup.billingAddress ? ` · ${chosenSup.billingAddress}` : ''}
                    </div>
                    <div className="font-mono-num">
                      Previous Payable:{' '}
                      <strong className={bal > 0.01 ? 'text-rose-700' : 'text-emerald-700'}>
                        {formatCurrency(biz.currency, bal)}
                      </strong>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Payment Type
                  </label>
                  <select
                    value={purchaseForm.payMode}
                    onChange={(e) =>
                      setPurchaseForm((p) => ({
                        ...p,
                        payMode: e.target.value as 'cash' | 'petty_cash' | 'bank' | 'credit',
                      }))
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="credit">Credit / Udhar (Baad mein Pay karein)</option>
                    <option value="cash">Cash Counter (Full Paid)</option>
                    {(biz.pettyCashWallets || []).length > 0 && (
                      <option value="petty_cash">Petty Cash Wallet (Full Paid)</option>
                    )}
                    <option value="bank">Bank / Transfer (Full Paid)</option>
                  </select>
                </div>
                {purchaseForm.payMode === 'credit' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Payment Due Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={purchaseForm.dueDate}
                      onChange={(e) => setPurchaseForm((p) => ({ ...p, dueDate: e.target.value }))}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                )}
              </div>

              {purchaseForm.payMode === 'bank' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Bank Account
                  </label>
                  <select
                    value={purchaseForm.bankName}
                    onChange={(e) => setPurchaseForm((p) => ({ ...p, bankName: e.target.value }))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {biz.banks.map((bk) => (
                      <option key={bk.id} value={bk.name}>
                        {bk.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {purchaseForm.payMode === 'petty_cash' && (biz.pettyCashWallets || []).length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Petty Cash Wallet
                  </label>
                  <select
                    value={purchaseForm.pettyCashName}
                    onChange={(e) =>
                      setPurchaseForm((p) => ({ ...p, pettyCashName: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(biz.pettyCashWallets || []).map((pc) => (
                      <option key={pc.id} value={pc.name}>
                        {pc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {purchaseForm.payMode === 'credit' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                      Cash Paid Now (Leave 0 for Full Credit)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={purchaseForm.paidAmount}
                      onChange={(e) => setPurchaseForm((p) => ({ ...p, paidAmount: e.target.value }))}
                      placeholder="0"
                      className="w-full px-3 py-1.5 text-xs border border-amber-300 rounded-lg bg-white font-mono-num"
                    />
                  </div>
                  <div className="flex flex-col justify-center">
                    <span className="text-[11px] font-semibold text-rose-800">
                      Remaining Credit Balance (Supplier Khata):
                    </span>
                    <span className="text-sm font-bold font-mono-num text-rose-700">
                      {formatCurrency(
                        biz.currency,
                        Math.max(
                          0,
                          purchaseForm.lines.reduce((s, l) => s + l.qty * l.price, 0) -
                            (Number(purchaseForm.paidAmount) || 0)
                        )
                      )}
                    </span>
                  </div>
                </div>
              )}

              {/* Quick Create Raw Kitchen Item Bar */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Purchase Items</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQuickItemOpen((v) => !v)}
                      className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                    >
                      {quickItemOpen ? 'Hide Quick Item' : '+ Create New Raw Item'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const first = kitchenPurchaseData.kitchenItems[0]?.item || biz.items[0];
                        setPurchaseForm((p) => ({
                          ...p,
                          lines: [
                            ...p.lines,
                            {
                              rowId: uid(),
                              itemId: first?.id || '',
                              name: first?.name || '',
                              unit: first?.unit || 'KG',
                              qty: 1,
                              price: Number(first?.buyPrice) || 0,
                            },
                          ],
                        }));
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      + Add Line
                    </button>
                  </div>
                </div>

                {quickItemOpen && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-200 items-end">
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        New Item Name *
                      </label>
                      <input
                        type="text"
                        value={quickItemName}
                        onChange={(e) => setQuickItemName(e.target.value)}
                        placeholder="e.g. Chicken / Sabzi"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Unit
                      </label>
                      <select
                        value={quickItemUnit}
                        onChange={(e) => setQuickItemUnit(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="KG">KG</option>
                        <option value="PCS">PCS</option>
                        <option value="LTR">LTR</option>
                        <option value="BTL">BTL</option>
                        <option value="PKT">PKT</option>
                        <option value="DOZ">DOZ</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Buy Rate
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={quickItemBuy}
                        onChange={(e) => setQuickItemBuy(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono-num"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickCreateKitchenItem}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Add Item
                    </button>
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  {purchaseForm.lines.length === 0 ? (
                    <div className="text-xs text-slate-500 py-3 text-center">
                      Click &ldquo;+ Add Line&rdquo; or &ldquo;+ Create New Raw Item&rdquo; to add items.
                    </div>
                  ) : (
                    purchaseForm.lines.map((ln, idx) => (
                      <div
                        key={ln.rowId}
                        className="grid grid-cols-[1fr_75px_95px_95px_auto] gap-2 items-center"
                      >
                        <select
                          value={ln.itemId}
                          onChange={(e) => {
                            const chosen = biz.items.find((x) => x.id === e.target.value);
                            setPurchaseForm((p) => ({
                              ...p,
                              lines: p.lines.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      itemId: e.target.value,
                                      name: chosen?.name || '',
                                      unit: chosen?.unit || 'KG',
                                      price: Number(chosen?.buyPrice) || row.price,
                                    }
                                  : row
                              ),
                            }));
                          }}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">Select Item...</option>
                          {biz.items.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.name} ({it.unit} · Stock: {it.stock})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={ln.qty}
                          onChange={(e) =>
                            setPurchaseForm((p) => ({
                              ...p,
                              lines: p.lines.map((row, i) =>
                                i === idx ? { ...row, qty: Number(e.target.value) || 0 } : row
                              ),
                            }))
                          }
                          placeholder="Qty"
                          className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono-num"
                        />
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={ln.price}
                          onChange={(e) =>
                            setPurchaseForm((p) => ({
                              ...p,
                              lines: p.lines.map((row, i) =>
                                i === idx ? { ...row, price: Number(e.target.value) || 0 } : row
                              ),
                            }))
                          }
                          placeholder="Rate"
                          className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono-num"
                        />
                        <div className="text-right text-xs font-bold font-mono-num text-slate-900">
                          {formatCurrency(biz.currency, ln.qty * ln.price)}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPurchaseForm((p) => ({
                              ...p,
                              lines: p.lines.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600 cursor-pointer px-1"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Bill Notes (Optional)
                </label>
                <input
                  type="text"
                  value={purchaseForm.notes}
                  onChange={(e) => setPurchaseForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="e.g. Morning Chicken & Sabzi Mandi Purchase"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-900">Purchase Bill Total</span>
                <span className="text-lg font-bold text-emerald-800 font-mono-num">
                  {formatCurrency(
                    biz.currency,
                    purchaseForm.lines.reduce((s, l) => s + l.qty * l.price, 0)
                  )}
                </span>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPurchaseModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Save Kitchen Purchase
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add / Edit Kitchen Supplier */}
      {supplierModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSupplier}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingSupplierId ? 'Edit Supplier Party' : 'Add Kitchen Supplier Party'}
              </h3>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Supplier Name *
                </label>
                <input
                  type="text"
                  required
                  value={supplierForm.name}
                  onChange={(e) => setSupplierForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Haji Chicken Center / Sabzi Supplier"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={supplierForm.phone}
                    onChange={(e) => setSupplierForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="0300-0000000"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Credit Days
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={supplierForm.creditDays}
                    onChange={(e) => setSupplierForm((p) => ({ ...p, creditDays: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Shop / Mandi Address
                </label>
                <input
                  type="text"
                  value={supplierForm.billingAddress}
                  onChange={(e) =>
                    setSupplierForm((p) => ({ ...p, billingAddress: e.target.value }))
                  }
                  placeholder="Market / Area"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              {!editingSupplierId && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Opening Payable Balance ({biz.currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={supplierForm.openingBalance}
                    onChange={(e) =>
                      setSupplierForm((p) => ({ ...p, openingBalance: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={supplierForm.notes}
                  onChange={(e) => setSupplierForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Supplies Chicken, Meat, Cold Drinks..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Save Supplier
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Pay Supplier (Payment Out) */}
      {payOutModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePayOut}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pay Supplier (Payment Out)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Reduces supplier credit balance, updates unpaid purchase bills, and records Payment Out.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayOutModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={payOutForm.date}
                    onChange={(e) => setPayOutForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Supplier Party *
                  </label>
                  <select
                    required
                    value={payOutForm.partyId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const sup = allSuppliers.find((s) => s.id === nextId);
                      const supNameLower = (sup?.name || '').trim().toLowerCase();
                      const unpaid = biz.invoices.filter(
                        (i) =>
                          i.type === 'purchase' &&
                          i.status !== 'Cancelled' &&
                          ((i.partyId && i.partyId === nextId) ||
                            (i.partyName || '').trim().toLowerCase() === supNameLower) &&
                          i.grandTotal - getInvEffectivePaid(i) > 0.01
                      );
                      const nextLinks: Record<string, number> = {};
                      let totalUnpaid = 0;
                      unpaid.forEach((b) => {
                        const rem = Number((b.grandTotal - getInvEffectivePaid(b)).toFixed(2));
                        nextLinks[b.id] = rem;
                        totalUnpaid = Number((totalUnpaid + rem).toFixed(2));
                      });
                      const bal = sup
                        ? sup.type === 'both'
                          ? Math.max(0, -sup.balance)
                          : Math.max(0, sup.balance)
                        : 0;
                      const suggest = totalUnpaid > 0 ? totalUnpaid : bal;
                      setPayOutForm((p) => ({
                        ...p,
                        partyId: nextId,
                        linkedBillAmounts: nextLinks,
                        amount: suggest > 0 ? String(suggest.toFixed(2)) : '',
                      }));
                    }}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select Supplier...</option>
                    {allSuppliers.map((sup) => {
                      const bal = sup.type === 'both' ? Math.max(0, -sup.balance) : Math.max(0, sup.balance);
                      return (
                        <option key={sup.id} value={sup.id}>
                          {sup.name} (Payable: {formatCurrency(biz.currency, bal)})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {(() => {
                const sup = allSuppliers.find((s) => s.id === payOutForm.partyId);
                if (!sup) return null;
                const supNameLower = sup.name.trim().toLowerCase();
                const unpaidBills = biz.invoices
                  .filter(
                    (i) =>
                      i.type === 'purchase' &&
                      i.status !== 'Cancelled' &&
                      ((i.partyId && i.partyId === sup.id) ||
                        (i.partyName || '').trim().toLowerCase() === supNameLower) &&
                      i.grandTotal - getInvEffectivePaid(i) > 0.01
                  )
                  .sort((a, b) => a.date.localeCompare(b.date));
                const payable = sup.type === 'both' ? Math.max(0, -sup.balance) : Math.max(0, sup.balance);

                return (
                  <div className="space-y-2">
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-rose-900">Supplier Total Payable Balance:</span>
                      <span className="font-bold font-mono-num text-rose-800">
                        {formatCurrency(biz.currency, payable)}
                      </span>
                    </div>

                    {unpaidBills.length > 0 ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-700">
                          Link Payment to Unpaid Credit Bills ({unpaidBills.length}):
                        </div>
                        {unpaidBills.map((ub) => {
                          const rem = Number((ub.grandTotal - getInvEffectivePaid(ub)).toFixed(2));
                          const checked = (payOutForm.linkedBillAmounts[ub.id] || 0) > 0;
                          return (
                            <label
                              key={ub.id}
                              className="flex items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded px-2.5 py-1.5 cursor-pointer"
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const nextLinks = { ...payOutForm.linkedBillAmounts };
                                    if (e.target.checked) {
                                      nextLinks[ub.id] = rem;
                                    } else {
                                      delete nextLinks[ub.id];
                                    }
                                    const sum = Object.values(nextLinks).reduce((s, v) => s + v, 0);
                                    setPayOutForm((p) => ({
                                      ...p,
                                      linkedBillAmounts: nextLinks,
                                      amount: sum > 0 ? String(sum.toFixed(2)) : p.amount,
                                    }));
                                  }}
                                />
                                <span className="font-mono-num font-bold text-slate-900">{ub.invNo}</span>
                                <span className="text-slate-500">({ub.date})</span>
                              </div>
                              <span className="font-mono-num font-semibold text-rose-700">
                                Due: {formatCurrency(biz.currency, rem)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
                        {payable > 0.01
                          ? `No separate unpaid bills left — remaining ${formatCurrency(biz.currency, payable)} is Opening / Unbilled Supplier Balance. Enter amount below to pay.`
                          : 'No unpaid credit bills pending for this supplier.'}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Amount to Pay ({biz.currency}) *
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    required
                    value={payOutForm.amount}
                    onChange={(e) => setPayOutForm((p) => ({ ...p, amount: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Pay Via
                  </label>
                  <select
                    value={payOutForm.payMode}
                    onChange={(e) =>
                      setPayOutForm((p) => ({
                        ...p,
                        payMode: e.target.value as 'cash' | 'bank' | 'petty_cash',
                      }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="cash">Cash Counter</option>
                    <option value="bank">Bank / Transfer</option>
                    {(biz.pettyCashWallets || []).length > 0 && (
                      <option value="petty_cash">Petty Cash Wallet</option>
                    )}
                  </select>
                </div>
              </div>

              {payOutForm.payMode === 'bank' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Bank Account
                  </label>
                  <select
                    value={payOutForm.bankName}
                    onChange={(e) => setPayOutForm((p) => ({ ...p, bankName: e.target.value }))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {biz.banks.map((bk) => (
                      <option key={bk.id} value={bk.name}>
                        {bk.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {payOutForm.payMode === 'petty_cash' && (biz.pettyCashWallets || []).length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Petty Cash Wallet
                  </label>
                  <select
                    value={payOutForm.pettyCashName}
                    onChange={(e) =>
                      setPayOutForm((p) => ({ ...p, pettyCashName: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(biz.pettyCashWallets || []).map((pc) => (
                      <option key={pc.id} value={pc.name}>
                        {pc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Reference / Slip # (Optional)
                  </label>
                  <input
                    type="text"
                    value={payOutForm.reference}
                    onChange={(e) => setPayOutForm((p) => ({ ...p, reference: e.target.value }))}
                    placeholder="Chq / Slip #"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={payOutForm.note}
                    onChange={(e) => setPayOutForm((p) => ({ ...p, note: e.target.value }))}
                    placeholder="Paid for Chicken/Sabzi bills"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayOutModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Payment Out
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Kitchen Wastage / Manual Stock Adjustment */}
      {wastageTargetItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRecordWastage}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Adjust / Deduct Stock — {wastageTargetItem.name}
              </h3>
              <button
                type="button"
                onClick={() => setWastageTargetItem(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="text-xs text-slate-600">
                Current Stock:{' '}
                <strong className="font-mono-num text-slate-900">
                  {wastageTargetItem.stock} {wastageTargetItem.unit}
                </strong>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Qty to Deduct ({wastageTargetItem.unit})
                </label>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  required
                  value={wastageQty}
                  onChange={(e) => setWastageQty(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Reason
                </label>
                <input
                  type="text"
                  value={wastageNote}
                  onChange={(e) => setWastageNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWastageTargetItem(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                Deduct Stock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
