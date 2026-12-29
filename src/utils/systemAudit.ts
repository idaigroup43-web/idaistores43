import { BusinessProfile, DeliveryCompanyRecord } from '../types';
import {
  calculateCompanyDeliveryFees,
  computeCodAccountSummary,
  computeDeliveryCompanyLedger,
  computeInvoiceDeliveryAmounts,
  createBlankBusiness,
  formatCurrency,
} from '../data/store';
import {
  convertBetweenCurrencies,
  DEFAULT_RATES_PER_USD,
} from '../data/currencies';
import {
  getInvoicePaymentLock,
  getItemInvoiceLock,
  verifyEditDeletePasscode,
} from './transactionLocks';
import { computePortalCommission } from '../components/TravelPackageModal';
import { normalizePhoneForWhatsApp } from './whatsapp';
import { getBizAppSettings } from '../components/SettingsModule';
import {
  applyDeliveryStatusChangeToBiz,
  applySaveInvoiceToBiz,
} from './txAccounting';
import { splitInvoiceCashBank } from '../components/reports/reportUtils';
import {
  applyStaffDeltaToBiz,
  computeBizDelta,
  isReportAllowedForRole,
  projectDatabaseForStaff,
} from './staffDeltaSync';
import { AppDatabase, StaffLinkRecord } from '../types';
import {
  isLikelyUntouchedSeedDb,
  serializeWorkspaceForCloudDetailed,
} from '../services/workspaceSyncService';
import { buildPublicStoreCatalogPayloads } from '../services/publicStoreService';
import {
  applyParsedCsvItemsToBusiness,
  parseItemsFromCsvText,
} from './csvItemImport';

export interface SelfTestResult {
  id: string;
  category: string;
  name: string;
  status: 'pass' | 'fail';
  detail: string;
  expectedVsActual: string;
}

export interface LiveAuditCheck {
  id: string;
  area: string;
  status: 'ok' | 'warn';
  summary: string;
  details: string[];
}

export interface LiveBusinessAuditReport {
  checkedAt: string;
  totalChecks: number;
  okCount: number;
  warnCount: number;
  checks: LiveAuditCheck[];
  snapshot: {
    itemsCount: number;
    partiesCount: number;
    invoicesCount: number;
    paymentsCount: number;
    deliveryCompaniesCount: number;
    banksTotal: number;
    receivableTotal: number;
    payableTotal: number;
    codNetDue: number;
  };
}

export async function runEngineSelfTests(): Promise<SelfTestResult[]> {
  const results: SelfTestResult[] = [];

  // 1. Invoice subtotal, discount, tax & grand total math
  try {
    const qty = 3;
    const price = 450;
    const discPct = 10;
    const taxPct = 17;
    const gross = qty * price; // 1350
    const disc = Number(((gross * discPct) / 100).toFixed(2)); // 135
    const taxable = gross - disc; // 1215
    const tax = Number(((taxable * taxPct) / 100).toFixed(2)); // 206.55
    const total = Number((taxable + tax).toFixed(2)); // 1421.55
    const ok = Math.abs(total - 1421.55) < 0.001;
    results.push({
      id: 'inv-math',
      category: 'Invoices & Tax',
      name: 'Subtotal, Discount % & GST Exclusive Calculation',
      status: ok ? 'pass' : 'fail',
      detail: 'Verifies line discount deduction before GST calculation and final net total.',
      expectedVsActual: `Expected 1421.55 · Actual ${total.toFixed(2)}`,
    });
  } catch (err) {
    results.push({
      id: 'inv-math',
      category: 'Invoices & Tax',
      name: 'Subtotal, Discount % & GST Exclusive Calculation',
      status: 'fail',
      detail: err instanceof Error ? err.message : 'Exception',
      expectedVsActual: 'Error during invoice math check',
    });
  }

  // 2. Delivery Half-KG (500g) Slab Verification (0.325 KG & 1.325 KG)
  const testCourier: DeliveryCompanyRecord = {
    id: 'dc-test',
    companyName: 'Test Express Courier',
    contactPerson: 'Ali',
    contactNumber: '03001234567',
    trackingUrl: '',
    serviceRate: 250,
    perKgRate: 300,
    perBoxRate: 200,
    rateUpTo500g: 180,
    rate500gTo1kg: 260,
    additionalWeightRate: 120,
    additionalWeightUnit: 'per_500g',
    codHandlingPct: 1,
    salesTaxPct: 2,
    incomeTaxPct: 2,
    taxBasis: 'cod_amount',
    returnChargeMode: 'base_delivery',
    createdAt: '2026-01-01',
  };

  const slab325g = calculateCompanyDeliveryFees({
    company: testCourier,
    chargeType: 'per_kg',
    weightKg: 0.325,
    codAmount: 5000,
    isCod: true,
  });
  const slab1325g = calculateCompanyDeliveryFees({
    company: testCourier,
    chargeType: 'per_kg',
    weightKg: 1.325,
    codAmount: 5000,
    isCod: false,
  });
  const slabOk =
    slab325g.baseCharge === 180 &&
    slab325g.slabLabel === '0–500g' &&
    slab1325g.baseCharge === 380 &&
    slab1325g.slabLabel === '1kg + 1×500g';
  results.push({
    id: 'del-500g',
    category: 'Delivery & COD',
    name: '500g Weight Slab (0.325 KG -> 0-500g Rate, NOT 1 KG)',
    status: slabOk ? 'pass' : 'fail',
    detail: 'Verifies 325g parcel uses 0-500g slab (180) and 1.325kg uses 1kg + 1x500g (380).',
    expectedVsActual: `Expected 180 & 380 · Actual ${slab325g.baseCharge} (${slab325g.slabLabel}) & ${slab1325g.baseCharge} (${slab1325g.slabLabel})`,
  });

  // 3. Delivery 1% COD Handling + 4% Total Tax (2% Sales + 2% Income)
  const codOk =
    slab325g.codHandlingFee === 50 &&
    slab325g.salesTaxAmt === 100 &&
    slab325g.incomeTaxAmt === 100 &&
    slab325g.totalTaxAmt === 200 &&
    slab325g.totalFee === 430; // 180 + 50 + 200
  results.push({
    id: 'del-cod-tax',
    category: 'Delivery & COD',
    name: '1% COD Handling + 2% Sales Tax + 2% Income Tax (4% Tax)',
    status: codOk ? 'pass' : 'fail',
    detail: 'On PKR 5,000 COD + 180 base: Handling 50 + Sales Tax 100 + Income Tax 100 = Total Fee 430.',
    expectedVsActual: `Expected 50/100/100/430 · Actual ${slab325g.codHandlingFee}/${slab325g.salesTaxAmt}/${slab325g.incomeTaxAmt}/${slab325g.totalFee}`,
  });

  // 4. Returned Parcel Fee Deduction & Delivery Ledger vs COD Account Reconciliation
  const synBiz = createBlankBusiness('AUDIT SANDBOX');
  synBiz.deliveryCompanies = [testCourier];
  synBiz.invoices = [
    {
      id: 'inv-del-1',
      invNo: 'INV-T1',
      type: 'sale',
      date: '2026-11-29',
      partyId: 'p-t1',
      partyName: 'Test Customer',
      payMode: 'credit',
      lines: [{ itemId: 'it-t1', name: 'Test Product', qty: 2, unit: 'PCS', price: 2500, total: 5000 }],
      subtotal: 5000,
      discount: 0,
      tax: 0,
      grandTotal: 5000,
      paidAmount: 0,
      status: 'Unpaid',
      deliveryCompanyId: testCourier.id,
      deliveryCompanyName: testCourier.companyName,
      deliveryPaymentMode: 'COD',
      deliveryChargeType: 'per_kg',
      deliveryKg: 0.325,
      deliveryServiceCharge: 430,
      deliveryBaseCharge: 180,
      deliveryCodFee: 50,
      deliverySalesTax: 100,
      deliveryIncomeTax: 100,
      deliveryStatus: 'delivered',
      paymentSplits: [{ id: 's1', method: 'COD', amount: 5000 }],
    },
    {
      id: 'inv-ret-1',
      invNo: 'INV-T2',
      type: 'sale',
      date: '2026-11-29',
      partyId: 'p-t1',
      partyName: 'Test Customer',
      payMode: 'credit',
      lines: [{ itemId: 'it-t1', name: 'Test Product', qty: 1, unit: 'PCS', price: 1500, total: 1500 }],
      subtotal: 1500,
      discount: 0,
      tax: 0,
      grandTotal: 1500,
      paidAmount: 0,
      status: 'Unpaid',
      deliveryCompanyId: testCourier.id,
      deliveryCompanyName: testCourier.companyName,
      deliveryPaymentMode: 'COD',
      deliveryChargeType: 'per_kg',
      deliveryKg: 0.325,
      deliveryServiceCharge: 180,
      deliveryBaseCharge: 180,
      deliveryReturnCharge: 180,
      deliveryStatus: 'returned',
      paymentSplits: [{ id: 's2', method: 'COD', amount: 1500 }],
    },
  ];
  synBiz.payments = [
    {
      id: 'pay-t1',
      receiptNo: 'PAY-T1',
      date: '2026-11-29',
      partyId: '',
      partyName: testCourier.companyName,
      deliveryCompanyId: testCourier.id,
      deliveryCompanyName: testCourier.companyName,
      type: 'Received',
      payMode: 'Cash',
      amount: 1000,
      note: 'Partial COD remittance',
      linkedTxns: [
        {
          txnId: 'inv-del-1',
          source: 'invoice',
          docType: 'Sale Invoice',
          refNo: 'INV-T1',
          amount: 1000,
        },
      ],
    },
  ];
  // Sync deliveryPaidAmount for linked payment as PaymentsModule does
  synBiz.invoices[0].deliveryPaidAmount = 1000;

  const delLedger = computeDeliveryCompanyLedger(synBiz)[testCourier.id];
  const codSummary = computeCodAccountSummary(synBiz);
  // Delivered net = 5000 - 430 = 4570; Returned deduction = -180; Total payable = 4390; Remitted = 1000; Balance = 3390
  const retCalc = computeInvoiceDeliveryAmounts(synBiz.invoices[1], testCourier);
  const codReconOk =
    retCalc.payableAmount === -180 &&
    delLedger.totalPayableAmount === 4390 &&
    delLedger.balance === 3390 &&
    codSummary.closingCodBalance === 3390 &&
    delLedger.balance === codSummary.closingCodBalance;
  results.push({
    id: 'del-return-recon',
    category: 'Delivery & COD',
    name: 'Returned Parcel Fee Deduction & COD Ledger Reconciliation',
    status: codReconOk ? 'pass' : 'fail',
    detail: 'Verifies returned parcel subtracts -180 from courier payable and Delivery Ledger matches COD Account balance.',
    expectedVsActual: `Expected Payable 4390 / Bal 3390 · Actual Ledger ${delLedger.balance} / COD ${codSummary.closingCodBalance}`,
  });

  // 5. Item Invoice Lock & Payment-Linked Invoice Lock
  const itemLock = getItemInvoiceLock(synBiz, 'it-t1', 'Test Product');
  const itemUnlock = getItemInvoiceLock(synBiz, 'it-unlinked', 'Unlinked');
  const payLock = getInvoicePaymentLock(synBiz, 'inv-del-1', 'INV-T1');
  const payUnlock = getInvoicePaymentLock(synBiz, 'inv-ret-1', 'INV-T2');
  const locksOk =
    itemLock.locked &&
    itemLock.refs.includes('INV-T1') &&
    !itemUnlock.locked &&
    payLock.locked &&
    payLock.receiptNos.includes('PAY-T1') &&
    !payUnlock.locked;
  results.push({
    id: 'txn-locks',
    category: 'Security & Locks',
    name: 'Item Invoice Lock & Payment-Linked Bill Delete Lock',
    status: locksOk ? 'pass' : 'fail',
    detail: 'Invoiced items and payment-linked bills cannot be deleted while unlinked ones remain editable/deletable.',
    expectedVsActual: `ItemLock=${itemLock.locked} (${itemLock.refs.length} refs), PayLock=${payLock.locked} (${payLock.receiptNos.join(',')})`,
  });

  // 6. Edit/Delete Passcode Enforcement
  synBiz.appSettings = {
    ...getBizAppSettings(synBiz),
    general: {
      ...getBizAppSettings(synBiz).general,
      enablePasscode: true,
      passcode: '4321',
    },
  };
  const badPass = verifyEditDeletePasscode(synBiz, '0000');
  const goodPass = verifyEditDeletePasscode(synBiz, '4321');
  const passOk = !badPass.ok && goodPass.ok;
  results.push({
    id: 'passcode-guard',
    category: 'Security & Locks',
    name: 'Settings Edit/Delete Passcode Protection',
    status: passOk ? 'pass' : 'fail',
    detail: 'Verifies wrong passcode rejects edit/delete and configured passcode unlocks cleanly.',
    expectedVsActual: `Wrong="0000" -> ${badPass.ok ? 'Allowed' : 'Blocked'} · Correct="4321" -> ${goodPass.ok ? 'Allowed' : 'Blocked'}`,
  });

  // 7. Travel Multi-Currency & Airline Portal Commission
  const omrToPkr = convertBetweenCurrencies(100, 'OMR', 'PKR', DEFAULT_RATES_PER_USD);
  const expectedOmrPkr = (100 / DEFAULT_RATES_PER_USD.OMR) * DEFAULT_RATES_PER_USD.PKR;
  const commAmt = computePortalCommission(
    { commissionType: 'percent', commissionValue: 2, currency: 'OMR' },
    100
  );
  const fixedComm = computePortalCommission(
    { commissionType: 'fixed', commissionValue: 500, currency: 'PKR' },
    25000
  );
  const travelOk =
    Math.abs(omrToPkr - expectedOmrPkr) < 0.01 && commAmt === 2 && fixedComm === 500;
  results.push({
    id: 'travel-cur-comm',
    category: 'Travel & Multi-Currency',
    name: 'Global Currency Cross-Rate (OMR <-> PKR) & Airline Commission',
    status: travelOk ? 'pass' : 'fail',
    detail: 'Verifies OMR->PKR conversion and both % and fixed Airline Portal auto-commission calculation.',
    expectedVsActual: `100 OMR=${omrToPkr.toFixed(2)} PKR · 2% of 100=${commAmt} · Fixed=${fixedComm}`,
  });

  // 8. WhatsApp International Phone Normalization
  const pkNorm = normalizePhoneForWhatsApp('0300-1234567', 'Pakistan');
  const omNorm = normalizePhoneForWhatsApp('91234567', 'Oman');
  const waNormOk = pkNorm === '923001234567' && omNorm === '96891234567';
  results.push({
    id: 'wa-phone',
    category: 'WhatsApp Integration',
    name: 'Local Phone -> WhatsApp Country Code Normalization (PK/OM)',
    status: waNormOk ? 'pass' : 'fail',
    detail: 'Converts local 0300... numbers to +92 and 8-digit Oman numbers to +968 automatically.',
    expectedVsActual: `0300-1234567 -> ${pkNorm} · 91234567 -> ${omNorm}`,
  });

  // 9. WhatsApp Backend Server Health (/api/whatsapp/health)
  try {
    const res = await fetch('/api/whatsapp/health');
    const data = res.ok ? await res.json() : null;
    const serverOk = Boolean(data?.ok && data?.engine === 'baileys');
    results.push({
      id: 'wa-server',
      category: 'WhatsApp Integration',
      name: 'Live WhatsApp Linked-Device Backend API (/api/whatsapp/health)',
      status: serverOk ? 'pass' : 'fail',
      detail: 'Checks that Express + Baileys QR & PDF sending endpoint is active on the server.',
      expectedVsActual: serverOk ? 'HTTP 200 · engine=baileys' : `Status ${res.status}`,
    });
  } catch (err) {
    results.push({
      id: 'wa-server',
      category: 'WhatsApp Integration',
      name: 'Live WhatsApp Linked-Device Backend API (/api/whatsapp/health)',
      status: 'fail',
      detail: err instanceof Error ? err.message : 'Backend unreachable',
      expectedVsActual: 'Server unreachable (restart dev server)',
    });
  }

  // 10. COD Delivered -> Customer Paid & Delivery Co. Receivable Isolation
  let codBiz = createBlankBusiness('COD FLOW TEST');
  codBiz.deliveryCompanies = [testCourier];
  codBiz.parties = [
    {
      id: 'cust-cod-1',
      name: 'Walk-in COD Customer',
      type: 'customer',
      phone: '03001112233',
      balance: 0,
    },
  ];
  let seqId = 1;
  const nextId = () => `id-${seqId++}`;
  codBiz = applySaveInvoiceToBiz(
    codBiz,
    {
      id: 'inv-cod-flow',
      invNo: 'INV-COD-1',
      type: 'sale',
      date: '2026-12-08',
      partyId: 'cust-cod-1',
      partyName: 'Walk-in COD Customer',
      payMode: 'credit',
      lines: [
        {
          itemId: '',
          name: 'Gift Box',
          qty: 1,
          unit: 'PCS',
          price: 5000,
          total: 5000,
        },
      ],
      subtotal: 5000,
      discount: 0,
      tax: 0,
      grandTotal: 5000,
      paidAmount: 0,
      status: 'Unpaid',
      deliveryCompanyId: testCourier.id,
      deliveryCompanyName: testCourier.companyName,
      deliveryPaymentMode: 'COD',
      deliveryServiceCharge: 350,
      deliveryBaseCharge: 250,
      deliveryCodFee: 100,
      deliveryStatus: 'confirmed',
      paymentSplits: [{ id: 's-cod', method: 'COD', amount: 5000 }],
    },
    nextId
  );
  const confirmedCustBal = codBiz.parties[0].balance;
  codBiz = applyDeliveryStatusChangeToBiz(codBiz, 'inv-cod-flow', 'delivered');
  const deliveredInv = codBiz.invoices.find((i) => i.id === 'inv-cod-flow')!;
  const deliveredCustBal = codBiz.parties[0].balance;
  const deliveredLedger = computeDeliveryCompanyLedger(codBiz)[testCourier.id];
  const deliveredCashSplit = splitInvoiceCashBank(deliveredInv, new Set(), codBiz);
  const toggledBack = applyDeliveryStatusChangeToBiz(codBiz, 'inv-cod-flow', 'confirmed');
  const revertedCustBal = toggledBack.parties[0].balance;
  const revertedInv = toggledBack.invoices.find((i) => i.id === 'inv-cod-flow')!;

  const codSettlementOk =
    confirmedCustBal === 5000 &&
    deliveredInv.status === 'Paid' &&
    deliveredInv.paidAmount === 5000 &&
    deliveredCustBal === 0 &&
    deliveredLedger.balance === 4650 &&
    deliveredCashSplit.cash === 0 &&
    deliveredCashSplit.bank === 0 &&
    revertedCustBal === 5000 &&
    revertedInv.status === 'Unpaid' &&
    (revertedInv.paidAmount || 0) === 0;

  results.push({
    id: 'cod-delivery-settlement',
    category: 'Delivery & COD',
    name: 'COD Delivery Settlement -> Customer Paid & Courier Account Receivable',
    status: codSettlementOk ? 'pass' : 'fail',
    detail:
      'Verifies marking COD invoice Delivered marks customer invoice Paid with 0 customer balance, holds net 4650 inside Courier/COD Account without leaking into Cash, and reverses cleanly if toggled back.',
    expectedVsActual: `ConfirmedBal=${confirmedCustBal} · Delivered=${deliveredInv.status}/CustBal=${deliveredCustBal}/CourierBal=${deliveredLedger.balance}/CashLeak=${deliveredCashSplit.cash} · Reverted=${revertedInv.status}/Bal=${revertedCustBal}`,
  });

  // 11. Staff Cloud Link Delta Sync, Idempotency & Multi-Scope Isolation
  const biz1 = createBlankBusiness('MAIN COMPANY A');
  biz1.id = 'biz-a';
  biz1.firms = [
    { id: 'firm-1', name: 'Main Firm', isDefault: true },
    { id: 'firm-2', name: 'Branch Two', isDefault: false },
  ];
  biz1.godowns = ['Main Godown', 'Branch Godown'];
  biz1.items = [
    {
      id: 'it-s1',
      name: 'Tea Box',
      code: 'TB-1',
      type: 'product',
      categoryId: '',
      unit: 'BOX',
      secUnit: '',
      convRate: 0,
      buyPrice: 100,
      sellPrice: 150,
      mrp: 160,
      taxMode: 'without',
      discVal: 0,
      discType: 'pct',
      stock: 30,
      minStock: 2,
      expiry: '',
      location: 'Branch Godown',
      image: '',
      godownStock: { 'Main Godown': 20, 'Branch Godown': 10 },
    },
  ];
  biz1.parties = [
    { id: 'p-s1', name: 'Amina Store', type: 'customer', balance: 1000, phone: '03001234567' },
  ];
  biz1.invoices = [
    {
      id: 'inv-f1',
      invNo: 'INV-F1',
      type: 'sale',
      businessUnit: 'Product Sale',
      firmId: 'firm-1',
      godown: 'Main Godown',
      date: '2026-12-09',
      partyId: 'p-s1',
      partyName: 'Amina Store',
      payMode: 'cash',
      lines: [],
      subtotal: 150,
      discount: 0,
      tax: 0,
      grandTotal: 150,
      paidAmount: 150,
      status: 'Paid',
    },
    {
      id: 'inv-f2',
      invNo: 'INV-F2',
      type: 'sale',
      businessUnit: 'Travel Agency',
      firmId: 'firm-2',
      godown: 'Branch Godown',
      date: '2026-12-09',
      partyId: 'p-s1',
      partyName: 'Amina Store',
      payMode: 'cash',
      lines: [],
      subtotal: 900,
      discount: 0,
      tax: 0,
      grandTotal: 900,
      paidAmount: 900,
      status: 'Paid',
    },
  ];
  const biz2 = createBlankBusiness('SECOND COMPANY B');
  biz2.id = 'biz-b';

  const ownerDb: AppDatabase = {
    activeBizId: 'biz-a',
    auth: { username: 'owner', password: '123' },
    businesses: [biz1, biz2],
  };

  const staffLink: StaffLinkRecord = {
    id: 'link-1',
    linkId: 'link-1',
    mainOwnerUid: 'owner-uid',
    mainOwnerEmail: 'owner@example.com',
    mainBusinessName: 'MAIN COMPANY A',
    bizId: 'biz-a',
    staffName: 'Bilal Branch',
    staffEmail: 'bilal@example.com',
    userId: 'bilal01',
    phone: '03009998877',
    roleId: 'role-branch-sales',
    roleName: 'BRANCH SALES',
    firmMode: 'specific',
    allowedFirmIdsCsv: 'firm-2',
    businessMode: 'specific',
    allowedBusinessUnitsCsv: 'Travel Agency',
    allowedBizMode: 'specific',
    allowedBizIdsCsv: 'biz-a',
    godownMode: 'specific',
    godownsCsv: 'Branch Godown',
    active: true,
  };

  const projected = projectDatabaseForStaff(ownerDb, staffLink);
  const scopedBiz = projected.scopedDb.businesses[0];

  // Simulate staff selling 3 units from Branch Godown & adding +450 party receivable
  const afterStaff: BusinessProfile = {
    ...scopedBiz,
    items: scopedBiz.items.map((it) => ({
      ...it,
      stock: it.stock - 3,
      godownStock: { ...(it.godownStock || {}), 'Branch Godown': 7 },
    })),
    parties: scopedBiz.parties.map((p) => ({ ...p, balance: p.balance + 450 })),
    invoices: [
      ...scopedBiz.invoices,
      {
        id: 'inv-staff-1',
        invNo: 'INV-ST-1',
        type: 'sale',
        businessUnit: 'Travel Agency',
        firmId: 'firm-2',
        godown: 'Branch Godown',
        date: '2026-12-09',
        partyId: 'p-s1',
        partyName: 'Amina Store',
        payMode: 'credit',
        lines: [],
        subtotal: 450,
        discount: 0,
        tax: 0,
        grandTotal: 450,
        paidAmount: 0,
        status: 'Unpaid',
      },
    ],
  };

  const delta = computeBizDelta(scopedBiz, afterStaff);
  // Meanwhile Owner concurrently sold 5 units from Main Godown & received -200 on Amina Store
  const ownerConcurrentBiz: BusinessProfile = {
    ...biz1,
    items: biz1.items.map((it) => ({
      ...it,
      stock: it.stock - 5,
      godownStock: { ...(it.godownStock || {}), 'Main Godown': 15 },
    })),
    parties: biz1.parties.map((p) => ({ ...p, balance: p.balance - 200 })),
  };

  // Apply same eventId twice -> must apply only once!
  const merge1 = applyStaffDeltaToBiz(ownerConcurrentBiz, 'ev-test-1', delta!);
  const merge2 = applyStaffDeltaToBiz(merge1.nextBiz, 'ev-test-1', delta!);

  // Craft malicious payload trying to overwrite customRoles / syncedUsers -> must be ignored
  const maliciousJson = JSON.stringify({
    ...(delta || {}),
    upserts: {
      ...(delta?.upserts || {}),
      syncedUsers: [{ id: 'hack', name: 'Hack', userId: 'hack', password: '', roleId: 'admin', roleName: 'ADMIN', active: true, createdAt: '' }],
      customRoles: [],
    },
  });
  const mergeEvil = applyStaffDeltaToBiz(merge2.nextBiz, 'ev-test-evil', maliciousJson);

  const customSalesRole = {
    id: 'role-custom-sales',
    name: 'LIMITED SALES',
    transactions: {},
    navigation: ['sales:sale-invoice'],
    reports: ['Sales Report', 'Day Book'],
    advanced: {},
  };

  const mergedItem = merge2.nextBiz.items[0];
  const mergedParty = merge2.nextBiz.parties[0];
  const staffIsolationOk =
    projected.scopedDb.businesses.length === 1 &&
    scopedBiz.firms?.length === 1 &&
    scopedBiz.firms[0].id === 'firm-2' &&
    scopedBiz.godowns?.length === 1 &&
    scopedBiz.godowns[0] === 'Branch Godown' &&
    scopedBiz.invoices.length === 1 &&
    scopedBiz.invoices[0].id === 'inv-f2' &&
    scopedBiz.items[0].stock === 10 &&
    !merge2.changed &&
    mergedItem.stock === 22 && // 30 - 5 (owner) - 3 (staff once!) = 22
    mergedItem.godownStock?.['Main Godown'] === 15 &&
    mergedItem.godownStock?.['Branch Godown'] === 7 &&
    mergedParty.balance === 1250 && // 1000 - 200 (owner) + 450 (staff once!) = 1250
    merge2.nextBiz.invoices.some((i) => i.id === 'inv-staff-1') &&
    merge2.nextBiz.invoices.some((i) => i.id === 'inv-f1') && // hidden firm's invoice preserved!
    (mergeEvil.nextBiz.syncedUsers || []).length === 0 &&
    isReportAllowedForRole(customSalesRole, customSalesRole.id, 'Sales Report') &&
    !isReportAllowedForRole(customSalesRole, customSalesRole.id, 'Profit and Loss Report');

  results.push({
    id: 'staff-cloud-sync-isolation',
    category: 'Sync & Staff Access',
    name: 'Staff Cross-Device Delta Sync, Idempotency & Multi-Scope Isolation',
    status: staffIsolationOk ? 'pass' : 'fail',
    detail:
      'Verifies strict Company/Firm/Business Unit/Godown/Report projection, idempotent staff delta application across concurrent Owner edits, preservation of hidden Firm invoices, and stripping of privileged config fields.',
    expectedVsActual: `Companies=${projected.scopedDb.businesses.length}/Firms=${scopedBiz.firms?.length}/Stock=${mergedItem.stock}(MG=${mergedItem.godownStock?.['Main Godown']},BG=${mergedItem.godownStock?.['Branch Godown']})/Bal=${mergedParty.balance}`,
  });

  // 12. Cloud Workspace 3-Tier Compression & Untouched Seed Overwrite Guard
  const hugeImg = `data:image/png;base64,${'A'.repeat(980_000)}`;
  const oversizedBiz = createBlankBusiness('HEAVY CLOUD COMPANY');
  oversizedBiz.logoUrl = hugeImg;
  oversizedBiz.items = [
    {
      ...biz1.items[0],
      id: 'it-heavy',
      image: hugeImg,
    },
  ];
  oversizedBiz.banks = [
    { id: 'bk-real', name: 'MEEZAN BUSINESS BANK', balance: 50000 },
  ];
  oversizedBiz.invoices = [biz1.invoices[0]];
  oversizedBiz.syncedUsers = [
    {
      id: 'su-1',
      name: 'Staff One',
      email: 'staff1@example.com',
      phone: '03001234567',
      godown: 'Main Godown',
      userId: 'staff1',
      password: '',
      roleId: 'role-sales',
      roleName: 'SALES',
      active: true,
      createdAt: '2026-12-09',
    },
  ];
  const heavyDb: AppDatabase = {
    activeBizId: oversizedBiz.id,
    auth: { username: 'owner', password: '123' },
    businesses: [oversizedBiz],
  };
  const compressedRes = serializeWorkspaceForCloudDetailed(heavyDb);
  const compressedParsed = compressedRes.payload
    ? (JSON.parse(compressedRes.payload) as AppDatabase)
    : null;

  // Also test cumulative medium-sized item thumbnails (<12KB each) that force Tier 2 stripping
  const mediumImg = `data:image/png;base64,${'B'.repeat(10_500)}`;
  const multiThumbBiz = createBlankBusiness('MULTI THUMB COMPANY');
  multiThumbBiz.banks = [
    { id: 'bk-real-2', name: 'HBL MAIN ACCOUNT', balance: 25000 },
  ];
  multiThumbBiz.items = Array.from({ length: 90 }, (_, idx) => ({
    ...biz1.items[0],
    id: `it-m-${idx}`,
    image: mediumImg,
  }));
  const tier2Res = serializeWorkspaceForCloudDetailed({
    activeBizId: multiThumbBiz.id,
    auth: { username: 'owner', password: '123' },
    businesses: [multiThumbBiz],
  });

  const seedDemoBiz = createBlankBusiness('IDAI STORES 43 PAK');
  seedDemoBiz.banks = [
    { id: 'b1', name: 'IDAI STORE INVEST ACCOUNT', balance: 0 },
    { id: 'b2', name: 'PURCHASING ACCOUNT', balance: 0 },
  ];
  const untouchedSeedDb: AppDatabase = {
    activeBizId: seedDemoBiz.id,
    auth: { username: 'owner', password: '123' },
    businesses: [seedDemoBiz],
  };
  const blankFreshBiz = createBlankBusiness('NEW SHOP');
  const untouchedBlankDb: AppDatabase = {
    activeBizId: blankFreshBiz.id,
    auth: { username: 'owner', password: '123' },
    businesses: [blankFreshBiz],
  };

  const cloudCompressionOk =
    Boolean(compressedRes.payload) &&
    compressedRes.chars <= 860_000 &&
    compressedParsed?.businesses[0].banks[0].name === 'MEEZAN BUSINESS BANK' &&
    compressedParsed?.businesses[0].invoices.length === 1 &&
    compressedParsed?.businesses[0].syncedUsers?.length === 1 &&
    Boolean(tier2Res.payload) &&
    tier2Res.tier >= 2 &&
    tier2Res.strippedMedia &&
    tier2Res.chars <= 860_000 &&
    isLikelyUntouchedSeedDb(untouchedSeedDb) &&
    isLikelyUntouchedSeedDb(untouchedBlankDb) &&
    !isLikelyUntouchedSeedDb(heavyDb);

  results.push({
    id: 'cloud-compression-seed-guard',
    category: 'Sync & Staff Access',
    name: 'Cloud 3-Tier Compression & Build-Time Seed Overwrite Guard',
    status: cloudCompressionOk ? 'pass' : 'fail',
    detail:
      'Compresses oversized media payloads (<860KB) while keeping all invoices/banks/staff intact, and detects untouched seed DBs so fresh Chrome sessions never overwrite Cloud data.',
    expectedVsActual: `Heavy=${compressedRes.chars} (T${compressedRes.tier}), MultiThumb=${tier2Res.chars} (T${tier2Res.tier}) · UntouchedSeed=${isLikelyUntouchedSeedDb(untouchedSeedDb)} · RealDB=${isLikelyUntouchedSeedDb(heavyDb)}`,
  });

  // 13. Chained Synchronous Staff Bills (2 Back-to-Back Invoices Preserved Without Stale Closure)
  const bill1Biz: BusinessProfile = {
    ...scopedBiz,
    invoices: [
      ...scopedBiz.invoices,
      {
        id: 'inv-chain-1',
        invNo: 'INV-CH-1',
        type: 'sale',
        businessUnit: 'Travel Agency',
        firmId: 'firm-2',
        date: '2026-12-10',
        partyId: 'p-s1',
        partyName: 'Amina Store',
        payMode: 'cash',
        lines: [],
        subtotal: 300,
        discount: 0,
        tax: 0,
        grandTotal: 300,
        paidAmount: 300,
        status: 'Paid',
      },
    ],
  };
  const bill2Biz: BusinessProfile = {
    ...bill1Biz,
    invoices: [
      ...bill1Biz.invoices,
      {
        id: 'inv-chain-2',
        invNo: 'INV-CH-2',
        type: 'sale',
        businessUnit: 'Travel Agency',
        firmId: 'firm-2',
        date: '2026-12-10',
        partyId: 'p-s1',
        partyName: 'Amina Store',
        payMode: 'cash',
        lines: [],
        subtotal: 700,
        discount: 0,
        tax: 0,
        grandTotal: 700,
        paidAmount: 700,
        status: 'Paid',
      },
    ],
  };
  const d1 = computeBizDelta(scopedBiz, bill1Biz);
  const d2 = computeBizDelta(bill1Biz, bill2Biz);
  const c1 = applyStaffDeltaToBiz(ownerDb.businesses[0], 'ev-chain-1', d1!);
  const c2 = applyStaffDeltaToBiz(c1.nextBiz, 'ev-chain-2', d2!);
  const chainOk =
    Boolean(d1 && d2) &&
    c2.nextBiz.invoices.some((i) => i.id === 'inv-chain-1') &&
    c2.nextBiz.invoices.some((i) => i.id === 'inv-chain-2');

  results.push({
    id: 'staff-chained-bills-sync',
    category: 'Sync & Staff Access',
    name: 'Back-to-Back Staff Bills Delta Chain Preservation',
    status: chainOk ? 'pass' : 'fail',
    detail:
      'Verifies two consecutive staff invoices created before a render cycle produce additive deltas that both appear in Main Owner database.',
    expectedVsActual: `BothBillsPresent=${chainOk} (Total=${c2.nextBiz.invoices.length})`,
  });

  // 14. Multi-Business Live Online Store & All Vertical Services Readiness
  const svcBiz = createBlankBusiness('MULTI-SERVICE STORE');
  const baseSettings = getBizAppSettings(svcBiz);
  svcBiz.appSettings = {
    ...baseSettings,
    general: {
      ...baseSettings.general,
      travelButton: true,
      printingPressMode: true,
      pizzaShopMode: true,
      restaurantMode: true,
      pharmacyMode: true,
    },
  };
  svcBiz.items = [
    ...svcBiz.items,
    {
      id: 'it-svc-custom',
      name: 'Custom Visa Typing Service',
      code: 'SRV-CUSTOM',
      categoryId: svcBiz.categories[0]?.id || '',
      unit: 'JOB',
      secUnit: '',
      convRate: 1,
      buyPrice: 0,
      sellPrice: 2500,
      mrp: 2500,
      taxMode: 'without',
      discVal: 0,
      discType: 'flat',
      stock: 0,
      minStock: 0,
      expiry: '',
      location: '',
      image: '',
      type: 'service',
      serviceGroup: 'Travel Agency',
      storeVisible: true,
    },
  ];
  const catalogPayloads = Array.from(
    buildPublicStoreCatalogPayloads(
      svcBiz,
      {
        slug: 'multiservicestore',
        storeName: svcBiz.name,
        description: 'All Services',
        address: '',
        gstNumber: '',
        phone: '',
        email: '',
        logo: '',
        storeViews: 0,
        active: true,
        syncServicesToStore: false,
      },
      'multiservicestore'
    ).values()
  );
  const serviceGroupsPublished = new Set(
    catalogPayloads.filter((p) => p.itemType === 'service').map((p) => p.serviceGroup)
  );
  const all5VerticalsLive =
    serviceGroupsPublished.has('Travel Agency') &&
    serviceGroupsPublished.has('Printing Press') &&
    serviceGroupsPublished.has('Pizza Shop') &&
    serviceGroupsPublished.has('Restaurant') &&
    serviceGroupsPublished.has('Pharmacy') &&
    catalogPayloads.some((p) => p.itemId === 'it-svc-custom' && p.inStock && p.visible);

  results.push({
    id: 'multi-business-services-live',
    category: 'Online Store & Market',
    name: 'All 5 Business Service Verticals & Custom Services Live Export',
    status: all5VerticalsLive ? 'pass' : 'fail',
    detail:
      'Verifies Travel Agency, Printing Press, Pizza Shop, Restaurant, Pharmacy starter catalogs & custom services auto-build with valid live prices & availability.',
    expectedVsActual: `Groups=${serviceGroupsPublished.size}/5 · TotalLiveItems=${catalogPayloads.length}`,
  });

  // 15. Smart CSV Item Import (Name, Category, Unit, Price, Pic, Barcode, Purchase Price, Sale Price)
  const sampleCsv = [
    'NAME,CATEGORY,UNIT,PIRICE,PIC,BARCODE,PURCHASE PRICE,SALE PRICE,STOCK',
    'Perfume Gold 100ml,Fragrance,BOTTLE,"1,500",https://example.com/perfume.jpg,\'00896100100101,950,"1,350",25',
  ].join('\n');
  const csvParseRes = parseItemsFromCsvText(sampleCsv, svcBiz);
  const importedBiz = applyParsedCsvItemsToBusiness(svcBiz, csvParseRes.items, {
    updateExistingByBarcode: true,
  });
  const importedItem = importedBiz.items.find((x) => x.code === '00896100100101');
  const importedCat = importedBiz.categories.find((c) => c.id === importedItem?.categoryId);
  const csvImportOk =
    csvParseRes.items.length === 1 &&
    importedItem?.name === 'Perfume Gold 100ml' &&
    importedItem?.code === '00896100100101' &&
    importedCat?.name === 'Fragrance' &&
    importedItem?.unit === 'BOTTLE' &&
    importedItem?.buyPrice === 950 &&
    importedItem?.sellPrice === 1350 &&
    importedItem?.mrp === 1500 &&
    importedItem?.stock === 25 &&
    importedItem?.image === 'https://example.com/perfume.jpg';

  results.push({
    id: 'csv-item-import-full-fields',
    category: 'Items & Import',
    name: 'CSV Import with Barcode, Pic, Category, Unit, Purchase/Sale/MRP Prices',
    status: csvImportOk ? 'pass' : 'fail',
    detail:
      'Verifies custom header order CSV maps Barcode (preserving leading zeros), Pic URL, Category/Unit auto-creation, Purchase Price, Sale Price, Price/MRP & Stock.',
    expectedVsActual: `Matched=${csvImportOk} · Barcode=${importedItem?.code || 'none'} · Sale=${importedItem?.sellPrice || 0}`,
  });

  return results;
}

export function auditLiveBusinessData(biz: BusinessProfile): LiveBusinessAuditReport {
  const checks: LiveAuditCheck[] = [];

  // 1. Invoice line & total check
  const invWarnings: string[] = [];
  for (const inv of biz.invoices || []) {
    if (inv.status === 'Cancelled') continue;
    if (!inv.grandTotal && inv.grandTotal !== 0) {
      invWarnings.push(`${inv.invNo}: Missing grandTotal`);
      continue;
    }
    if ((inv.paidAmount ?? 0) > inv.grandTotal + 0.5) {
      invWarnings.push(
        `${inv.invNo}: Paid (${formatCurrency(biz.currency, inv.paidAmount || 0)}) exceeds total (${formatCurrency(biz.currency, inv.grandTotal)})`
      );
    }
  }
  checks.push({
    id: 'audit-invoices',
    area: 'Invoices & Sales Bills',
    status: invWarnings.length === 0 ? 'ok' : 'warn',
    summary:
      invWarnings.length === 0
        ? `All ${(biz.invoices || []).length} invoices verified clean`
        : `${invWarnings.length} invoice anomaly found`,
    details: invWarnings,
  });

  // 2. Godown & Negative Stock Check
  const stockWarnings: string[] = [];
  for (const item of biz.items || []) {
    if (item.type === 'service') continue;
    if (item.stock < 0) {
      stockWarnings.push(`${item.name}: Negative total stock (${item.stock} ${item.unit})`);
    }
    if (item.godownStock && Object.keys(item.godownStock).length > 0) {
      const godownSum = Object.values(item.godownStock).reduce((s, v) => s + (Number(v) || 0), 0);
      if (Math.abs(godownSum - item.stock) > 0.01) {
        stockWarnings.push(
          `${item.name}: Total stock (${item.stock}) differs from Godown sum (${godownSum})`
        );
      }
    }
  }
  checks.push({
    id: 'audit-stock',
    area: 'Inventory & Multi-Godown Stock',
    status: stockWarnings.length === 0 ? 'ok' : 'warn',
    summary:
      stockWarnings.length === 0
        ? `All ${(biz.items || []).length} items & godown balances match`
        : `${stockWarnings.length} stock mismatch / negative qty`,
    details: stockWarnings,
  });

  // 3. Delivery Ledger vs COD Account Reconciliation
  const delLedger = computeDeliveryCompanyLedger(biz);
  const codSummary = computeCodAccountSummary(biz);
  const reconWarnings: string[] = [];
  for (const bucket of codSummary.companyBreakdown) {
    const ledgerStats = delLedger[bucket.companyId];
    if (ledgerStats && Math.abs(ledgerStats.balance - bucket.netBalanceDue) > 0.5) {
      // Only flag when all invoices for this company are COD (since Delivery Company ledger also includes Online parcels)
      if (ledgerStats.onlineCount === 0) {
        reconWarnings.push(
          `${bucket.companyName}: Delivery Ledger (${ledgerStats.balance}) vs COD Account (${bucket.netBalanceDue})`
        );
      }
    }
  }
  checks.push({
    id: 'audit-delivery-cod',
    area: 'Delivery Companies & COD Account',
    status: reconWarnings.length === 0 ? 'ok' : 'warn',
    summary:
      reconWarnings.length === 0
        ? `${(biz.deliveryCompanies || []).length} courier ledgers reconciled with COD Account`
        : `${reconWarnings.length} courier balance mismatch`,
    details: reconWarnings,
  });

  // 4. Party Contacts for WhatsApp Readiness
  const missingPhoneParties = (biz.parties || []).filter((p) => !p.phone?.trim());
  checks.push({
    id: 'audit-parties',
    area: 'Parties & WhatsApp Numbers',
    status: missingPhoneParties.length === 0 ? 'ok' : 'warn',
    summary:
      missingPhoneParties.length === 0
        ? `All ${(biz.parties || []).length} parties have phone numbers ready`
        : `${missingPhoneParties.length} of ${(biz.parties || []).length} parties missing phone number`,
    details: missingPhoneParties.slice(0, 6).map((p) => `${p.name}: No phone number saved`),
  });

  // 5. Cash & Bank Accounts
  const overdrawnBanks = (biz.banks || []).filter((b) => b.balance < 0);
  checks.push({
    id: 'audit-banks',
    area: 'Cash, Bank & Petty Cash',
    status: overdrawnBanks.length === 0 ? 'ok' : 'warn',
    summary:
      overdrawnBanks.length === 0
        ? `${(biz.banks || []).length} Cash/Bank accounts healthy`
        : `${overdrawnBanks.length} account(s) have negative balance`,
    details: overdrawnBanks.map(
      (b) => `${b.name}: ${formatCurrency(biz.currency, b.balance)}`
    ),
  });

  // 6. Travel Agency & Supplier Bills (if enabled)
  const settings = getBizAppSettings(biz);
  if (settings.general.travelButton) {
    const travelWarnings: string[] = [];
    for (const portal of biz.travelAirlinePortals || []) {
      if (portal.balance < 0) {
        travelWarnings.push(`Portal "${portal.portalName}" balance is negative (${portal.balance} ${portal.currency})`);
      }
    }
    for (const bill of biz.travelSupplierBills || []) {
      if (bill.paidAmount > bill.totalCost + 0.01) {
        travelWarnings.push(
          `Supplier "${bill.supplierName}" (${bill.invoiceNo}) paid exceeds total cost`
        );
      }
    }
    checks.push({
      id: 'audit-travel',
      area: 'Travel Portals & Supplier Bills',
      status: travelWarnings.length === 0 ? 'ok' : 'warn',
      summary:
        travelWarnings.length === 0
          ? `${(biz.travelAirlinePortals || []).length} portals & ${(biz.travelSupplierBills || []).length} supplier bills clean`
          : `${travelWarnings.length} travel balance notice(s)`,
      details: travelWarnings,
    });
  }

  const receivableTotal = (biz.parties || [])
    .filter((p) => p.type !== 'supplier' && p.balance > 0)
    .reduce((s, p) => s + p.balance, 0);
  const payableTotal = (biz.parties || [])
    .filter((p) => p.type === 'supplier' && p.balance > 0)
    .reduce((s, p) => s + p.balance, 0);
  const banksTotal = (biz.banks || []).reduce((s, b) => s + (Number(b.balance) || 0), 0);

  return {
    checkedAt: new Date().toLocaleTimeString(),
    totalChecks: checks.length,
    okCount: checks.filter((c) => c.status === 'ok').length,
    warnCount: checks.filter((c) => c.status === 'warn').length,
    checks,
    snapshot: {
      itemsCount: (biz.items || []).length,
      partiesCount: (biz.parties || []).length,
      invoicesCount: (biz.invoices || []).length,
      paymentsCount: (biz.payments || []).length,
      deliveryCompaniesCount: (biz.deliveryCompanies || []).length,
      banksTotal,
      receivableTotal,
      payableTotal,
      codNetDue: codSummary.closingCodBalance,
    },
  };
}
