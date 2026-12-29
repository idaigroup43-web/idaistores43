import assert from 'node:assert/strict';
import type { AppDatabase, BusinessProfile, ItemRecord } from '../src/types';
import {
  estimateUtf8Bytes,
  filterActiveRecords,
  isPayloadNearLimit,
  mergeWorkspaceDatabases,
  PAYLOAD_WARN_BYTES,
  stampBizChanges,
  stripDeletedFromBusiness,
} from '../src/utils/workspaceMerge';

function makeItem(id: string, name: string, price: number, updatedAt?: number): ItemRecord {
  return {
    id,
    type: 'product',
    name,
    code: `C-${id}`,
    categoryId: '',
    unit: 'PCS',
    secUnit: '',
    convRate: 1,
    buyPrice: price * 0.6,
    sellPrice: price,
    mrp: price,
    taxMode: 'without',
    discVal: 0,
    discType: 'pct',
    stock: 10,
    minStock: 2,
    expiry: '',
    location: '',
    image: '',
    updatedAt,
  };
}

function makeBaseDb(items: ItemRecord[] = []): AppDatabase {
  const biz: BusinessProfile = {
    id: 'biz-main',
    name: 'IDAI STORES 43',
    phone: '+923001234567',
    address: 'Lahore',
    currency: 'PKR',
    taxRate: 0,
    units: [],
    conversions: [],
    categories: [],
    items,
    parties: [],
    invoices: [],
    payments: [],
    expenses: [],
    banks: [{ id: 'b1', name: 'Cash Counter', balance: 0 }],
    employees: [],
    updatedAt: 1000,
  };
  return {
    activeBizId: 'biz-main',
    auth: { username: 'owner@idaistores43.com', password: '' },
    businesses: [biz],
  };
}

// -----------------------------------------------------------------------------
// TEST 1: Two-device concurrent creation (PC creates 3 products, Mobile creates 1)
// Expected: After PC writes and Mobile reads-merges-writes, result has ALL 4 products!
// -----------------------------------------------------------------------------
{
  const baseDb = makeBaseDb([]);

  // PC creates 3 products offline/concurrently
  const pcRawAfter = {
    ...baseDb.businesses[0],
    items: [
      makeItem('p1', 'PC Product 1', 100),
      makeItem('p2', 'PC Product 2', 200),
      makeItem('p3', 'PC Product 3', 300),
    ],
  };
  const pcBiz = stampBizChanges(baseDb.businesses[0], pcRawAfter, 2000);
  const pcDb: AppDatabase = { ...baseDb, businesses: [pcBiz] };

  // Mobile (starting from same empty baseDb, unaware of PC's 3 products) creates 1 product
  const mobileRawAfter = {
    ...baseDb.businesses[0],
    items: [makeItem('m1', 'Mobile Product 1', 450)],
  };
  const mobileBiz = stampBizChanges(baseDb.businesses[0], mobileRawAfter, 2100);
  const mobileDb: AppDatabase = { ...baseDb, businesses: [mobileBiz] };

  // Simulate cloud state after PC pushes first:
  const cloudAfterPc = pcDb;

  // Mobile reads cloud right before writing and merges with its local DB:
  const mergedOnMobile = mergeWorkspaceDatabases(mobileDb, cloudAfterPc);
  assert.equal(mergedOnMobile.changedFromLocal, true, 'Mobile must pick up PC products');
  assert.equal(mergedOnMobile.changedFromRemote, true, 'Cloud must gain Mobile product');

  const finalItems = filterActiveRecords(mergedOnMobile.merged.businesses[0].items);
  const finalIds = finalItems.map((i) => i.id).sort();
  assert.deepEqual(
    finalIds,
    ['m1', 'p1', 'p2', 'p3'],
    'Merged DB must contain all 4 products (3 from PC + 1 from Mobile)'
  );
  console.log('PASS [1/4]: PC (3 products) + Mobile (1 product) => 4 products merged safely');
}

// -----------------------------------------------------------------------------
// TEST 2: Per-record edit conflict — newer updatedAt wins
// -----------------------------------------------------------------------------
{
  const startDb = makeBaseDb([makeItem('p1', 'Original', 100, 1000)]);

  // PC edits p1 at t=2000
  const pcBiz = stampBizChanges(
    startDb.businesses[0],
    {
      ...startDb.businesses[0],
      items: [makeItem('p1', 'PC Edit Older', 150, 1000)],
    },
    2000
  );
  // Mobile edits p1 at t=3000 (newer!)
  const mobileBiz = stampBizChanges(
    startDb.businesses[0],
    {
      ...startDb.businesses[0],
      items: [makeItem('p1', 'Mobile Edit Newer', 199, 1000)],
    },
    3000
  );

  const merged = mergeWorkspaceDatabases(
    { ...startDb, businesses: [pcBiz] },
    { ...startDb, businesses: [mobileBiz] }
  );
  const winner = merged.merged.businesses[0].items.find((i) => i.id === 'p1');
  assert.equal(winner?.name, 'Mobile Edit Newer');
  assert.equal(winner?.sellPrice, 199);
  assert.equal(winner?.updatedAt, 3000);
  console.log('PASS [2/4]: Newer updatedAt wins record-level edit conflict');
}

// -----------------------------------------------------------------------------
// TEST 3: Soft deletes (`deleted: true` tombstones) propagate & never vanish
// -----------------------------------------------------------------------------
{
  const startDb = makeBaseDb([
    makeItem('p1', 'Keep 1', 100, 1000),
    makeItem('p2', 'Delete Me', 200, 1000),
    makeItem('p3', 'Keep 3', 300, 1000),
  ]);

  // PC deletes p2 at t=2500 (filtered out in UI update)
  const pcAfterDelete = stampBizChanges(
    startDb.businesses[0],
    {
      ...startDb.businesses[0],
      items: startDb.businesses[0].items.filter((i) => i.id !== 'p2'),
    },
    2500
  );
  const p2Tombstone = pcAfterDelete.items.find((i) => i.id === 'p2');
  assert.equal(p2Tombstone?.deleted, true, 'Removed record must become deleted: true tombstone');
  assert.equal(p2Tombstone?.deletedAt, 2500);

  // Mobile still has stale p2 (updatedAt: 1000) and adds m1 (updatedAt: 2600)
  const mobileBiz = stampBizChanges(
    startDb.businesses[0],
    {
      ...startDb.businesses[0],
      items: [...startDb.businesses[0].items, makeItem('m1', 'Mobile Added', 500)],
    },
    2600
  );

  // Merge PC tombstone + Mobile stale p2 + new m1
  const merged = mergeWorkspaceDatabases(
    { ...startDb, businesses: [mobileBiz] },
    { ...startDb, businesses: [pcAfterDelete] }
  );
  const rawMergedItems = merged.merged.businesses[0].items;
  assert.equal(
    rawMergedItems.find((i) => i.id === 'p2')?.deleted,
    true,
    'Tombstone must win over stale active copy'
  );
  // UI view strips deleted tombstones cleanly
  const viewBiz = stripDeletedFromBusiness(merged.merged.businesses[0]);
  const activeIds = viewBiz.items.map((i) => i.id).sort();
  assert.deepEqual(activeIds, ['m1', 'p1', 'p3'], 'Active UI view must hide soft-deleted p2');

  // Verify subsequent edit on filtered UI view preserves existing p2 tombstone without bumping deletedAt
  const pcSecondEdit = stampBizChanges(
    merged.merged.businesses[0],
    {
      ...viewBiz,
      items: viewBiz.items.map((i) => (i.id === 'p1' ? { ...i, sellPrice: 120 } : i)),
    },
    5000
  );
  const keptTombstone = pcSecondEdit.items.find((i) => i.id === 'p2');
  assert.equal(keptTombstone?.deleted, true);
  assert.equal(keptTombstone?.deletedAt, 2500, 'Existing tombstone timestamp must stay unchanged');
  console.log('PASS [3/4]: Soft deletes (deleted: true) propagate & hide cleanly in UI views');
}

// -----------------------------------------------------------------------------
// TEST 4: Near-1-MiB payload warning threshold
// -----------------------------------------------------------------------------
{
  const smallPayload = JSON.stringify(makeBaseDb([makeItem('p1', 'Small', 50)]));
  assert.equal(isPayloadNearLimit(smallPayload), false, 'Small payload must not warn');

  const bigPayload = 'x'.repeat(PAYLOAD_WARN_BYTES + 1024);
  assert.ok(estimateUtf8Bytes(bigPayload) >= PAYLOAD_WARN_BYTES);
  assert.equal(isPayloadNearLimit(bigPayload), true, 'Payload >= 700 KB must trigger warning');
  console.log('PASS [4/5]: 1 MiB payload warning threshold verified');
}

// -----------------------------------------------------------------------------
// TEST 5: Multi-device session records merge cleanly (Active + Signed out)
// -----------------------------------------------------------------------------
{
  const baseDb = makeBaseDb([]);
  const pcDb: AppDatabase = {
    ...baseDb,
    businesses: [
      {
        ...baseDb.businesses[0],
        deviceSessions: [
          {
            id: 'dev_pc',
            label: 'Chrome on Windows',
            browser: 'Chrome',
            os: 'Windows',
            deviceType: 'desktop',
            status: 'active',
            signedInAt: 1000,
            lastActiveAt: 2000,
            updatedAt: 2000,
          },
        ],
      },
    ],
  };
  const mobileDb: AppDatabase = {
    ...baseDb,
    businesses: [
      {
        ...baseDb.businesses[0],
        deviceSessions: [
          {
            id: 'dev_mob',
            label: 'Chrome on Android',
            browser: 'Chrome',
            os: 'Android',
            deviceType: 'mobile',
            status: 'active',
            signedInAt: 1500,
            lastActiveAt: 2200,
            updatedAt: 2200,
          },
        ],
      },
    ],
  };
  const merged = mergeWorkspaceDatabases(pcDb, mobileDb);
  const sessions = merged.merged.businesses[0].deviceSessions || [];
  assert.equal(sessions.length, 2, 'Both PC and Mobile device sessions must remain present');
  assert.equal(sessions.filter((s) => s.status === 'active').length, 2);
  console.log('PASS [5/5]: Multi-device session records merge without overwriting');
}

console.log('\nALL 5 WORKSPACE SYNC TESTS PASSED');
