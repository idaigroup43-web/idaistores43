import {
  AppDatabase,
  BusinessProfile,
  DeliveryCompanyPayment,
  DeliveryCompanyRecord,
  FirmRecord,
  InvoiceRecord,
  PaymentRecord,
} from '../types';
import { getCurrencyDecimals, getCurrencyForCountry } from './currencies';

export const DB_KEY = 'apna_account_pro_v1';

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function todayStr(): string {
  return new Date().toISOString().split('T')[0];
}

export function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function offsetDaysStr(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split('T')[0];
}

export function createBlankBusiness(
  name: string,
  country = 'Pakistan',
  details?: { phone?: string; email?: string }
): BusinessProfile {
  const defaultCurrency = getCurrencyForCountry(country);
  const cleanPhone = (details?.phone || '').trim();
  const cleanEmail = (details?.email || '').trim();
  return {
    id: uid(),
    name: name.trim().toUpperCase(),
    country,
    phone: cleanPhone,
    address: '',
    currency: defaultCurrency,
    taxRate: 0,
    units: [
      { id: uid(), name: 'PIECES', short: 'PCS' },
      { id: uid(), name: 'KILOGRAMS', short: 'KG' },
      { id: uid(), name: 'GRAMS', short: 'GM' },
      { id: uid(), name: 'LITRE', short: 'LTR' },
      { id: uid(), name: 'BOX', short: 'BOX' },
      { id: uid(), name: 'DOZEN', short: 'DZN' },
      { id: uid(), name: 'CARDS', short: 'CARD' },
    ],
    conversions: [
      { id: uid(), fromUnit: 'BOX', toUnit: 'PCS', rate: 12 },
      { id: uid(), fromUnit: 'DZN', toUnit: 'PCS', rate: 12 },
      { id: uid(), fromUnit: 'KG', toUnit: 'GM', rate: 1000 },
    ],
    categories: [],
    items: [],
    parties: [],
    loyaltySettings: {
      enabled: false,
      spendAmount: 1000,
      earnAmount: 10,
      minInvoiceForEarn: 1000,
      maxRedeemPct: 10,
      minInvoiceForRedeem: 1000,
    },
    loyaltyTransactions: [],
    invoices: [],
    salesDocs: [],
    payments: [],
    expenses: [],
    banks: [],
    onlineStore: {
      slug: name.trim().toLowerCase().replace(/[^a-z0-9]+/g, ''),
      storeName: name.trim().toUpperCase(),
      description: '',
      address: '',
      gstNumber: '',
      phone: cleanPhone,
      email: cleanEmail,
      logo: '',
      storeViews: 0,
      deliveryChargesEnabled: true,
      deliveryCharge: 0,
      freeDeliveryMinOrder: 0,
      allowPickupNoDelivery: true,
      deliveryNote: '',
      followerCount: 0,
    },
    onlineOrders: [],
    onlineFollowers: [],
    onlineStoreNotifications: [],
    deliveryCompanies: [],
    deliveryCompanyPayments: [],
    activePosShift: null,
    posShiftHistory: [],
    employees: [],
  };
}

export function createInitialDatabase(): AppDatabase {
  const cleanBiz = createBlankBusiness('MY BUSINESS', 'Pakistan');
  cleanBiz.id = 'b1';
  return {
    auth: { username: 'admin', password: '1234' },
    activeBizId: 'b1',
    businesses: [cleanBiz],
  };
}

function isUntouchedLegacyDemoSeed(parsed: AppDatabase): boolean {
  if (!parsed || !Array.isArray(parsed.businesses) || parsed.businesses.length !== 1) {
    return false;
  }
  const b = parsed.businesses[0];
  if (b.name !== 'IDAI STORES 43 PAK') return false;
  if ((b.syncedUsers || []).length > 0 || (b.customRoles || []).length > 0) return false;
  if ((b.payments || []).length > 0 || (b.salesDocs || []).length > 0) return false;
  if ((b.travelBookings || []).length > 0 || (b.travelVisaApplications || []).length > 0) {
    return false;
  }
  const invIds = b.invoices || [];
  if (invIds.length > 4 || !invIds.every((inv) => ['v1', 'v2', 'v3', 'v4'].includes(inv.id))) {
    return false;
  }
  const itemIds = b.items || [];
  if (
    itemIds.length > 7 ||
    !itemIds.every((it) => ['it1', 'it2', 'it3', 'it4', 'it5', 'it6', 'it7'].includes(it.id))
  ) {
    return false;
  }
  const bankIds = b.banks || [];
  if (bankIds.length > 4 || !bankIds.every((bk) => ['bk1', 'bk2', 'bk3', 'bk4'].includes(bk.id))) {
    return false;
  }
  return true;
}

function padInvDigits(num: number): string {
  return String(num).padStart(4, '0');
}

export function getNextFormattedInvoiceNo(
  biz: Pick<BusinessProfile, 'invoices'>,
  type: 'sale' | 'purchase',
  offset = 0
): string {
  const minBase = 1000;
  const nums = (biz.invoices || [])
    .filter((i) => i.type === type)
    .map((i) => {
      const m = String(i.invNo || '').match(/(\d+)\s*$/);
      return m ? Number(m[1]) : 0;
    })
    .filter((n) => Number.isFinite(n) && n > 0 && n < 10000000);
  const maxExisting = nums.length > 0 ? Math.max(...nums) : 0;
  const nextSeq = Math.max(minBase, maxExisting) + 1 + offset;
  return padInvDigits(nextSeq);
}

function normalizeBusinessInvoicesOnLoad(biz: BusinessProfile): {
  biz: BusinessProfile;
  changed: boolean;
} {
  const invoices = biz.invoices || [];
  let changed = false;

  const usedSaleNos = new Set<string>();
  const usedPurNos = new Set<string>();
  const idToNewNo = new Map<string, string>();
  const oldNoToNewNo = new Map<string, string>();

  // Reserve already pure-numeric numbers first so e.g. 2927 keeps 2927
  for (const inv of invoices) {
    const raw = String(inv.invNo || '').trim();
    const targetSet = inv.type === 'purchase' ? usedPurNos : usedSaleNos;
    if (/^\d+$/.test(raw)) {
      const normalized = padInvDigits(Number(raw));
      targetSet.add(normalized);
    }
  }

  const nextAvailable = (type: 'sale' | 'purchase'): string => {
    const used = type === 'purchase' ? usedPurNos : usedSaleNos;
    let maxNum = 1000;
    for (const no of used) {
      const n = Number(no);
      if (Number.isFinite(n)) maxNum = Math.max(maxNum, n);
    }
    for (const inv of invoices) {
      if (inv.type !== type) continue;
      const m = String(inv.invNo || '').match(/(\d+)\s*$/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > 0 && n < 10000000) maxNum = Math.max(maxNum, n);
      }
    }
    let candidateNum = maxNum + 1;
    let candidate = padInvDigits(candidateNum);
    while (used.has(candidate)) {
      candidateNum += 1;
      candidate = padInvDigits(candidateNum);
    }
    used.add(candidate);
    return candidate;
  };

  const normalizedInvoices = invoices.map((inv) => {
    const raw = String(inv.invNo || '').trim();
    const used = inv.type === 'purchase' ? usedPurNos : usedSaleNos;
    let nextNo = raw;

    if (/^\d+$/.test(raw)) {
      nextNo = padInvDigits(Number(raw));
    } else {
      const trailingMatch = raw.match(/(\d+)\s*$/);
      if (trailingMatch) {
        const candidate = padInvDigits(Number(trailingMatch[1]));
        if (!used.has(candidate)) {
          used.add(candidate);
          nextNo = candidate;
        } else {
          nextNo = nextAvailable(inv.type);
        }
      } else {
        nextNo = nextAvailable(inv.type);
      }
    }

    if (nextNo !== raw) {
      changed = true;
      idToNewNo.set(inv.id, nextNo);
      if (raw) oldNoToNewNo.set(`${inv.type}:${raw}`, nextNo);
      return { ...inv, invNo: nextNo };
    }
    return inv;
  });

  if (!changed) {
    return { biz, changed: false };
  }

  const mapLinkedNo = (linkedId?: string, linkedNo?: string, type: 'sale' | 'purchase' = 'sale') => {
    if (linkedId && idToNewNo.has(linkedId)) return idToNewNo.get(linkedId)!;
    if (linkedNo && oldNoToNewNo.has(`${type}:${linkedNo}`)) return oldNoToNewNo.get(`${type}:${linkedNo}`)!;
    return linkedNo;
  };

  return {
    changed: true,
    biz: {
      ...biz,
      invoices: normalizedInvoices,
      payments: (biz.payments || []).map((p) => ({
        ...p,
        linkedTxns: p.linkedTxns?.map((lt) => {
          if (lt.source !== 'invoice') return lt;
          const updatedRef = idToNewNo.get(lt.txnId);
          return updatedRef ? { ...lt, refNo: updatedRef } : lt;
        }),
      })),
      travelBookings: biz.travelBookings?.map((tb) => {
        const nextNo = mapLinkedNo(tb.linkedInvoiceId, tb.linkedInvNo, 'sale');
        return nextNo !== tb.linkedInvNo ? { ...tb, linkedInvNo: nextNo } : tb;
      }),
      restaurantOrders: biz.restaurantOrders?.map((ro) => {
        const nextNo = mapLinkedNo(ro.linkedInvoiceId, ro.linkedInvNo, 'sale');
        return nextNo !== ro.linkedInvNo ? { ...ro, linkedInvNo: nextNo } : ro;
      }),
      pizzaOrders: biz.pizzaOrders?.map((po) => {
        const nextNo = mapLinkedNo(po.linkedInvoiceId, po.linkedInvNo, 'sale');
        return nextNo !== po.linkedInvNo ? { ...po, linkedInvNo: nextNo } : po;
      }),
      pharmacySales: biz.pharmacySales?.map((ps) => {
        const nextNo = mapLinkedNo(ps.linkedInvoiceId, ps.linkedInvNo, 'sale');
        return nextNo !== ps.linkedInvNo ? { ...ps, linkedInvNo: nextNo } : ps;
      }),
      printingJobs: biz.printingJobs?.map((pj) => {
        const nextNo = mapLinkedNo(pj.linkedInvoiceId, pj.linkedInvNo, 'sale');
        return nextNo !== pj.linkedInvNo ? { ...pj, linkedInvNo: nextNo } : pj;
      }),
      onlineOrders: biz.onlineOrders?.map((oo) => {
        const nextNo = oo.convertedInvNo
          ? oldNoToNewNo.get(`sale:${oo.convertedInvNo}`) || oo.convertedInvNo
          : oo.convertedInvNo;
        return nextNo !== oo.convertedInvNo ? { ...oo, convertedInvNo: nextNo } : oo;
      }),
      recycleBin: biz.recycleBin?.map((rb) => {
        if (rb.entityType !== 'invoice') return rb;
        const payloadId = typeof rb.payload?.id === 'string' ? rb.payload.id : '';
        const invType = rb.payload?.type === 'purchase' ? 'purchase' : 'sale';
        const updatedRef =
          (payloadId && idToNewNo.get(payloadId)) ||
          oldNoToNewNo.get(`${invType}:${rb.refNo}`);
        return updatedRef
          ? {
              ...rb,
              refNo: updatedRef,
              payload: { ...rb.payload, invNo: updatedRef },
            }
          : rb;
      }),
    },
  };
}

export interface WorkspaceStorageScope {
  mode: 'owner' | 'customer' | 'demo';
  email?: string;
  uid?: string;
}

function safeScopeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'default';
}

export function getStorageKeyForScope(scope: WorkspaceStorageScope): string {
  if (scope.mode === 'owner') {
    return DB_KEY;
  }
  if (scope.mode === 'demo') {
    return `apna_account_demo_${safeScopeSlug(scope.uid || scope.email || 'trial')}`;
  }
  return `apna_account_cust_${safeScopeSlug(scope.email || scope.uid || 'customer')}`;
}

export function createFreshCustomerDatabase(
  businessName = 'MY BUSINESS',
  country = 'Pakistan',
  details?: { phone?: string; email?: string }
): AppDatabase {
  const blankBiz = createBlankBusiness(businessName.trim() || 'MY BUSINESS', country, details);
  blankBiz.id = 'b1';
  return {
    auth: { username: 'admin', password: '1234' },
    activeBizId: blankBiz.id,
    businesses: [blankBiz],
  };
}

export function clearDemoDatabase(uidOrEmail: string): void {
  const key = getStorageKeyForScope({ mode: 'demo', uid: uidOrEmail, email: uidOrEmail });
  localStorage.removeItem(key);
}

export function hasStoredWorkspaceForScope(scope: WorkspaceStorageScope): boolean {
  try {
    const storageKey = getStorageKeyForScope(scope);
    if (localStorage.getItem(storageKey)) return true;
    if (scope.mode === 'owner' && localStorage.getItem('paperbill_pro_react_v1')) return true;
    return false;
  } catch {
    return false;
  }
}

export function loadDatabaseForScope(
  scope: WorkspaceStorageScope,
  initialBusinessName?: string,
  details?: { phone?: string; email?: string }
): AppDatabase {
  const storageKey = getStorageKeyForScope(scope);
  const raw =
    localStorage.getItem(storageKey) ||
    (scope.mode === 'owner' ? localStorage.getItem('paperbill_pro_react_v1') : null);

  const createDefault = () => {
    if (scope.mode === 'customer' || scope.mode === 'demo') {
      return createFreshCustomerDatabase(
        initialBusinessName || 'MY BUSINESS',
        'Pakistan',
        details
      );
    }
    return createInitialDatabase();
  };

  if (!raw) {
    const initial = createDefault();
    localStorage.setItem(storageKey, JSON.stringify(initial));
    return initial;
  }

  try {
    const parsed = JSON.parse(raw) as AppDatabase;
    if (!parsed.businesses || !parsed.businesses.length || isUntouchedLegacyDemoSeed(parsed)) {
      const fallback = createDefault();
      localStorage.setItem(storageKey, JSON.stringify(fallback));
      return fallback;
    }
    let anyMigrated = false;
    const normalizedBusinesses = parsed.businesses.map((b) => {
      const res = normalizeBusinessInvoicesOnLoad(b);
      if (res.changed) anyMigrated = true;
      return res.biz;
    });
    const finalDb: AppDatabase = anyMigrated
      ? { ...parsed, businesses: normalizedBusinesses }
      : parsed;
    if (anyMigrated || !localStorage.getItem(storageKey)) {
      localStorage.setItem(storageKey, JSON.stringify(finalDb));
    }
    return finalDb;
  } catch {
    const fallback = createDefault();
    localStorage.setItem(storageKey, JSON.stringify(fallback));
    return fallback;
  }
}

export function saveDatabaseForScope(scope: WorkspaceStorageScope, db: AppDatabase): void {
  const storageKey = getStorageKeyForScope(scope);
  localStorage.setItem(storageKey, JSON.stringify(db));
}

export function loadDatabase(): AppDatabase {
  return loadDatabaseForScope({ mode: 'owner' });
}

export function saveDatabase(db: AppDatabase): void {
  saveDatabaseForScope({ mode: 'owner' }, db);
}

export function formatCurrency(currency: string, value: number): string {
  const dec = getCurrencyDecimals(currency);
  return `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  })}`;
}

export function exportTransactionsCSV(biz: BusinessProfile): void {
  const rows: string[] = ['Date,Reference,Type,Party,Mode,Amount'];
  for (const inv of biz.invoices) {
    const safeParty = inv.partyName.replace(/"/g, '""');
    rows.push(`"${inv.date}","${inv.invNo}","${inv.type}","${safeParty}","${inv.payMode}",${inv.grandTotal}`);
  }
  for (const exp of biz.expenses) {
    const safeCat = exp.category.replace(/"/g, '""');
    rows.push(`"${exp.date}","EXP","expense","${safeCat}","cash",${exp.amount}`);
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${biz.name.replace(/\s+/g, '_')}_Transactions_${todayStr()}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function getBizFirms(biz: BusinessProfile): FirmRecord[] {
  if (biz.firms && biz.firms.length > 0) {
    return biz.firms;
  }
  return [
    {
      id: 'firm-default',
      name: biz.name,
      phone: biz.phone,
      address: biz.address,
      taxNumber: biz.appSettings?.additional?.taxNumber || '',
      isDefault: true,
    },
  ];
}

export function getDefaultFirm(biz: BusinessProfile): FirmRecord {
  const firms = getBizFirms(biz);
  if (biz.activeFirmId) {
    const found = firms.find((f) => f.id === biz.activeFirmId);
    if (found) return found;
  }
  return firms.find((f) => f.isDefault) || firms[0];
}

export function matchesFirmFilter(
  record: { firmId?: string; firmName?: string },
  firmFilterId: string,
  firms: FirmRecord[]
): boolean {
  if (!firmFilterId || firmFilterId === 'all') return true;
  if (record.firmId) {
    return record.firmId === firmFilterId;
  }
  if (record.firmName) {
    const target = firms.find((f) => f.id === firmFilterId);
    if (target) {
      return record.firmName.trim().toLowerCase() === target.name.trim().toLowerCase();
    }
  }
  const primaryFirm = firms.find((f) => f.isDefault) || firms[0];
  return Boolean(primaryFirm && primaryFirm.id === firmFilterId);
}

export interface ComputedDeliveryInvoiceRow {
  inv: InvoiceRecord;
  companyId: string;
  companyName: string;
  deliveryCharges: number;
  baseDeliveryCharge: number;
  codHandlingFee: number;
  salesTaxAmt: number;
  incomeTaxAmt: number;
  slabLabel: string;
  invoiceAmount: number;
  billAmount: number;
  receivedFromCustomer: number;
  customerBalance: number;
  payableAmount: number;
  courierPaid: number;
  courierBalance: number;
  totalAmount: number;
  received: number;
  balance: number;
  status: 'confirmed' | 'delivered' | 'returned';
  isCod: boolean;
}

export interface DeliveryAccountReceiptRow {
  id: string;
  source: 'payment_in' | 'legacy';
  companyId: string;
  companyName: string;
  date: string;
  receiptNo: string;
  accountLabel: string;
  accountBreakdown: { account: string; amount: number }[];
  reference: string;
  note: string;
  amount: number;
  linkedCount: number;
  isCodHold?: boolean;
}

export interface CompanyDeliveryLedgerStats {
  invoices: ComputedDeliveryInvoiceRow[];
  receipts: DeliveryAccountReceiptRow[];
  invoiceCount: number;
  onlineCount: number;
  codCount: number;
  confirmedCount: number;
  confirmedAmount: number;
  deliveredCount: number;
  deliveredAmount: number;
  deliveredPayableAmount: number;
  returnedCount: number;
  returnedAmount: number;
  returnedFeeDeduction: number;
  totalServiceCharges: number;
  totalInvoiceAmount: number;
  totalBillAmount: number;
  totalCustomerReceived: number;
  totalCustomerBalance: number;
  totalPayableAmount: number;
  totalAmount: number;
  totalReceived: number;
  codHeldAmount: number;
  balance: number;
  accountTotals: Record<string, number>;
}

export function isInvoiceCod(inv: InvoiceRecord): boolean {
  return (
    inv.deliveryPaymentMode === 'COD' ||
    (inv.paymentSplits || []).some((sp) => (sp.method || '').toLowerCase() === 'cod')
  );
}

export interface DeliveryFeeBreakdown {
  baseCharge: number;
  codHandlingFee: number;
  salesTaxAmt: number;
  incomeTaxAmt: number;
  totalTaxAmt: number;
  totalFee: number;
  returnCharge: number;
  slabLabel: string;
}

export function calculateCompanyDeliveryFees(params: {
  company?: DeliveryCompanyRecord;
  chargeType?: 'service' | 'per_kg' | 'per_pack' | '';
  weightKg?: number;
  packs?: number;
  codAmount?: number;
  shippingFallback?: number;
  isCod?: boolean;
}): DeliveryFeeBreakdown {
  const {
    company,
    chargeType = '',
    weightKg = 0,
    packs = 0,
    codAmount = 0,
    shippingFallback = 0,
    isCod = false,
  } = params;

  let baseCharge = 0;
  let slabLabel = 'Standard';

  if (company) {
    if (chargeType === 'per_kg') {
      const w = Math.max(0, Number(weightKg) || 0);
      const r500 = Math.max(0, Number(company.rateUpTo500g) || 0);
      const r1kg = Math.max(0, Number(company.rate500gTo1kg) || 0);
      const rExtra = Math.max(
        0,
        Number(company.additionalWeightRate) || Number(company.perKgRate) || 0
      );
      const hasSlabs = r500 > 0 || r1kg > 0 || Number(company.additionalWeightRate) > 0;
      const legacyPerKg = Math.max(0, Number(company.perKgRate) || 0);

      if (w <= 0) {
        baseCharge = 0;
        slabLabel = '0 g';
      } else if (hasSlabs) {
        if (w <= 0.5) {
          baseCharge =
            r500 > 0
              ? r500
              : r1kg > 0
                ? Number((r1kg / 2).toFixed(2))
                : Number((w * legacyPerKg).toFixed(2));
          slabLabel = '0–500g';
        } else if (w <= 1.0) {
          baseCharge =
            r1kg > 0
              ? r1kg
              : r500 > 0
                ? Number((r500 * 2).toFixed(2))
                : Number((w * legacyPerKg).toFixed(2));
          slabLabel = '500g–1kg';
        } else {
          const base1kg = r1kg > 0 ? r1kg : r500 > 0 ? r500 * 2 : legacyPerKg || rExtra;
          const extraW = w - 1.0;
          const unit = company.additionalWeightUnit || 'per_500g';
          if (unit === 'per_500g') {
            const extraSlabs = Math.ceil(extraW / 0.5 - 1e-9);
            baseCharge = Number((base1kg + extraSlabs * rExtra).toFixed(2));
            slabLabel = `1kg + ${extraSlabs}×500g`;
          } else if (unit === 'per_kg') {
            const extraKgs = Math.ceil(extraW - 1e-9);
            baseCharge = Number((base1kg + extraKgs * rExtra).toFixed(2));
            slabLabel = `1kg + ${extraKgs}kg`;
          } else {
            baseCharge = Number((base1kg + extraW * rExtra).toFixed(2));
            slabLabel = `1kg + ${Number(extraW.toFixed(3))}kg`;
          }
        }
      } else {
        // Legacy perKgRate only: proportional exact weight (never clamp 0.325 to 1 KG)
        baseCharge = Number((w * legacyPerKg).toFixed(2));
        slabLabel = `${Number((w * 1000).toFixed(0))}g @ ${legacyPerKg}/kg`;
      }
    } else if (chargeType === 'per_pack') {
      const packCount = Math.max(0, Number(packs) || 0);
      baseCharge = Number(((Number(company.perBoxRate) || 0) * (packCount > 0 ? packCount : 1)).toFixed(2));
      slabLabel = `${packCount > 0 ? packCount : 1} pack(s)`;
    } else {
      baseCharge =
        Number(shippingFallback) > 0
          ? Number(shippingFallback)
          : Number(company.serviceRate) || 0;
      slabLabel = 'Service Rate';
    }
  }

  if (baseCharge <= 0 && Number(shippingFallback) > 0) {
    baseCharge = Number(shippingFallback);
  }

  const codBase = isCod ? Math.max(0, Number(codAmount) || 0) : 0;
  const codHandlingPct = Math.max(0, Number(company?.codHandlingPct) || 0);
  const salesTaxPct = Math.max(0, Number(company?.salesTaxPct) || 0);
  const incomeTaxPct = Math.max(0, Number(company?.incomeTaxPct) || 0);
  const taxBasis = company?.taxBasis || 'cod_amount';

  const codHandlingFee = isCod
    ? Number(((codBase * codHandlingPct) / 100).toFixed(2))
    : 0;

  let salesTaxAmt = 0;
  let incomeTaxAmt = 0;
  if (taxBasis === 'delivery_charges') {
    const feeBase = baseCharge + codHandlingFee;
    salesTaxAmt = Number(((feeBase * salesTaxPct) / 100).toFixed(2));
    incomeTaxAmt = Number(((feeBase * incomeTaxPct) / 100).toFixed(2));
  } else if (taxBasis === 'split_gst_fee_wht_cod') {
    const feeBase = baseCharge + codHandlingFee;
    salesTaxAmt = Number(((feeBase * salesTaxPct) / 100).toFixed(2));
    incomeTaxAmt = isCod ? Number(((codBase * incomeTaxPct) / 100).toFixed(2)) : 0;
  } else {
    // Default 'cod_amount': applies e.g. 2% Sales + 2% Income = 4% Total Tax on COD amount
    salesTaxAmt = isCod ? Number(((codBase * salesTaxPct) / 100).toFixed(2)) : 0;
    incomeTaxAmt = isCod ? Number(((codBase * incomeTaxPct) / 100).toFixed(2)) : 0;
  }

  const totalTaxAmt = Number((salesTaxAmt + incomeTaxAmt).toFixed(2));
  const totalFee = Number((baseCharge + codHandlingFee + totalTaxAmt).toFixed(2));

  const retMode = company?.returnChargeMode || 'base_delivery';
  let returnCharge = baseCharge;
  if (retMode === 'none') {
    returnCharge = 0;
  } else if (retMode === 'custom') {
    returnCharge = Math.max(0, Number(company?.returnFixedRate) || 0);
  } else if (retMode === 'full_delivery') {
    returnCharge = totalFee;
  }

  return {
    baseCharge: Number(baseCharge.toFixed(2)),
    codHandlingFee,
    salesTaxAmt,
    incomeTaxAmt,
    totalTaxAmt,
    totalFee,
    returnCharge: Number(returnCharge.toFixed(2)),
    slabLabel,
  };
}

export function computeInvoiceDeliveryAmounts(
  inv: InvoiceRecord,
  company?: DeliveryCompanyRecord
): {
  deliveryCharges: number;
  baseDeliveryCharge: number;
  codHandlingFee: number;
  salesTaxAmt: number;
  incomeTaxAmt: number;
  slabLabel: string;
  invoiceAmount: number;
  billAmount: number;
  receivedFromCustomer: number;
  customerBalance: number;
  payableAmount: number;
  courierPaid: number;
  courierBalance: number;
  totalAmount: number;
  received: number;
  balance: number;
  status: 'confirmed' | 'delivered' | 'returned';
  isCod: boolean;
} {
  const invoiceAmount = Number(inv.grandTotal) || 0;
  const shippingAmt = Number(inv.shipping) || 0;
  const billAmount = Math.max(0, invoiceAmount - shippingAmt);
  const status: 'confirmed' | 'delivered' | 'returned' = inv.deliveryStatus || 'confirmed';
  const isReturned = status === 'returned';
  const isCod = isInvoiceCod(inv);

  const directUpfrontPaid = isCod
    ? Math.max(
        0,
        (inv.paymentSplits || [])
          .filter((sp) => {
            const m = (sp.method || '').toLowerCase();
            return m !== 'none' && m !== 'cod';
          })
          .reduce((s, sp) => s + (Number(sp.amount) || 0), 0)
      )
    : Math.max(0, Number(inv.paidAmount || 0) || 0);

  const codCollectionTarget = Math.max(0, invoiceAmount - directUpfrontPaid);
  const liveBreakdown = calculateCompanyDeliveryFees({
    company,
    chargeType: inv.deliveryChargeType || '',
    weightKg: Number(inv.deliveryKg) || 0,
    packs: Number(inv.deliveryPacks) || 0,
    codAmount: codCollectionTarget,
    shippingFallback: shippingAmt,
    isCod,
  });

  let baseDeliveryCharge =
    inv.deliveryBaseCharge !== undefined
      ? Number(inv.deliveryBaseCharge) || 0
      : liveBreakdown.baseCharge;
  let codHandlingFee =
    inv.deliveryCodFee !== undefined
      ? Number(inv.deliveryCodFee) || 0
      : liveBreakdown.codHandlingFee;
  let salesTaxAmt =
    inv.deliverySalesTax !== undefined
      ? Number(inv.deliverySalesTax) || 0
      : liveBreakdown.salesTaxAmt;
  let incomeTaxAmt =
    inv.deliveryIncomeTax !== undefined
      ? Number(inv.deliveryIncomeTax) || 0
      : liveBreakdown.incomeTaxAmt;

  let deliveryCharges = Number(inv.deliveryServiceCharge ?? 0) || 0;
  if (deliveryCharges <= 0) {
    deliveryCharges = liveBreakdown.totalFee;
  }
  if (deliveryCharges <= 0) {
    deliveryCharges = shippingAmt;
  }
  if (baseDeliveryCharge <= 0 && deliveryCharges > 0) {
    baseDeliveryCharge = deliveryCharges;
  }

  if (isReturned) {
    // On returned parcels: customer pays 0, courier cuts return/delivery charge from our balance
    const retFee =
      inv.deliveryReturnCharge !== undefined
        ? Number(inv.deliveryReturnCharge) || 0
        : company
          ? liveBreakdown.returnCharge > 0 || company.returnChargeMode === 'none'
            ? liveBreakdown.returnCharge
            : baseDeliveryCharge
          : baseDeliveryCharge;
    const courierPaid = Number(inv.deliveryPaidAmount || 0) || 0;
    const payableAmount = retFee > 0 ? Number((-retFee).toFixed(2)) : 0;

    return {
      deliveryCharges: retFee,
      baseDeliveryCharge: retFee,
      codHandlingFee: 0,
      salesTaxAmt: 0,
      incomeTaxAmt: 0,
      slabLabel: liveBreakdown.slabLabel,
      invoiceAmount,
      billAmount,
      receivedFromCustomer: 0,
      customerBalance: 0,
      payableAmount,
      courierPaid,
      courierBalance: 0,
      totalAmount: payableAmount,
      received: courierPaid,
      balance: 0,
      status,
      isCod,
    };
  }

  const receivedFromCustomer =
    status === 'delivered'
      ? Math.min(
          invoiceAmount,
          inv.deliveryCustomerReceived !== undefined
            ? Number(inv.deliveryCustomerReceived) || 0
            : invoiceAmount
        )
      : Math.min(
          invoiceAmount,
          inv.deliveryCustomerReceived !== undefined
            ? Number(inv.deliveryCustomerReceived) || 0
            : directUpfrontPaid
        );

  const customerBalance = Math.max(0, invoiceAmount - receivedFromCustomer);
  // Payable Amount from Delivery Company = Invoice Amount - Direct Upfront Paid - Courier Charges (Base + COD Fee + Taxes)
  const payableAmount = Math.max(
    0,
    Number((invoiceAmount - directUpfrontPaid - deliveryCharges).toFixed(2))
  );

  const courierPaid = Number(inv.deliveryPaidAmount || 0) || 0;
  const courierBalance = Math.max(0, Number((payableAmount - courierPaid).toFixed(2)));

  return {
    deliveryCharges,
    baseDeliveryCharge,
    codHandlingFee,
    salesTaxAmt,
    incomeTaxAmt,
    slabLabel: liveBreakdown.slabLabel,
    invoiceAmount,
    billAmount,
    receivedFromCustomer,
    customerBalance,
    payableAmount,
    courierPaid,
    courierBalance,
    totalAmount: payableAmount,
    received: courierPaid,
    balance: courierBalance,
    status,
    isCod,
  };
}

export function computeDeliveryCompanyLedger(
  biz: BusinessProfile
): Record<string, CompanyDeliveryLedgerStats> {
  const companies = biz.deliveryCompanies || [];
  const allPayments = biz.deliveryCompanyPayments || [];
  const paymentInRecords = biz.payments || [];

  const map: Record<string, CompanyDeliveryLedgerStats> = {};
  const companyById: Record<string, DeliveryCompanyRecord> = {};
  const companyIdByLowerName: Record<string, string> = {};

  for (const c of companies) {
    companyById[c.id] = c;
    companyIdByLowerName[c.companyName.trim().toLowerCase()] = c.id;
    map[c.id] = {
      invoices: [],
      receipts: [],
      invoiceCount: 0,
      onlineCount: 0,
      codCount: 0,
      confirmedCount: 0,
      confirmedAmount: 0,
      deliveredCount: 0,
      deliveredAmount: 0,
      deliveredPayableAmount: 0,
      returnedCount: 0,
      returnedAmount: 0,
      returnedFeeDeduction: 0,
      totalServiceCharges: 0,
      totalInvoiceAmount: 0,
      totalBillAmount: 0,
      totalCustomerReceived: 0,
      totalCustomerBalance: 0,
      totalPayableAmount: 0,
      totalAmount: 0,
      totalReceived: 0,
      codHeldAmount: 0,
      balance: 0,
      accountTotals: {},
    };
  }

  for (const inv of biz.invoices) {
    if (inv.type !== 'sale' || inv.status === 'Cancelled') continue;
    const cid = inv.deliveryCompanyId;
    if (!cid || !map[cid]) continue;
    const company = companyById[cid];
    const calc = computeInvoiceDeliveryAmounts(inv, company);
    const entry = map[cid];
    entry.invoices.push({
      inv,
      companyId: cid,
      companyName: company.companyName,
      ...calc,
    });
    entry.invoiceCount += 1;
    if (inv.deliveryPaymentMode === 'Online') entry.onlineCount += 1;
    if (calc.isCod) entry.codCount += 1;

    if (calc.status === 'returned') {
      entry.returnedCount += 1;
      entry.returnedAmount += calc.invoiceAmount;
      entry.returnedFeeDeduction += calc.deliveryCharges;
      entry.totalServiceCharges += calc.deliveryCharges;
      // Returned parcel fee is deducted from courier payable balance
      entry.totalPayableAmount += calc.payableAmount;
      entry.totalAmount += calc.payableAmount;
    } else {
      if (calc.status === 'delivered') {
        entry.deliveredCount += 1;
        entry.deliveredAmount += calc.receivedFromCustomer;
        entry.deliveredPayableAmount += calc.payableAmount;
      } else {
        entry.confirmedCount += 1;
        entry.confirmedAmount += calc.payableAmount;
      }
      entry.totalServiceCharges += calc.deliveryCharges;
      entry.totalInvoiceAmount += calc.invoiceAmount;
      entry.totalBillAmount += calc.invoiceAmount;
      entry.totalCustomerReceived += calc.receivedFromCustomer;
      entry.totalCustomerBalance += calc.customerBalance;
      entry.totalPayableAmount += calc.payableAmount;
      entry.totalAmount += calc.payableAmount;
    }
    entry.totalReceived += calc.courierPaid;
  }

  // Payment In entries linked to a delivery company
  const addAccountTotals = (
    target: Record<string, number>,
    breakdown: { account: string; amount: number }[]
  ) => {
    for (const item of breakdown) {
      target[item.account] = (target[item.account] || 0) + item.amount;
    }
  };

  for (const pay of paymentInRecords as PaymentRecord[]) {
    if (pay.type !== 'Received') continue;
    const cid =
      pay.deliveryCompanyId ||
      (!pay.partyId && pay.partyName
        ? companyIdByLowerName[pay.partyName.trim().toLowerCase()]
        : undefined);
    if (!cid || !map[cid]) continue;

    const entry = map[cid];
    const linkedSum = (pay.linkedTxns || []).reduce((s, lt) => s + (Number(lt.amount) || 0), 0);
    const unlinkedAmt = Math.max(0, (Number(pay.amount) || 0) - linkedSum);
    entry.totalReceived += unlinkedAmt;

    const splits =
      pay.paymentSplits && pay.paymentSplits.length > 0
        ? pay.paymentSplits
        : [{ id: 'single', method: pay.payMode || 'Cash', amount: pay.amount }];
    const accountBreakdown = splits
      .filter((s) => (Number(s.amount) || 0) > 0)
      .map((s) => ({
        account: s.method || 'Cash',
        amount: Number(s.amount) || 0,
      }));
    const accountLabel = accountBreakdown.map((a) => a.account).join(' + ') || pay.payMode || 'Cash';
    addAccountTotals(entry.accountTotals, accountBreakdown);

    entry.receipts.push({
      id: pay.id,
      source: 'payment_in',
      companyId: cid,
      companyName: companyById[cid].companyName,
      date: pay.date,
      receiptNo: pay.receiptNo || '-',
      accountLabel,
      accountBreakdown,
      reference: pay.reference || '-',
      note: pay.note || '-',
      amount: Number(pay.amount) || 0,
      linkedCount: (pay.linkedTxns || []).length,
    });
  }

  // Legacy direct company payments & COD-held collection logs
  for (const p of allPayments as DeliveryCompanyPayment[]) {
    if (!map[p.companyId]) continue;
    const entry = map[p.companyId];
    const amt = Number(p.amount) || 0;
    const isCodHold = (p.payMode || '').trim().toUpperCase() === 'COD';
    const acc = isCodHold ? 'COD (Pending Remit)' : p.payMode || 'Cash';
    if (isCodHold) {
      entry.codHeldAmount += amt;
    } else {
      entry.totalReceived += amt;
    }
    addAccountTotals(entry.accountTotals, [{ account: acc, amount: amt }]);
    entry.receipts.push({
      id: p.id,
      source: 'legacy',
      companyId: p.companyId,
      companyName: p.companyName,
      date: p.date,
      receiptNo: '-',
      accountLabel: acc,
      accountBreakdown: [{ account: acc, amount: amt }],
      reference: p.reference || '-',
      note: p.note || (isCodHold ? 'Held in COD Account (Pending Payment In)' : '-'),
      amount: amt,
      linkedCount: 0,
      isCodHold,
    });
  }

  for (const cid of Object.keys(map)) {
    map[cid].invoices.sort((a, b) => b.inv.date.localeCompare(a.inv.date));
    map[cid].receipts.sort((a, b) => b.date.localeCompare(a.date));
    map[cid].balance = Number((map[cid].totalPayableAmount - map[cid].totalReceived).toFixed(2));
  }

  return map;
}

export interface CodLedgerEvent {
  id: string;
  date: string;
  kind: 'cod_collected' | 'cod_confirmed' | 'cod_returned_fee' | 'remitted_to_account';
  companyId: string;
  companyName: string;
  refNo: string;
  partyOrAccount: string;
  note: string;
  invoiceAmount: number;
  serviceCharge: number;
  amountIn: number;
  amountOut: number;
}

export interface CodCompanyBreakdownItem {
  companyId: string;
  companyName: string;
  invoiceCount: number;
  deliveredCount: number;
  confirmedCount: number;
  returnedCount: number;
  returnedFeeDeduction: number;
  totalInvoiceAmount: number;
  totalServiceCharges: number;
  totalCollectedFromCustomer: number;
  totalPayableAmount: number;
  deliveredPayableAmount: number;
  remittedToAccounts: number;
  netBalanceDue: number;
}

export function computeCodAccountSummary(biz: BusinessProfile): {
  codInvoices: ComputedDeliveryInvoiceRow[];
  companyBreakdown: CodCompanyBreakdownItem[];
  ledgerEvents: CodLedgerEvent[];
  receipts: DeliveryAccountReceiptRow[];
  totalInvoiceAmount: number;
  totalServiceCharges: number;
  totalCollectedFromCustomer: number;
  totalCustomerBalance: number;
  totalPayableAmount: number;
  deliveredPayableAmount: number;
  confirmedPayableAmount: number;
  totalRemitted: number;
  closingCodBalance: number;
  collectedNetBalance: number;
} {
  const companies = biz.deliveryCompanies || [];
  const companyMap = new Map<string, DeliveryCompanyRecord>();
  companies.forEach((c) => companyMap.set(c.id, c));

  const deliveryLedger = computeDeliveryCompanyLedger(biz);

  const codInvoices: ComputedDeliveryInvoiceRow[] = [];
  const breakdownMap = new Map<string, CodCompanyBreakdownItem>();

  const ensureCompanyBucket = (cid: string, cname: string) => {
    let b = breakdownMap.get(cid);
    if (!b) {
      b = {
        companyId: cid,
        companyName: cname,
        invoiceCount: 0,
        deliveredCount: 0,
        confirmedCount: 0,
        returnedCount: 0,
        returnedFeeDeduction: 0,
        totalInvoiceAmount: 0,
        totalServiceCharges: 0,
        totalCollectedFromCustomer: 0,
        totalPayableAmount: 0,
        deliveredPayableAmount: 0,
        remittedToAccounts: 0,
        netBalanceDue: 0,
      };
      breakdownMap.set(cid, b);
    }
    return b;
  };

  for (const inv of biz.invoices) {
    if (inv.type !== 'sale' || inv.status === 'Cancelled') continue;
    const isCod = isInvoiceCod(inv);
    if (!isCod && !inv.deliveryCompanyId) continue;
    if (!isCod) continue;

    const cid = inv.deliveryCompanyId || '__direct__';
    const company = inv.deliveryCompanyId ? companyMap.get(inv.deliveryCompanyId) : undefined;
    const cname =
      company?.companyName || inv.deliveryCompanyName || 'Direct / Unassigned COD';
    const calc = computeInvoiceDeliveryAmounts(inv, company);

    const row: ComputedDeliveryInvoiceRow = {
      inv,
      companyId: cid,
      companyName: cname,
      ...calc,
    };
    codInvoices.push(row);

    const bucket = ensureCompanyBucket(cid, cname);
    bucket.invoiceCount += 1;
    if (calc.status === 'returned') {
      bucket.returnedCount += 1;
      bucket.returnedFeeDeduction += calc.deliveryCharges;
      bucket.totalServiceCharges += calc.deliveryCharges;
      bucket.totalPayableAmount += calc.payableAmount;
      bucket.deliveredPayableAmount += calc.payableAmount;
    } else {
      if (calc.status === 'delivered') {
        bucket.deliveredCount += 1;
        bucket.deliveredPayableAmount += calc.payableAmount;
      } else {
        bucket.confirmedCount += 1;
      }
      bucket.totalInvoiceAmount += calc.invoiceAmount;
      bucket.totalServiceCharges += calc.deliveryCharges;
      bucket.totalCollectedFromCustomer += calc.receivedFromCustomer;
      bucket.totalPayableAmount += calc.payableAmount;
    }
  }

  const allReceipts: DeliveryAccountReceiptRow[] = [];
  for (const c of companies) {
    const stats = deliveryLedger[c.id];
    const settledReceipts = (stats?.receipts || []).filter((r) => !r.isCodHold);
    if (stats && (settledReceipts.length > 0 || breakdownMap.has(c.id))) {
      allReceipts.push(...settledReceipts);
      const bucket = ensureCompanyBucket(c.id, c.companyName);
      const remitted = settledReceipts.reduce((s, r) => s + r.amount, 0);
      bucket.remittedToAccounts = remitted;
    }
  }

  const ledgerEvents: CodLedgerEvent[] = [];
  for (const row of codInvoices) {
    if (row.status === 'returned') {
      if (row.deliveryCharges > 0) {
        ledgerEvents.push({
          id: `cod-ret-${row.inv.id}`,
          date: row.inv.date,
          kind: 'cod_returned_fee',
          companyId: row.companyId,
          companyName: row.companyName,
          refNo: `#${row.inv.invNo}`,
          partyOrAccount: row.inv.partyName,
          note: `Returned parcel delivery fee deducted (${row.inv.partyName})`,
          invoiceAmount: row.invoiceAmount,
          serviceCharge: row.deliveryCharges,
          amountIn: 0,
          amountOut: row.deliveryCharges,
        });
      }
      continue;
    }
    ledgerEvents.push({
      id: `cod-inv-${row.inv.id}`,
      date: row.inv.date,
      kind: row.status === 'delivered' ? 'cod_collected' : 'cod_confirmed',
      companyId: row.companyId,
      companyName: row.companyName,
      refNo: `#${row.inv.invNo}`,
      partyOrAccount: row.inv.partyName,
      note:
        row.status === 'delivered'
          ? `COD Delivered & Paid by ${row.inv.partyName} (Inv ${row.invoiceAmount.toFixed(2)} - Courier ${row.deliveryCharges.toFixed(2)})`
          : `COD Confirmed / In-Transit (${row.inv.partyName})`,
      invoiceAmount: row.invoiceAmount,
      serviceCharge: row.deliveryCharges,
      amountIn: row.payableAmount,
      amountOut: 0,
    });
  }

  for (const rcp of allReceipts) {
    ledgerEvents.push({
      id: `cod-rcp-${rcp.id}`,
      date: rcp.date,
      kind: 'remitted_to_account',
      companyId: rcp.companyId,
      companyName: rcp.companyName,
      refNo: rcp.receiptNo !== '-' ? `#${rcp.receiptNo}` : 'SETTLE',
      partyOrAccount: rcp.accountLabel,
      note: rcp.note !== '-' ? rcp.note : `Transferred to ${rcp.accountLabel}`,
      invoiceAmount: 0,
      serviceCharge: 0,
      amountIn: 0,
      amountOut: rcp.amount,
    });
  }

  let totalInvoiceAmount = 0;
  let totalServiceCharges = 0;
  let totalCollectedFromCustomer = 0;
  let totalCustomerBalance = 0;
  let totalPayableAmount = 0;
  let deliveredPayableAmount = 0;
  let confirmedPayableAmount = 0;

  for (const r of codInvoices) {
    if (r.status === 'returned') {
      totalServiceCharges += r.deliveryCharges;
      totalPayableAmount += r.payableAmount;
      deliveredPayableAmount += r.payableAmount;
      continue;
    }
    totalInvoiceAmount += r.invoiceAmount;
    totalServiceCharges += r.deliveryCharges;
    totalCollectedFromCustomer += r.receivedFromCustomer;
    totalCustomerBalance += r.customerBalance;
    totalPayableAmount += r.payableAmount;
    if (r.status === 'delivered') {
      deliveredPayableAmount += r.payableAmount;
    } else {
      confirmedPayableAmount += r.payableAmount;
    }
  }

  const totalRemitted = allReceipts.reduce((s, r) => s + r.amount, 0);
  const closingCodBalance = Number((totalPayableAmount - totalRemitted).toFixed(2));
  const collectedNetBalance = Number((deliveredPayableAmount - totalRemitted).toFixed(2));

  const companyBreakdown = Array.from(breakdownMap.values()).map((b) => ({
    ...b,
    netBalanceDue: Number((b.totalPayableAmount - b.remittedToAccounts).toFixed(2)),
  }));

  return {
    codInvoices: codInvoices.sort((a, b) => b.inv.date.localeCompare(a.inv.date)),
    companyBreakdown,
    ledgerEvents: ledgerEvents.sort((a, b) => a.date.localeCompare(b.date)),
    receipts: allReceipts.sort((a, b) => b.date.localeCompare(a.date)),
    totalInvoiceAmount,
    totalServiceCharges,
    totalCollectedFromCustomer,
    totalCustomerBalance,
    totalPayableAmount,
    deliveredPayableAmount,
    confirmedPayableAmount,
    totalRemitted,
    closingCodBalance,
    collectedNetBalance,
  };
}



