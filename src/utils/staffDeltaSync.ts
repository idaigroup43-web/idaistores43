import {
  AppDatabase,
  BusinessProfile,
  BusinessUnitTag,
  CustomRoleRecord,
  StaffLinkRecord,
  SyncedUserRecord,
} from '../types';

export const ALL_BUSINESS_UNIT_TAGS: BusinessUnitTag[] = [
  'Product Sale',
  'Travel Agency',
];

const ID_COLLECTIONS = [
  'invoices',
  'salesDocs',
  'payments',
  'expenses',
  'bankTransactions',
  'pettyCashTransactions',
  'cheques',
  'loanTransactions',
  'deliveryCompanies',
  'deliveryCompanyPayments',
  'travelBookings',
  'travelPackages',
  'travelPortalTxns',
  'travelSupplierBills',
  'travelVisaApplications',
  'loyaltyTransactions',
  'onlineOrders',
  'restaurantTables',
  'restaurantMenu',
  'restaurantOrders',
  'restaurantKots',
  'printingServices',
  'printingJobs',
  'pizzaMenu',
  'pizzaOrders',
  'pizzaRiders',
  'pharmacyMedicines',
  'pharmacyBatches',
  'pharmacySales',
  'employees',
  'hrExpenseClaims',
  'hrAssetCategories',
  'employeeAssets',
  'payrollRuns',
  'stockTransfers',
  'recycleBin',
  'categories',
  'units',
  'conversions',
  'partyGroups',
  'godownDetails',
  'posShiftHistory',
  'salespersonLocations',
] as const;

type IdCollectionKey = (typeof ID_COLLECTIONS)[number];

const NUMERIC_ENTITY_COLLECTIONS = [
  'items',
  'parties',
  'banks',
  'pettyCashWallets',
  'travelAirlinePortals',
  'loanAccounts',
] as const;

type NumericCollectionKey = (typeof NUMERIC_ENTITY_COLLECTIONS)[number];

const SCALAR_KEYS = [
  'godowns',
  'expenseCategories',
  'travelSectors',
  'travelVisaCountries',
  'travelVisaNationalities',
  'favouriteItemIds',
  'activePosShift',
] as const;

type ScalarKey = (typeof SCALAR_KEYS)[number];

export interface NumericEntityPatch {
  id: string;
  numericDeltas: Record<string, number>;
  godownStockDeltas?: Record<string, number>;
  fields?: Record<string, unknown>;
}

export interface BizDeltaPayload {
  v: 1;
  upserts: Record<string, Record<string, unknown>[]>;
  deletes: Record<string, string[]>;
  numericPatches: Partial<Record<NumericCollectionKey, NumericEntityPatch[]>>;
  scalars: Partial<Record<ScalarKey, unknown>>;
}

function stripHeavyMedia<T>(val: T): T {
  if (!val || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map((v) => stripHeavyMedia(v)) as unknown as T;
  }
  const src = val as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if ((k === 'dataUrl' || k === 'image') && typeof v === 'string' && v.length > 8000) {
      out[k] = '';
    } else if (v && typeof v === 'object') {
      out[k] = stripHeavyMedia(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

function getNumericFieldsForCollection(col: NumericCollectionKey): string[] {
  switch (col) {
    case 'items':
      return ['stock'];
    case 'parties':
    case 'banks':
    case 'pettyCashWallets':
    case 'travelAirlinePortals':
      return ['balance'];
    case 'loanAccounts':
      return ['principalAmount', 'currentBalance'];
    default:
      return [];
  }
}

export function computeBizDelta(
  beforeBiz: BusinessProfile,
  afterBiz: BusinessProfile
): BizDeltaPayload | null {
  const upserts: Record<string, Record<string, unknown>[]> = {};
  const deletes: Record<string, string[]> = {};
  const numericPatches: Partial<Record<NumericCollectionKey, NumericEntityPatch[]>> = {};
  const scalars: Partial<Record<ScalarKey, unknown>> = {};
  let hasChange = false;

  // 1. Standard ID-keyed collections
  for (const col of ID_COLLECTIONS) {
    const beforeArr = ((beforeBiz[col as keyof BusinessProfile] as unknown[]) || []) as {
      id?: string;
    }[];
    const afterArr = ((afterBiz[col as keyof BusinessProfile] as unknown[]) || []) as {
      id?: string;
    }[];
    const beforeMap = new Map<string, { id?: string }>();
    beforeArr.forEach((rec) => {
      if (rec?.id) beforeMap.set(rec.id, rec);
    });
    const afterMap = new Map<string, { id?: string }>();
    afterArr.forEach((rec) => {
      if (rec?.id) afterMap.set(rec.id, rec);
    });

    const colUpserts: Record<string, unknown>[] = [];
    for (const rec of afterArr) {
      if (!rec?.id) continue;
      const prev = beforeMap.get(rec.id);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(rec)) {
        const cleaned = stripHeavyMedia(rec) as Record<string, unknown>;
        if (!cleaned.updatedAt || typeof cleaned.updatedAt !== 'number') {
          cleaned.updatedAt = Date.now();
        }
        colUpserts.push(cleaned);
      }
    }
    const colDeletes: string[] = [];
    for (const rec of beforeArr) {
      if (rec?.id && !afterMap.has(rec.id)) {
        colDeletes.push(rec.id);
      }
    }
    if (colUpserts.length > 0) {
      upserts[col] = colUpserts;
      hasChange = true;
    }
    if (colDeletes.length > 0) {
      deletes[col] = colDeletes;
      hasChange = true;
    }
  }

  // 2. Concurrent-safe numeric entity collections (stock, godownStock, party/bank/portal balances)
  for (const col of NUMERIC_ENTITY_COLLECTIONS) {
    const beforeArr = ((beforeBiz[col as keyof BusinessProfile] as unknown[]) || []) as Record<
      string,
      unknown
    >[];
    const afterArr = ((afterBiz[col as keyof BusinessProfile] as unknown[]) || []) as Record<
      string,
      unknown
    >[];
    const beforeMap = new Map<string, Record<string, unknown>>();
    beforeArr.forEach((rec) => {
      if (typeof rec?.id === 'string') beforeMap.set(rec.id, rec);
    });
    const afterMap = new Map<string, Record<string, unknown>>();
    afterArr.forEach((rec) => {
      if (typeof rec?.id === 'string') afterMap.set(rec.id, rec);
    });

    const numKeys = getNumericFieldsForCollection(col);
    const colUpserts: Record<string, unknown>[] = [];
    const colPatches: NumericEntityPatch[] = [];
    const colDeletes: string[] = [];

    for (const rec of afterArr) {
      const id = typeof rec?.id === 'string' ? rec.id : '';
      if (!id) continue;
      const prev = beforeMap.get(id);
      if (!prev) {
        const cleaned = stripHeavyMedia(rec);
        if (!cleaned.updatedAt || typeof cleaned.updatedAt !== 'number') {
          cleaned.updatedAt = Date.now();
        }
        colUpserts.push(cleaned);
        continue;
      }
      if (JSON.stringify(prev) === JSON.stringify(rec)) continue;

      const numericDeltas: Record<string, number> = {};
      for (const nk of numKeys) {
        const d = Number(rec[nk] || 0) - Number(prev[nk] || 0);
        if (Math.abs(d) > 1e-6) {
          numericDeltas[nk] = Number(d.toFixed(6));
        }
      }

      let godownStockDeltas: Record<string, number> | undefined;
      if (col === 'items') {
        const bGs = (prev.godownStock as Record<string, number> | undefined) || {};
        const aGs = (rec.godownStock as Record<string, number> | undefined) || {};
        const allGsKeys = new Set([...Object.keys(bGs), ...Object.keys(aGs)]);
        const gsDiff: Record<string, number> = {};
        allGsKeys.forEach((gk) => {
          const d = Number(aGs[gk] || 0) - Number(bGs[gk] || 0);
          if (Math.abs(d) > 1e-6) {
            gsDiff[gk] = Number(d.toFixed(6));
          }
        });
        if (Object.keys(gsDiff).length > 0) {
          godownStockDeltas = gsDiff;
        }
      }

      const fields: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rec)) {
        if (k === 'id' || numKeys.includes(k) || (col === 'items' && k === 'godownStock')) {
          continue;
        }
        if (JSON.stringify(prev[k]) !== JSON.stringify(v)) {
          fields[k] = stripHeavyMedia(v);
        }
      }

      if (
        Object.keys(numericDeltas).length > 0 ||
        (godownStockDeltas && Object.keys(godownStockDeltas).length > 0) ||
        Object.keys(fields).length > 0
      ) {
        const patch: NumericEntityPatch = { id, numericDeltas };
        if (godownStockDeltas) patch.godownStockDeltas = godownStockDeltas;
        if (Object.keys(fields).length > 0) patch.fields = fields;
        colPatches.push(patch);
      }
    }

    for (const prev of beforeArr) {
      const id = typeof prev?.id === 'string' ? prev.id : '';
      if (id && !afterMap.has(id)) {
        colDeletes.push(id);
      }
    }

    if (colUpserts.length > 0) {
      upserts[col] = colUpserts;
      hasChange = true;
    }
    if (colPatches.length > 0) {
      numericPatches[col] = colPatches;
      hasChange = true;
    }
    if (colDeletes.length > 0) {
      deletes[col] = colDeletes;
      hasChange = true;
    }
  }

  // 3. Allowed non-privileged scalar fields
  for (const sk of SCALAR_KEYS) {
    const bv = beforeBiz[sk as keyof BusinessProfile];
    const av = afterBiz[sk as keyof BusinessProfile];
    if (JSON.stringify(bv) !== JSON.stringify(av)) {
      scalars[sk] = stripHeavyMedia(av);
      hasChange = true;
    }
  }

  if (!hasChange) return null;
  return {
    v: 1,
    upserts,
    deletes,
    numericPatches,
    scalars,
  };
}

export function applyStaffDeltaToBiz(
  biz: BusinessProfile,
  eventId: string,
  deltaOrJson: BizDeltaPayload | string
): { nextBiz: BusinessProfile; changed: boolean } {
  const appliedIds = biz.appliedStaffEventIds || [];
  if (eventId && appliedIds.includes(eventId)) {
    return { nextBiz: biz, changed: false };
  }

  let delta: BizDeltaPayload | null = null;
  if (typeof deltaOrJson === 'string') {
    try {
      delta = JSON.parse(deltaOrJson) as BizDeltaPayload;
    } catch {
      return { nextBiz: biz, changed: false };
    }
  } else {
    delta = deltaOrJson;
  }
  if (!delta || delta.v !== 1) {
    return { nextBiz: biz, changed: false };
  }

  const next: Record<string, unknown> = { ...biz };

  // 1. Standard ID-keyed upserts & deletes
  for (const col of ID_COLLECTIONS) {
    const colUpserts = delta.upserts?.[col];
    const colDeletes = delta.deletes?.[col];
    if ((!colUpserts || colUpserts.length === 0) && (!colDeletes || colDeletes.length === 0)) {
      continue;
    }
    const delSet = new Set(colDeletes || []);
    const current = (((next[col] as unknown[]) || []) as { id?: string }[]).filter(
      (r) => !r?.id || !delSet.has(r.id)
    );
    const byId = new Map<string, number>();
    current.forEach((r, idx) => {
      if (r?.id) byId.set(r.id, idx);
    });
    for (const u of colUpserts || []) {
      const id = typeof u.id === 'string' ? u.id : '';
      if (!id) continue;
      const existingIdx = byId.get(id);
      if (existingIdx !== undefined) {
        current[existingIdx] = u;
      } else {
        byId.set(id, current.length);
        current.push(u);
      }
    }
    next[col] = current;
  }

  // 2. Concurrent-safe numeric entity upserts, patches & deletes
  for (const col of NUMERIC_ENTITY_COLLECTIONS) {
    const colUpserts = delta.upserts?.[col];
    const colDeletes = delta.deletes?.[col];
    const colPatches = delta.numericPatches?.[col];
    if (
      (!colUpserts || colUpserts.length === 0) &&
      (!colDeletes || colDeletes.length === 0) &&
      (!colPatches || colPatches.length === 0)
    ) {
      continue;
    }

    const delSet = new Set(colDeletes || []);
    const current = (((next[col] as unknown[]) || []) as Record<string, unknown>[]).filter(
      (r) => typeof r?.id !== 'string' || !delSet.has(r.id)
    );
    const byId = new Map<string, number>();
    current.forEach((r, idx) => {
      if (typeof r?.id === 'string') byId.set(r.id, idx);
    });

    for (const u of colUpserts || []) {
      const id = typeof u.id === 'string' ? u.id : '';
      if (!id) continue;
      const existingIdx = byId.get(id);
      if (existingIdx === undefined) {
        const stamped =
          typeof u.updatedAt === 'number' && u.updatedAt > 0
            ? u
            : { ...u, updatedAt: Date.now() };
        byId.set(id, current.length);
        current.push(stamped);
      }
    }

    for (const patch of colPatches || []) {
      const existingIdx = byId.get(patch.id);
      if (existingIdx === undefined) continue;
      const target = { ...current[existingIdx] };
      for (const [nk, d] of Object.entries(patch.numericDeltas || {})) {
        target[nk] = Number((Number(target[nk] || 0) + Number(d || 0)).toFixed(6));
      }
      if (col === 'items' && patch.godownStockDeltas) {
        const nextGs: Record<string, number> = {
          ...((target.godownStock as Record<string, number> | undefined) || {}),
        };
        for (const [gk, gd] of Object.entries(patch.godownStockDeltas)) {
          nextGs[gk] = Number((Number(nextGs[gk] || 0) + Number(gd || 0)).toFixed(6));
        }
        target.godownStock = nextGs;
      }
      if (patch.fields) {
        for (const [fk, fv] of Object.entries(patch.fields)) {
          target[fk] = fv;
        }
      }
      target.updatedAt = Math.max(
        Date.now(),
        typeof target.updatedAt === 'number' ? target.updatedAt + 1 : 0
      );
      current[existingIdx] = target;
    }

    next[col] = current;
  }

  // 3. Scalar keys
  for (const sk of SCALAR_KEYS) {
    if (delta.scalars && Object.prototype.hasOwnProperty.call(delta.scalars, sk)) {
      next[sk] = delta.scalars[sk];
    }
  }

  if (eventId) {
    next.appliedStaffEventIds = [...appliedIds, eventId].slice(-500);
  }

  return { nextBiz: next as unknown as BusinessProfile, changed: true };
}

export function splitCsv(csv: string | undefined): string[] {
  return String(csv || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function hydrateStaffUserFromLink(
  biz: BusinessProfile | undefined,
  link: StaffLinkRecord
): SyncedUserRecord {
  const matched = (biz?.syncedUsers || []).find(
    (u) =>
      (u.email || '').trim().toLowerCase() === link.staffEmail.trim().toLowerCase() ||
      (link.userId && u.userId.toLowerCase() === link.userId.toLowerCase())
  );
  if (matched) return matched;
  const godowns = splitCsv(link.godownsCsv);
  return {
    id: link.linkId,
    name: link.staffName,
    userId: link.userId,
    password: '',
    phone: link.phone,
    email: link.staffEmail,
    roleId: link.roleId,
    roleName: link.roleName,
    allowedBizMode: link.allowedBizMode,
    allowedBizIds: splitCsv(link.allowedBizIdsCsv),
    firmMode: link.firmMode,
    allowedFirmIds: splitCsv(link.allowedFirmIdsCsv),
    businessMode: link.businessMode,
    allowedBusinessUnits: splitCsv(link.allowedBusinessUnitsCsv) as BusinessUnitTag[],
    godownMode: link.godownMode,
    godown: godowns[0] || '',
    godowns,
    active: link.active,
    createdAt: '',
  };
}

export function getAllowedFirmIdsForUser(
  biz: BusinessProfile,
  user: SyncedUserRecord | null | undefined,
  link?: StaffLinkRecord | null
): string[] | null {
  const firmMode = user?.firmMode || link?.firmMode || 'all';
  if (firmMode !== 'specific') return null;
  const ids =
    user?.allowedFirmIds && user.allowedFirmIds.length > 0
      ? user.allowedFirmIds
      : splitCsv(link?.allowedFirmIdsCsv);
  const validIds = ids.filter((fid) =>
    (biz.firms || []).some((f) => f.id === fid)
  );
  return validIds.length > 0 ? validIds : ids;
}

export function getAllowedBusinessUnitsForUser(
  user: SyncedUserRecord | null | undefined,
  link?: StaffLinkRecord | null
): BusinessUnitTag[] | null {
  const mode = user?.businessMode || link?.businessMode || 'all';
  if (mode !== 'specific') return null;
  const units =
    user?.allowedBusinessUnits && user.allowedBusinessUnits.length > 0
      ? user.allowedBusinessUnits
      : (splitCsv(link?.allowedBusinessUnitsCsv) as BusinessUnitTag[]);
  return units.length > 0 ? units : [];
}

export function getAllowedGodownsForUser(
  user: SyncedUserRecord | null | undefined,
  link?: StaffLinkRecord | null
): string[] | null {
  const mode = user?.godownMode || link?.godownMode || 'all';
  if (mode !== 'specific') return null;
  const gList =
    user?.godowns && user.godowns.length > 0
      ? user.godowns
      : user?.godown
        ? [user.godown]
        : splitCsv(link?.godownsCsv);
  return gList;
}

function recordMatchesFirm(
  recFirmId: string | undefined,
  allowedFirmSet: Set<string>,
  defaultFirmId: string | undefined
): boolean {
  const effectiveFirmId = recFirmId || defaultFirmId || '';
  if (!effectiveFirmId) return true;
  return allowedFirmSet.has(effectiveFirmId);
}

function recordMatchesBusinessUnit(
  recUnit: BusinessUnitTag | undefined,
  allowedUnitsSet: Set<BusinessUnitTag>
): boolean {
  const u = recUnit || 'Product Sale';
  return allowedUnitsSet.has(u);
}

export function projectBizForStaffScope(
  rawBiz: BusinessProfile,
  user: SyncedUserRecord | null | undefined,
  link?: StaffLinkRecord | null
): BusinessProfile {
  if (!user && !link) return rawBiz;
  const allowedFirmIds = getAllowedFirmIdsForUser(rawBiz, user, link);
  const allowedUnits = getAllowedBusinessUnitsForUser(user, link);
  const allowedGodowns = getAllowedGodownsForUser(user, link);

  if (!allowedFirmIds && !allowedUnits && !allowedGodowns) {
    return rawBiz;
  }

  let next: BusinessProfile = { ...rawBiz };
  const defaultFirmId =
    rawBiz.firms?.find((f) => f.isDefault)?.id || rawBiz.firms?.[0]?.id;

  if (allowedFirmIds) {
    const firmSet = new Set(allowedFirmIds);
    const filteredFirms = (rawBiz.firms || []).filter((f) => firmSet.has(f.id));
    next.firms = filteredFirms;
    if (filteredFirms.length > 0) {
      next.activeFirmId = firmSet.has(rawBiz.activeFirmId || '')
        ? rawBiz.activeFirmId
        : filteredFirms[0].id;
    }
    next.invoices = (next.invoices || []).filter((inv) =>
      recordMatchesFirm(inv.firmId, firmSet, defaultFirmId)
    );
    next.salesDocs = (next.salesDocs || []).filter((d) =>
      recordMatchesFirm(d.firmId, firmSet, defaultFirmId)
    );
    next.payments = (next.payments || []).filter((p) =>
      recordMatchesFirm(p.firmId, firmSet, defaultFirmId)
    );
    next.expenses = (next.expenses || []).filter((e) =>
      recordMatchesFirm(e.firmId, firmSet, defaultFirmId)
    );
    next.bankTransactions = (next.bankTransactions || []).filter((bt) =>
      recordMatchesFirm(bt.firmId, firmSet, defaultFirmId)
    );
    next.pettyCashTransactions = (next.pettyCashTransactions || []).filter((pt) =>
      recordMatchesFirm(pt.firmId, firmSet, defaultFirmId)
    );
    next.onlineOrders = (next.onlineOrders || []).filter((o) =>
      recordMatchesFirm(o.firmId, firmSet, defaultFirmId)
    );
    next.deliveryCompanyPayments = (next.deliveryCompanyPayments || []).filter((dp) =>
      recordMatchesFirm(dp.firmId, firmSet, defaultFirmId)
    );
    next.travelBookings = (next.travelBookings || []).filter((tb) =>
      recordMatchesFirm(tb.firmId, firmSet, defaultFirmId)
    );
    next.travelPackages = (next.travelPackages || []).filter((tp) =>
      recordMatchesFirm(tp.firmId, firmSet, defaultFirmId)
    );
    next.travelVisaApplications = (next.travelVisaApplications || []).filter((tv) =>
      recordMatchesFirm(tv.firmId, firmSet, defaultFirmId)
    );
  }

  if (allowedUnits) {
    const unitSet = new Set(allowedUnits);
    next.invoices = (next.invoices || []).filter((inv) =>
      recordMatchesBusinessUnit(inv.businessUnit, unitSet)
    );
    next.salesDocs = (next.salesDocs || []).filter((d) =>
      recordMatchesBusinessUnit(d.businessUnit, unitSet)
    );
    if (next.appSettings) {
      next = {
        ...next,
        appSettings: {
          ...next.appSettings,
          general: {
            ...next.appSettings.general,
            travelButton: unitSet.has('Travel Agency')
              ? next.appSettings.general.travelButton
              : false,
            printingPressMode: false,
            restaurantMode: false,
            pizzaShopMode: false,
            pharmacyMode: false,
          },
        },
      };
    }
  }

  if (allowedGodowns) {
    const gSet = new Set(allowedGodowns.map((g) => g.trim().toLowerCase()));
    next.godowns = (rawBiz.godowns || []).filter((g) =>
      gSet.has(g.trim().toLowerCase())
    );
    next.godownDetails = (rawBiz.godownDetails || []).filter((gd) =>
      gSet.has((gd.name || '').trim().toLowerCase())
    );
    next.invoices = (next.invoices || []).filter(
      (inv) => !inv.godown || gSet.has(inv.godown.trim().toLowerCase())
    );
    next.items = (rawBiz.items || []).map((it) => {
      if (!it.godownStock) return it;
      const filteredGs: Record<string, number> = {};
      let sum = 0;
      for (const [gk, qty] of Object.entries(it.godownStock)) {
        if (gSet.has(gk.trim().toLowerCase())) {
          filteredGs[gk] = qty;
          sum += Number(qty || 0);
        }
      }
      return {
        ...it,
        godownStock: filteredGs,
        stock: Object.keys(it.godownStock).length > 0 ? sum : it.stock,
      };
    });
  }

  return next;
}

export function projectDatabaseForStaff(
  rawDb: AppDatabase,
  link: StaffLinkRecord
): { scopedDb: AppDatabase; matchedBiz: BusinessProfile | undefined; staffUser: SyncedUserRecord } {
  const allBiz = rawDb.businesses || [];
  const primaryBiz = allBiz.find((b) => b.id === link.bizId) || allBiz[0];
  const staffUser = hydrateStaffUserFromLink(primaryBiz, link);

  const allowedBizMode = staffUser.allowedBizMode || link.allowedBizMode || 'all';
  const allowedBizIds =
    staffUser.allowedBizIds && staffUser.allowedBizIds.length > 0
      ? staffUser.allowedBizIds
      : splitCsv(link.allowedBizIdsCsv);

  let permittedBusinesses =
    allowedBizMode === 'specific'
      ? allBiz.filter((b) => allowedBizIds.includes(b.id) || b.id === link.bizId)
      : allBiz;
  if (permittedBusinesses.length === 0 && primaryBiz) {
    permittedBusinesses = [primaryBiz];
  }

  const activeId = permittedBusinesses.some((b) => b.id === rawDb.activeBizId)
    ? rawDb.activeBizId
    : permittedBusinesses[0]?.id || rawDb.activeBizId;

  const scopedBusinesses = permittedBusinesses.map((b) =>
    projectBizForStaffScope(b, staffUser, link)
  );

  return {
    scopedDb: {
      ...rawDb,
      activeBizId: activeId,
      businesses: scopedBusinesses,
    },
    matchedBiz: primaryBiz,
    staffUser,
  };
}

export function isReportAllowedForRole(
  role: CustomRoleRecord | undefined,
  roleId: string | undefined,
  reportLabel: string
): boolean {
  if (!roleId) return true;
  if (roleId === 'builtin-secondary-admin') return true;
  if (role && Array.isArray(role.reports)) {
    return role.reports.includes(reportLabel);
  }
  switch (roleId) {
    case 'builtin-salesman':
      return [
        'Sales Report',
        'Day Book',
        'Party Statement',
        'All Parties',
        'Sale Order',
        'Sale Orders Item',
      ].includes(reportLabel);
    case 'builtin-biller':
    case 'builtin-biller-salesman':
      return [
        'Sales Report',
        'Day Book',
        'POS Salesperson Report',
        'Stock Summary',
        'Party Statement',
      ].includes(reportLabel);
    case 'builtin-stock-keeper':
      return [
        'Stock Summary',
        'Stock Detail Report',
        'Low Stock Summary',
        'Stock Summary by Item Category',
        'Item Wise Sale/Purchase',
        'Purchase Report',
      ].includes(reportLabel);
    case 'builtin-expense-manager':
      return ['Expense', 'Expense Category Report', 'Expense (Item) Report', 'Cashflow'].includes(
        reportLabel
      );
    case 'builtin-ca-accountant':
    case 'builtin-ca-edit':
      return true;
    default:
      return true;
  }
}
