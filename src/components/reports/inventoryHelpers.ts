import { BusinessProfile, FirmRecord, InvoiceLine, InvoiceRecord, ItemRecord } from '../../types';
import { matchesFirmFilter, todayStr } from '../../data/store';
import { BusinessModuleSource, getInvoiceBusinessSource, getSalesDocBusinessSource } from './reportUtils';

export function buildCategoryMap(biz: BusinessProfile): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of biz.categories || []) {
    m.set(c.id, c.name);
  }
  return m;
}

export function resolveItemCategoryName(it: ItemRecord, catMap: Map<string, string>): string {
  if (!it.categoryId) return 'Uncategorized';
  return catMap.get(it.categoryId) || it.categoryId || 'Uncategorized';
}

export interface UnifiedCatalogItem {
  id: string;
  name: string;
  code: string;
  businessUnit: BusinessModuleSource;
  categoryName: string;
  unit: string;
  secUnit?: string;
  convRate?: number;
  buyPrice: number;
  sellPrice: number;
  stock: number;
  minStock: number;
  location?: string;
  asOfDate?: string;
  openingPricePerUnit?: number;
  isStockTracked: boolean;
  unitsPerPack?: number;
  packUnitLabel?: string;
  supplierName?: string;
}

function printingUnitLabel(u?: string): string {
  if (u === 'per_sqft') return 'Sq.Ft';
  if (u === 'per_pack') return 'Pack';
  if (u === 'flat_fee') return 'Job';
  return 'Pcs';
}

export function getUnifiedCatalogItems(
  biz: BusinessProfile,
  firmFilter: string,
  firms: FirmRecord[],
  matchesGodown: (g?: string) => boolean,
  businessUnitFilter: 'all' | BusinessModuleSource = 'all'
): UnifiedCatalogItem[] {
  const catMap = buildCategoryMap(biz);
  const items: UnifiedCatalogItem[] = [];
  const seenIds = new Set<string>();

  const matchesBU = (src: BusinessModuleSource) =>
    businessUnitFilter === 'all' || businessUnitFilter === src;

  // 1. Product Sale (General / POS / Retail inventory)
  if (matchesBU('Product Sale')) {
    for (const it of biz.items) {
      if (it.type !== 'product') continue;
      if (!matchesFirmFilter(it, firmFilter, firms)) continue;
      if (!matchesGodown(it.location)) continue;
      seenIds.add(it.id);
      items.push({
        id: it.id,
        name: it.name,
        code: it.code || '',
        businessUnit: 'Product Sale',
        categoryName: resolveItemCategoryName(it, catMap),
        unit: it.unit || 'Pcs',
        secUnit: it.secUnit,
        convRate: it.convRate,
        buyPrice: Number(it.buyPrice) || 0,
        sellPrice: Number(it.sellPrice) || 0,
        stock: Number(it.stock) || 0,
        minStock: Number(it.minStock) || 0,
        location: it.location,
        asOfDate: it.asOfDate,
        openingPricePerUnit: it.openingPricePerUnit,
        isStockTracked: true,
      });
    }
  }

  // 2. Pharmacy (Medicines + Batches tracked in loose units)
  if (matchesBU('Pharmacy')) {
    const batchStats = new Map<
      string,
      { stockUnits: number; latestBuyPerUnit: number; latestSellPerUnit: number; supplierName?: string; createdAt: string }
    >();
    const medUppMap = new Map(
      (biz.pharmacyMedicines || []).map((m) => [m.id, Math.max(1, Number(m.unitsPerPack) || 1)])
    );

    for (const bt of biz.pharmacyBatches || []) {
      const upp = medUppMap.get(bt.medicineId) || 1;
      const buyPerUnit = (Number(bt.purchasePricePerPack) || 0) / upp;
      const sellPerUnit = (Number(bt.salePricePerPack) || 0) / upp;
      const prev = batchStats.get(bt.medicineId);
      if (!prev) {
        batchStats.set(bt.medicineId, {
          stockUnits: Number(bt.stockUnits) || 0,
          latestBuyPerUnit: buyPerUnit,
          latestSellPerUnit: sellPerUnit,
          supplierName: bt.supplierName,
          createdAt: bt.createdAt || '',
        });
      } else {
        prev.stockUnits += Number(bt.stockUnits) || 0;
        if ((bt.createdAt || '') >= prev.createdAt) {
          if (buyPerUnit > 0) prev.latestBuyPerUnit = buyPerUnit;
          if (sellPerUnit > 0) prev.latestSellPerUnit = sellPerUnit;
          if (bt.supplierName) prev.supplierName = bt.supplierName;
          prev.createdAt = bt.createdAt || prev.createdAt;
        }
      }
    }

    for (const med of biz.pharmacyMedicines || []) {
      const upp = Math.max(1, Number(med.unitsPerPack) || 1);
      const bs = batchStats.get(med.id);
      seenIds.add(med.id);
      items.push({
        id: med.id,
        name: med.brandName,
        code: med.barcode || med.genericFormula || '',
        businessUnit: 'Pharmacy',
        categoryName: med.category || 'Pharmacy',
        unit: med.looseUnitLabel || 'Unit',
        secUnit: med.packUnitLabel || 'Pack',
        convRate: upp > 1 ? 1 / upp : undefined,
        buyPrice: bs?.latestBuyPerUnit || 0,
        sellPrice: bs?.latestSellPerUnit || 0,
        stock: bs?.stockUnits || 0,
        minStock: Number(med.minStockUnits) || 0,
        location: med.rackLocation,
        isStockTracked: true,
        unitsPerPack: upp,
        packUnitLabel: med.packUnitLabel || 'Pack',
        supplierName: bs?.supplierName,
      });
    }
  }

  // 3. Restaurant
  if (matchesBU('Restaurant')) {
    for (const m of biz.restaurantMenu || []) {
      if (seenIds.has(m.id)) continue;
      seenIds.add(m.id);
      items.push({
        id: m.id,
        name: m.name,
        code: m.code || '',
        businessUnit: 'Restaurant',
        categoryName: m.category || 'Restaurant Menu',
        unit: 'Portion',
        buyPrice: Number(m.costPrice) || 0,
        sellPrice: Number(m.price) || 0,
        stock: 0,
        minStock: 0,
        isStockTracked: false,
      });
    }
  }

  // 4. Pizza Shop
  if (matchesBU('Pizza Shop')) {
    for (const m of biz.pizzaMenu || []) {
      if (seenIds.has(m.id)) continue;
      seenIds.add(m.id);
      const sp =
        Number(
          m.sizePrices?.Large ??
            m.sizePrices?.Medium ??
            m.sizePrices?.Single ??
            m.sizePrices?.Small ??
            m.sizePrices?.Jumbo ??
            0
        ) || 0;
      items.push({
        id: m.id,
        name: m.name,
        code: m.code || '',
        businessUnit: 'Pizza Shop',
        categoryName: m.category || 'Pizza Menu',
        unit: 'Item',
        buyPrice: Number(m.costPrice) || 0,
        sellPrice: sp,
        stock: 0,
        minStock: 0,
        isStockTracked: false,
      });
    }
  }

  // 5. Printing Press
  if (matchesBU('Printing Press')) {
    for (const s of biz.printingServices || []) {
      if (seenIds.has(s.id)) continue;
      seenIds.add(s.id);
      items.push({
        id: s.id,
        name: s.name,
        code: s.code || '',
        businessUnit: 'Printing Press',
        categoryName: s.category || 'Printing & Graphic',
        unit: printingUnitLabel(s.pricingUnit),
        buyPrice: Number(s.costPrice) || 0,
        sellPrice: Number(s.unitPrice) || 0,
        stock: 0,
        minStock: 0,
        isStockTracked: false,
      });
    }
  }

  // 6. Travel Agency
  if (matchesBU('Travel Agency')) {
    for (const pkg of biz.travelPackages || []) {
      const id = `travel_pkg_${pkg.id}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      items.push({
        id,
        name: pkg.packageName,
        code: pkg.mode === 'by_air' ? 'AIR' : 'BUS',
        businessUnit: 'Travel Agency',
        categoryName: 'Travel Package',
        unit: 'Pkg',
        buyPrice: Number(pkg.totalCostPrice) || 0,
        sellPrice: Number(pkg.totalSalePrice) || 0,
        stock: 0,
        minStock: 0,
        isStockTracked: false,
      });
    }
  }

  return items;
}

function buildModuleLookups(biz: BusinessProfile) {
  const restById = new Map((biz.restaurantMenu || []).map((m) => [m.id, m]));
  const restByLinkedId = new Map(
    (biz.restaurantMenu || []).filter((m) => m.linkedItemId).map((m) => [m.linkedItemId!, m])
  );
  const restByName = new Map(
    (biz.restaurantMenu || []).map((m) => [m.name.trim().toLowerCase(), m])
  );

  const pizzaById = new Map((biz.pizzaMenu || []).map((m) => [m.id, m]));
  const pizzaByName = new Map(
    (biz.pizzaMenu || []).map((m) => [m.name.trim().toLowerCase(), m])
  );

  const printById = new Map((biz.printingServices || []).map((s) => [s.id, s]));
  const printByName = new Map(
    (biz.printingServices || []).map((s) => [s.name.trim().toLowerCase(), s])
  );

  const medById = new Map((biz.pharmacyMedicines || []).map((m) => [m.id, m]));
  const prodById = new Map(biz.items.map((i) => [i.id, i]));
  const catMap = buildCategoryMap(biz);

  return {
    restById,
    restByLinkedId,
    restByName,
    pizzaById,
    pizzaByName,
    printById,
    printByName,
    medById,
    prodById,
    catMap,
  };
}

export interface ResolvedInvoiceLine {
  catalogId: string;
  name: string;
  categoryName: string;
  businessUnit: BusinessModuleSource;
  qty: number;
  unit: string;
  unitPrice: number;
  unitCost: number;
  total: number;
  taxAmt: number;
  isStockTracked: boolean;
}

export function resolveInvoiceLineIdentity(
  inv: InvoiceRecord,
  line: InvoiceLine,
  biz: BusinessProfile,
  lookups = buildModuleLookups(biz)
): ResolvedInvoiceLine {
  const src = getInvoiceBusinessSource(inv, biz);
  const rawQty = Number(line.qty) || 0;
  const total = Number(line.total) || 0;
  const taxAmt = Number(line.taxAmt) || 0;

  if (src === 'Pharmacy') {
    const med = lookups.medById.get(line.itemId);
    const upp = Math.max(1, Number(med?.unitsPerPack) || 1);
    const ps = biz.pharmacySales?.find((s) => s.linkedInvoiceId === inv.id);
    if (inv.type === 'sale' && ps) {
      const psLine = ps.lines.find(
        (pl) =>
          pl.medicineId === line.itemId &&
          (Math.abs(pl.lineTotal - total) < 0.05 || Math.abs(pl.qtyEntered - rawQty) < 0.01)
      ) || ps.lines.find((pl) => pl.medicineId === line.itemId);
      if (psLine) {
        const units = Number(psLine.unitsDeducted) || rawQty;
        const unitCost = Number(psLine.costPerUnit) || 0;
        return {
          catalogId: med?.id || line.itemId || `ph_${psLine.brandName}`,
          name: med?.brandName || psLine.brandName || line.name,
          categoryName: med?.category || 'Pharmacy',
          businessUnit: 'Pharmacy',
          qty: units,
          unit: med?.looseUnitLabel || 'Unit',
          unitPrice: units > 0 ? total / units : Number(psLine.unitPrice) || 0,
          unitCost,
          total,
          taxAmt,
          isStockTracked: true,
        };
      }
    }
    const isPackUnit =
      med &&
      (line.unit || '').trim().toLowerCase() === (med.packUnitLabel || 'pack').trim().toLowerCase();
    const qtyInLoose = isPackUnit ? rawQty * upp : rawQty;
    const bt = (biz.pharmacyBatches || []).find((b) => b.medicineId === line.itemId);
    const fallbackCostPerUnit = bt ? (Number(bt.purchasePricePerPack) || 0) / upp : 0;
    const unitPrice = qtyInLoose > 0 ? total / qtyInLoose : (Number(line.price) || 0) / (isPackUnit ? upp : 1);
    const linePurRate =
      inv.type === 'purchase'
        ? qtyInLoose > 0
          ? (Number(line.price) || total / Math.max(1, rawQty)) / (isPackUnit ? upp : 1)
          : fallbackCostPerUnit
        : fallbackCostPerUnit;

    return {
      catalogId: med?.id || line.itemId || `ph_${line.name}`,
      name: med?.brandName || line.name || 'Medicine',
      categoryName: med?.category || 'Pharmacy',
      businessUnit: 'Pharmacy',
      qty: qtyInLoose,
      unit: med?.looseUnitLabel || line.unit || 'Unit',
      unitPrice,
      unitCost: linePurRate,
      total,
      taxAmt,
      isStockTracked: true,
    };
  }

  if (src === 'Restaurant') {
    const ord = biz.restaurantOrders?.find((o) => o.linkedInvoiceId === inv.id);
    const baseName = (line.name || '').split(' (')[0].trim().toLowerCase();
    const ordLine = ord?.items.find(
      (oi) =>
        (oi.linkedItemId && oi.linkedItemId === line.itemId) ||
        oi.name.trim().toLowerCase() === baseName ||
        (line.name || '').toLowerCase().startsWith(oi.name.trim().toLowerCase())
    );
    const menu =
      (ordLine && lookups.restById.get(ordLine.menuItemId)) ||
      lookups.restById.get(line.itemId) ||
      lookups.restByLinkedId.get(line.itemId) ||
      lookups.restByName.get(baseName);

    const isCharge =
      (line.unit || '').toUpperCase() === 'CHG' ||
      /^(service charge|packaging|delivery fee)/i.test(line.name || '');

    const catalogId = menu?.id || (isCharge ? 'rest_charges' : `rest_${baseName || line.itemId || 'item'}`);
    const unitCost = Number(ordLine?.costPrice ?? menu?.costPrice ?? 0) || 0;
    return {
      catalogId,
      name: menu?.name || (isCharge ? 'Restaurant Service / Packaging / Delivery' : line.name || 'Dish'),
      categoryName: menu?.category || (isCharge ? 'Service & Delivery Fees' : 'Restaurant'),
      businessUnit: 'Restaurant',
      qty: rawQty,
      unit: line.unit || 'Portion',
      unitPrice: Number(line.price) || 0,
      unitCost,
      total,
      taxAmt,
      isStockTracked: false,
    };
  }

  if (src === 'Pizza Shop') {
    if (line.itemId === 'pizza_delivery_fee') {
      return {
        catalogId: 'pizza_delivery_fee',
        name: 'Pizza Delivery Fee',
        categoryName: 'Delivery Charges',
        businessUnit: 'Pizza Shop',
        qty: rawQty || 1,
        unit: 'CHG',
        unitPrice: Number(line.price) || total,
        unitCost: 0,
        total,
        taxAmt,
        isStockTracked: false,
      };
    }
    const ord = biz.pizzaOrders?.find((o) => o.linkedInvoiceId === inv.id);
    const baseName = (line.name || '').split(' (')[0].trim().toLowerCase();
    const ordLine = ord?.items.find(
      (oi) => oi.menuItemId === line.itemId || oi.name.trim().toLowerCase() === baseName
    );
    const menu =
      lookups.pizzaById.get(ordLine?.menuItemId || line.itemId) ||
      lookups.pizzaByName.get(baseName);
    const catalogId = menu?.id || line.itemId || `pizza_${baseName || 'item'}`;
    const unitCost = Number(ordLine?.costPrice ?? menu?.costPrice ?? 0) || 0;
    return {
      catalogId,
      name: menu?.name || line.name || 'Pizza Item',
      categoryName: menu?.category || 'Pizza Shop',
      businessUnit: 'Pizza Shop',
      qty: rawQty,
      unit: line.unit || 'Item',
      unitPrice: Number(line.price) || 0,
      unitCost,
      total,
      taxAmt,
      isStockTracked: false,
    };
  }

  if (src === 'Printing Press') {
    const job = biz.printingJobs?.find((j) => j.linkedInvoiceId === inv.id);
    const cleanId = line.itemId || '';
    const isDesign = cleanId.startsWith('design_');
    const isFinish = cleanId.startsWith('finish_');
    const svc =
      lookups.printById.get(job?.serviceId || cleanId) ||
      lookups.printByName.get((job?.serviceName || line.name || '').trim().toLowerCase());

    const catalogId = isDesign
      ? 'print_design_fee'
      : isFinish
        ? 'print_finishing_fee'
        : svc?.id || (job?.serviceId ? job.serviceId : `print_item_${(job?.serviceName || line.name || 'job').trim().toLowerCase()}`);

    const matCost =
      !isDesign && !isFinish
        ? job && rawQty > 0
          ? (Number(job.materialCost) || 0) / rawQty
          : Number(svc?.costPrice || 0)
        : 0;

    return {
      catalogId,
      name: isDesign
        ? 'Graphic Design Fee'
        : isFinish
          ? 'Finishing & Binding Add-on'
          : svc?.name || job?.serviceName || line.name || 'Printing Service',
      categoryName: isDesign
        ? 'Graphic Design'
        : isFinish
          ? 'Binding & Finishing'
          : svc?.category || job?.category || 'Printing & Graphic',
      businessUnit: 'Printing Press',
      qty: rawQty,
      unit: line.unit || printingUnitLabel(svc?.pricingUnit),
      unitPrice: Number(line.price) || 0,
      unitCost: matCost,
      total,
      taxAmt,
      isStockTracked: false,
    };
  }

  if (src === 'Travel Agency') {
    const tb = biz.travelBookings?.find((t) => t.linkedInvoiceId === inv.id);
    const pkgId = tb?.booking?.packageId || inv.travelBooking?.packageId;
    const pkg = pkgId ? (biz.travelPackages || []).find((p) => p.id === pkgId) : undefined;
    const label =
      pkg?.packageName ||
      tb?.booking?.serviceCategory ||
      inv.travelBooking?.serviceCategory ||
      line.name ||
      'Travel Service';
    const catalogId = pkg ? `travel_pkg_${pkg.id}` : `travel_srv_${label.trim().toLowerCase()}`;
    const totalCost =
      Number(tb?.costAmount) ||
      Number(pkg?.totalCostPrice) ||
      0;
    const lineCount = Math.max(1, inv.lines.length);
    const unitCost = rawQty > 0 ? totalCost / lineCount / rawQty : 0;

    return {
      catalogId,
      name: label,
      categoryName: pkg ? 'Travel Package' : tb?.booking?.serviceCategory || inv.travelBooking?.serviceCategory || 'Travel Agency',
      businessUnit: 'Travel Agency',
      qty: rawQty || 1,
      unit: line.unit || 'SRV',
      unitPrice: Number(line.price) || total,
      unitCost,
      total,
      taxAmt,
      isStockTracked: false,
    };
  }

  // Default: Product Sale
  const prod = lookups.prodById.get(line.itemId);
  return {
    catalogId: prod?.id || line.itemId || `prod_${(line.name || 'item').toLowerCase()}`,
    name: prod?.name || line.name || 'Item',
    categoryName: prod ? resolveItemCategoryName(prod, lookups.catMap) : 'Uncategorized',
    businessUnit: 'Product Sale',
    qty: rawQty,
    unit: line.unit || prod?.unit || 'Pcs',
    unitPrice: Number(line.price) || 0,
    unitCost: Number(prod?.buyPrice) || 0,
    total,
    taxAmt,
    isStockTracked: true,
  };
}

export function getStockAsOnDateMap(
  biz: BusinessProfile,
  asOnDate: string,
  firmFilter: string,
  firms: FirmRecord[],
  matchesGodown: (g?: string) => boolean,
  businessUnitFilter: 'all' | BusinessModuleSource = 'all'
): Map<string, number> {
  const targetDate = asOnDate || todayStr();
  const stockMap = new Map<string, number>();
  const catalog = getUnifiedCatalogItems(biz, firmFilter, firms, matchesGodown, businessUnitFilter);
  const lookups = buildModuleLookups(biz);

  for (const it of catalog) {
    if (it.isStockTracked) {
      stockMap.set(it.id, Number(it.stock) || 0);
    }
  }

  for (const inv of biz.invoices) {
    if (inv.status === 'Cancelled') continue;
    if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
    if (!matchesGodown(inv.godown)) continue;
    if (!inv.date || inv.date <= targetDate) continue;

    for (const line of inv.lines) {
      const res = resolveInvoiceLineIdentity(inv, line, biz, lookups);
      if (!stockMap.has(res.catalogId)) continue;
      const cur = stockMap.get(res.catalogId) || 0;
      if (inv.type === 'sale') stockMap.set(res.catalogId, cur + res.qty);
      else stockMap.set(res.catalogId, cur - res.qty);
    }
  }

  for (const doc of biz.salesDocs || []) {
    if (doc.status === 'Cancelled') continue;
    if (doc.docType !== 'sale_return' && doc.docType !== 'purchase_return') continue;
    if (!matchesFirmFilter(doc, firmFilter, firms)) continue;
    if (!matchesGodown(doc.godown)) continue;
    if (!doc.date || doc.date <= targetDate) continue;

    for (const line of doc.lines) {
      if (!stockMap.has(line.itemId)) continue;
      const q = Number(line.qty) || 0;
      const cur = stockMap.get(line.itemId) || 0;
      if (doc.docType === 'sale_return') stockMap.set(line.itemId, cur - q);
      else stockMap.set(line.itemId, cur + q);
    }
  }

  return stockMap;
}

export interface ItemPeriodStat {
  item: UnifiedCatalogItem;
  businessUnit: BusinessModuleSource;
  categoryName: string;
  openingQty: number;
  openingValue: number;
  purQty: number;
  purValue: number;
  purRetQty: number;
  purRetValue: number;
  saleQty: number;
  saleValue: number;
  saleRetQty: number;
  saleRetValue: number;
  closingQty: number;
  closingValue: number;
  directCost: number;
  taxPayable: number;
  taxReceivable: number;
  netPnl: number;
}

export function computeItemPeriodStats(
  biz: BusinessProfile,
  startDate: string,
  endDate: string,
  firmFilter: string,
  firms: FirmRecord[],
  matchesGodown: (g?: string) => boolean,
  salespersonFilter = 'all',
  businessUnitFilter: 'all' | BusinessModuleSource = 'all'
): ItemPeriodStat[] {
  const closingTarget = endDate || todayStr();
  const closingMap = getStockAsOnDateMap(
    biz,
    closingTarget,
    firmFilter,
    firms,
    matchesGodown,
    businessUnitFilter
  );
  const catalog = getUnifiedCatalogItems(
    biz,
    firmFilter,
    firms,
    matchesGodown,
    businessUnitFilter
  );
  const lookups = buildModuleLookups(biz);

  const statsMap = new Map<string, ItemPeriodStat>();

  const ensureStat = (item: UnifiedCatalogItem): ItemPeriodStat => {
    const existing = statsMap.get(item.id);
    if (existing) return existing;
    const closingQty = item.isStockTracked ? (closingMap.get(item.id) ?? item.stock) : 0;
    const buy = Number(item.buyPrice) || 0;
    const created: ItemPeriodStat = {
      item,
      businessUnit: item.businessUnit,
      categoryName: item.categoryName,
      openingQty: closingQty,
      openingValue: closingQty * buy,
      purQty: 0,
      purValue: 0,
      purRetQty: 0,
      purRetValue: 0,
      saleQty: 0,
      saleValue: 0,
      saleRetQty: 0,
      saleRetValue: 0,
      closingQty,
      closingValue: closingQty * buy,
      directCost: 0,
      taxPayable: 0,
      taxReceivable: 0,
      netPnl: 0,
    };
    statsMap.set(item.id, created);
    return created;
  };

  for (const it of catalog) {
    ensureStat(it);
  }

  const inRange = (d: string) => {
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const matchesBU = (src: BusinessModuleSource) =>
    businessUnitFilter === 'all' || businessUnitFilter === src;

  for (const inv of biz.invoices) {
    if (inv.status === 'Cancelled') continue;
    if (!matchesFirmFilter(inv, firmFilter, firms)) continue;
    if (!matchesGodown(inv.godown)) continue;
    if (!inRange(inv.date)) continue;
    const src = getInvoiceBusinessSource(inv, biz);
    if (!matchesBU(src)) continue;
    if (salespersonFilter !== 'all' && inv.type === 'sale') {
      if ((inv.salesperson || 'Unassigned') !== salespersonFilter) continue;
    }

    for (const line of inv.lines) {
      const res = resolveInvoiceLineIdentity(inv, line, biz, lookups);
      const st = ensureStat({
        id: res.catalogId,
        name: res.name,
        code: '',
        businessUnit: res.businessUnit,
        categoryName: res.categoryName,
        unit: res.unit,
        buyPrice: res.unitCost,
        sellPrice: res.unitPrice,
        stock: 0,
        minStock: 0,
        isStockTracked: res.isStockTracked,
      });

      if (inv.type === 'sale') {
        st.saleQty += res.qty;
        st.saleValue += res.total;
        st.taxPayable += res.taxAmt;
        st.directCost += res.unitCost * res.qty;
      } else {
        st.purQty += res.qty;
        st.purValue += res.total;
        st.taxReceivable += res.taxAmt;
      }
    }
  }

  for (const doc of biz.salesDocs || []) {
    if (doc.status === 'Cancelled') continue;
    if (doc.docType !== 'sale_return' && doc.docType !== 'purchase_return') continue;
    if (!matchesFirmFilter(doc, firmFilter, firms)) continue;
    if (!matchesGodown(doc.godown)) continue;
    if (!inRange(doc.date)) continue;
    const src = getSalesDocBusinessSource(doc, biz);
    if (!matchesBU(src)) continue;

    for (const line of doc.lines) {
      const st = statsMap.get(line.itemId);
      if (!st) continue;
      const q = Number(line.qty) || 0;
      const val = Number(line.total) || 0;
      if (doc.docType === 'sale_return') {
        st.saleRetQty += q;
        st.saleRetValue += val;
      } else {
        st.purRetQty += q;
        st.purRetValue += val;
      }
    }
  }

  // Include Unbilled active orders / bookings for service & F&B modules when user filter is 'all'
  if (salespersonFilter === 'all') {
    if (matchesBU('Restaurant')) {
      for (const ro of biz.restaurantOrders || []) {
        if (ro.status === 'cancelled' || ro.linkedInvoiceId || !inRange(ro.date)) continue;
        if ((Number(ro.grandTotal) || 0) <= 0) continue;
        for (const oi of ro.items) {
          const menu = lookups.restById.get(oi.menuItemId) || lookups.restByName.get(oi.name.trim().toLowerCase());
          const cid = menu?.id || `rest_${oi.name.trim().toLowerCase()}`;
          const uc = Number(oi.costPrice ?? menu?.costPrice ?? 0) || 0;
          const st = ensureStat({
            id: cid,
            name: menu?.name || oi.name,
            code: menu?.code || '',
            businessUnit: 'Restaurant',
            categoryName: menu?.category || 'Restaurant Menu',
            unit: 'Portion',
            buyPrice: uc,
            sellPrice: Number(oi.price) || 0,
            stock: 0,
            minStock: 0,
            isStockTracked: false,
          });
          st.saleQty += Number(oi.qty) || 0;
          st.saleValue += (Number(oi.price) || 0) * (Number(oi.qty) || 0);
          st.directCost += uc * (Number(oi.qty) || 0);
        }
      }
    }

    if (matchesBU('Pizza Shop')) {
      for (const po of biz.pizzaOrders || []) {
        if (po.stage === 'cancelled' || po.linkedInvoiceId || !inRange(po.date)) continue;
        if ((Number(po.grandTotal) || 0) <= 0) continue;
        for (const oi of po.items) {
          const menu = lookups.pizzaById.get(oi.menuItemId) || lookups.pizzaByName.get(oi.name.trim().toLowerCase());
          const cid = menu?.id || oi.menuItemId || `pizza_${oi.name.trim().toLowerCase()}`;
          const uc = Number(oi.costPrice ?? menu?.costPrice ?? 0) || 0;
          const st = ensureStat({
            id: cid,
            name: menu?.name || oi.name,
            code: menu?.code || '',
            businessUnit: 'Pizza Shop',
            categoryName: menu?.category || oi.category || 'Pizza Menu',
            unit: 'Item',
            buyPrice: uc,
            sellPrice: Number(oi.unitPrice) || 0,
            stock: 0,
            minStock: 0,
            isStockTracked: false,
          });
          st.saleQty += Number(oi.qty) || 0;
          st.saleValue += (Number(oi.unitPrice) || 0) * (Number(oi.qty) || 0);
          st.directCost += uc * (Number(oi.qty) || 0);
        }
      }
    }

    if (matchesBU('Printing Press')) {
      for (const pj of biz.printingJobs || []) {
        if (pj.stage === 'cancelled' || pj.linkedInvoiceId || !inRange(pj.date)) continue;
        if ((Number(pj.grandTotal) || 0) <= 0) continue;
        const svc =
          (pj.serviceId && lookups.printById.get(pj.serviceId)) ||
          lookups.printByName.get(pj.serviceName.trim().toLowerCase());
        const cid = svc?.id || pj.serviceId || `print_item_${pj.serviceName.trim().toLowerCase()}`;
        const st = ensureStat({
          id: cid,
          name: svc?.name || pj.serviceName,
          code: svc?.code || '',
          businessUnit: 'Printing Press',
          categoryName: svc?.category || pj.category || 'Printing & Graphic',
          unit: printingUnitLabel(pj.pricingUnit),
          buyPrice: Number(svc?.costPrice || 0),
          sellPrice: Number(pj.unitRate) || 0,
          stock: 0,
          minStock: 0,
          isStockTracked: false,
        });
        st.saleQty += Number(pj.qty) || 1;
        st.saleValue += Number(pj.grandTotal) || 0;
        st.taxPayable += Number(pj.taxAmt) || 0;
        st.directCost += Number(pj.materialCost) || 0;
      }
    }

    if (matchesBU('Travel Agency')) {
      for (const tb of biz.travelBookings || []) {
        if (tb.status === 'Cancelled' || tb.linkedInvoiceId || !inRange(tb.date)) continue;
        if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
        const pkgId = tb.booking?.packageId;
        const pkg = pkgId ? (biz.travelPackages || []).find((p) => p.id === pkgId) : undefined;
        const label = pkg?.packageName || tb.booking?.serviceCategory || 'Travel Service';
        const cid = pkg ? `travel_pkg_${pkg.id}` : `travel_srv_${label.trim().toLowerCase()}`;
        const st = ensureStat({
          id: cid,
          name: label,
          code: '',
          businessUnit: 'Travel Agency',
          categoryName: pkg ? 'Travel Package' : tb.booking?.serviceCategory || 'Travel Agency',
          unit: 'SRV',
          buyPrice: Number(tb.costAmount) || 0,
          sellPrice: Number(tb.totalAmount) || 0,
          stock: 0,
          minStock: 0,
          isStockTracked: false,
        });
        st.saleQty += 1;
        st.saleValue += Number(tb.totalAmount) || 0;
        st.directCost += Number(tb.costAmount) || 0;
      }

      for (const sb of biz.travelSupplierBills || []) {
        if (!inRange(sb.date)) continue;
        const label = `Travel Supplier — ${sb.category.toUpperCase()}`;
        const cid = `travel_sup_${sb.category}`;
        const st = ensureStat({
          id: cid,
          name: label,
          code: 'SUP',
          businessUnit: 'Travel Agency',
          categoryName: 'Travel Supplier Purchases',
          unit: 'Bill',
          buyPrice: Number(sb.totalCost) || 0,
          sellPrice: 0,
          stock: 0,
          minStock: 0,
          isStockTracked: false,
        });
        st.purQty += Number(sb.qtyCount) || 1;
        st.purValue += Number(sb.totalCost) || 0;
      }
    }
  }

  for (const st of statsMap.values()) {
    const buy = Number(st.item.buyPrice) || 0;
    if (st.item.isStockTracked) {
      st.openingQty = st.closingQty - st.purQty + st.purRetQty + st.saleQty - st.saleRetQty;
      st.openingValue = st.openingQty * buy;
      st.closingValue = st.closingQty * buy;
      st.netPnl =
        (st.saleValue - st.saleRetValue) -
        (st.purValue - st.purRetValue) -
        st.openingValue +
        st.closingValue +
        st.taxReceivable -
        st.taxPayable;
    } else {
      st.openingQty = 0;
      st.openingValue = 0;
      st.closingQty = 0;
      st.closingValue = 0;
      st.netPnl =
        (st.saleValue - st.saleRetValue) -
        st.directCost -
        (st.purValue - st.purRetValue) +
        st.taxReceivable -
        st.taxPayable;
    }
  }

  return Array.from(statsMap.values()).sort((a, b) => a.item.name.localeCompare(b.item.name));
}

export interface PurchaseBillLot {
  lotId: string;
  invId: string;
  invNo: string;
  date: string;
  businessUnit: BusinessModuleSource;
  partyId: string;
  partyName: string;
  itemId: string;
  itemName: string;
  itemCode: string;
  unit: string;
  origQty: number;
  soldQty: number;
  remQty: number;
  rate: number;
  purchaseAmt: number;
  soldAmtAtPurchaseRate: number;
  availableAmtAtPurchaseRate: number;
  isOpening?: boolean;
}

export interface SaleLineFifoDetail {
  invId: string;
  invNo: string;
  date: string;
  businessUnit: BusinessModuleSource;
  partyName: string;
  itemId: string;
  itemName: string;
  qty: number;
  saleAmtInclTax: number;
  taxAmt: number;
  fifoCost: number;
  grossProfit: number;
  incomplete: boolean;
}

export function buildFifoAndBillTracking(
  biz: BusinessProfile,
  firmFilter: string,
  firms: FirmRecord[],
  matchesGodown: (g?: string) => boolean,
  businessUnitFilter: 'all' | BusinessModuleSource = 'all'
): {
  billLots: PurchaseBillLot[];
  saleLines: SaleLineFifoDetail[];
  purchaseBills: InvoiceRecord[];
} {
  const lookups = buildModuleLookups(biz);
  const catalog = getUnifiedCatalogItems(
    biz,
    firmFilter,
    firms,
    matchesGodown,
    businessUnitFilter
  );
  const catalogById = new Map(catalog.map((c) => [c.id, c]));

  const matchesBU = (src: BusinessModuleSource) =>
    businessUnitFilter === 'all' || businessUnitFilter === src;

  const relevantInvoices = biz.invoices
    .filter(
      (inv) =>
        inv.status !== 'Cancelled' &&
        matchesFirmFilter(inv, firmFilter, firms) &&
        matchesGodown(inv.godown) &&
        matchesBU(getInvoiceBusinessSource(inv, biz))
    )
    .sort((a, b) => `${a.date} ${a.time || '00:00'}`.localeCompare(`${b.date} ${b.time || '00:00'}`));

  const purchaseBills = relevantInvoices.filter((i) => i.type === 'purchase');

  // Determine net recorded movement per stock-tracked item to derive initial opening lot
  const netRecorded = new Map<string, number>();
  for (const inv of relevantInvoices) {
    for (const line of inv.lines) {
      const res = resolveInvoiceLineIdentity(inv, line, biz, lookups);
      netRecorded.set(
        res.catalogId,
        (netRecorded.get(res.catalogId) || 0) + (inv.type === 'purchase' ? res.qty : -res.qty)
      );
    }
  }
  for (const doc of biz.salesDocs || []) {
    if (doc.status === 'Cancelled') continue;
    if (doc.docType !== 'sale_return' && doc.docType !== 'purchase_return') continue;
    if (!matchesFirmFilter(doc, firmFilter, firms) || !matchesGodown(doc.godown)) continue;
    if (!matchesBU(getSalesDocBusinessSource(doc, biz))) continue;
    for (const line of doc.lines) {
      const q = Number(line.qty) || 0;
      netRecorded.set(
        line.itemId,
        (netRecorded.get(line.itemId) || 0) + (doc.docType === 'sale_return' ? q : -q)
      );
    }
  }

  const lotsByItem = new Map<string, PurchaseBillLot[]>();
  const allPurchaseLots: PurchaseBillLot[] = [];

  for (const it of catalog) {
    if (!it.isStockTracked) continue;
    const initQty = Math.max(0, (Number(it.stock) || 0) - (netRecorded.get(it.id) || 0));
    if (initQty > 0) {
      const openRate = Number(it.openingPricePerUnit || it.buyPrice || 0);
      const openLot: PurchaseBillLot = {
        lotId: `OPEN_${it.id}`,
        invId: 'OPENING',
        invNo: 'OPENING',
        date: it.asOfDate || '1970-01-01',
        businessUnit: it.businessUnit,
        partyId: 'OPENING',
        partyName: 'Opening Stock',
        itemId: it.id,
        itemName: it.name,
        itemCode: it.code,
        unit: it.unit,
        origQty: initQty,
        soldQty: 0,
        remQty: initQty,
        rate: openRate,
        purchaseAmt: initQty * openRate,
        soldAmtAtPurchaseRate: 0,
        availableAmtAtPurchaseRate: initQty * openRate,
        isOpening: true,
      };
      lotsByItem.set(it.id, [openLot]);
    }
  }

  const saleLines: SaleLineFifoDetail[] = [];

  for (const inv of relevantInvoices) {
    const src = getInvoiceBusinessSource(inv, biz);
    if (inv.type === 'purchase') {
      for (let idx = 0; idx < inv.lines.length; idx++) {
        const line = inv.lines[idx];
        const res = resolveInvoiceLineIdentity(inv, line, biz, lookups);
        if (res.qty <= 0) continue;
        const it = catalogById.get(res.catalogId);
        const unitRate = res.qty > 0 ? res.total / res.qty : res.unitCost || Number(it?.buyPrice || 0);
        const lot: PurchaseBillLot = {
          lotId: `${inv.id}_${idx}`,
          invId: inv.id,
          invNo: inv.invNo,
          date: inv.date,
          businessUnit: src,
          partyId: inv.partyId,
          partyName: inv.partyName || 'Supplier',
          itemId: res.catalogId,
          itemName: res.name,
          itemCode: it?.code || '',
          unit: res.unit,
          origQty: res.qty,
          soldQty: 0,
          remQty: res.qty,
          rate: unitRate,
          purchaseAmt: res.total || res.qty * unitRate,
          soldAmtAtPurchaseRate: 0,
          availableAmtAtPurchaseRate: res.total || res.qty * unitRate,
          isOpening: false,
        };
        const arr = lotsByItem.get(res.catalogId) || [];
        arr.push(lot);
        lotsByItem.set(res.catalogId, arr);
        allPurchaseLots.push(lot);
      }
    } else if (inv.type === 'sale') {
      for (const line of inv.lines) {
        const res = resolveInvoiceLineIdentity(inv, line, biz, lookups);
        if (res.qty <= 0) continue;
        const it = catalogById.get(res.catalogId);
        const fallbackBuy = res.unitCost || Number(it?.buyPrice || 0);

        let fifoCost = 0;
        let incomplete = false;

        if (res.isStockTracked) {
          const arr = lotsByItem.get(res.catalogId) || [];
          let remainingToConsume = res.qty;
          for (const lot of arr) {
            if (remainingToConsume <= 0) break;
            if (lot.remQty <= 0) continue;
            if (!lot.isOpening && lot.date > inv.date) continue;
            const take = Math.min(remainingToConsume, lot.remQty);
            lot.remQty -= take;
            lot.soldQty += take;
            lot.soldAmtAtPurchaseRate = lot.soldQty * lot.rate;
            lot.availableAmtAtPurchaseRate = lot.remQty * lot.rate;
            fifoCost += take * lot.rate;
            remainingToConsume -= take;
          }
          if (remainingToConsume > 0) {
            if (fallbackBuy <= 0) incomplete = true;
            fifoCost += remainingToConsume * fallbackBuy;
          }
        } else {
          if (fallbackBuy <= 0 && res.catalogId !== 'pizza_delivery_fee' && res.catalogId !== 'rest_charges') {
            incomplete = true;
          }
          fifoCost = fallbackBuy * res.qty;
        }

        saleLines.push({
          invId: inv.id,
          invNo: inv.invNo,
          date: inv.date,
          businessUnit: src,
          partyName: inv.partyName || 'Cash Sale',
          itemId: res.catalogId,
          itemName: res.name,
          qty: res.qty,
          saleAmtInclTax: res.total,
          taxAmt: res.taxAmt,
          fifoCost,
          grossProfit: res.total - res.taxAmt - fifoCost,
          incomplete,
        });
      }
    }
  }

  // Unbilled module orders / bookings into saleLines (FIFO Gross Profit view)
  if (matchesBU('Restaurant')) {
    for (const ro of biz.restaurantOrders || []) {
      if (ro.status === 'cancelled' || ro.linkedInvoiceId || (Number(ro.grandTotal) || 0) <= 0) continue;
      for (const oi of ro.items) {
        const menu = lookups.restById.get(oi.menuItemId) || lookups.restByName.get(oi.name.trim().toLowerCase());
        const cid = menu?.id || `rest_${oi.name.trim().toLowerCase()}`;
        const uc = Number(oi.costPrice ?? menu?.costPrice ?? 0) || 0;
        const amt = (Number(oi.price) || 0) * (Number(oi.qty) || 0);
        const cost = uc * (Number(oi.qty) || 0);
        saleLines.push({
          invId: `ro_${ro.id}`,
          invNo: ro.orderNo,
          date: ro.date,
          businessUnit: 'Restaurant',
          partyName: ro.customerName || 'Walk-in Guest',
          itemId: cid,
          itemName: menu?.name || oi.name,
          qty: Number(oi.qty) || 0,
          saleAmtInclTax: amt,
          taxAmt: 0,
          fifoCost: cost,
          grossProfit: amt - cost,
          incomplete: uc <= 0,
        });
      }
    }
  }

  if (matchesBU('Pizza Shop')) {
    for (const po of biz.pizzaOrders || []) {
      if (po.stage === 'cancelled' || po.linkedInvoiceId || (Number(po.grandTotal) || 0) <= 0) continue;
      for (const oi of po.items) {
        const menu = lookups.pizzaById.get(oi.menuItemId) || lookups.pizzaByName.get(oi.name.trim().toLowerCase());
        const cid = menu?.id || oi.menuItemId || `pizza_${oi.name.trim().toLowerCase()}`;
        const uc = Number(oi.costPrice ?? menu?.costPrice ?? 0) || 0;
        const amt = (Number(oi.unitPrice) || 0) * (Number(oi.qty) || 0);
        const cost = uc * (Number(oi.qty) || 0);
        saleLines.push({
          invId: `po_${po.id}`,
          invNo: po.orderNo,
          date: po.date,
          businessUnit: 'Pizza Shop',
          partyName: po.customerName || 'Walk-in Guest',
          itemId: cid,
          itemName: menu?.name || oi.name,
          qty: Number(oi.qty) || 0,
          saleAmtInclTax: amt,
          taxAmt: 0,
          fifoCost: cost,
          grossProfit: amt - cost,
          incomplete: uc <= 0,
        });
      }
    }
  }

  if (matchesBU('Printing Press')) {
    for (const pj of biz.printingJobs || []) {
      if (pj.stage === 'cancelled' || pj.linkedInvoiceId || (Number(pj.grandTotal) || 0) <= 0) continue;
      const svc =
        (pj.serviceId && lookups.printById.get(pj.serviceId)) ||
        lookups.printByName.get(pj.serviceName.trim().toLowerCase());
      const cid = svc?.id || pj.serviceId || `print_item_${pj.serviceName.trim().toLowerCase()}`;
      const amt = Number(pj.grandTotal) || 0;
      const tax = Number(pj.taxAmt) || 0;
      const cost = Number(pj.materialCost) || 0;
      saleLines.push({
        invId: `pj_${pj.id}`,
        invNo: pj.jobNo,
        date: pj.date,
        businessUnit: 'Printing Press',
        partyName: pj.customerName || 'Client',
        itemId: cid,
        itemName: svc?.name || pj.serviceName,
        qty: Number(pj.qty) || 1,
        saleAmtInclTax: amt,
        taxAmt: tax,
        fifoCost: cost,
        grossProfit: amt - tax - cost,
        incomplete: cost <= 0,
      });
    }
  }

  if (matchesBU('Travel Agency')) {
    for (const tb of biz.travelBookings || []) {
      if (tb.status === 'Cancelled' || tb.linkedInvoiceId) continue;
      if (!matchesFirmFilter(tb, firmFilter, firms)) continue;
      const pkgId = tb.booking?.packageId;
      const pkg = pkgId ? (biz.travelPackages || []).find((p) => p.id === pkgId) : undefined;
      const label = pkg?.packageName || tb.booking?.serviceCategory || 'Travel Service';
      const cid = pkg ? `travel_pkg_${pkg.id}` : `travel_srv_${label.trim().toLowerCase()}`;
      const amt = Number(tb.totalAmount) || 0;
      const cost = Number(tb.costAmount) || 0;
      saleLines.push({
        invId: `tb_${tb.id}`,
        invNo: tb.bookingNo || `TRV-${tb.id.slice(-4).toUpperCase()}`,
        date: tb.date,
        businessUnit: 'Travel Agency',
        partyName: tb.partyName || 'Travel Guest',
        itemId: cid,
        itemName: label,
        qty: 1,
        saleAmtInclTax: amt,
        taxAmt: 0,
        fifoCost: cost,
        grossProfit: amt - cost,
        incomplete: cost <= 0,
      });
    }
  }

  return {
    billLots: allPurchaseLots,
    saleLines,
    purchaseBills: purchaseBills.sort((a, b) => b.date.localeCompare(a.date)),
  };
}
