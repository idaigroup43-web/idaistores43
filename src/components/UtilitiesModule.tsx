import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import JsBarcode from 'jsbarcode';
import {
  AlertTriangle,
  BarChart2,
  Barcode,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Lock,
  MapPin,
  Navigation,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ScanBarcode,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  ExpenseRecord,
  InvoiceRecord,
  ItemRecord,
  NavSection,
  PartyRecord,
  PaymentRecord,
  SalesDocumentRecord,
  SalespersonCheckIn,
} from '../types';
import { formatCurrency, todayStr, uid } from '../data/store';
import { readAndCompressImageFile } from '../utils/imageCompress';
import {
  applyParsedCsvItemsToBusiness,
  ParsedCsvItemRow,
  parseItemsFromCsvText,
} from '../utils/csvItemImport';
import { CameraBarcodeScannerModal } from './CameraBarcodeScannerModal';
import { SystemAuditPanel } from './SystemAuditPanel';
import { SalespersonMap, SalespersonMapStats } from './SalespersonMap';
import { GoogleSheetsUploadBar } from './GoogleSheetsUploadBar';
import { computeItemDiscountedPrice } from '../services/publicStoreService';

export type UtilitiesSection =
  | 'utilities'
  | 'import_item'
  | 'import_parties'
  | 'bulk_update_items'
  | 'export_item'
  | 'export_parties'
  | 'recycle_bin'
  | 'purchase_limit'
  | 'close_fy'
  | 'track_salesperson'
  | 'system_audit';

interface UtilitiesModuleProps {
  biz: BusinessProfile;
  section: UtilitiesSection;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onNavigate?: (sec: NavSection) => void;
  onOpenTestSandbox?: () => void;
}

interface BarcodeQueueEntry {
  id: string;
  itemId: string;
  itemName: string;
  code: string;
  labels: number;
  mrp: number;
  salePrice: number;
  mfgExp: boolean;
  mfgDate?: string;
  expiry?: string;
  header: string;
  line1: string;
  line2: string;
}

interface BarcodeSizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
  cols: number;
  rows: number;
  gapX: number;
  gapY: number;
  marginX: number;
  marginY: number;
  fontHeader?: number;
  fontLines?: number;
  fontPrice?: number;
  padTop?: number;
  padX?: number;
  category: 'roll' | 'sheet';
  isFlagTag?: boolean;
  isCustom?: boolean;
}

const CUSTOM_BARCODE_SIZES_KEY = 'paperbill_custom_barcode_sizes_v1';

const DEFAULT_BARCODE_SIZES: BarcodeSizePreset[] = [
  // A4 & Sheet Presets
  {
    id: '65',
    label: '65 Labels (38 x 21mm)',
    width: 38,
    height: 21,
    cols: 5,
    rows: 13,
    gapX: 2.5,
    gapY: 0,
    marginX: 4.5,
    marginY: 12,
    fontHeader: 6.5,
    fontLines: 6,
    fontPrice: 6.5,
    category: 'sheet',
  },
  {
    id: '40',
    label: '40 Labels (48 x 25mm)',
    width: 48,
    height: 25,
    cols: 4,
    rows: 10,
    gapX: 3,
    gapY: 2,
    marginX: 4,
    marginY: 13.5,
    fontHeader: 7,
    fontLines: 6.5,
    fontPrice: 7,
    category: 'sheet',
  },
  {
    id: '24',
    label: '24 Labels (64 x 34mm)',
    width: 64,
    height: 34,
    cols: 3,
    rows: 8,
    gapX: 3,
    gapY: 0,
    marginX: 6,
    marginY: 12.5,
    fontHeader: 8,
    fontLines: 7.5,
    fontPrice: 8,
    category: 'sheet',
  },
  {
    id: '65_a4',
    label: '65 Labels A4 Standard (38.1 x 21.2mm)',
    width: 38.1,
    height: 21.2,
    cols: 5,
    rows: 13,
    gapX: 2.5,
    gapY: 0,
    marginX: 4.7,
    marginY: 10.7,
    fontHeader: 6.5,
    fontLines: 6,
    fontPrice: 6.5,
    category: 'sheet',
  },
  // Label Printer Roll Presets
  {
    id: 'roll_50x25_2up',
    label: '50mm Roll (50 x 25mm, 2 UP)',
    width: 50,
    height: 25,
    cols: 2,
    rows: 1,
    gapX: 2,
    gapY: 2,
    marginX: 1,
    marginY: 1,
    fontHeader: 7,
    fontLines: 6.5,
    fontPrice: 7,
    category: 'roll',
  },
  {
    id: 'roll_50x25_1up',
    label: 'Label Roll (50 x 25mm, 1 UP)',
    width: 50,
    height: 25,
    cols: 1,
    rows: 1,
    gapX: 0,
    gapY: 2,
    marginX: 1,
    marginY: 1,
    fontHeader: 7,
    fontLines: 6.5,
    fontPrice: 7,
    category: 'roll',
  },
  {
    id: 'roll_38x25_1up',
    label: 'Label Roll (38 x 25mm, 1 UP)',
    width: 38,
    height: 25,
    cols: 1,
    rows: 1,
    gapX: 0,
    gapY: 2,
    marginX: 1,
    marginY: 1,
    fontHeader: 6.5,
    fontLines: 6,
    fontPrice: 6.5,
    category: 'roll',
  },
  {
    id: 'roll_38x28_1up',
    label: 'Label Roll (38 x 28mm, 1 UP)',
    width: 38,
    height: 28,
    cols: 1,
    rows: 1,
    gapX: 0,
    gapY: 2,
    marginX: 0,
    marginY: 0,
    fontHeader: 7,
    fontLines: 6.5,
    fontPrice: 7,
    category: 'roll',
  },
  {
    id: 'roll_40x30_1up',
    label: 'Label Roll (40 x 30mm, 1 UP)',
    width: 40,
    height: 30,
    cols: 1,
    rows: 1,
    gapX: 0,
    gapY: 2,
    marginX: 1,
    marginY: 1,
    fontHeader: 7,
    fontLines: 6.5,
    fontPrice: 7,
    category: 'roll',
  },
  {
    id: 'roll_50x30_1up',
    label: 'Label Roll (50 x 30mm, 1 UP)',
    width: 50,
    height: 30,
    cols: 1,
    rows: 1,
    gapX: 0,
    gapY: 2,
    marginX: 1,
    marginY: 1,
    fontHeader: 7.5,
    fontLines: 7,
    fontPrice: 7.5,
    category: 'roll',
  },
  {
    id: 'roll_58x40_1up',
    label: 'Label Roll (58 x 40mm, 1 UP)',
    width: 58,
    height: 40,
    cols: 1,
    rows: 1,
    gapX: 0,
    gapY: 2,
    marginX: 1,
    marginY: 1,
    fontHeader: 8,
    fontLines: 7.5,
    fontPrice: 8.5,
    category: 'roll',
  },
  {
    id: 'roll_100x50_1up',
    label: 'Label Roll (100 x 50mm)',
    width: 100,
    height: 50,
    cols: 1,
    rows: 1,
    gapX: 0,
    gapY: 3,
    marginX: 2,
    marginY: 2,
    fontHeader: 10,
    fontLines: 9,
    fontPrice: 10,
    category: 'roll',
  },
  {
    id: 'flag_tag',
    label: 'Flag Tag (dumbbell tag)',
    width: 80,
    height: 15,
    cols: 1,
    rows: 1,
    gapX: 0,
    gapY: 2,
    marginX: 1,
    marginY: 1,
    fontHeader: 6,
    fontLines: 5.5,
    fontPrice: 6,
    category: 'roll',
    isFlagTag: true,
  },
];

function sanitizeBarcodeCode128(raw: string): string {
  return (raw || '').replace(/[^\x20-\x7E]/g, '').trim();
}

const BarcodeSvg: React.FC<{
  code: string;
  height?: number;
  barWidth?: number;
  displayValue?: boolean;
  maxBoxHeightCss?: string;
  className?: string;
}> = ({
  code,
  height = 38,
  barWidth = 1.6,
  displayValue = false,
  maxBoxHeightCss,
  className = '',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const safeCode = useMemo(() => sanitizeBarcodeCode128(code) || '1001001', [code]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    try {
      JsBarcode(el, safeCode, {
        format: 'CODE128',
        width: barWidth,
        height,
        displayValue,
        marginTop: 1,
        marginBottom: 1,
        marginLeft: 8,
        marginRight: 8,
        lineColor: '#000000',
        background: '#ffffff',
        fontSize: 9,
        textMargin: 1,
      });
      const wAttr = el.getAttribute('width')?.replace('px', '');
      const hAttr = el.getAttribute('height')?.replace('px', '');
      if (wAttr && hAttr) {
        el.setAttribute('viewBox', `0 0 ${wAttr} ${hAttr}`);
      }
      el.removeAttribute('width');
      el.removeAttribute('height');
      el.setAttribute('shape-rendering', 'crispEdges');
      el.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    } catch {
      // Safe fallback if value cannot be encoded
    }
  }, [safeCode, height, barWidth, displayValue]);

  const computedMaxH = maxBoxHeightCss || `${height + (displayValue ? 14 : 4)}px`;

  return (
    <svg
      ref={svgRef}
      className={`block mx-auto w-full max-w-full bg-white ${className}`}
      style={{ width: '100%', height: 'auto', maxHeight: computedMaxH }}
    />
  );
};

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows
    .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const UtilitiesModule: React.FC<UtilitiesModuleProps> = ({
  biz,
  section,
  onUpdateBiz,
  onNavigate,
  onOpenTestSandbox,
}) => {
  /* =========================================================
     1. BARCODE GENERATOR STATE
     ========================================================= */
  const [bcPrinter, setBcPrinter] = useState('Label Printer');
  const [bcSizeId, setBcSizeId] = useState('roll_50x25_2up');
  const [bcDevice, setBcDevice] = useState('Default Printer');
  const [customSizes, setCustomSizes] = useState<BarcodeSizePreset[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_BARCODE_SIZES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customShowAdvanced, setCustomShowAdvanced] = useState(true);
  const [customForm, setCustomForm] = useState({
    width: '38',
    height: '28',
    cols: '1',
    rows: '1',
    gapX: '0',
    gapY: '2',
    marginX: '0',
    marginY: '0',
    fontHeader: '',
    fontLines: '',
    fontPrice: '',
    padTop: '',
    padX: '',
  });
  const [bcShowCutBorder, setBcShowCutBorder] = useState(false);
  const [bcShowBarcodeText, setBcShowBarcodeText] = useState(true);
  const [bcItemId, setBcItemId] = useState('');
  const [bcCode, setBcCode] = useState('');
  const [bcLabels, setBcLabels] = useState(1);
  const [bcHeader, setBcHeader] = useState('{{companyName}}');
  const [bcLine1, setBcLine1] = useState('{{itemName}}');
  const [bcLine2, setBcLine2] = useState('');
  const [bcMrp, setBcMrp] = useState('');
  const [bcSalePrice, setBcSalePrice] = useState('');
  const [bcPrintMfgExp, setBcPrintMfgExp] = useState(false);
  const [bcQueue, setBcQueue] = useState<BarcodeQueueEntry[]>([]);
  const [bcPreviewOpen, setBcPreviewOpen] = useState(false);
  const [bcNotice, setBcNotice] = useState('');

  /* =========================================================
     2. IMPORT ITEM STATE
     ========================================================= */
  const [importItemMethod, setImportItemMethod] = useState<'barcode' | 'csv'>('csv');
  const [scanBarcodeInput, setScanBarcodeInput] = useState('');
  const [scanItemName, setScanItemName] = useState('');
  const [scanCategoryId, setScanCategoryId] = useState(() => biz.categories[0]?.id || '');
  const [scanUnit, setScanUnit] = useState(() => biz.units[0]?.short || 'PCS');
  const [scanBuyPrice, setScanBuyPrice] = useState('');
  const [scanSellPrice, setScanSellPrice] = useState('');
  const [scanMrp, setScanMrp] = useState('');
  const [scanStock, setScanStock] = useState('1');
  const [scanImage, setScanImage] = useState('');
  const [scanCamOpen, setScanCamOpen] = useState(false);
  const scanPicInputRef = useRef<HTMLInputElement>(null);
  const [importItemStatus, setImportItemStatus] = useState('');
  const [csvItemPreview, setCsvItemPreview] = useState<ParsedCsvItemRow[]>([]);
  const [csvUpdateExistingByBarcode, setCsvUpdateExistingByBarcode] = useState(true);
  const itemFileRef = useRef<HTMLInputElement>(null);
  const csvBulkPicInputRef = useRef<HTMLInputElement>(null);
  const csvRowPicInputRef = useRef<HTMLInputElement>(null);
  const csvPicTargetTempIdRef = useRef<string>('');

  /* =========================================================
     3. IMPORT PARTIES STATE
     ========================================================= */
  const [importPartyTab, setImportPartyTab] = useState<'upload' | 'template'>('upload');
  const [csvPartyPreview, setCsvPartyPreview] = useState<PartyRecord[]>([]);
  const [importPartyStatus, setImportPartyStatus] = useState('');
  const partyFileRef = useRef<HTMLInputElement>(null);

  /* =========================================================
     4. BULK UPDATE ITEMS STATE
     ========================================================= */
  const [bulkTab, setBulkTab] = useState<'pricing' | 'stock' | 'info' | 'other'>('pricing');
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkCategoryId, setBulkCategoryId] = useState('all');
  const [bulkSelectedIds, setBulkSelectedIds] = useState<Set<string>>(new Set());
  const [bulkEdits, setBulkEdits] = useState<Record<string, Partial<ItemRecord>>>({});
  const [bulkSavedMsg, setBulkSavedMsg] = useState('');
  const [bulkDiscVal, setBulkDiscVal] = useState('');
  const [bulkDiscType, setBulkDiscType] = useState<'pct' | 'flat'>('pct');
  const [bulkApplyDiscToWeb, setBulkApplyDiscToWeb] = useState(true);
  const bulkUploadRef = useRef<HTMLInputElement>(null);

  /* =========================================================
     5. EXPORT ITEM STATE
     ========================================================= */
  const [exportItemFormat, setExportItemFormat] = useState<'csv' | 'excel' | 'pdf'>('csv');

  /* =========================================================
     6. EXPORT PARTIES STATE
     ========================================================= */
  const [exportPartyTab, setExportPartyTab] = useState<'fields' | 'filters'>('fields');
  const [exportFields, setExportFields] = useState<Record<string, boolean>>({
    name: true,
    gstType: true,
    gstNumber: true,
    phone: true,
    email: true,
    groupId: false,
    state: true,
    billingAddress: true,
    shippingAddress: false,
    shippingEnabled: false,
    balance: true,
    asOfDate: true,
  });
  const [exportPartyType, setExportPartyType] = useState<'all' | 'customer' | 'supplier' | 'both'>(
    'all'
  );
  const [exportPartyBalance, setExportPartyBalance] = useState<'all' | 'receivable' | 'payable'>(
    'all'
  );

  /* =========================================================
     7. RECYCLE BIN STATE
     ========================================================= */
  const [binSearch, setBinSearch] = useState('');
  const [binType, setBinType] = useState('all');
  const [binFrom, setBinFrom] = useState('');
  const [binTo, setBinTo] = useState('');
  const [binSelectedIds, setBinSelectedIds] = useState<Set<string>>(new Set());
  const [confirmEmptyBin, setConfirmEmptyBin] = useState(false);

  /* =========================================================
     8. PURCHASE & LIMIT SETTINGS STATE
     ========================================================= */
  const [limitGuardEnabled, setLimitGuardEnabled] = useState<boolean>(
    () => biz.purchaseLimitSettings?.enabled ?? false
  );
  const [limitAmount, setLimitAmount] = useState<string>(
    () => String(biz.purchaseLimitSettings?.limitAmount ?? 10000)
  );
  const [limitApplyTo, setLimitApplyTo] = useState<'purchase_only' | 'purchase_and_sale'>(
    () => biz.purchaseLimitSettings?.applyTo ?? 'purchase_only'
  );
  const [limitSavedMsg, setLimitSavedMsg] = useState('');

  /* =========================================================
     9. CLOSE FINANCIAL YEAR STATE
     ========================================================= */
  const [fyLabel, setFyLabel] = useState('FY 2026-27');
  const [fyChecks, setFyChecks] = useState<boolean[]>([false, false, false, false, false]);

  /* =========================================================
     10. TRACK SALESPERSON STATE
     ========================================================= */
  const [spSearch, setSpSearch] = useState('');
  const [spFrom, setSpFrom] = useState('');
  const [spTo, setSpTo] = useState('');
  const [spSelectedName, setSpSelectedName] = useState('');
  const [spCheckInName, setSpCheckInName] = useState('');
  const [spCheckInNote, setSpCheckInNote] = useState('');
  const [spGeoBusy, setSpGeoBusy] = useState(false);
  const [spGeoMsg, setSpGeoMsg] = useState('');
  const [spGeoErr, setSpGeoErr] = useState('');
  const [serverSpLocations, setServerSpLocations] = useState<SalespersonCheckIn[]>([]);

  useEffect(() => {
    if (section !== 'track_salesperson') return;
    let alive = true;
    fetch('/api/salesperson/locations', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; locations?: SalespersonCheckIn[] } | null) => {
        if (!alive || !data?.ok || !Array.isArray(data.locations)) return;
        setServerSpLocations(data.locations);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [section]);

  const mergedSpLocations = useMemo(() => {
    const byId = new Map<string, SalespersonCheckIn>();
    for (const loc of biz.salespersonLocations || []) byId.set(loc.id, loc);
    for (const loc of serverSpLocations) {
      const existing = byId.get(loc.id);
      if (!existing || (Number(loc.updatedAt) || 0) >= (Number(existing.updatedAt) || 0)) {
        byId.set(loc.id, loc);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) =>
        (Number(b.updatedAt) || Date.parse(b.createdAt) || 0) -
        (Number(a.updatedAt) || Date.parse(a.createdAt) || 0)
    );
  }, [biz.salespersonLocations, serverSpLocations]);

  const salespersonRows = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        count: number;
        totalSales: number;
        paid: number;
        due: number;
        invoices: InvoiceRecord[];
      }
    >();

    // Seed registered employees
    biz.employees.forEach((em) => {
      map.set(em.name.toUpperCase(), {
        name: em.name,
        count: 0,
        totalSales: 0,
        paid: 0,
        due: 0,
        invoices: [],
      });
    });

    biz.invoices
      .filter((i) => i.type === 'sale' && i.status !== 'Cancelled')
      .filter((i) => (!spFrom || i.date >= spFrom) && (!spTo || i.date <= spTo))
      .forEach((inv) => {
        const match = (inv.notes || '').match(/Salesperson:\s*([^|,\n]+)/i);
        const spName = (match?.[1] || 'Direct / Admin').trim();
        const key = spName.toUpperCase();
        const prev = map.get(key) || {
          name: spName,
          count: 0,
          totalSales: 0,
          paid: 0,
          due: 0,
          invoices: [],
        };
        const paidAmt =
          inv.paidAmount !== undefined
            ? inv.paidAmount
            : inv.payMode === 'cash'
              ? inv.grandTotal
              : 0;
        const dueAmt = Math.max(0, inv.grandTotal - paidAmt);
        prev.count += 1;
        prev.totalSales += inv.grandTotal;
        prev.paid += paidAmt;
        prev.due += dueAmt;
        prev.invoices.push(inv);
        map.set(key, prev);
      });

    const q = spSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) => b.totalSales - a.totalSales);
  }, [biz.employees, biz.invoices, spFrom, spTo, spSearch]);

  const spStatsByName = useMemo(() => {
    const out: Record<string, SalespersonMapStats> = {};
    for (const r of salespersonRows) {
      out[r.name.trim().toUpperCase()] = {
        name: r.name,
        count: r.count,
        totalSales: r.totalSales,
        paid: r.paid,
        due: r.due,
      };
    }
    return out;
  }, [salespersonRows]);

  const handleRecordSalespersonGps = () => {
    setSpGeoMsg('');
    setSpGeoErr('');
    const name = (spCheckInName || biz.employees[0]?.name || biz.ownerName || 'Salesperson').trim();
    if (!name) {
      setSpGeoErr('Please enter or select a salesperson name first.');
      return;
    }
    if (!('geolocation' in navigator)) {
      setSpGeoErr('GPS location is not supported on this browser/device.');
      return;
    }
    setSpGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const now = Date.now();
        const entry: SalespersonCheckIn = {
          id: `loc_${now.toString(36)}_${uid()}`,
          salespersonName: name,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          note: spCheckInNote.trim() || undefined,
          createdAt: new Date(now).toISOString(),
          updatedAt: now,
        };
        onUpdateBiz((b) => ({
          ...b,
          salespersonLocations: [entry, ...(b.salespersonLocations || [])].slice(0, 300),
        }));
        setServerSpLocations((prev) => [entry, ...prev].slice(0, 300));
        setSpSelectedName(name);
        setSpCheckInNote('');
        try {
          await fetch('/api/salesperson/locations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(entry),
          });
        } catch {
          // already saved inside business data
        }
        setSpGeoMsg(
          `GPS location saved for ${name} (${entry.lat.toFixed(5)}, ${entry.lng.toFixed(5)}).`
        );
        setSpGeoBusy(false);
      },
      (err) => {
        setSpGeoErr(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Please allow location access in your browser.'
            : 'Unable to detect GPS coordinates right now. Please try again.'
        );
        setSpGeoBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
    );
  };

  const handleExportSalespersonCsv = () => {
    const header = ['Salesperson', 'Invoices', 'Total Sales', 'Collected', 'Balance Due', 'Last GPS'];
    const rows = salespersonRows.map((r) => {
      const latest = mergedSpLocations.find(
        (l) => l.salespersonName.trim().toUpperCase() === r.name.trim().toUpperCase()
      );
      const gps = latest ? `${latest.lat.toFixed(5)}, ${latest.lng.toFixed(5)}` : '';
      return [r.name, String(r.count), r.totalSales.toFixed(2), r.paid.toFixed(2), r.due.toFixed(2), gps]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `salesperson-report-${todayStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* =========================================================
     SECTION 0: SYSTEM HEALTH & 1-CLICK SELF-TEST
     ========================================================= */
  if (section === 'system_audit') {
    return (
      <SystemAuditPanel
        biz={biz}
        onNavigate={onNavigate}
        onOpenTestSandbox={onOpenTestSandbox}
      />
    );
  }

  /* =========================================================
     SECTION 1: BARCODE GENERATOR
     ========================================================= */
  if (section === 'utilities') {
    const allSizes: BarcodeSizePreset[] = [...DEFAULT_BARCODE_SIZES, ...customSizes];
    const selectedItem = biz.items.find((i) => i.id === bcItemId) || null;
    const activeSize = allSizes.find((s) => s.id === bcSizeId) || DEFAULT_BARCODE_SIZES[0];

    const resolvedHeader =
      bcHeader === '{{companyName}}' ? biz.name : bcHeader || biz.name;
    const resolvedLine1 =
      bcLine1 === '{{itemName}}'
        ? selectedItem?.name || 'Item Name'
        : bcLine1 || selectedItem?.name || 'Item Name';
    const rawCodeInput = bcCode || selectedItem?.code || '1001001';
    const cleanCode = sanitizeBarcodeCode128(rawCodeInput) || '1001001';
    const resolvedLine2 =
      bcLine2 === '{{itemCode}}'
        ? cleanCode
        : bcLine2 || (selectedItem?.code || cleanCode || 'Item Code');
    const resolvedMrp = bcMrp !== '' ? Number(bcMrp) : selectedItem?.mrp ?? 0;
    const resolvedSale = bcSalePrice !== '' ? Number(bcSalePrice) : selectedItem?.sellPrice ?? 0;

    const perPage = Math.max(1, activeSize.cols * activeSize.rows);
    const totalLabelsCount = bcQueue.reduce((s, q) => s + q.labels, 0);
    const pagesNeeded =
      totalLabelsCount === 0 ? 0 : Math.ceil(totalLabelsCount / perPage);

    const isRollMode =
      bcPrinter === 'Label Printer' ||
      bcPrinter === 'Thermal Printer' ||
      activeSize.category === 'roll' ||
      activeSize.rows === 1;

    const rollPageWidthMm = Number(
      (
        activeSize.marginX * 2 +
        activeSize.cols * activeSize.width +
        Math.max(0, activeSize.cols - 1) * activeSize.gapX
      ).toFixed(2)
    );
    const rollPageHeightMm = Number((activeSize.marginY * 2 + activeSize.height).toFixed(2));

    const fontHeaderPt = activeSize.fontHeader ?? 7;
    const fontLinesPt = activeSize.fontLines ?? 6.5;
    const fontPricePt = activeSize.fontPrice ?? 7;
    const padTopMm = activeSize.padTop ?? 0;
    const padXMm = activeSize.padX ?? 0;

    const handlePrinterChange = (nextPrinter: string) => {
      setBcPrinter(nextPrinter);
      if (nextPrinter === 'Regular A4 Printer' && activeSize.category === 'roll' && !activeSize.isCustom) {
        setBcSizeId('65');
      } else if (
        (nextPrinter === 'Label Printer' || nextPrinter === 'Thermal Printer') &&
        activeSize.category === 'sheet' &&
        !activeSize.isCustom
      ) {
        setBcSizeId('roll_50x25_2up');
      }
    };

    const handleSizeSelectChange = (val: string) => {
      if (val === '__add_custom__') {
        setCustomModalOpen(true);
        return;
      }
      setBcSizeId(val);
    };

    const handleSaveCustomSize = (e: React.FormEvent) => {
      e.preventDefault();
      const width = Math.max(10, Number(customForm.width) || 38);
      const height = Math.max(8, Number(customForm.height) || 28);
      const cols = Math.max(1, Math.floor(Number(customForm.cols) || 1));
      const rows = Math.max(1, Math.floor(Number(customForm.rows) || 1));
      const gapX = Math.max(0, Number(customForm.gapX) || 0);
      const gapY = Math.max(0, Number(customForm.gapY) || 0);
      const marginX = Math.max(0, Number(customForm.marginX) || 0);
      const marginY = Math.max(0, Number(customForm.marginY) || 0);
      const fontHeader = customForm.fontHeader.trim() ? Number(customForm.fontHeader) : undefined;
      const fontLines = customForm.fontLines.trim() ? Number(customForm.fontLines) : undefined;
      const fontPrice = customForm.fontPrice.trim() ? Number(customForm.fontPrice) : undefined;
      const padTop = customForm.padTop.trim() ? Math.max(0, Number(customForm.padTop)) : 0;
      const padX = customForm.padX.trim() ? Math.max(0, Number(customForm.padX)) : 0;

      const newPreset: BarcodeSizePreset = {
        id: `custom_${uid()}`,
        label: `Custom (${width} x ${height}mm${cols > 1 || rows > 1 ? `, ${cols}x${rows}` : ''})`,
        width,
        height,
        cols,
        rows,
        gapX,
        gapY,
        marginX,
        marginY,
        fontHeader,
        fontLines,
        fontPrice,
        padTop,
        padX,
        category: rows === 1 ? 'roll' : 'sheet',
        isCustom: true,
      };
      const nextCustom = [...customSizes, newPreset];
      setCustomSizes(nextCustom);
      try {
        localStorage.setItem(CUSTOM_BARCODE_SIZES_KEY, JSON.stringify(nextCustom));
      } catch {
        // ignore storage errors
      }
      setBcSizeId(newPreset.id);
      if (rows === 1) setBcPrinter('Label Printer');
      setCustomModalOpen(false);
      setBcNotice(`Saved custom size: ${newPreset.label}`);
    };

    const handleDeleteCustomSize = (id: string) => {
      const nextCustom = customSizes.filter((c) => c.id !== id);
      setCustomSizes(nextCustom);
      try {
        localStorage.setItem(CUSTOM_BARCODE_SIZES_KEY, JSON.stringify(nextCustom));
      } catch {
        // ignore storage errors
      }
      setBcSizeId(isRollMode ? 'roll_50x25_2up' : '65');
    };

    const syncCodeToItemIfNeeded = (itemIdToSync: string, finalCode: string) => {
      if (!itemIdToSync || !finalCode) return;
      const existing = biz.items.find((x) => x.id === itemIdToSync);
      if (existing && existing.code.trim() !== finalCode) {
        onUpdateBiz((b) => ({
          ...b,
          items: b.items.map((i) => (i.id === itemIdToSync ? { ...i, code: finalCode } : i)),
        }));
      }
    };

    const handleSelectBarcodeItem = (id: string) => {
      setBcItemId(id);
      setBcNotice('');
      const it = biz.items.find((x) => x.id === id);
      if (it) {
        const autoCode = sanitizeBarcodeCode128(it.code) || `IDAI${1000 + biz.items.indexOf(it) + 1}`;
        setBcCode(autoCode);
        setBcHeader(biz.name);
        setBcLine1(it.name);
        setBcLine2(autoCode);
        setBcMrp(String(it.mrp || 0));
        setBcSalePrice(String(it.sellPrice || 0));
        if (!it.code.trim()) {
          syncCodeToItemIfNeeded(it.id, autoCode);
        }
      } else {
        setBcCode('');
        setBcLine2('');
        setBcMrp('');
        setBcSalePrice('');
      }
    };

    const handleAssignCode = () => {
      const nextCode = `BC${Date.now().toString().slice(-6)}`;
      setBcCode(nextCode);
      setBcLine2(nextCode);
      if (selectedItem) {
        syncCodeToItemIfNeeded(selectedItem.id, nextCode);
        setBcNotice(`Assigned & saved code ${nextCode} to "${selectedItem.name}".`);
      }
    };

    const handleAddToBarcodeQueue = () => {
      if (!selectedItem && !bcLine1.trim()) return;
      const finalCode = sanitizeBarcodeCode128(bcCode.trim() || selectedItem?.code || '1001001') || '1001001';
      if (selectedItem) {
        syncCodeToItemIfNeeded(selectedItem.id, finalCode);
      }
      const entry: BarcodeQueueEntry = {
        id: uid(),
        itemId: selectedItem?.id || '',
        itemName: selectedItem?.name || resolvedLine1,
        code: finalCode,
        labels: Math.max(1, Number(bcLabels) || 1),
        mrp: resolvedMrp,
        salePrice: resolvedSale,
        mfgExp: bcPrintMfgExp,
        mfgDate: selectedItem?.mfgDate,
        expiry: selectedItem?.expiry,
        header: resolvedHeader,
        line1: resolvedLine1,
        line2: bcLine2 === '{{itemCode}}' ? finalCode : bcLine2.trim(),
      };
      setBcQueue((prev) => [...prev, entry]);
      setBcNotice(
        selectedItem
          ? `Added ${entry.labels} label(s) for "${entry.itemName}" (Code: ${entry.code}).`
          : `Added ${entry.labels} label(s) to print queue.`
      );
    };

    const expandedPrintLabels = bcQueue.flatMap((entry) =>
      Array.from({ length: entry.labels }).map((_, idx) => ({
        key: `${entry.id}-${idx}`,
        entry,
      }))
    );

    const printPages: Array<typeof expandedPrintLabels> = [];
    for (let i = 0; i < expandedPrintLabels.length; i += perPage) {
      printPages.push(expandedPrintLabels.slice(i, i + perPage));
    }

    const barcodeHeightMm = Math.max(
      5.5,
      Math.min(16, activeSize.height <= 30 ? activeSize.height * 0.35 : activeSize.height * 0.42)
    );
    const barcodeHeightPx = Math.max(22, Math.min(48, Math.round(barcodeHeightMm * 3.1)));
    const barcodePrintMaxHeightCss = `${Math.max(8, Number((activeSize.height * 0.48).toFixed(2)))}mm`;

    const renderLabelCardContent = (
      data: {
        header: string;
        code: string;
        line1: string;
        line2?: string;
        mrp: number;
        salePrice: number;
        mfgExp?: boolean;
        mfgDate?: string;
        expiry?: string;
      },
      isPrint = false
    ) => {
      const unitFont = 'pt';
      if (activeSize.isFlagTag) {
        return (
          <div
            className="w-full h-full bg-white text-black flex items-center justify-between overflow-hidden box-border"
            style={{
              paddingTop: `${padTopMm}mm`,
              paddingLeft: `${Math.max(1, padXMm)}mm`,
              paddingRight: `${Math.max(1, padXMm)}mm`,
            }}
          >
            <div className="w-[48%] h-full flex flex-col items-center justify-center overflow-hidden">
              <BarcodeSvg
                code={data.code}
                height={Math.max(22, Math.round(activeSize.height * 2.1))}
                barWidth={1.3}
                displayValue={bcShowBarcodeText}
                maxBoxHeightCss={
                  isPrint
                    ? `${Math.max(7, Number((activeSize.height * 0.85).toFixed(2)))}mm`
                    : undefined
                }
              />
            </div>
            <div className="w-[4%] h-full border-l border-dashed border-slate-300" />
            <div className="w-[48%] h-full flex flex-col justify-center text-left pl-1 overflow-hidden leading-tight">
              <div
                className="font-bold uppercase truncate"
                style={{ fontSize: `${fontHeaderPt}${unitFont}` }}
              >
                {data.header}
              </div>
              <div
                className="font-semibold truncate"
                style={{ fontSize: `${fontLinesPt}${unitFont}` }}
              >
                {data.line1}
              </div>
              <div
                className="font-bold font-mono-num truncate"
                style={{ fontSize: `${fontPricePt}${unitFont}` }}
              >
                {data.mrp > 0 ? `MRP ${formatCurrency(biz.currency, data.mrp)} | ` : ''}
                {formatCurrency(biz.currency, data.salePrice)}
              </div>
            </div>
          </div>
        );
      }

      return (
        <div
          className="w-full h-full bg-white text-black flex flex-col items-center justify-center text-center overflow-hidden box-border leading-tight"
          style={{
            paddingTop: `${Math.max(0.4, padTopMm)}mm`,
            paddingBottom: '0.4mm',
            paddingLeft: `${Math.max(0.8, padXMm)}mm`,
            paddingRight: `${Math.max(0.8, padXMm)}mm`,
          }}
        >
          {data.header && (
            <div
              className="w-full font-bold uppercase truncate leading-none mb-0.5"
              style={{ fontSize: `${fontHeaderPt}${unitFont}` }}
            >
              {data.header}
            </div>
          )}
          <div className="w-full flex items-center justify-center my-0.5 overflow-hidden">
            <BarcodeSvg
              code={data.code}
              height={barcodeHeightPx}
              barWidth={activeSize.width < 42 ? 1.35 : 1.65}
              displayValue={bcShowBarcodeText}
              maxBoxHeightCss={isPrint ? barcodePrintMaxHeightCss : undefined}
            />
          </div>
          <div
            className="w-full font-semibold truncate leading-tight"
            style={{ fontSize: `${fontLinesPt}${unitFont}` }}
          >
            {data.line1}
          </div>
          {data.line2 && data.line2 !== data.code && (
            <div
              className="w-full truncate font-mono-num leading-tight text-slate-700"
              style={{ fontSize: `${Math.max(5, fontLinesPt - 0.5)}${unitFont}` }}
            >
              {data.line2}
            </div>
          )}
          <div
            className="w-full font-bold font-mono-num truncate leading-tight mt-0.5"
            style={{ fontSize: `${fontPricePt}${unitFont}` }}
          >
            {data.mrp > 0 ? `MRP: ${formatCurrency(biz.currency, data.mrp)} | ` : ''}
            Price: {formatCurrency(biz.currency, data.salePrice)}
          </div>
          {data.mfgExp && (
            <div
              className="w-full truncate font-mono-num leading-tight text-slate-700"
              style={{ fontSize: `${Math.max(5, fontLinesPt - 1)}${unitFont}` }}
            >
              MFG: {data.mfgDate || '-'} | EXP: {data.expiry || '-'}
            </div>
          )}
        </div>
      );
    };

    const printableBarcodePortal =
      typeof document !== 'undefined'
        ? createPortal(
            <div className="barcode-print-root bg-white text-black">
              <style>{`
                .barcode-print-root {
                  display: none;
                }
                @media print {
                  @page {
                    size: ${isRollMode ? `${rollPageWidthMm}mm ${rollPageHeightMm}mm` : 'A4 portrait'};
                    margin: 0mm !important;
                  }
                  html, body {
                    width: ${isRollMode ? `${rollPageWidthMm}mm` : 'auto'} !important;
                    height: auto !important;
                    min-height: 0 !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    background: #ffffff !important;
                    overflow: visible !important;
                  }
                  .barcode-print-root {
                    display: block !important;
                    width: ${isRollMode ? `${rollPageWidthMm}mm` : '100%'} !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    background: #ffffff !important;
                    color: #000000 !important;
                  }
                }
              `}</style>
              {printPages.map((pageLabels, pIdx) => (
                <div
                  key={pIdx}
                  style={{
                    width: isRollMode ? `${rollPageWidthMm}mm` : undefined,
                    height: isRollMode
                      ? `${Math.max(5, Number((rollPageHeightMm - 0.25).toFixed(2)))}mm`
                      : undefined,
                    padding: `${activeSize.marginY}mm ${activeSize.marginX}mm`,
                    display: 'grid',
                    gridTemplateColumns: `repeat(${activeSize.cols}, ${activeSize.width}mm)`,
                    columnGap: `${activeSize.gapX}mm`,
                    rowGap: `${activeSize.gapY}mm`,
                    boxSizing: 'border-box',
                    overflow: 'hidden',
                    breakAfter: pIdx < printPages.length - 1 ? 'page' : 'auto',
                    pageBreakAfter: pIdx < printPages.length - 1 ? 'always' : 'auto',
                  }}
                >
                  {pageLabels.map(({ key, entry }) => (
                    <div
                      key={`pr-${key}`}
                      className={bcShowCutBorder ? 'border border-slate-400' : ''}
                      style={{
                        width: `${activeSize.width}mm`,
                        height: isRollMode
                          ? `${Math.max(5, Number((activeSize.height - 0.25).toFixed(2)))}mm`
                          : `${activeSize.height}mm`,
                        overflow: 'hidden',
                        breakInside: 'avoid',
                        boxSizing: 'border-box',
                      }}
                    >
                      {renderLabelCardContent(entry, true)}
                    </div>
                  ))}
                </div>
              ))}
            </div>,
            document.body
          )
        : null;

    return (
      <div className="space-y-4">

        <div className="no-print bg-white border border-slate-200 rounded-xl shadow-2xs p-5 space-y-5">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-slate-700" />
              <h2 className="text-base font-bold text-slate-900">Barcode Generator</h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                CODE 128 Scannable
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-600">Printer:</span>
                <select
                  value={bcPrinter}
                  onChange={(e) => handlePrinterChange(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white cursor-pointer"
                >
                  <option value="Label Printer">Label Printer</option>
                  <option value="Regular A4 Printer">Regular A4 Printer</option>
                  <option value="Thermal Printer">Thermal Printer</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-600">Size:</span>
                <select
                  value={activeSize.id}
                  onChange={(e) => handleSizeSelectChange(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white cursor-pointer max-w-[240px]"
                >
                  <optgroup label="A4 / Multi-Label Sheets">
                    {DEFAULT_BARCODE_SIZES.filter((s) => s.category === 'sheet').map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Label Printer / Roll Sizes">
                    {DEFAULT_BARCODE_SIZES.filter((s) => s.category === 'roll').map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </optgroup>
                  {customSizes.length > 0 && (
                    <optgroup label="Custom Sizes">
                      {customSizes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value="__add_custom__">Custom (add new size...)</option>
                </select>
                {activeSize.isCustom && (
                  <button
                    type="button"
                    title="Delete custom size"
                    onClick={() => handleDeleteCustomSize(activeSize.id)}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 border border-rose-200 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-600">Device:</span>
                <select
                  value={bcDevice}
                  onChange={(e) => setBcDevice(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white cursor-pointer"
                >
                  <option>Default Printer</option>
                  <option>TSC / Xprinter Label</option>
                  <option>Zebra / Rongta Label</option>
                  <option>PDF Export</option>
                </select>
              </div>
            </div>
          </div>

          {bcNotice && (
            <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center justify-between">
              <span>{bcNotice}</span>
              <button
                type="button"
                onClick={() => setBcNotice('')}
                className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Editor + Live Preview */}
          <div className="flex flex-col lg:flex-row gap-5">
            <div className="flex-1 border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Item Name <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={bcItemId}
                    onChange={(e) => handleSelectBarcodeItem(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                  >
                    <option value="">Select Item</option>
                    {biz.items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} {it.code ? `(${it.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    Item code <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex gap-1.5">
                    {bcCode ? (
                      <>
                        <input
                          type="text"
                          value={bcCode}
                          onChange={(e) => setBcCode(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const match = biz.items.find(
                                (it) => it.code.trim().toLowerCase() === bcCode.trim().toLowerCase()
                              );
                              if (match) handleSelectBarcodeItem(match.id);
                            }
                          }}
                          placeholder="Enter or scan code"
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={handleAssignCode}
                          title="Generate new unique barcode"
                          className="px-2.5 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-lg font-semibold shrink-0 cursor-pointer"
                        >
                          New
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleAssignCode}
                        className="w-full py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white font-bold rounded-lg cursor-pointer"
                      >
                        Assign Code
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">
                    No of Labels <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={bcLabels}
                    onChange={(e) => setBcLabels(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Header</label>
                  <input
                    type="text"
                    value={bcHeader}
                    onChange={(e) => setBcHeader(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Line 1</label>
                  <input
                    type="text"
                    value={bcLine1}
                    onChange={(e) => setBcLine1(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Line 2</label>
                  <input
                    type="text"
                    value={bcLine2}
                    onChange={(e) => setBcLine2(e.target.value)}
                    placeholder="Optional line 2"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">MRP</label>
                  <input
                    type="number"
                    step="0.01"
                    value={bcMrp}
                    onChange={(e) => setBcMrp(e.target.value)}
                    placeholder="Enter MRP"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1.5">Sale Price</label>
                  <input
                    type="number"
                    step="0.01"
                    value={bcSalePrice}
                    onChange={(e) => setBcSalePrice(e.target.value)}
                    placeholder="Enter Sale Price"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 pb-2">
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bcPrintMfgExp}
                      onChange={(e) => setBcPrintMfgExp(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    <span>MFG / EXP date</span>
                  </label>
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bcShowBarcodeText}
                      onChange={(e) => setBcShowBarcodeText(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    <span>Code Text</span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(true)}
                  className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Custom Size
                </button>
                <button
                  type="button"
                  onClick={handleAddToBarcodeQueue}
                  className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white font-bold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" /> Add for Barcode
                </button>
              </div>
            </div>

            {/* Live Label Preview */}
            <div className="w-full lg:w-80 border border-slate-200 rounded-xl p-4 flex flex-col items-center justify-center bg-slate-50/40 shrink-0">
              <div className="text-[11px] font-semibold text-slate-500 mb-2 text-center">
                {activeSize.width} × {activeSize.height} mm ({activeSize.cols}×{activeSize.rows})
              </div>
              <div className="w-full max-w-[270px] border border-dashed border-slate-300 rounded-lg bg-white p-2 flex items-center justify-center shadow-2xs">
                <div
                  className="w-full overflow-hidden"
                  style={{
                    minHeight: activeSize.isFlagTag ? '64px' : '118px',
                  }}
                >
                  {renderLabelCardContent({
                    header: resolvedHeader,
                    code: cleanCode,
                    line1: resolvedLine1,
                    line2: resolvedLine2,
                    mrp: resolvedMrp,
                    salePrice: resolvedSale,
                    mfgExp: bcPrintMfgExp,
                    mfgDate: selectedItem?.mfgDate,
                    expiry: selectedItem?.expiry,
                  })}
                </div>
              </div>
              <div className="text-[10px] text-slate-400 mt-2 text-center">
                ISO Code 128 • Ready for Laser / Camera Scanner
              </div>
            </div>
          </div>

          {/* Queue Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-3 text-left font-semibold">Item Name</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Barcode</th>
                  <th className="py-2.5 px-3 text-left font-semibold">No of Labels</th>
                  <th className="py-2.5 px-3 text-left font-semibold">MRP</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Sale Price</th>
                  <th className="py-2.5 px-3 text-left font-semibold">MFG / EXP</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Header</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Line 1</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Line 2</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bcQueue.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      No barcodes generated yet. Create your first barcode above.
                    </td>
                  </tr>
                ) : (
                  bcQueue.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-bold text-slate-900">{row.itemName}</td>
                      <td className="py-2.5 px-3 font-mono-num text-indigo-700 font-semibold">
                        {row.code}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num">{row.labels}</td>
                      <td className="py-2.5 px-3 font-mono-num">
                        {row.mrp > 0 ? formatCurrency(biz.currency, row.mrp) : '-'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">
                        {formatCurrency(biz.currency, row.salePrice)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">
                        {row.mfgExp ? `${row.mfgDate || '-'} / ${row.expiry || '-'}` : '-'}
                      </td>
                      <td className="py-2.5 px-3">{row.header}</td>
                      <td className="py-2.5 px-3">{row.line1}</td>
                      <td className="py-2.5 px-3 font-mono-num">{row.line2 || '-'}</td>
                      <td className="py-2.5 px-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (row.itemId) setBcItemId(row.itemId);
                            setBcCode(row.code);
                            setBcLabels(row.labels);
                            setBcHeader(row.header);
                            setBcLine1(row.line1);
                            setBcLine2(row.line2);
                            setBcMrp(String(row.mrp));
                            setBcSalePrice(String(row.salePrice));
                            setBcPrintMfgExp(row.mfgExp);
                            setBcQueue((prev) => prev.filter((x) => x.id !== row.id));
                          }}
                          className="p-1 text-slate-500 hover:text-indigo-600 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setBcQueue((prev) => prev.filter((x) => x.id !== row.id))}
                          className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom Bar */}
          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-amber-600 font-semibold flex items-center gap-1.5">
              <FileText className="w-4 h-4" />
              <span>
                {isRollMode
                  ? `You will need ${pagesNeeded} label row(s) (${totalLabelsCount} labels) for printing.`
                  : `You will need ${pagesNeeded} page(s) (${totalLabelsCount} labels) for printing.`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bcShowCutBorder}
                  onChange={(e) => setBcShowCutBorder(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300"
                />
                <span>Print Cut Border</span>
              </label>
              <span className="text-slate-500">
                Paper Size:{' '}
                {isRollMode
                  ? `Roll (${rollPageWidthMm} × ${rollPageHeightMm} mm)`
                  : 'A4'}{' '}
                | Labels: {activeSize.label}
              </span>
              <button
                type="button"
                disabled={bcQueue.length === 0}
                onClick={() => setBcPreviewOpen(true)}
                className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-700 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Preview
              </button>
              <button
                type="button"
                disabled={bcQueue.length === 0}
                onClick={() => window.print()}
                className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-700 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
              <button
                type="button"
                disabled={bcQueue.length === 0}
                onClick={() => window.print()}
                className="px-4 py-2 bg-rose-500 hover:bg-rose-600 text-white rounded-lg font-bold disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download PDF
              </button>
            </div>
          </div>
        </div>

        {/* Add Custom Size Modal */}
        {customModalOpen && (
          <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveCustomSize}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[92vh] overflow-y-auto p-6 space-y-4 text-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Add Custom Size</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Enter the width, height, columns, rows, gaps, and margins for your custom label.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Width (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="10"
                    required
                    value={customForm.width}
                    onChange={(e) => setCustomForm((f) => ({ ...f, width: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Height (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="8"
                    required
                    value={customForm.height}
                    onChange={(e) => setCustomForm((f) => ({ ...f, height: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Cols</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={customForm.cols}
                    onChange={(e) => setCustomForm((f) => ({ ...f, cols: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Rows</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={customForm.rows}
                    onChange={(e) => setCustomForm((f) => ({ ...f, rows: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Gap X (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={customForm.gapX}
                    onChange={(e) => setCustomForm((f) => ({ ...f, gapX: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Gap Y (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={customForm.gapY}
                    onChange={(e) => setCustomForm((f) => ({ ...f, gapY: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Margin X (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={customForm.marginX}
                    onChange={(e) => setCustomForm((f) => ({ ...f, marginX: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Margin Y (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={customForm.marginY}
                    onChange={(e) => setCustomForm((f) => ({ ...f, marginY: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <div className="font-semibold text-slate-800">
                  Font sizes (pt) - leave blank for default
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-slate-700 mb-1">Header</label>
                    <input
                      type="number"
                      step="0.5"
                      min="4"
                      placeholder="7"
                      value={customForm.fontHeader}
                      onChange={(e) => setCustomForm((f) => ({ ...f, fontHeader: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 mb-1">Item lines</label>
                    <input
                      type="number"
                      step="0.5"
                      min="4"
                      placeholder="6.5"
                      value={customForm.fontLines}
                      onChange={(e) => setCustomForm((f) => ({ ...f, fontLines: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 mb-1">MRP / Price</label>
                    <input
                      type="number"
                      step="0.5"
                      min="4"
                      placeholder="7"
                      value={customForm.fontPrice}
                      onChange={(e) => setCustomForm((f) => ({ ...f, fontPrice: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                    />
                  </div>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setCustomShowAdvanced((v) => !v)}
                  className="text-blue-600 hover:text-blue-700 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <span>
                    {customShowAdvanced ? 'Hide advanced settings' : 'Show advanced settings'}
                  </span>
                  {customShowAdvanced ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                {customShowAdvanced && (
                  <div className="mt-2.5 space-y-2">
                    <div className="font-semibold text-slate-800">
                      Extra space inside label (mm) - leave blank for none
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-700 mb-1">
                          Top (above company name)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          placeholder="0 (default)"
                          value={customForm.padTop}
                          onChange={(e) => setCustomForm((f) => ({ ...f, padTop: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-700 mb-1">Left and right</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          placeholder="0 (default)"
                          value={customForm.padX}
                          onChange={(e) => setCustomForm((f) => ({ ...f, padX: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-sm cursor-pointer shadow-xs"
              >
                Save Custom Size
              </button>
            </form>
          </div>
        )}

        {/* Preview Modal */}
        {bcPreviewOpen && (
          <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Barcode Sheet Preview ({totalLabelsCount} Labels)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {activeSize.label} • {activeSize.cols} col(s) × {activeSize.rows} row(s)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Labels
                  </button>
                  <button
                    type="button"
                    onClick={() => setBcPreviewOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-6 overflow-auto bg-slate-100 flex flex-col items-center gap-4">
                {printPages.map((pageLabels, pIdx) => (
                  <div
                    key={pIdx}
                    className="bg-white shadow-sm border border-slate-200"
                    style={{
                      padding: `${activeSize.marginY}mm ${activeSize.marginX}mm`,
                      display: 'grid',
                      gridTemplateColumns: `repeat(${activeSize.cols}, ${activeSize.width}mm)`,
                      columnGap: `${activeSize.gapX}mm`,
                      rowGap: `${activeSize.gapY}mm`,
                    }}
                  >
                    {pageLabels.map(({ key, entry }) => (
                      <div
                        key={key}
                        className="border border-dashed border-slate-300 bg-white overflow-hidden"
                        style={{
                          width: `${activeSize.width}mm`,
                          height: `${activeSize.height}mm`,
                        }}
                      >
                        {renderLabelCardContent(entry)}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Exact Physical mm Print Output rendered directly under document.body outside .no-print */}
        {printableBarcodePortal}
      </div>
    );
  }

  /* =========================================================
     SECTION 2: IMPORT ITEM (Barcode + Smart CSV Import)
     ========================================================= */
  if (section === 'import_item') {
    const handleAddBarcodeItem = (e: React.FormEvent) => {
      e.preventDefault();
      if (!scanBarcodeInput.trim() || !scanItemName.trim()) return;
      const newItem: ItemRecord = {
        id: uid(),
        type: 'product',
        name: scanItemName.trim(),
        code: scanBarcodeInput.trim(),
        categoryId: scanCategoryId || biz.categories[0]?.id || '',
        unit: scanUnit || biz.units[0]?.short || 'PCS',
        secUnit: '',
        convRate: 0,
        buyPrice: Number(scanBuyPrice) || 0,
        sellPrice: Number(scanSellPrice) || Number(scanMrp) || 0,
        mrp: Number(scanMrp) || Number(scanSellPrice) || 0,
        taxMode: 'without',
        discVal: 0,
        discType: 'pct',
        stock: Number(scanStock) || 0,
        minStock: 5,
        expiry: '',
        location: '',
        image: scanImage,
        storeVisible: true,
      };
      onUpdateBiz((b) => ({ ...b, items: [...b.items, newItem] }));
      setImportItemStatus(`Added "${newItem.name}" (Barcode: ${newItem.code}) to inventory.`);
      setScanBarcodeInput('');
      setScanItemName('');
      setScanBuyPrice('');
      setScanSellPrice('');
      setScanMrp('');
      setScanStock('1');
      setScanImage('');
    };

    const handleItemCsvFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        const parsedRes = parseItemsFromCsvText(text, biz);
        if (parsedRes.items.length === 0) {
          setCsvItemPreview([]);
          setImportItemStatus(
            'No valid item rows found in CSV. Ensure columns include Name, Barcode, Category, Unit, Purchase Price, Sale Price, Price, Pic.'
          );
          return;
        }
        setCsvItemPreview(parsedRes.items);
        const colSummary =
          parsedRes.matchedColumns.length > 0
            ? ` · Detected columns: ${parsedRes.matchedColumns.join(', ')}`
            : '';
        setImportItemStatus(
          `Ready to import ${parsedRes.items.length} items${colSummary}.${
            parsedRes.skippedRows > 0 ? ` (${parsedRes.skippedRows} empty rows skipped)` : ''
          }`
        );
      };
      reader.readAsText(file);
    };

    const updateCsvPreviewRow = (
      tempId: string,
      patch: Partial<ItemRecord>,
      categoryName?: string
    ) => {
      setCsvItemPreview((prev) =>
        prev.map((row) =>
          row.tempId === tempId
            ? {
                ...row,
                item: { ...row.item, ...patch },
                ...(categoryName !== undefined ? { categoryName } : {}),
              }
            : row
        )
      );
    };

    const handleBulkLocalImages = async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const normalizeName = (s: string) =>
        s
          .replace(/^.*[\\/]/, '')
          .replace(/\.[^.]+$/, '')
          .trim()
          .toLowerCase();

      const prepared = await Promise.all(
        Array.from(files).map(async (file) => ({
          rawName: file.name.trim().toLowerCase(),
          stem: normalizeName(file.name),
          dataUrl: await readAndCompressImageFile(file, 34000, 360),
        }))
      );

      let matchedCount = 0;
      setCsvItemPreview((prev) =>
        prev.map((row) => {
          const pendingFull = row.pendingImageName.replace(/^.*[\\/]/, '').trim().toLowerCase();
          const pendingStem = normalizeName(row.pendingImageName);
          const barcodeStem = row.item.code.trim().toLowerCase();
          const itemStem = row.item.name.trim().toLowerCase();

          const hit = prepared.find(
            (img) =>
              img.dataUrl &&
              ((pendingFull && img.rawName === pendingFull) ||
                (pendingStem && img.stem === pendingStem) ||
                (barcodeStem && img.stem === barcodeStem) ||
                (itemStem && img.stem === itemStem))
          );
          if (hit && hit.dataUrl) {
            matchedCount++;
            return {
              ...row,
              item: { ...row.item, image: hit.dataUrl },
            };
          }
          return row;
        })
      );
      setImportItemStatus(
        matchedCount > 0
          ? `Matched ${matchedCount} product picture(s) to CSV rows automatically.`
          : 'No filenames matched Pic / Barcode / Item Name. You can click any Pic cell below to attach an image directly.'
      );
    };

    const handleSingleRowImage = async (file: File | undefined) => {
      const targetId = csvPicTargetTempIdRef.current;
      if (!file || !targetId) return;
      const compressed = await readAndCompressImageFile(file, 34000, 360);
      if (!compressed) {
        setImportItemStatus('Could not process selected image file.');
        return;
      }
      updateCsvPreviewRow(targetId, { image: compressed });
      setImportItemStatus('Attached picture to item row.');
    };

    return (
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs p-6 md:p-8 space-y-6">
        <div className="text-center">
          <h2 className="text-lg font-bold text-slate-900">Select Import Method</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl mx-auto">
          <button
            type="button"
            onClick={() => setImportItemMethod('barcode')}
            className={`p-7 rounded-2xl border-2 text-center space-y-3.5 transition-all cursor-pointer relative ${
              importItemMethod === 'barcode'
                ? 'border-indigo-600 bg-indigo-50/20 shadow-sm'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full border-2 absolute top-4 right-4 flex items-center justify-center ${
                importItemMethod === 'barcode' ? 'border-indigo-600' : 'border-slate-300'
              }`}
            >
              {importItemMethod === 'barcode' && (
                <span className="w-2 h-2 rounded-full bg-indigo-600" />
              )}
            </span>
            <div className="w-14 h-14 rounded-full bg-indigo-50 text-indigo-600 mx-auto flex items-center justify-center">
              <Barcode className="w-7 h-7" />
            </div>
            <div className="text-sm font-bold text-slate-900">Import From Barcode</div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Scan or enter barcodes with Name, Category, Unit, Pic, Purchase Price &amp; Sale Price
              to add products quickly.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setImportItemMethod('csv')}
            className={`p-7 rounded-2xl border-2 text-center space-y-3.5 transition-all cursor-pointer relative ${
              importItemMethod === 'csv'
                ? 'border-emerald-600 bg-emerald-50/20 shadow-sm'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full border-2 absolute top-4 right-4 flex items-center justify-center ${
                importItemMethod === 'csv' ? 'border-emerald-600' : 'border-slate-300'
              }`}
            >
              {importItemMethod === 'csv' && (
                <span className="w-2 h-2 rounded-full bg-emerald-600" />
              )}
            </span>
            <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
              <FileSpreadsheet className="w-7 h-7" />
            </div>
            <div className="text-sm font-bold text-slate-900">Import From CSV</div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Upload CSV with Name, Barcode, Category, Unit, Purchase Price, Sale Price, Price, Pic
              &amp; Stock in any column order.
            </p>
          </button>
        </div>

        {importItemStatus && (
          <div className="max-w-5xl mx-auto px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 text-center">
            {importItemStatus}
          </div>
        )}

        {importItemMethod === 'barcode' ? (
          <form
            onSubmit={handleAddBarcodeItem}
            className="max-w-3xl mx-auto border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Scan / Enter Barcode *
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    required
                    value={scanBarcodeInput}
                    onChange={(e) => setScanBarcodeInput(e.target.value)}
                    placeholder="Scan barcode number..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => setScanCamOpen(true)}
                    title="Scan barcode with camera"
                    className="px-2.5 py-2 border border-slate-300 rounded-lg bg-slate-50 hover:bg-indigo-50 text-indigo-600 shrink-0 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Item Name *</label>
                <input
                  type="text"
                  required
                  value={scanItemName}
                  onChange={(e) => setScanItemName(e.target.value)}
                  placeholder="Product name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Category</label>
                <select
                  value={scanCategoryId}
                  onChange={(e) => setScanCategoryId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">General</option>
                  {biz.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Unit</label>
                <select
                  value={scanUnit}
                  onChange={(e) => setScanUnit(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {biz.units.map((u) => (
                    <option key={u.id} value={u.short}>
                      {u.short} ({u.name})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Purchase Price</label>
                <input
                  type="number"
                  step="0.01"
                  value={scanBuyPrice}
                  onChange={(e) => setScanBuyPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Sale Price</label>
                <input
                  type="number"
                  step="0.01"
                  value={scanSellPrice}
                  onChange={(e) => setScanSellPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Price / MRP</label>
                <input
                  type="number"
                  step="0.01"
                  value={scanMrp}
                  onChange={(e) => setScanMrp(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Opening Stock</label>
                <input
                  type="number"
                  value={scanStock}
                  onChange={(e) => setScanStock(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Product Pic</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => scanPicInputRef.current?.click()}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{scanImage ? 'Change Pic' : 'Upload Pic'}</span>
                  </button>
                  {scanImage && (
                    <img
                      src={scanImage}
                      alt="Item"
                      className="w-8 h-8 rounded object-cover border border-slate-200"
                    />
                  )}
                  <input
                    ref={scanPicInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const img = await readAndCompressImageFile(f, 34000, 360);
                      if (img) setScanImage(img);
                    }}
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white font-bold rounded-lg cursor-pointer"
              >
                + Save Barcode Item
              </button>
            </div>
            <CameraBarcodeScannerModal
              open={scanCamOpen}
              title="Scan Product Barcode"
              subtitle="Scanned barcode number will fill automatically"
              onDetected={(code) => {
                setScanBarcodeInput(code);
                setScanCamOpen(false);
              }}
              onClose={() => setScanCamOpen(false)}
            />
          </form>
        ) : (
          <div className="max-w-5xl mx-auto border border-slate-200 rounded-xl p-5 md:p-6 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">Upload Items CSV</div>
                <div className="text-slate-500 mt-0.5">
                  Supported Columns (any order): Name, Barcode, Category, Unit, Purchase Price,
                  Sale Price, Price / MRP, Pic (Image URL or filename), Stock, MinStock, Expiry,
                  Location
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadCsv('items-template.csv', [
                    [
                      'Name',
                      'Barcode',
                      'Category',
                      'Unit',
                      'PurchasePrice',
                      'SalePrice',
                      'Price',
                      'Pic',
                      'Stock',
                      'MinStock',
                      'Expiry',
                      'Location',
                    ],
                    [
                      'Sample Shampoo 400ml',
                      '896100100101',
                      'Beauty',
                      'PCS',
                      '320',
                      '450',
                      '480',
                      'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=400',
                      '20',
                      '5',
                      '',
                      'Rack A',
                    ],
                  ])
                }
                className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download Template
              </button>
            </div>

            <div
              onClick={() => itemFileRef.current?.click()}
              className="border-2 border-dashed border-slate-300 rounded-xl p-7 text-center cursor-pointer hover:border-emerald-500 transition-colors"
            >
              <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              <div className="font-bold text-slate-700">Click to browse CSV file</div>
              <div className="text-[11px] text-slate-400 mt-1">
                Supports comma, semicolon, or tab separated CSV files with header names in any order
              </div>
              <input
                ref={itemFileRef}
                type="file"
                accept=".csv,.txt,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) handleItemCsvFile(f);
                }}
              />
            </div>

            <input
              ref={csvBulkPicInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleBulkLocalImages(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={csvRowPicInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void handleSingleRowImage(f);
              }}
            />

            {csvItemPreview.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-bold text-slate-800">
                      Preview ({csvItemPreview.length} items)
                    </span>
                    <button
                      type="button"
                      onClick={() => csvBulkPicInputRef.current?.click()}
                      className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      title="Select multiple pictures from your device to auto-match by Pic filename, Barcode, or Item Name"
                    >
                      <ImagePlus className="w-3.5 h-3.5" /> Attach / Match Local Pictures
                    </button>
                    <label className="inline-flex items-center gap-1.5 text-slate-600 font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={csvUpdateExistingByBarcode}
                        onChange={(e) => setCsvUpdateExistingByBarcode(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Update existing item if Barcode matches</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCsvItemPreview([]);
                        setImportItemStatus('');
                      }}
                      className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold rounded-lg cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const importedCount = csvItemPreview.length;
                        onUpdateBiz((b) =>
                          applyParsedCsvItemsToBusiness(b, csvItemPreview, {
                            updateExistingByBarcode: csvUpdateExistingByBarcode,
                          })
                        );
                        setImportItemStatus(
                          `Successfully imported ${importedCount} items with Barcode, Prices, Category, Unit & Pictures!`
                        );
                        setCsvItemPreview([]);
                      }}
                      className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Import {csvItemPreview.length} Items</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-[420px]">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase sticky top-0 z-10">
                      <tr>
                        <th className="py-2 px-2.5 font-semibold">Pic</th>
                        <th className="py-2 px-2.5 font-semibold">Barcode</th>
                        <th className="py-2 px-2.5 font-semibold">Name</th>
                        <th className="py-2 px-2.5 font-semibold">Category</th>
                        <th className="py-2 px-2.5 font-semibold">Unit</th>
                        <th className="py-2 px-2.5 font-semibold text-right">Purchase Price</th>
                        <th className="py-2 px-2.5 font-semibold text-right">Sale Price</th>
                        <th className="py-2 px-2.5 font-semibold text-right">Price / MRP</th>
                        <th className="py-2 px-2.5 font-semibold text-right">Stock</th>
                        <th className="py-2 px-2 text-center font-semibold">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {csvItemPreview.map((row) => {
                        const existingMatch =
                          csvUpdateExistingByBarcode &&
                          biz.items.some(
                            (ex) =>
                              ex.code.trim().toLowerCase() === row.item.code.trim().toLowerCase()
                          );
                        return (
                          <tr key={row.tempId} className="hover:bg-slate-50/70">
                            <td className="py-1.5 px-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  csvPicTargetTempIdRef.current = row.tempId;
                                  csvRowPicInputRef.current?.click();
                                }}
                                title={
                                  row.pendingImageName
                                    ? `Click to attach "${row.pendingImageName}"`
                                    : 'Click to upload/change product picture'
                                }
                                className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 hover:border-indigo-400 flex items-center justify-center overflow-hidden cursor-pointer shrink-0"
                              >
                                {row.item.image ? (
                                  <img
                                    src={row.item.image}
                                    alt={row.item.name}
                                    className="w-full h-full object-cover"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <ImagePlus className="w-4 h-4 text-slate-400" />
                                )}
                              </button>
                            </td>
                            <td className="py-1.5 px-2.5">
                              <input
                                type="text"
                                value={row.item.code}
                                onChange={(e) =>
                                  updateCsvPreviewRow(row.tempId, { code: e.target.value })
                                }
                                className="w-28 px-2 py-1 border border-slate-200 rounded font-mono-num bg-white"
                              />
                              {existingMatch && (
                                <div className="text-[10px] text-indigo-600 font-semibold mt-0.5">
                                  Updates existing
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2.5">
                              <input
                                type="text"
                                value={row.item.name}
                                onChange={(e) =>
                                  updateCsvPreviewRow(row.tempId, { name: e.target.value })
                                }
                                className="w-40 px-2 py-1 border border-slate-200 rounded bg-white font-semibold"
                              />
                            </td>
                            <td className="py-1.5 px-2.5">
                              <input
                                type="text"
                                value={row.categoryName}
                                placeholder="General"
                                onChange={(e) =>
                                  updateCsvPreviewRow(row.tempId, {}, e.target.value)
                                }
                                className="w-24 px-2 py-1 border border-slate-200 rounded bg-white"
                              />
                            </td>
                            <td className="py-1.5 px-2.5">
                              <input
                                type="text"
                                value={row.item.unit}
                                onChange={(e) =>
                                  updateCsvPreviewRow(row.tempId, { unit: e.target.value })
                                }
                                className="w-16 px-2 py-1 border border-slate-200 rounded bg-white font-mono-num"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              <input
                                type="number"
                                step="0.01"
                                value={row.item.buyPrice}
                                onChange={(e) =>
                                  updateCsvPreviewRow(row.tempId, {
                                    buyPrice: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-20 px-2 py-1 border border-slate-200 rounded bg-white text-right font-mono-num"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              <input
                                type="number"
                                step="0.01"
                                value={row.item.sellPrice}
                                onChange={(e) =>
                                  updateCsvPreviewRow(row.tempId, {
                                    sellPrice: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-20 px-2 py-1 border border-slate-200 rounded bg-white text-right font-mono-num"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              <input
                                type="number"
                                step="0.01"
                                value={row.item.mrp}
                                onChange={(e) =>
                                  updateCsvPreviewRow(row.tempId, {
                                    mrp: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-20 px-2 py-1 border border-slate-200 rounded bg-white text-right font-mono-num"
                              />
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              <input
                                type="number"
                                value={row.item.stock}
                                onChange={(e) =>
                                  updateCsvPreviewRow(row.tempId, {
                                    stock: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-16 px-2 py-1 border border-slate-200 rounded bg-white text-right font-mono-num"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setCsvItemPreview((prev) =>
                                    prev.filter((r) => r.tempId !== row.tempId)
                                  )
                                }
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Remove row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  /* =========================================================
     SECTION 3: IMPORT PARTIES (image_e872cd71.png)
     ========================================================= */
  if (section === 'import_parties') {
    const handlePartyCsvFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        if (lines.length < 2) {
          setImportPartyStatus('CSV file is empty or missing rows.');
          return;
        }
        const parsed: PartyRecord[] = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = parseCsvLine(lines[i]);
          const name = cols[0];
          if (!name) continue;
          const rawType = (cols[1] || 'customer').toLowerCase();
          const type: 'customer' | 'supplier' | 'both' =
            rawType === 'supplier' ? 'supplier' : rawType === 'both' ? 'both' : 'customer';
          parsed.push({
            id: uid(),
            name,
            type,
            phone: cols[2] || '',
            balance: Number(cols[3]) || 0,
            email: cols[4] || undefined,
            gstNumber: cols[5] || undefined,
            billingAddress: cols[6] || undefined,
          });
        }
        setCsvPartyPreview(parsed);
        setImportPartyStatus(`Parsed ${parsed.length} parties from CSV.`);
      };
      reader.readAsText(file);
    };

    return (
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs p-8 space-y-6">
        <div className="text-center space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Import Parties</h2>
          <p className="text-xs text-slate-500">Import your parties from a CSV file</p>
        </div>

        <div className="max-w-2xl mx-auto space-y-5">
          <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setImportPartyTab('upload')}
              className={`py-2 rounded-lg cursor-pointer ${
                importPartyTab === 'upload' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Upload CSV
            </button>
            <button
              type="button"
              onClick={() => setImportPartyTab('template')}
              className={`py-2 rounded-lg cursor-pointer ${
                importPartyTab === 'template'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              Download Template
            </button>
          </div>

          {importPartyStatus && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {importPartyStatus}
            </div>
          )}

          {importPartyTab === 'upload' ? (
            <div className="border border-slate-200 rounded-2xl p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Upload your CSV file</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload a CSV file with your parties. Make sure it follows the required format.
                </p>
              </div>

              <div
                onClick={() => partyFileRef.current?.click()}
                className="border-2 border-dashed border-slate-200 rounded-xl py-12 px-4 text-center cursor-pointer hover:border-indigo-400"
              >
                <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <div className="text-xs font-bold text-slate-800">
                  Drop your file here or click to browse
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Support for CSV files</div>
                <input
                  ref={partyFileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePartyCsvFile(f);
                  }}
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={csvPartyPreview.length === 0}
                  onClick={() => {
                    onUpdateBiz((b) => ({ ...b, parties: [...b.parties, ...csvPartyPreview] }));
                    setImportPartyStatus(`Imported ${csvPartyPreview.length} parties successfully!`);
                    setCsvPartyPreview([]);
                  }}
                  className="px-5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  Import Parties {csvPartyPreview.length > 0 ? `(${csvPartyPreview.length})` : ''}
                </button>
              </div>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-2xl p-6 text-center space-y-4">
              <FileSpreadsheet className="w-10 h-10 text-emerald-600 mx-auto" />
              <div className="text-sm font-bold text-slate-900">Download Parties CSV Template</div>
              <p className="text-xs text-slate-500">
                Columns: Name, Type (customer/supplier/both), Phone, Balance, Email, GST, Address
              </p>
              <button
                type="button"
                onClick={() =>
                  downloadCsv('parties-template.csv', [
                    ['Name', 'Type', 'Phone', 'Balance', 'Email', 'GST', 'Address'],
                    ['Sample Trader', 'customer', '+923001234567', '0', 'info@example.com', '', 'Lahore'],
                  ])
                }
                className="px-5 py-2 bg-[var(--app-primary)] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" /> Download Template
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* =========================================================
     SECTION 4: UPDATE ITEMS IN BULK (image_608f28b5.png)
     ========================================================= */
  if (section === 'bulk_update_items') {
    const filteredBulkItems = biz.items.filter((it) => {
      if (bulkCategoryId !== 'all' && it.categoryId !== bulkCategoryId) return false;
      const q = bulkSearch.trim().toLowerCase();
      if (q) {
        return it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q);
      }
      return true;
    });

    const getMergedItem = (it: ItemRecord): ItemRecord => ({
      ...it,
      ...(bulkEdits[it.id] || {}),
    });

    const setField = (id: string, patch: Partial<ItemRecord>) => {
      setBulkSavedMsg('');
      setBulkEdits((prev) => ({
        ...prev,
        [id]: { ...(prev[id] || {}), ...patch },
      }));
    };

    const pendingCount = Object.keys(bulkEdits).length;

    const applyBulkTax = (field: 'taxMode' | 'itemTaxRate', value: string | number) => {
      const targetIds =
        bulkSelectedIds.size > 0
          ? Array.from(bulkSelectedIds)
          : filteredBulkItems.map((i) => i.id);
      if (targetIds.length === 0) return;
      setBulkSavedMsg('');
      setBulkEdits((prev) => {
        const next = { ...prev };
        targetIds.forEach((id) => {
          next[id] = { ...(next[id] || {}), [field]: value };
        });
        return next;
      });
    };

    const applyBulkDiscount = (val: number, type: 'pct' | 'flat', showOnWeb: boolean) => {
      const targetIds =
        bulkSelectedIds.size > 0
          ? Array.from(bulkSelectedIds)
          : filteredBulkItems.map((i) => i.id);
      if (targetIds.length === 0) return;
      const safeVal = Math.max(0, Number(val) || 0);
      setBulkSavedMsg('');
      setBulkEdits((prev) => {
        const next = { ...prev };
        targetIds.forEach((id) => {
          next[id] = {
            ...(next[id] || {}),
            discVal: safeVal,
            discType: type,
            showDiscountOnOnlineStore: safeVal > 0 ? showOnWeb : false,
          };
        });
        return next;
      });
    };

    const handleSaveBulkUpdates = () => {
      if (pendingCount === 0) return;
      const now = Date.now();
      onUpdateBiz((b) => ({
        ...b,
        items: b.items.map((it) =>
          bulkEdits[it.id] ? { ...it, ...bulkEdits[it.id], updatedAt: now } : it
        ),
      }));
      setBulkSavedMsg(`Updated ${pendingCount} items successfully.`);
      setBulkEdits({});
    };

    return (
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden flex flex-col">
        {/* Top Row */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Bulk Update Items</h2>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={bulkSearch}
                onChange={(e) => setBulkSearch(e.target.value)}
                placeholder="Search by name, code, or HSN..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
              {(
                [
                  ['pricing', 'Pricing'],
                  ['stock', 'Stock'],
                  ['info', 'Item Info'],
                  ['other', 'Other'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBulkTab(key)}
                  className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                    bulkTab === key ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                downloadCsv('bulk-items.csv', [
                  ['Name', 'Code', 'BuyPrice', 'SellPrice', 'DiscVal', 'DiscType', 'MRP', 'Stock', 'ShowDiscOnWeb'],
                  ...filteredBulkItems.map((i) => [
                    i.name,
                    i.code,
                    String(i.buyPrice),
                    String(i.sellPrice),
                    String(i.discVal || 0),
                    i.discType || 'pct',
                    String(i.mrp),
                    String(i.stock),
                    i.showDiscountOnOnlineStore ? 'YES' : 'NO',
                  ]),
                ])
              }
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>

            <button
              type="button"
              onClick={() => bulkUploadRef.current?.click()}
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Upload
            </button>
            <input
              ref={bulkUploadRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const lines = String(reader.result || '').split(/\r?\n/).filter(Boolean);
                  const nextEdits: Record<string, Partial<ItemRecord>> = { ...bulkEdits };
                  for (let i = 1; i < lines.length; i++) {
                    const cols = parseCsvLine(lines[i]);
                    const matched = biz.items.find(
                      (it) =>
                        it.name.toLowerCase() === (cols[0] || '').toLowerCase() ||
                        (cols[1] && it.code === cols[1])
                    );
                    if (matched) {
                      const webFlagRaw = String(cols[8] || '').trim().toLowerCase();
                      const showDiscWeb =
                        cols[8] !== undefined && cols[8] !== ''
                          ? webFlagRaw === 'yes' || webFlagRaw === 'true' || webFlagRaw === '1'
                          : matched.showDiscountOnOnlineStore;
                      nextEdits[matched.id] = {
                        buyPrice: Number(cols[2]) || matched.buyPrice,
                        sellPrice: Number(cols[3]) || matched.sellPrice,
                        discVal: cols[4] !== undefined && cols[4] !== '' ? Number(cols[4]) : matched.discVal,
                        discType:
                          cols[5] === 'flat' || cols[5] === 'pct'
                            ? cols[5]
                            : matched.discType,
                        mrp: Number(cols[6]) || matched.mrp,
                        stock: Number(cols[7]) || matched.stock,
                        showDiscountOnOnlineStore: Boolean(showDiscWeb),
                      };
                    }
                  }
                  setBulkEdits(nextEdits);
                };
                reader.readAsText(file);
              }}
            />
          </div>
        </div>

        {/* Second Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={bulkCategoryId}
              onChange={(e) => setBulkCategoryId(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white cursor-pointer"
            >
              <option value="all">All Categories</option>
              {biz.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <span className="text-slate-500">{bulkSelectedIds.size} items selected</span>

            <button
              type="button"
              onClick={() =>
                setBulkSelectedIds(
                  bulkSelectedIds.size === filteredBulkItems.length
                    ? new Set()
                    : new Set(filteredBulkItems.map((i) => i.id))
                )
              }
              className="text-blue-600 font-semibold hover:underline cursor-pointer"
            >
              Select All {filteredBulkItems.length} Items
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Bulk Discount Box (Apply / Clear Offer in 1 Click) */}
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1">
              <span className="px-1.5 font-semibold text-slate-600">Discount:</span>
              <div className="flex border border-slate-200 rounded overflow-hidden bg-white">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={bulkDiscVal}
                  onChange={(e) => setBulkDiscVal(e.target.value)}
                  placeholder="0"
                  className="w-16 px-2 py-1 text-xs font-mono-num focus:outline-none"
                />
                <select
                  value={bulkDiscType}
                  onChange={(e) => setBulkDiscType(e.target.value as 'pct' | 'flat')}
                  className="px-2 py-1 text-xs bg-slate-50 border-l border-slate-200 text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="pct">Percentage</option>
                  <option value="flat">Amount</option>
                </select>
              </div>
              <label
                className="flex items-center gap-1.5 px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 cursor-pointer select-none"
                title="Apply this same discount on your Online Store website showing both Original and Discounted price"
              >
                <input
                  type="checkbox"
                  checked={bulkApplyDiscToWeb}
                  onChange={(e) => setBulkApplyDiscToWeb(e.target.checked)}
                  className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                />
                <span>Online Web</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  applyBulkDiscount(Number(bulkDiscVal) || 0, bulkDiscType, bulkApplyDiscToWeb)
                }
                className="px-2.5 py-1 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white font-semibold rounded cursor-pointer"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkDiscVal('0');
                  applyBulkDiscount(0, 'pct', false);
                }}
                title="Remove discount from selected/filtered items"
                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold rounded cursor-pointer"
              >
                Clear Offer (0)
              </button>
            </div>

            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value === 'with' || e.target.value === 'without') {
                  applyBulkTax('taxMode', e.target.value);
                  e.target.value = '';
                }
              }}
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white cursor-pointer"
            >
              <option value="">Update Tax Type</option>
              <option value="without">Excluded</option>
              <option value="with">Included</option>
            </select>

            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value !== '') {
                  applyBulkTax('itemTaxRate', Number(e.target.value));
                  e.target.value = '';
                }
              }}
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white cursor-pointer"
            >
              <option value="">Update Tax Slab</option>
              <option value="0">0%</option>
              <option value="5">GST@5%</option>
              <option value="12">GST@12%</option>
              <option value="17">GST@17%</option>
              <option value="18">GST@18%</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px] z-10">
              <tr>
                <th className="py-2.5 px-3 w-8">
                  <input
                    type="checkbox"
                    checked={
                      filteredBulkItems.length > 0 &&
                      bulkSelectedIds.size === filteredBulkItems.length
                    }
                    onChange={(e) =>
                      setBulkSelectedIds(
                        e.target.checked
                          ? new Set(filteredBulkItems.map((i) => i.id))
                          : new Set()
                      )
                    }
                  />
                </th>
                <th className="py-2.5 px-2 text-left font-semibold">#</th>
                <th className="py-2.5 px-3 text-left font-semibold">ITEM NAME</th>
                <th className="py-2.5 px-3 text-left font-semibold">CATEGORY</th>
                {bulkTab === 'pricing' && (
                  <>
                    <th className="py-2.5 px-3 text-left font-semibold">PURCHASE PRICE</th>
                    <th className="py-2.5 px-3 text-left font-semibold">TAX TYPE</th>
                    <th className="py-2.5 px-3 text-left font-semibold">SALE PRICE</th>
                    <th className="py-2.5 px-3 text-left font-semibold">DISC. ON SALE PRICE</th>
                    <th className="py-2.5 px-3 text-left font-semibold">TAX RATE</th>
                  </>
                )}
                {bulkTab === 'stock' && (
                  <>
                    <th className="py-2.5 px-3 text-left font-semibold">STOCK</th>
                    <th className="py-2.5 px-3 text-left font-semibold">MIN STOCK</th>
                    <th className="py-2.5 px-3 text-left font-semibold">UNIT</th>
                    <th className="py-2.5 px-3 text-left font-semibold">LOCATION</th>
                  </>
                )}
                {bulkTab === 'info' && (
                  <>
                    <th className="py-2.5 px-3 text-left font-semibold">ITEM CODE</th>
                    <th className="py-2.5 px-3 text-left font-semibold">MRP</th>
                    <th className="py-2.5 px-3 text-left font-semibold">DISC %</th>
                    <th className="py-2.5 px-3 text-left font-semibold">EXPIRY</th>
                  </>
                )}
                {bulkTab === 'other' && (
                  <>
                    <th className="py-2.5 px-3 text-left font-semibold">TYPE</th>
                    <th className="py-2.5 px-3 text-left font-semibold">SEC. UNIT</th>
                    <th className="py-2.5 px-3 text-left font-semibold">CONV RATE</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBulkItems.map((raw, idx) => {
                const it = getMergedItem(raw);
                const checked = bulkSelectedIds.has(raw.id);
                return (
                  <tr key={raw.id} className={bulkEdits[raw.id] ? 'bg-indigo-50/30' : 'hover:bg-slate-50'}>
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setBulkSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(raw.id);
                            else next.delete(raw.id);
                            return next;
                          });
                        }}
                      />
                    </td>
                    <td className="py-2 px-2 font-mono-num text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-3 font-bold text-slate-900">
                      <input
                        type="text"
                        value={it.name}
                        onChange={(e) => setField(raw.id, { name: e.target.value })}
                        className="w-full min-w-[160px] px-2 py-1 border border-transparent hover:border-slate-200 focus:border-indigo-400 rounded bg-transparent font-bold"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={it.categoryId}
                        onChange={(e) => setField(raw.id, { categoryId: e.target.value })}
                        className="px-2 py-1 border border-slate-200 rounded bg-white"
                      >
                        <option value="">General</option>
                        {biz.categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </td>

                    {bulkTab === 'pricing' && (
                      <>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.01"
                            value={it.buyPrice}
                            onChange={(e) => setField(raw.id, { buyPrice: Number(e.target.value) })}
                            className="w-24 px-2 py-1 border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={it.taxMode}
                            onChange={(e) =>
                              setField(raw.id, { taxMode: e.target.value as 'with' | 'without' })
                            }
                            className="px-2 py-1 border border-slate-200 rounded bg-white"
                          >
                            <option value="without">Excluded</option>
                            <option value="with">Included</option>
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.01"
                            value={it.sellPrice}
                            onChange={(e) => setField(raw.id, { sellPrice: Number(e.target.value) })}
                            className="w-24 px-2 py-1 border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3">
                          {(() => {
                            const baseSale = Math.max(
                              0,
                              Number(typeof it.storePrice === 'number' ? it.storePrice : it.sellPrice) || 0
                            );
                            const discPreview = computeItemDiscountedPrice(
                              baseSale,
                              it.discVal,
                              it.discType
                            );
                            const showWeb = Boolean(it.showDiscountOnOnlineStore);
                            return (
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <div className="flex border border-slate-300 rounded-lg overflow-hidden bg-white w-40">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={it.discVal}
                                      onChange={(e) =>
                                        setField(raw.id, {
                                          discVal: Math.max(0, Number(e.target.value) || 0),
                                        })
                                      }
                                      className="w-14 flex-1 px-2 py-1 text-xs font-mono-num text-right focus:outline-none"
                                    />
                                    <select
                                      value={it.discType || 'pct'}
                                      onChange={(e) =>
                                        setField(raw.id, {
                                          discType: e.target.value as 'pct' | 'flat',
                                        })
                                      }
                                      className="px-1.5 py-1 text-xs bg-slate-50 border-l border-slate-300 text-slate-700 focus:outline-none cursor-pointer"
                                    >
                                      <option value="pct">%</option>
                                      <option value="flat">Amt</option>
                                    </select>
                                  </div>
                                  <label
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 whitespace-nowrap cursor-pointer select-none"
                                    title="Show discounted price on Online Store website"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={showWeb}
                                      onChange={(e) =>
                                        setField(raw.id, {
                                          showDiscountOnOnlineStore: e.target.checked,
                                        })
                                      }
                                      className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                                    />
                                    <span>Web</span>
                                  </label>
                                </div>
                                {showWeb && discPreview.hasDiscount && (
                                  <div className="text-[10px] font-mono-num text-emerald-700 flex items-center gap-1.5">
                                    <span>Web:</span>
                                    <span className="line-through text-slate-400">
                                      {formatCurrency(biz.currency, discPreview.originalPrice)}
                                    </span>
                                    <span className="font-bold">
                                      {formatCurrency(biz.currency, discPreview.finalPrice)}
                                    </span>
                                    <span className="text-emerald-800 font-semibold">
                                      ({discPreview.discountPct}% off)
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={it.itemTaxRate ?? biz.taxRate ?? 0}
                            onChange={(e) =>
                              setField(raw.id, { itemTaxRate: Number(e.target.value) })
                            }
                            className="px-2 py-1 border border-slate-200 rounded bg-white"
                          >
                            <option value={0}>0%</option>
                            <option value={5}>GST@5%</option>
                            <option value={12}>GST@12%</option>
                            <option value={17}>GST@17%</option>
                            <option value={18}>GST@18%</option>
                          </select>
                        </td>
                      </>
                    )}

                    {bulkTab === 'stock' && (
                      <>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            value={it.stock}
                            onChange={(e) => setField(raw.id, { stock: Number(e.target.value) })}
                            className="w-24 px-2 py-1 border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            value={it.minStock}
                            onChange={(e) => setField(raw.id, { minStock: Number(e.target.value) })}
                            className="w-24 px-2 py-1 border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.unit}
                            onChange={(e) => setField(raw.id, { unit: e.target.value })}
                            className="w-20 px-2 py-1 border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.location}
                            onChange={(e) => setField(raw.id, { location: e.target.value })}
                            className="w-28 px-2 py-1 border border-slate-200 rounded"
                          />
                        </td>
                      </>
                    )}

                    {bulkTab === 'info' && (
                      <>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.code}
                            onChange={(e) => setField(raw.id, { code: e.target.value })}
                            className="w-28 px-2 py-1 border border-slate-200 rounded font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.01"
                            value={it.mrp}
                            onChange={(e) => setField(raw.id, { mrp: Number(e.target.value) })}
                            className="w-24 px-2 py-1 border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={it.discVal}
                              onChange={(e) =>
                                setField(raw.id, {
                                  discVal: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-20 px-2 py-1 border border-slate-200 rounded text-right font-mono-num"
                            />
                            <label
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 whitespace-nowrap cursor-pointer select-none"
                              title="Show discounted price on Online Store website"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(it.showDiscountOnOnlineStore)}
                                onChange={(e) =>
                                  setField(raw.id, {
                                    showDiscountOnOnlineStore: e.target.checked,
                                  })
                                }
                                className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                              />
                              <span>Web</span>
                            </label>
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="date"
                            value={it.expiry}
                            onChange={(e) => setField(raw.id, { expiry: e.target.value })}
                            className="px-2 py-1 border border-slate-200 rounded font-mono-num"
                          />
                        </td>
                      </>
                    )}

                    {bulkTab === 'other' && (
                      <>
                        <td className="py-2 px-3">
                          <select
                            value={it.type}
                            onChange={(e) =>
                              setField(raw.id, { type: e.target.value as 'product' | 'service' })
                            }
                            className="px-2 py-1 border border-slate-200 rounded bg-white"
                          >
                            <option value="product">Product</option>
                            <option value="service">Service</option>
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.secUnit}
                            onChange={(e) => setField(raw.id, { secUnit: e.target.value })}
                            className="w-20 px-2 py-1 border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            value={it.convRate}
                            onChange={(e) => setField(raw.id, { convRate: Number(e.target.value) })}
                            className="w-20 px-2 py-1 border border-slate-200 rounded text-right font-mono-num"
                          />
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
          <div className="flex items-center gap-3">
            <span className="text-slate-600">{pendingCount} items have pending changes.</span>
            {bulkSavedMsg && <span className="text-emerald-600 font-bold">{bulkSavedMsg}</span>}
          </div>

          <button
            type="button"
            disabled={pendingCount === 0}
            onClick={handleSaveBulkUpdates}
            className="px-5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] disabled:opacity-40 text-white font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> Update {pendingCount} Items
          </button>
        </div>
      </div>
    );
  }

  /* =========================================================
     SECTION 5: EXPORT ITEM (image_95178d4b.png)
     ========================================================= */
  if (section === 'export_item') {
    const runExportItems = (fmt: 'csv' | 'excel' | 'pdf') => {
      if (fmt === 'pdf') {
        window.print();
        return;
      }
      const rows = [
        [
          'Name',
          'Barcode',
          'Category',
          'Unit',
          'PurchasePrice',
          'SalePrice',
          'Price',
          'Pic',
          'Stock',
          'Location',
        ],
        ...biz.items.map((it) => [
          it.name,
          it.code,
          biz.categories.find((c) => c.id === it.categoryId)?.name || 'General',
          it.unit,
          String(it.buyPrice),
          String(it.sellPrice),
          String(it.mrp),
          it.image || '',
          String(it.stock),
          it.location,
        ]),
      ];
      downloadCsv(fmt === 'excel' ? `items-excel-${todayStr()}.csv` : `items-${todayStr()}.csv`, rows);
    };

    return (
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs p-8 space-y-8">
        <div className="text-center">
          <h2 className="text-lg font-bold text-slate-900">Select Export Format</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 max-w-4xl mx-auto">
          {(
            [
              {
                id: 'csv' as const,
                title: 'CSV',
                desc: 'Export your items to a CSV file. Compatible with most spreadsheet applications and data processing tools.',
                color: 'blue',
              },
              {
                id: 'excel' as const,
                title: 'Excel',
                desc: 'Export your items to an Excel file. Includes formatting and structured columns for inventory.',
                color: 'emerald',
              },
              {
                id: 'pdf' as const,
                title: 'PDF',
                desc: 'Export your items to a PDF file. Perfect for printing or sharing inventory reports with others.',
                color: 'rose',
              },
            ] as const
          ).map((card) => {
            const active = exportItemFormat === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setExportItemFormat(card.id)}
                className={`p-7 rounded-2xl border-2 text-center space-y-3 transition-all cursor-pointer relative ${
                  active
                    ? 'border-indigo-600 bg-indigo-50/20 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full border-2 absolute top-4 right-4 flex items-center justify-center ${
                    active ? 'border-indigo-600' : 'border-slate-300'
                  }`}
                >
                  {active && <span className="w-2 h-2 rounded-full bg-indigo-600" />}
                </span>
                <div
                  className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center ${
                    card.color === 'blue'
                      ? 'bg-indigo-50 text-indigo-600'
                      : card.color === 'emerald'
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-rose-50 text-rose-600'
                  }`}
                >
                  <FileText className="w-7 h-7" />
                </div>
                <div className="text-sm font-bold text-slate-900">{card.title}</div>
                <p className="text-xs text-slate-500 leading-relaxed">{card.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="text-center">
          <button
            type="button"
            onClick={() => runExportItems(exportItemFormat)}
            className="px-6 py-2.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export {biz.items.length} Items (
            {exportItemFormat.toUpperCase()})
          </button>
        </div>

        {/* Printable Inventory Table rendered outside .no-print */}
        {typeof document !== 'undefined' &&
          createPortal(
            <div className="hidden print:block p-6 bg-white text-slate-900">
              <h2 className="text-base font-bold mb-2">{biz.name} — Inventory List</h2>
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 p-1.5 text-left">Name</th>
                    <th className="border border-slate-300 p-1.5 text-left">Code</th>
                    <th className="border border-slate-300 p-1.5 text-right">Buy</th>
                    <th className="border border-slate-300 p-1.5 text-right">Sell</th>
                    <th className="border border-slate-300 p-1.5 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {biz.items.map((it) => (
                    <tr key={it.id}>
                      <td className="border border-slate-300 p-1.5">{it.name}</td>
                      <td className="border border-slate-300 p-1.5">{it.code}</td>
                      <td className="border border-slate-300 p-1.5 text-right">{it.buyPrice}</td>
                      <td className="border border-slate-300 p-1.5 text-right">{it.sellPrice}</td>
                      <td className="border border-slate-300 p-1.5 text-right">{it.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>,
            document.body
          )}
      </div>
    );
  }

  /* =========================================================
     SECTION 6: EXPORT PARTIES (image_afcb4d9d.png)
     ========================================================= */
  if (section === 'export_parties') {
    const selectedCount = Object.values(exportFields).filter(Boolean).length;

    const handleExportPartiesCsv = () => {
      const filtered = biz.parties.filter((p) => {
        if (exportPartyType !== 'all' && p.type !== exportPartyType) return false;
        if (exportPartyBalance === 'receivable' && p.balance <= 0) return false;
        if (exportPartyBalance === 'payable' && p.balance >= 0) return false;
        return true;
      });
      const headers: string[] = [];
      const keys: string[] = [];
      const map: [string, string][] = [
        ['name', 'Party Name'],
        ['gstType', 'Tax Type'],
        ['gstNumber', 'GST'],
        ['phone', 'Phone'],
        ['email', 'Email'],
        ['groupId', 'Group'],
        ['state', 'State'],
        ['billingAddress', 'Billing Address'],
        ['shippingAddress', 'Shipping Address'],
        ['balance', 'Opening Balance'],
        ['asOfDate', 'Opening Balance Date'],
      ];
      map.forEach(([k, label]) => {
        if (exportFields[k]) {
          keys.push(k);
          headers.push(label);
        }
      });

      const rows = filtered.map((p) =>
        keys.map((k) => {
          if (k === 'groupId') {
            return (biz.partyGroups || []).find((g) => g.id === p.groupId)?.name || '';
          }
          if (k === 'gstType') return p.gstType || 'Unregistered';
          const v = p[k as keyof PartyRecord];
          return v !== undefined ? String(v) : '';
        })
      );
      downloadCsv(`parties-export-${todayStr()}.csv`, [headers, ...rows]);
    };

    return (
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs p-8 space-y-6">
        <div className="text-center space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Export Parties</h2>
          <p className="text-xs text-slate-500">Export parties from a CSV file</p>
        </div>

        <div className="max-w-3xl mx-auto space-y-5">
          <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setExportPartyTab('fields')}
              className={`py-2 rounded-lg cursor-pointer ${
                exportPartyTab === 'fields'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              Select Fields
            </button>
            <button
              type="button"
              onClick={() => setExportPartyTab('filters')}
              className={`py-2 rounded-lg cursor-pointer ${
                exportPartyTab === 'filters'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              Apply Filters
            </button>
          </div>

          {exportPartyTab === 'fields' ? (
            <div className="border border-slate-200 rounded-2xl p-6 space-y-5 text-xs">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Select Fields to Export</h3>
                <p className="text-slate-500 mt-0.5">
                  Choose which fields to include in your export file.
                </p>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setExportFields({
                      name: true,
                      gstType: true,
                      gstNumber: true,
                      phone: true,
                      email: true,
                      groupId: true,
                      state: true,
                      billingAddress: true,
                      shippingAddress: true,
                      shippingEnabled: true,
                      balance: true,
                      asOfDate: true,
                    })
                  }
                  className="px-3.5 py-1.5 border border-slate-200 rounded-lg font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Select All
                </button>
                <span className="text-slate-500 font-semibold">{selectedCount} Fields selected</span>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="font-bold text-slate-500 mb-2">Required</div>
                  <div className="grid grid-cols-2 gap-3 text-slate-400">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked readOnly /> Party Name (Required)
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked readOnly /> Tax Type (Required)
                    </label>
                  </div>
                </div>

                <div>
                  <div className="font-bold text-slate-600 mb-2">Basic Information</div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      ['gstNumber', 'GST'],
                      ['phone', 'Phone'],
                      ['email', 'Email'],
                      ['groupId', 'Group'],
                    ].map(([k, lbl]) => (
                      <label key={k} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(exportFields[k])}
                          onChange={(e) =>
                            setExportFields((p) => ({ ...p, [k]: e.target.checked }))
                          }
                        />
                        <span>{lbl}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="font-bold text-slate-600 mb-2">Address</div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      ['state', 'State'],
                      ['billingAddress', 'Billing Address'],
                      ['shippingAddress', 'Shipping Address'],
                      ['shippingEnabled', 'Shipping Enabled'],
                    ].map(([k, lbl]) => (
                      <label key={k} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(exportFields[k])}
                          onChange={(e) =>
                            setExportFields((p) => ({ ...p, [k]: e.target.checked }))
                          }
                        />
                        <span>{lbl}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="font-bold text-slate-600 mb-2">Credit &amp; Balance</div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      ['balance', 'Opening Balance'],
                      ['asOfDate', 'Opening Balance Date'],
                    ].map(([k, lbl]) => (
                      <label key={k} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(exportFields[k])}
                          onChange={(e) =>
                            setExportFields((p) => ({ ...p, [k]: e.target.checked }))
                          }
                        />
                        <span>{lbl}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Party Type</label>
                <select
                  value={exportPartyType}
                  onChange={(e) =>
                    setExportPartyType(e.target.value as 'all' | 'customer' | 'supplier' | 'both')
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="all">All Parties</option>
                  <option value="customer">Customers Only</option>
                  <option value="supplier">Suppliers Only</option>
                  <option value="both">Both</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Balance Filter</label>
                <select
                  value={exportPartyBalance}
                  onChange={(e) =>
                    setExportPartyBalance(e.target.value as 'all' | 'receivable' | 'payable')
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="all">All Balances</option>
                  <option value="receivable">Receivable (&gt; 0)</option>
                  <option value="payable">Payable (&lt; 0)</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleExportPartiesCsv}
              className="px-5 py-2.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export Parties CSV
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* =========================================================
     SECTION 7: RECYCLE BIN (image_40ca533e.png)
     ========================================================= */
  if (section === 'recycle_bin') {
    const binItems = biz.recycleBin || [];
    const filteredBin = binItems.filter((item) => {
      if (binType !== 'all' && item.label.toLowerCase() !== binType.toLowerCase()) return false;
      if (binFrom && item.deletedOn.slice(0, 10) < binFrom) return false;
      if (binTo && item.deletedOn.slice(0, 10) > binTo) return false;
      const q = binSearch.trim().toLowerCase();
      if (q) {
        return (
          item.refNo.toLowerCase().includes(q) ||
          item.partyName.toLowerCase().includes(q) ||
          item.label.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const restoreBinItem = (entry: NonNullable<BusinessProfile['recycleBin']>[number]) => {
      onUpdateBiz((b) => {
        const remaining = (b.recycleBin || []).filter((x) => x.id !== entry.id);
        if (entry.entityType === 'invoice') {
          return {
            ...b,
            recycleBin: remaining,
            invoices: [...b.invoices, entry.payload as unknown as InvoiceRecord],
          };
        }
        if (entry.entityType === 'salesDoc') {
          return {
            ...b,
            recycleBin: remaining,
            salesDocs: [...(b.salesDocs || []), entry.payload as unknown as SalesDocumentRecord],
          };
        }
        if (entry.entityType === 'expense') {
          return {
            ...b,
            recycleBin: remaining,
            expenses: [...b.expenses, entry.payload as unknown as ExpenseRecord],
          };
        }
        if (entry.entityType === 'payment') {
          return {
            ...b,
            recycleBin: remaining,
            payments: [...b.payments, entry.payload as unknown as PaymentRecord],
          };
        }
        return { ...b, recycleBin: remaining };
      });
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trash2 className="w-5 h-5 text-slate-700" />
            <h2 className="text-base font-bold text-slate-900">Recycle Bin</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">
              {binItems.length} items
            </span>
          </div>

          {confirmEmptyBin ? (
            <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg text-xs">
              <span className="font-semibold text-rose-700">Empty all permanently?</span>
              <button
                type="button"
                onClick={() => {
                  onUpdateBiz((b) => ({ ...b, recycleBin: [] }));
                  setConfirmEmptyBin(false);
                }}
                className="px-2.5 py-1 bg-rose-600 text-white rounded font-bold cursor-pointer"
              >
                Yes, Empty
              </button>
              <button
                type="button"
                onClick={() => setConfirmEmptyBin(false)}
                className="px-2.5 py-1 bg-white border border-slate-200 rounded font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={binItems.length === 0}
              onClick={() => setConfirmEmptyBin(true)}
              className="px-3.5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Empty Bin
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
              SEARCH
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={binSearch}
                onChange={(e) => setBinSearch(e.target.value)}
                placeholder="Doc no., party name..."
                className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
              TRANSACTION TYPE
            </label>
            <select
              value={binType}
              onChange={(e) => setBinType(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg cursor-pointer"
            >
              <option value="all">All types</option>
              <option value="POS">POS</option>
              <option value="Sale Invoice">Sale Invoice</option>
              <option value="Purchase Bill">Purchase Bill</option>
              <option value="Expense">Expense</option>
              <option value="Payment">Payment</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
              DELETED FROM
            </label>
            <input
              type="date"
              value={binFrom}
              onChange={(e) => setBinFrom(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono-num"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
              DELETED TO
            </label>
            <input
              type="date"
              value={binTo}
              onChange={(e) => setBinTo(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono-num"
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-3 w-8"></th>
                <th className="py-2.5 px-3 text-left font-semibold">Txn Date</th>
                <th className="py-2.5 px-3 text-left font-semibold">Reference No.</th>
                <th className="py-2.5 px-3 text-left font-semibold">Party Name</th>
                <th className="py-2.5 px-3 text-left font-semibold">Type</th>
                <th className="py-2.5 px-3 text-left font-semibold">Payment</th>
                <th className="py-2.5 px-3 text-right font-semibold">Amount</th>
                <th className="py-2.5 px-3 text-left font-semibold">Deleted On</th>
                <th className="py-2.5 px-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBin.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-16 text-center text-slate-400">
                    Recycle bin is empty. Deleted records will appear here for safe recovery.
                  </td>
                </tr>
              ) : (
                filteredBin.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3">
                      <input
                        type="checkbox"
                        checked={binSelectedIds.has(entry.id)}
                        onChange={(e) =>
                          setBinSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(entry.id);
                            else next.delete(entry.id);
                            return next;
                          })
                        }
                      />
                    </td>
                    <td className="py-3 px-3 font-mono-num text-slate-700">{entry.txnDate}</td>
                    <td className="py-3 px-3 font-mono-num font-bold text-slate-900">
                      {entry.refNo}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-800">{entry.partyName}</td>
                    <td className="py-3 px-3 text-slate-600">{entry.label}</td>
                    <td className="py-3 px-3 uppercase text-slate-600">{entry.payMode}</td>
                    <td className="py-3 px-3 text-right font-mono-num font-bold text-slate-900">
                      {formatCurrency(biz.currency, entry.amount)}
                    </td>
                    <td className="py-3 px-3 text-slate-500 font-mono-num">
                      {entry.deletedOn.slice(0, 10)}
                    </td>
                    <td className="py-3 px-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => restoreBinItem(entry)}
                        className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBiz((b) => ({
                            ...b,
                            recycleBin: (b.recycleBin || []).filter((x) => x.id !== entry.id),
                          }))
                        }
                        className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  /* =========================================================
     SECTION 8: PURCHASE & LIMIT SETTINGS (image_435fa566.png)
     ========================================================= */
  if (section === 'purchase_limit') {
    const parsedLimit = Math.max(0, Number(limitAmount) || 0);

    return (
      <div className="max-w-2xl mx-auto py-4 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Purchase Limit Settings</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Require admin approval when a purchase exceeds a configured amount.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-5 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-slate-900">Purchase Limit Guard</div>
              <div className="text-slate-500 mt-0.5">
                Require admin approval for purchases above a set amount
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLimitGuardEnabled((v) => !v);
                  setLimitSavedMsg('');
                }}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  limitGuardEnabled ? 'bg-[var(--app-primary)]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`w-5 h-5 bg-white rounded-full shadow absolute top-0.5 transition-transform ${
                    limitGuardEnabled ? 'left-5.5' : 'left-0.5'
                  }`}
                />
              </button>
              <span className="font-bold text-slate-600">
                {limitGuardEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700">
              Limit Amount ({biz.currency})
            </label>
            <input
              type="number"
              min="0"
              value={limitAmount}
              onChange={(e) => {
                setLimitAmount(e.target.value);
                setLimitSavedMsg('');
              }}
              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl font-mono-num text-sm"
            />
            <div className="text-[var(--app-primary)] font-semibold">
              Limit: {formatCurrency(biz.currency, parsedLimit)}
            </div>
            <p className="text-[11px] text-slate-400">
              Any document above this amount will require admin approval before it can be saved.
            </p>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-slate-700">Apply Limit To</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setLimitApplyTo('purchase_only')}
                className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                  limitApplyTo === 'purchase_only'
                    ? 'border-[var(--app-primary)] bg-indigo-50/40'
                    : 'border-slate-200'
                }`}
              >
                <div className="font-bold text-[var(--app-primary)]">Purchase Only</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Purchase invoices, orders &amp; returns
                </div>
              </button>

              <button
                type="button"
                onClick={() => setLimitApplyTo('purchase_and_sale')}
                className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                  limitApplyTo === 'purchase_and_sale'
                    ? 'border-[var(--app-primary)] bg-indigo-50/40'
                    : 'border-slate-200'
                }`}
              >
                <div className="font-bold text-slate-800">Purchase &amp; Sale</div>
                <div className="text-[11px] text-slate-500 mt-0.5">All document types</div>
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-100 text-[11px] text-blue-700">
            When a team member tries to save a document above the limit, a request is sent to the
            admin via the notification bell. The document is blocked until the admin approves or
            rejects it.
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          {limitSavedMsg && (
            <span className="text-xs font-bold text-emerald-600">{limitSavedMsg}</span>
          )}
          <button
            type="button"
            onClick={() => {
              onUpdateBiz((b) => ({
                ...b,
                purchaseLimitSettings: {
                  enabled: limitGuardEnabled,
                  limitAmount: parsedLimit,
                  applyTo: limitApplyTo,
                },
              }));
              setLimitSavedMsg('Settings saved!');
            }}
            className="px-5 py-2.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> Save Settings
          </button>
        </div>
      </div>
    );
  }

  /* =========================================================
     SECTION 9: CLOSE FINANCIAL YEAR (image_4c5916d4.png)
     ========================================================= */
  if (section === 'close_fy') {
    const checklist = [
      'All sale invoices are finalised',
      'All purchase bills are entered',
      'All party payments are recorded',
      'Bank reconciliation is complete',
      'Data backup has been taken',
    ];
    const allChecked = fyChecks.every(Boolean);
    const alreadyClosed = (biz.closedFinancialYears || []).find((c) => c.fy === fyLabel);

    return (
      <div className="max-w-xl mx-auto py-8 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-indigo-700" />
            <h2 className="text-lg font-bold text-slate-900">Close Financial Year</h2>
          </div>
          <select
            value={fyLabel}
            onChange={(e) => setFyLabel(e.target.value)}
            className="px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold cursor-pointer"
          >
            <option>FY 2025-26</option>
            <option>FY 2026-27</option>
            <option>FY 2027-28</option>
          </select>
        </div>

        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            This is irreversible. All transactions for <strong>{fyLabel}</strong> will be locked
            permanently.
          </span>
        </div>

        {alreadyClosed ? (
          <div className="bg-white border border-emerald-200 rounded-2xl p-6 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <div className="text-sm font-bold text-slate-900">
              {alreadyClosed.fy} is Closed &amp; Locked
            </div>
            <p className="text-xs text-slate-500">Closed on {alreadyClosed.closedOn}</p>
          </div>
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4 text-xs">
              <div className="font-semibold text-slate-500">Confirm before closing</div>
              <div className="space-y-3">
                {checklist.map((item, idx) => (
                  <label
                    key={item}
                    className="flex items-center gap-3 font-semibold text-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={fyChecks[idx]}
                      onChange={(e) =>
                        setFyChecks((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.checked : v))
                        )
                      }
                      className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                    />
                    <span>{item}</span>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={!allChecked}
              onClick={() => {
                onUpdateBiz((b) => ({
                  ...b,
                  closedFinancialYears: [
                    ...(b.closedFinancialYears || []),
                    { fy: fyLabel, closedOn: todayStr() },
                  ],
                }));
              }}
              className="w-full py-3 bg-rose-500 hover:bg-rose-600 disabled:bg-rose-300 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Lock className="w-4 h-4" /> Close Financial Year
            </button>

            {!allChecked && (
              <p className="text-center text-xs text-slate-400">
                Tick all items above to enable this action.
              </p>
            )}
          </>
        )}
      </div>
    );
  }

  /* =========================================================
     SECTION 10: TRACK SALESPERSON (Reports + Google Maps GPS Location)
     ========================================================= */
  const totalSpSales = salespersonRows.reduce((s, r) => s + r.totalSales, 0);
  const totalSpPaid = salespersonRows.reduce((s, r) => s + r.paid, 0);
  const totalSpDue = salespersonRows.reduce((s, r) => s + r.due, 0);
  const activePinCount = new Set(
    mergedSpLocations.map((l) => l.salespersonName.trim().toUpperCase())
  ).size;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Track Salesperson</h2>
            <p className="text-xs text-slate-500">
              Salesperson performance reports &amp; live Google Maps GPS check-in locations
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GoogleSheetsUploadBar
            compact
            businessName={biz.name}
            reportTitle="Salesperson Report"
            getTables={() => [
              {
                title: 'Salesperson Report',
                headers: ['Salesperson', 'Invoices', 'Total Sales', 'Collected', 'Balance Due', 'Last GPS'],
                rows: salespersonRows.map((r) => {
                  const latest = mergedSpLocations.find(
                    (l) => l.salespersonName.trim().toUpperCase() === r.name.trim().toUpperCase()
                  );
                  const gps = latest ? `${latest.lat.toFixed(5)}, ${latest.lng.toFixed(5)}` : '';
                  return [
                    r.name,
                    r.count,
                    Number(r.totalSales.toFixed(2)),
                    Number(r.paid.toFixed(2)),
                    Number(r.due.toFixed(2)),
                    gps,
                  ];
                }),
              },
            ]}
          />
          <button
            type="button"
            onClick={handleExportSalespersonCsv}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Total Sales Tracked
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">
            {formatCurrency(biz.currency, totalSpSales)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
            Collected
          </div>
          <div className="text-lg font-bold text-emerald-700 font-mono-num mt-1">
            {formatCurrency(biz.currency, totalSpPaid)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
            Balance Due
          </div>
          <div className="text-lg font-bold text-rose-600 font-mono-num mt-1">
            {formatCurrency(biz.currency, totalSpDue)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
            Reps With GPS Pin
          </div>
          <div className="text-lg font-bold text-indigo-700 font-mono-num mt-1">
            {activePinCount} / {salespersonRows.length}
          </div>
        </div>
      </div>

      {/* Google Maps Location Panel + Check-In Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Salesperson Google Location Map
              </h3>
              <p className="text-[11px] text-slate-500">
                Click any map pin to inspect sales stats, timestamp &amp; directions in Google Maps
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              list="sp-names-list"
              value={spCheckInName}
              onChange={(e) => setSpCheckInName(e.target.value)}
              placeholder={biz.employees[0]?.name || 'Salesperson name...'}
              className="w-44 px-3 py-1.5 border border-slate-200 rounded-lg"
            />
            <datalist id="sp-names-list">
              {salespersonRows.map((r) => (
                <option key={r.name} value={r.name} />
              ))}
            </datalist>
            <input
              type="text"
              value={spCheckInNote}
              onChange={(e) => setSpCheckInNote(e.target.value)}
              placeholder="Area / shop note (optional)"
              className="w-48 px-3 py-1.5 border border-slate-200 rounded-lg"
            />
            <button
              type="button"
              disabled={spGeoBusy}
              onClick={handleRecordSalespersonGps}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{spGeoBusy ? 'Detecting GPS...' : 'Check In My GPS Location'}</span>
            </button>
          </div>
        </div>

        {spGeoMsg && (
          <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            {spGeoMsg}
          </div>
        )}
        {spGeoErr && (
          <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {spGeoErr}
          </div>
        )}

        <SalespersonMap
          locations={mergedSpLocations}
          statsByName={spStatsByName}
          currency={biz.currency}
          selectedName={spSelectedName}
          onSelectName={(name) => setSpSelectedName(name)}
        />

        {mergedSpLocations.length > 0 && (
          <div className="pt-1 flex flex-wrap gap-2">
            {mergedSpLocations.slice(0, 6).map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => setSpSelectedName(loc.salespersonName)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  spSelectedName.toUpperCase() === loc.salespersonName.toUpperCase()
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <MapPin className="w-3 h-3 text-emerald-600" />
                <span className="font-bold uppercase">{loc.salespersonName}</span>
                <span className="text-slate-400">
                  {new Date(loc.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-indigo-600 hover:text-indigo-800"
                  title="Open in Google Maps"
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex flex-wrap items-center gap-3 text-xs">
        <div className="relative w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={spSearch}
            onChange={(e) => setSpSearch(e.target.value)}
            placeholder="Search salesperson..."
            className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">From:</span>
          <input
            type="date"
            value={spFrom}
            onChange={(e) => setSpFrom(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono-num"
          />
          <span className="text-slate-500">To:</span>
          <input
            type="date"
            value={spTo}
            onChange={(e) => setSpTo(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono-num"
          />
        </div>
      </div>

      {/* Salesperson Performance Report Table (Expandable) */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
              <th className="py-2.5 px-4 text-left font-semibold">Salesperson</th>
              <th className="py-2.5 px-4 text-right font-semibold">Invoices</th>
              <th className="py-2.5 px-4 text-right font-semibold">Total Sales</th>
              <th className="py-2.5 px-4 text-right font-semibold">Collected</th>
              <th className="py-2.5 px-4 text-right font-semibold">Balance Due</th>
              <th className="py-2.5 px-4 text-right font-semibold">Share</th>
              <th className="py-2.5 px-4 text-left font-semibold">Last Location</th>
              <th className="py-2.5 px-4 text-right font-semibold">Report</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {salespersonRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  No salesperson data found.
                </td>
              </tr>
            ) : (
              salespersonRows.map((row) => {
                const isExpanded =
                  spSelectedName.trim().toUpperCase() === row.name.trim().toUpperCase();
                const latestLoc = mergedSpLocations.find(
                  (l) => l.salespersonName.trim().toUpperCase() === row.name.trim().toUpperCase()
                );
                return (
                  <React.Fragment key={row.name}>
                    <tr
                      onClick={() => setSpSelectedName(isExpanded ? '' : row.name)}
                      className={`cursor-pointer ${
                        isExpanded ? 'bg-indigo-50/50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4 font-bold text-slate-900 uppercase flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>{row.name}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {row.count}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                        {formatCurrency(biz.currency, row.totalSales)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-600 font-semibold">
                        {formatCurrency(biz.currency, row.paid)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-rose-600 font-semibold">
                        {formatCurrency(biz.currency, row.due)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                        {totalSpSales > 0
                          ? `${((row.totalSales / totalSpSales) * 100).toFixed(1)}%`
                          : '0%'}
                      </td>
                      <td className="py-3 px-4">
                        {latestLoc ? (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${latestLoc.lat},${latestLoc.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline font-mono-num"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>
                              {latestLoc.lat.toFixed(3)}, {latestLoc.lng.toFixed(3)}
                            </span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400">No check-in yet</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700">
                          {isExpanded ? (
                            <>
                              <span>Hide</span>
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              <span>Details</span>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={8} className="p-4">
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-slate-800 uppercase">
                              {row.name} — Detailed Invoice Report ({row.invoices.length})
                            </div>
                            {row.invoices.length === 0 ? (
                              <div className="text-xs text-slate-500">
                                No sales invoices assigned to this salesperson in the selected date
                                range. Add &ldquo;Salesperson: {row.name}&rdquo; in invoice notes to
                                track bills here.
                              </div>
                            ) : (
                              <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                                <table className="w-full text-[11px]">
                                  <thead className="bg-slate-100 text-slate-600 uppercase">
                                    <tr>
                                      <th className="py-2 px-3 text-left">Date</th>
                                      <th className="py-2 px-3 text-left">Invoice #</th>
                                      <th className="py-2 px-3 text-left">Customer</th>
                                      <th className="py-2 px-3 text-right">Total</th>
                                      <th className="py-2 px-3 text-right">Paid</th>
                                      <th className="py-2 px-3 text-right">Due</th>
                                      <th className="py-2 px-3 text-center">Mode</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {row.invoices.map((inv) => {
                                      const paidAmt =
                                        inv.paidAmount !== undefined
                                          ? inv.paidAmount
                                          : inv.payMode === 'cash'
                                            ? inv.grandTotal
                                            : 0;
                                      const dueAmt = Math.max(0, inv.grandTotal - paidAmt);
                                      return (
                                        <tr key={inv.id}>
                                          <td className="py-2 px-3 font-mono-num">{inv.date}</td>
                                          <td className="py-2 px-3 font-mono-num font-semibold">
                                            {inv.invNo}
                                          </td>
                                          <td className="py-2 px-3">{inv.partyName || 'Walk-in'}</td>
                                          <td className="py-2 px-3 text-right font-mono-num font-bold">
                                            {formatCurrency(biz.currency, inv.grandTotal)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono-num text-emerald-700">
                                            {formatCurrency(biz.currency, paidAmt)}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono-num text-rose-600">
                                            {formatCurrency(biz.currency, dueAmt)}
                                          </td>
                                          <td className="py-2 px-3 text-center uppercase text-slate-600">
                                            {inv.payMode}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
