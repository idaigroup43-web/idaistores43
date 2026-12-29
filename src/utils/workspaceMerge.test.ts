import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AppDatabase, BusinessProfile, InvoiceRecord, ItemRecord, OnlineStoreOrder, PartyRecord } from '../types';
import {
  estimateUtf8Bytes,
  isPayloadNearLimit,
  MAX_CLOUD_PAYLOAD_CHARS,
  mergeWorkspaceDatabases,
  PAYLOAD_WARN_BYTES,
  stampBizChanges,
  stripDeletedFromBusiness,
} from './workspaceMerge';

function makeEmptyBiz(overrides: Partial<BusinessProfile> = {}): BusinessProfile {
  return {
    id: 'b1',
    name: 'IDAI STORES 43',
    phone: '03000000000',
    email: 'owner@example.com',
    address: '',
    gstNo: '',
    businessType: 'Retail',
    country: 'Pakistan',
    currency: 'PKR',
    taxRate: 0,
    enableGodown: false,
    godowns: ['Main'],
    categories: [],
    units: [],
    conversions: [],
    items: [],
    partyGroups: [],
    parties: [],
    invoices: [],
    salesDocs: [],
    loyaltyTransactions: [],
    payments: [],
    expenses: [],
    employees: [],
    hrExpenseClaims: [],
    employeeAssets: [],
    payrollRuns: [],
    banks: [],
    bankTransactions: [],
    pettyCashWallets: [],
    pettyCashTransactions: [],
    cheques: [],
    loanAccounts: [],
    loanTransactions: [],
    recycleBin: [],
    closedFinancialYears: [],
    onlineOrders: [],
    deliveryCompanies: [],
    deliveryCompanyPayments: [],
    stockTransfers: [],
    activePosShift: null,
    posShiftHistory: [],
    travelBookings: [],
    travelPackages: [],
    travelAirlinePortals: [],
    travelPortalTxns: [],
    travelSupplierBills: [],
    travelVisaApplications: [],
    restaurantTables: [],
    restaurantMenu: [],
    restaurantOrders: [],
    restaurantKots: [],
    printingServices: [],
    printingJobs: [],
    pizzaMenu: [],
    pizzaOrders: [],
    pizzaRiders: [],
    pharmacyMedicines: [],
    pharmacyBatches: [],
    pharmacySales: [],
    syncedUsers: [],
    customRoles: [],
    firms: [],
    godownDetails: [],
    onlineFollowers: [],
    onlineStoreNotifications: [],
    discountCoupons: [],
    deviceSessions: [],
    appliedStaffEventIds: [],
    updatedAt: 1000,
    ...overrides,
  } as BusinessProfile;
}

function makeDb(biz: BusinessProfile): AppDatabase {
  return {
    activeBizId: biz.id,
    businesses: [biz],
    auth: { username: 'owner@example.com' },
  } as AppDatabase;
}

function makeProduct(id: string, name: string, sellPrice: number, updatedAt?: number): ItemRecord {
  return {
    id,
    type: 'product',
    name,
    code: id.toUpperCase(),
    categoryId: 'cat_gen',
    unit: 'PCS',
    secUnit: '',
    convRate: 1,
    buyPrice: Math.round(sellPrice * 0.7),
    sellPrice,
    mrp: sellPrice,
    taxMode: 'without',
    discVal: 0,
    discType: 'flat',
    stock: 10,
    minStock: 2,
    expiry: '',
    location: '',
    image: '',
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

function makeCustomer(id: string, name: string, phone: string, updatedAt?: number): PartyRecord {
  return {
    id,
    name,
    type: 'customer',
    phone,
    balance: 0,
    email: '',
    billingAddress: '',
    creditLimit: 0,
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

function makeOrder(
  id: string,
  orderNo: string,
  status: OnlineStoreOrder['status'],
  total: number,
  updatedAt?: number
): OnlineStoreOrder {
  return {
    id,
    orderNo,
    orderRefId: `REF-${id}`,
    placedAt: '2026-12-27T10:00:00.000Z',
    date: '2026-12-27',
    status,
    customerName: 'Ali',
    address: 'Lahore',
    phone: '03001112223',
    items: [],
    subtotal: total,
    discount: 0,
    otherCharges: 0,
    total,
    paymentMethod: 'cod',
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

function makeSale(id: string, invNo: string, grandTotal: number, updatedAt?: number): InvoiceRecord {
  return {
    id,
    invNo,
    type: 'sale',
    date: '2026-12-27',
    partyId: 'c1',
    partyName: 'Ali',
    payMode: 'cash',
    lines: [],
    subtotal: grandTotal,
    discount: 0,
    tax: 0,
    grandTotal,
    paidAmount: grandTotal,
    status: 'Paid',
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

describe('workspaceMerge two-device sync', () => {
  it('PC creates 3 products and Mobile creates 1 product -> merged result has all 4 products', () => {
    const baseBiz = makeEmptyBiz({ id: 'b1', name: 'IDAI STORES 43', updatedAt: 1000 });

    // Simulated cloud store with read-before-write merge
    let cloudDb: AppDatabase | null = null;
    const pushWithReadMerge = (localDb: AppDatabase): AppDatabase => {
      if (!cloudDb) {
        cloudDb = structuredClone(localDb);
        return cloudDb;
      }
      const { merged } = mergeWorkspaceDatabases(localDb, cloudDb);
      cloudDb = structuredClone(merged);
      return merged;
    };

    // Device 1 (PC) adds 3 products
    const pcBiz = stampBizChanges(
      baseBiz,
      {
        ...baseBiz,
        items: [
          makeProduct('pc_p1', 'Hair Brush', 200),
          makeProduct('pc_p2', 'Lady Clutch', 850),
          makeProduct('pc_p3', 'Perfume Spray', 1200),
        ],
      },
      2000
    );
    for (const item of pcBiz.items) {
      assert.equal('deleted' in item, false, 'active product should not carry deleted: undefined');
      assert.equal('deletedAt' in item, false, 'active product should not carry deletedAt: undefined');
    }
    const pcDbAfterPush = pushWithReadMerge(makeDb(pcBiz));
    assert.equal(pcDbAfterPush.businesses[0].items.length, 3);

    // Device 2 (Mobile) started from empty state (offline / before sync) and adds 1 product
    const mobileBiz = stampBizChanges(
      baseBiz,
      {
        ...baseBiz,
        items: [makeProduct('mob_p4', 'Sun Glasses', 650)],
      },
      2500
    );
    const mobileDbAfterPush = pushWithReadMerge(makeDb(mobileBiz));

    // Cloud + Mobile now have all 4 products
    const cloudActive = stripDeletedFromBusiness(mobileDbAfterPush.businesses[0]);
    const cloudIds = cloudActive.items.map((p) => p.id).sort();
    assert.deepEqual(cloudIds, ['mob_p4', 'pc_p1', 'pc_p2', 'pc_p3']);
    assert.equal(cloudActive.items.length, 4);

    // PC pulls latest cloud and also ends up with all 4 products
    const { merged: pcAfterPull } = mergeWorkspaceDatabases(pcDbAfterPush, cloudDb!);
    const pcActive = stripDeletedFromBusiness(pcAfterPull.businesses[0]);
    assert.equal(pcActive.items.length, 4);
    assert.deepEqual(
      pcActive.items.map((p) => p.id).sort(),
      ['mob_p4', 'pc_p1', 'pc_p2', 'pc_p3']
    );
  });

  it('merges PC (3 products) and Mobile (1 product) into ONE business even when auto-generated IDs differ', () => {
    const pcBiz = makeEmptyBiz({
      id: 'b_pc_random_1',
      name: 'IDAI STORES 43',
      items: [
        makeProduct('pc_1', 'Item A', 100, 1000),
        makeProduct('pc_2', 'Item B', 200, 1001),
        makeProduct('pc_3', 'Item C', 300, 1002),
      ],
      updatedAt: 1002,
    });
    const mobileBiz = makeEmptyBiz({
      id: 'b_mob_random_2',
      name: 'idai  stores 43',
      items: [makeProduct('mob_4', 'Item D', 400, 1005)],
      updatedAt: 1005,
    });

    const { merged } = mergeWorkspaceDatabases(makeDb(mobileBiz), makeDb(pcBiz));
    assert.equal(merged.businesses.length, 1);
    assert.deepEqual(
      merged.businesses[0].items.map((i) => i.id).sort(),
      ['mob_4', 'pc_1', 'pc_2', 'pc_3']
    );
  });

  it('newer updatedAt wins per record for products, customers, orders, and sales without dropping missing records', () => {
    const localBiz = makeEmptyBiz({
      items: [
        makeProduct('p1', 'Old Local Price', 100, 1000),
        makeProduct('p_local_only', 'Local Exclusive', 500, 1100),
      ],
      parties: [makeCustomer('c1', 'Ali Old', '03000000001', 1000)],
      onlineOrders: [makeOrder('o1', 'ORD-1', 'Delivered', 1500, 2000)],
      invoices: [makeSale('s1', 'INV-1', 900, 1500)],
    });

    const remoteBiz = makeEmptyBiz({
      items: [
        makeProduct('p1', 'New Remote Price', 250, 2000),
        makeProduct('p_remote_only', 'Remote Exclusive', 700, 1200),
      ],
      parties: [makeCustomer('c1', 'Ali Updated', '03009999999', 1800)],
      onlineOrders: [makeOrder('o1', 'ORD-1', 'Open', 1500, 1200)],
      invoices: [makeSale('s1', 'INV-1', 950, 2200)],
    });

    const { merged, changedFromLocal, changedFromRemote } = mergeWorkspaceDatabases(
      makeDb(localBiz),
      makeDb(remoteBiz)
    );
    const out = merged.businesses[0];

    assert.equal(changedFromLocal, true);
    assert.equal(changedFromRemote, true);

    assert.equal(out.items.length, 3);
    assert.equal(out.items.find((i) => i.id === 'p1')?.sellPrice, 250);
    assert.ok(out.items.find((i) => i.id === 'p_local_only'));
    assert.ok(out.items.find((i) => i.id === 'p_remote_only'));

    assert.equal(out.parties.find((p) => p.id === 'c1')?.name, 'Ali Updated');
    assert.equal((out.onlineOrders || []).find((o) => o.id === 'o1')?.status, 'Delivered');
    assert.equal(out.invoices.find((s) => s.id === 's1')?.grandTotal, 950);
  });

  it('uses deleted: true tombstones for removals and does not resurrect deleted records from older peer copies', () => {
    const initialBiz = makeEmptyBiz({
      items: [
        makeProduct('keep_1', 'Keep Item', 100, 1000),
        makeProduct('del_1', 'To Delete', 200, 1000),
      ],
    });

    // User removes del_1 on PC at t=3000
    const afterDelete = stampBizChanges(
      initialBiz,
      {
        ...initialBiz,
        items: initialBiz.items.filter((i) => i.id !== 'del_1'),
      },
      3000
    );

    const tombstone = afterDelete.items.find((i) => i.id === 'del_1');
    assert.ok(tombstone, 'deleted record must remain as tombstone in raw DB');
    assert.equal(tombstone.deleted, true);
    assert.equal(tombstone.deletedAt, 3000);
    assert.equal(tombstone.updatedAt, 3000);

    // UI view hides deleted records
    const uiView = stripDeletedFromBusiness(afterDelete);
    assert.deepEqual(uiView.items.map((i) => i.id), ['keep_1']);

    // Stale mobile device still has active del_1 at t=1000
    const staleMobileBiz = makeEmptyBiz({
      items: [
        makeProduct('keep_1', 'Keep Item', 100, 1000),
        makeProduct('del_1', 'To Delete', 200, 1000),
        makeProduct('mob_new', 'Mobile New', 300, 3500),
      ],
    });

    const { merged } = mergeWorkspaceDatabases(makeDb(staleMobileBiz), makeDb(afterDelete));
    const mergedRaw = merged.businesses[0];
    assert.equal(mergedRaw.items.find((i) => i.id === 'del_1')?.deleted, true);

    const mergedVisible = stripDeletedFromBusiness(mergedRaw);
    assert.deepEqual(
      mergedVisible.items.map((i) => i.id).sort(),
      ['keep_1', 'mob_new']
    );
  });

  it('triggers payload warning threshold before reaching 1 MiB limit', () => {
    const smallPayload = JSON.stringify({ items: [makeProduct('p1', 'Small', 10, 100)] });
    assert.equal(isPayloadNearLimit(smallPayload), false);

    const bigPayload = 'x'.repeat(PAYLOAD_WARN_BYTES + 100);
    assert.equal(isPayloadNearLimit(bigPayload), true);
    assert.ok(estimateUtf8Bytes(bigPayload) >= PAYLOAD_WARN_BYTES);
    assert.ok(PAYLOAD_WARN_BYTES < MAX_CLOUD_PAYLOAD_CHARS);
  });
});
