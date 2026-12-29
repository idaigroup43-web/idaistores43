import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bike,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Flame,
  Layers,
  MessageCircle,
  MinusCircle,
  Package,
  Phone,
  Pizza,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Trash2,
  Truck,
  UserPlus,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  InvoiceLine,
  InvoiceRecord,
  ItemRecord,
  PartyRecord,
  PaymentLinkedTxn,
  PaymentRecord,
  PizzaMenuItem,
  PizzaOrder,
  PizzaOrderItem,
  PizzaOrderType,
  PizzaOvenStage,
  PizzaRider,
  PizzaSizeCode,
  ReportTab,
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
  createDefaultPizzaMenu,
  createDefaultPizzaRiders,
  getPizzaConfig,
  PIZZA_CATEGORIES,
  PIZZA_OVEN_STAGES,
  PIZZA_QUICK_NOTES,
  STARTER_PIZZA_ITEMS,
} from '../data/pizzaDefaults';
import { buildWhatsAppChatUrl } from '../utils/whatsapp';
import { applySavePaymentOutToBiz, getInvoiceDirectPaid } from '../utils/txAccounting';
import { computeDocumentPaymentStatus, getInvoiceEffectivePaid } from '../utils/documentLinking';

interface PizzaShopModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveInvoice: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onPrintInvoice: (inv: InvoiceRecord, docTitle?: string, autoPrint?: boolean) => void;
  onOpenSettings?: () => void;
  onOpenReports?: (tab: ReportTab) => void;
  onOpenPurchaseBill?: (existingInv?: InvoiceRecord) => void;
  onOpenAllPurchases?: () => void;
}

type PizzaTab = 'pos' | 'oven' | 'menu' | 'riders' | 'purchases' | 'report';

function createNextPizzaOrderNo(prefix: string, orders: PizzaOrder[]): string {
  const maxNum = orders.reduce((max, o) => {
    const digits = Number(String(o.orderNo || '').replace(/\D+/g, ''));
    return Number.isFinite(digits) && digits > max ? digits : max;
  }, 1000);
  return `${prefix}${maxNum + 1}`;
}

export const PizzaShopModule: React.FC<PizzaShopModuleProps> = ({
  biz,
  onUpdateBiz,
  onSaveInvoice,
  onPrintInvoice,
  onOpenSettings,
  onOpenReports,
  onOpenPurchaseBill,
  onOpenAllPurchases,
}) => {
  const config = useMemo(() => getPizzaConfig(biz), [biz]);
  const menu = useMemo(
    () =>
      biz.pizzaMenu && biz.pizzaMenu.length > 0
        ? biz.pizzaMenu
        : createDefaultPizzaMenu(biz.currency),
    [biz.pizzaMenu, biz.currency]
  );
  const riders = useMemo(
    () =>
      biz.pizzaRiders && biz.pizzaRiders.length > 0
        ? biz.pizzaRiders
        : createDefaultPizzaRiders(),
    [biz.pizzaRiders]
  );
  const orders = useMemo(() => biz.pizzaOrders || [], [biz.pizzaOrders]);

  useEffect(() => {
    if (!biz.pizzaMenu || biz.pizzaMenu.length === 0 || !biz.pizzaConfig || !biz.pizzaRiders) {
      onUpdateBiz((b) => ({
        ...b,
        pizzaConfig: b.pizzaConfig || getPizzaConfig(b),
        pizzaMenu:
          b.pizzaMenu && b.pizzaMenu.length > 0
            ? b.pizzaMenu
            : createDefaultPizzaMenu(b.currency),
        pizzaRiders:
          b.pizzaRiders && b.pizzaRiders.length > 0 ? b.pizzaRiders : createDefaultPizzaRiders(),
        pizzaOrders: b.pizzaOrders || [],
      }));
    }
  }, [biz.id]);

  const [activeTab, setActiveTab] = useState<PizzaTab>('pos');
  const [notice, setNotice] = useState('');
  const [menuCategory, setMenuCategory] = useState<'All' | PizzaMenuItem['category']>('All');
  const [menuSearch, setMenuSearch] = useState('');

  // Draft Order Ticket
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [draftOrderType, setDraftOrderType] = useState<PizzaOrderType>('Takeaway');
  const [draftTableOrCounter, setDraftTableOrCounter] = useState('Counter 1');
  const [draftCustomerId, setDraftCustomerId] = useState('');
  const [draftCustomerName, setDraftCustomerName] = useState('Walk-in Customer');
  const [draftCustomerPhone, setDraftCustomerPhone] = useState('');
  const [draftZone, setDraftZone] = useState(config.deliveryZones[0] || '');
  const [draftAddress, setDraftAddress] = useState('');
  const [draftRiderId, setDraftRiderId] = useState(riders[0]?.id || '');
  const [draftItems, setDraftItems] = useState<PizzaOrderItem[]>([]);
  const [draftDiscountAmt, setDraftDiscountAmt] = useState<number>(0);
  const [draftDeliveryFee, setDraftDeliveryFee] = useState<number>(0);
  const [draftPayMode, setDraftPayMode] = useState<PizzaOrder['payMode']>('cash');
  const [draftPaidAmt, setDraftPaidAmt] = useState<number>(0);
  const [draftNotes, setDraftNotes] = useState('');

  // Pizza Customizer Modal
  const [customizingPizza, setCustomizingPizza] = useState<PizzaMenuItem | null>(null);
  const [pickSize, setPickSize] = useState<PizzaSizeCode>('Large');
  const [pickCrust, setPickCrust] = useState<string>(config.crustTypes[0]?.name || 'Classic Hand-Tossed');
  const [pickHalfFlavor, setPickHalfFlavor] = useState<string>('');
  const [pickToppings, setPickToppings] = useState<string[]>([]);
  const [pickNote, setPickNote] = useState<string>('');
  const [pickQty, setPickQty] = useState<number>(1);

  // Oven Queue & Slip Preview
  const [ovenStageFilter, setOvenStageFilter] = useState<'active' | 'all' | PizzaOvenStage>('active');
  const [slipOrder, setSlipOrder] = useState<PizzaOrder | null>(null);

  // Pizza Kitchen Purchases, Suppliers, Ledger & Pay Out
  const [purchaseSubTab, setPurchaseSubTab] = useState<'stock_bills' | 'suppliers' | 'ledger'>('stock_bills');
  const [purchasePeriodFilter, setPurchasePeriodFilter] = useState<'today' | 'month' | 'all'>('month');
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [selectedLedgerSupplierId, setSelectedLedgerSupplierId] = useState('');
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    phone: '',
    billingAddress: '',
    creditDays: '15',
    openingBalance: '0',
    notes: '',
  });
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
    amount: '',
    payMode: 'cash',
    bankName: biz.banks[0]?.name || 'Bank',
    pettyCashName: (biz.pettyCashWallets || [])[0]?.name || 'Petty Cash',
    reference: '',
    note: '',
    linkedBillAmounts: {},
  });
  const [wastageTargetItem, setWastageTargetItem] = useState<ItemRecord | null>(null);
  const [wastageQty, setWastageQty] = useState('1');
  const [wastageNote, setWastageNote] = useState('Pizza dough / cheese spoilage');

  // Menu Item Modal
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenuId, setEditingMenuId] = useState<string | null>(null);
  const [menuForm, setMenuForm] = useState<{
    name: string;
    code: string;
    category: PizzaMenuItem['category'];
    isCustomizablePizza: boolean;
    smallPrice: number;
    mediumPrice: number;
    largePrice: number;
    jumboPrice: number;
    singlePrice: number;
    costPrice: number;
    ovenMinutes: number;
    active: boolean;
    description: string;
  }>({
    name: '',
    code: '',
    category: 'Classic Pizzas',
    isCustomizablePizza: true,
    smallPrice: 0,
    mediumPrice: 0,
    largePrice: 0,
    jumboPrice: 0,
    singlePrice: 0,
    costPrice: 0,
    ovenMinutes: 12,
    active: true,
    description: '',
  });

  // Rider Modal
  const [newRiderName, setNewRiderName] = useState('');
  const [newRiderPhone, setNewRiderPhone] = useState('');
  const [newRiderBike, setNewRiderBike] = useState('');

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4000);
  };

  // Calculations
  const draftSubtotal = useMemo(
    () => Number(draftItems.reduce((s, it) => s + it.unitPrice * it.qty, 0).toFixed(2)),
    [draftItems]
  );
  const effectiveDeliveryFee = draftOrderType === 'Delivery' ? Math.max(0, Number(draftDeliveryFee) || 0) : 0;
  const draftTaxable = Math.max(0, draftSubtotal - (Number(draftDiscountAmt) || 0));
  const draftTaxAmt = Number(((draftTaxable * (config.taxPct || 0)) / 100).toFixed(2));
  const draftGrandTotal = Number((draftTaxable + effectiveDeliveryFee + draftTaxAmt).toFixed(2));

  useEffect(() => {
    if (draftOrderType === 'Delivery' && draftDeliveryFee === 0) {
      setDraftDeliveryFee(config.defaultDeliveryFee || 0);
    } else if (draftOrderType !== 'Delivery') {
      setDraftDeliveryFee(0);
    }
  }, [draftOrderType]);

  const customizableFlavors = useMemo(
    () => menu.filter((m) => m.active && m.isCustomizablePizza),
    [menu]
  );

  const openPizzaCustomizer = (item: PizzaMenuItem) => {
    if (!item.isCustomizablePizza) {
      const price =
        item.sizePrices.Single ??
        item.sizePrices.Large ??
        item.sizePrices.Medium ??
        item.sizePrices.Small ??
        0;
      const newLine: PizzaOrderItem = {
        id: uid(),
        menuItemId: item.id,
        name: item.name,
        category: item.category,
        size: 'Single',
        toppings: [],
        qty: 1,
        unitPrice: price,
        costPrice: item.costPrice,
      };
      setDraftItems((prev) => {
        const idx = prev.findIndex((x) => x.menuItemId === item.id && x.size === 'Single' && !x.note);
        if (idx >= 0) {
          return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
        }
        return [...prev, newLine];
      });
      return;
    }

    const firstValidSize: PizzaSizeCode = item.sizePrices.Large
      ? 'Large'
      : item.sizePrices.Medium
        ? 'Medium'
        : item.sizePrices.Small
          ? 'Small'
          : 'Jumbo';
    setCustomizingPizza(item);
    setPickSize(firstValidSize);
    setPickCrust(config.crustTypes[0]?.name || 'Classic Hand-Tossed');
    setPickHalfFlavor('');
    setPickToppings([]);
    setPickNote('');
    setPickQty(1);
  };

  const customizerUnitPrice = useMemo(() => {
    if (!customizingPizza) return 0;
    const base =
      (pickSize === 'Small'
        ? customizingPizza.sizePrices.Small
        : pickSize === 'Medium'
          ? customizingPizza.sizePrices.Medium
          : pickSize === 'Large'
            ? customizingPizza.sizePrices.Large
            : customizingPizza.sizePrices.Jumbo) || 0;

    let halfBase = base;
    if (pickHalfFlavor) {
      const second = menu.find((m) => m.name === pickHalfFlavor);
      const secondPrice =
        (pickSize === 'Small'
          ? second?.sizePrices.Small
          : pickSize === 'Medium'
            ? second?.sizePrices.Medium
            : pickSize === 'Large'
              ? second?.sizePrices.Large
              : second?.sizePrices.Jumbo) || base;
      halfBase = Math.max(base, secondPrice);
    }

    const crustExtra = config.crustTypes.find((c) => c.name === pickCrust)?.extraPrice || 0;
    const toppingsExtra = pickToppings.reduce(
      (sum, t) => sum + (config.toppingOptions.find((o) => o.name === t)?.extraPrice || 0),
      0
    );
    return Number((halfBase + crustExtra + toppingsExtra).toFixed(2));
  }, [customizingPizza, pickSize, pickCrust, pickHalfFlavor, pickToppings, menu, config]);

  const confirmCustomPizzaAdd = () => {
    if (!customizingPizza) return;
    const line: PizzaOrderItem = {
      id: uid(),
      menuItemId: customizingPizza.id,
      name: customizingPizza.name,
      category: customizingPizza.category,
      size: pickSize,
      crust: pickCrust,
      halfAndHalfFlavor: pickHalfFlavor || undefined,
      toppings: [...pickToppings],
      qty: Math.max(1, pickQty),
      unitPrice: customizerUnitPrice,
      costPrice: customizingPizza.costPrice,
      note: pickNote.trim() || undefined,
    };
    setDraftItems((prev) => [...prev, line]);
    setCustomizingPizza(null);
  };

  const resetDraftTicket = (orderType: PizzaOrderType = 'Takeaway') => {
    setEditingOrderId(null);
    setDraftOrderType(orderType);
    setDraftTableOrCounter(orderType === 'Dine-In' ? 'Table 1' : orderType);
    setDraftCustomerId('');
    setDraftCustomerName('Walk-in Customer');
    setDraftCustomerPhone('');
    setDraftAddress('');
    setDraftItems([]);
    setDraftDiscountAmt(0);
    setDraftDeliveryFee(orderType === 'Delivery' ? config.defaultDeliveryFee : 0);
    setDraftPayMode(orderType === 'Delivery' ? 'cod' : 'cash');
    setDraftPaidAmt(0);
    setDraftNotes('');
  };

  const createSaleInvoiceForOrder = (ord: PizzaOrder): InvoiceRecord => {
    const firm = getDefaultFirm(biz);
    const invNo = getNextFormattedInvoiceNo(biz, 'sale');
    const lines: InvoiceLine[] = ord.items.map((it) => ({
      itemId: it.menuItemId,
      name: `${it.name}${it.halfAndHalfFlavor ? ` + Half ${it.halfAndHalfFlavor}` : ''} (${it.size}${it.crust ? `, ${it.crust}` : ''}${it.toppings.length > 0 ? ` + ${it.toppings.join(', ')}` : ''})`,
      qty: it.qty,
      unit: 'Pcs',
      price: it.unitPrice,
      taxRate: ord.taxPct || 0,
      discAmt: 0,
      total: Number((it.unitPrice * it.qty).toFixed(2)),
    }));
    if (ord.deliveryFee > 0) {
      lines.push({
        itemId: 'pizza_delivery_fee',
        name: `Delivery Charges (${ord.deliveryZone || 'City'})`,
        qty: 1,
        unit: 'Trip',
        price: ord.deliveryFee,
        taxRate: 0,
        discAmt: 0,
        total: ord.deliveryFee,
      });
    }
    const paid = ord.payMode === 'credit' ? Math.min(ord.grandTotal, ord.paidAmount || 0) : ord.grandTotal;
    const status = computeDocumentPaymentStatus(ord.grandTotal, paid, undefined, false) as
      | 'Paid'
      | 'Partial'
      | 'Unpaid';
    const splitMethod =
      ord.payMode === 'bank'
        ? biz.banks[0]?.name || 'Bank'
        : ord.payMode === 'cod'
          ? 'COD'
          : 'Cash';
    const paymentSplits =
      paid > 0 ? [{ id: uid(), method: splitMethod, amount: paid }] : undefined;

    const inv: InvoiceRecord = {
      id: uid(),
      invNo,
      type: 'sale',
      businessUnit: 'Pizza Shop',
      date: ord.date,
      time: ord.createdAt,
      partyId: ord.customerId || '',
      partyName: ord.customerName,
      phone: ord.customerPhone,
      firmId: firm.id,
      firmName: firm.name,
      lines,
      subtotal: ord.subtotal + ord.deliveryFee,
      discount: ord.discountAmt,
      tax: ord.taxAmt,
      grandTotal: ord.grandTotal,
      paidAmount: paid,
      payMode: ord.payMode === 'credit' ? 'credit' : 'cash',
      deliveryPaymentMode: ord.payMode === 'cod' ? 'COD' : undefined,
      paymentSplits,
      status,
      notes: `Pizza Shop ${ord.orderNo} (${ord.orderType})${ord.riderName ? ` · Rider: ${ord.riderName}` : ''}`,
    };
    onSaveInvoice(inv, false, false);
    onPrintInvoice(inv, 'Pizza Shop Bill', false);
    return inv;
  };

  const handleSaveOrder = (andBillInvoice: boolean) => {
    if (draftItems.length === 0) {
      flashNotice('Please add at least one Pizza, Deal, or Side item.');
      return;
    }
    const existing = editingOrderId ? orders.find((o) => o.id === editingOrderId) : undefined;
    const chosenRider = riders.find((r) => r.id === draftRiderId);

    const newOrd: PizzaOrder = {
      id: existing?.id || uid(),
      orderNo: existing?.orderNo || createNextPizzaOrderNo(config.orderPrefix, orders),
      date: existing?.date || todayStr(),
      createdAt: existing?.createdAt || nowTimeStr(),
      createdTimestamp: existing?.createdTimestamp || Date.now(),
      ovenStartedAt: existing?.ovenStartedAt,
      readyAt: existing?.readyAt,
      orderType: draftOrderType,
      tableOrCounter: draftTableOrCounter.trim() || draftOrderType,
      customerId: draftCustomerId || undefined,
      customerName: draftCustomerName.trim() || 'Walk-in Customer',
      customerPhone: draftCustomerPhone.trim() || undefined,
      deliveryZone: draftOrderType === 'Delivery' ? draftZone : undefined,
      deliveryAddress: draftOrderType === 'Delivery' ? draftAddress.trim() : undefined,
      riderId: draftOrderType === 'Delivery' ? chosenRider?.id : undefined,
      riderName: draftOrderType === 'Delivery' ? chosenRider?.name : undefined,
      stage: existing?.stage || 'prep',
      items: draftItems,
      subtotal: draftSubtotal,
      discountAmt: Number(draftDiscountAmt) || 0,
      deliveryFee: effectiveDeliveryFee,
      taxPct: config.taxPct || 0,
      taxAmt: draftTaxAmt,
      grandTotal: draftGrandTotal,
      paidAmount:
        andBillInvoice && draftPayMode !== 'credit'
          ? draftGrandTotal
          : Math.min(draftGrandTotal, Math.max(0, Number(draftPaidAmt) || 0)),
      payMode: draftPayMode,
      linkedInvoiceId: existing?.linkedInvoiceId,
      linkedInvNo: existing?.linkedInvNo,
      notes: draftNotes.trim() || undefined,
    };

    if (andBillInvoice && !newOrd.linkedInvoiceId) {
      const inv = createSaleInvoiceForOrder(newOrd);
      newOrd.linkedInvoiceId = inv.id;
      newOrd.linkedInvNo = inv.invNo;
    }

    onUpdateBiz((b) => {
      const cur = b.pizzaOrders || [];
      const next = existing ? cur.map((o) => (o.id === newOrd.id ? newOrd : o)) : [newOrd, ...cur];
      return { ...b, pizzaOrders: next };
    });

    if (andBillInvoice) {
      flashNotice(`Order ${newOrd.orderNo} billed & sent to Oven Queue!`);
      resetDraftTicket(draftOrderType);
    } else {
      flashNotice(`Order ${newOrd.orderNo} sent to Prep & Pizza Oven!`);
      setSlipOrder(newOrd);
      resetDraftTicket(draftOrderType);
    }
  };

  const updateOrderStage = (orderId: string, nextStage: PizzaOvenStage) => {
    const nowClock = nowTimeStr();
    let autoCreatedInv: InvoiceRecord | null = null;
    let settledPaidAmount: number | undefined;

    if (nextStage === 'completed') {
      const target = orders.find((o) => o.id === orderId);
      if (target && !target.linkedInvoiceId) {
        settledPaidAmount =
          target.payMode === 'credit' ? target.paidAmount : target.grandTotal;
        autoCreatedInv = createSaleInvoiceForOrder({
          ...target,
          stage: 'completed',
          paidAmount: settledPaidAmount,
        });
      }
    }

    onUpdateBiz((b) => ({
      ...b,
      pizzaOrders: (b.pizzaOrders || []).map((o) =>
        o.id === orderId
          ? {
              ...o,
              stage: nextStage,
              ovenStartedAt: nextStage === 'oven' ? o.ovenStartedAt || nowClock : o.ovenStartedAt,
              readyAt: nextStage === 'ready' ? nowClock : o.readyAt,
              paidAmount:
                settledPaidAmount !== undefined ? settledPaidAmount : o.paidAmount,
              linkedInvoiceId: autoCreatedInv?.id ?? o.linkedInvoiceId,
              linkedInvNo: autoCreatedInv?.invNo ?? o.linkedInvNo,
            }
          : o
      ),
    }));

    if (autoCreatedInv) {
      flashNotice(
        `Order completed & Sale Invoice ${autoCreatedInv.invNo} posted to Sales & P&L!`
      );
    }
  };

  const assignOrderRider = (orderId: string, riderId: string) => {
    const r = riders.find((x) => x.id === riderId);
    onUpdateBiz((b) => ({
      ...b,
      pizzaOrders: (b.pizzaOrders || []).map((o) =>
        o.id === orderId ? { ...o, riderId: r?.id, riderName: r?.name } : o
      ),
    }));
  };

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menu.filter((m) => {
      if (!m.active) return false;
      if (menuCategory !== 'All' && m.category !== menuCategory) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.code || '').toLowerCase().includes(q)
      );
    });
  }, [menu, menuCategory, menuSearch]);

  const stats = useMemo(() => {
    const today = todayStr();
    const active = orders.filter((o) => o.stage !== 'completed' && o.stage !== 'cancelled');
    const inOven = orders.filter((o) => o.stage === 'oven');
    const readyOrOut = orders.filter((o) => o.stage === 'ready' || o.stage === 'out_for_delivery');
    const todaySales = orders
      .filter((o) => o.date === today && o.stage !== 'cancelled')
      .reduce((s, o) => s + o.grandTotal, 0);
    return {
      activeCount: active.length,
      inOvenCount: inOven.length,
      readyOrOutCount: readyOrOut.length,
      todaySales,
    };
  }, [orders]);

  const sizeReport = useMemo(() => {
    const counts: Record<PizzaSizeCode, { qty: number; rev: number }> = {
      Small: { qty: 0, rev: 0 },
      Medium: { qty: 0, rev: 0 },
      Large: { qty: 0, rev: 0 },
      Jumbo: { qty: 0, rev: 0 },
      Single: { qty: 0, rev: 0 },
    };
    for (const o of orders) {
      if (o.stage === 'cancelled') continue;
      for (const it of o.items) {
        counts[it.size].qty += it.qty;
        counts[it.size].rev += it.unitPrice * it.qty;
      }
    }
    return Object.entries(counts) as [PizzaSizeCode, { qty: number; rev: number }][];
  }, [orders]);

  const openMenuModal = (item?: PizzaMenuItem) => {
    if (item) {
      setEditingMenuId(item.id);
      setMenuForm({
        name: item.name,
        code: item.code || '',
        category: item.category,
        isCustomizablePizza: item.isCustomizablePizza,
        smallPrice: item.sizePrices.Small || 0,
        mediumPrice: item.sizePrices.Medium || 0,
        largePrice: item.sizePrices.Large || 0,
        jumboPrice: item.sizePrices.Jumbo || 0,
        singlePrice: item.sizePrices.Single || 0,
        costPrice: item.costPrice,
        ovenMinutes: item.ovenMinutes,
        active: item.active,
        description: item.description || '',
      });
    } else {
      setEditingMenuId(null);
      setMenuForm({
        name: '',
        code: `PZ-${menu.length + 1}`,
        category: 'Classic Pizzas',
        isCustomizablePizza: true,
        smallPrice: 590,
        mediumPrice: 1090,
        largePrice: 1590,
        jumboPrice: 2190,
        singlePrice: 550,
        costPrice: 500,
        ovenMinutes: config.defaultOvenMinutes || 12,
        active: true,
        description: '',
      });
    }
    setMenuModalOpen(true);
  };

  const saveMenuItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!menuForm.name.trim()) return;
    const item: PizzaMenuItem = {
      id: editingMenuId || uid(),
      name: menuForm.name.trim(),
      code: menuForm.code.trim() || undefined,
      category: menuForm.category,
      isCustomizablePizza: menuForm.isCustomizablePizza,
      sizePrices: menuForm.isCustomizablePizza
        ? {
            ...(menuForm.smallPrice > 0 ? { Small: menuForm.smallPrice } : {}),
            ...(menuForm.mediumPrice > 0 ? { Medium: menuForm.mediumPrice } : {}),
            ...(menuForm.largePrice > 0 ? { Large: menuForm.largePrice } : {}),
            ...(menuForm.jumboPrice > 0 ? { Jumbo: menuForm.jumboPrice } : {}),
          }
        : { Single: menuForm.singlePrice },
      costPrice: Number(menuForm.costPrice) || 0,
      ovenMinutes: Math.max(1, Number(menuForm.ovenMinutes) || 10),
      active: menuForm.active,
      description: menuForm.description.trim() || undefined,
    };
    onUpdateBiz((b) => {
      const cur = b.pizzaMenu && b.pizzaMenu.length > 0 ? b.pizzaMenu : menu;
      const next = editingMenuId ? cur.map((m) => (m.id === item.id ? item : m)) : [item, ...cur];
      return { ...b, pizzaMenu: next };
    });
    setMenuModalOpen(false);
    flashNotice(`Saved "${item.name}".`);
  };

  // Pizza Kitchen Purchases, Raw Stock & Profit/Loss Calculations
  const pizzaPurchaseData = useMemo(() => {
    const today = todayStr();
    const monthPrefix = today.slice(0, 7);
    const inPeriod = (dateStr: string) => {
      if (purchasePeriodFilter === 'all') return true;
      if (purchasePeriodFilter === 'today') return dateStr === today;
      return dateStr.startsWith(monthPrefix);
    };

    const seedPizzaIds = new Set<string>();
    for (const it of biz.items) {
      if (
        /pizza/i.test(it.location || '') ||
        (it.code || '').toUpperCase().startsWith('PZ-')
      ) {
        seedPizzaIds.add(it.id);
      }
    }

    const isPizzaPurchaseInv = (i: InvoiceRecord) =>
      i.type === 'purchase' &&
      i.status !== 'Cancelled' &&
      (i.businessUnit === 'Pizza Shop' ||
        /^Pizza Shop\b/i.test(i.notes || '') ||
        /pizza/i.test(i.godown || '') ||
        (i.businessUnit !== 'Restaurant' &&
          i.lines.some((l) => Boolean(l.itemId && seedPizzaIds.has(l.itemId)))));

    const allPizzaPurchases = biz.invoices
      .filter(isPizzaPurchaseInv)
      .sort((a, b) => b.date.localeCompare(a.date));

    const purchaseBills = allPizzaPurchases.filter((i) => inPeriod(i.date));
    const unpaidPizzaPurchases = allPizzaPurchases.filter(
      (i) => i.grandTotal - getInvoiceEffectivePaid(i) > 0.01
    );

    const periodOrders = orders.filter((o) => o.stage !== 'cancelled' && inPeriod(o.date));
    const totalSales = periodOrders.reduce((s, o) => s + (Number(o.grandTotal) || 0), 0);
    const menuCostMap = new Map(menu.map((m) => [m.id, Number(m.costPrice) || 0]));
    const consumedCost = periodOrders.reduce(
      (s, o) =>
        s +
        o.items.reduce(
          (ls, li) => ls + li.qty * (Number(li.costPrice ?? menuCostMap.get(li.menuItemId) ?? 0) || 0),
          0
        ),
      0
    );

    const pizzaExpenses = biz.expenses
      .filter((e) => {
        if (!inPeriod(e.date)) return false;
        const txt = `${e.category || ''} ${e.note || ''} ${e.partyName || ''}`.toLowerCase();
        return /\b(pizza|dough|mozzarella|oven|crust|topping)\b/.test(txt);
      })
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);

    const totalPurchased = purchaseBills.reduce((s, p) => s + (Number(p.grandTotal) || 0), 0);
    const totalPurchasePaid = purchaseBills.reduce((s, p) => s + getInvoiceEffectivePaid(p), 0);

    const pizzaIds = new Set<string>(seedPizzaIds);
    for (const p of allPizzaPurchases) {
      for (const ln of p.lines) {
        if (ln.itemId) pizzaIds.add(ln.itemId);
      }
    }

    const purchasedQtyMap = new Map<string, number>();
    for (const p of purchaseBills) {
      for (const ln of p.lines) {
        if (!ln.itemId) continue;
        purchasedQtyMap.set(ln.itemId, (purchasedQtyMap.get(ln.itemId) || 0) + (Number(ln.qty) || 0));
      }
    }

    const q = purchaseSearch.trim().toLowerCase();
    const pizzaItems = biz.items
      .filter((it) => pizzaIds.has(it.id))
      .map((it) => {
        const stock = Number(it.stock) || 0;
        const buyPrice = Number(it.buyPrice) || 0;
        return {
          item: it,
          purchasedQty: Number((purchasedQtyMap.get(it.id) || 0).toFixed(2)),
          stockValue: Number((Math.max(0, stock) * buyPrice).toFixed(2)),
          isLow: it.minStock > 0 && stock <= it.minStock,
        };
      })
      .filter((row) =>
        !q
          ? true
          : row.item.name.toLowerCase().includes(q) ||
            (row.item.code || '').toLowerCase().includes(q)
      );

    const allPizzaStockRows = biz.items.filter((it) => pizzaIds.has(it.id));
    const closingStockValue = allPizzaStockRows.reduce(
      (s, it) => s + Math.max(0, Number(it.stock) || 0) * (Number(it.buyPrice) || 0),
      0
    );
    const lowStockCount = allPizzaStockRows.filter(
      (it) => it.minStock > 0 && (Number(it.stock) || 0) <= it.minStock
    ).length;

    return {
      purchaseBills,
      unpaidPizzaPurchases,
      pizzaItems,
      totalPurchased,
      totalPurchasePaid,
      closingStockValue,
      lowStockCount,
      allPizzaCount: allPizzaStockRows.length,
      totalSales,
      consumedCost,
      pizzaExpenses,
      netProfit: totalSales - consumedCost - pizzaExpenses,
    };
  }, [biz.invoices, biz.items, biz.expenses, orders, menu, purchasePeriodFilter, purchaseSearch]);

  const handleLoadStarterPizzaItems = () => {
    let added = 0;
    const targetGodown = config.defaultPurchaseGodown || 'Pizza Kitchen';
    onUpdateBiz((b) => {
      const existingNames = new Set(b.items.map((x) => x.name.trim().toLowerCase()));
      const newItems: ItemRecord[] = [];
      let codeCounter = b.items.length + 301;
      for (const st of STARTER_PIZZA_ITEMS) {
        if (existingNames.has(st.name.trim().toLowerCase())) continue;
        added += 1;
        codeCounter += 1;
        newItems.push({
          id: uid(),
          type: 'product',
          name: st.name,
          code: `PZ-${codeCounter}`,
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
          location: targetGodown,
          image: '',
        });
      }
      const godownsList = Array.from(
        new Set([...(b.godowns || ['Main Godown', 'Shop Counter']), targetGodown])
      );
      return { ...b, godowns: godownsList, items: [...b.items, ...newItems] };
    });
    flashNotice(
      added > 0
        ? `Added ${added} starter raw material & box items to ${targetGodown}.`
        : 'All starter Pizza Kitchen items already exist.'
    );
  };

  const allSuppliers = useMemo(
    () =>
      biz.parties
        .filter((p) => p.type !== 'customer')
        .sort((a, b) => {
          const aPz = /pizza/i.test(`${a.notes || ''} ${a.billingAddress || ''}`);
          const bPz = /pizza/i.test(`${b.notes || ''} ${b.billingAddress || ''}`);
          if (aPz !== bPz) return aPz ? -1 : 1;
          return a.name.localeCompare(b.name);
        }),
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
        const payOuts = biz.payments.filter(
          (p) => p.type === 'Paid' && matchesSup(p.partyId, p.partyName)
        );
        const totalPurchased = bills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
        const directPaidOnBills = bills.reduce((s, b) => s + getInvoiceDirectPaid(b), 0);
        const totalPaidOut = payOuts.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const totalSettled = directPaidOnBills + totalPaidOut;
        const unpaidBills = bills.filter(
          (b) => b.grandTotal - getInvoiceEffectivePaid(b) > 0.01
        );
        const currentPayable =
          sup.type === 'both'
            ? Number(Math.max(0, -sup.balance).toFixed(2))
            : Number(Math.max(0, sup.balance).toFixed(2));

        return {
          supplier: sup,
          billCount: bills.length,
          unpaidCount: unpaidBills.length,
          totalPurchased,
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
      const totalPaidOnBill = getInvoiceEffectivePaid(b);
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
          p.note || 'Pizza Shop Supplier Payment Out',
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
        notes: 'Pizza Shop Kitchen Supplier',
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
        notes: supplierForm.notes.trim() || 'Pizza Shop Kitchen Supplier',
      };
      onUpdateBiz((b) => ({ ...b, parties: [created, ...b.parties] }));
      setSelectedLedgerSupplierId(created.id);
      flashNotice(`Supplier "${cleanName}" added to Pizza Suppliers & Ledger.`);
    }
    setSupplierModalOpen(false);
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
        Number((focusInvoice.grandTotal - getInvoiceEffectivePaid(focusInvoice)).toFixed(2))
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
        .filter((i) => i.grandTotal - getInvoiceEffectivePaid(i) > 0.01)
        .sort((a, b) => a.date.localeCompare(b.date));
      for (const b of unpaid) {
        const rem = Number((b.grandTotal - getInvoiceEffectivePaid(b)).toFixed(2));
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
        `Pizza Shop Supplier Payment (${methodLabel})${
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

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Pizza className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>Pizza Shop POS, Oven Queue &amp; Delivery</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono-num">
            <span>
              Active Orders: <strong className="text-slate-900">{stats.activeCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              In Oven: <strong className="text-amber-700">{stats.inOvenCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Ready / With Rider: <strong className="text-emerald-700">{stats.readyOrOutCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Today Sales: <strong className="text-emerald-700">{formatCurrency(biz.currency, stats.todaySales)}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetDraftTicket('Takeaway');
              setActiveTab('pos');
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-amber-600" />
            New Takeaway
          </button>
          <button
            type="button"
            onClick={() => {
              resetDraftTicket('Delivery');
              setActiveTab('pos');
            }}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5" />
            New Delivery Order
          </button>
          {onOpenReports && (
            <button
              type="button"
              onClick={() => onOpenReports('pizza_report')}
              className="px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Reports &amp; P&amp;L
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Pizza Shop Settings"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 w-fit">
        {(
          [
            { id: 'pos', label: 'POS & Pizza Builder', icon: <Pizza className="w-3.5 h-3.5" /> },
            { id: 'oven', label: `Oven & Dispatch (${stats.activeCount})`, icon: <Flame className="w-3.5 h-3.5" /> },
            { id: 'menu', label: `Flavors & Deals (${menu.length})`, icon: <FileText className="w-3.5 h-3.5" /> },
            { id: 'riders', label: `Riders & COD (${riders.length})`, icon: <Bike className="w-3.5 h-3.5" /> },
            {
              id: 'purchases',
              label: `Kitchen Purchases & Suppliers (${pizzaPurchaseData.unpaidPizzaPurchases.length} Unpaid)`,
              icon: <Package className="w-3.5 h-3.5" />,
            },
            { id: 'report', label: 'Pizza Sales Report', icon: <Clock className="w-3.5 h-3.5" /> },
          ] as { id: PizzaTab; label: string; icon: React.ReactNode }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === t.id ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* =================================================================
          TAB 1: POS & PIZZA CUSTOMIZER BUILDER
         ================================================================= */}
      {activeTab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Menu Grid */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Search Tikka, Crown Crust, Deals, Pasta, Wings..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['All', ...PIZZA_CATEGORIES] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setMenuCategory(c)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    menuCategory === c
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredMenu.map((item) => {
                const startPrice =
                  item.sizePrices.Small ??
                  item.sizePrices.Medium ??
                  item.sizePrices.Large ??
                  item.sizePrices.Single ??
                  0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openPizzaCustomizer(item)}
                    className="text-left rounded-xl border border-slate-200 hover:border-emerald-400 bg-white p-3 transition-colors cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{item.category}</div>
                      {item.isCustomizablePizza && (
                        <div className="text-[10px] text-slate-500 font-mono-num mt-1">
                          {item.sizePrices.Small ? `S:${item.sizePrices.Small} ` : ''}
                          {item.sizePrices.Medium ? `M:${item.sizePrices.Medium} ` : ''}
                          {item.sizePrices.Large ? `L:${item.sizePrices.Large} ` : ''}
                          {item.sizePrices.Jumbo ? `J:${item.sizePrices.Jumbo}` : ''}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="text-xs font-bold font-mono-num text-emerald-700">
                        {item.isCustomizablePizza ? 'From ' : ''}
                        {formatCurrency(biz.currency, startPrice)}
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-700">
                        {item.isCustomizablePizza ? 'Choose Size +' : '+ Add'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Pizza Ticket */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div className="flex gap-1">
                {(['Dine-In', 'Takeaway', 'Delivery', 'Pickup'] as PizzaOrderType[]).map((ot) => (
                  <button
                    key={ot}
                    type="button"
                    onClick={() => setDraftOrderType(ot)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      draftOrderType === ot
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {ot}
                  </button>
                ))}
              </div>
              <span className="text-xs font-mono-num font-bold text-slate-500">
                {createNextPizzaOrderNo(config.orderPrefix, orders)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Customer Name
                </label>
                <input
                  type="text"
                  list="pizza-party-list"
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
                      if (match.shippingAddress || match.billingAddress) {
                        setDraftAddress(match.shippingAddress || match.billingAddress || '');
                      }
                    } else {
                      setDraftCustomerId('');
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <datalist id="pizza-party-list">
                  {biz.parties
                    .filter((p) => p.type !== 'supplier')
                    .map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={draftCustomerPhone}
                  onChange={(e) => setDraftCustomerPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
            </div>

            {draftOrderType === 'Delivery' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Zone</label>
                  <select
                    value={draftZone}
                    onChange={(e) => setDraftZone(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                  >
                    {config.deliveryZones.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Assign Rider</label>
                  <select
                    value={draftRiderId}
                    onChange={(e) => setDraftRiderId(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                  >
                    {riders.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.bikeNo || r.phone})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    value={draftAddress}
                    onChange={(e) => setDraftAddress(e.target.value)}
                    placeholder="House / Street / Sector delivery address..."
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Table / Token / Pickup Counter
                </label>
                <input
                  type="text"
                  value={draftTableOrCounter}
                  onChange={(e) => setDraftTableOrCounter(e.target.value)}
                  placeholder="Table 3 / Token 14"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
            )}

            {/* Cart Items */}
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-64 overflow-y-auto">
              {draftItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Click any Pizza or Deal on the left to add to order.
                </div>
              ) : (
                draftItems.map((it) => (
                  <div key={it.id} className="p-2.5 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900">
                        {it.name}
                        {it.halfAndHalfFlavor ? ` + Half ${it.halfAndHalfFlavor}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {it.size}
                        {it.crust ? ` · ${it.crust}` : ''}
                        {it.toppings.length > 0 ? ` · +${it.toppings.join(', ')}` : ''}
                      </div>
                      {it.note && <div className="text-[11px] text-amber-700">{it.note}</div>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftItems((prev) =>
                            it.qty <= 1
                              ? prev.filter((x) => x.id !== it.id)
                              : prev.map((x) => (x.id === it.id ? { ...x, qty: x.qty - 1 } : x))
                          )
                        }
                        className="w-6 h-6 rounded border border-slate-300 text-slate-700 font-bold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-5 text-center font-mono-num font-bold">{it.qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, qty: x.qty + 1 } : x))
                          )
                        }
                        className="w-6 h-6 rounded border border-slate-300 text-slate-700 font-bold cursor-pointer"
                      >
                        +
                      </button>
                      <span className="w-16 text-right font-mono-num font-bold text-slate-900">
                        {formatCurrency(biz.currency, it.unitPrice * it.qty)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Totals & Payment */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Discount</label>
                <input
                  type="number"
                  min={0}
                  value={draftDiscountAmt}
                  onChange={(e) => setDraftDiscountAmt(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Delivery Fee</label>
                <input
                  type="number"
                  min={0}
                  disabled={draftOrderType !== 'Delivery'}
                  value={effectiveDeliveryFee}
                  onChange={(e) => setDraftDeliveryFee(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Pay Mode</label>
                <select
                  value={draftPayMode}
                  onChange={(e) => setDraftPayMode(e.target.value as PizzaOrder['payMode'])}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="cash">Cash</option>
                  <option value="bank">Card / Bank</option>
                  <option value="cod">COD (Rider)</option>
                  <option value="credit">Credit / Khata</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900 text-white p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-mono-num">
                <span className="text-slate-400">Net Payable (Tax {config.taxPct || 0}%):</span>
                <strong className="text-lg text-emerald-400">
                  {formatCurrency(biz.currency, draftGrandTotal)}
                </strong>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveOrder(false)}
                  className="py-2.5 rounded-lg border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  Send to Oven
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveOrder(true)}
                  className="py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Oven + Save Bill
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 2: OVEN & DISPATCH QUEUE
         ================================================================= */}
      {activeTab === 'oven' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'active', label: 'Active Queue' },
                  { id: 'prep', label: 'Prep' },
                  { id: 'oven', label: 'In Oven' },
                  { id: 'boxed', label: 'Boxed' },
                  { id: 'ready', label: 'Ready' },
                  { id: 'out_for_delivery', label: 'With Rider' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOvenStageFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    ovenStageFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {orders
              .filter((o) =>
                ovenStageFilter === 'active'
                  ? o.stage !== 'completed' && o.stage !== 'cancelled'
                  : ovenStageFilter === 'all'
                    ? true
                    : o.stage === ovenStageFilter
              )
              .map((ord) => {
                const stMeta = PIZZA_OVEN_STAGES.find((s) => s.id === ord.stage) || PIZZA_OVEN_STAGES[0];
                return (
                  <div
                    key={ord.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                      ord.stage === 'oven'
                        ? 'border-amber-300 bg-amber-50/30'
                        : ord.stage === 'ready'
                          ? 'border-emerald-300 bg-emerald-50/30'
                          : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                        <div>
                          <div className="text-xs font-bold text-slate-900 font-mono-num">
                            {ord.orderNo} · {ord.orderType}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {ord.customerName} {ord.customerPhone ? `· ${ord.customerPhone}` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] font-bold uppercase text-amber-700">
                          {stMeta.short}
                        </span>
                      </div>

                      <div className="space-y-1 text-xs">
                        {ord.items.map((it) => (
                          <div key={it.id} className="text-slate-800">
                            <span className="font-mono-num font-bold text-emerald-700">{it.qty}× </span>
                            <span className="font-semibold">
                              {it.name}
                              {it.halfAndHalfFlavor ? ` / ${it.halfAndHalfFlavor}` : ''}
                            </span>
                            <span className="text-slate-500">
                              {' '}
                              ({it.size}
                              {it.crust ? ` · ${it.crust}` : ''})
                            </span>
                          </div>
                        ))}
                      </div>

                      {ord.orderType === 'Delivery' && (
                        <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 space-y-1">
                          <div>{ord.deliveryAddress || ord.deliveryZone}</div>
                          <select
                            value={ord.riderId || ''}
                            onChange={(e) => assignOrderRider(ord.id, e.target.value)}
                            className="w-full px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                          >
                            <option value="">Assign Rider...</option>
                            {riders.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} ({r.bikeNo || r.phone})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                      {ord.stage === 'prep' && (
                        <button
                          type="button"
                          onClick={() => updateOrderStage(ord.id, 'oven')}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Put in Oven
                        </button>
                      )}
                      {ord.stage === 'oven' && (
                        <button
                          type="button"
                          onClick={() => updateOrderStage(ord.id, 'boxed')}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Out &amp; Boxed
                        </button>
                      )}
                      {(ord.stage === 'prep' || ord.stage === 'oven' || ord.stage === 'boxed') && (
                        <button
                          type="button"
                          onClick={() =>
                            updateOrderStage(
                              ord.id,
                              ord.orderType === 'Delivery' ? 'out_for_delivery' : 'ready'
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {ord.orderType === 'Delivery' ? 'Dispatch Rider' : 'Ready Pickup'}
                        </button>
                      )}
                      {(ord.stage === 'ready' || ord.stage === 'out_for_delivery') && (
                        <button
                          type="button"
                          onClick={() => updateOrderStage(ord.id, 'completed')}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Mark Delivered
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSlipOrder(ord)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        Oven Slip
                      </button>
                      {!ord.linkedInvoiceId && (
                        <button
                          type="button"
                          onClick={() => {
                            const inv = createSaleInvoiceForOrder(ord);
                            onUpdateBiz((b) => ({
                              ...b,
                              pizzaOrders: (b.pizzaOrders || []).map((o) =>
                                o.id === ord.id ? { ...o, linkedInvoiceId: inv.id, linkedInvNo: inv.invNo } : o
                              ),
                            }));
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                        >
                          Create Bill
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 3: FLAVORS & DEALS SETUP
         ================================================================= */}
      {activeTab === 'menu' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              Pizza Flavors, Crusts, Deals &amp; Sides Menu
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateBiz((b) => ({ ...b, pizzaMenu: createDefaultPizzaMenu(b.currency) }));
                  flashNotice('Starter Pizza Menu restored.');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset Menu
              </button>
              <button
                type="button"
                onClick={() => openMenuModal()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Pizza / Deal
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Item / Flavor</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Small</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Medium</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Large</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Jumbo / Single</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Oven</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {menu.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{m.name}</td>
                    <td className="py-2.5 px-3 text-slate-600">{m.category}</td>
                    <td className="py-2.5 px-3 font-mono-num text-right">{m.sizePrices.Small || '-'}</td>
                    <td className="py-2.5 px-3 font-mono-num text-right">{m.sizePrices.Medium || '-'}</td>
                    <td className="py-2.5 px-3 font-mono-num text-right font-bold text-emerald-700">
                      {m.sizePrices.Large || '-'}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-right font-bold">
                      {m.sizePrices.Jumbo || m.sizePrices.Single || '-'}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-right text-slate-500">{m.ovenMinutes}m</td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openMenuModal(m)}
                          className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBiz((b) => ({
                              ...b,
                              pizzaMenu: menu.filter((x) => x.id !== m.id),
                            }))
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 4: DELIVERY RIDERS & COD
         ================================================================= */}
      {activeTab === 'riders' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pb-3 border-b border-slate-200">
            <input
              type="text"
              value={newRiderName}
              onChange={(e) => setNewRiderName(e.target.value)}
              placeholder="Rider Name"
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
            <input
              type="text"
              value={newRiderPhone}
              onChange={(e) => setNewRiderPhone(e.target.value)}
              placeholder="Phone"
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
            />
            <input
              type="text"
              value={newRiderBike}
              onChange={(e) => setNewRiderBike(e.target.value)}
              placeholder="Bike / Plate #"
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
            />
            <button
              type="button"
              onClick={() => {
                if (!newRiderName.trim()) return;
                const r: PizzaRider = {
                  id: uid(),
                  name: newRiderName.trim(),
                  phone: newRiderPhone.trim(),
                  bikeNo: newRiderBike.trim(),
                  active: true,
                };
                onUpdateBiz((b) => ({ ...b, pizzaRiders: [...riders, r] }));
                setNewRiderName('');
                setNewRiderPhone('');
                setNewRiderBike('');
                flashNotice(`Rider ${r.name} added.`);
              }}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              + Add Rider
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {riders.map((r) => {
              const rOrders = orders.filter((o) => o.riderId === r.id && o.stage !== 'cancelled');
              const activeTrips = rOrders.filter((o) => o.stage === 'out_for_delivery').length;
              const codTotal = rOrders
                .filter((o) => o.payMode === 'cod')
                .reduce((s, o) => s + o.grandTotal, 0);
              return (
                <div key={r.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{r.name}</div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        {r.phone} {r.bikeNo ? `· Bike ${r.bikeNo}` : ''}
                      </div>
                    </div>
                    <Bike className="w-4 h-4 text-emerald-700" />
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex justify-between text-xs font-mono-num">
                    <span>Active Trips: <strong>{activeTrips}</strong></span>
                    <span>COD Total: <strong className="text-emerald-700">{formatCurrency(biz.currency, codTotal)}</strong></span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 5: PIZZA KITCHEN PURCHASES, SUPPLIERS & LEDGER
         ================================================================= */}
      {activeTab === 'purchases' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-orange-600" />
                  Pizza Kitchen Purchases, Suppliers, Credit Bills &amp; Ledger
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mozzarella, dough flour, toppings aur pizza boxes ki Cash/Credit purchase bills banayein — Purchase Invoices aur Payment Out mein direct sync hota hai.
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
                  onClick={() => onOpenPurchaseBill?.()}
                  className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Purchase Bill
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'stock_bills',
                      label: `Purchase Bills & Stock (${pizzaPurchaseData.purchaseBills.length})`,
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
                        ? 'bg-orange-600 text-white'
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
                onClick={handleLoadStarterPizzaItems}
                className="text-xs font-semibold text-slate-600 hover:text-orange-700 hover:underline cursor-pointer"
              >
                + Load Starter Pizza Items
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Pizza Purchases</div>
              <div className="text-lg font-bold text-orange-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, pizzaPurchaseData.totalPurchased)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {pizzaPurchaseData.purchaseBills.length} bills · Paid:{' '}
                {formatCurrency(biz.currency, pizzaPurchaseData.totalPurchasePaid)}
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
              <div className="text-xs text-slate-500">Pizza Kitchen Stock</div>
              <div className="text-lg font-bold text-sky-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, pizzaPurchaseData.closingStockValue)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {pizzaPurchaseData.allPizzaCount} items ·{' '}
                {pizzaPurchaseData.lowStockCount > 0 ? (
                  <span className="text-rose-600 font-semibold">
                    {pizzaPurchaseData.lowStockCount} Low Stock
                  </span>
                ) : (
                  'Stock Healthy'
                )}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Pizza Sales</div>
              <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">
                {formatCurrency(biz.currency, pizzaPurchaseData.totalSales)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Dine-in, Takeaway &amp; Delivery</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Ingredient Cost</div>
              <div className="text-lg font-bold text-rose-600 font-mono-num mt-1">
                {formatCurrency(
                  biz.currency,
                  pizzaPurchaseData.consumedCost + pizzaPurchaseData.pizzaExpenses
                )}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Direct Cost: {formatCurrency(biz.currency, pizzaPurchaseData.consumedCost)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-xs text-slate-500">Net Profit / Loss</div>
              <div
                className={`text-lg font-bold font-mono-num mt-1 ${
                  pizzaPurchaseData.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatCurrency(biz.currency, pizzaPurchaseData.netProfit)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Sales - Cost - Expenses</div>
            </div>
          </div>

          {purchaseSubTab === 'stock_bills' && (
            <div className="space-y-4">
              {pizzaPurchaseData.unpaidPizzaPurchases.length > 0 && (
                <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-rose-900">
                      Pending Unpaid Pizza Credit Bills ({pizzaPurchaseData.unpaidPizzaPurchases.length})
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
                    {pizzaPurchaseData.unpaidPizzaPurchases.map((ub) => {
                      const rem = Math.max(0, Number((ub.grandTotal - getInvoiceEffectivePaid(ub)).toFixed(2)));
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
                              className="px-2.5 py-1 rounded bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-semibold cursor-pointer"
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

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900">
                    Pizza Shop Purchase Bills ({pizzaPurchaseData.purchaseBills.length})
                  </div>
                  {onOpenReports && (
                    <button
                      type="button"
                      onClick={() => onOpenReports('pizza_report')}
                      className="text-xs font-semibold text-orange-700 hover:underline cursor-pointer"
                    >
                      Open Full Pizza Report &rarr;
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
                      {pizzaPurchaseData.purchaseBills.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-slate-400">
                            No Pizza Shop purchase bills recorded in this period. Click &ldquo;+ New Purchase Bill&rdquo; above.
                          </td>
                        </tr>
                      ) : (
                        pizzaPurchaseData.purchaseBills.map((pb) => {
                          const paidVal = getInvoiceEffectivePaid(pb);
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
                                  <span className="text-slate-800">{pb.partyName || 'Cash Vendor'}</span>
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
                                    className="px-2.5 py-1 rounded bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-semibold cursor-pointer"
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
                                  onClick={() => onPrintInvoice(pb, 'Pizza Kitchen Purchase Bill', false)}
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

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-bold text-slate-900">
                    Pizza Kitchen Stock In Hand ({pizzaPurchaseData.pizzaItems.length})
                  </div>
                  <div className="relative min-w-[220px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={purchaseSearch}
                      onChange={(e) => setPurchaseSearch(e.target.value)}
                      placeholder="Search flour, mozzarella, boxes..."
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
                        <th className="py-2.5 px-3 font-semibold text-right">Stock In Hand</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Last Buy Rate</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Stock Value</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Wastage / Adj</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pizzaPurchaseData.pizzaItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            Click &ldquo;+ Load Starter Pizza Items&rdquo; or &ldquo;+ New Purchase Bill&rdquo; to track Flour, Mozzarella, Toppings &amp; Pizza Boxes.
                          </td>
                        </tr>
                      ) : (
                        pizzaPurchaseData.pizzaItems.map((row) => (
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
                              {row.item.location || 'Pizza Kitchen'} · {row.item.unit || 'KG'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-emerald-700 font-semibold">
                              +{row.purchasedQty}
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
                                  setWastageNote('Pizza kitchen dough/cheese usage');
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
                  className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
                          No suppliers added yet. Click &ldquo;Add New Supplier&rdquo; to save Dairy, Flour Mill, Chicken, or Box vendors.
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
                            {onOpenPurchaseBill && (
                              <button
                                type="button"
                                onClick={() => onOpenPurchaseBill()}
                                className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                              >
                                + Credit Bill
                              </button>
                            )}
                            {row.currentPayable > 0.01 && (
                              <button
                                type="button"
                                onClick={() => openPayOutModal(row.supplier.id)}
                                className="px-2 py-1 rounded bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-semibold cursor-pointer"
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
                              className="text-slate-500 hover:text-orange-700 cursor-pointer"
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
                </div>

                {activeLedgerSupplier && (
                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenPurchaseBill && (
                      <button
                        type="button"
                        onClick={() => onOpenPurchaseBill()}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        + New Credit Purchase
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openPayOutModal(activeLedgerSupplier.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
                      <div className="text-sm font-bold font-mono-num text-orange-700 mt-0.5">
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
                                    className="px-2 py-0.5 rounded bg-orange-600 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Pay Bill
                                  </button>
                                )}
                                {ev.invoice && (
                                  <button
                                    type="button"
                                    onClick={() => onPrintInvoice(ev.invoice!, 'Pizza Kitchen Purchase Bill', false)}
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
          TAB 6: PIZZA SALES & SIZE REPORT
         ================================================================= */}
      {activeTab === 'report' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              Pizza Size &amp; Sales Breakdown
            </h3>
            {onOpenReports && (
              <button
                type="button"
                onClick={() => onOpenReports('pizza_report')}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Open Full Pizza Report &amp; P&amp;L
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {sizeReport.map(([size, val]) => (
              <div key={size} className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs font-semibold text-slate-500">{size}</div>
                <div className="text-lg font-bold font-mono-num text-slate-900 mt-1">{val.qty} Sold</div>
                <div className="text-xs font-mono-num text-emerald-700">{formatCurrency(biz.currency, val.rev)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =================================================================
          MODAL: PIZZA SIZE / CRUST / HALF & HALF / TOPPINGS BUILDER
         ================================================================= */}
      {customizingPizza && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{customizingPizza.name}</h3>
                <p className="text-xs text-slate-500">{customizingPizza.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingPizza(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Size */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1.5">1. Select Size</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['Small', 'Medium', 'Large', 'Jumbo'] as PizzaSizeCode[]).map((sz) => {
                  const p = customizingPizza.sizePrices[sz];
                  if (!p) return null;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setPickSize(sz)}
                      className={`p-2 rounded-lg border text-left cursor-pointer ${
                        pickSize === sz
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="text-xs font-bold">{sz}</div>
                      <div className="text-xs font-mono-num text-emerald-700">
                        {formatCurrency(biz.currency, p)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Crust */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1.5">2. Choose Crust</label>
              <div className="flex flex-wrap gap-1.5">
                {config.crustTypes.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setPickCrust(c.name)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      pickCrust === c.name
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {c.name} {c.extraPrice > 0 ? `(+${c.extraPrice})` : ''}
                  </button>
                ))}
              </div>
            </div>

            {/* Half & Half Option */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                3. Half &amp; Half Second Flavor (Optional)
              </label>
              <select
                value={pickHalfFlavor}
                onChange={(e) => setPickHalfFlavor(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
              >
                <option value="">Full {customizingPizza.name} (No Split)</option>
                {customizableFlavors
                  .filter((f) => f.id !== customizingPizza.id)
                  .map((f) => (
                    <option key={f.id} value={f.name}>
                      Half + {f.name}
                    </option>
                  ))}
              </select>
            </div>

            {/* Extra Toppings */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                4. Extra Toppings &amp; Dips
              </label>
              <div className="flex flex-wrap gap-1.5">
                {config.toppingOptions.map((t) => {
                  const act = pickToppings.includes(t.name);
                  return (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() =>
                        setPickToppings((prev) =>
                          act ? prev.filter((x) => x !== t.name) : [...prev, t.name]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer flex items-center gap-1 ${
                        act ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {act && <Check className="w-3 h-3" />}
                      {t.name} (+{t.extraPrice})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Notes */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1">
                {PIZZA_QUICK_NOTES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPickNote((cur) => (cur ? `${cur}, ${n}` : n))}
                    className="px-2 py-0.5 rounded border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    + {n}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={pickNote}
                onChange={(e) => setPickNote(e.target.value)}
                placeholder="Special baking / cutting instructions..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickQty((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-lg border border-slate-300 font-bold cursor-pointer"
                >
                  -
                </button>
                <span className="w-6 text-center font-mono-num font-bold text-sm">{pickQty}</span>
                <button
                  type="button"
                  onClick={() => setPickQty((q) => q + 1)}
                  className="w-8 h-8 rounded-lg border border-slate-300 font-bold cursor-pointer"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={confirmCustomPizzaAdd}
                className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer font-mono-num"
              >
                Add to Order · {formatCurrency(biz.currency, customizerUnitPrice * pickQty)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Oven Slip Modal */}
      {slipOrder && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 no-print">
              <span className="text-sm font-bold text-slate-900">Oven Kitchen Ticket</span>
              <button type="button" onClick={() => setSlipOrder(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="border border-slate-300 rounded-lg p-3 text-xs space-y-2 font-mono-num">
              <div className="text-center font-bold text-sm">{biz.name} · PIZZA OVEN</div>
              <div className="flex justify-between">
                <span>{slipOrder.orderNo}</span>
                <span>{slipOrder.orderType}</span>
              </div>
              <div className="border-y border-dashed border-slate-300 py-2 space-y-1">
                {slipOrder.items.map((it) => (
                  <div key={it.id}>
                    <strong>{it.qty}×</strong> {it.name} ({it.size})
                    {it.crust ? ` · ${it.crust}` : ''}
                    {it.note ? ` [${it.note}]` : ''}
                  </div>
                ))}
              </div>
              {slipOrder.deliveryAddress && <div>Addr: {slipOrder.deliveryAddress}</div>}
              {slipOrder.customerPhone && (
                <a
                  href={buildWhatsAppChatUrl(
                    slipOrder.customerPhone,
                    `Assalam-o-Alaikum ${slipOrder.customerName}, aap ka Pizza Order ${slipOrder.orderNo} Total ${formatCurrency(biz.currency, slipOrder.grandTotal)} tayar ho raha hai!`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-700 font-sans font-semibold no-print"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp Customer
                </a>
              )}
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setSlipOrder(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Menu Add/Edit Modal */}
      {menuModalOpen && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={saveMenuItem} className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                {editingMenuId ? 'Edit Pizza / Deal' : 'Add Pizza Flavor / Deal'}
              </h3>
              <button type="button" onClick={() => setMenuModalOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Item / Flavor Name *</label>
                <input
                  type="text"
                  required
                  value={menuForm.name}
                  onChange={(e) => setMenuForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Category</label>
                <select
                  value={menuForm.category}
                  onChange={(e) =>
                    setMenuForm((p) => ({ ...p, category: e.target.value as PizzaMenuItem['category'] }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {PIZZA_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={menuForm.isCustomizablePizza}
                    onChange={(e) => setMenuForm((p) => ({ ...p, isCustomizablePizza: e.target.checked }))}
                  />
                  Multi-Size Pizza (S/M/L/J)
                </label>
              </div>
              {menuForm.isCustomizablePizza ? (
                <>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500">Small Price</label>
                    <input type="number" min={0} value={menuForm.smallPrice} onChange={(e) => setMenuForm((p) => ({ ...p, smallPrice: Number(e.target.value) || 0 }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-mono-num" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500">Medium Price</label>
                    <input type="number" min={0} value={menuForm.mediumPrice} onChange={(e) => setMenuForm((p) => ({ ...p, mediumPrice: Number(e.target.value) || 0 }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-mono-num" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500">Large Price</label>
                    <input type="number" min={0} value={menuForm.largePrice} onChange={(e) => setMenuForm((p) => ({ ...p, largePrice: Number(e.target.value) || 0 }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-mono-num" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500">Jumbo Price</label>
                    <input type="number" min={0} value={menuForm.jumboPrice} onChange={(e) => setMenuForm((p) => ({ ...p, jumboPrice: Number(e.target.value) || 0 }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-mono-num" />
                  </div>
                </>
              ) : (
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Deal / Single Price</label>
                  <input type="number" min={0} value={menuForm.singlePrice} onChange={(e) => setMenuForm((p) => ({ ...p, singlePrice: Number(e.target.value) || 0 }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num" />
                </div>
              )}
              <div>
                <label className="block text-[10px] font-semibold text-slate-500">Cost Price</label>
                <input type="number" min={0} value={menuForm.costPrice} onChange={(e) => setMenuForm((p) => ({ ...p, costPrice: Number(e.target.value) || 0 }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-mono-num" />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500">Oven Mins</label>
                <input type="number" min={1} value={menuForm.ovenMinutes} onChange={(e) => setMenuForm((p) => ({ ...p, ovenMinutes: Number(e.target.value) || 10 }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-mono-num" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setMenuModalOpen(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer">Save Item</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add / Edit Pizza Supplier */}
      {supplierModalOpen && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveSupplier} className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingSupplierId ? 'Edit Pizza Supplier' : 'Add Pizza Kitchen Supplier'}
              </h3>
              <button type="button" onClick={() => setSupplierModalOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Supplier Name *</label>
                <input
                  type="text"
                  required
                  value={supplierForm.name}
                  onChange={(e) => setSupplierForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Pak Dairy Mozzarella / Box Press"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Phone</label>
                  <input
                    type="text"
                    value={supplierForm.phone}
                    onChange={(e) => setSupplierForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Credit Days</label>
                  <input
                    type="number"
                    min={0}
                    value={supplierForm.creditDays}
                    onChange={(e) => setSupplierForm((p) => ({ ...p, creditDays: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Address / Market</label>
                <input
                  type="text"
                  value={supplierForm.billingAddress}
                  onChange={(e) => setSupplierForm((p) => ({ ...p, billingAddress: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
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
                    onChange={(e) => setSupplierForm((p) => ({ ...p, openingBalance: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Notes</label>
                <input
                  type="text"
                  value={supplierForm.notes}
                  onChange={(e) => setSupplierForm((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setSupplierModalOpen(false)} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold cursor-pointer">
                Save Supplier
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Pay Pizza Supplier (Payment Out) */}
      {payOutModalOpen && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSavePayOut} className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Pay Pizza Supplier (Payment Out)</h3>
                <p className="text-[11px] text-slate-500">
                  Reduces supplier payable, settles unpaid credit bills, and records Payment Out.
                </p>
              </div>
              <button type="button" onClick={() => setPayOutModalOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={payOutForm.date}
                    onChange={(e) => setPayOutForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Supplier Party *</label>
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
                          i.grandTotal - getInvoiceEffectivePaid(i) > 0.01
                      );
                      const nextLinks: Record<string, number> = {};
                      let totalUnpaid = 0;
                      unpaid.forEach((b) => {
                        const rem = Number((b.grandTotal - getInvoiceEffectivePaid(b)).toFixed(2));
                        nextLinks[b.id] = rem;
                        totalUnpaid = Number((totalUnpaid + rem).toFixed(2));
                      });
                      const bal = sup ? (sup.type === 'both' ? Math.max(0, -sup.balance) : Math.max(0, sup.balance)) : 0;
                      const suggest = totalUnpaid > 0 ? totalUnpaid : bal;
                      setPayOutForm((p) => ({
                        ...p,
                        partyId: nextId,
                        linkedBillAmounts: nextLinks,
                        amount: suggest > 0 ? String(suggest.toFixed(2)) : '',
                      }));
                    }}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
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
                      i.grandTotal - getInvoiceEffectivePaid(i) > 0.01
                  )
                  .sort((a, b) => a.date.localeCompare(b.date));
                const payable = sup.type === 'both' ? Math.max(0, -sup.balance) : Math.max(0, sup.balance);
                return (
                  <div className="space-y-2">
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 flex items-center justify-between">
                      <span className="font-semibold text-rose-900">Supplier Payable Balance:</span>
                      <span className="font-bold font-mono-num text-rose-800">
                        {formatCurrency(biz.currency, payable)}
                      </span>
                    </div>
                    {unpaidBills.length > 0 && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-700">
                          Link Payment to Unpaid Bills ({unpaidBills.length}):
                        </div>
                        {unpaidBills.map((ub) => {
                          const rem = Number((ub.grandTotal - getInvoiceEffectivePaid(ub)).toFixed(2));
                          const checked = (payOutForm.linkedBillAmounts[ub.id] || 0) > 0;
                          return (
                            <label
                              key={ub.id}
                              className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded px-2.5 py-1.5 cursor-pointer"
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const nextLinks = { ...payOutForm.linkedBillAmounts };
                                    if (e.target.checked) nextLinks[ub.id] = rem;
                                    else delete nextLinks[ub.id];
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
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pay Via</label>
                  <select
                    value={payOutForm.payMode}
                    onChange={(e) =>
                      setPayOutForm((p) => ({
                        ...p,
                        payMode: e.target.value as 'cash' | 'bank' | 'petty_cash',
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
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
                <select
                  value={payOutForm.bankName}
                  onChange={(e) => setPayOutForm((p) => ({ ...p, bankName: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  {biz.banks.map((bk) => (
                    <option key={bk.id} value={bk.name}>
                      {bk.name}
                    </option>
                  ))}
                </select>
              )}

              {payOutForm.payMode === 'petty_cash' && (biz.pettyCashWallets || []).length > 0 && (
                <select
                  value={payOutForm.pettyCashName}
                  onChange={(e) => setPayOutForm((p) => ({ ...p, pettyCashName: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  {(biz.pettyCashWallets || []).map((pc) => (
                    <option key={pc.id} value={pc.name}>
                      {pc.name}
                    </option>
                  ))}
                </select>
              )}

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={payOutForm.reference}
                  onChange={(e) => setPayOutForm((p) => ({ ...p, reference: e.target.value }))}
                  placeholder="Slip / Ref # (optional)"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payOutForm.note}
                  onChange={(e) => setPayOutForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder="Note (optional)"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setPayOutModalOpen(false)} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold cursor-pointer">
                Confirm Payment Out
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Pizza Kitchen Wastage / Manual Stock Adjustment */}
      {wastageTargetItem && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleRecordWastage} className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Adjust Stock — {wastageTargetItem.name}
              </h3>
              <button type="button" onClick={() => setWastageTargetItem(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="text-slate-600">
                Current Stock:{' '}
                <strong className="font-mono-num text-slate-900">
                  {wastageTargetItem.stock} {wastageTargetItem.unit}
                </strong>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Deduct Quantity ({wastageTargetItem.unit})
                </label>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  required
                  value={wastageQty}
                  onChange={(e) => setWastageQty(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Reason</label>
                <input
                  type="text"
                  value={wastageNote}
                  onChange={(e) => setWastageNote(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setWastageTargetItem(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer">
                Deduct Stock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
