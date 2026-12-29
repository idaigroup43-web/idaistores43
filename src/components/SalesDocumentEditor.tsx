import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRightCircle,
  Barcode,
  Box,
  Building2,
  Calculator,
  Calendar,
  Camera,
  ChevronDown,
  Clock,
  CreditCard,
  DollarSign,
  FileSpreadsheet,
  FileText,
  Info,
  Link2,
  MapPin,
  Paperclip,
  Pizza,
  Plane,
  Plus,
  Receipt,
  Save,
  Search,
  Settings,
  ShoppingCart,
  Trash2,
  Truck,
  Undo2,
  User,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import {
  AdditionalCharge,
  AttachmentRecord,
  BusinessProfile,
  BusinessUnitTag,
  DocumentLinkEntry,
  ExpenseRecord,
  InvoiceLine,
  InvoiceRecord,
  ItemRecord,
  PaymentSplit,
  SalesDocKind,
  SalesDocumentRecord,
  TravelBookingDetails,
} from '../types';
import {
  calculateCompanyDeliveryFees,
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  getNextFormattedInvoiceNo,
  nowTimeStr,
  offsetDaysStr,
  todayStr,
  uid,
} from '../data/store';
import { PartyFormModal } from './PartyFormModal';
import { QuickItemSetupModal } from './QuickItemSetupModal';
import { CameraBarcodeScannerModal } from './CameraBarcodeScannerModal';
import { getBizAppSettings } from './SettingsModule';
import { TravelBookingModal } from './TravelBookingModal';
import { LinkPaymentModal } from './LinkPaymentModal';
import { RestaurantPurchasingModal } from './RestaurantPurchasingModal';
import { PizzaShopPurchasingModal } from './PizzaShopPurchasingModal';
import {
  BUSINESS_MODULE_SOURCES,
  getInvoiceBusinessSource,
  getSalesDocBusinessSource,
} from './reports/reportUtils';
import { getRestaurantConfig, STARTER_KITCHEN_ITEMS } from '../data/restaurantDefaults';
import { getPizzaConfig, STARTER_PIZZA_ITEMS } from '../data/pizzaDefaults';
import {
  buildLinkableCandidates,
  computeDocumentPaymentStatus,
  getInitialDocumentLinks,
  getPettyCashSplitLabel,
} from '../utils/documentLinking';
import {
  computeHotelRowTotals,
  convertTravelCurrency,
  DEFAULT_TRAVEL_RATES_PER_USD,
  formatTravelMoney,
} from './TravelPackageModal';

export interface EditableSalesDoc {
  id?: string;
  docKind: SalesDocKind;
  businessUnit: BusinessUnitTag;
  restaurantStation?: string;
  docNo: string;
  manualInvNo: string;
  date: string;
  dueDate: string;
  time: string;
  godown: string;
  firmId: string;
  firmName: string;
  payMode: 'cash' | 'credit';
  partyId: string;
  partyQuery: string;
  groupFilter: string;
  phonePrefix: string;
  phoneBody: string;
  billingName: string;
  billingAddress: string;
  expenseCategory: string;
  lines: EditorLine[];
  additionalDiscPct: number;
  additionalDiscAmt: number;
  invoiceTaxRate: number;
  shipping: number;
  packaging: number;
  adjustment: number;
  extraCharges: AdditionalCharge[];
  roundOffEnabled: boolean;
  loyaltyRedeemed: number;
  transportName: string;
  vehicleNumber: string;
  deliveryDate: string;
  deliveryLocation: string;
  deliveryCompanyId: string;
  deliveryCompanyName: string;
  deliveryPaymentMode: '' | 'Online' | 'COD';
  deliveryChargeType: '' | 'service' | 'per_kg' | 'per_pack';
  deliveryWeightUnit: 'kg' | 'g';
  deliveryKg: number;
  deliveryPacks: number;
  deliveryServiceCharge: number;
  deliveryPaidAmount: number;
  deliveryTrackingNo: string;
  deliveryStatus: 'confirmed' | 'delivered' | 'returned';
  notes: string;
  paymentSplits: PaymentSplit[];
  paymentTerms: string;
  showPaymentTerms: boolean;
  attachments: AttachmentRecord[];
  travelBooking?: TravelBookingDetails;
  linkedAdjustments: DocumentLinkEntry[];
  persistedLinks: DocumentLinkEntry[];
  externalPaidAmount: number;
}

interface EditorLine {
  key: string;
  itemId: string;
  name: string;
  qty: number;
  unit: string;
  secUnit: string;
  convRate: number;
  price: number;
  discPct: number;
  discAmt: number;
  taxRate: number;
  taxType: 'without' | 'with';
}

interface TabDraft {
  tabId: string;
  label: string;
  doc: EditableSalesDoc;
}

export const SALES_DOC_LABELS: Record<
  SalesDocKind,
  {
    singular: string;
    short: string;
    prefix: string;
    seqLabel: string;
    convertible: boolean;
  }
> = {
  sale_invoice: {
    singular: 'Sale Invoice',
    short: 'Sale Invoice',
    prefix: 'INV-',
    seqLabel: 'Sequential numbering for Tax Invoice',
    convertible: false,
  },
  sale_quotation: {
    singular: 'Sale Quotation',
    short: 'Quotation',
    prefix: 'QTN-',
    seqLabel: 'Sequential numbering for Sale Quotation',
    convertible: true,
  },
  proforma_invoice: {
    singular: 'Proforma Invoice',
    short: 'Proforma',
    prefix: 'PRF-',
    seqLabel: 'Sequential numbering for Proforma Invoice',
    convertible: true,
  },
  sale_order: {
    singular: 'Sale Order',
    short: 'Sale Order',
    prefix: 'ORD-',
    seqLabel: 'Sequential numbering for Sale Order',
    convertible: true,
  },
  delivery_challan: {
    singular: 'Delivery Challan',
    short: 'Challan',
    prefix: 'DC-',
    seqLabel: 'Sequential numbering for Delivery Challan',
    convertible: true,
  },
  sale_return: {
    singular: 'Sale Return / Cr. Note',
    short: 'Cr. Note',
    prefix: 'SRN-',
    seqLabel: 'Sequential numbering for Credit Note',
    convertible: false,
  },
  job_work_out: {
    singular: 'Job Work Out',
    short: 'Job Work',
    prefix: 'JWO-',
    seqLabel: 'Sequential numbering for Job Work Out',
    convertible: true,
  },
  purchase_bill: {
    singular: 'Purchase Bill',
    short: 'Purchase Bill',
    prefix: 'PUR-',
    seqLabel: 'Sequential numbering for Purchase Bill',
    convertible: false,
  },
  purchase_order: {
    singular: 'Purchase Order',
    short: 'Purchase Order',
    prefix: 'PO-',
    seqLabel: 'Sequential numbering for Purchase Order',
    convertible: true,
  },
  purchase_return: {
    singular: 'Purchase Return / Dr. Note',
    short: 'Dr. Note',
    prefix: 'PRN-',
    seqLabel: 'Sequential numbering for Debit Note',
    convertible: false,
  },
  expense: {
    singular: 'Expense',
    short: 'Expense',
    prefix: 'EXP-',
    seqLabel: 'Sequential numbering for Expense',
    convertible: false,
  },
};

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Cash Counter',
  'Communication & Internet',
  'Electricity Bill',
  'Food Expense',
  'General Employee Expense',
  'Internet',
  'Meals & Client Entertainment',
  'Medical & Insurance',
  'Opening Expense',
  'Printing Expense',
  'Rent',
  'Staff Expense',
  'Store Expense',
  'Transport / Freight',
  'Utilities',
];

function isPurchaseDocKind(docKind: SalesDocKind): boolean {
  return (
    docKind === 'purchase_bill' ||
    docKind === 'purchase_order' ||
    docKind === 'purchase_return'
  );
}

function isSupplierSideDocKind(docKind: SalesDocKind): boolean {
  return isPurchaseDocKind(docKind) || docKind === 'expense';
}

function addDaysToIso(isoDate: string, days: number): string {
  if (!isoDate || days <= 0) return '';
  const d = new Date(isoDate + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function splitPhone(phone?: string): { prefix: string; body: string } {
  const raw = (phone || '').trim();
  if (!raw) return { prefix: '+92', body: '' };
  const known = ['+92', '+971', '+968', '+966', '+44', '+1'];
  const matched = known.find((p) => raw.startsWith(p));
  if (matched) return { prefix: matched, body: raw.slice(matched.length).trim() };
  return { prefix: '+92', body: raw };
}

function createBlankLine(defaultUnit = ''): EditorLine {
  return {
    key: uid(),
    itemId: '',
    name: '',
    qty: 1,
    unit: defaultUnit,
    secUnit: '',
    convRate: 0,
    price: 0,
    discPct: 0,
    discAmt: 0,
    taxRate: 0,
    taxType: 'without',
  };
}

function computeLineMetrics(line: EditorLine) {
  const qty = Math.max(0, Number(line.qty) || 0);
  const price = Math.max(0, Number(line.price) || 0);
  const gross = qty * price;
  const discAmt = Math.min(gross, Math.max(0, Number(line.discAmt) || 0));
  const afterDisc = Math.max(0, gross - discAmt);
  const rate = Math.max(0, Number(line.taxRate) || 0);
  let taxAmt = 0;
  let total = afterDisc;
  if (rate > 0) {
    if (line.taxType === 'with') {
      taxAmt = afterDisc - afterDisc / (1 + rate / 100);
      total = afterDisc;
    } else {
      taxAmt = afterDisc * (rate / 100);
      total = afterDisc + taxAmt;
    }
  }
  const secQty = line.convRate > 0 && line.secUnit ? qty * line.convRate : null;
  return { gross, discAmt, taxAmt, total, secQty };
}

function nextDocNumber(biz: BusinessProfile, docKind: SalesDocKind, offset = 0): string {
  const meta = SALES_DOC_LABELS[docKind];
  if (docKind === 'sale_invoice') {
    return getNextFormattedInvoiceNo(biz, 'sale', offset);
  }
  if (docKind === 'purchase_bill') {
    return getNextFormattedInvoiceNo(biz, 'purchase', offset);
  }
  if (docKind === 'expense') {
    return String(100 + biz.expenses.length + 1 + offset);
  }
  const count = (biz.salesDocs || []).filter((d) => d.docType === docKind).length;
  return `${meta.prefix}${1001 + count + offset}`;
}

function buildInitialDoc(
  biz: BusinessProfile,
  docKind: SalesDocKind,
  offset = 0,
  existing?: {
    source: 'invoice' | 'salesDoc';
    raw: InvoiceRecord | SalesDocumentRecord;
    asNewClone?: boolean;
  } | null,
  initialExpense?: {
    raw: ExpenseRecord;
    asNewClone?: boolean;
  } | null,
  defaultExpenseCategory?: string,
  defaultFirmId?: string,
  defaultBusinessUnit?: BusinessUnitTag,
  defaultGodown?: string,
  allowedBusinessUnits?: BusinessUnitTag[] | null
): EditableSalesDoc {
  const godowns = biz.godowns && biz.godowns.length > 0 ? biz.godowns : ['Main Godown', 'Shop Counter'];
  const firms = getBizFirms(biz);
  const defaultFirm = firms.find((f) => f.id === defaultFirmId) || getDefaultFirm(biz);
  const firstExpCat =
    defaultExpenseCategory ||
    biz.expenseCategories?.[0] ||
    biz.expenses[0]?.category ||
    DEFAULT_EXPENSE_CATEGORIES[0];

  if (docKind === 'expense' && initialExpense) {
    const exp = initialExpense.raw;
    const isClone = Boolean(initialExpense.asNewClone);
    const phoneParts = splitPhone(exp.phone);
    const linesFromExp: EditorLine[] =
      exp.lines && exp.lines.length > 0
        ? exp.lines.map((l) => {
            const gross = (l.qty || 0) * (l.price || 0);
            const discAmt = l.discAmt ?? 0;
            const discPct = l.discPct ?? (gross > 0 ? (discAmt / gross) * 100 : 0);
            return {
              key: uid(),
              itemId: l.itemId || '',
              name: l.name,
              qty: l.qty,
              unit: l.unit || '',
              secUnit: l.secUnit || '',
              convRate: l.convRate || 0,
              price: l.price,
              discPct,
              discAmt,
              taxRate: l.taxRate ?? 0,
              taxType: l.taxType || 'without',
            };
          })
        : [
            {
              key: uid(),
              itemId: '',
              name: exp.note || exp.category,
              qty: 1,
              unit: 'PCS',
              secUnit: '',
              convRate: 0,
              price: exp.amount,
              discPct: 0,
              discAmt: 0,
              taxRate: 0,
              taxType: 'without',
            },
          ];

    const expLinks = isClone ? [] : getInitialDocumentLinks(biz, exp.id, exp.linkedAdjustments);
    const expSplits =
      exp.paymentSplits && exp.paymentSplits.length > 0
        ? exp.paymentSplits.map((p) => ({ ...p }))
        : [
            {
              id: uid(),
              method:
                (exp.payMode || 'cash') === 'cash' &&
                (exp.paidAmount === undefined || exp.paidAmount > 0.005)
                  ? 'Cash'
                  : 'None',
              amount:
                (exp.payMode || 'cash') === 'cash' &&
                (exp.paidAmount === undefined || exp.paidAmount > 0.005)
                  ? exp.paidAmount ?? exp.amount
                  : 0,
            },
          ];
    const directSplitsSum = expSplits
      .filter((s) => s.method !== 'None' && s.method !== 'COD')
      .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    const linkedSum = expLinks.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
    const expExternalPaid = isClone
      ? 0
      : Math.max(0, (exp.paidAmount ?? exp.amount) - directSplitsSum - linkedSum);

    return {
      id: isClone ? undefined : exp.id,
      docKind: 'expense',
      businessUnit: defaultBusinessUnit || 'Product Sale',
      docNo: isClone
        ? nextDocNumber(biz, 'expense', offset)
        : exp.expNo || nextDocNumber(biz, 'expense', offset),
      manualInvNo: '',
      date: isClone ? todayStr() : exp.date,
      dueDate: exp.dueDate || '',
      time: isClone ? nowTimeStr() : exp.time || nowTimeStr(),
      godown: exp.godown || godowns[0],
      firmId: exp.firmId || defaultFirm.id,
      firmName:
        exp.firmName ||
        firms.find((f) => f.id === exp.firmId)?.name ||
        defaultFirm.name,
      payMode: exp.payMode || 'cash',
      partyId: exp.partyId || '',
      partyQuery:
        !exp.partyName || exp.partyName === 'Cash Expense' ? '' : exp.partyName,
      groupFilter: '',
      phonePrefix: phoneParts.prefix,
      phoneBody: phoneParts.body,
      billingName: exp.billingName || '',
      billingAddress: exp.billingAddress || '',
      expenseCategory: exp.category || firstExpCat,
      lines: linesFromExp,
      additionalDiscPct: exp.additionalDiscPct || 0,
      additionalDiscAmt: exp.additionalDiscAmt ?? exp.discount ?? 0,
      invoiceTaxRate: exp.invoiceTaxRate ?? 0,
      shipping: exp.shipping || 0,
      packaging: exp.packaging || 0,
      adjustment: exp.adjustment || 0,
      extraCharges: exp.extraCharges ? exp.extraCharges.map((c) => ({ ...c })) : [],
      roundOffEnabled: Boolean(exp.roundOffEnabled),
      loyaltyRedeemed: 0,
      transportName: '',
      vehicleNumber: '',
      deliveryDate: '',
      deliveryLocation: '',
      deliveryCompanyId: '',
      deliveryCompanyName: '',
      deliveryPaymentMode: '',
      deliveryChargeType: '',
      deliveryWeightUnit: 'kg',
      deliveryKg: 0,
      deliveryPacks: 0,
      deliveryServiceCharge: 0,
      deliveryPaidAmount: 0,
      deliveryTrackingNo: '',
      deliveryStatus: 'confirmed',
      notes: exp.note || '',
      paymentSplits: expSplits,
      paymentTerms: exp.paymentTerms || '',
      showPaymentTerms: Boolean(exp.paymentTerms),
      attachments: exp.attachments ? [...exp.attachments] : [],
      linkedAdjustments: expLinks,
      persistedLinks: expLinks.map((l) => ({ ...l })),
      externalPaidAmount: expExternalPaid,
    };
  }

  if (!existing) {
    const restCfg = getRestaurantConfig(biz);
    const pizzaCfg = getPizzaConfig(biz);
    const baseUnit: BusinessUnitTag = defaultBusinessUnit || 'Product Sale';
    const resolvedUnit: BusinessUnitTag =
      allowedBusinessUnits &&
      allowedBusinessUnits.length > 0 &&
      !allowedBusinessUnits.includes(baseUnit)
        ? allowedBusinessUnits[0]
        : baseUnit;
    const resolvedGodown =
      defaultGodown ||
      (resolvedUnit === 'Restaurant' && isPurchaseDocKind(docKind)
        ? restCfg.defaultPurchaseGodown || 'Kitchen Store'
        : resolvedUnit === 'Pizza Shop' && isPurchaseDocKind(docKind)
          ? pizzaCfg.defaultPurchaseGodown || 'Pizza Kitchen'
          : godowns[0]);
    return {
      docKind,
      businessUnit: resolvedUnit,
      restaurantStation:
        resolvedUnit === 'Restaurant'
          ? restCfg.defaultPurchaseStation || restCfg.kitchenStations[0] || 'Main Kitchen'
          : undefined,
      docNo: nextDocNumber(biz, docKind, offset),
      manualInvNo: '',
      date: todayStr(),
      dueDate: '',
      time: nowTimeStr(),
      godown: resolvedGodown,
      firmId: defaultFirm.id,
      firmName: defaultFirm.name,
      payMode: 'cash',
      partyId: '',
      partyQuery: '',
      groupFilter: '',
      phonePrefix: '+92',
      phoneBody: '',
      billingName: '',
      billingAddress: '',
      expenseCategory: docKind === 'expense' ? defaultExpenseCategory || '' : '',
      lines: [createBlankLine(''), createBlankLine('')],
      additionalDiscPct: 0,
      additionalDiscAmt: 0,
      invoiceTaxRate: docKind === 'expense' ? 0 : Number(biz.taxRate) || 0,
      shipping: 0,
      packaging: 0,
      adjustment: 0,
      extraCharges: [],
      roundOffEnabled: false,
      loyaltyRedeemed: 0,
      transportName: '',
      vehicleNumber: '',
      deliveryDate: '',
      deliveryLocation: '',
      deliveryCompanyId: '',
      deliveryCompanyName: '',
      deliveryPaymentMode: '',
      deliveryChargeType: '',
      deliveryWeightUnit: 'kg',
      deliveryKg: 0,
      deliveryPacks: 0,
      deliveryServiceCharge: 0,
      deliveryPaidAmount: 0,
      deliveryTrackingNo: '',
      deliveryStatus: 'confirmed',
      notes: '',
      paymentSplits: [{ id: uid(), method: 'None', amount: 0 }],
      paymentTerms: '',
      showPaymentTerms: false,
      attachments: [],
      linkedAdjustments: [],
      persistedLinks: [],
      externalPaidAmount: 0,
    };
  }

  const r = existing.raw;
  const isClone = Boolean(existing.asNewClone);
  const docNo = isClone ? nextDocNumber(biz, docKind, offset) : 'invNo' in r ? r.invNo : r.docNo;
  const phoneParts = splitPhone(r.phone);
  const mappedLines: EditorLine[] =
    r.lines.length > 0
      ? r.lines.map((l) => {
          const gross = (l.qty || 0) * (l.price || 0);
          const discAmt = l.discAmt ?? 0;
          const discPct = l.discPct ?? (gross > 0 ? (discAmt / gross) * 100 : 0);
          return {
            key: uid(),
            itemId: l.itemId || '',
            name: l.name,
            qty: l.qty,
            unit: l.unit || '',
            secUnit: l.secUnit || '',
            convRate: l.convRate || 0,
            price: l.price,
            discPct,
            discAmt,
            taxRate: l.taxRate ?? 0,
            taxType: l.taxType || 'without',
          };
        })
      : [createBlankLine('')];

  const docLinks = isClone ? [] : getInitialDocumentLinks(biz, r.id, r.linkedAdjustments);
  const resolvedSplits =
    r.paymentSplits && r.paymentSplits.length > 0
      ? r.paymentSplits.map((p) => ({ ...p }))
      : [
          {
            id: uid(),
            method:
              r.payMode === 'cash' && (r.paidAmount === undefined || r.paidAmount > 0.005)
                ? 'Cash'
                : 'None',
            amount:
              r.payMode === 'cash' && (r.paidAmount === undefined || r.paidAmount > 0.005)
                ? r.paidAmount ?? r.grandTotal
                : 0,
          },
        ];
  const directSplitsSum = resolvedSplits
    .filter((s) => s.method !== 'None' && s.method !== 'COD')
    .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  const linkedSum = docLinks.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  const loadedIsCodDelivered =
    (r.deliveryPaymentMode === 'COD' ||
      resolvedSplits.some((s) => (s.method || '').trim().toLowerCase() === 'cod')) &&
    'deliveryStatus' in r &&
    r.deliveryStatus === 'delivered';
  const docExternalPaid =
    isClone || loadedIsCodDelivered
      ? 0
      : Math.max(0, (r.paidAmount || 0) - directSplitsSum - linkedSum);

  const rawBusinessUnit: BusinessUnitTag =
    r.businessUnit ||
    (existing.source === 'invoice'
      ? getInvoiceBusinessSource(r as InvoiceRecord, biz)
      : getSalesDocBusinessSource(r as SalesDocumentRecord, biz));
  const resolvedBusinessUnit: BusinessUnitTag =
    isClone &&
    allowedBusinessUnits &&
    allowedBusinessUnits.length > 0 &&
    !allowedBusinessUnits.includes(rawBusinessUnit)
      ? allowedBusinessUnits[0]
      : rawBusinessUnit;

  return {
    id: isClone ? undefined : r.id,
    docKind,
    businessUnit: resolvedBusinessUnit,
    docNo,
    manualInvNo: isClone ? '' : ('manualInvNo' in r && r.manualInvNo) ? r.manualInvNo : '',
    date: isClone ? todayStr() : r.date,
    dueDate: r.dueDate || '',
    time: isClone ? nowTimeStr() : r.time || nowTimeStr(),
    godown: r.godown || godowns[0],
    firmId: r.firmId || defaultFirm.id,
    firmName:
      r.firmName ||
      firms.find((f) => f.id === r.firmId)?.name ||
      defaultFirm.name,
    payMode: r.payMode,
    partyId: r.partyId,
    partyQuery:
      r.partyName === 'Cash Sale' || r.partyName === 'Cash Purchase' ? '' : r.partyName,
    groupFilter: '',
    phonePrefix: phoneParts.prefix,
    phoneBody: phoneParts.body,
    billingName: r.billingName || '',
    billingAddress: r.billingAddress || '',
    expenseCategory: '',
    lines: mappedLines,
    additionalDiscPct: r.additionalDiscPct || 0,
    additionalDiscAmt: r.additionalDiscAmt ?? r.discount ?? 0,
    invoiceTaxRate: r.invoiceTaxRate ?? 0,
    shipping: r.shipping || 0,
    packaging: r.packaging || 0,
    adjustment: r.adjustment || 0,
    extraCharges: r.extraCharges ? r.extraCharges.map((c) => ({ ...c })) : [],
    roundOffEnabled: Boolean(r.roundOffEnabled),
    loyaltyRedeemed: isClone ? 0 : 'loyaltyRedeemed' in r ? Number(r.loyaltyRedeemed) || 0 : 0,
    transportName: r.transportName || '',
    vehicleNumber: r.vehicleNumber || '',
    deliveryDate: r.deliveryDate || '',
    deliveryLocation: r.deliveryLocation || '',
    deliveryCompanyId: r.deliveryCompanyId || '',
    deliveryCompanyName: r.deliveryCompanyName || '',
    deliveryPaymentMode: r.deliveryPaymentMode || '',
    deliveryChargeType: r.deliveryChargeType || '',
    deliveryWeightUnit: r.deliveryWeightUnit || 'kg',
    deliveryKg: r.deliveryKg || 0,
    deliveryPacks: r.deliveryPacks || 0,
    deliveryServiceCharge: r.deliveryServiceCharge || 0,
    deliveryPaidAmount: r.deliveryPaidAmount || 0,
    deliveryTrackingNo: r.deliveryTrackingNo || '',
    deliveryStatus: r.deliveryStatus || 'confirmed',
    notes: r.notes || '',
    paymentSplits: resolvedSplits,
    paymentTerms: r.paymentTerms || '',
    showPaymentTerms: Boolean(r.paymentTerms),
    attachments: r.attachments ? [...r.attachments] : [],
    travelBooking: r.travelBooking ? structuredClone(r.travelBooking) : undefined,
    linkedAdjustments: docLinks,
    persistedLinks: docLinks.map((l) => ({ ...l })),
    externalPaidAmount: docExternalPaid,
  };
}

interface SalesDocumentEditorProps {
  biz: BusinessProfile;
  docKind: SalesDocKind;
  initialExisting?: {
    source: 'invoice' | 'salesDoc';
    raw: InvoiceRecord | SalesDocumentRecord;
    asNewClone?: boolean;
  } | null;
  initialExpense?: {
    raw: ExpenseRecord;
    asNewClone?: boolean;
  } | null;
  defaultExpenseCategory?: string;
  defaultFirmId?: string;
  defaultBusinessUnit?: BusinessUnitTag;
  defaultGodown?: string;
  allowedBusinessUnits?: BusinessUnitTag[] | null;
  hideSettingsButton?: boolean;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onClose: () => void;
  onOpenSettings?: () => void;
  onSaveInvoiceRecord: (inv: InvoiceRecord, printAfter: boolean, keepOpen?: boolean) => void;
  onSaveSalesDocRecord: (doc: SalesDocumentRecord, printAfter: boolean, keepOpen?: boolean) => void;
  onSaveExpenseRecord?: (exp: ExpenseRecord, printAfter: boolean, keepOpen?: boolean) => void;
  onNewProductUploaded?: (item: ItemRecord, notifyFollowers: boolean) => void;
}

export const SalesDocumentEditor: React.FC<SalesDocumentEditorProps> = ({
  biz,
  docKind,
  initialExisting = null,
  initialExpense = null,
  defaultExpenseCategory = '',
  defaultFirmId,
  defaultBusinessUnit,
  defaultGodown,
  allowedBusinessUnits = null,
  hideSettingsButton = false,
  onUpdateBiz,
  onClose,
  onOpenSettings,
  onSaveInvoiceRecord,
  onSaveSalesDocRecord,
  onSaveExpenseRecord,
  onNewProductUploaded,
}) => {
  const initialMeta = SALES_DOC_LABELS[docKind];
  const [tabs, setTabs] = useState<TabDraft[]>(() => [
    {
      tabId: uid(),
      label:
        docKind === 'expense' && initialExpense && !initialExpense.asNewClone
          ? `Expense (${initialExpense.raw.expNo || initialExpense.raw.date})`
          : initialExisting && !initialExisting.asNewClone
            ? `${initialMeta.singular} (${
                'invNo' in initialExisting.raw ? initialExisting.raw.invNo : initialExisting.raw.docNo
              })`
            : `${initialMeta.singular} 1`,
      doc: buildInitialDoc(
        biz,
        docKind,
        0,
        initialExisting,
        initialExpense,
        defaultExpenseCategory,
        defaultFirmId,
        defaultBusinessUnit,
        defaultGodown,
        allowedBusinessUnits
      ),
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].tabId);
  const [newTabMenuOpen, setNewTabMenuOpen] = useState(false);
  const newTabMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!newTabMenuOpen) return;
    const onOutside = (ev: MouseEvent) => {
      if (newTabMenuRef.current && !newTabMenuRef.current.contains(ev.target as Node)) {
        setNewTabMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [newTabMenuOpen]);

  const [partyDropdownOpen, setPartyDropdownOpen] = useState(false);
  const [openItemRowKey, setOpenItemRowKey] = useState<string | null>(null);
  const itemInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const itemDropdownRef = useRef<HTMLDivElement | null>(null);
  const [itemDropdownPos, setItemDropdownPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const syncItemDropdownPosition = (rowKey: string | null) => {
    if (!rowKey) {
      setItemDropdownPos(null);
      return;
    }
    const el = itemInputRefs.current[rowKey];
    if (!el) {
      setItemDropdownPos(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const margin = 12;
    const gap = 4;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const width = Math.min(Math.max(rect.width, 320), Math.max(240, vw - margin * 2));
    const left = Math.max(margin, Math.min(rect.left, vw - width - margin));
    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const openDown = spaceBelow >= 220 || spaceBelow >= spaceAbove;
    const available = Math.max(140, openDown ? spaceBelow : spaceAbove);
    const maxHeight = Math.min(340, available);
    setItemDropdownPos(
      openDown
        ? { top: rect.bottom + gap, left, width, maxHeight }
        : { bottom: vh - rect.top + gap, left, width, maxHeight }
    );
  };

  useEffect(() => {
    if (!openItemRowKey) {
      setItemDropdownPos(null);
      return;
    }
    syncItemDropdownPosition(openItemRowKey);
    const handleScroll = (ev: Event) => {
      if (
        itemDropdownRef.current &&
        ev.target instanceof Node &&
        itemDropdownRef.current.contains(ev.target)
      ) {
        return;
      }
      syncItemDropdownPosition(openItemRowKey);
    };
    const handleResize = () => syncItemDropdownPosition(openItemRowKey);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [openItemRowKey]);

  const [partyModalOpen, setPartyModalOpen] = useState(false);

  // Quick sub-modals
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcExpr, setCalcExpr] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newGodownInput, setNewGodownInput] = useState('');

  const [addExpCatOpen, setAddExpCatOpen] = useState(false);
  const [newExpCatName, setNewExpCatName] = useState('');

  const [convModalRowKey, setConvModalRowKey] = useState<string | null>(null);
  const [convForm, setConvForm] = useState({ fromUnit: 'BOX', toUnit: 'PCS', rate: 12 });

  const [addBankOpen, setAddBankOpen] = useState(false);
  const [newBankName, setNewBankName] = useState('');
  const [newBankBal, setNewBankBal] = useState(0);

  const [saveAction, setSaveAction] = useState<'save' | 'save_print' | 'save_new'>('save');
  const [errorMsg, setErrorMsg] = useState('');
  const [travelModalOpen, setTravelModalOpen] = useState(false);
  const [restPurchaseModalOpen, setRestPurchaseModalOpen] = useState(false);
  const [pizzaPurchaseModalOpen, setPizzaPurchaseModalOpen] = useState(false);
  const [kitchenItemsOnlyFilter, setKitchenItemsOnlyFilter] = useState(false);
  const [pizzaItemsOnlyFilter, setPizzaItemsOnlyFilter] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [barcodeScanInput, setBarcodeScanInput] = useState('');
  const [barcodeScanMsg, setBarcodeScanMsg] = useState<{
    text: string;
    ok: boolean;
    missingCode?: string;
  } | null>(null);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [quickItemModal, setQuickItemModal] = useState<{
    rowKey?: string;
    initialName: string;
    initialCode: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeTab = tabs.find((t) => t.tabId === activeTabId) || tabs[0];
  const doc = activeTab.doc;
  const meta = SALES_DOC_LABELS[doc.docKind];

  const updateDoc = (updater: (d: EditableSalesDoc) => EditableSalesDoc) => {
    setTabs((prev) =>
      prev.map((t) => (t.tabId === activeTab.tabId ? { ...t, doc: updater(t.doc) } : t))
    );
  };

  const restConfig = useMemo(() => getRestaurantConfig(biz), [biz]);
  const pizzaConfig = useMemo(() => getPizzaConfig(biz), [biz]);
  const kitchenItemIds = useMemo(() => {
    const ids = new Set<string>();
    biz.items.forEach((it) => {
      if (/kitchen|restaurant/i.test(it.location || '') && !/pizza/i.test(it.location || '')) {
        ids.add(it.id);
      }
    });
    (biz.restaurantMenu || []).forEach((m) => {
      if (m.linkedItemId) ids.add(m.linkedItemId);
      (m.ingredients || []).forEach((ing) => {
        if (ing.itemId) ids.add(ing.itemId);
      });
    });
    return ids;
  }, [biz.items, biz.restaurantMenu]);

  const pizzaItemIds = useMemo(() => {
    const ids = new Set<string>();
    biz.items.forEach((it) => {
      if (
        /pizza/i.test(it.location || '') ||
        (it.code || '').toUpperCase().startsWith('PZ-')
      ) {
        ids.add(it.id);
      }
    });
    biz.invoices.forEach((inv) => {
      if (inv.status === 'Cancelled' || inv.type !== 'purchase') return;
      if (
        inv.businessUnit === 'Pizza Shop' ||
        /pizza/i.test(inv.godown || '') ||
        /^Pizza Shop\b/i.test(inv.notes || '')
      ) {
        inv.lines.forEach((l) => {
          if (l.itemId) ids.add(l.itemId);
        });
      }
    });
    return ids;
  }, [biz.items, biz.invoices]);

  const godowns = useMemo(() => {
    const set = new Set<string>(
      biz.godowns && biz.godowns.length > 0 ? biz.godowns : ['Main Godown', 'Shop Counter']
    );
    if (doc.businessUnit === 'Restaurant') {
      set.add(restConfig.defaultPurchaseGodown || 'Kitchen Store');
    }
    if (doc.businessUnit === 'Pizza Shop') {
      set.add(pizzaConfig.defaultPurchaseGodown || 'Pizza Kitchen');
    }
    if (doc.godown) set.add(doc.godown);
    return Array.from(set);
  }, [
    biz.godowns,
    doc.businessUnit,
    doc.godown,
    restConfig.defaultPurchaseGodown,
    pizzaConfig.defaultPurchaseGodown,
  ]);

  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const permittedBusinessUnits = useMemo(
    () =>
      allowedBusinessUnits && allowedBusinessUnits.length > 0
        ? BUSINESS_MODULE_SOURCES.filter((bu) =>
            allowedBusinessUnits.includes(bu as BusinessUnitTag)
          )
        : BUSINESS_MODULE_SOURCES,
    [allowedBusinessUnits]
  );
  const unitOptions = useMemo(() => {
    const set = new Set<string>(biz.units.map((u) => u.short));
    ['PCS', 'BOX', 'KG', 'GM', 'LTR', 'DZN', 'CARD', 'BTL'].forEach((u) => set.add(u));
    return Array.from(set);
  }, [biz.units]);

  const appSettings = useMemo(() => getBizAppSettings(biz), [biz]);

  const docSettingsTypeKey = useMemo(() => {
    const map: Partial<Record<SalesDocKind, string>> = {
      sale_invoice: 'Sale Invoice',
      purchase_bill: 'Purchase Invoice',
      sale_order: 'Sale Order',
      purchase_order: 'Purchase Order',
      sale_return: 'Sale Return',
      purchase_return: 'Purchase Return',
      sale_quotation: 'Sale Quotation',
      delivery_challan: 'Delivery Challan',
      proforma_invoice: 'Proforma Invoice',
      job_work_out: 'Job Work Out',
      expense: 'Expense',
    };
    return map[doc.docKind] || 'Sale Invoice';
  }, [doc.docKind]);

  const showManualBillNo = useMemo(() => {
    const perDocSetting =
      appSettings.itemSettingsByType?.[docSettingsTypeKey]?.documentDetailsFields?.[
        'Manual Bill Number'
      ];
    const saleSettingFallback =
      (doc.docKind === 'sale_invoice' || doc.docKind === 'purchase_bill') &&
      Boolean(
        appSettings.itemSettingsByType?.['Sale Invoice']?.documentDetailsFields?.[
          'Manual Bill Number'
        ]
      );
    return Boolean(
      doc.docKind !== 'expense' &&
        (appSettings.general.manualBillNoOnInvoices ||
          perDocSetting ||
          saleSettingFallback ||
          (doc.docKind === 'sale_invoice' && appSettings.general.manualSaleInvNo) ||
          (doc.docKind === 'purchase_bill' && appSettings.general.manualPurchaseInvNo) ||
          doc.manualInvNo.trim())
    );
  }, [appSettings, doc.docKind, doc.manualInvNo, docSettingsTypeKey]);

  // Party autocomplete filtered by Group and query
  const isPurchase = isPurchaseDocKind(doc.docKind);
  const isSupplierSide = isSupplierSideDocKind(doc.docKind);
  const isExpense = doc.docKind === 'expense';
  const isProductSaleAllowed =
    !allowedBusinessUnits ||
    allowedBusinessUnits.length === 0 ||
    allowedBusinessUnits.includes('Product Sale');
  const canUseRetailCatalog =
    isProductSaleAllowed ||
    (isPurchase &&
      (doc.businessUnit === 'Restaurant' ||
        doc.businessUnit === 'Pizza Shop' ||
        doc.businessUnit === 'Pharmacy'));

  const expenseCategoryOptions = useMemo(() => {
    const set = new Set<string>([
      ...DEFAULT_EXPENSE_CATEGORIES,
      ...(biz.expenseCategories || []),
      ...biz.expenses.map((e) => e.category).filter(Boolean),
    ]);
    if (doc.expenseCategory) set.add(doc.expenseCategory);
    return Array.from(set);
  }, [biz.expenseCategories, biz.expenses, doc.expenseCategory]);

  const filteredParties = useMemo(() => {
    const q = doc.partyQuery.trim().toLowerCase();
    return biz.parties.filter((p) => {
      if (isSupplierSide) {
        if (p.type === 'customer') return false;
      } else {
        if (p.type === 'supplier') return false;
      }
      if (doc.groupFilter && p.groupId !== doc.groupFilter) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.phone || '').toLowerCase().includes(q);
    });
  }, [biz.parties, doc.groupFilter, doc.partyQuery, isSupplierSide]);

  const handleSelectParty = (partyId: string) => {
    const p = biz.parties.find((x) => x.id === partyId);
    if (!p) return;
    const phoneParts = splitPhone(p.phone);
    updateDoc((d) => {
      const nextDueDate =
        p.creditDays && p.creditDays > 0 ? addDaysToIso(d.date, p.creditDays) : d.dueDate;
      const partyDisc = Number(p.partyDiscountPct) || 0;
      const updatedLines =
        partyDisc > 0
          ? d.lines.map((line) => {
              if (!line.name.trim()) return line;
              const gross = (line.qty || 0) * (line.price || 0);
              return {
                ...line,
                discPct: partyDisc,
                discAmt: Number(((gross * partyDisc) / 100).toFixed(2)),
              };
            })
          : d.lines;

      const changedParty = d.partyId !== p.id;
      return {
        ...d,
        partyId: p.id,
        partyQuery: p.name,
        phonePrefix: phoneParts.prefix,
        phoneBody: phoneParts.body,
        billingName: p.contactPerson || p.name,
        billingAddress: p.billingAddress || '',
        dueDate: nextDueDate,
        lines: updatedLines,
        loyaltyRedeemed: changedParty ? 0 : d.loyaltyRedeemed,
        linkedAdjustments: changedParty ? [] : d.linkedAdjustments,
      };
    });
    setPartyDropdownOpen(false);
  };

  const selectedPartyObj = useMemo(
    () => biz.parties.find((p) => p.id === doc.partyId) || null,
    [biz.parties, doc.partyId]
  );

  const priorLoyaltyPool = useMemo(() => {
    if (doc.docKind !== 'sale_invoice' || !selectedPartyObj) {
      return { available: 0, recordedEarnedOnThisInv: 0 };
    }
    const invNoTrim = (doc.docNo || '').trim();
    const isSameInvoiceTx = (t: NonNullable<typeof biz.loyaltyTransactions>[number]) => {
      if (doc.id && t.invoiceId) return t.invoiceId === doc.id;
      if (!doc.id || !invNoTrim) return false;
      return t.note === `Earned on ${invNoTrim}` || t.note.startsWith(`Redeemed on ${invNoTrim}`);
    };
    const txs = (biz.loyaltyTransactions || []).filter((t) => t.partyId === selectedPartyObj.id);
    const opening = Number(selectedPartyObj.loyaltyOpeningBalance) || 0;
    const priorEarned =
      opening +
      txs
        .filter((t) => t.type === 'earned' && !isSameInvoiceTx(t))
        .reduce((s, t) => s + t.amount, 0);
    const priorRedeemed = txs
      .filter((t) => t.type === 'redeemed' && !isSameInvoiceTx(t))
      .reduce((s, t) => s + t.amount, 0);
    const recordedEarnedOnThisInv = txs
      .filter((t) => t.type === 'earned' && isSameInvoiceTx(t))
      .reduce((s, t) => s + t.amount, 0);
    return {
      available: Math.max(0, Number((priorEarned - priorRedeemed).toFixed(2))),
      recordedEarnedOnThisInv,
    };
  }, [doc.docKind, doc.id, doc.docNo, selectedPartyObj, biz.loyaltyTransactions]);

  // Calculations across Document Items & Totals
  const summary = useMemo(() => {
    const populatedLines = doc.lines.filter((l) => l.name.trim() || l.price > 0 || l.itemId);
    let totalQty = 0;
    let totalLineDiscount = 0;
    let totalLineTax = 0;
    let linesSubtotal = 0;
    let serviceTotal = 0;

    for (const l of populatedLines) {
      const m = computeLineMetrics(l);
      totalQty += Number(l.qty) || 0;
      totalLineDiscount += m.discAmt;
      totalLineTax += m.taxAmt;
      linesSubtotal += m.total;
      const matchedItem = biz.items.find((it) => it.id === l.itemId);
      if (matchedItem?.type === 'service') {
        serviceTotal += m.total;
      }
    }

    const addDiscAmt = Math.min(linesSubtotal, Math.max(0, Number(doc.additionalDiscAmt) || 0));
    const afterAddDisc = Math.max(0, linesSubtotal - addDiscAmt);
    const invTaxAmt =
      doc.invoiceTaxRate > 0 ? afterAddDisc * (Number(doc.invoiceTaxRate) / 100) : 0;

    const totalDiscount = totalLineDiscount + addDiscAmt;
    const totalTax = totalLineTax + invTaxAmt;

    const extraSum = doc.extraCharges.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const totalServiceCharge = serviceTotal + extraSum;
    const chargesSum =
      (Number(doc.shipping) || 0) +
      (Number(doc.packaging) || 0) +
      (Number(doc.adjustment) || 0) +
      extraSum;

    const subtotal = afterAddDisc + invTaxAmt;
    const preRoundTotal = Math.max(0, subtotal + chargesSum);
    const preLoyaltyGrandTotal = doc.roundOffEnabled ? Math.round(preRoundTotal) : preRoundTotal;
    const roundOffAmt = doc.roundOffEnabled ? preLoyaltyGrandTotal - preRoundTotal : 0;

    const ls = biz.loyaltySettings;
    const minInvoiceForRedeem = ls?.enabled ? Math.max(0, Number(ls.minInvoiceForRedeem) || 0) : 0;
    const maxRedeemPct =
      ls?.enabled && (Number(ls.maxRedeemPct) || 0) > 0
        ? Math.min(100, Number(ls.maxRedeemPct))
        : 100;
    const canRedeemHere =
      doc.docKind === 'sale_invoice' &&
      Boolean(selectedPartyObj) &&
      priorLoyaltyPool.available > 0 &&
      preLoyaltyGrandTotal >= minInvoiceForRedeem;
    const maxRedeemAllowed = canRedeemHere
      ? Math.max(
          0,
          Number(
            Math.min(
              priorLoyaltyPool.available,
              preLoyaltyGrandTotal,
              (preLoyaltyGrandTotal * maxRedeemPct) / 100
            ).toFixed(2)
          )
        )
      : 0;
    const loyaltyRedeemed = canRedeemHere
      ? Math.min(maxRedeemAllowed, Math.max(0, Number(doc.loyaltyRedeemed) || 0))
      : 0;
    const grandTotal = Math.max(0, Number((preLoyaltyGrandTotal - loyaltyRedeemed).toFixed(2)));

    const enteredPaymentTotal = doc.paymentSplits.reduce(
      (s, sp) => s + (sp.method !== 'None' ? Number(sp.amount) || 0 : 0),
      0
    );
    const enteredDirectPaidTotal = doc.paymentSplits.reduce(
      (s, sp) => s + (sp.method !== 'None' && sp.method !== 'COD' ? Number(sp.amount) || 0 : 0),
      0
    );
    const hasCodSplit = doc.paymentSplits.some(
      (sp) => sp.method === 'COD' && (Number(sp.amount) || 0) > 0
    );
    const isCodDelivery = doc.deliveryPaymentMode === 'COD' || hasCodSplit;

    const linkedPaidTotal = (doc.linkedAdjustments || []).reduce(
      (s, l) => s + (Number(l.amount) || 0),
      0
    );
    const externalPaidTotal = Number(doc.externalPaidAmount) || 0;

    const isCodCompletedDelivery =
      doc.docKind === 'sale_invoice' && isCodDelivery && doc.deliveryStatus === 'delivered';
    const paidAmount = Math.min(
      grandTotal,
      enteredPaymentTotal + linkedPaidTotal + externalPaidTotal
    );
    const directPaidAmount = Math.min(grandTotal, enteredDirectPaidTotal);
    const settledPaidAmount = isCodCompletedDelivery
      ? grandTotal
      : Math.min(grandTotal, directPaidAmount + linkedPaidTotal + externalPaidTotal);
    const balanceAmount = isCodCompletedDelivery ? 0 : Math.max(0, grandTotal - paidAmount);

    const selectedDeliveryCompany = (biz.deliveryCompanies || []).find(
      (c) => c.id === doc.deliveryCompanyId
    );
    const codCollectionTarget = isCodDelivery
      ? Math.max(0, grandTotal - directPaidAmount - linkedPaidTotal)
      : 0;
    const deliveryFeeBreakdown = calculateCompanyDeliveryFees({
      company: selectedDeliveryCompany,
      chargeType: doc.deliveryChargeType || '',
      weightKg: Number(doc.deliveryKg) || 0,
      packs: Number(doc.deliveryPacks) || 0,
      codAmount: codCollectionTarget,
      shippingFallback: Number(doc.shipping) || 0,
      isCod: isCodDelivery,
    });

    return {
      totalItems: populatedLines.length,
      totalQty,
      totalDiscount,
      totalTax,
      totalServiceCharge,
      invTaxAmt,
      subtotal,
      roundOffAmt,
      preLoyaltyGrandTotal,
      loyaltyRedeemed,
      maxRedeemAllowed,
      minInvoiceForRedeem,
      maxRedeemPct,
      grandTotal,
      enteredPaymentTotal,
      enteredDirectPaidTotal,
      linkedPaidTotal,
      externalPaidTotal,
      paidAmount,
      directPaidAmount,
      settledPaidAmount,
      isCodDelivery,
      balanceAmount,
      deliveryFeeBreakdown,
    };
  }, [doc, biz.items, biz.deliveryCompanies, biz.loyaltySettings, selectedPartyObj, priorLoyaltyPool]);

  const resolvedPartyNameForLink =
    doc.partyQuery.trim() || biz.parties.find((p) => p.id === doc.partyId)?.name || '';

  const invoiceLoyaltyInfo = useMemo(() => {
    if (
      doc.docKind !== 'sale_invoice' ||
      !selectedPartyObj ||
      (!selectedPartyObj.loyaltyPointsEnabled && priorLoyaltyPool.available <= 0)
    ) {
      return null;
    }
    const ls = biz.loyaltySettings;
    const ruleEnabled = Boolean(
      selectedPartyObj.loyaltyPointsEnabled &&
        ls?.enabled &&
        (ls.spendAmount || 0) > 0 &&
        (ls.earnAmount || 0) > 0
    );
    const ruleEarned =
      ruleEnabled && ls && summary.grandTotal >= (ls.minInvoiceForEarn || 0)
        ? Math.floor(summary.grandTotal / ls.spendAmount) * ls.earnAmount
        : 0;

    const pointsOnInvoice =
      priorLoyaltyPool.recordedEarnedOnThisInv > 0 && !doc.loyaltyRedeemed
        ? priorLoyaltyPool.recordedEarnedOnThisInv
        : ruleEarned;
    const remainingPrior = Math.max(0, priorLoyaltyPool.available - summary.loyaltyRedeemed);
    const projectedBalance = Number((remainingPrior + pointsOnInvoice).toFixed(2));

    return {
      partyName: selectedPartyObj.name,
      partyLoyaltyEnabled: Boolean(selectedPartyObj.loyaltyPointsEnabled),
      ruleEnabled,
      spendAmount: ls?.spendAmount || 1000,
      earnAmount: ls?.earnAmount || 0,
      minInvoiceForEarn: ls?.minInvoiceForEarn || 0,
      currentBalance: priorLoyaltyPool.available,
      appliedRedeem: summary.loyaltyRedeemed,
      maxRedeemAllowed: summary.maxRedeemAllowed,
      minInvoiceForRedeem: summary.minInvoiceForRedeem,
      maxRedeemPct: summary.maxRedeemPct,
      pointsOnInvoice,
      projectedBalance,
    };
  }, [
    doc.docKind,
    doc.loyaltyRedeemed,
    selectedPartyObj,
    priorLoyaltyPool,
    biz.loyaltySettings,
    summary.grandTotal,
    summary.loyaltyRedeemed,
    summary.maxRedeemAllowed,
    summary.minInvoiceForRedeem,
    summary.maxRedeemPct,
  ]);

  const handleSetLoyaltyRedeem = (rawVal: number) => {
    const clamped = Math.max(
      0,
      Math.min(summary.maxRedeemAllowed, Number(Number(rawVal).toFixed(2)) || 0)
    );
    const nextGrand = Math.max(0, Number((summary.preLoyaltyGrandTotal - clamped).toFixed(2)));
    const maxPayableDirectly = Math.max(
      0,
      Number((nextGrand - summary.linkedPaidTotal - summary.externalPaidTotal).toFixed(2))
    );
    updateDoc((d) => {
      let remainingAllowed = maxPayableDirectly;
      const adjustedSplits = d.paymentSplits.map((sp) => {
        if (sp.method === 'None' || (Number(sp.amount) || 0) <= 0) return sp;
        const nextAmt = Math.min(Number(sp.amount) || 0, remainingAllowed);
        remainingAllowed = Math.max(0, Number((remainingAllowed - nextAmt).toFixed(2)));
        return { ...sp, amount: Number(nextAmt.toFixed(2)) };
      });
      return {
        ...d,
        loyaltyRedeemed: clamped,
        paymentSplits: adjustedSplits,
      };
    });
  };

  const linkableCandidates = useMemo(
    () =>
      buildLinkableCandidates({
        biz,
        currentDocId: doc.id,
        currentDocKind: doc.docKind,
        partyId: doc.partyId,
        partyName: resolvedPartyNameForLink,
        persistedLinks: doc.persistedLinks || [],
      }),
    [biz, doc.id, doc.docKind, doc.partyId, resolvedPartyNameForLink, doc.persistedLinks]
  );

  const maxLinkableAmount = useMemo(
    () =>
      Math.max(
        0,
        Number(
          (
            summary.grandTotal -
            summary.enteredDirectPaidTotal -
            summary.externalPaidTotal
          ).toFixed(3)
        )
      ),
    [summary.grandTotal, summary.enteredDirectPaidTotal, summary.externalPaidTotal]
  );

  const applyItemObjectToRow = (rowKey: string, it: ItemRecord) => {
    const party = biz.parties.find((p) => p.id === doc.partyId);
    const partyDisc = Number(party?.partyDiscountPct) || 0;

    let convRate = it.convRate > 1 ? it.convRate : 0;
    if (!convRate && it.secUnit) {
      const conv = biz.conversions.find(
        (c) => c.fromUnit === it.unit && c.toUnit === it.secUnit
      );
      if (conv) convRate = conv.rate;
    }

    updateDoc((d) => ({
      ...d,
      lines: d.lines.map((row) => {
        if (row.key !== rowKey) return row;
        const price = isSupplierSide ? it.buyPrice : it.sellPrice;
        const discPct = partyDisc > 0 ? partyDisc : it.discType === 'pct' ? it.discVal : 0;
        const gross = (row.qty || 1) * price;
        const discAmt =
          discPct > 0
            ? Number(((gross * discPct) / 100).toFixed(2))
            : it.discType === 'flat'
              ? it.discVal
              : 0;
        return {
          ...row,
          itemId: it.id,
          name: it.name,
          unit: it.unit,
          secUnit: it.secUnit || '',
          convRate,
          price,
          discPct,
          discAmt,
          taxRate: Number(it.itemTaxRate) || 0,
          taxType: isSupplierSide ? it.purchaseTaxMode || 'without' : it.taxMode || 'without',
        };
      }),
    }));
    setOpenItemRowKey(null);
  };

  const handleSelectItemForRow = (rowKey: string, itemId: string) => {
    const it = biz.items.find((x) => x.id === itemId);
    if (!it) return;
    applyItemObjectToRow(rowKey, it);
  };

  const appendOrIncrementItemToDoc = (it: ItemRecord) => {
    const party = biz.parties.find((p) => p.id === doc.partyId);
    const partyDisc = Number(party?.partyDiscountPct) || 0;
    let convRate = it.convRate > 1 ? it.convRate : 0;
    if (!convRate && it.secUnit) {
      const conv = biz.conversions.find(
        (c) => c.fromUnit === it.unit && c.toUnit === it.secUnit
      );
      if (conv) convRate = conv.rate;
    }

    updateDoc((d) => {
      const existingIdx = d.lines.findIndex((r) => r.itemId === it.id);
      if (existingIdx >= 0) {
        return {
          ...d,
          lines: d.lines.map((row, idx) => {
            if (idx !== existingIdx) return row;
            const nextQty = (Number(row.qty) || 0) + 1;
            const gross = nextQty * (Number(row.price) || 0);
            const discAmt =
              row.discPct > 0
                ? Number(((gross * row.discPct) / 100).toFixed(2))
                : row.discAmt;
            return { ...row, qty: nextQty, discAmt };
          }),
        };
      }

      const price = isSupplierSide ? it.buyPrice : it.sellPrice;
      const discPct = partyDisc > 0 ? partyDisc : it.discType === 'pct' ? it.discVal : 0;
      const discAmt =
        discPct > 0
          ? Number(((price * discPct) / 100).toFixed(2))
          : it.discType === 'flat'
            ? it.discVal
            : 0;
      const populatedRow: EditorLine = {
        key: uid(),
        itemId: it.id,
        name: it.name,
        qty: 1,
        unit: it.unit,
        secUnit: it.secUnit || '',
        convRate,
        price,
        discPct,
        discAmt,
        taxRate: Number(it.itemTaxRate) || 0,
        taxType: isSupplierSide ? it.purchaseTaxMode || 'without' : it.taxMode || 'without',
      };

      const emptyIdx = d.lines.findIndex(
        (r) => !r.itemId && !r.name.trim() && (Number(r.price) || 0) === 0
      );
      if (emptyIdx >= 0) {
        return {
          ...d,
          lines: d.lines.map((r, idx) =>
            idx === emptyIdx ? { ...populatedRow, key: r.key } : r
          ),
        };
      }
      return { ...d, lines: [...d.lines, populatedRow] };
    });
  };

  const handleScanBarcodeToDoc = (rawCode: string) => {
    if (!canUseRetailCatalog) {
      setBarcodeScanMsg({
        text: 'General Product Sale is disabled for your user permissions.',
        ok: false,
      });
      return;
    }
    const trimmed = rawCode.trim();
    if (!trimmed) return;
    const q = trimmed.toLowerCase();
    const it =
      biz.items.find((x) => x.code.trim().toLowerCase() === q) ||
      biz.items.find((x) => x.name.trim().toLowerCase() === q);

    if (!it) {
      setBarcodeScanMsg({
        text: `Barcode "${trimmed}" not found`,
        ok: false,
        missingCode: trimmed,
      });
      return;
    }

    appendOrIncrementItemToDoc(it);
    setBarcodeScanInput('');
    setBarcodeScanMsg({ text: `Added: ${it.name}`, ok: true });
  };

  const updateLineField = (rowKey: string, patch: Partial<EditorLine>) => {
    updateDoc((d) => ({
      ...d,
      lines: d.lines.map((row) => {
        if (row.key !== rowKey) return row;
        const next = { ...row, ...patch };
        const gross = (Number(next.qty) || 0) * (Number(next.price) || 0);
        if ('discPct' in patch && !('discAmt' in patch)) {
          next.discAmt = Number(((gross * (Number(next.discPct) || 0)) / 100).toFixed(2));
        } else if ('discAmt' in patch && !('discPct' in patch)) {
          next.discPct = gross > 0 ? Number((((Number(next.discAmt) || 0) / gross) * 100).toFixed(2)) : 0;
        } else if (('qty' in patch || 'price' in patch) && next.discPct > 0) {
          next.discAmt = Number(((gross * next.discPct) / 100).toFixed(2));
        }
        return next;
      }),
    }));
  };

  const handleSaveConversion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!convModalRowKey || convForm.rate <= 0) return;
    onUpdateBiz((b) => ({
      ...b,
      conversions: [
        ...b.conversions,
        {
          id: uid(),
          fromUnit: convForm.fromUnit,
          toUnit: convForm.toUnit,
          rate: Number(convForm.rate),
        },
      ],
    }));
    updateLineField(convModalRowKey, {
      unit: convForm.fromUnit,
      secUnit: convForm.toUnit,
      convRate: Number(convForm.rate),
    });
    setConvModalRowKey(null);
  };

  const handleAttachmentFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const rec: AttachmentRecord = {
            id: uid(),
            name: file.name,
            type: file.type,
            dataUrl: reader.result,
          };
          updateDoc((d) => ({ ...d, attachments: [...d.attachments, rec] }));
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSaveNewBank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBankName.trim()) return;
    const bankName = newBankName.trim().toUpperCase();
    onUpdateBiz((b) => ({
      ...b,
      banks: [...b.banks, { id: uid(), name: bankName, balance: Number(newBankBal) || 0 }],
    }));
    updateDoc((d) => ({
      ...d,
      paymentSplits: d.paymentSplits.map((sp, i) =>
        i === 0 && sp.method === 'None' ? { ...sp, method: bankName } : sp
      ),
    }));
    setNewBankName('');
    setNewBankBal(0);
    setAddBankOpen(false);
  };

  const handleSaveDocument = (modeOverride?: 'save' | 'save_print' | 'save_new') => {
    setErrorMsg('');
    const action = modeOverride || saveAction;
    if (doc.payMode === 'credit' && !doc.partyId && !doc.partyQuery.trim()) {
      setErrorMsg('Credit bill ke liye Party select karna zaroori hai.');
      return;
    }

    if (isExpense && !doc.expenseCategory.trim()) {
      setErrorMsg('Please select an Expense Category.');
      return;
    }

    const cleanLines: InvoiceLine[] = doc.lines
      .filter((l) => l.name.trim())
      .map((l) => {
        const m = computeLineMetrics(l);
        return {
          itemId: l.itemId,
          name: l.name.trim(),
          qty: Number(l.qty) || 0,
          unit: l.unit || 'PCS',
          secQty: m.secQty ?? undefined,
          secUnit: l.secUnit || undefined,
          convRate: l.convRate || undefined,
          price: Number(l.price) || 0,
          discPct: Number(l.discPct) || 0,
          discAmt: Number(m.discAmt.toFixed(2)),
          taxRate: Number(l.taxRate) || 0,
          taxAmt: Number(m.taxAmt.toFixed(2)),
          taxType: l.taxType,
          total: Number(m.total.toFixed(2)),
        };
      });

    if (cleanLines.length === 0) {
      setErrorMsg('Kam az kam ek item add karein.');
      return;
    }

    const finalBusinessUnit: BusinessUnitTag = doc.travelBooking
      ? 'Travel Agency'
      : doc.businessUnit;
    if (
      allowedBusinessUnits &&
      allowedBusinessUnits.length > 0 &&
      !allowedBusinessUnits.includes(finalBusinessUnit)
    ) {
      setErrorMsg(
        `Business Unit "${finalBusinessUnit}" aapke account ke liye allow nahi hai.`
      );
      return;
    }
    if (!canUseRetailCatalog && !isExpense) {
      const usesRetailProduct = cleanLines.some((l) => {
        if (!l.itemId) return false;
        const matched = biz.items.find((it) => it.id === l.itemId);
        return Boolean(matched && matched.type !== 'service');
      });
      if (usesRetailProduct) {
        setErrorMsg(
          'General Product Sale aapke account ke liye band hai. Sirf allowed Business Unit ka kaam karen.'
        );
        return;
      }
    }

    if (
      doc.docKind === 'sale_invoice' ||
      doc.docKind === 'sale_order' ||
      doc.docKind === 'delivery_challan'
    ) {
      if (appSettings.general.blockNegativeStock) {
        for (const l of cleanLines) {
          const item = biz.items.find((i) => i.id === l.itemId || i.name === l.name);
          if (item && item.type === 'product' && l.qty > item.stock) {
            setErrorMsg(
              `Insufficient stock for "${item.name}". Available: ${item.stock} ${item.unit} (Settings -> Stock Protection).`
            );
            return;
          }
        }
      }
      if (appSettings.general.blockSaleBelowPurchase) {
        for (const l of cleanLines) {
          const item = biz.items.find((i) => i.id === l.itemId || i.name === l.name);
          if (item && item.buyPrice > 0 && l.price < item.buyPrice) {
            setErrorMsg(
              `Sale price for "${item.name}" (${l.price}) cannot be below purchase price (${item.buyPrice}) (Settings -> Price Protection).`
            );
            return;
          }
        }
      }
    }

    const fullPhone = doc.phoneBody.trim()
      ? `${doc.phonePrefix}${doc.phoneBody.trim()}`
      : '';
    const partyName =
      doc.partyQuery.trim() ||
      biz.parties.find((p) => p.id === doc.partyId)?.name ||
      (isExpense ? 'Cash Expense' : isPurchase ? 'Cash Purchase' : 'Cash Sale');
    const shouldPrint = action === 'save_print';
    const keepOpen = action === 'save_new';

    const fallbackFirm = getDefaultFirm(biz);
    const resolvedFirmId = doc.firmId || fallbackFirm.id;
    const resolvedFirmName =
      doc.firmName || firms.find((f) => f.id === resolvedFirmId)?.name || fallbackFirm.name;

    const selectedDeliveryCompany = (biz.deliveryCompanies || []).find(
      (c) => c.id === doc.deliveryCompanyId
    );
    const computedFees = calculateCompanyDeliveryFees({
      company: selectedDeliveryCompany,
      chargeType: doc.deliveryChargeType || '',
      weightKg: Number(doc.deliveryKg) || 0,
      packs: Number(doc.deliveryPacks) || 0,
      codAmount: summary.isCodDelivery
        ? Math.max(0, summary.grandTotal - summary.directPaidAmount)
        : 0,
      shippingFallback: Number(doc.shipping) || 0,
      isCod: summary.isCodDelivery,
    });

    const hasOtherTabs = tabs.length > 1;
    const keepEditorOpen = keepOpen || hasOtherTabs;

    const effectivePayMode: 'cash' | 'credit' =
      summary.directPaidAmount > 0.005
        ? 'cash'
        : summary.balanceAmount > 0.01 && (doc.partyId || doc.linkedAdjustments.length > 0)
          ? 'credit'
          : doc.payMode;

    const commonPayload = {
      businessUnit: doc.travelBooking ? ('Travel Agency' as BusinessUnitTag) : doc.businessUnit,
      date: doc.date,
      time: doc.time,
      dueDate: doc.dueDate || undefined,
      godown: doc.godown,
      firmId: resolvedFirmId,
      firmName: resolvedFirmName,
      partyId: doc.partyId,
      partyName,
      phone: fullPhone || undefined,
      billingName: doc.billingName.trim() || undefined,
      billingAddress: doc.billingAddress.trim() || undefined,
      payMode: effectivePayMode,
      lines: cleanLines,
      subtotal: Number(summary.subtotal.toFixed(2)),
      discount: Number(summary.totalDiscount.toFixed(2)),
      additionalDiscPct: Number(doc.additionalDiscPct) || 0,
      additionalDiscAmt: Number(doc.additionalDiscAmt) || 0,
      tax: Number(summary.totalTax.toFixed(2)),
      invoiceTaxRate: Number(doc.invoiceTaxRate) || 0,
      invoiceTaxAmt: Number(summary.invTaxAmt.toFixed(2)),
      serviceCharge: Number(summary.totalServiceCharge.toFixed(2)),
      shipping: Number(doc.shipping) || 0,
      packaging: Number(doc.packaging) || 0,
      adjustment: Number(doc.adjustment) || 0,
      extraCharges: doc.extraCharges.length > 0 ? doc.extraCharges : undefined,
      roundOffEnabled: doc.roundOffEnabled,
      roundOffAmt: Number(summary.roundOffAmt.toFixed(2)),
      loyaltyRedeemed:
        doc.docKind === 'sale_invoice' && summary.loyaltyRedeemed > 0
          ? Number(summary.loyaltyRedeemed.toFixed(2))
          : undefined,
      grandTotal: Number(summary.grandTotal.toFixed(2)),
      paidAmount: Number(summary.settledPaidAmount.toFixed(2)),
      transportName: doc.transportName.trim() || undefined,
      vehicleNumber: doc.vehicleNumber.trim() || undefined,
      deliveryDate: doc.deliveryDate || undefined,
      deliveryLocation: doc.deliveryLocation.trim() || undefined,
      deliveryCompanyId: doc.deliveryCompanyId || undefined,
      deliveryCompanyName: doc.deliveryCompanyName.trim() || undefined,
      deliveryPaymentMode: doc.deliveryPaymentMode || undefined,
      deliveryChargeType: doc.deliveryChargeType || undefined,
      deliveryWeightUnit: doc.deliveryWeightUnit || 'kg',
      deliveryKg: Number(doc.deliveryKg) || 0,
      deliveryPacks: Number(doc.deliveryPacks) || 0,
      deliveryServiceCharge: Number(computedFees.totalFee.toFixed(2)),
      deliveryBaseCharge: Number(computedFees.baseCharge.toFixed(2)),
      deliveryCodFee: Number(computedFees.codHandlingFee.toFixed(2)),
      deliverySalesTax: Number(computedFees.salesTaxAmt.toFixed(2)),
      deliveryIncomeTax: Number(computedFees.incomeTaxAmt.toFixed(2)),
      deliveryReturnCharge: Number(computedFees.returnCharge.toFixed(2)),
      deliveryPaidAmount: Number(doc.deliveryPaidAmount) || 0,
      deliveryCustomerReceived:
        doc.deliveryCompanyId || summary.isCodDelivery
          ? doc.deliveryStatus === 'delivered'
            ? Number(summary.grandTotal.toFixed(2))
            : doc.deliveryStatus === 'returned'
              ? 0
              : undefined
          : undefined,
      deliveryTrackingNo: doc.deliveryTrackingNo.trim() || undefined,
      deliveryStatus: doc.deliveryCompanyId || summary.isCodDelivery ? doc.deliveryStatus : undefined,
      paymentSplits: doc.paymentSplits.filter((s) => s.method !== 'None' && s.amount > 0),
      paymentTerms: doc.paymentTerms.trim() || undefined,
      attachments: doc.attachments.length > 0 ? doc.attachments : undefined,
      notes: doc.notes.trim() || undefined,
      travelBooking: doc.travelBooking,
      linkedAdjustments:
        doc.linkedAdjustments.length > 0 ? doc.linkedAdjustments : undefined,
    };

    if (doc.docKind === 'expense') {
      const expRec: ExpenseRecord = {
        id: doc.id || uid(),
        expNo: doc.docNo.trim() || nextDocNumber(biz, 'expense'),
        category: doc.expenseCategory.trim(),
        amount: Number(summary.grandTotal.toFixed(2)),
        note: doc.notes.trim() || cleanLines.map((l) => l.name).join(', '),
        status: computeDocumentPaymentStatus(
          summary.grandTotal,
          summary.settledPaidAmount,
          undefined,
          false
        ) as 'Paid' | 'Partial' | 'Unpaid',
        ...commonPayload,
      };
      onSaveExpenseRecord?.(expRec, shouldPrint, keepEditorOpen);
    } else if (doc.docKind === 'sale_invoice' || doc.docKind === 'purchase_bill') {
      const inv: InvoiceRecord = {
        id: doc.id || uid(),
        invNo: doc.docNo.trim() || nextDocNumber(biz, doc.docKind),
        manualInvNo: doc.manualInvNo.trim() || undefined,
        type: doc.docKind === 'purchase_bill' ? 'purchase' : 'sale',
        status: computeDocumentPaymentStatus(
          summary.grandTotal,
          summary.settledPaidAmount,
          undefined,
          false
        ) as 'Paid' | 'Partial' | 'Unpaid',
        ...commonPayload,
      };
      onSaveInvoiceRecord(inv, shouldPrint, keepEditorOpen);
    } else {
      const salesDoc: SalesDocumentRecord = {
        id: doc.id || uid(),
        docType: doc.docKind,
        docNo: doc.docNo.trim() || nextDocNumber(biz, doc.docKind),
        manualInvNo: doc.manualInvNo.trim() || undefined,
        status:
          doc.docKind === 'sale_return' || doc.docKind === 'purchase_return'
            ? (computeDocumentPaymentStatus(
                summary.grandTotal,
                summary.settledPaidAmount,
                undefined,
                false
              ) as 'Paid' | 'Partial' | 'Unpaid')
            : computeDocumentPaymentStatus(
                summary.grandTotal,
                summary.settledPaidAmount,
                undefined,
                meta.convertible
              ),
        ...commonPayload,
      };
      onSaveSalesDocRecord(salesDoc, shouldPrint, keepEditorOpen);
    }

    if (
      isPurchase &&
      doc.businessUnit === 'Restaurant' &&
      restConfig.autoTagPurchasedItemsToKitchen !== false
    ) {
      const boughtIds = new Set(cleanLines.map((l) => l.itemId).filter(Boolean));
      const targetKitchenLoc = doc.godown || restConfig.defaultPurchaseGodown || 'Kitchen Store';
      if (boughtIds.size > 0) {
        onUpdateBiz((b) => ({
          ...b,
          godowns: Array.from(
            new Set([...(b.godowns || ['Main Godown', 'Shop Counter']), targetKitchenLoc])
          ),
          items: b.items.map((it) =>
            boughtIds.has(it.id) && !it.location?.trim()
              ? { ...it, location: targetKitchenLoc }
              : it
          ),
        }));
      }
    }

    if (
      isPurchase &&
      doc.businessUnit === 'Pizza Shop' &&
      pizzaConfig.autoTagPurchasedItemsToKitchen !== false
    ) {
      const boughtIds = new Set(cleanLines.map((l) => l.itemId).filter(Boolean));
      const targetPizzaLoc = doc.godown || pizzaConfig.defaultPurchaseGodown || 'Pizza Kitchen';
      if (boughtIds.size > 0) {
        onUpdateBiz((b) => ({
          ...b,
          godowns: Array.from(
            new Set([...(b.godowns || ['Main Godown', 'Shop Counter']), targetPizzaLoc])
          ),
          items: b.items.map((it) =>
            boughtIds.has(it.id) && !it.location?.trim()
              ? { ...it, location: targetPizzaLoc }
              : it
          ),
        }));
      }
    }

    if (keepOpen) {
      const fresh = buildInitialDoc(
        biz,
        doc.docKind,
        1,
        null,
        null,
        doc.expenseCategory,
        doc.firmId || defaultFirmId,
        doc.businessUnit,
        doc.godown,
        allowedBusinessUnits
      );
      updateDoc(() => fresh);
    } else if (hasOtherTabs) {
      handleCloseTab(activeTab.tabId);
    }
  };

  const handleAddTab = (targetKind: SalesDocKind = doc.docKind) => {
    const newId = uid();
    const targetMeta = SALES_DOC_LABELS[targetKind];
    const kindCount = tabs.filter((t) => t.doc.docKind === targetKind).length;
    const newDoc = buildInitialDoc(
      biz,
      targetKind,
      kindCount,
      null,
      null,
      targetKind === 'expense' ? defaultExpenseCategory || doc.expenseCategory : undefined,
      doc.firmId || defaultFirmId,
      doc.businessUnit,
      doc.godown,
      allowedBusinessUnits
    );
    setTabs((prev) => [
      ...prev,
      { tabId: newId, label: `${targetMeta.singular} ${kindCount + 1}`, doc: newDoc },
    ]);
    setActiveTabId(newId);
    setNewTabMenuOpen(false);
  };

  const handleCloseTab = (tabId: string) => {
    if (tabs.length <= 1) {
      onClose();
      return;
    }
    const remaining = tabs.filter((t) => t.tabId !== tabId);
    setTabs(remaining);
    if (activeTabId === tabId) {
      setActiveTabId(remaining[remaining.length - 1].tabId);
    }
  };

  const evaluateCalc = () => {
    try {
      const cleaned = calcExpr.replace(/[^0-9+\-*/().]/g, '');
      if (!cleaned) return;
      const result = Function(`"use strict"; return (${cleaned})`)();
      setCalcExpr(String(result));
    } catch {
      setCalcExpr('Error');
    }
  };

  return (
    <div className="no-print fixed inset-0 z-40 bg-white flex flex-col overflow-hidden">
      {/* TOP MULTI-TAB BAR */}
      <div className="h-10 bg-slate-50 border-b border-slate-200 px-3 flex items-center justify-between shrink-0 relative z-40">
        <div className="flex items-center gap-1 h-full">
          <div className="flex items-center gap-1 overflow-x-auto h-full max-w-[calc(100vw-160px)]">
            {tabs.map((t) => {
              const isActive = t.tabId === activeTab.tabId;
              return (
                <div
                  key={t.tabId}
                  onClick={() => setActiveTabId(t.tabId)}
                  className={`h-full px-3.5 flex items-center gap-2 text-xs font-semibold cursor-pointer border-r border-slate-200 whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-slate-900 border-b-2 border-b-indigo-600'
                      : 'text-slate-500 hover:bg-slate-100'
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
          </div>

          <div ref={newTabMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setNewTabMenuOpen((v) => !v)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-700 hover:bg-slate-100 rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> New
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {newTabMenuOpen && (
              <div className="absolute left-0 top-full mt-1 w-60 bg-white border border-slate-200 rounded-xl shadow-2xl py-1.5 z-50 max-h-[80vh] overflow-y-auto text-xs">
                {(
                  [
                    {
                      kind: 'sale_invoice' as SalesDocKind,
                      label: 'Sale Invoice',
                      icon: <FileText className="w-3.5 h-3.5 text-indigo-600" />,
                    },
                    {
                      kind: 'purchase_bill' as SalesDocKind,
                      label: 'Purchase Invoice',
                      icon: <ShoppingCart className="w-3.5 h-3.5 text-amber-600" />,
                    },
                    {
                      kind: 'sale_order' as SalesDocKind,
                      label: 'Sale Order',
                      icon: <Receipt className="w-3.5 h-3.5 text-rose-500" />,
                    },
                    {
                      kind: 'purchase_order' as SalesDocKind,
                      label: 'Purchase Order',
                      icon: <ArrowRightCircle className="w-3.5 h-3.5 text-blue-600" />,
                    },
                    {
                      kind: 'sale_quotation' as SalesDocKind,
                      label: 'Quotation',
                      icon: <DollarSign className="w-3.5 h-3.5 text-amber-500" />,
                    },
                    {
                      kind: 'proforma_invoice' as SalesDocKind,
                      label: 'Proforma Invoice',
                      icon: <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" />,
                    },
                    {
                      kind: 'delivery_challan' as SalesDocKind,
                      label: 'Delivery Challan',
                      icon: <Truck className="w-3.5 h-3.5 text-emerald-600" />,
                    },
                    {
                      kind: 'sale_return' as SalesDocKind,
                      label: 'Sale Return / Cr. Note',
                      icon: <Undo2 className="w-3.5 h-3.5 text-sky-600" />,
                    },
                    {
                      kind: 'purchase_return' as SalesDocKind,
                      label: 'Purchase Return / Dr. Note',
                      icon: <Undo2 className="w-3.5 h-3.5 text-blue-600" />,
                    },
                    {
                      kind: 'job_work_out' as SalesDocKind,
                      label: 'Job Work Out',
                      icon: <Box className="w-3.5 h-3.5 text-orange-500" />,
                    },
                    {
                      kind: 'expense' as SalesDocKind,
                      label: 'Expense',
                      icon: <Wallet className="w-3.5 h-3.5 text-emerald-600" />,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => handleAddTab(item.kind)}
                    className={`w-full px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-indigo-50/70 transition-colors cursor-pointer ${
                      doc.docKind === item.kind ? 'bg-indigo-50/50 font-bold text-indigo-800' : 'text-slate-800 font-medium'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Close Editor"
          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* SUB-HEADER BAR */}
      <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
        <h2 className="text-base font-bold text-slate-900">
          {doc.id ? `Edit ${meta.singular}` : `New ${meta.singular}`}
        </h2>

        <div className="flex flex-wrap items-center gap-3">
          {/* Firm / Branch selector */}
          <div className="flex items-center gap-1.5 bg-indigo-50/80 border border-indigo-200 rounded-lg px-2.5 py-1">
            <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="text-[11px] font-bold text-indigo-700 hidden sm:inline">Firm:</span>
            <select
              value={doc.firmId}
              onChange={(e) => {
                const fId = e.target.value;
                const found = firms.find((f) => f.id === fId);
                updateDoc((d) => ({
                  ...d,
                  firmId: fId,
                  firmName: found?.name || '',
                }));
              }}
              title="Select Firm / Branch"
              className="text-xs font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer max-w-[190px]"
            >
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          {/* Business Unit Selector */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
            <span className="text-[11px] font-bold text-slate-600 hidden sm:inline">Business:</span>
            <select
              value={doc.businessUnit}
              onChange={(e) => {
                const nextBu = e.target.value as BusinessUnitTag;
                updateDoc((d) => {
                  const nextGodown =
                    nextBu === 'Restaurant' && isPurchase
                      ? restConfig.defaultPurchaseGodown || 'Kitchen Store'
                      : nextBu === 'Pizza Shop' && isPurchase
                        ? pizzaConfig.defaultPurchaseGodown || 'Pizza Kitchen'
                        : d.godown;
                  return {
                    ...d,
                    businessUnit: nextBu,
                    godown: nextGodown,
                  };
                });
              }}
              title="Select Business Unit for this document"
              className="text-xs font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer max-w-[140px]"
            >
              {permittedBusinessUnits.map((bu) => (
                <option key={bu} value={bu}>
                  {bu}
                </option>
              ))}
            </select>
          </div>

          {/* Removed Restaurant & Pizza Shop purchase buttons */}

          {/* Travel Button when Travel Agency mode is active & permitted */}
          {(appSettings.general.travelButton || doc.travelBooking) &&
            (permittedBusinessUnits.includes('Travel Agency') || doc.travelBooking) && (
              <button
                type="button"
                onClick={() => setTravelModalOpen(true)}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plane className="w-3.5 h-3.5" />
                <span>
                  {doc.travelBooking
                    ? `Travel: ${doc.travelBooking.serviceCategory} (${doc.travelBooking.paxList?.length || 0} PAX)`
                    : 'Travel Package & PAX'}
                </span>
              </button>
            )}

          {/* Godown selector */}
          <select
            value={doc.godown}
            onChange={(e) => updateDoc((d) => ({ ...d, godown: e.target.value }))}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 cursor-pointer"
          >
            {godowns.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          {/* Cash <-> Credit Toggle Switch */}
          <div className="flex items-center gap-2.5 text-xs font-semibold">
            <span className={doc.payMode === 'cash' ? 'text-slate-900' : 'text-slate-400'}>
              Cash {meta.short}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={doc.payMode === 'credit'}
              onClick={() =>
                updateDoc((d) => {
                  const nextMode = d.payMode === 'cash' ? 'credit' : 'cash';
                  return {
                    ...d,
                    payMode: nextMode,
                    paymentSplits:
                      nextMode === 'credit'
                        ? [{ id: uid(), method: 'None', amount: 0 }]
                        : d.paymentSplits,
                  };
                })
              }
              className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors cursor-pointer ${
                doc.payMode === 'credit' ? 'bg-indigo-600' : 'bg-slate-200'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  doc.payMode === 'credit' ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span className={doc.payMode === 'credit' ? 'text-indigo-700' : 'text-slate-500'}>
              Credit {meta.short}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setCalcOpen(true)}
            title="Calculator"
            className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <Calculator className="w-4 h-4" />
          </button>
          {!hideSettingsButton && (
            <button
              type="button"
              onClick={() => {
                if (onOpenSettings) onOpenSettings();
                else setSettingsOpen(true);
              }}
              title="Open Software Settings"
              className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* SCROLLABLE FULL INVOICE CANVAS */}
      <div className="flex-1 overflow-y-auto bg-white px-5 py-4 space-y-6">
        {errorMsg && (
          <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* SECTION 1: CUSTOMER INFORMATION + DOCUMENT DETAILS */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Left: Customer Information */}
          <div className="space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <User className="w-4 h-4 text-indigo-600" />
              <span>{isSupplierSide ? 'Supplier Information' : 'Customer Information'}</span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-800">
                  Party Name <span className="text-rose-500">*</span>
                </label>
                <select
                  value={doc.groupFilter}
                  onChange={(e) => updateDoc((d) => ({ ...d, groupFilter: e.target.value }))}
                  className="px-2.5 py-1 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
                >
                  <option value="">All Groups</option>
                  {(biz.partyGroups || []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 relative">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={doc.partyQuery}
                    onFocus={() => setPartyDropdownOpen(true)}
                    onBlur={() => setTimeout(() => setPartyDropdownOpen(false), 180)}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDoc((d) => ({
                        ...d,
                        partyQuery: val,
                        partyId: val ? d.partyId : '',
                      }));
                      setPartyDropdownOpen(true);
                    }}
                    placeholder="Search by name or phone"
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />

                  {partyDropdownOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 max-h-52 overflow-y-auto divide-y divide-slate-100">
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          const walkInLabel = isExpense
                            ? 'Cash Expense'
                            : isPurchase
                              ? 'Cash Purchase'
                              : 'Cash Sale';
                          updateDoc((d) => ({
                            ...d,
                            partyId: '',
                            partyQuery: walkInLabel,
                            billingName: walkInLabel,
                            loyaltyRedeemed: 0,
                            linkedAdjustments: [],
                          }));
                          setPartyDropdownOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-indigo-50 flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-semibold text-slate-800">
                          {isExpense
                            ? 'Walk-in / Cash Expense'
                            : isPurchase
                              ? 'Walk-in / Cash Purchase'
                              : 'Walk-in / Cash Sale'}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {isSupplierSide ? 'Cash Supplier' : 'Cash Customer'}
                        </span>
                      </button>
                      {filteredParties.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectParty(p.id);
                          }}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-indigo-50 flex items-center justify-between cursor-pointer"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{p.name}</div>
                            {p.phone && (
                              <div className="text-[11px] text-slate-500 font-mono-num">
                                {p.phone}
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] font-mono-num font-semibold text-emerald-700">
                            {formatCurrency(biz.currency, p.balance)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setPartyModalOpen(true)}
                  title="Add New Party"
                  className="w-9 h-9 border border-slate-200 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {invoiceLoyaltyInfo && (
                <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    Loyalty Active · Available:{' '}
                    <strong className="font-mono-num">
                      {formatCurrency(biz.currency, invoiceLoyaltyInfo.currentBalance)}
                    </strong>
                    {invoiceLoyaltyInfo.appliedRedeem > 0 && (
                      <span className="ml-1.5 text-indigo-700 font-bold">
                        (Using -{formatCurrency(biz.currency, invoiceLoyaltyInfo.appliedRedeem)})
                      </span>
                    )}
                  </span>
                  <span className="font-mono-num font-bold text-emerald-700">
                    {invoiceLoyaltyInfo.ruleEnabled
                      ? `Earned: +${formatCurrency(biz.currency, invoiceLoyaltyInfo.pointsOnInvoice)}`
                      : invoiceLoyaltyInfo.partyLoyaltyEnabled
                        ? 'Rule Off in Loyalty Settings'
                        : 'Purchase Use Only'}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1">
                <span>Phone Number</span>
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={doc.phonePrefix}
                  onChange={(e) => updateDoc((d) => ({ ...d, phonePrefix: e.target.value }))}
                  className="w-28 px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-num"
                >
                  <option value="+92">+92 Pakistan</option>
                  <option value="+971">+971 UAE</option>
                  <option value="+968">+968 Oman</option>
                  <option value="+966">+966 Saudi</option>
                  <option value="+44">+44 UK</option>
                  <option value="+1">+1 US</option>
                </select>
                <input
                  type="text"
                  value={doc.phoneBody}
                  onChange={(e) => updateDoc((d) => ({ ...d, phoneBody: e.target.value }))}
                  placeholder="Enter phone number"
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Billing Name
              </label>
              <input
                type="text"
                value={doc.billingName}
                onChange={(e) => updateDoc((d) => ({ ...d, billingName: e.target.value }))}
                placeholder="Enter billing name"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1">
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                <span>Billing Address</span>
              </label>
              <textarea
                rows={3}
                value={doc.billingAddress}
                onChange={(e) => updateDoc((d) => ({ ...d, billingAddress: e.target.value }))}
                placeholder="Enter billing address"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Right: Document Details */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>Document Details</span>
            </div>

            <div className="bg-[#f8f9ff] border border-indigo-100 rounded-xl p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  System Doc No. <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={doc.docNo}
                  onChange={(e) => updateDoc((d) => ({ ...d, docNo: e.target.value }))}
                  className="w-28 px-3 py-1.5 text-xs font-bold text-center border border-indigo-200 rounded-lg bg-white font-mono-num focus:outline-none focus:border-indigo-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">{meta.seqLabel}</p>
              </div>

              {showManualBillNo && (
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    MBN (Manual Bill No.)
                  </label>
                  <input
                    type="text"
                    value={doc.manualInvNo}
                    onChange={(e) => updateDoc((d) => ({ ...d, manualInvNo: e.target.value }))}
                    placeholder="e.g. 452"
                    className="w-36 px-3 py-1.5 text-xs font-semibold border border-indigo-200 rounded-lg bg-white font-mono-num focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    Document Date <span className="text-rose-500">*</span>
                  </span>
                </label>
                <input
                  type="date"
                  value={doc.date}
                  onChange={(e) => updateDoc((d) => ({ ...d, date: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-indigo-100 rounded-lg bg-white font-mono-num"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>Due Date</span>
                </label>
                <input
                  type="date"
                  value={doc.dueDate}
                  onChange={(e) => updateDoc((d) => ({ ...d, dueDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-indigo-100 rounded-lg bg-white font-mono-num"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Document Time</span>
                </label>
                <input
                  type="text"
                  value={doc.time}
                  onChange={(e) => updateDoc((d) => ({ ...d, time: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-indigo-100 rounded-lg bg-white font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Firm / Branch
                </label>
                <select
                  value={doc.firmId}
                  onChange={(e) => {
                    const fId = e.target.value;
                    const found = firms.find((f) => f.id === fId);
                    updateDoc((d) => ({
                      ...d,
                      firmId: fId,
                      firmName: found?.name || '',
                    }));
                  }}
                  className="w-full px-3 py-2 text-xs border border-indigo-100 rounded-lg bg-white text-slate-800"
                >
                  {firms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              {isExpense && (
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Expense Category <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={doc.expenseCategory}
                      onChange={(e) =>
                        updateDoc((d) => ({ ...d, expenseCategory: e.target.value }))
                      }
                      className="flex-1 px-3 py-2 text-xs border border-indigo-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">Select category</option>
                      {expenseCategoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setNewExpCatName('');
                        setAddExpCatOpen(true);
                      }}
                      title="Add Expense Category"
                      className="w-9 h-9 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* TRAVEL AGENCY WORKSPACE BANNER (when Travel Button is enabled in Settings) */}
        {(appSettings.general.travelButton || doc.travelBooking) && !isExpense && (
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
                <Plane className="w-4 h-4 text-emerald-700" />
                <span>Travel Agency Mode — Package, Hotel, Airline Ticket, Bus Ticket, Transport &amp; PAX</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(biz.travelPackages || []).length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const pkg = (biz.travelPackages || []).find((p) => p.id === e.target.value);
                      if (!pkg) return;
                      const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
                      const pkgCur = pkg.displayCurrency || biz.currency;
                      const roundInv = (v: number) =>
                        biz.currency === 'OMR' ? Number(v.toFixed(3)) : Number(v.toFixed(2));
                      const saleLines: EditorLine[] = [];

                      if (pkg.mode === 'by_bus') {
                        const legs = pkg.busLegs || [];
                        if (legs.length > 0) {
                          for (const leg of legs) {
                            const legSale = roundInv(
                              convertTravelCurrency(
                                Number(leg.salePrice) || 0,
                                leg.currency || pkgCur,
                                biz.currency,
                                rates
                              )
                            );
                            if (legSale > 0) {
                              const dt =
                                leg.travelDate || leg.returnDate
                                  ? ` (${leg.travelDate || ''}${leg.returnDate ? ` → ${leg.returnDate}` : ''})`
                                  : '';
                              saleLines.push({
                                key: uid(),
                                itemId: '',
                                name: `Bus Transport${leg.busCompanyName ? ` — ${leg.busCompanyName}` : ''}${leg.sector ? ` [${leg.sector}]` : ''}${dt}`,
                                qty: 1,
                                unit: 'SVC',
                                secUnit: '',
                                convRate: 0,
                                price: legSale,
                                discPct: 0,
                                discAmt: 0,
                                taxRate: 0,
                                taxType: 'without',
                              });
                            }
                          }
                        } else if (Number(pkg.busSalePrice) > 0) {
                          const sec = [pkg.busSectorFrom, pkg.busSectorTo].filter(Boolean).join(' → ');
                          saleLines.push({
                            key: uid(),
                            itemId: '',
                            name: `Bus Transport${pkg.busCompanyName ? ` — ${pkg.busCompanyName}` : ''}${sec ? ` (${sec})` : ''}`,
                            qty: 1,
                            unit: 'SVC',
                            secUnit: '',
                            convRate: 0,
                            price: roundInv(
                              convertTravelCurrency(
                                Number(pkg.busSalePrice) || 0,
                                pkgCur,
                                biz.currency,
                                rates
                              )
                            ),
                            discPct: 0,
                            discAmt: 0,
                            taxRate: 0,
                            taxType: 'without',
                          });
                        }
                      } else if (pkg.mode === 'by_air' && Number(pkg.ticketSalePrice) > 0) {
                        const s1 =
                          pkg.sector1 ||
                          [pkg.sector1From, pkg.sector1To].filter(Boolean).join(' → ');
                        const s2 =
                          pkg.sector2 ||
                          [pkg.sector2From, pkg.sector2To].filter(Boolean).join(' → ');
                        saleLines.push({
                          key: uid(),
                          itemId: '',
                          name: `Airline Ticket${pkg.airlineName ? ` — ${pkg.airlineName}` : ''}${pkg.pnrCode ? ` (PNR: ${pkg.pnrCode})` : ''}${s1 || s2 ? ` [${[s1, s2].filter(Boolean).join(' / ')}]` : ''}`,
                          qty: 1,
                          unit: 'TKT',
                          secUnit: '',
                          convRate: 0,
                          price: roundInv(
                            convertTravelCurrency(
                              Number(pkg.ticketSalePrice) || 0,
                              pkg.airlineCurrency || pkgCur,
                              biz.currency,
                              rates
                            )
                          ),
                          discPct: 0,
                          discAmt: 0,
                          taxRate: 0,
                          taxType: 'without',
                        });
                      }

                      if (pkg.applyVisaByUs && Number(pkg.visaSalePrice) > 0) {
                        saleLines.push({
                          key: uid(),
                          itemId: '',
                          name: `Visa Processing — ${pkg.visaType || 'Visa'}${pkg.visaCompanyName ? ` (${pkg.visaCompanyName})` : ''}`,
                          qty: 1,
                          unit: 'SVC',
                          secUnit: '',
                          convRate: 0,
                          price: roundInv(
                            convertTravelCurrency(
                              Number(pkg.visaSalePrice) || 0,
                              pkg.visaCurrency || pkgCur,
                              biz.currency,
                              rates
                            )
                          ),
                          discPct: 0,
                          discAmt: 0,
                          taxRate: 0,
                          taxType: 'without',
                        });
                      }

                      for (const h of pkg.hotels || []) {
                        const hCalc = computeHotelRowTotals(h);
                        if (hCalc.totalSale > 0) {
                          saleLines.push({
                            key: uid(),
                            itemId: '',
                            name: `Hotel — ${h.hotelName || 'Hotel'}${h.city ? ` (${h.city})` : ''} · ${h.roomType} · ${hCalc.rooms} Room(s) × ${hCalc.nights} Nights`,
                            qty: 1,
                            unit: 'STAY',
                            secUnit: '',
                            convRate: 0,
                            price: roundInv(
                              convertTravelCurrency(
                                hCalc.totalSale,
                                h.currency || pkgCur,
                                biz.currency,
                                rates
                              )
                            ),
                            discPct: 0,
                            discAmt: 0,
                            taxRate: 0,
                            taxType: 'without',
                          });
                        }
                      }

                      if (pkg.ziyaratType !== 'None' && Number(pkg.ziyaratSalePrice) > 0) {
                        saleLines.push({
                          key: uid(),
                          itemId: '',
                          name: `Other Service — ${pkg.ziyaratType === 'Both' ? 'Makkah & Madinah Ziyarat' : pkg.ziyaratType}`,
                          qty: 1,
                          unit: 'SVC',
                          secUnit: '',
                          convRate: 0,
                          price: roundInv(
                            convertTravelCurrency(
                              Number(pkg.ziyaratSalePrice) || 0,
                              pkg.ziyaratCurrency || pkgCur,
                              biz.currency,
                              rates
                            )
                          ),
                          discPct: 0,
                          discAmt: 0,
                          taxRate: 0,
                          taxType: 'without',
                        });
                      }

                      if (saleLines.length === 0 && Number(pkg.totalSalePrice) > 0) {
                        saleLines.push({
                          key: uid(),
                          itemId: '',
                          name: pkg.packageName,
                          qty: 1,
                          unit: 'PKG',
                          secUnit: '',
                          convRate: 0,
                          price: roundInv(
                            convertTravelCurrency(
                              Number(pkg.totalSalePrice) || 0,
                              pkgCur,
                              biz.currency,
                              rates
                            )
                          ),
                          discPct: 0,
                          discAmt: 0,
                          taxRate: 0,
                          taxType: 'without',
                        });
                      }

                      const firstH = pkg.hotels?.[0];
                      const s1 =
                        pkg.sector1 ||
                        [pkg.sector1From, pkg.sector1To].filter(Boolean).join(' → ');
                      const s2 =
                        pkg.sector2 ||
                        [pkg.sector2From, pkg.sector2To].filter(Boolean).join(' → ');
                      const busLegsMapped =
                        pkg.mode === 'by_bus' && pkg.busLegs && pkg.busLegs.length > 0
                          ? pkg.busLegs.map((l) => ({
                              id: l.id,
                              busCompanyName: l.busCompanyName,
                              sector: l.sector,
                              travelDate: l.travelDate,
                              returnDate: l.returnDate,
                              totalSeats: l.totalSeats,
                            }))
                          : undefined;
                      const busR = busLegsMapped
                        ? busLegsMapped.map((l) => l.sector).filter(Boolean).join(' / ')
                        : [pkg.busSectorFrom, pkg.busSectorTo].filter(Boolean).join(' → ');
                      const busOp = busLegsMapped
                        ? Array.from(
                            new Set(busLegsMapped.map((l) => l.busCompanyName).filter(Boolean))
                          ).join(', ')
                        : pkg.busCompanyName;

                      updateDoc((d) => ({
                        ...d,
                        lines: saleLines.length > 0 ? saleLines : d.lines,
                        travelBooking: {
                          serviceCategory: 'Travel Package',
                          packageId: pkg.id,
                          packageMode: pkg.mode,
                          packageName: pkg.packageName,
                          origin:
                            pkg.mode === 'by_bus'
                              ? busLegsMapped?.[0]?.sector || pkg.busSectorFrom
                              : s1 || pkg.sector1From,
                          destination:
                            pkg.mode === 'by_bus' ? pkg.busSectorTo : s2 || pkg.sector1To,
                          departureDate:
                            busLegsMapped?.[0]?.travelDate || pkg.travelDateFrom,
                          returnDate:
                            busLegsMapped?.[0]?.returnDate || pkg.travelDateTo,
                          visaStatus: pkg.visaStatus,
                          visaCompanyName: pkg.applyVisaByUs ? pkg.visaCompanyName : undefined,
                          visaInvoiceNo: pkg.applyVisaByUs ? pkg.visaInvoiceNo : undefined,
                          totalVisas: pkg.applyVisaByUs ? pkg.totalVisas : undefined,
                          visaType: pkg.visaType,
                          applyVisaByUs: pkg.applyVisaByUs,
                          hotelName: firstH?.hotelName || '',
                          hotelCity: firstH?.city || '',
                          roomType: firstH?.roomType || '',
                          checkInDate: firstH?.checkIn || '',
                          checkOutDate: firstH?.checkOut || '',
                          hotels: (pkg.hotels || []).map((h) => ({
                            id: h.id,
                            companyName: h.companyName,
                            hotelName: h.hotelName,
                            city: h.city,
                            roomType: h.roomType,
                            totalRooms: h.totalRooms,
                            checkIn: h.checkIn,
                            checkOut: h.checkOut,
                            totalNights: h.totalNights,
                          })),
                          ziyaratType: pkg.ziyaratType,
                          ziyaratCompanyName:
                            pkg.ziyaratType !== 'None' ? pkg.ziyaratCompanyName : undefined,
                          airlinePortalId: pkg.mode === 'by_air' ? pkg.airlinePortalId : undefined,
                          airlinePortalName: pkg.mode === 'by_air' ? pkg.airlinePortalName : undefined,
                          airlineName: pkg.mode === 'by_air' ? pkg.airlineName : '',
                          pnrCode: pkg.mode === 'by_air' ? pkg.pnrCode : '',
                          flightSector: pkg.mode === 'by_air' ? s1 : '',
                          sector2: pkg.mode === 'by_air' ? s2 : '',
                          adultCount: pkg.mode === 'by_air' ? pkg.adultCount : undefined,
                          childCount: pkg.mode === 'by_air' ? pkg.childCount : undefined,
                          infantCount: pkg.mode === 'by_air' ? pkg.infantCount : undefined,
                          totalPax: pkg.mode === 'by_air' ? pkg.totalPax : undefined,
                          busOperator: pkg.mode === 'by_bus' ? busOp : '',
                          busRoute: pkg.mode === 'by_bus' ? busR : '',
                          busLegs: busLegsMapped,
                          paxList: d.travelBooking?.paxList || [
                            {
                              id: uid(),
                              fullName: d.partyQuery || '',
                              paxType: 'Adult',
                              passportOrCnic: '',
                              pnr: pkg.pnrCode || '',
                            },
                          ],
                          notes: pkg.notes,
                        },
                      }));
                    }}
                    className="px-2.5 py-1.5 bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <option value="">Load Saved Package...</option>
                    {(biz.travelPackages || []).map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.packageName} ({pkg.mode === 'by_bus' ? 'By Bus' : 'By Air'}) —{' '}
                        {formatTravelMoney(pkg.displayCurrency || biz.currency, pkg.totalSalePrice)}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setTravelModalOpen(true)}
                  className="px-3.5 py-1.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Plane className="w-3.5 h-3.5" />
                  <span>{doc.travelBooking ? 'Edit Travel & PAX Details' : 'Add Travel / PAX Details'}</span>
                </button>
              </div>
            </div>
            {doc.travelBooking ? (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
                <div className="bg-white border border-emerald-200 rounded-lg px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Package / Visa</div>
                  <div className="font-semibold text-slate-900 truncate mt-0.5">
                    {doc.travelBooking.packageName || doc.travelBooking.serviceCategory}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {doc.travelBooking.origin || '-'} → {doc.travelBooking.destination || '-'}
                    {doc.travelBooking.visaType ? ` · ${doc.travelBooking.visaType}` : ''}
                  </div>
                </div>
                <div className="bg-white border border-emerald-200 rounded-lg px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Hotels &amp; Ziyarat</div>
                  <div className="font-semibold text-slate-900 truncate mt-0.5">
                    {doc.travelBooking.hotels && doc.travelBooking.hotels.length > 0
                      ? `${doc.travelBooking.hotels.length} Hotel(s): ${doc.travelBooking.hotels.map((h) => h.hotelName || h.city).join(', ')}`
                      : doc.travelBooking.hotelName || 'Not specified'}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono-num truncate">
                    {doc.travelBooking.ziyaratType && doc.travelBooking.ziyaratType !== 'None'
                      ? `Ziyarat: ${doc.travelBooking.ziyaratType}`
                      : doc.travelBooking.checkInDate
                        ? `${doc.travelBooking.checkInDate} → ${doc.travelBooking.checkOutDate || '-'}`
                        : doc.travelBooking.hotelCity || '-'}
                  </div>
                </div>
                <div className="bg-white border border-emerald-200 rounded-lg px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Airline / Bus / Transport</div>
                  <div className="font-semibold text-slate-900 truncate mt-0.5">
                    {doc.travelBooking.airlineName ||
                      doc.travelBooking.busOperator ||
                      doc.travelBooking.transportType ||
                      'Not specified'}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono-num truncate">
                    {doc.travelBooking.pnrCode
                      ? `PNR: ${doc.travelBooking.pnrCode}`
                      : doc.travelBooking.busRoute || doc.travelBooking.flightSector || '-'}
                  </div>
                </div>
                <div className="bg-white border border-emerald-200 rounded-lg px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">PAX Manifest</div>
                  <div className="font-bold text-emerald-700 font-mono-num mt-0.5">
                    {doc.travelBooking.totalPax || doc.travelBooking.paxList?.length || 0} Passenger(s)
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {(doc.travelBooking.paxList || [])
                      .map((p) => p.fullName)
                      .filter(Boolean)
                      .join(', ') || 'Add passengers'}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-emerald-800">
                Load a Saved Package or click &ldquo;Add Travel / PAX Details&rdquo; to attach Package, Hotel,
                Airline/Bus Ticket, and PAX details (Sale Prices only on invoice).
              </p>
            )}
          </div>
        )}

        {/* Removed Restaurant & Pizza Shop purchasing banners */}

        {/* SECTION 2: DOCUMENT ITEMS TABLE */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Box className="w-4 h-4 text-indigo-600" />
              <span>Document Items</span>
              {isPurchase && doc.businessUnit === 'Restaurant' && (
                <button
                  type="button"
                  onClick={() => setKitchenItemsOnlyFilter((v) => !v)}
                  className={`ml-2 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                    kitchenItemsOnlyFilter
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  {kitchenItemsOnlyFilter ? 'Showing Kitchen Items Only' : 'Prioritizing Kitchen Items'}
                </button>
              )}
              {isPurchase && doc.businessUnit === 'Pizza Shop' && (
                <button
                  type="button"
                  onClick={() => setPizzaItemsOnlyFilter((v) => !v)}
                  className={`ml-2 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                    pizzaItemsOnlyFilter
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100'
                  }`}
                >
                  {pizzaItemsOnlyFilter ? 'Showing Pizza Items Only' : 'Prioritizing Pizza Items'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {barcodeScanMsg && (
                <span
                  className={`text-[11px] font-semibold px-2 py-1 rounded inline-flex items-center gap-1.5 ${
                    barcodeScanMsg.ok
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  <span>{barcodeScanMsg.text}</span>
                  {barcodeScanMsg.missingCode && (
                    <button
                      type="button"
                      onClick={() =>
                        setQuickItemModal({
                          initialName: '',
                          initialCode: barcodeScanMsg.missingCode || '',
                        })
                      }
                      className="px-1.5 py-0.5 rounded bg-indigo-600 text-white hover:bg-indigo-700 text-[10px] font-bold cursor-pointer"
                    >
                      + Add New Item
                    </button>
                  )}
                </span>
              )}
              {canUseRetailCatalog && (
                <>
                  <button
                    type="button"
                    onClick={() => setCameraScannerOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                    title="Scan barcode using mobile/device camera"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Camera Scan</span>
                  </button>
                  <div className="relative">
                    <Barcode className="w-3.5 h-3.5 text-indigo-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={barcodeScanInput}
                      onChange={(e) => setBarcodeScanInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleScanBarcodeToDoc(barcodeScanInput);
                        }
                      }}
                      placeholder="Scan barcode & Enter..."
                      className="pl-8 pr-3 py-1.5 text-xs border border-indigo-200 rounded-lg bg-indigo-50/30 focus:bg-white focus:outline-none focus:border-indigo-500 w-44 sm:w-52 font-mono-num"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-visible">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px]">
                    <th className="py-2.5 px-2.5 text-center font-bold bg-indigo-50/70 w-10">
                      SR
                    </th>
                    <th className="py-2.5 px-2.5 text-left font-bold min-w-[180px]">ITEM</th>
                    <th className="py-2.5 px-2 text-left font-bold w-24">
                      <span className="inline-flex items-center gap-1">
                        PRIMARY QTY <Info className="w-3 h-3 text-slate-400" />
                      </span>
                    </th>
                    <th className="py-2.5 px-2 text-left font-bold w-32">UNIT</th>
                    <th className="py-2.5 px-2 text-left font-bold w-24">
                      <span className="inline-flex items-center gap-1">
                        SEC. QTY <Info className="w-3 h-3 text-slate-400" />
                      </span>
                    </th>
                    <th className="py-2.5 px-2 text-right font-bold w-28">PRICE/UNIT</th>
                    <th className="py-2.5 px-2 text-right font-bold w-20">DISC %</th>
                    <th className="py-2.5 px-2 text-right font-bold w-24">DISC AMT</th>
                    <th className="py-2.5 px-2 text-left font-bold w-24">TAX</th>
                    <th className="py-2.5 px-2 text-right font-bold w-24">TAX AMT</th>
                    <th className="py-2.5 px-2 text-left font-bold w-28">TAX TYPE</th>
                    <th className="py-2.5 px-2.5 text-right font-bold w-28">AMOUNT</th>
                    <th className="py-2.5 px-1.5 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {doc.lines.map((row, idx) => {
                    const m = computeLineMetrics(row);
                    const q = row.name.trim().toLowerCase();
                    const baseMatching = !canUseRetailCatalog
                      ? []
                      : biz.items.filter((it) => {
                          if (
                            doc.businessUnit === 'Restaurant' &&
                            kitchenItemsOnlyFilter &&
                            !kitchenItemIds.has(it.id)
                          ) {
                            return false;
                          }
                          if (
                            doc.businessUnit === 'Pizza Shop' &&
                            pizzaItemsOnlyFilter &&
                            !pizzaItemIds.has(it.id)
                          ) {
                            return false;
                          }
                          return (
                            !q ||
                            it.name.toLowerCase().includes(q) ||
                            it.code.toLowerCase().includes(q)
                          );
                        });
                    const matchingItems =
                      doc.businessUnit === 'Restaurant'
                        ? [...baseMatching].sort((a, b) => {
                            const ak = kitchenItemIds.has(a.id);
                            const bk = kitchenItemIds.has(b.id);
                            if (ak !== bk) return ak ? -1 : 1;
                            return 0;
                          })
                        : doc.businessUnit === 'Pizza Shop'
                          ? [...baseMatching].sort((a, b) => {
                              const ap = pizzaItemIds.has(a.id);
                              const bp = pizzaItemIds.has(b.id);
                              if (ap !== bp) return ap ? -1 : 1;
                              return 0;
                            })
                          : baseMatching;

                    return (
                      <tr key={row.key} className="align-top hover:bg-slate-50/40">
                        <td className="py-3 px-2.5 text-center font-mono-num text-slate-500">
                          {idx + 1}
                        </td>

                        {/* ITEM SEARCHABLE CELL */}
                        <td className="p-2 relative">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              ref={(el) => {
                                if (el) {
                                  itemInputRefs.current[row.key] = el;
                                } else {
                                  delete itemInputRefs.current[row.key];
                                }
                              }}
                              type="text"
                              value={row.name}
                              onFocus={() => {
                                setOpenItemRowKey(row.key);
                                syncItemDropdownPosition(row.key);
                              }}
                              onBlur={() =>
                                setTimeout(
                                  () =>
                                    setOpenItemRowKey((cur) => (cur === row.key ? null : cur)),
                                  180
                                )
                              }
                              onChange={(e) => {
                                updateLineField(row.key, {
                                  name: e.target.value,
                                  itemId: '',
                                });
                                setOpenItemRowKey(row.key);
                                syncItemDropdownPosition(row.key);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setOpenItemRowKey(null);
                                  return;
                                }
                                if (e.key === 'Enter' && q && canUseRetailCatalog) {
                                  const exactByCode = biz.items.find(
                                    (it) => it.code.trim().toLowerCase() === q
                                  );
                                  const target =
                                    exactByCode ||
                                    (matchingItems.length === 1 ? matchingItems[0] : null);
                                  if (target) {
                                    e.preventDefault();
                                    handleSelectItemForRow(row.key, target.id);
                                  }
                                }
                              }}
                              placeholder={
                                canUseRetailCatalog
                                  ? 'Search or enter item / scan code'
                                  : `Enter ${doc.businessUnit} service / description`
                              }
                              className="w-full pl-8 pr-2 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          {openItemRowKey === row.key &&
                            itemDropdownPos &&
                            (matchingItems.length > 0 || q.length > 0 || !canUseRetailCatalog) &&
                            typeof document !== 'undefined' &&
                            createPortal(
                              <div
                                ref={itemDropdownRef}
                                onMouseDown={(e) => e.preventDefault()}
                                style={{
                                  position: 'fixed',
                                  top: itemDropdownPos.top,
                                  bottom: itemDropdownPos.bottom,
                                  left: itemDropdownPos.left,
                                  width: itemDropdownPos.width,
                                  maxHeight: itemDropdownPos.maxHeight,
                                }}
                                className="z-[9999] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden"
                              >
                                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                                  {!canUseRetailCatalog ? (
                                    <div className="px-4 py-3 text-center text-xs text-amber-800 bg-amber-50">
                                      General Product Sale catalog is disabled for your user role.
                                      Enter <strong>{doc.businessUnit}</strong> items/services only.
                                    </div>
                                  ) : matchingItems.length === 0 ? (
                                    <div className="px-4 py-3 text-center text-xs text-slate-500">
                                      No items found matching{' '}
                                      <span className="font-semibold text-slate-700">
                                        {row.name.trim()}
                                      </span>
                                    </div>
                                  ) : (
                                    matchingItems.map((it) => {
                                      const isKitItem = kitchenItemIds.has(it.id);
                                      const isPzItem = pizzaItemIds.has(it.id);
                                      return (
                                        <button
                                          key={it.id}
                                          type="button"
                                          onMouseDown={(e) => {
                                            e.preventDefault();
                                            handleSelectItemForRow(row.key, it.id);
                                          }}
                                          className="w-full px-3 py-2.5 text-left text-xs hover:bg-indigo-50 flex items-center justify-between gap-2 cursor-pointer"
                                        >
                                          <div className="min-w-0">
                                            <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                              <span className="truncate">{it.name}</span>
                                              {isPzItem && (
                                                <span className="px-1.5 py-0.2 rounded bg-orange-50 text-orange-700 border border-orange-200 text-[9px] font-bold">
                                                  Pizza Kitchen
                                                </span>
                                              )}
                                              {isKitItem && !isPzItem && (
                                                <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
                                                  Kitchen
                                                </span>
                                              )}
                                            </div>
                                            <div className="text-[10px] text-slate-400">
                                              {it.type === 'service'
                                                ? 'Service'
                                                : `Stock: ${it.stock} ${it.unit}${it.location ? ` · ${it.location}` : ''}`}
                                            </div>
                                          </div>
                                          <span className="font-mono-num font-bold text-indigo-700 shrink-0">
                                            {formatCurrency(
                                              biz.currency,
                                              isSupplierSide ? it.buyPrice : it.sellPrice
                                            )}
                                          </span>
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                                {canUseRetailCatalog &&
                                  !biz.items.some(
                                    (it) => q && it.name.trim().toLowerCase() === q
                                  ) && (
                                    <button
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        setOpenItemRowKey(null);
                                        setQuickItemModal({
                                          rowKey: row.key,
                                          initialName: row.name.trim(),
                                          initialCode: '',
                                        });
                                      }}
                                      className="w-full px-3 py-2.5 text-center text-xs font-bold text-indigo-600 hover:bg-indigo-50 flex items-center justify-center gap-1.5 cursor-pointer bg-slate-50 border-t border-slate-200 shrink-0"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>
                                        Create New Item{' '}
                                        {row.name.trim() ? `"${row.name.trim()}"` : ''}
                                      </span>
                                    </button>
                                  )}
                              </div>,
                              document.body
                            )}
                        </td>

                        {/* PRIMARY QTY */}
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.qty}
                            onChange={(e) =>
                              updateLineField(row.key, { qty: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2 py-2 text-xs text-right border border-slate-200 rounded-lg font-mono-num bg-white"
                          />
                        </td>

                        {/* UNIT + ADD CONVERSION */}
                        <td className="p-2 space-y-1">
                          <select
                            value={row.unit}
                            onChange={(e) => {
                              const nextUnit = e.target.value;
                              const conv = biz.conversions.find(
                                (c) => c.fromUnit === nextUnit
                              );
                              updateLineField(row.key, {
                                unit: nextUnit,
                                secUnit: conv ? conv.toUnit : row.secUnit,
                                convRate: conv ? conv.rate : row.convRate,
                              });
                            }}
                            className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="">Select</option>
                            {unitOptions.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              setConvForm({
                                fromUnit: row.unit || 'BOX',
                                toUnit: row.secUnit || 'PCS',
                                rate: row.convRate > 0 ? row.convRate : 12,
                              });
                              setConvModalRowKey(row.key);
                            }}
                            className="w-full py-1 px-1.5 text-[11px] font-semibold border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Add Conversion
                          </button>
                        </td>

                        {/* SEC QTY */}
                        <td className="p-2">
                          <div className="px-2 py-2 text-xs text-center border border-slate-200 rounded-lg bg-slate-50 text-slate-400 font-mono-num">
                            {m.secQty !== null ? `${m.secQty} ${row.secUnit}` : 'N/A'}
                          </div>
                        </td>

                        {/* PRICE/UNIT */}
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.price || ''}
                            placeholder="0.00"
                            onChange={(e) =>
                              updateLineField(row.key, { price: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2 py-2 text-xs text-right border border-slate-200 rounded-lg font-mono-num bg-white"
                          />
                        </td>

                        {/* DISC % */}
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={row.discPct || ''}
                            placeholder="0"
                            onChange={(e) =>
                              updateLineField(row.key, { discPct: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2 py-2 text-xs text-right border border-slate-200 rounded-lg font-mono-num bg-white"
                          />
                        </td>

                        {/* DISC AMT */}
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.discAmt || ''}
                            placeholder="0.00"
                            onChange={(e) =>
                              updateLineField(row.key, { discAmt: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2 py-2 text-xs text-right border border-slate-200 rounded-lg font-mono-num bg-white"
                          />
                        </td>

                        {/* TAX DROPDOWN */}
                        <td className="p-2">
                          <select
                            value={row.taxRate}
                            onChange={(e) =>
                              updateLineField(row.key, { taxRate: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            <option value={0}>None</option>
                            <option value={5}>GST 5%</option>
                            <option value={12}>GST 12%</option>
                            <option value={17}>GST 17%</option>
                            <option value={18}>GST 18%</option>
                          </select>
                        </td>

                        {/* TAX AMT */}
                        <td className="p-2">
                          <input
                            type="text"
                            readOnly
                            value={m.taxAmt.toFixed(2)}
                            className="w-full px-2 py-2 text-xs text-right border border-slate-200 rounded-lg bg-slate-50 font-mono-num text-slate-600"
                          />
                        </td>

                        {/* TAX TYPE */}
                        <td className="p-2">
                          <select
                            value={row.taxType}
                            onChange={(e) =>
                              updateLineField(row.key, {
                                taxType: e.target.value as 'without' | 'with',
                              })
                            }
                            className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="without">Without Tax</option>
                            <option value="with">With Tax</option>
                          </select>
                        </td>

                        {/* AMOUNT */}
                        <td className="p-2">
                          <div className="px-2.5 py-2 text-xs text-right font-mono-num font-bold text-slate-800 border border-indigo-200 rounded-lg bg-[#f5f6ff]">
                            {m.total.toFixed(2)}
                          </div>
                        </td>

                        {/* DELETE ROW */}
                        <td className="py-3 px-1.5 text-center">
                          {doc.lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDoc((d) => ({
                                  ...d,
                                  lines: d.lines.filter((l) => l.key !== row.key),
                                }))
                              }
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Remove Row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* + ADD ROW BUTTON + RIGHT DOCUMENT SUMMARY CARD */}
          <div className="flex flex-col md:flex-row justify-between items-start gap-4">
            <button
              type="button"
              onClick={() =>
                updateDoc((d) => ({ ...d, lines: [...d.lines, createBlankLine('')] }))
              }
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>

            <div className="w-full md:w-80 bg-[#f8f9ff] border border-indigo-100 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-slate-900 pb-1">
                <Calculator className="w-3.5 h-3.5 text-indigo-600" />
                <span>Document Summary</span>
              </div>

              <div className="flex justify-between text-slate-700">
                <span>Total Items:</span>
                <span className="font-mono-num font-bold">{summary.totalItems}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Total Quantity:</span>
                <span className="font-mono-num font-bold">{summary.totalQty}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Total Discount:</span>
                <span className="font-mono-num font-bold">
                  {formatCurrency(biz.currency, summary.totalDiscount)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-slate-700">
                <span className="leading-tight">Additional Discount:</span>
                <div className="flex items-center gap-1.5">
                  <div className="relative w-14">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={doc.additionalDiscPct || ''}
                      placeholder="%"
                      onChange={(e) => {
                        const pct = Number(e.target.value) || 0;
                        const itemsSub = doc.lines.reduce(
                          (s, l) => s + computeLineMetrics(l).total,
                          0
                        );
                        updateDoc((d) => ({
                          ...d,
                          additionalDiscPct: pct,
                          additionalDiscAmt: Number(((itemsSub * pct) / 100).toFixed(2)),
                        }));
                      }}
                      className="w-full px-2 py-1 text-right text-xs border border-slate-200 rounded bg-white font-mono-num"
                    />
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={doc.additionalDiscAmt || ''}
                    placeholder="0.00"
                    onChange={(e) => {
                      const amt = Number(e.target.value) || 0;
                      const itemsSub = doc.lines.reduce(
                        (s, l) => s + computeLineMetrics(l).total,
                        0
                      );
                      updateDoc((d) => ({
                        ...d,
                        additionalDiscAmt: amt,
                        additionalDiscPct:
                          itemsSub > 0 ? Number(((amt / itemsSub) * 100).toFixed(2)) : 0,
                      }));
                    }}
                    className="w-20 px-2 py-1 text-right text-xs border border-slate-200 rounded bg-white font-mono-num"
                  />
                </div>
              </div>

              <div className="flex justify-between text-slate-700">
                <span>Total Tax:</span>
                <span className="font-mono-num font-bold">
                  {formatCurrency(biz.currency, summary.totalTax)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-slate-700">
                <div className="flex items-center gap-2">
                  <span>Tax:</span>
                  <select
                    value={doc.invoiceTaxRate}
                    onChange={(e) =>
                      updateDoc((d) => ({ ...d, invoiceTaxRate: Number(e.target.value) || 0 }))
                    }
                    className="px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                  >
                    <option value={0}>None</option>
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={17}>17%</option>
                    <option value={18}>18%</option>
                  </select>
                </div>
                <span className="font-mono-num font-bold">
                  {formatCurrency(biz.currency, summary.invTaxAmt)}
                </span>
              </div>

              <div className="flex justify-between text-slate-700">
                <span>Total Service Charge:</span>
                <span className="font-mono-num font-bold">
                  {formatCurrency(biz.currency, summary.totalServiceCharge)}
                </span>
              </div>

              <div className="flex justify-between pt-2 border-t border-indigo-100 text-sm font-bold">
                <span className="text-slate-900">Total Amount:</span>
                <span className="font-mono-num text-indigo-700">
                  {formatCurrency(biz.currency, summary.grandTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 3: ATTACHMENTS */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Attachments</h3>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              multiple
              className="hidden"
              onChange={(e) => handleAttachmentFiles(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Media
            </button>
          </div>

          {doc.attachments.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-xl py-8 text-center text-xs text-slate-400">
              No attachments yet
            </div>
          ) : (
            <div className="border border-dashed border-slate-200 rounded-xl p-3 flex flex-wrap gap-2.5">
              {doc.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                >
                  {att.type.startsWith('image/') ? (
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      className="w-7 h-7 rounded object-cover"
                    />
                  ) : (
                    <Paperclip className="w-4 h-4 text-slate-500" />
                  )}
                  <span className="max-w-[140px] truncate text-slate-700 font-medium">
                    {att.name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateDoc((d) => ({
                        ...d,
                        attachments: d.attachments.filter((a) => a.id !== att.id),
                      }))
                    }
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* SECTION 4: SALE DOCUMENT SUMMARY (3 COLUMNS) */}
        <div className="space-y-4 pt-3 border-t border-slate-200">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileText className="w-4 h-4 text-indigo-600" />
            <span>Sale Document Summary</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {/* Column 1: Delivery Information */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Truck className="w-3.5 h-3.5 text-indigo-600" />
                <span>Delivery Information</span>
              </div>

              {/* Delivery Company, Charge Basis (Service Charges / Per KG / Per Pack - No Rate Shown), Payment Mode & Tracking ID */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Delivery Company
                  </label>
                  <select
                    value={doc.deliveryCompanyId}
                    onChange={(e) => {
                      const chosenId = e.target.value;
                      const company = (biz.deliveryCompanies || []).find((c) => c.id === chosenId);
                      updateDoc((d) => ({
                        ...d,
                        deliveryCompanyId: chosenId,
                        deliveryCompanyName: company ? company.companyName : '',
                        transportName: company ? company.companyName : d.transportName,
                        deliveryChargeType:
                          chosenId && !d.deliveryChargeType ? 'service' : d.deliveryChargeType,
                        deliveryPaymentMode:
                          chosenId && !d.deliveryPaymentMode ? 'COD' : d.deliveryPaymentMode,
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Select Delivery Company (Optional)</option>
                    {(biz.deliveryCompanies || [])
                      .filter((c) => c.active !== false || c.id === doc.deliveryCompanyId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName}
                        </option>
                      ))}
                  </select>
                </div>

                {/* 3 Delivery Boxes: Service Charges, Per KG, Per Pack (Rates Hidden) */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Delivery Charge Type
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc((d) => ({
                          ...d,
                          deliveryChargeType:
                            d.deliveryChargeType === 'service' ? '' : 'service',
                        }))
                      }
                      className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        doc.deliveryChargeType === 'service'
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">Service Charges</div>
                      <div
                        className={`text-[10px] mt-1 ${
                          doc.deliveryChargeType === 'service'
                            ? 'text-indigo-100'
                            : 'text-slate-400'
                        }`}
                      >
                        {doc.deliveryChargeType === 'service' ? 'Selected' : 'Standard'}
                      </div>
                    </button>

                    <div
                      onClick={() =>
                        updateDoc((d) => ({ ...d, deliveryChargeType: 'per_kg' }))
                      }
                      className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                        doc.deliveryChargeType === 'per_kg'
                          ? 'bg-indigo-50 border-indigo-500 text-indigo-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold leading-tight">Weight</span>
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex rounded border border-slate-200 bg-white overflow-hidden text-[10px] font-semibold"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              updateDoc((d) => ({ ...d, deliveryWeightUnit: 'kg' }))
                            }
                            className={`px-1 py-0.5 cursor-pointer ${
                              doc.deliveryWeightUnit !== 'g'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            KG
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDoc((d) => ({ ...d, deliveryWeightUnit: 'g' }))
                            }
                            className={`px-1 py-0.5 cursor-pointer ${
                              doc.deliveryWeightUnit === 'g'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            g
                          </button>
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        step={doc.deliveryWeightUnit === 'g' ? '1' : '0.001'}
                        value={
                          doc.deliveryWeightUnit === 'g'
                            ? doc.deliveryKg > 0
                              ? Number((doc.deliveryKg * 1000).toFixed(0))
                              : ''
                            : doc.deliveryKg || ''
                        }
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const raw = Math.max(0, Number(e.target.value) || 0);
                          const kgVal =
                            doc.deliveryWeightUnit === 'g'
                              ? Number((raw / 1000).toFixed(4))
                              : raw;
                          updateDoc((d) => ({
                            ...d,
                            deliveryChargeType: 'per_kg',
                            deliveryKg: kgVal,
                          }));
                        }}
                        placeholder={doc.deliveryWeightUnit === 'g' ? 'e.g. 325' : 'e.g. 0.325'}
                        className="w-full mt-1 px-1.5 py-0.5 text-[11px] font-mono-num border border-slate-200 rounded bg-white text-slate-900 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div
                      onClick={() =>
                        updateDoc((d) => ({ ...d, deliveryChargeType: 'per_pack' }))
                      }
                      className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                        doc.deliveryChargeType === 'per_pack'
                          ? 'bg-indigo-50 border-indigo-500 text-indigo-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">Per Pack</div>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={doc.deliveryPacks || ''}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          updateDoc((d) => ({
                            ...d,
                            deliveryChargeType: 'per_pack',
                            deliveryPacks: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        placeholder="Packs"
                        className="w-full mt-1 px-1.5 py-0.5 text-[11px] font-mono-num border border-slate-200 rounded bg-white text-slate-900 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Live Courier Slab, COD Handling & Tax Deduction Preview */}
                {doc.deliveryCompanyId && (
                  <div className="px-2.5 py-2 rounded-lg bg-white border border-slate-200 text-[11px] space-y-1">
                    <div className="flex items-center justify-between text-slate-600">
                      <span className="font-semibold text-slate-700">
                        Courier Charges ({summary.deliveryFeeBreakdown.slabLabel}
                        {doc.deliveryChargeType === 'per_kg' && doc.deliveryKg > 0
                          ? ` · ${Number((doc.deliveryKg * 1000).toFixed(0))}g`
                          : ''}
                        )
                      </span>
                      <span className="font-mono-num font-bold text-rose-700">
                        {formatCurrency(
                          biz.currency,
                          doc.deliveryStatus === 'returned'
                            ? summary.deliveryFeeBreakdown.returnCharge
                            : summary.deliveryFeeBreakdown.totalFee
                        )}
                      </span>
                    </div>
                    {doc.deliveryStatus === 'returned' ? (
                      <div className="text-[10px] text-rose-600 font-mono-num">
                        Returned parcel: {formatCurrency(biz.currency, summary.deliveryFeeBreakdown.returnCharge)} deducted from courier settlement.
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-slate-500 font-mono-num">
                        <span>
                          Base: {formatCurrency(biz.currency, summary.deliveryFeeBreakdown.baseCharge)}
                        </span>
                        {summary.deliveryFeeBreakdown.codHandlingFee > 0 && (
                          <span>
                            COD Fee: {formatCurrency(biz.currency, summary.deliveryFeeBreakdown.codHandlingFee)}
                          </span>
                        )}
                        {summary.deliveryFeeBreakdown.totalTaxAmt > 0 && (
                          <span>
                            Tax ({summary.deliveryFeeBreakdown.salesTaxAmt}+{summary.deliveryFeeBreakdown.incomeTaxAmt}):{' '}
                            {formatCurrency(biz.currency, summary.deliveryFeeBreakdown.totalTaxAmt)}
                          </span>
                        )}
                        <span className="text-indigo-700 font-semibold">
                          Net Payout:{' '}
                          {formatCurrency(
                            biz.currency,
                            Math.max(
                              0,
                              summary.grandTotal -
                                summary.directPaidAmount -
                                summary.deliveryFeeBreakdown.totalFee
                            )
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Delivery Payment Mode
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                    {(['', 'Online', 'COD'] as const).map((mode) => (
                      <button
                        key={mode || 'none'}
                        type="button"
                        onClick={() =>
                          updateDoc((d) => {
                            const nextSplits =
                              mode === 'COD' &&
                              d.paymentSplits.every(
                                (s) => s.method === 'None' || (Number(s.amount) || 0) === 0
                              )
                                ? [{ id: d.paymentSplits[0]?.id || uid(), method: 'COD', amount: Number(summary.grandTotal.toFixed(2)) }]
                                : d.paymentSplits;
                            return {
                              ...d,
                              deliveryPaymentMode: mode,
                              paymentSplits: nextSplits,
                            };
                          })
                        }
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          doc.deliveryPaymentMode === mode
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {mode === '' ? 'None' : mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Tracking ID
                    </label>
                    <input
                      type="text"
                      value={doc.deliveryTrackingNo}
                      onChange={(e) =>
                        updateDoc((d) => ({ ...d, deliveryTrackingNo: e.target.value }))
                      }
                      placeholder="Tracking ID / CN no."
                      className="w-full px-2.5 py-1.5 text-xs font-mono-num border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Delivery Status
                    </label>
                    <select
                      value={doc.deliveryStatus}
                      onChange={(e) =>
                        updateDoc((d) => ({
                          ...d,
                          deliveryStatus: e.target.value as 'confirmed' | 'delivered' | 'returned',
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="confirmed">Confirmed (Dispatched)</option>
                      <option value="delivered">Delivered (Customer Paid)</option>
                      <option value="returned">Returned</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Transport Name
                </label>
                <input
                  type="text"
                  value={doc.transportName}
                  onChange={(e) => updateDoc((d) => ({ ...d, transportName: e.target.value }))}
                  placeholder="Enter transport name"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Vehicle Number
                </label>
                <input
                  type="text"
                  value={doc.vehicleNumber}
                  onChange={(e) => updateDoc((d) => ({ ...d, vehicleNumber: e.target.value }))}
                  placeholder="Enter vehicle number"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Delivery Date
                </label>
                <input
                  type="date"
                  value={doc.deliveryDate}
                  onChange={(e) => updateDoc((d) => ({ ...d, deliveryDate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Delivery Location
                </label>
                <input
                  type="text"
                  value={doc.deliveryLocation}
                  onChange={(e) => updateDoc((d) => ({ ...d, deliveryLocation: e.target.value }))}
                  placeholder="Enter delivery location"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Description/Notes
                </label>
                <textarea
                  rows={2}
                  value={doc.notes}
                  onChange={(e) => updateDoc((d) => ({ ...d, notes: e.target.value }))}
                  placeholder="Add any additional notes"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {/* Column 2: Payment Information */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                <span>Payment Information</span>
              </div>

              <div className="bg-[#f8f9ff] border border-indigo-100 rounded-xl p-4 space-y-3">
                <div className="space-y-2">
                  {doc.paymentSplits.map((sp, idx) => (
                    <div
                      key={sp.id}
                      className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center gap-2"
                    >
                      <select
                        value={sp.method}
                        onChange={(e) => {
                          const nextMethod = e.target.value;
                          updateDoc((d) => {
                            const otherSum = d.paymentSplits
                              .filter((row) => row.id !== sp.id && row.method !== 'None')
                              .reduce((s, row) => s + (Number(row.amount) || 0), 0);
                            const remaining = Math.max(
                              0,
                              Number(
                                (
                                  summary.grandTotal -
                                  otherSum -
                                  summary.linkedPaidTotal -
                                  summary.externalPaidTotal
                                ).toFixed(2)
                              )
                            );
                            return {
                              ...d,
                              deliveryPaymentMode:
                                nextMethod === 'COD' ? 'COD' : d.deliveryPaymentMode,
                              paymentSplits: d.paymentSplits.map((row) =>
                                row.id === sp.id
                                  ? {
                                      ...row,
                                      method: nextMethod,
                                      amount:
                                        nextMethod === 'None'
                                          ? 0
                                          : row.method === 'None' && (Number(row.amount) || 0) === 0
                                            ? remaining
                                            : row.amount,
                                    }
                                  : row
                              ),
                            };
                          });
                        }}
                        className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                      >
                        <option value="None">None</option>
                        <option value="Cash">Cash</option>
                        <option value="COD">COD</option>
                        {biz.banks.length > 0 && (
                          <optgroup label="Banks / Accounts">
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
                                  {wl.name} ({formatCurrency(biz.currency, wl.balance)})
                                </option>
                              );
                            })}
                          </optgroup>
                        )}
                      </select>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={sp.method === 'None'}
                        value={sp.amount || ''}
                        placeholder="Amount"
                        onChange={(e) =>
                          updateDoc((d) => ({
                            ...d,
                            paymentSplits: d.paymentSplits.map((row) =>
                              row.id === sp.id
                                ? { ...row, amount: Number(e.target.value) || 0 }
                                : row
                            ),
                          }))
                        }
                        className="w-28 px-2.5 py-1.5 text-xs text-right border border-slate-200 rounded-md font-mono-num disabled:bg-slate-50"
                      />

                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc((d) => ({
                              ...d,
                              paymentSplits: d.paymentSplits.filter((r) => r.id !== sp.id),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateDoc((d) => ({
                        ...d,
                        paymentSplits: [
                          ...d.paymentSplits,
                          { id: uid(), method: 'Cash', amount: 0 },
                        ],
                      }))
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-md hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Payment Type
                  </button>

                  <button
                    type="button"
                    onClick={() => setAddBankOpen(true)}
                    className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Add Bank
                  </button>

                  <span className="ml-auto px-2.5 py-1.5 text-xs font-bold font-mono-num bg-indigo-100/70 text-slate-900 rounded-md">
                    {isSupplierSide ? 'Paid:' : 'Received:'}{' '}
                    {formatCurrency(biz.currency, summary.paidAmount)}
                  </span>
                </div>

                {doc.linkedAdjustments.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
                      <span className="inline-flex items-center gap-1">
                        <Link2 className="w-3.5 h-3.5" />
                        Linked Payments / Bills ({doc.linkedAdjustments.length})
                      </span>
                      <span className="font-mono-num">
                        {formatCurrency(biz.currency, summary.linkedPaidTotal)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {doc.linkedAdjustments.map((lk) => (
                        <span
                          key={`${lk.targetSource}-${lk.targetId}`}
                          className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-semibold text-emerald-800 font-mono-num"
                        >
                          #{lk.refNo}: {formatCurrency(biz.currency, lk.amount)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Balance Amount
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={summary.balanceAmount.toFixed(2)}
                    className="w-full px-3 py-2 text-xs font-bold border border-indigo-200 rounded-lg bg-white font-mono-num text-slate-900"
                  />
                </div>

                {doc.showPaymentTerms ? (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-800">
                      Payment Terms
                    </label>
                    <input
                      type="text"
                      value={doc.paymentTerms}
                      onChange={(e) => updateDoc((d) => ({ ...d, paymentTerms: e.target.value }))}
                      placeholder="e.g. Net 15 days / Cash on delivery"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                    {appSettings.invoice.paymentTerms.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {appSettings.invoice.paymentTerms.map((pt) => (
                          <button
                            key={pt.id}
                            type="button"
                            onClick={() =>
                              updateDoc((d) => ({
                                ...d,
                                paymentTerms: pt.label,
                                dueDate: offsetDaysStr(pt.days),
                              }))
                            }
                            className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-[10px] font-semibold text-slate-700 cursor-pointer"
                          >
                            {pt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => updateDoc((d) => ({ ...d, showPaymentTerms: true }))}
                    className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Payment Terms
                  </button>
                )}
              </div>
            </div>

            {/* Column 3: Additional Charges & Total */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <DollarSign className="w-3.5 h-3.5 text-indigo-600" />
                <span>Additional Charges &amp; Total</span>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Shipping</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={doc.shipping || ''}
                    placeholder="0.00"
                    onChange={(e) =>
                      updateDoc((d) => ({ ...d, shipping: Number(e.target.value) || 0 }))
                    }
                    className="w-28 px-2.5 py-1.5 text-right border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Packaging</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={doc.packaging || ''}
                    placeholder="0.00"
                    onChange={(e) =>
                      updateDoc((d) => ({ ...d, packaging: Number(e.target.value) || 0 }))
                    }
                    className="w-28 px-2.5 py-1.5 text-right border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Adjustment</span>
                  <input
                    type="number"
                    step="0.01"
                    value={doc.adjustment || ''}
                    placeholder="0.00"
                    onChange={(e) =>
                      updateDoc((d) => ({ ...d, adjustment: Number(e.target.value) || 0 }))
                    }
                    className="w-28 px-2.5 py-1.5 text-right border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>

                {doc.extraCharges.map((chg) => (
                  <div key={chg.id} className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={chg.label}
                      placeholder="Charge label"
                      onChange={(e) =>
                        updateDoc((d) => ({
                          ...d,
                          extraCharges: d.extraCharges.map((c) =>
                            c.id === chg.id ? { ...c, label: e.target.value } : c
                          ),
                        }))
                      }
                      className="flex-1 px-2 py-1 text-xs border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={chg.amount || ''}
                      placeholder="0.00"
                      onChange={(e) =>
                        updateDoc((d) => ({
                          ...d,
                          extraCharges: d.extraCharges.map((c) =>
                            c.id === chg.id ? { ...c, amount: Number(e.target.value) || 0 } : c
                          ),
                        }))
                      }
                      className="w-24 px-2 py-1 text-right border border-slate-200 rounded-lg font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc((d) => ({
                          ...d,
                          extraCharges: d.extraCharges.filter((c) => c.id !== chg.id),
                        }))
                      }
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    updateDoc((d) => ({
                      ...d,
                      extraCharges: [
                        ...d.extraCharges,
                        { id: uid(), label: 'Service / Loading', amount: 0 },
                      ],
                    }))
                  }
                  className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Charge
                </button>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={doc.roundOffEnabled}
                      onChange={(e) =>
                        updateDoc((d) => ({ ...d, roundOffEnabled: e.target.checked }))
                      }
                      className="accent-indigo-600 rounded"
                    />
                    <span>Round Off</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={doc.roundOffEnabled ? summary.roundOffAmt.toFixed(2) : ''}
                    className="w-28 px-2.5 py-1.5 text-right border border-slate-200 rounded-lg bg-slate-50 font-mono-num"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 font-bold text-slate-800">
                  <span>Subtotal</span>
                  <span className="font-mono-num">
                    {formatCurrency(biz.currency, summary.subtotal)}
                  </span>
                </div>

                {invoiceLoyaltyInfo && (
                  <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 space-y-2 text-[11px] text-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-bold text-indigo-950">
                        Use Loyalty Points (Purchase Only · No Cash)
                      </span>
                      <span className="font-mono-num font-semibold text-indigo-700">
                        Avail: {formatCurrency(biz.currency, invoiceLoyaltyInfo.currentBalance)}
                      </span>
                    </div>
                    {invoiceLoyaltyInfo.currentBalance <= 0 ? (
                      <div className="text-slate-500">
                        No earned points available yet. Points earned on this invoice can be used on the next invoice.
                      </div>
                    ) : summary.preLoyaltyGrandTotal < invoiceLoyaltyInfo.minInvoiceForRedeem ? (
                      <div className="text-amber-700 font-medium">
                        Minimum invoice of{' '}
                        <span className="font-mono-num font-bold">
                          {formatCurrency(biz.currency, invoiceLoyaltyInfo.minInvoiceForRedeem)}
                        </span>{' '}
                        required to redeem points.
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[10px] text-slate-600">
                          Max allowed: {formatCurrency(biz.currency, invoiceLoyaltyInfo.maxRedeemAllowed)} (
                          {invoiceLoyaltyInfo.maxRedeemPct}% of bill)
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            max={invoiceLoyaltyInfo.maxRedeemAllowed}
                            step="0.01"
                            value={doc.loyaltyRedeemed || ''}
                            placeholder="0.00"
                            onChange={(e) => handleSetLoyaltyRedeem(Number(e.target.value) || 0)}
                            className="w-24 px-2 py-1 text-right bg-white border border-indigo-300 rounded-md font-mono-num font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleSetLoyaltyRedeem(invoiceLoyaltyInfo.maxRedeemAllowed)
                            }
                            disabled={invoiceLoyaltyInfo.maxRedeemAllowed <= 0}
                            className="px-2 py-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold rounded-md cursor-pointer"
                          >
                            Use Max
                          </button>
                          {(doc.loyaltyRedeemed || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => handleSetLoyaltyRedeem(0)}
                              className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold rounded-md cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {summary.loyaltyRedeemed > 0 && (
                      <div className="flex items-center justify-between pt-1 border-t border-indigo-200/70 font-bold text-indigo-800">
                        <span>Loyalty Deducted From Bill</span>
                        <span className="font-mono-num">
                          - {formatCurrency(biz.currency, summary.loyaltyRedeemed)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#f3f4ff] font-bold text-sm">
                  <span className="text-indigo-700">
                    {summary.loyaltyRedeemed > 0 ? 'Net Payable Total' : 'Total'}
                  </span>
                  <span className="font-mono-num text-slate-900">
                    {formatCurrency(biz.currency, summary.grandTotal)}
                  </span>
                </div>

                {invoiceLoyaltyInfo && (
                  <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 space-y-0.5 text-[11px] text-emerald-950">
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span>Loyalty Points Earned (This Invoice)</span>
                      <span className="font-mono-num text-emerald-700">
                        + {formatCurrency(biz.currency, invoiceLoyaltyInfo.pointsOnInvoice)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-emerald-800">
                      <span>
                        {invoiceLoyaltyInfo.ruleEnabled
                          ? `Rule: ${formatCurrency(biz.currency, invoiceLoyaltyInfo.earnAmount)} per ${formatCurrency(biz.currency, invoiceLoyaltyInfo.spendAmount)}`
                          : 'Enable global rule in Loyalty Program'}
                      </span>
                      <span className="font-mono-num font-semibold">
                        Bal After: {formatCurrency(biz.currency, invoiceLoyaltyInfo.projectedBalance)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* STICKY BOTTOM FOOTER */}
      <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 sm:px-4 py-2 bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" /> Back
        </button>

        <div className="flex flex-wrap items-center justify-end gap-2 flex-1 min-w-0">
          <select
            value={saveAction}
            onChange={(e) => {
              const val = e.target.value as 'save' | 'save_print' | 'save_new';
              setSaveAction(val);
            }}
            className="px-2.5 sm:px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 cursor-pointer min-w-0 max-w-full"
          >
            <option value="save">Select Operation (Save)</option>
            <option value="save_print">Save &amp; Print</option>
            <option value="save_new">Save &amp; New</option>
          </select>

          <button
            type="button"
            onClick={() => {
              const name = resolvedPartyNameForLink;
              const lower = name.toLowerCase();
              if (
                !doc.partyId &&
                (!name ||
                  lower === 'cash sale' ||
                  lower === 'cash purchase' ||
                  lower === 'cash expense')
              ) {
                setErrorMsg('Please select a Party first to link payments, advances, or bills.');
                return;
              }
              setErrorMsg('');
              setLinkModalOpen(true);
            }}
            className={`px-3 sm:px-4 py-2 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap ${
              doc.linkedAdjustments.length > 0
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'border-emerald-500 bg-white text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            <span>
              LINK PAYMENT
              {doc.linkedAdjustments.length > 0 ? ` (${doc.linkedAdjustments.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSaveDocument()}
            className="px-3.5 sm:px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap flex-1 sm:flex-initial"
          >
            <Save className="w-3.5 h-3.5" /> Save {meta.singular}
          </button>
        </div>
      </div>

      {/* ADD PARTY MODAL (INLINE FROM + BUTTON) */}
      {partyModalOpen && (
        <PartyFormModal
          biz={biz}
          editingParty={null}
          onClose={() => setPartyModalOpen(false)}
          onUpdateBiz={onUpdateBiz}
          onSaved={(newPartyId) => {
            setTimeout(() => handleSelectParty(newPartyId), 30);
          }}
        />
      )}

      {/* UNIT CONVERSION MODAL */}
      {convModalRowKey && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveConversion}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Unit Conversion</h3>
              <button
                type="button"
                onClick={() => setConvModalRowKey(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Primary Unit</label>
                  <select
                    value={convForm.fromUnit}
                    onChange={(e) => setConvForm((p) => ({ ...p, fromUnit: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {unitOptions.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Secondary Unit</label>
                  <select
                    value={convForm.toUnit}
                    onChange={(e) => setConvForm((p) => ({ ...p, toUnit: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {unitOptions.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  1 {convForm.fromUnit} equals how many {convForm.toUnit}?
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={convForm.rate}
                  onChange={(e) => setConvForm((p) => ({ ...p, rate: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConvModalRowKey(null)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Apply Conversion
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADD BANK MODAL */}
      {addBankOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveNewBank}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Bank Account</h3>
              <button
                type="button"
                onClick={() => setAddBankOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Bank / Account Name *</label>
                <input
                  type="text"
                  required
                  value={newBankName}
                  onChange={(e) => setNewBankName(e.target.value)}
                  placeholder="e.g. Meezan Bank / JazzCash"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Opening Balance</label>
                <input
                  type="number"
                  step="0.01"
                  value={newBankBal || ''}
                  placeholder="0.00"
                  onChange={(e) => setNewBankBal(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddBankOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Save Bank
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CALCULATOR MODAL */}
      {calcOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Calculator</h3>
              <button
                type="button"
                onClick={() => setCalcOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <input
                type="text"
                readOnly
                value={calcExpr || '0'}
                className="w-full px-3 py-2.5 text-right text-lg font-bold font-mono-num border border-slate-200 rounded-lg bg-slate-50"
              />
              <div className="grid grid-cols-4 gap-1.5">
                {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', 'C', '0', '.', '+'].map(
                  (key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        key === 'C'
                          ? setCalcExpr('')
                          : setCalcExpr((p) => (p === 'Error' ? key : p + key))
                      }
                      className="py-2.5 text-sm font-bold border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer"
                    >
                      {key}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={evaluateCalc}
                  className="col-span-4 py-2.5 text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg cursor-pointer"
                >
                  =
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INVOICE SETTINGS MODAL */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Document Settings</h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Add Godown / Location
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newGodownInput}
                    onChange={(e) => setNewGodownInput(e.target.value)}
                    placeholder="e.g. Warehouse B"
                    className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newGodownInput.trim()) return;
                      const g = newGodownInput.trim();
                      onUpdateBiz((b) => ({
                        ...b,
                        godowns: [...(b.godowns || ['Main Godown', 'Shop Counter']), g],
                      }));
                      updateDoc((d) => ({ ...d, godown: g }));
                      setNewGodownInput('');
                    }}
                    className="px-3 py-1.5 bg-indigo-600 text-white font-semibold rounded-lg cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              <label className="flex items-center justify-between font-semibold text-slate-700 cursor-pointer">
                <span>Enable Auto Round-Off</span>
                <input
                  type="checkbox"
                  checked={doc.roundOffEnabled}
                  onChange={(e) =>
                    updateDoc((d) => ({ ...d, roundOffEnabled: e.target.checked }))
                  }
                  className="accent-indigo-600"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* ADD EXPENSE CATEGORY MODAL */}
      {addExpCatOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cat = newExpCatName.trim();
              if (!cat) return;
              onUpdateBiz((b) => {
                const existing = new Set(b.expenseCategories || []);
                existing.add(cat);
                return { ...b, expenseCategories: Array.from(existing) };
              });
              updateDoc((d) => ({ ...d, expenseCategory: cat }));
              setNewExpCatName('');
              setAddExpCatOpen(false);
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Expense Category</h3>
              <button
                type="button"
                onClick={() => setAddExpCatOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs">
              <label className="block font-semibold text-slate-700 mb-1">
                Category Name *
              </label>
              <input
                autoFocus
                type="text"
                required
                value={newExpCatName}
                onChange={(e) => setNewExpCatName(e.target.value)}
                placeholder="e.g. Shop Rent, Electricity Bill"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddExpCatOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg cursor-pointer"
              >
                Save Category
              </button>
            </div>
          </form>
        </div>
      )}

      <TravelBookingModal
        open={travelModalOpen}
        initialBooking={doc.travelBooking}
        partyNameHint={doc.partyQuery}
        allowAddLinesToInvoice={true}
        onClose={() => setTravelModalOpen(false)}
        onSave={(booking, quickLines) => {
          updateDoc((d) => {
            const addedLines: EditorLine[] = (quickLines || []).map((ql) => ({
              key: uid(),
              itemId: '',
              name: ql.name,
              qty: ql.qty || 1,
              unit: 'PAX',
              secUnit: '',
              convRate: 0,
              price: ql.price || 0,
              discPct: 0,
              discAmt: 0,
              taxRate: 0,
              taxType: 'without',
            }));
            const existingNonEmpty = d.lines.filter((l) => l.name.trim() !== '');
            return {
              ...d,
              travelBooking: booking,
              lines:
                addedLines.length > 0
                  ? [...existingNonEmpty, ...addedLines]
                  : d.lines,
            };
          });
          setTravelModalOpen(false);
        }}
      />

      <RestaurantPurchasingModal
        open={restPurchaseModalOpen}
        biz={biz}
        currentIsRestaurant={doc.businessUnit === 'Restaurant'}
        currentGodown={doc.godown}
        currentPayMode={doc.payMode}
        currentPartyId={doc.partyId}
        onUpdateBiz={onUpdateBiz}
        onClose={() => setRestPurchaseModalOpen(false)}
        onApply={(res) => {
          setKitchenItemsOnlyFilter(res.filterKitchenItemsOnly);
          if (res.selectedPartyId && res.selectedPartyId !== doc.partyId) {
            handleSelectParty(res.selectedPartyId);
          }
          updateDoc((d) => {
            const addedLines: EditorLine[] = res.quickAddItems.map((qa) => ({
              key: uid(),
              itemId: qa.itemId,
              name: qa.name,
              qty: qa.qty,
              unit: qa.unit,
              secUnit: '',
              convRate: 0,
              price: qa.price,
              discPct: 0,
              discAmt: 0,
              taxRate: 0,
              taxType: 'without',
            }));
            const nonEmpty = d.lines.filter((l) => l.name.trim() !== '');
            const nextPayMode = res.payMode || d.payMode;
            return {
              ...d,
              businessUnit: res.enableRestaurantMode ? 'Restaurant' : 'Product Sale',
              godown: res.godown || d.godown,
              restaurantStation: res.enableRestaurantMode ? res.station : undefined,
              payMode: nextPayMode,
              paymentSplits:
                nextPayMode === 'credit'
                  ? [{ id: uid(), method: 'None', amount: 0 }]
                  : d.paymentSplits,
              lines: addedLines.length > 0 ? [...nonEmpty, ...addedLines] : d.lines,
            };
          });
          setRestPurchaseModalOpen(false);
        }}
      />

      <PizzaShopPurchasingModal
        open={pizzaPurchaseModalOpen}
        biz={biz}
        currentIsPizza={doc.businessUnit === 'Pizza Shop'}
        currentGodown={doc.godown}
        currentPayMode={doc.payMode}
        currentPartyId={doc.partyId}
        onUpdateBiz={onUpdateBiz}
        onClose={() => setPizzaPurchaseModalOpen(false)}
        onApply={(res) => {
          setPizzaItemsOnlyFilter(res.filterPizzaItemsOnly);
          if (res.selectedPartyId && res.selectedPartyId !== doc.partyId) {
            handleSelectParty(res.selectedPartyId);
          }
          updateDoc((d) => {
            const addedLines: EditorLine[] = res.quickAddItems.map((qa) => ({
              key: uid(),
              itemId: qa.itemId,
              name: qa.name,
              qty: qa.qty,
              unit: qa.unit,
              secUnit: '',
              convRate: 0,
              price: qa.price,
              discPct: 0,
              discAmt: 0,
              taxRate: 0,
              taxType: 'without',
            }));
            const nonEmpty = d.lines.filter((l) => l.name.trim() !== '');
            const nextPayMode = res.payMode || d.payMode;
            return {
              ...d,
              businessUnit: res.enablePizzaMode ? 'Pizza Shop' : 'Product Sale',
              godown: res.godown || d.godown,
              restaurantStation: undefined,
              payMode: nextPayMode,
              paymentSplits:
                nextPayMode === 'credit'
                  ? [{ id: uid(), method: 'None', amount: 0 }]
                  : d.paymentSplits,
              lines: addedLines.length > 0 ? [...nonEmpty, ...addedLines] : d.lines,
            };
          });
          setPizzaPurchaseModalOpen(false);
        }}
      />

      <LinkPaymentModal
        open={linkModalOpen}
        currency={biz.currency}
        partyName={resolvedPartyNameForLink}
        docTotal={summary.grandTotal}
        maxLinkable={maxLinkableAmount}
        candidates={linkableCandidates}
        initialLinks={doc.linkedAdjustments}
        onClose={() => setLinkModalOpen(false)}
        onApply={(nextLinks) => {
          updateDoc((d) => ({
            ...d,
            linkedAdjustments: nextLinks,
            payMode:
              nextLinks.length > 0 &&
              summary.enteredDirectPaidTotal === 0 &&
              d.payMode === 'cash'
                ? 'credit'
                : d.payMode,
          }));
          setLinkModalOpen(false);
        }}
      />

      <CameraBarcodeScannerModal
        open={cameraScannerOpen}
        title="Scan Barcode to Add Item"
        subtitle={`Scanning into ${meta.singular}`}
        onDetected={(code) => handleScanBarcodeToDoc(code)}
        onClose={() => setCameraScannerOpen(false)}
      />

      <QuickItemSetupModal
        open={Boolean(quickItemModal)}
        biz={biz}
        initialName={quickItemModal?.initialName || ''}
        initialCode={quickItemModal?.initialCode || ''}
        defaultFirmId={doc.firmId}
        defaultGodown={doc.godown}
        onUpdateBiz={onUpdateBiz}
        onNewProductUploaded={onNewProductUploaded}
        onSaved={(newItem) => {
          if (quickItemModal?.rowKey) {
            applyItemObjectToRow(quickItemModal.rowKey, newItem);
          } else {
            appendOrIncrementItemToDoc(newItem);
          }
          setBarcodeScanMsg({ text: `Created & Added: ${newItem.name}`, ok: true });
          setQuickItemModal(null);
        }}
        onClose={() => setQuickItemModal(null)}
      />
    </div>
  );
};
