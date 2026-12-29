import { BusinessProfile, CategoryRecord, ItemRecord, UnitRecord } from '../types';
import { uid } from '../data/store';

export interface ParsedCsvItemRow {
  tempId: string;
  item: ItemRecord;
  categoryName: string;
  pendingImageName: string;
  detectedColumns: string[];
}

export interface CsvImportParseResult {
  items: ParsedCsvItemRow[];
  hasHeaderRow: boolean;
  delimiter: string;
  matchedColumns: string[];
  skippedRows: number;
}

type CanonicalField =
  | 'name'
  | 'barcode'
  | 'code'
  | 'category'
  | 'unit'
  | 'pic'
  | 'purchasePrice'
  | 'salePrice'
  | 'price'
  | 'wholesalePrice'
  | 'stock'
  | 'minStock'
  | 'expiry'
  | 'location';

const HEADER_ALIASES: Record<string, CanonicalField> = {
  // Name
  name: 'name',
  itemname: 'name',
  productname: 'name',
  product: 'name',
  item: 'name',
  title: 'name',
  itemtitle: 'name',
  // Barcode
  barcode: 'barcode',
  barcodenumber: 'barcode',
  barcodeno: 'barcode',
  bar: 'barcode',
  ean: 'barcode',
  upc: 'barcode',
  gtin: 'barcode',
  // Code / SKU
  code: 'code',
  itemcode: 'code',
  productcode: 'code',
  sku: 'code',
  model: 'code',
  // Category
  category: 'category',
  categoryname: 'category',
  cat: 'category',
  itemcategory: 'category',
  group: 'category',
  // Unit
  unit: 'unit',
  uom: 'unit',
  unitname: 'unit',
  // Picture / Image
  pic: 'pic',
  picture: 'pic',
  image: 'pic',
  imageurl: 'pic',
  img: 'pic',
  photo: 'pic',
  photourl: 'pic',
  picurl: 'pic',
  pictureurl: 'pic',
  thumbnail: 'pic',
  // Purchase Price
  purchaseprice: 'purchasePrice',
  buyprice: 'purchasePrice',
  costprice: 'purchasePrice',
  cost: 'purchasePrice',
  purchase: 'purchasePrice',
  purchaserate: 'purchasePrice',
  buyrate: 'purchasePrice',
  buyingprice: 'purchasePrice',
  // Sale Price
  saleprice: 'salePrice',
  sellprice: 'salePrice',
  sellingprice: 'salePrice',
  salerate: 'salePrice',
  sellrate: 'salePrice',
  sellingrate: 'salePrice',
  onlineprice: 'salePrice',
  retailprice: 'salePrice',
  // Price / MRP (includes common typo "pirice")
  price: 'price',
  pirice: 'price',
  mrp: 'price',
  listprice: 'price',
  maxretailprice: 'price',
  // Wholesale Price
  wholesaleprice: 'wholesalePrice',
  wholesale: 'wholesalePrice',
  whsprice: 'wholesalePrice',
  dealerprice: 'wholesalePrice',
  // Stock
  stock: 'stock',
  qty: 'stock',
  quantity: 'stock',
  openingstock: 'stock',
  currentstock: 'stock',
  available: 'stock',
  // Min Stock
  minstock: 'minStock',
  minimumstock: 'minStock',
  reorderlevel: 'minStock',
  minqty: 'minStock',
  // Expiry & Location
  expiry: 'expiry',
  expirydate: 'expiry',
  exp: 'expiry',
  expdate: 'expiry',
  location: 'location',
  rack: 'location',
  shelf: 'location',
  godown: 'location',
  bin: 'location',
};

function normalizeHeaderKey(raw: string): string {
  return String(raw || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function detectDelimiter(text: string): string {
  const firstLine = (text.split(/\r?\n/).find((l) => l.trim().length > 0) || '').replace(
    /^\uFEFF/,
    ''
  );
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
      else if (ch === '\t') tabs++;
    }
  }
  if (tabs >= commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas && semis > 0) return ';';
  return ',';
}

export function parseCsvRecords(rawText: string): { rows: string[][]; delimiter: string } {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let curCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        curCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      currentRow.push(curCell.trim());
      curCell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++;
      }
      currentRow.push(curCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      curCell = '';
    } else {
      curCell += ch;
    }
  }
  currentRow.push(curCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }
  return { rows, delimiter };
}

export function cleanCsvBarcode(raw: string): string {
  let s = String(raw || '').trim();
  // Strip Excel leading apostrophe used to preserve leading zeros
  if (s.startsWith("'") && s.length > 1) {
    s = s.slice(1).trim();
  }
  return s;
}

export function parseCsvPriceNumber(raw: string): number {
  const cleaned = String(raw || '')
    .replace(/,/g, '')
    .replace(/[^0-9.-]/g, '')
    .trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function isDirectImageSrc(val: string): boolean {
  const trimmed = val.trim();
  return (
    /^https?:\/\//i.test(trimmed) ||
    /^data:image\//i.test(trimmed) ||
    trimmed.startsWith('/')
  );
}

export function parseItemsFromCsvText(
  csvText: string,
  biz: Pick<BusinessProfile, 'categories' | 'units'>
): CsvImportParseResult {
  const { rows, delimiter } = parseCsvRecords(csvText);
  if (rows.length === 0) {
    return {
      items: [],
      hasHeaderRow: false,
      delimiter,
      matchedColumns: [],
      skippedRows: 0,
    };
  }

  const headerRow = rows[0];
  const colIndexByField = new Map<CanonicalField, number>();
  const matchedColumns: string[] = [];

  headerRow.forEach((cell, idx) => {
    const normalized = normalizeHeaderKey(cell);
    const field = HEADER_ALIASES[normalized];
    if (field && !colIndexByField.has(field)) {
      colIndexByField.set(field, idx);
      matchedColumns.push(field);
    }
  });

  // Treat row 0 as header if at least 2 known fields matched OR 'name'/'barcode' matched
  const hasHeaderRow =
    colIndexByField.size >= 2 ||
    colIndexByField.has('name') ||
    colIndexByField.has('barcode');

  const startIndex = hasHeaderRow ? 1 : 0;
  const defaultUnit = biz.units[0]?.short || 'PCS';
  const parsed: ParsedCsvItemRow[] = [];
  let skippedRows = 0;

  for (let i = startIndex; i < rows.length; i++) {
    const cols = rows[i];
    const getField = (field: CanonicalField, legacyIdx?: number): string => {
      if (hasHeaderRow) {
        const idx = colIndexByField.get(field);
        return idx !== undefined ? String(cols[idx] || '').trim() : '';
      }
      return legacyIdx !== undefined ? String(cols[legacyIdx] || '').trim() : '';
    };

    const name = getField('name', 0);
    if (!name) {
      skippedRows++;
      continue;
    }

    const barcodeVal = cleanCsvBarcode(getField('barcode'));
    const codeVal = cleanCsvBarcode(getField('code', 1));
    const resolvedBarcode = barcodeVal || codeVal || `ITM-${100 + parsed.length + 1}`;

    const categoryName = getField('category', 2);
    const matchedCat = categoryName
      ? biz.categories.find((c) => c.name.trim().toLowerCase() === categoryName.toLowerCase())
      : undefined;

    const unitRaw = getField('unit', 3);
    const matchedUnit = unitRaw
      ? biz.units.find(
          (u) =>
            u.short.trim().toLowerCase() === unitRaw.toLowerCase() ||
            u.name.trim().toLowerCase() === unitRaw.toLowerCase()
        )
      : undefined;
    const unit = matchedUnit ? matchedUnit.short : unitRaw || defaultUnit;

    const buyPriceRaw = getField('purchasePrice', 4);
    const salePriceRaw = getField('salePrice', 5);
    const priceRaw = getField('price', 6);
    const whsRaw = getField('wholesalePrice');

    const buyPrice = parseCsvPriceNumber(buyPriceRaw);
    const parsedSale = parseCsvPriceNumber(salePriceRaw);
    const parsedPrice = parseCsvPriceNumber(priceRaw);
    const parsedWhs = parseCsvPriceNumber(whsRaw);

    const sellPrice =
      salePriceRaw !== '' && parsedSale > 0
        ? parsedSale
        : parsedPrice > 0
        ? parsedPrice
        : parsedSale;
    const mrp =
      priceRaw !== '' && parsedPrice > 0
        ? parsedPrice
        : sellPrice;

    const rawPic = getField('pic');
    const image = rawPic && isDirectImageSrc(rawPic) ? rawPic : '';
    const pendingImageName = rawPic && !isDirectImageSrc(rawPic) ? rawPic : '';

    const stock = parseCsvPriceNumber(getField('stock', 7));
    const minStockRaw = getField('minStock', 8);
    const minStock = minStockRaw !== '' ? parseCsvPriceNumber(minStockRaw) : 5;
    const expiry = getField('expiry', 9);
    const location = getField('location', 10);

    const item: ItemRecord = {
      id: uid(),
      type: 'product',
      name,
      code: resolvedBarcode,
      categoryId: matchedCat?.id || '',
      unit,
      secUnit: '',
      convRate: 0,
      buyPrice,
      sellPrice,
      mrp,
      taxMode: 'without',
      discVal: 0,
      discType: 'pct',
      ...(parsedWhs > 0 ? { storeWholesalePrice: parsedWhs } : {}),
      stock,
      minStock,
      expiry,
      location,
      image,
      storeVisible: true,
    };

    parsed.push({
      tempId: item.id,
      item,
      categoryName,
      pendingImageName,
      detectedColumns: matchedColumns,
    });
  }

  return {
    items: parsed,
    hasHeaderRow,
    delimiter,
    matchedColumns,
    skippedRows,
  };
}

export function applyParsedCsvItemsToBusiness(
  biz: BusinessProfile,
  rows: ParsedCsvItemRow[],
  options: { updateExistingByBarcode?: boolean } = {}
): BusinessProfile {
  if (rows.length === 0) return biz;
  const { updateExistingByBarcode = true } = options;

  let nextCategories: CategoryRecord[] = [...biz.categories];
  let nextUnits: UnitRecord[] = [...biz.units];
  const nextItems: ItemRecord[] = [...biz.items];

  const resolveOrCreateCategoryId = (categoryName: string, fallbackId: string): string => {
    const clean = categoryName.trim();
    if (!clean) return fallbackId;
    const existing = nextCategories.find(
      (c) => c.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (existing) return existing.id;
    const newCat: CategoryRecord = {
      id: uid(),
      name: clean,
      parentId: '',
      description: '',
    };
    nextCategories = [...nextCategories, newCat];
    return newCat.id;
  };

  const resolveOrRegisterUnit = (unitShort: string): string => {
    const clean = unitShort.trim();
    if (!clean) return nextUnits[0]?.short || 'PCS';
    const existing = nextUnits.find(
      (u) =>
        u.short.trim().toLowerCase() === clean.toLowerCase() ||
        u.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (existing) return existing.short;
    const newUnit: UnitRecord = {
      id: uid(),
      name: clean,
      short: clean.toUpperCase(),
    };
    nextUnits = [...nextUnits, newUnit];
    return newUnit.short;
  };

  for (const entry of rows) {
    const categoryId = resolveOrCreateCategoryId(entry.categoryName, entry.item.categoryId);
    const unit = resolveOrRegisterUnit(entry.item.unit);
    const preparedItem: ItemRecord = {
      ...entry.item,
      categoryId,
      unit,
    };

    if (updateExistingByBarcode && preparedItem.code.trim()) {
      const matchIdx = nextItems.findIndex(
        (existing) =>
          existing.code.trim().toLowerCase() === preparedItem.code.trim().toLowerCase()
      );
      if (matchIdx >= 0) {
        const prev = nextItems[matchIdx];
        nextItems[matchIdx] = {
          ...prev,
          name: preparedItem.name || prev.name,
          code: preparedItem.code,
          categoryId: categoryId || prev.categoryId,
          unit: unit || prev.unit,
          buyPrice: preparedItem.buyPrice > 0 ? preparedItem.buyPrice : prev.buyPrice,
          sellPrice: preparedItem.sellPrice > 0 ? preparedItem.sellPrice : prev.sellPrice,
          mrp: preparedItem.mrp > 0 ? preparedItem.mrp : prev.mrp,
          storeWholesalePrice:
            preparedItem.storeWholesalePrice !== undefined
              ? preparedItem.storeWholesalePrice
              : prev.storeWholesalePrice,
          stock: preparedItem.stock > 0 ? preparedItem.stock : prev.stock,
          minStock: preparedItem.minStock || prev.minStock,
          expiry: preparedItem.expiry || prev.expiry,
          location: preparedItem.location || prev.location,
          image: preparedItem.image || prev.image,
        };
        continue;
      }
    }

    nextItems.push(preparedItem);
  }

  return {
    ...biz,
    categories: nextCategories,
    units: nextUnits,
    items: nextItems,
  };
}
