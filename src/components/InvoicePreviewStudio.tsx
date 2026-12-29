import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Eye,
  Landmark,
  Loader2,
  Mail,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Settings,
  Smartphone,
  Unlink,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';
import QRCode from 'qrcode';
import {
  BusinessProfile,
  InvoiceLine,
  InvoicePrintColumns,
  InvoicePrintSettings,
  InvoiceRecord,
} from '../types';
import { formatCurrency } from '../data/store';
import { getBizAppSettings } from './SettingsModule';
import {
  buildWhatsAppChatUrl,
  fetchWaStatus,
  normalizePhoneForWhatsApp,
  requestWaConnect,
  requestWaDisconnect,
  sendWaPdfViaBackend,
  WaBackendStatus,
} from '../utils/whatsapp';

export const DEFAULT_PRINT_COLUMNS: InvoicePrintColumns = {
  sr: true,
  serviceStaff: false,
  image: false,
  item: true,
  secondaryName: false,
  itemDesc: false,
  itemCode: false,
  batchNo: false,
  modelNo: false,
  size: false,
  mrp: false,
  expiryDate: false,
  mfgDate: false,
  category: false,
  primaryQty: true,
  unit: true,
  secQty: true,
  freeQty: false,
  pricePerUnit: true,
  disc: false,
  extraDiscAmt: false,
  serviceCharge: false,
  taxableAmt: false,
  tax: true,
  taxAmt: true,
  amount: true,
  customField1: false,
  customField2: false,
  customField3: false,
  customField4: false,
  customField5: false,
  customField6: false,
};

export const DEFAULT_PRINT_SETTINGS: InvoicePrintSettings = {
  theme: 'Regular A4',
  printerMode: 'regular',
  paperSize: 'A4',
  thermalWidth: '80mm',
  orientation: 'portrait',
  fontSize: 13,
  brandColor: '#059669',
  printOriginalDuplicate: false,
  showBankDetails: false,
  selectedBankId: '',
  showSignature: true,
  columns: DEFAULT_PRINT_COLUMNS,
};

const DYNAMIC_THEMES = [
  'Regular A4',
  'Tax Invoice',
  'Pro Invoice',
  'AeroGrid',
  'Modern Grid',
  'Tally Theme',
  'Tally Theme 2 (previous layout)',
  'Simple Theme 2',
  'Simple Theme',
  'Elegant Theme',
  'Nova Theme',
  'Chromatic Themes',
];

const PLATINUM_THEMES = ['Classic Bordered', 'Minimalist Clean', 'Thermal Compact'];

const THERMAL_THEMES = [
  'Thermal Receipt 1',
  'Thermal Receipt 2',
  'Thermal Receipt 3',
  'Thermal Receipt 4',
  'Thermal Receipt 5',
  'Thermal Receipt 6',
  'Thermal Receipt 7',
];

const COLUMN_TOGGLE_LABELS: { key: keyof InvoicePrintColumns; label: string }[] = [
  { key: 'sr', label: 'SR' },
  { key: 'serviceStaff', label: 'Service Staff' },
  { key: 'image', label: 'IMAGE' },
  { key: 'item', label: 'ITEM' },
  { key: 'secondaryName', label: 'SECONDARY NAME' },
  { key: 'itemDesc', label: 'Item Desc' },
  { key: 'itemCode', label: 'ITEM CODE' },
  { key: 'batchNo', label: 'BATCH NO' },
  { key: 'modelNo', label: 'MODEL NO' },
  { key: 'size', label: 'SIZE' },
  { key: 'mrp', label: 'MRP' },
  { key: 'expiryDate', label: 'Expiry Date' },
  { key: 'mfgDate', label: 'Mfg Date' },
  { key: 'category', label: 'CATEGORY' },
  { key: 'primaryQty', label: 'PRIMARY QTY' },
  { key: 'unit', label: 'UNIT' },
  { key: 'secQty', label: 'SEC. QTY' },
  { key: 'freeQty', label: 'FREE QTY' },
  { key: 'pricePerUnit', label: 'PRICE/UNIT' },
  { key: 'disc', label: 'DISC' },
  { key: 'extraDiscAmt', label: 'EXTRA DISC AMT' },
  { key: 'serviceCharge', label: 'SERVICE CHARGE' },
  { key: 'taxableAmt', label: 'TAXABLE AMT' },
  { key: 'tax', label: 'TAX' },
  { key: 'taxAmt', label: 'TAX AMT' },
  { key: 'amount', label: 'AMOUNT' },
  { key: 'customField1', label: 'Custom Field 1' },
  { key: 'customField2', label: 'Custom Field 2' },
  { key: 'customField3', label: 'Custom Field 3' },
  { key: 'customField4', label: 'Custom Field 4' },
  { key: 'customField5', label: 'Custom Field 5' },
  { key: 'customField6', label: 'Custom Field 6' },
];

function formatPreviewDate(isoDate: string, time?: string): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return isoDate;
  const formatted = d.toLocaleDateString('en-US');
  return time ? `${formatted} at ${time}` : formatted;
}

function numberToWordsInt(n: number): string {
  if (n === 0) return 'Zero';
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];
  const scales = ['', 'Thousand', 'Million', 'Billion'];

  const chunkToWords = (num: number): string => {
    const parts: string[] = [];
    const h = Math.floor(num / 100);
    const rem = num % 100;
    if (h > 0) parts.push(`${ones[h]} Hundred`);
    if (rem > 0) {
      if (rem < 20) parts.push(ones[rem]);
      else {
        const t = Math.floor(rem / 10);
        const o = rem % 10;
        parts.push(o > 0 ? `${tens[t]} ${ones[o]}` : tens[t]);
      }
    }
    return parts.join(' ');
  };

  let remaining = Math.floor(Math.abs(n));
  const out: string[] = [];
  let scaleIdx = 0;
  while (remaining > 0) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const label = chunkToWords(chunk);
      out.unshift(scales[scaleIdx] ? `${label} ${scales[scaleIdx]}` : label);
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx += 1;
  }
  return out.join(' ');
}

function amountToWords(amount: number, currency: string): string {
  const whole = Math.floor(Math.abs(amount));
  const frac = Math.round((Math.abs(amount) - whole) * 100);
  const curr = (currency || 'PKR').toUpperCase();
  const unitMap: Record<string, [string, string]> = {
    PKR: ['Rupees', 'Paisa'],
    INR: ['Rupees', 'Paise'],
    OMR: ['Rials', 'Baisa'],
    AED: ['Dirhams', 'Fils'],
    SAR: ['Riyals', 'Halalas'],
    USD: ['Dollars', 'Cents'],
    GBP: ['Pounds', 'Pence'],
    EUR: ['Euros', 'Cents'],
  };
  const [majorUnit, minorUnit] = unitMap[curr] || [curr, 'Cents'];
  const wholeText = numberToWordsInt(whole);
  if (frac > 0) {
    return `${wholeText} ${majorUnit} And ${numberToWordsInt(frac)} ${minorUnit} Only`;
  }
  return `${wholeText} ${majorUnit} Only`;
}

function resolvePaymentModeLabel(inv: InvoiceRecord, biz: BusinessProfile): string {
  if (inv.deliveryPaymentMode === 'COD') {
    return inv.deliveryCompanyName ? `COD (${inv.deliveryCompanyName})` : 'COD';
  }
  if (inv.paymentSplits && inv.paymentSplits.length > 0) {
    const names = inv.paymentSplits.map((sp) => {
      const raw = (sp.method || '').replace(/^bank:/i, '').trim();
      if (!raw) return 'Cash';
      const bk = biz.banks.find((b) => b.id === raw || b.name.toLowerCase() === raw.toLowerCase());
      return bk ? bk.name : raw;
    });
    const unique = Array.from(new Set(names));
    if (inv.paymentSplits.length > 1) {
      return inv.paymentSplits
        .map((sp, i) => `${names[i]} (${sp.amount.toFixed(0)})`)
        .join(', ');
    }
    return unique.join(', ');
  }
  return inv.payMode === 'credit' ? 'Credit' : 'Cash';
}

function renderTravelPrintBlock(invoice: InvoiceRecord, smallFs: string) {
  const tb = invoice.travelBooking;
  if (!tb) return null;
  const pax = tb.paxList || [];
  const multiHotels = tb.hotels && tb.hotels.length > 0 ? tb.hotels : null;
  const modeLabel =
    tb.packageMode === 'by_bus'
      ? 'By Bus'
      : tb.packageMode === 'by_air'
        ? 'By Air'
        : tb.serviceCategory;
  return (
    <div className="border border-slate-300 rounded-md p-2.5 mb-3 bg-slate-50/70 space-y-2" style={{ fontSize: smallFs }}>
      <div className="flex items-center justify-between border-b border-slate-200 pb-1">
        <span className="font-bold uppercase tracking-wide text-slate-900 text-[10px]">
          TRAVEL ITINERARY &amp; BOOKING DETAILS ({modeLabel})
        </span>
        <span className="font-mono-num font-semibold text-slate-700 text-[10px]">
          PAX: {tb.totalPax || pax.length}
          {tb.adultCount !== undefined
            ? ` (Adult: ${tb.adultCount || 0}, Child: ${tb.childCount || 0}, Infant: ${tb.infantCount || 0})`
            : ''}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10px]">
        {(tb.packageName || tb.destination || tb.origin) && (
          <div>
            <div className="font-bold text-slate-500 uppercase">Package / Sector</div>
            <div className="font-semibold text-slate-900">{tb.packageName || '-'}</div>
            {(tb.origin || tb.destination) && (
              <div className="text-slate-600">{tb.origin || '-'} → {tb.destination || '-'}</div>
            )}
            {tb.departureDate && (
              <div className="font-mono-num text-slate-600">
                {tb.departureDate}{tb.returnDate ? ` to ${tb.returnDate}` : ''}
              </div>
            )}
          </div>
        )}
        {(tb.visaType || tb.ziyaratType) && (
          <div>
            <div className="font-bold text-slate-500 uppercase">Visa &amp; Ziyarat</div>
            {tb.visaType && (
              <div className="font-semibold text-slate-900">
                {tb.visaType} ({tb.applyVisaByUs ? 'Issued by Agency' : 'Already Have'})
              </div>
            )}
            {tb.applyVisaByUs && tb.visaCompanyName && (
              <div className="text-slate-600">Visa Co: {tb.visaCompanyName}</div>
            )}
            {tb.ziyaratType && tb.ziyaratType !== 'None' && (
              <div className="text-slate-700">
                Ziyarat: {tb.ziyaratType === 'Both' ? 'Makkah & Madinah' : tb.ziyaratType}
              </div>
            )}
          </div>
        )}
        {(tb.airlineName || tb.pnrCode || tb.ticketNumber) && (
          <div>
            <div className="font-bold text-slate-500 uppercase">Flight / Ticket</div>
            <div className="font-semibold text-slate-900">
              {tb.airlineName || '-'} {tb.flightNo || ''}
            </div>
            {(tb.flightSector || tb.sector2) && (
              <div className="font-mono-num text-slate-600">
                {tb.flightSector || ''}
                {tb.sector2 ? ` / ${tb.sector2}` : ''}
              </div>
            )}
            <div className="font-mono-num text-slate-700">
              {tb.pnrCode ? `PNR: ${tb.pnrCode}` : ''}{' '}
              {tb.ticketNumber ? `· Tkt: ${tb.ticketNumber}` : ''}
            </div>
          </div>
        )}
        {((tb.busLegs && tb.busLegs.length > 0) ||
          tb.busOperator ||
          tb.transportType ||
          tb.busRoute) && (
          <div>
            <div className="font-bold text-slate-500 uppercase">Bus / Transport</div>
            {tb.busLegs && tb.busLegs.length > 0 ? (
              <div className="space-y-1">
                {tb.busLegs.map((leg, i) => (
                  <div key={leg.id || i} className="text-slate-700">
                    <div className="font-semibold text-slate-900">
                      {leg.sector || `Bus #${i + 1}`}
                      {leg.busCompanyName ? ` · ${leg.busCompanyName}` : ''}
                    </div>
                    {(leg.travelDate || leg.returnDate) && (
                      <div className="font-mono-num text-slate-600">
                        {leg.travelDate || ''}
                        {leg.returnDate ? ` → ${leg.returnDate}` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="font-semibold text-slate-900">
                  {tb.busOperator || tb.transportType || 'Coach'}
                </div>
                {(tb.busRoute || tb.pickupPoint) && (
                  <div className="text-slate-600">
                    {tb.busRoute || `${tb.pickupPoint || ''} → ${tb.dropoffPoint || ''}`}
                  </div>
                )}
              </>
            )}
            {tb.busSeatNo && <div className="font-mono-num text-slate-600">Seat: {tb.busSeatNo}</div>}
          </div>
        )}
      </div>

      {multiHotels ? (
        <div className="border-t border-slate-200 pt-1.5">
          <div className="font-bold text-slate-500 uppercase text-[10px] mb-1">Hotel Accommodations</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px]">
            {multiHotels.map((h, i) => (
              <div key={h.id || i} className="bg-white border border-slate-200 rounded px-2 py-1">
                <div className="font-semibold text-slate-900">
                  {i + 1}. {h.hotelName || '-'}{h.city ? `, ${h.city}` : ''}
                </div>
                <div className="text-slate-600 font-mono-num">
                  {h.roomType || 'Standard'} · {h.totalNights || 0} Nights
                  {h.checkIn ? ` (${h.checkIn}${h.checkOut ? ` → ${h.checkOut}` : ''})` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        tb.hotelName && (
          <div className="border-t border-slate-200 pt-1.5 text-[10px]">
            <span className="font-bold text-slate-500 uppercase mr-1.5">Hotel:</span>
            <span className="font-semibold text-slate-900">
              {tb.hotelName}{tb.hotelCity ? `, ${tb.hotelCity}` : ''}
            </span>
            <span className="text-slate-600 ml-1.5">
              {[tb.roomType, tb.mealPlan].filter(Boolean).join(' · ')}
            </span>
            {(tb.checkInDate || tb.hotelVoucherNo) && (
              <span className="font-mono-num text-slate-600 ml-1.5">
                {tb.checkInDate || ''} {tb.checkOutDate ? `→ ${tb.checkOutDate}` : ''}{' '}
                {tb.hotelVoucherNo ? `(${tb.hotelVoucherNo})` : ''}
              </span>
            )}
          </div>
        )
      )}

      {pax.length > 0 && (
        <table className="w-full border border-slate-300 text-[10px] bg-white">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700">
              <th className="py-1 px-1.5 text-left">#</th>
              <th className="py-1 px-1.5 text-left">Passenger Name</th>
              <th className="py-1 px-1.5 text-left">Type</th>
              <th className="py-1 px-1.5 text-left">Passport / CNIC</th>
              <th className="py-1 px-1.5 text-left">Ticket / PNR</th>
            </tr>
          </thead>
          <tbody>
            {pax.map((p, i) => (
              <tr key={p.id || i} className="border-b border-slate-200 last:border-b-0">
                <td className="py-1 px-1.5 font-mono-num">{i + 1}</td>
                <td className="py-1 px-1.5 font-semibold">{p.fullName}</td>
                <td className="py-1 px-1.5">{p.paxType}</td>
                <td className="py-1 px-1.5 font-mono-num">{p.passportOrCnic || '-'}</td>
                <td className="py-1 px-1.5 font-mono-num">
                  {[p.ticketNo, p.pnr, p.seatNo].filter(Boolean).join(' / ') || '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const QrCodeImg: React.FC<{
  value: string;
  size?: number;
  className?: string;
}> = ({ value, size = 110, className = '' }) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value || 'MBS', {
      width: size * 2,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`border border-slate-200 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400 ${className}`}
      >
        QR
      </div>
    );
  }
  return (
    <img
      src={dataUrl}
      alt="QR Code"
      style={{ width: size, height: size }}
      className={`object-contain ${className}`}
    />
  );
};

interface InvoicePreviewStudioProps {
  biz: BusinessProfile;
  invoice: InvoiceRecord;
  docTitle?: string;
  autoPrint?: boolean;
  autoWhatsApp?: boolean;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onClose: () => void;
}

export const InvoicePreviewStudio: React.FC<InvoicePreviewStudioProps> = ({
  biz,
  invoice,
  docTitle,
  autoPrint = false,
  autoWhatsApp = false,
  onUpdateBiz,
  onClose,
}) => {
  useEffect(() => {
    if (!autoPrint) return;
    const t = setTimeout(() => window.print(), 220);
    return () => clearTimeout(t);
  }, [autoPrint, invoice.id]);

  const [settings, setSettings] = useState<InvoicePrintSettings>(() => ({
    ...DEFAULT_PRINT_SETTINGS,
    ...biz.printSettings,
    columns: {
      ...DEFAULT_PRINT_COLUMNS,
      ...(biz.printSettings?.columns || {}),
    },
  }));

  const [themeQuery, setThemeQuery] = useState('');
  const [dynamicOpen, setDynamicOpen] = useState(true);
  const [platinumOpen, setPlatinumOpen] = useState(false);
  const [thermalOpen, setThermalOpen] = useState(true);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightSidebarOpen, setRightSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [statusNotice, setStatusNotice] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  // WhatsApp Real Linked-Device QR + Direct PDF Send state
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [waMessageInput, setWaMessageInput] = useState('');
  const [waBackend, setWaBackend] = useState<WaBackendStatus | null>(null);
  const [waConnecting, setWaConnecting] = useState(false);
  const [waError, setWaError] = useState('');
  const [waOpenMode, setWaOpenMode] = useState<'web' | 'app'>('web');
  const [waSending, setWaSending] = useState(false);

  const exportSheetRef = useRef<HTMLDivElement | null>(null);
  const thermalMeasureRef = useRef<HTMLDivElement | null>(null);
  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const previewSheetMeasureRef = useRef<HTMLDivElement | null>(null);
  const [previewWrapWidth, setPreviewWrapWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );
  const [sheetNaturalHeight, setSheetNaturalHeight] = useState<number>(1123);
  const [thermalPageHeightMm, setThermalPageHeightMm] = useState<number>(120);

  const party = useMemo(
    () => biz.parties.find((p) => p.id === invoice.partyId),
    [biz.parties, invoice.partyId]
  );

  const selectedBank = useMemo(() => {
    if (settings.selectedBankId) {
      return biz.banks.find((b) => b.id === settings.selectedBankId) || biz.banks[0];
    }
    return biz.banks[0];
  }, [biz.banks, settings.selectedBankId]);

  const appSettings = useMemo(() => getBizAppSettings(biz), [biz]);

  const paidAmount =
    typeof invoice.paidAmount === 'number'
      ? invoice.paidAmount
      : invoice.payMode === 'cash'
        ? invoice.grandTotal
        : 0;
  const balanceDue = Math.max(0, invoice.grandTotal - paidAmount);

  const activeFirm = useMemo(
    () =>
      (biz.firms || []).find(
        (f) => f.id === invoice.firmId || f.name === invoice.firmName
      ),
    [biz.firms, invoice.firmId, invoice.firmName]
  );

  const headerBrandName = activeFirm?.name || invoice.firmName || biz.name;
  const headerAddress = activeFirm?.address || biz.address;
  const headerPhone = activeFirm?.phone || biz.phone;

  const resolvedTitle =
    docTitle || (invoice.type === 'sale' ? 'Tax Invoice' : 'Purchase Bill');

  const paymentModeLabel = useMemo(
    () => resolvePaymentModeLabel(invoice, biz),
    [invoice, biz]
  );

  const totalQty = useMemo(
    () => invoice.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0),
    [invoice.lines]
  );
  const totalSecQty = useMemo(
    () => invoice.lines.reduce((s, l) => s + (Number(l.secQty) || 0), 0),
    [invoice.lines]
  );
  const totalTaxAmt = useMemo(() => {
    const lineTaxSum = invoice.lines.reduce((s, l) => s + (Number(l.taxAmt) || 0), 0);
    return lineTaxSum > 0 ? lineTaxSum : Number(invoice.tax) || 0;
  }, [invoice.lines, invoice.tax]);

  const chargesAdj =
    (invoice.shipping || 0) +
    (invoice.packaging || 0) +
    (invoice.adjustment || 0) +
    (invoice.serviceCharge || 0);

  const invoiceLoyaltySummary = useMemo(() => {
    const txRedeemedInv = party
      ? (biz.loyaltyTransactions || [])
          .filter(
            (t) =>
              t.partyId === party.id &&
              t.type === 'redeemed' &&
              (t.invoiceId
                ? t.invoiceId === invoice.id
                : Boolean(invoice.invNo && t.note.startsWith(`Redeemed on ${invoice.invNo}`)))
          )
          .reduce((s, t) => s + t.amount, 0)
      : 0;
    const redeemedOnInvoice =
      (Number(invoice.loyaltyRedeemed) || 0) > 0
        ? Number(invoice.loyaltyRedeemed) || 0
        : txRedeemedInv;

    if (invoice.type !== 'sale' || (!party?.loyaltyPointsEnabled && redeemedOnInvoice <= 0)) {
      return null;
    }
    const ls = biz.loyaltySettings;
    const txs = party ? (biz.loyaltyTransactions || []).filter((t) => t.partyId === party.id) : [];
    const opening = Number(party?.loyaltyOpeningBalance) || 0;
    const totalEarned =
      opening + txs.filter((t) => t.type === 'earned').reduce((s, t) => s + t.amount, 0);
    const totalRedeemed = txs
      .filter((t) => t.type === 'redeemed')
      .reduce((s, t) => s + t.amount, 0);
    const availableBalance = Math.max(0, totalEarned - totalRedeemed);

    const recordedOnThisInv = invoice.invNo
      ? txs
          .filter(
            (t) =>
              t.type === 'earned' &&
              (t.invoiceId ? t.invoiceId === invoice.id : t.note.includes(invoice.invNo))
          )
          .reduce((s, t) => s + t.amount, 0)
      : 0;
    const ruleEnabled = Boolean(
      party?.loyaltyPointsEnabled && ls?.enabled && (ls.spendAmount || 0) > 0 && (ls.earnAmount || 0) > 0
    );
    const ruleEarned =
      ruleEnabled && ls && invoice.grandTotal >= (ls.minInvoiceForEarn || 0)
        ? Math.floor(invoice.grandTotal / ls.spendAmount) * ls.earnAmount
        : 0;

    const earnedOnInvoice = recordedOnThisInv > 0 ? recordedOnThisInv : ruleEarned;
    const displayBalance =
      recordedOnThisInv > 0 ? availableBalance : availableBalance + ruleEarned;

    return {
      earnedOnInvoice,
      redeemedOnInvoice,
      displayBalance,
      ruleEnabled,
      spendAmount: ls?.spendAmount || 1000,
      earnAmount: ls?.earnAmount || 0,
    };
  }, [
    invoice.id,
    invoice.type,
    invoice.invNo,
    invoice.grandTotal,
    invoice.loyaltyRedeemed,
    party,
    biz.loyaltySettings,
    biz.loyaltyTransactions,
  ]);

  const qrPayload = useMemo(
    () =>
      JSON.stringify({
        seller: headerBrandName,
        gst: biz.gstNumber || '',
        doc: resolvedTitle,
        invNo: invoice.invNo,
        date: invoice.date,
        party: invoice.billingName || invoice.partyName,
        total: invoice.grandTotal,
        paid: paidAmount,
        balance: balanceDue,
        currency: biz.currency,
      }),
    [
      headerBrandName,
      biz.gstNumber,
      biz.currency,
      resolvedTitle,
      invoice.invNo,
      invoice.date,
      invoice.billingName,
      invoice.partyName,
      invoice.grandTotal,
      paidAmount,
      balanceDue,
    ]
  );

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(''), 3000);
  };

  const handleSaveAsDefault = () => {
    onUpdateBiz((b) => ({ ...b, printSettings: settings }));
    showToast('Saved as Default!');
  };

  const switchPrinterMode = (mode: 'regular' | 'thermal') => {
    setSettings((s) => {
      if (mode === 'thermal') {
        const nextTheme = THERMAL_THEMES.includes(s.theme)
          ? s.theme
          : 'Thermal Receipt 1';
        return { ...s, printerMode: 'thermal', theme: nextTheme };
      }
      const nextTheme = THERMAL_THEMES.includes(s.theme) ? 'Regular A4' : s.theme;
      return { ...s, printerMode: 'regular', theme: nextTheme };
    });
  };

  // Generate high-res crisp PDF blob + File using unscaled off-screen exportSheetRef
  const buildInvoicePdfFile = async (): Promise<{ blob: Blob; file: File; filename: string }> => {
    const node = exportSheetRef.current;
    if (!node) throw new Error('Invoice preview sheet unavailable.');

    const canvas = await html2canvas(node, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    const isThermalMode = settings.printerMode === 'thermal';
    const filename = `${resolvedTitle.replace(/[^a-z0-9]+/gi, '_')}_${invoice.invNo}.pdf`;

    if (isThermalMode) {
      const widthMm = settings.thermalWidth === '58mm' ? 58 : 80;
      const marginMm = 2;
      const printW = widthMm - marginMm * 2;
      const printH = (canvas.height * printW) / canvas.width;
      const pageH = Math.max(85, Math.ceil(printH + marginMm * 2 + 4));
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [widthMm, pageH],
      });
      pdf.addImage(imgData, 'JPEG', marginMm, marginMm, printW, printH, undefined, 'MEDIUM');
      const blob = pdf.output('blob');
      const file = new File([blob], filename, { type: 'application/pdf' });
      return { blob, file, filename };
    }

    const formatMap: Record<string, 'a4' | 'a5' | 'letter'> = {
      A4: 'a4',
      A5: 'a5',
      Letter: 'letter',
    };
    const pdf = new jsPDF({
      orientation: settings.orientation === 'landscape' ? 'landscape' : 'portrait',
      unit: 'mm',
      format: formatMap[settings.paperSize] || 'a4',
    });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgW = pageW;
    const imgH = (canvas.height * imgW) / canvas.width;

    if (imgH <= pageH) {
      pdf.addImage(imgData, 'JPEG', 0, 0, imgW, imgH, undefined, 'MEDIUM');
    } else {
      let heightLeft = imgH;
      let position = 0;
      pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH, undefined, 'MEDIUM');
      heightLeft -= pageH;
      while (heightLeft > 2) {
        position = heightLeft - imgH;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH, undefined, 'MEDIUM');
        heightLeft -= pageH;
      }
    }

    const blob = pdf.output('blob');
    const file = new File([blob], filename, { type: 'application/pdf' });
    return { blob, file, filename };
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const { blob, filename } = await buildInvoicePdfFile();
      triggerBlobDownload(blob, filename);
      showToast(`PDF downloaded: ${filename}`);
    } catch {
      showToast('Could not generate PDF. Try Print -> Save as PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const buildDefaultWaMessage = () => {
    const tpl =
      appSettings.invoice.whatsappTemplate ||
      'Dear {{customerName}}, thank you for your business! Please find invoice #{{invoiceNo}} of {{amount}} attached.';
    const filled = tpl
      .replace(/\{\{customerName\}\}/g, invoice.billingName || invoice.partyName)
      .replace(/\{\{(invoiceNo|invoiceNumber)\}\}/g, invoice.invNo)
      .replace(/\{\{(amount|total)\}\}/g, formatCurrency(biz.currency, invoice.grandTotal))
      .replace(/\{\{paid\}\}/g, formatCurrency(biz.currency, paidAmount))
      .replace(/\{\{balance\}\}/g, formatCurrency(biz.currency, balanceDue))
      .replace(/\{\{date\}\}/g, invoice.date)
      .replace(/\{\{businessName\}\}/g, headerBrandName);

    const extraLines = [
      filled,
      `Date: ${invoice.date}`,
      `Paid: ${formatCurrency(biz.currency, paidAmount)} | Balance: ${formatCurrency(biz.currency, balanceDue)}`,
      invoice.deliveryCompanyName
        ? `Courier: ${invoice.deliveryCompanyName}${invoice.deliveryTrackingNo ? ` (Tracking: ${invoice.deliveryTrackingNo})` : ''}`
        : '',
      `— ${headerBrandName}`,
    ]
      .filter(Boolean)
      .join('\n');
    return extraLines;
  };

  const openWhatsAppModal = () => {
    setWaPhoneInput(invoice.phone || party?.phone || '');
    setWaMessageInput(buildDefaultWaMessage());
    setWaError('');
    setWaModalOpen(true);
  };

  useEffect(() => {
    if (!autoWhatsApp) return;
    const t = setTimeout(() => {
      setWaPhoneInput(invoice.phone || party?.phone || '');
      setWaMessageInput(buildDefaultWaMessage());
      setWaError('');
      setWaModalOpen(true);
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoWhatsApp, invoice.id]);

  const syncBizWaSessionFromStatus = (st: WaBackendStatus | null) => {
    if (!st) return;
    if (st.status === 'connected') {
      if (
        !biz.whatsappSession?.connected ||
        biz.whatsappSession.phone !== (st.phone || 'Connected')
      ) {
        onUpdateBiz((b) => ({
          ...b,
          whatsappSession: {
            connected: true,
            phone: st.phone || 'Connected',
            deviceLabel: st.name || 'Linked WhatsApp Device',
            connectedAt: st.connectedAt || new Date().toLocaleString(),
          },
        }));
      }
    } else if (st.status === 'disconnected' && biz.whatsappSession?.connected) {
      onUpdateBiz((b) => ({
        ...b,
        whatsappSession: { connected: false },
      }));
    }
  };

  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      const st = await fetchWaStatus(biz.id);
      if (!active || !st) return;
      setWaBackend(st);
      if (st.lastError) setWaError(st.lastError);
      syncBizWaSessionFromStatus(st);
    };
    checkStatus();
    if (!waModalOpen) {
      return () => {
        active = false;
      };
    }
    const interval = setInterval(checkStatus, 2000);
    return () => {
      active = false;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waModalOpen, biz.id]);

  const handleLinkWaDevice = async (reset = false) => {
    setWaConnecting(true);
    setWaError('');
    try {
      const st = await requestWaConnect(biz.id, reset);
      if (!st) {
        setWaError('WhatsApp server is starting or unreachable. Use Download PDF + Open WhatsApp below or retry.');
        return;
      }
      setWaBackend(st);
      if (st.lastError) setWaError(st.lastError);
      syncBizWaSessionFromStatus(st);
      if (st.status === 'connected') {
        showToast('WhatsApp Connected!');
      }
    } finally {
      setWaConnecting(false);
    }
  };

  const handleUnlinkWaDevice = async () => {
    setWaConnecting(true);
    setWaError('');
    try {
      const st = await requestWaDisconnect(biz.id);
      setWaBackend(st);
      onUpdateBiz((b) => ({
        ...b,
        whatsappSession: { connected: false },
      }));
      showToast('WhatsApp Device Disconnected.');
    } finally {
      setWaConnecting(false);
    }
  };

  const handleDirectSendWhatsAppPdf = async () => {
    if (waBackend?.status !== 'connected') {
      setWaError('Please scan the real WhatsApp QR code first, or use "Download PDF & Open WhatsApp".');
      return;
    }
    const normalized = normalizePhoneForWhatsApp(waPhoneInput, biz.country);
    if (!normalized || normalized.length < 8) {
      setWaError('Please enter a valid customer phone number (e.g. 03001234567 or 923001234567).');
      return;
    }
    setWaSending(true);
    setWaError('');
    try {
      const { blob, filename } = await buildInvoicePdfFile();
      const text = waMessageInput.trim() || buildDefaultWaMessage();
      const res = await sendWaPdfViaBackend({
        bizId: biz.id,
        phone: waPhoneInput,
        country: biz.country,
        filename,
        blob,
        caption: text,
      });
      if (!res.ok) {
        setWaError(res.error || 'Could not send PDF directly on WhatsApp.');
        return;
      }
      showToast(`PDF (${filename}) sent directly on WhatsApp to +${res.normalizedPhone || normalized}!`);
      setWaModalOpen(false);
    } catch {
      setWaError('Failed to generate or send PDF invoice.');
    } finally {
      setWaSending(false);
    }
  };

  const handleFallbackDownloadAndOpenWa = async () => {
    setWaSending(true);
    setWaError('');
    try {
      const { blob, file, filename } = await buildInvoicePdfFile();
      const text = waMessageInput.trim() || buildDefaultWaMessage();

      navigator.clipboard.writeText(text).catch(() => {});

      const canNativeFileShare =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canNativeFileShare) {
        try {
          await navigator.share({
            files: [file],
            title: `${resolvedTitle} #${invoice.invNo}`,
            text,
          });
          showToast('PDF invoice shared!');
          setWaModalOpen(false);
          setWaSending(false);
          return;
        } catch {
          // fall through to download + WhatsApp link
        }
      }

      triggerBlobDownload(blob, filename);
      const waHref = buildWhatsAppChatUrl(
        waPhoneInput,
        text,
        biz.country,
        waOpenMode === 'web'
      );
      const a = document.createElement('a');
      a.href = waHref;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();

      showToast(`PDF (${filename}) downloaded & WhatsApp chat opened!`);
      setWaModalOpen(false);
    } catch {
      setWaError('Failed to prepare PDF for WhatsApp.');
    } finally {
      setWaSending(false);
    }
  };

  const handleEmailShare = () => {
    const subject = `${resolvedTitle} #${invoice.invNo} - ${headerBrandName}`;
    const body = buildDefaultWaMessage();
    const emailAddr = party?.email || '';
    const a = document.createElement('a');
    a.href = `mailto:${encodeURIComponent(emailAddr)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Email composer opened.');
  };

  const isThermalEffective =
    settings.printerMode === 'thermal' ||
    settings.theme === 'Thermal Compact' ||
    THERMAL_THEMES.includes(settings.theme);

  const thermalWidthMm = settings.thermalWidth === '58mm' ? 58 : 80;

  useLayoutEffect(() => {
    if (!isThermalEffective) return;
    const el = thermalMeasureRef.current;
    if (!el) return;
    const px = el.scrollHeight || el.offsetHeight || 320;
    const mm = Math.max(55, Math.ceil((px * 25.4) / 96) + 6);
    setThermalPageHeightMm(mm);
  }, [isThermalEffective, settings, invoice, biz]);

  const printPageSizeCss = isThermalEffective
    ? `${thermalWidthMm}mm ${thermalPageHeightMm}mm`
    : `${settings.paperSize} ${settings.orientation}`;

  const printPageMarginCss = isThermalEffective ? '0mm' : '8mm';

  const filteredDynamicThemes = DYNAMIC_THEMES.filter((t) =>
    t.toLowerCase().includes(themeQuery.trim().toLowerCase())
  );
  const filteredPlatinumThemes = PLATINUM_THEMES.filter((t) =>
    t.toLowerCase().includes(themeQuery.trim().toLowerCase())
  );
  const filteredThermalThemes = THERMAL_THEMES.filter((t) =>
    t.toLowerCase().includes(themeQuery.trim().toLowerCase())
  );

  const sheetWidthPx = isThermalEffective
    ? settings.thermalWidth === '58mm'
      ? 260
      : 320
    : settings.paperSize === 'A5'
      ? settings.orientation === 'landscape'
        ? 794
        : 559
      : settings.paperSize === 'Letter'
        ? settings.orientation === 'landscape'
          ? 1056
          : 816
        : settings.orientation === 'landscape'
          ? 1123
          : 794;

  const fitScale =
    previewWrapWidth > 0 && previewWrapWidth < sheetWidthPx + 24
      ? Math.max(0.32, (previewWrapWidth - 24) / sheetWidthPx)
      : 1;
  const effectiveScale = Number((fitScale * (zoom / 100)).toFixed(3));

  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setPreviewWrapWidth(el.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [leftSidebarOpen, rightSidebarOpen]);

  useLayoutEffect(() => {
    const el = previewSheetMeasureRef.current;
    if (!el) return;
    const h = el.offsetHeight;
    if (h > 0) setSheetNaturalHeight(h);
  }, [isThermalEffective, settings, invoice, biz, previewWrapWidth]);

  const sheetDimensionsStyle: React.CSSProperties =
    isThermalEffective
      ? {
          width: settings.thermalWidth === '58mm' ? '260px' : '320px',
          minHeight: 'auto',
        }
      : settings.paperSize === 'A5'
        ? settings.orientation === 'landscape'
          ? { width: '794px', minHeight: '559px' }
          : { width: '559px', minHeight: '794px' }
        : settings.paperSize === 'Letter'
          ? settings.orientation === 'landscape'
            ? { width: '1056px', minHeight: '816px' }
            : { width: '816px', minHeight: '1056px' }
          : settings.orientation === 'landscape'
            ? { width: '1123px', minHeight: '794px' }
            : { width: '794px', minHeight: '1123px' };

  // Resolve columns for A4 table cleanly
  const buildActiveCols = (cols: InvoicePrintColumns) => {
    const out: {
      key: keyof InvoicePrintColumns;
      label: string;
      arLabel?: string;
      align: 'left' | 'center' | 'right';
    }[] = [];
    if (cols.sr) out.push({ key: 'sr', label: 'SR', arLabel: 'م', align: 'left' });
    if (cols.serviceStaff) out.push({ key: 'serviceStaff', label: 'STAFF', align: 'left' });
    if (cols.image) out.push({ key: 'image', label: 'IMAGE', align: 'center' });
    if (cols.item) out.push({ key: 'item', label: 'ITEM', arLabel: 'البند / الوصف', align: 'left' });
    if (cols.secondaryName)
      out.push({ key: 'secondaryName', label: 'SEC. NAME', align: 'left' });
    if (cols.itemDesc) out.push({ key: 'itemDesc', label: 'DESC', align: 'left' });
    if (cols.itemCode) out.push({ key: 'itemCode', label: 'ITEM CODE', align: 'left' });
    if (cols.batchNo) out.push({ key: 'batchNo', label: 'BATCH NO', align: 'left' });
    if (cols.modelNo) out.push({ key: 'modelNo', label: 'MODEL NO', align: 'left' });
    if (cols.size) out.push({ key: 'size', label: 'SIZE', align: 'left' });
    if (cols.mrp) out.push({ key: 'mrp', label: 'MRP', align: 'right' });
    if (cols.expiryDate) out.push({ key: 'expiryDate', label: 'EXP', align: 'left' });
    if (cols.mfgDate) out.push({ key: 'mfgDate', label: 'MFG', align: 'left' });
    if (cols.category) out.push({ key: 'category', label: 'CATEGORY', align: 'left' });
    if (cols.primaryQty)
      out.push({ key: 'primaryQty', label: 'PRIMARY QTY', arLabel: 'الكمية', align: 'right' });
    if (cols.unit) out.push({ key: 'unit', label: 'UNIT', arLabel: 'الوحدة', align: 'left' });
    if (cols.secQty) out.push({ key: 'secQty', label: 'SEC. QTY', align: 'right' });
    if (cols.freeQty) out.push({ key: 'freeQty', label: 'FREE QTY', align: 'right' });
    if (cols.pricePerUnit)
      out.push({ key: 'pricePerUnit', label: 'PRICE/UNIT', arLabel: 'السعر', align: 'right' });
    if (cols.disc) out.push({ key: 'disc', label: 'DISC', align: 'right' });
    if (cols.extraDiscAmt) out.push({ key: 'extraDiscAmt', label: 'EXT DISC', align: 'right' });
    if (cols.serviceCharge) out.push({ key: 'serviceCharge', label: 'SRV CHG', align: 'right' });
    if (cols.taxableAmt)
      out.push({ key: 'taxableAmt', label: 'TAXABLE', arLabel: 'الخاضع', align: 'right' });
    if (cols.tax) out.push({ key: 'tax', label: 'TAX', arLabel: 'الضريبة', align: 'right' });
    if (cols.taxAmt)
      out.push({ key: 'taxAmt', label: 'TAX AMT', arLabel: 'قيمة الضريبة', align: 'right' });
    if (cols.amount)
      out.push({ key: 'amount', label: 'AMOUNT', arLabel: 'المبلغ', align: 'right' });
    if (cols.customField1) out.push({ key: 'customField1', label: 'CF 1', align: 'left' });
    if (cols.customField2) out.push({ key: 'customField2', label: 'CF 2', align: 'left' });
    if (cols.customField3) out.push({ key: 'customField3', label: 'CF 3', align: 'left' });
    if (cols.customField4) out.push({ key: 'customField4', label: 'CF 4', align: 'left' });
    if (cols.customField5) out.push({ key: 'customField5', label: 'CF 5', align: 'left' });
    if (cols.customField6) out.push({ key: 'customField6', label: 'CF 6', align: 'left' });
    return out;
  };

  const renderCellValue = (
    key: keyof InvoicePrintColumns,
    line: InvoiceLine,
    idx: number
  ): React.ReactNode => {
    const itemMeta = biz.items.find((it) => it.id === line.itemId);
    const catName =
      biz.categories.find((c) => c.id === itemMeta?.categoryId)?.name || '—';
    const lineTaxable = Math.max(0, line.total - (line.taxAmt || 0));

    switch (key) {
      case 'sr':
        return idx + 1;
      case 'serviceStaff':
        return invoice.salesperson || '—';
      case 'image':
        return itemMeta?.image ? (
          <img
            src={itemMeta.image}
            alt={line.name}
            className="w-6 h-6 object-cover rounded mx-auto"
          />
        ) : (
          <span className="inline-block w-5 h-5 rounded bg-slate-100 border border-slate-200 align-middle" />
        );
      case 'item':
        return <span className="font-medium text-slate-900">{line.name}</span>;
      case 'secondaryName':
        return biz.bilingualName || '—';
      case 'itemDesc':
        return invoice.notes || '—';
      case 'itemCode':
        return itemMeta?.code || '—';
      case 'batchNo':
        return itemMeta?.location || '—';
      case 'modelNo':
        return itemMeta?.code || '—';
      case 'size':
        return itemMeta?.secUnit || '—';
      case 'mrp':
        return itemMeta?.mrp ? itemMeta.mrp.toFixed(2) : '—';
      case 'expiryDate':
        return itemMeta?.expiry || '—';
      case 'mfgDate':
        return itemMeta?.mfgDate || '—';
      case 'category':
        return catName;
      case 'primaryQty':
        return line.qty;
      case 'unit':
        return line.unit;
      case 'secQty':
        return line.secQty ? `${line.secQty} ${line.secUnit || ''}`.trim() : '0.00';
      case 'freeQty':
        return '0';
      case 'pricePerUnit':
        return formatCurrency(biz.currency, line.price);
      case 'disc':
        return (line.discAmt || 0).toFixed(2);
      case 'extraDiscAmt':
        return '0.00';
      case 'serviceCharge':
        return '0.00';
      case 'taxableAmt':
        return formatCurrency(biz.currency, lineTaxable);
      case 'tax':
        return `${(line.taxRate || 0).toFixed(0)}%`;
      case 'taxAmt':
        return formatCurrency(biz.currency, line.taxAmt || 0);
      case 'amount':
        return (
          <span className="font-semibold text-slate-900">
            {formatCurrency(biz.currency, line.total)}
          </span>
        );
      default:
        return '—';
    }
  };

  const BrandLogoBox: React.FC<{ sizeClass?: string }> = ({ sizeClass = 'w-16 h-16' }) =>
    biz.logoUrl ? (
      <div
        className={`${sizeClass} rounded-lg border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden bg-white p-1`}
      >
        <img src={biz.logoUrl} alt={headerBrandName} className="w-full h-full object-contain" />
      </div>
    ) : (
      <div
        className={`${sizeClass} rounded-lg border border-slate-200 flex flex-col items-center justify-center shrink-0 font-bold text-center px-1`}
        style={{ backgroundColor: `${settings.brandColor}14`, color: settings.brandColor }}
      >
        <span className="text-base leading-none">
          {headerBrandName
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join('')}
        </span>
        <span className="text-[8px] uppercase tracking-wider mt-1 truncate max-w-full">
          {headerBrandName.split(/\s+/)[0]}
        </span>
      </div>
    );

  // =========================================================================
  // 7 FAITHFUL THERMAL RECEIPT TEMPLATES
  // =========================================================================
  const renderThermalSheet = (copyBadge?: string) => {
    const theme = settings.theme;
    const baseStyle: React.CSSProperties = {
      fontSize: `${Math.max(10, Math.min(15, settings.fontSize - 1))}px`,
      fontFamily: '"JetBrains Mono", "Consolas", "Courier New", monospace',
      fontWeight: 500,
      color: '#000000',
      WebkitFontSmoothing: 'none',
    };
    const billToName = invoice.billingName || invoice.partyName;
    const customerPhone = invoice.phone || party?.phone;

    // Thermal Receipt 1: High-contrast crisp 80mm/58mm receipt, solid #000000 ink
    if (theme === 'Thermal Receipt 1' || theme === 'Thermal Compact') {
      return (
        <div className="thermal-receipt-sheet bg-white text-black p-3" style={baseStyle}>
          {copyBadge && (
            <div className="text-right text-[9px] font-bold uppercase mb-1">{copyBadge}</div>
          )}
          <div className="text-center space-y-1 pb-2 border-b border-dashed border-black">
            {biz.logoUrl && (
              <img
                src={biz.logoUrl}
                alt={headerBrandName}
                className="w-12 h-12 mx-auto object-contain my-1"
              />
            )}
            <div className="font-bold text-sm uppercase tracking-wide">{headerBrandName}</div>
            {headerAddress && <div className="text-[10px] leading-snug font-medium">{headerAddress}</div>}
            {headerPhone && <div className="text-[10px] font-medium">Ph: {headerPhone}</div>}
            <div className="font-bold text-[11px] tracking-wide uppercase pt-0.5">{resolvedTitle}</div>
          </div>

          <div className="py-1.5 border-b border-dashed border-black text-[10px] space-y-0.5">
            <div className="flex justify-between">
              <span><strong>Bill:</strong> {invoice.invNo}</span>
              <span className="font-medium">{invoice.date} {invoice.time || ''}</span>
            </div>
            {invoice.manualInvNo && (
              <div>MBN: <strong>{invoice.manualInvNo}</strong></div>
            )}
            <div>Party: <strong>{billToName}</strong></div>
            {customerPhone && <div>Ph: {customerPhone}</div>}
            {invoice.salesperson && <div>Cashier: {invoice.salesperson}</div>}
            {invoice.deliveryTrackingNo && (
              <div>Track: {invoice.deliveryTrackingNo} ({invoice.deliveryCompanyName})</div>
            )}
          </div>

          <table className="w-full text-[10px] my-1.5 border-collapse">
            <thead>
              <tr className="border-b border-dashed border-black font-bold">
                <th className="py-1 text-left">Item</th>
                <th className="py-1 text-right">Qty</th>
                <th className="py-1 text-right">Price</th>
                <th className="py-1 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((l, idx) => (
                <tr key={idx} className="border-b border-dotted border-black/40">
                  <td className="py-1 pr-1 font-semibold">{l.name}</td>
                  <td className="py-1 text-right align-top whitespace-nowrap">{l.qty} {l.unit}</td>
                  <td className="py-1 text-right align-top whitespace-nowrap">{l.price.toFixed(2)}</td>
                  <td className="py-1 text-right align-top font-bold whitespace-nowrap">
                    {l.total.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-dashed border-black pt-1.5 space-y-0.5 text-[10px]">
            <div className="flex justify-between">
              <span>Total Qty:</span>
              <span className="font-semibold">{totalQty}</span>
            </div>
            <div className="flex justify-between">
              <span>Sub Total:</span>
              <span className="font-semibold">{formatCurrency(biz.currency, invoice.subtotal)}</span>
            </div>
            {invoice.discount > 0 && (
              <div className="flex justify-between">
                <span>Discount:</span>
                <span className="font-semibold">-{formatCurrency(biz.currency, invoice.discount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-xs py-1 border-y border-dashed border-black my-0.5">
              <span>TOTAL</span>
              <span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Paid ({paymentModeLabel}):</span>
              <span>{formatCurrency(biz.currency, paidAmount)}</span>
            </div>
            {balanceDue > 0 && (
              <div className="flex justify-between font-bold">
                <span>Balance:</span>
                <span>{formatCurrency(biz.currency, balanceDue)}</span>
              </div>
            )}
          </div>

          <div className="text-center border-t border-dashed border-black mt-2 pt-1.5 text-[9.5px] font-semibold">
            Thank you for visiting! Come again.
          </div>
        </div>
      );
    }

    // Thermal Receipt 2: Solid bordered double-box top header, full tabular item grid, Amount in Words, 2-col Payment Summary & Tax Breakdown
    if (theme === 'Thermal Receipt 2') {
      return (
        <div className="thermal-receipt-sheet bg-white text-black p-2.5" style={baseStyle}>
          {copyBadge && (
            <div className="text-right text-[9px] font-bold uppercase mb-1">{copyBadge}</div>
          )}
          <div className="border border-black p-2 flex items-center gap-2">
            {biz.logoUrl && (
              <img src={biz.logoUrl} alt={headerBrandName} className="w-10 h-10 object-contain shrink-0" />
            )}
            <div className="flex-1 text-center">
              <div className="font-bold text-xs uppercase">{headerBrandName}</div>
              {headerAddress && <div className="text-[9px] leading-tight">{headerAddress}</div>}
              {headerPhone && <div className="text-[9px]">Phone: {headerPhone}</div>}
            </div>
          </div>

          <div className="border-x border-b border-black text-center font-bold text-[11px] py-1 uppercase">
            {resolvedTitle}
          </div>

          <div className="border-x border-b border-black p-1.5 text-[9.5px] space-y-0.5">
            <div>Customer: <strong>{billToName}</strong></div>
            <div className="flex justify-between">
              <span>Bill No: <strong>{invoice.invNo}</strong></span>
              <span>Date: {invoice.date}</span>
            </div>
            {invoice.manualInvNo && (
              <div>MBN: <strong>{invoice.manualInvNo}</strong></div>
            )}
            {customerPhone && <div>Tel: {customerPhone}</div>}
          </div>

          <table className="w-full border-x border-b border-black border-collapse text-[9.5px]">
            <thead>
              <tr className="border-b border-black font-bold">
                <th className="py-1 px-1 text-left border-r border-black">SR</th>
                <th className="py-1 px-1 text-left border-r border-black">Item</th>
                <th className="py-1 px-1 text-right border-r border-black">Qty</th>
                <th className="py-1 px-1 text-right border-r border-black">Rate</th>
                <th className="py-1 px-1 text-right">Amt</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((l, idx) => (
                <tr key={idx} className="border-b border-black">
                  <td className="py-1 px-1 border-r border-black">{idx + 1}</td>
                  <td className="py-1 px-1 border-r border-black font-semibold">{l.name}</td>
                  <td className="py-1 px-1 text-right border-r border-black">{l.qty}</td>
                  <td className="py-1 px-1 text-right border-r border-black">{l.price.toFixed(0)}</td>
                  <td className="py-1 px-1 text-right font-bold">{l.total.toFixed(2)}</td>
                </tr>
              ))}
              <tr className="border-t border-black font-bold">
                <td colSpan={2} className="py-1 px-1 border-r border-black">Total ({totalQty})</td>
                <td className="py-1 px-1 text-right border-r border-black">{totalQty}</td>
                <td className="py-1 px-1 border-r border-black"></td>
                <td className="py-1 px-1 text-right">{formatCurrency(biz.currency, invoice.grandTotal)}</td>
              </tr>
            </tbody>
          </table>

          <div className="border-x border-b border-black p-1.5 text-[9px]">
            <strong>In Words:</strong> {amountToWords(invoice.grandTotal, biz.currency)}
          </div>

          <div className="grid grid-cols-2 border-x border-b border-black text-[9px]">
            <div className="p-1.5 border-r border-black space-y-0.5">
              <div className="font-bold underline">Payment Summary</div>
              <div>Mode: {paymentModeLabel}</div>
              <div>Paid: {formatCurrency(biz.currency, paidAmount)}</div>
              <div>Bal: {formatCurrency(biz.currency, balanceDue)}</div>
            </div>
            <div className="p-1.5 space-y-0.5 text-right">
              <div className="font-bold underline">Tax Summary</div>
              <div>Sub: {invoice.subtotal.toFixed(2)}</div>
              <div>Tax: {totalTaxAmt.toFixed(2)}</div>
              <div className="font-bold">Net: {formatCurrency(biz.currency, invoice.grandTotal)}</div>
            </div>
          </div>

          <div className="text-center text-[9px] pt-2 font-semibold">
            Thank you for your business!
          </div>
        </div>
      );
    }

    // Thermal Receipt 3: Clean compact minimalist dash dividers with Item Name + Qty x Rate = Total
    if (theme === 'Thermal Receipt 3') {
      return (
        <div className="thermal-receipt-sheet bg-white text-black p-3" style={baseStyle}>
          {copyBadge && (
            <div className="text-right text-[9px] font-bold uppercase mb-1">{copyBadge}</div>
          )}
          <div className="text-center space-y-0.5 pb-2 border-b-2 border-black">
            <div className="font-bold text-sm uppercase">{headerBrandName}</div>
            {headerAddress && <div className="text-[9.5px]">{headerAddress}</div>}
            {headerPhone && <div className="text-[9.5px]">Ph: {headerPhone}</div>}
          </div>

          <div className="text-center font-bold text-[11px] tracking-widest py-1.5 border-b border-dashed border-black uppercase">
            {resolvedTitle}
          </div>

          <div className="py-1.5 text-[10px] space-y-0.5 border-b border-dashed border-black">
            <div className="flex justify-between">
              <span>Bill To: <strong>{billToName}</strong></span>
              <span><strong>#{invoice.invNo}</strong></span>
            </div>
            {invoice.manualInvNo && (
              <div>MBN: <strong>{invoice.manualInvNo}</strong></div>
            )}
            <div className="flex justify-between">
              <span>Date: {invoice.date}</span>
              <span>{invoice.time || ''}</span>
            </div>
          </div>

          <div className="py-1.5 space-y-1.5 border-b border-dashed border-black text-[10px]">
            <div className="flex justify-between font-bold border-b border-black pb-1">
              <span>Item &amp; Qty</span>
              <span>Amount</span>
            </div>
            {invoice.lines.map((l, idx) => (
              <div key={idx} className="space-y-0.5">
                <div className="font-bold">{idx + 1}. {l.name}</div>
                <div className="flex justify-between pl-3 text-[9.5px]">
                  <span>{l.qty} {l.unit} × {formatCurrency(biz.currency, l.price)}</span>
                  <span className="font-bold">
                    {formatCurrency(biz.currency, l.total)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="py-1.5 space-y-1 text-[10px] border-b border-dashed border-black">
            <div className="flex justify-between">
              <span>Items / Qty:</span>
              <span className="font-semibold">{invoice.lines.length} / {totalQty}</span>
            </div>
            {invoice.discount > 0 && (
              <div className="flex justify-between">
                <span>Discount:</span>
                <span>-{formatCurrency(biz.currency, invoice.discount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-xs pt-1 border-t border-black">
              <span>NET TOTAL:</span>
              <span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Received ({paymentModeLabel}):</span>
              <span className="font-semibold">{formatCurrency(biz.currency, paidAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span>Balance:</span>
              <span className="font-semibold">{formatCurrency(biz.currency, balanceDue)}</span>
            </div>
          </div>

          <div className="text-center pt-2 text-[9px] font-semibold">
            <div>*** THANK YOU ***</div>
            <div>Goods once sold can be exchanged within 7 days.</div>
          </div>
        </div>
      );
    }

    // Thermal Receipt 4: Classic centered star/dash receipt, bold NET PAYABLE box
    if (theme === 'Thermal Receipt 4') {
      return (
        <div className="thermal-receipt-sheet bg-white text-black p-3" style={baseStyle}>
          {copyBadge && (
            <div className="text-right text-[9px] font-bold uppercase mb-1">{copyBadge}</div>
          )}
          <div className="text-center space-y-1 pb-2">
            {biz.logoUrl && (
              <img src={biz.logoUrl} alt={headerBrandName} className="w-11 h-11 mx-auto object-contain" />
            )}
            <div className="font-bold text-sm uppercase">{headerBrandName}</div>
            {headerAddress && <div className="text-[9.5px]">{headerAddress}</div>}
            {headerPhone && <div className="text-[9.5px]">Ph: {headerPhone}</div>}
            {biz.gstNumber && <div className="text-[9.5px]">Tax ID: {biz.gstNumber}</div>}
          </div>

          <div className="text-center border-y border-black py-1 text-[10.5px] font-bold uppercase">
            {resolvedTitle} — #{invoice.invNo}
            {invoice.manualInvNo ? ` · MBN: ${invoice.manualInvNo}` : ''}
          </div>

          <div className="py-1.5 text-[10px] border-b border-dashed border-black space-y-0.5">
            <div className="flex justify-between">
              <span>Date: {invoice.date}</span>
              <span>{invoice.time || ''}</span>
            </div>
            <div>Customer: <strong>{billToName}</strong></div>
            <div>Pay Mode: {paymentModeLabel}</div>
          </div>

          <table className="w-full text-[9.5px] my-1.5">
            <thead>
              <tr className="border-b border-black font-bold">
                <th className="py-1 text-left">Item</th>
                <th className="py-1 text-right">Qty</th>
                <th className="py-1 text-right">Rate</th>
                <th className="py-1 text-right">Amt</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((l, idx) => (
                <tr key={idx} className="border-b border-dotted border-black/50">
                  <td className="py-1 pr-1 font-semibold">{l.name}</td>
                  <td className="py-1 text-right">{l.qty}</td>
                  <td className="py-1 text-right">{l.price.toFixed(0)}</td>
                  <td className="py-1 text-right font-bold">{l.total.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-black pt-1.5 space-y-0.5 text-[10px]">
            <div className="flex justify-between">
              <span>Sub Total:</span>
              <span className="font-semibold">{formatCurrency(biz.currency, invoice.subtotal)}</span>
            </div>
            {totalTaxAmt > 0 && (
              <div className="flex justify-between">
                <span>Tax:</span>
                <span>{formatCurrency(biz.currency, totalTaxAmt)}</span>
              </div>
            )}
            <div className="border-2 border-black p-1.5 my-1 flex justify-between font-bold text-xs">
              <span>NET PAYABLE</span>
              <span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Paid: {formatCurrency(biz.currency, paidAmount)}</span>
              <span>Bal: {formatCurrency(biz.currency, balanceDue)}</span>
            </div>
          </div>

          <div className="text-center border-t border-dashed border-black mt-2 pt-1.5 text-[9px] font-semibold">
            Powered by {headerBrandName} · Thank you!
          </div>
        </div>
      );
    }

    // Thermal Receipt 5, 6, 7: Modern Thermal Receipts with Real Scannable QR Code
    const isT6 = theme === 'Thermal Receipt 6';
    const isT7 = theme === 'Thermal Receipt 7';

    return (
      <div className="thermal-receipt-sheet bg-white text-black p-3" style={baseStyle}>
        {copyBadge && (
          <div className="text-right text-[9px] font-bold uppercase mb-1">{copyBadge}</div>
        )}
        <div
          className={`text-center space-y-1 pb-2 ${
            isT7 ? 'border-2 border-black p-2 mb-2' : 'border-b border-dashed border-black'
          }`}
        >
          {biz.logoUrl && (
            <img src={biz.logoUrl} alt={headerBrandName} className="w-12 h-12 mx-auto object-contain" />
          )}
          <div className="font-bold text-sm uppercase">{headerBrandName}</div>
          {headerAddress && <div className="text-[9.5px] leading-snug">{headerAddress}</div>}
          {headerPhone && <div className="text-[9.5px]">Phone: {headerPhone}</div>}
          {biz.gstNumber && <div className="text-[9.5px]">Tax Reg: {biz.gstNumber}</div>}
          <div className="font-bold text-xs uppercase pt-1 underline">{resolvedTitle}</div>
        </div>

        <div className="py-1.5 text-[10px] border-b border-dashed border-black space-y-0.5">
          <div className="flex justify-between">
            <span><strong>No:</strong> {invoice.invNo}</span>
            <span>{invoice.date} {invoice.time || ''}</span>
          </div>
          {invoice.manualInvNo && (
            <div><strong>MBN:</strong> {invoice.manualInvNo}</div>
          )}
          <div>Bill To: <strong>{billToName}</strong></div>
          {customerPhone && <div>Customer Ph: {customerPhone}</div>}
          {invoice.salesperson && <div>Cashier: {invoice.salesperson}</div>}
        </div>

        <table className="w-full text-[9.5px] my-1.5">
          <thead>
            <tr className={isT6 ? 'thermal-inverted-row bg-black text-white' : 'border-b border-black font-bold'}>
              <th className="py-1 px-1 text-left">#</th>
              <th className="py-1 px-1 text-left">Item</th>
              <th className="py-1 px-1 text-right">Qty</th>
              {isT6 && <th className="py-1 px-1 text-right">Rate</th>}
              <th className="py-1 px-1 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((l, idx) => (
              <tr key={idx} className="border-b border-dotted border-black/50">
                <td className="py-1 px-1">{idx + 1}</td>
                <td className="py-1 px-1">
                  <div className="font-semibold">{l.name}</div>
                  {!isT6 && (
                    <div className="text-[8.5px]">
                      @ {formatCurrency(biz.currency, l.price)}
                    </div>
                  )}
                </td>
                <td className="py-1 px-1 text-right">{l.qty} {l.unit}</td>
                {isT6 && <td className="py-1 px-1 text-right">{l.price.toFixed(0)}</td>}
                <td className="py-1 px-1 text-right font-bold">
                  {formatCurrency(biz.currency, l.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="border-t border-black pt-1.5 space-y-0.5 text-[10px]">
          <div className="flex justify-between">
            <span>Sub Total ({totalQty} items):</span>
            <span className="font-semibold">{formatCurrency(biz.currency, invoice.subtotal)}</span>
          </div>
          {invoice.discount > 0 && (
            <div className="flex justify-between">
              <span>Discount:</span>
              <span>-{formatCurrency(biz.currency, invoice.discount)}</span>
            </div>
          )}
          {totalTaxAmt > 0 && (
            <div className="flex justify-between">
              <span>Tax:</span>
              <span>{formatCurrency(biz.currency, totalTaxAmt)}</span>
            </div>
          )}
          {(invoice.loyaltyRedeemed || 0) > 0 && (
            <div className="flex justify-between font-semibold">
              <span>Loyalty Redeemed (No Cash):</span>
              <span>-{formatCurrency(biz.currency, invoice.loyaltyRedeemed || 0)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-xs py-1 border-y border-dashed border-black my-1">
            <span>GRAND TOTAL</span>
            <span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
          </div>
          <div className="flex justify-between font-semibold">
            <span>Paid ({paymentModeLabel}):</span>
            <span>{formatCurrency(biz.currency, paidAmount)}</span>
          </div>
          <div className="flex justify-between font-semibold">
            <span>Balance Due:</span>
            <span>{formatCurrency(biz.currency, balanceDue)}</span>
          </div>
        </div>

        <div className="mt-2.5 pt-2 border-t border-dashed border-black flex flex-col items-center text-center gap-1.5">
          <QrCodeImg value={qrPayload} size={isT7 ? 96 : 84} />
          <div className="text-[9px] font-bold">
            Scan QR to verify receipt #{invoice.invNo}
          </div>
          <div className="text-[9px] font-semibold">Thank you for shopping with us!</div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // ALL 12 DYNAMIC A4 THEMES + 3 PLATINUM CUSTOM THEMES
  // =========================================================================
  const renderInvoiceSheet = (copyBadge?: string) => {
    const isThermalSheet =
      settings.printerMode === 'thermal' ||
      settings.theme === 'Thermal Compact' ||
      THERMAL_THEMES.includes(settings.theme);

    const sheetNode = isThermalSheet
      ? renderThermalSheet(copyBadge)
      : renderA4InvoiceSheet(copyBadge);

    const thermalFeedSpacer = isThermalSheet ? (
      <div
        className="thermal-receipt-sheet bg-white px-3 pt-[14mm] pb-1 text-center text-[8px] leading-none text-slate-400 select-none"
        aria-hidden="true"
      >
        <div className="border-t border-dotted border-black/30 pt-1">· · ·</div>
      </div>
    ) : null;

    if (!invoiceLoyaltySummary) {
      if (!isThermalSheet) return sheetNode;
      return (
        <div className="bg-white">
          {sheetNode}
          {thermalFeedSpacer}
        </div>
      );
    }

    return (
      <div className="bg-white">
        {sheetNode}
        {isThermalSheet ? (
          <>
            <div className="thermal-receipt-sheet bg-white text-black px-3 pb-2.5 pt-1.5 border-t border-dashed border-black text-[9.5px] font-mono-num space-y-0.5">
              {invoiceLoyaltySummary.redeemedOnInvoice > 0 && (
                <div className="flex justify-between font-bold">
                  <span>LOYALTY REDEEMED:</span>
                  <span>-{formatCurrency(biz.currency, invoiceLoyaltySummary.redeemedOnInvoice)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold">
                <span>LOYALTY EARNED:</span>
                <span>+{formatCurrency(biz.currency, invoiceLoyaltySummary.earnedOnInvoice)}</span>
              </div>
              <div className="flex justify-between">
                <span>LOYALTY BALANCE:</span>
                <span>{formatCurrency(biz.currency, invoiceLoyaltySummary.displayBalance)}</span>
              </div>
            </div>
            {thermalFeedSpacer}
          </>
        ) : (
          <div className="px-8 sm:px-10 pb-5 pt-0">
            <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
              <div className="flex items-center gap-2 font-semibold">
                <span>Loyalty Rewards Active</span>
                {invoiceLoyaltySummary.ruleEnabled && (
                  <span className="text-[11px] text-emerald-800 font-normal">
                    (Rule: {formatCurrency(biz.currency, invoiceLoyaltySummary.earnAmount)} per{' '}
                    {formatCurrency(biz.currency, invoiceLoyaltySummary.spendAmount)})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono-num font-bold">
                {invoiceLoyaltySummary.redeemedOnInvoice > 0 && (
                  <span className="text-indigo-700">
                    Points Used (Purchase): -
                    {formatCurrency(biz.currency, invoiceLoyaltySummary.redeemedOnInvoice)}
                  </span>
                )}
                <span className="text-emerald-700">
                  Earned This Invoice: +
                  {formatCurrency(biz.currency, invoiceLoyaltySummary.earnedOnInvoice)}
                </span>
                <span className="text-slate-900">
                  Loyalty Balance:{' '}
                  {formatCurrency(biz.currency, invoiceLoyaltySummary.displayBalance)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderA4InvoiceSheet = (copyBadge?: string) => {

    const theme = settings.theme;
    const cols = buildActiveCols(settings.columns);
    const smallFs = `${Math.max(9.5, settings.fontSize - 2.5)}px`;
    const tableFs = `${Math.max(9, settings.fontSize - 3)}px`;
    const billToName = invoice.billingName || invoice.partyName;
    const customerPhone = invoice.phone || party?.phone;
    const customerAddr = invoice.billingAddress || party?.billingAddress;
    const partyLabel = resolvedTitle.includes('Expense')
      ? 'Paid To / Supplier'
      : invoice.type === 'purchase'
        ? 'Bill From'
        : 'Bill To';
    const docNoLabel = resolvedTitle.includes('Expense')
      ? 'Expense No'
      : resolvedTitle.includes('Quotation')
        ? 'Quotation No'
        : resolvedTitle.includes('Proforma')
          ? 'Proforma No'
          : resolvedTitle.includes('Order')
            ? 'Order No'
            : resolvedTitle.includes('Challan')
              ? 'Challan No'
              : resolvedTitle.includes('Return')
                ? 'Return No'
                : resolvedTitle.includes('Job Work')
                  ? 'Job Work No'
                  : resolvedTitle.includes('Purchase')
                    ? 'Bill No'
                    : 'Invoice No';

    const renderTable = (
      headerStyle: React.CSSProperties,
      borderCls: string,
      stripedBrand = false,
      bilingualHeaders = false
    ) => (
      <table className={`w-full border-collapse ${borderCls}`} style={{ fontSize: tableFs }}>
        <thead>
          <tr style={headerStyle}>
            {cols.map((c) => (
              <th
                key={c.key}
                className={`${borderCls} py-1.5 px-2 font-bold uppercase ${
                  c.align === 'right'
                    ? 'text-right'
                    : c.align === 'center'
                      ? 'text-center'
                      : 'text-left'
                }`}
              >
                <div>{c.label}</div>
                {bilingualHeaders && c.arLabel && (
                  <div className="text-[8.5px] font-normal opacity-80">{c.arLabel}</div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line, idx) => (
            <tr
              key={idx}
              style={
                stripedBrand && idx % 2 === 1
                  ? { backgroundColor: `${settings.brandColor}08` }
                  : undefined
              }
            >
              {cols.map((c) => (
                <td
                  key={c.key}
                  className={`${borderCls} py-1.5 px-2 font-mono-num ${
                    c.align === 'right'
                      ? 'text-right'
                      : c.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                  }`}
                >
                  {renderCellValue(c.key, line, idx)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );

    const renderEInvoiceQrFooter = () =>
      appSettings.invoice.eInvoiceQr ? (
        <div className="flex flex-col items-center shrink-0">
          <QrCodeImg value={qrPayload} size={68} />
          <span className="text-[8px] text-slate-500 mt-0.5">E-Invoice QR</span>
        </div>
      ) : null;

    // -----------------------------------------------------------------------
    // 1. TAX INVOICE THEME
    // -----------------------------------------------------------------------
    if (theme === 'Tax Invoice') {
      return (
        <div
          className="bg-white text-slate-900 p-8 sm:p-10 relative"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="text-center font-bold mb-3" style={{ color: settings.brandColor, fontSize: `${settings.fontSize + 4}px` }}>
            {resolvedTitle}
            {copyBadge && (
              <span className="ml-2 text-[10px] border border-slate-300 px-1.5 py-0.5 rounded uppercase text-slate-600">
                {copyBadge}
              </span>
            )}
          </div>

          <div className="flex items-center gap-4 mb-4">
            <BrandLogoBox sizeClass="w-16 h-16" />
            <div className="flex-1 text-center">
              <div className="font-bold text-slate-900 uppercase" style={{ fontSize: `${settings.fontSize + 4}px` }}>
                {headerBrandName}
              </div>
              {headerAddress && (
                <div className="text-slate-600" style={{ fontSize: smallFs }}>
                  Address: {headerAddress}
                </div>
              )}
              <div className="text-slate-700" style={{ fontSize: smallFs }}>
                {headerPhone && <span>Phone: {headerPhone}</span>}
                {biz.gstNumber && <span className="ml-3">GST: {biz.gstNumber}</span>}
              </div>
            </div>
          </div>

          <div className="border border-slate-300 mb-3" style={{ fontSize: smallFs }}>
            <div
              className="grid grid-cols-2 border-b border-slate-300 font-semibold px-3 py-1.5"
              style={{ backgroundColor: `${settings.brandColor}16` }}
            >
              <div>{partyLabel}</div>
              <div className="text-right">Invoice Details</div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-slate-300">
              <div className="p-2.5 space-y-0.5">
                <div className="font-bold uppercase">Party Name: {billToName}</div>
                {customerPhone && <div>Phone: {customerPhone}</div>}
                {customerAddr && <div>Address: {customerAddr}</div>}
              </div>
              <div className="p-2.5 text-right space-y-0.5 font-mono-num">
                <div><strong>Document Date:</strong> {formatPreviewDate(invoice.date, invoice.time)}</div>
                <div><strong>Document Number:</strong> {invoice.invNo}</div>
                {invoice.manualInvNo && (
                  <div><strong>MBN:</strong> {invoice.manualInvNo}</div>
                )}
                <div><strong>Payment Mode:</strong> {paymentModeLabel}</div>
              </div>
            </div>
          </div>

          {renderTable(
            { backgroundColor: `${settings.brandColor}18`, color: '#0f172a' },
            'border border-slate-300'
          )}

          <div
            className="grid grid-cols-2 border border-t-0 border-slate-300 font-bold px-3 py-1.5"
            style={{ backgroundColor: `${settings.brandColor}10`, fontSize: tableFs }}
          >
            <div>Total Items: {invoice.lines.length} · Qty: {totalQty}</div>
            <div className="text-right font-mono-num">
              Tax: {formatCurrency(biz.currency, totalTaxAmt)} | Total: {formatCurrency(biz.currency, invoice.grandTotal)}
            </div>
          </div>

          <div className="grid grid-cols-2 border border-slate-300 mt-3" style={{ fontSize: smallFs }}>
            <div className="border-r border-slate-300">
              <div
                className="font-semibold px-3 py-1 border-b border-slate-300"
                style={{ backgroundColor: `${settings.brandColor}16` }}
              >
                Invoice Amount in Words
              </div>
              <div className="p-3 font-medium flex items-center justify-center text-center min-h-[64px]">
                {amountToWords(invoice.grandTotal, biz.currency)}
              </div>
            </div>
            <div>
              <div
                className="font-semibold px-3 py-1 border-b border-slate-300 text-center"
                style={{ backgroundColor: `${settings.brandColor}16` }}
              >
                Amounts
              </div>
              <div className="p-2.5 space-y-1 text-right font-mono-num">
                <div>Sub Total: {formatCurrency(biz.currency, invoice.subtotal)}</div>
                {invoice.discount > 0 && <div>Discount: -{formatCurrency(biz.currency, invoice.discount)}</div>}
                {chargesAdj !== 0 && <div>Charges: {formatCurrency(biz.currency, chargesAdj)}</div>}
                <div className="font-bold border-t border-slate-200 pt-1">
                  Total: {formatCurrency(biz.currency, invoice.grandTotal)}
                </div>
                <div>Received: {formatCurrency(biz.currency, paidAmount)} · Bal: {formatCurrency(biz.currency, balanceDue)}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 border border-slate-300 mt-3" style={{ fontSize: smallFs }}>
            <div className="col-span-2 p-2.5 border-r border-slate-300 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold">Terms &amp; Conditions</div>
                <p className="text-slate-600 mt-0.5">{invoice.paymentTerms || 'Thank you for your business with us!'}</p>
                {settings.showBankDetails && selectedBank && (
                  <p className="text-slate-700 mt-1"><strong>Bank:</strong> {selectedBank.name}</p>
                )}
              </div>
              {renderEInvoiceQrFooter()}
            </div>
            {settings.showSignature && (
              <div className="p-2.5 text-right flex flex-col justify-end">
                {biz.signatureUrl && (
                  <img src={biz.signatureUrl} alt="Signature" className="h-10 object-contain ml-auto mb-1" />
                )}
                <div className="italic text-slate-600">For {headerBrandName}:</div>
                <div className="font-bold">Authorized Signatory</div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 2. PRO INVOICE & 3. MODERN GRID THEMES
    // -----------------------------------------------------------------------
    if (theme === 'Pro Invoice' || theme === 'Modern Grid') {
      const isModernGrid = theme === 'Modern Grid';
      return (
        <div
          className="bg-white text-slate-950 p-6 sm:p-8"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="border border-slate-800 relative">
            {/* Top 3-col header */}
            <div className="grid grid-cols-12 border-b border-slate-800">
              <div className="col-span-6 p-3 flex items-center gap-3 border-r border-slate-800">
                <BrandLogoBox sizeClass="w-12 h-12" />
                <div className="min-w-0">
                  <div className="font-bold uppercase text-slate-950">{headerBrandName}</div>
                  {headerAddress && <div className="text-[10px] text-slate-700">{headerAddress}</div>}
                  {headerPhone && <div className="text-[10px] text-slate-700">Phone: {headerPhone}</div>}
                  {biz.gstNumber && <div className="text-[10px] text-slate-700">GST/Tax: {biz.gstNumber}</div>}
                </div>
              </div>
              <div className="col-span-3 p-2.5 border-r border-slate-800 text-center flex flex-col justify-center">
                <div className="text-[10px] font-bold uppercase text-slate-500">{docNoLabel}</div>
                <div className="font-bold font-mono-num text-sm mt-0.5">{invoice.invNo}</div>
                {invoice.manualInvNo && (
                  <div className="text-[10px] font-mono-num text-slate-600 mt-0.5">
                    MBN: <strong>{invoice.manualInvNo}</strong>
                  </div>
                )}
              </div>
              <div className="col-span-3 p-2.5 text-center flex flex-col justify-center">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  {isModernGrid ? 'DATE' : `${resolvedTitle} DATE`}
                </div>
                <div className="font-bold font-mono-num text-xs mt-0.5">{invoice.date}</div>
                {copyBadge && <div className="text-[9px] uppercase font-bold mt-0.5 text-indigo-600">{copyBadge}</div>}
              </div>
            </div>

            {/* Bill To / Deliver To */}
            <div className={`grid ${isModernGrid ? 'grid-cols-1' : 'grid-cols-2 divide-x divide-slate-800'} border-b border-slate-800`} style={{ fontSize: smallFs }}>
              <div className="p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-600">
                  {partyLabel}:
                </div>
                <div className="font-bold uppercase text-slate-950">{billToName}</div>
                {customerPhone && <div className="text-[10px]">Ph: {customerPhone}</div>}
                {customerAddr && <div className="text-[10px]">{customerAddr}</div>}
              </div>
              {!isModernGrid && (
                <div className="p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-600">DELIVER TO / PAYMENT:</div>
                  <div className="text-[10px]">
                    {invoice.deliveryLocation || invoice.godown || 'Counter Delivery'}
                  </div>
                  <div className="text-[10px]">Payment: <strong>{paymentModeLabel}</strong></div>
                  {invoice.deliveryCompanyName && (
                    <div className="text-[10px]">
                      Courier: {invoice.deliveryCompanyName} {invoice.deliveryTrackingNo ? `(${invoice.deliveryTrackingNo})` : ''}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Tall Table with Subtle Center Watermark */}
            {renderTravelPrintBlock(invoice, smallFs)}
            <div className="relative min-h-[340px] border-b border-slate-800">
              {biz.logoUrl && (
                <img
                  src={biz.logoUrl}
                  alt=""
                  className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-56 h-56 object-contain opacity-[0.06]"
                />
              )}
              {renderTable(
                { backgroundColor: '#f8fafc', color: '#0f172a' },
                'border-b border-r border-slate-300'
              )}
            </div>

            {/* SUB TOTAL strip */}
            <div className="flex justify-between items-center px-3 py-1.5 border-b border-slate-800 font-bold text-xs bg-slate-50">
              <span>SUB TOTAL</span>
              <span className="font-mono-num">
                {totalQty} qty &nbsp;|&nbsp; {formatCurrency(biz.currency, invoice.subtotal)}
              </span>
            </div>

            {/* Bottom GST Summary + Grand Totals */}
            <div className="grid grid-cols-12 border-b border-slate-800" style={{ fontSize: smallFs }}>
              <div className="col-span-6 p-2.5 border-r border-slate-800">
                <div className="font-bold uppercase text-[10px] mb-1">
                  GST SUMMARY {isModernGrid ? '(Statutory Tax Breakdown)' : ''}
                </div>
                <table className="w-full border border-slate-300 text-[10px] font-mono-num">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-300">
                      <th className="p-1 text-left">Taxable</th>
                      <th className="p-1 text-right">Rate</th>
                      <th className="p-1 text-right">Tax Amt</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="p-1">{formatCurrency(biz.currency, Math.max(0, invoice.grandTotal - totalTaxAmt))}</td>
                      <td className="p-1 text-right">{invoice.invoiceTaxRate || biz.taxRate || 0}%</td>
                      <td className="p-1 text-right">{formatCurrency(biz.currency, totalTaxAmt)}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="mt-2 text-[10px] text-slate-600">
                  Payment Mode: <strong>{paymentModeLabel}</strong>
                </div>
              </div>
              <div className="col-span-6 p-2.5 space-y-1 font-mono-num">
                <div className="flex justify-between">
                  <span>Taxable Amount</span>
                  <span>{formatCurrency(biz.currency, Math.max(0, invoice.subtotal - invoice.discount))}</span>
                </div>
                <div className="flex justify-between">
                  <span>(+) Tax / GST</span>
                  <span>{formatCurrency(biz.currency, totalTaxAmt)}</span>
                </div>
                {chargesAdj !== 0 && (
                  <div className="flex justify-between">
                    <span>Charges &amp; Adj.</span>
                    <span>{formatCurrency(biz.currency, chargesAdj)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm border-t border-slate-800 pt-1">
                  <span>TOTAL AMOUNT</span>
                  <span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Received Amount</span>
                  <span>{formatCurrency(biz.currency, paidAmount)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Balance Amount</span>
                  <span>{formatCurrency(biz.currency, balanceDue)}</span>
                </div>
              </div>
            </div>

            {/* Amount in Words */}
            <div className="p-2.5 border-b border-slate-800 flex items-center justify-between gap-2" style={{ fontSize: smallFs }}>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-600">
                  AMOUNT CHARGEABLE (IN WORDS)
                </div>
                <div className="font-bold uppercase mt-0.5">
                  {amountToWords(invoice.grandTotal, biz.currency)}
                </div>
              </div>
              <span className="text-[10px] font-semibold">E. &amp; O.E.</span>
            </div>

            {/* Terms & Signature */}
            <div className="grid grid-cols-12 border-b border-slate-800" style={{ fontSize: smallFs }}>
              <div className="col-span-7 p-2.5 border-r border-slate-800 flex items-center justify-between">
                <div>
                  <div className="font-bold uppercase text-[10px]">TERMS &amp; CONDITIONS:</div>
                  <p className="text-[10px] text-slate-600 mt-0.5">
                    {invoice.paymentTerms || 'Goods once sold will not be taken back.'}
                  </p>
                  {settings.showBankDetails && selectedBank && (
                    <p className="text-[10px] mt-1"><strong>Bank:</strong> {selectedBank.name}</p>
                  )}
                </div>
                {renderEInvoiceQrFooter()}
              </div>
              <div className="col-span-5 p-2.5 text-right flex flex-col justify-between min-h-[72px]">
                <div className="text-[10px] font-bold uppercase">FOR, {headerBrandName}</div>
                {settings.showSignature && (
                  <div>
                    {biz.signatureUrl && (
                      <img src={biz.signatureUrl} alt="Signature" className="h-9 object-contain ml-auto my-0.5" />
                    )}
                    <div className="text-[10px] font-bold">AUTHORIZED SIGNATORY</div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer line */}
            <div className="flex items-center justify-between px-3 py-1.5 text-[9.5px] text-slate-600 bg-slate-50">
              <span>This is a computer generated invoice.</span>
              <span>{isModernGrid ? `PAGE 1/1 · Printed ${invoice.date}` : 'CONFIRMED & RECEIVED BY: ____________________'}</span>
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 4. AEROGRID THEME
    // -----------------------------------------------------------------------
    if (theme === 'AeroGrid') {
      return (
        <div
          className="bg-white text-slate-900 p-8 sm:p-10"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="flex items-start justify-between gap-4 mb-4">
            <div className="flex items-center gap-3">
              <BrandLogoBox sizeClass="w-16 h-16" />
              <div className="font-bold uppercase text-lg" style={{ color: settings.brandColor }}>
                {headerBrandName}
              </div>
            </div>
            <div className="text-right space-y-0.5" style={{ fontSize: smallFs }}>
              {headerAddress && <div>{headerAddress}</div>}
              {headerPhone && <div>Ph: {headerPhone}</div>}
              {biz.gstNumber && <div>Tax ID: {biz.gstNumber}</div>}
            </div>
          </div>

          <div className="text-center font-bold uppercase tracking-wide mb-3" style={{ fontSize: `${settings.fontSize + 4}px` }}>
            {resolvedTitle}
            {copyBadge && <span className="ml-2 text-xs text-slate-500">({copyBadge})</span>}
          </div>

          <div className="border border-slate-300 mb-3" style={{ fontSize: smallFs }}>
            <div
              className="grid grid-cols-2 px-3 py-1.5 text-white font-bold"
              style={{ backgroundColor: settings.brandColor }}
            >
              <div>{partyLabel}</div>
              <div className="text-right">Invoice Details</div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-slate-300 p-2.5">
              <div>
                <div className="font-bold uppercase">{billToName}</div>
                {customerPhone && <div>Ph: {customerPhone}</div>}
                {customerAddr && <div>{customerAddr}</div>}
              </div>
              <div className="text-right pl-3 font-mono-num">
                <div><strong>{docNoLabel}:</strong> {invoice.invNo}</div>
                {invoice.manualInvNo && (
                  <div><strong>MBN:</strong> {invoice.manualInvNo}</div>
                )}
                <div><strong>Date:</strong> {formatPreviewDate(invoice.date, invoice.time)}</div>
                <div><strong>Payment:</strong> {paymentModeLabel}</div>
              </div>
            </div>
          </div>

          {renderTable(
            { backgroundColor: settings.brandColor, color: '#ffffff' },
            'border border-slate-300'
          )}

          <div className="flex justify-between font-bold px-3 py-1.5 border border-t-0 border-slate-300 bg-slate-50 text-xs">
            <span>TOTAL</span>
            <span className="font-mono-num">{totalQty} qty &nbsp;|&nbsp; {formatCurrency(biz.currency, invoice.grandTotal)}</span>
          </div>

          <div className="grid grid-cols-12 gap-4 mt-4" style={{ fontSize: smallFs }}>
            <div className="col-span-7 space-y-2">
              <div className="border border-slate-300">
                <div
                  className="px-3 py-1 text-white font-bold uppercase text-[10px]"
                  style={{ backgroundColor: settings.brandColor }}
                >
                  TAX SUMMARY
                </div>
                <div className="p-2 flex justify-between font-mono-num text-[11px]">
                  <span>Taxable: {formatCurrency(biz.currency, Math.max(0, invoice.subtotal - invoice.discount))}</span>
                  <span>Tax: {formatCurrency(biz.currency, totalTaxAmt)}</span>
                </div>
              </div>
              <div className="p-2.5 rounded bg-slate-100 border border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-600">Total Amount in Words</div>
                <div className="font-bold mt-0.5">{amountToWords(invoice.grandTotal, biz.currency)}</div>
              </div>
            </div>
            <div className="col-span-5 space-y-1 font-mono-num border border-slate-300 p-3">
              <div className="flex justify-between">
                <span>Sub Total</span>
                <span>{formatCurrency(biz.currency, invoice.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>(+) Tax</span>
                <span>{formatCurrency(biz.currency, totalTaxAmt)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm border-t border-slate-300 pt-1">
                <span>TOTAL AMOUNT</span>
                <span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Received</span>
                <span>{formatCurrency(biz.currency, paidAmount)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Balance Amount</span>
                <span>{formatCurrency(biz.currency, balanceDue)}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 border border-slate-300">
            <div
              className="px-3 py-1 text-white font-bold text-[10px] uppercase"
              style={{ backgroundColor: settings.brandColor }}
            >
              Terms &amp; Conditions
            </div>
            <div className="p-2.5 flex items-center justify-between text-[11px]">
              <div>{invoice.paymentTerms || 'Thank you for your business!'}</div>
              {settings.showSignature && (
                <div className="text-right font-bold">
                  For {headerBrandName} · Authorized Signatory
                </div>
              )}
            </div>
          </div>

          <div
            className="mt-4 text-center text-white font-semibold py-1.5 text-[10px] uppercase tracking-wider"
            style={{ backgroundColor: settings.brandColor }}
          >
            This is a system generated document and does not require any signatures.
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 5. NOVA THEME (Bilingual English + Arabic Tally-Style Grid)
    // -----------------------------------------------------------------------
    if (theme === 'Nova Theme') {
      return (
        <div
          className="bg-white text-slate-950 p-6 sm:p-8"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="border-2 border-slate-900">
            {/* Top 3-column Business Header */}
            <div className="grid grid-cols-12 items-center border-b-2 border-slate-900 p-3">
              <div className="col-span-5 space-y-0.5" style={{ fontSize: smallFs }}>
                <div className="font-bold uppercase text-sm">{headerBrandName}</div>
                {headerAddress && <div className="text-[10px]">{headerAddress}</div>}
                {headerPhone && <div className="text-[10px]">Ph: {headerPhone}</div>}
                {biz.gstNumber && <div className="text-[10px]">VAT/GST: {biz.gstNumber}</div>}
              </div>
              <div className="col-span-2 flex justify-center">
                <BrandLogoBox sizeClass="w-14 h-14" />
              </div>
              <div className="col-span-5 text-right space-y-0.5" style={{ fontSize: smallFs }}>
                <div className="font-bold text-sm">{biz.bilingualName || headerBrandName}</div>
                {biz.arabicAddress && <div className="text-[10px]">{biz.arabicAddress}</div>}
                {biz.email && <div className="text-[10px]">{biz.email}</div>}
                {copyBadge && <div className="text-[9px] font-bold uppercase text-indigo-700">{copyBadge}</div>}
              </div>
            </div>

            <div
              className="text-center font-bold py-1.5 border-b border-slate-900 uppercase"
              style={{ backgroundColor: `${settings.brandColor}14`, color: settings.brandColor }}
            >
              {resolvedTitle} &nbsp;|&nbsp; فاتورة ضريبية
            </div>

            {/* Buyer / Dispatch Grid */}
            <div className="grid grid-cols-12 border-b border-slate-900" style={{ fontSize: smallFs }}>
              <div className="col-span-6 p-2.5 border-r border-slate-900">
                <div className="text-[10px] font-bold uppercase text-slate-600">
                  {partyLabel} / المشتري
                </div>
                <div className="font-bold uppercase mt-0.5">{billToName}</div>
                {customerPhone && <div className="text-[10px]">Ph: {customerPhone}</div>}
                {customerAddr && <div className="text-[10px]">{customerAddr}</div>}
              </div>
              <div className="col-span-6 grid grid-cols-2 text-[10px]">
                <div className="p-2 border-r border-b border-slate-900">
                  <div className="text-slate-500">{docNoLabel} / الرقم</div>
                  <div className="font-bold font-mono-num">{invoice.invNo}</div>
                  {invoice.manualInvNo && (
                    <div className="text-[9.5px] font-mono-num text-slate-700">
                      MBN: <strong>{invoice.manualInvNo}</strong>
                    </div>
                  )}
                </div>
                <div className="p-2 border-b border-slate-900">
                  <div className="text-slate-500">Dated / التاريخ</div>
                  <div className="font-bold font-mono-num">{invoice.date}</div>
                </div>
                <div className="p-2 border-r border-slate-900">
                  <div className="text-slate-500">Pay Mode / الدفع</div>
                  <div className="font-bold">{paymentModeLabel}</div>
                </div>
                <div className="p-2">
                  <div className="text-slate-500">Tracking / التوصيل</div>
                  <div className="font-bold">{invoice.deliveryTrackingNo || invoice.godown || 'Standard'}</div>
                </div>
              </div>
            </div>

            {renderTable(
              { backgroundColor: `${settings.brandColor}14`, color: '#0f172a' },
              'border-b border-r border-slate-400',
              false,
              true
            )}

            <div className="flex justify-between items-center px-3 py-1.5 border-b border-slate-900 font-bold text-xs bg-slate-50">
              <span>GRAND TOTAL / المجموع الكلي</span>
              <span className="font-mono-num">{formatCurrency(biz.currency, invoice.grandTotal)}</span>
            </div>

            <div className="grid grid-cols-12 border-b border-slate-900" style={{ fontSize: smallFs }}>
              <div className="col-span-7 p-2.5 border-r border-slate-900 space-y-1.5">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-600">
                    AMOUNT CHARGEABLE (IN WORDS)
                  </div>
                  <div className="font-bold">{amountToWords(invoice.grandTotal, biz.currency)}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-600">Terms &amp; Bank</div>
                  <div className="text-[10px] text-slate-600">{invoice.paymentTerms || 'Thank you!'}</div>
                  {settings.showBankDetails && selectedBank && (
                    <div className="text-[10px]">Bank: {selectedBank.name}</div>
                  )}
                </div>
              </div>
              <div className="col-span-5 p-2.5 space-y-1 font-mono-num text-[11px]">
                <div className="flex justify-between"><span>Sub Total:</span><span>{formatCurrency(biz.currency, invoice.subtotal)}</span></div>
                <div className="flex justify-between"><span>Tax / VAT:</span><span>{formatCurrency(biz.currency, totalTaxAmt)}</span></div>
                <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                  <span>Grand Total:</span><span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
                </div>
                <div className="flex justify-between"><span>Received:</span><span>{formatCurrency(biz.currency, paidAmount)}</span></div>
                <div className="flex justify-between"><span>Balance:</span><span>{formatCurrency(biz.currency, balanceDue)}</span></div>
              </div>
            </div>

            <div className="p-2.5 flex items-center justify-between text-[10px]">
              <span>THIS IS A COMPUTER GENERATED {resolvedTitle.toUpperCase()}.</span>
              <div className="flex items-center gap-3">
                {renderEInvoiceQrFooter()}
                {settings.showSignature && <span className="font-bold">Authorized Signatory</span>}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 6. TALLY THEME 2 (PREVIOUS LAYOUT) & CLASSIC BORDERED
    // -----------------------------------------------------------------------
    if (theme === 'Tally Theme 2 (previous layout)' || theme === 'Classic Bordered') {
      return (
        <div
          className="bg-white text-slate-950 p-6 sm:p-8"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="text-center font-bold uppercase mb-2 tracking-wide" style={{ fontSize: `${settings.fontSize + 3}px` }}>
            {resolvedTitle} {copyBadge ? `(${copyBadge})` : ''}
          </div>
          <div className="border-2 border-slate-900">
            <div className="grid grid-cols-12 border-b border-slate-900" style={{ fontSize: smallFs }}>
              <div className="col-span-6 border-r border-slate-900 divide-y divide-slate-900">
                <div className="p-2.5 flex items-start gap-2.5">
                  <BrandLogoBox sizeClass="w-11 h-11" />
                  <div>
                    <div className="font-bold uppercase">{headerBrandName}</div>
                    {headerAddress && <div className="text-[10px]">{headerAddress}</div>}
                    {headerPhone && <div className="text-[10px]">Ph: {headerPhone}</div>}
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-[10px] text-slate-500">Buyer ({partyLabel})</div>
                  <div className="font-bold uppercase">{billToName}</div>
                  {customerPhone && <div className="text-[10px]">Ph: {customerPhone}</div>}
                  {customerAddr && <div className="text-[10px]">{customerAddr}</div>}
                </div>
              </div>
              <div className="col-span-6 grid grid-cols-2 grid-rows-3 text-[10px] font-mono-num">
                <div className="p-2 border-r border-b border-slate-900">
                  <div className="text-slate-500">{docNoLabel}</div>
                  <div className="font-bold">{invoice.invNo}</div>
                  {invoice.manualInvNo && (
                    <div className="text-[9.5px] text-slate-700">
                      MBN: <strong>{invoice.manualInvNo}</strong>
                    </div>
                  )}
                </div>
                <div className="p-2 border-b border-slate-900">
                  <div className="text-slate-500">Dated</div>
                  <div className="font-bold">{invoice.date}</div>
                </div>
                <div className="p-2 border-r border-b border-slate-900">
                  <div className="text-slate-500">Mode/Terms of Payment</div>
                  <div className="font-bold">{paymentModeLabel}</div>
                </div>
                <div className="p-2 border-b border-slate-900">
                  <div className="text-slate-500">Dispatch / Courier</div>
                  <div className="font-bold">{invoice.deliveryCompanyName || invoice.godown || 'Counter'}</div>
                </div>
                <div className="p-2 border-r border-slate-900">
                  <div className="text-slate-500">Tracking / Ref</div>
                  <div className="font-bold">{invoice.deliveryTrackingNo || '—'}</div>
                </div>
                <div className="p-2">
                  <div className="text-slate-500">Due Date</div>
                  <div className="font-bold">{invoice.dueDate || 'On Receipt'}</div>
                </div>
              </div>
            </div>

            <div className="min-h-[320px] border-b border-slate-900">
              {renderTable(
                { backgroundColor: '#f1f5f9', color: '#0f172a' },
                'border-b border-r border-slate-400'
              )}
            </div>

            <div className="p-2.5 border-b border-slate-900 flex justify-between items-center font-mono-num text-xs">
              <div>
                <div className="text-[10px] text-slate-500">Amount Chargeable (in words)</div>
                <div className="font-bold">{amountToWords(invoice.grandTotal, biz.currency)}</div>
              </div>
              <div className="text-right space-y-0.5">
                <div>Sub Total: {formatCurrency(biz.currency, invoice.subtotal)}</div>
                <div className="font-bold text-sm">Total: {formatCurrency(biz.currency, invoice.grandTotal)}</div>
                <div>Paid: {formatCurrency(biz.currency, paidAmount)} · Bal: {formatCurrency(biz.currency, balanceDue)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 p-2.5 text-[10px]">
              <div className="flex items-center gap-3">
                {renderEInvoiceQrFooter()}
                <div>
                  <div className="font-bold underline">Declaration</div>
                  <p className="text-slate-600 mt-0.5">
                    {invoice.paymentTerms || 'We declare that this invoice shows the actual price of the goods described.'}
                  </p>
                </div>
              </div>
              {settings.showSignature && (
                <div className="text-right flex flex-col justify-end">
                  <div className="font-bold">for {headerBrandName}</div>
                  {biz.signatureUrl && (
                    <img src={biz.signatureUrl} alt="Signature" className="h-9 object-contain ml-auto my-0.5" />
                  )}
                  <div className="mt-3">Authorised Signatory</div>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 7. TALLY THEME
    // -----------------------------------------------------------------------
    if (theme === 'Tally Theme') {
      return (
        <div
          className="bg-white text-slate-900 p-8 sm:p-10"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="text-center font-bold mb-3" style={{ color: settings.brandColor, fontSize: `${settings.fontSize + 4}px` }}>
            {resolvedTitle} {copyBadge ? `(${copyBadge})` : ''}
          </div>
          <div className="border border-slate-300 p-3 flex items-center gap-3 mb-2">
            <BrandLogoBox sizeClass="w-14 h-14" />
            <div>
              <div className="font-bold text-base">{headerBrandName}</div>
              {headerAddress && <div className="text-[11px] text-slate-600">{headerAddress}</div>}
              <div className="text-[11px] text-slate-600">
                {headerPhone && <span>Phone: {headerPhone}</span>}
                {biz.gstNumber && <span className="ml-3">GST: {biz.gstNumber}</span>}
              </div>
            </div>
          </div>

          <div
            className="grid grid-cols-2 border border-slate-300 mb-2"
            style={{ backgroundColor: `${settings.brandColor}12`, fontSize: smallFs }}
          >
            <div className="p-2.5 border-r border-slate-300">
              <div className="font-bold text-slate-700">{partyLabel}</div>
              <div className="font-bold uppercase mt-0.5">{billToName}</div>
              {customerPhone && <div>Ph: {customerPhone}</div>}
            </div>
            <div className="p-2.5 text-right font-mono-num">
              <div className="font-bold text-slate-700">Invoice Details</div>
              <div>{docNoLabel}: <strong>{invoice.invNo}</strong></div>
              {invoice.manualInvNo && (
                <div>MBN: <strong>{invoice.manualInvNo}</strong></div>
              )}
              <div>Date: {formatPreviewDate(invoice.date, invoice.time)}</div>
            </div>
          </div>

          {renderTable(
            { backgroundColor: `${settings.brandColor}1c`, color: '#0f172a' },
            'border border-slate-300'
          )}

          <div className="flex justify-end border border-t-0 border-slate-300 px-3 py-1.5 font-mono-num text-xs">
            <div className="w-64 space-y-1">
              <div className="flex justify-between">
                <span>Non-taxable Amount:</span>
                <span>{formatCurrency(biz.currency, Math.max(0, invoice.subtotal - totalTaxAmt))}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Total:</span>
                <span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 border border-slate-300 mt-3 text-[11px]">
            <div className="p-2.5 border-r border-slate-300">
              <div className="font-bold text-slate-600">Invoice Amount in words</div>
              <div className="mt-1 font-medium">{amountToWords(invoice.grandTotal, biz.currency)}</div>
            </div>
            <div className="p-2.5 border-r border-slate-300">
              <div className="font-bold text-slate-600">Payment Type</div>
              <div className="mt-1 font-semibold">{paymentModeLabel}</div>
            </div>
            <div className="p-2.5 font-mono-num">
              <div className="flex justify-between">
                <span>Paid Amount:</span>
                <span>{formatCurrency(biz.currency, paidAmount)}</span>
              </div>
              <div className="flex justify-between font-bold mt-1">
                <span>Balance:</span>
                <span>{formatCurrency(biz.currency, balanceDue)}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 border border-slate-300 mt-3 text-[11px]">
            <div className="col-span-2 p-2.5 border-r border-slate-300 flex items-center justify-between">
              <div>
                <div className="font-bold">Terms &amp; Conditions</div>
                <p className="text-slate-600 mt-0.5">{invoice.paymentTerms || 'Thank you for your business with us!'}</p>
              </div>
              {renderEInvoiceQrFooter()}
            </div>
            {settings.showSignature && (
              <div className="p-2.5 text-right flex flex-col justify-end">
                {biz.signatureUrl && (
                  <img src={biz.signatureUrl} alt="Signature" className="h-10 object-contain ml-auto mb-1" />
                )}
                <div className="font-bold">Authorized Signatory</div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 8. SIMPLE THEME 2
    // -----------------------------------------------------------------------
    if (theme === 'Simple Theme 2') {
      return (
        <div
          className="bg-white text-slate-900 p-8 sm:p-10"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="flex items-start justify-between gap-4 pb-3 border-b-2" style={{ borderColor: settings.brandColor }}>
            <div>
              <div className="font-bold text-lg text-slate-900">{headerBrandName}</div>
              {headerAddress && <div className="text-[11px] text-slate-600">{headerAddress}</div>}
              <div className="text-[11px] text-slate-600">
                {headerPhone && <span>Ph: {headerPhone}</span>}
                {biz.email && <span className="ml-3">Email: {biz.email}</span>}
              </div>
            </div>
            <BrandLogoBox sizeClass="w-16 h-16" />
          </div>

          <div className="text-center font-bold my-3" style={{ color: settings.brandColor, fontSize: `${settings.fontSize + 4}px` }}>
            {resolvedTitle} {copyBadge ? `(${copyBadge})` : ''}
          </div>

          <div className="flex justify-between mb-3" style={{ fontSize: smallFs }}>
            <div>
              <div className="text-slate-500 font-semibold">{partyLabel}:</div>
              <div className="font-bold uppercase">{billToName}</div>
              {customerPhone && <div>Ph: {customerPhone}</div>}
            </div>
            <div className="text-right font-mono-num">
              <div><strong>{docNoLabel}:</strong> {invoice.invNo}</div>
              {invoice.manualInvNo && (
                <div><strong>MBN:</strong> {invoice.manualInvNo}</div>
              )}
              <div><strong>Date:</strong> {formatPreviewDate(invoice.date, invoice.time)}</div>
              <div><strong>Payment:</strong> {paymentModeLabel}</div>
            </div>
          </div>

          {renderTable(
            { backgroundColor: settings.brandColor, color: '#ffffff' },
            'border border-slate-200'
          )}

          <div className="flex justify-between items-start mt-4 gap-4" style={{ fontSize: smallFs }}>
            <div className="max-w-sm">
              <div className="font-bold text-slate-700">Invoice Amount in words:</div>
              <div className="text-slate-800 mt-0.5">{amountToWords(invoice.grandTotal, biz.currency)}</div>
              <div className="mt-3 text-slate-600">
                <strong>Terms:</strong> {invoice.paymentTerms || 'Thank you for your business!'}
              </div>
            </div>
            <div className="w-64 space-y-1 font-mono-num">
              <div className="flex justify-between">
                <span>Sub Total:</span>
                <span>{formatCurrency(biz.currency, invoice.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tax Amount:</span>
                <span>{formatCurrency(biz.currency, totalTaxAmt)}</span>
              </div>
              <div
                className="flex justify-between text-white font-bold px-2.5 py-1.5 rounded"
                style={{ backgroundColor: settings.brandColor }}
              >
                <span>Total:</span>
                <span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Paid:</span>
                <span>{formatCurrency(biz.currency, paidAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Balance:</span>
                <span>{formatCurrency(biz.currency, balanceDue)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-end justify-between mt-10 pt-4 border-t border-slate-200 text-xs">
            <div className="flex items-center gap-3">
              {renderEInvoiceQrFooter()}
              <div className="pt-4 border-t border-slate-400 w-40 text-center">Receiver&apos;s Signature</div>
            </div>
            {settings.showSignature && (
              <div className="text-right">
                {biz.signatureUrl && (
                  <img src={biz.signatureUrl} alt="Signature" className="h-10 object-contain ml-auto mb-1" />
                )}
                <div className="font-bold">For {headerBrandName}</div>
                <div className="text-slate-600">Authorized Signatory</div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 9. ELEGANT THEME
    // -----------------------------------------------------------------------
    if (theme === 'Elegant Theme') {
      return (
        <div
          className="bg-white text-slate-900 p-8 sm:p-10"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="flex items-center gap-4 pb-3 border-b-2" style={{ borderColor: settings.brandColor }}>
            <BrandLogoBox sizeClass="w-16 h-16" />
            <div>
              <div className="font-bold text-lg" style={{ color: settings.brandColor }}>
                {headerBrandName}
              </div>
              <div className="text-[11px] text-slate-600">
                {[headerAddress, headerPhone ? `Ph: ${headerPhone}` : '', biz.gstNumber ? `GST: ${biz.gstNumber}` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
          </div>

          <div className="flex justify-between items-start my-4" style={{ fontSize: smallFs }}>
            <div>
              <div className="text-slate-500 font-semibold">{partyLabel}:</div>
              <div className="font-bold uppercase text-sm">{billToName}</div>
              {customerPhone && <div>Ph: {customerPhone}</div>}
              {customerAddr && <div>{customerAddr}</div>}
            </div>
            <div className="text-right font-mono-num space-y-0.5">
              <div><strong>Document Number:</strong> {invoice.invNo}</div>
              {invoice.manualInvNo && (
                <div><strong>MBN:</strong> {invoice.manualInvNo}</div>
              )}
              <div><strong>Date:</strong> {invoice.date}</div>
              {invoice.time && <div><strong>Time:</strong> {invoice.time}</div>}
              <div><strong>Payment:</strong> {paymentModeLabel}</div>
            </div>
          </div>

          <div className="text-center font-bold underline underline-offset-4 mb-3 uppercase" style={{ fontSize: `${settings.fontSize + 3}px` }}>
            {resolvedTitle} {copyBadge ? `(${copyBadge})` : ''}
          </div>

          <table className="w-full border-collapse border-y-2 border-slate-900" style={{ fontSize: tableFs }}>
            <thead>
              <tr className="border-b-2 border-slate-900 bg-slate-50">
                {cols.map((c) => (
                  <th
                    key={c.key}
                    className={`py-2 px-2 font-bold uppercase ${
                      c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invoice.lines.map((line, idx) => (
                <tr key={idx}>
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      className={`py-1.5 px-2 font-mono-num ${
                        c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {renderCellValue(c.key, line, idx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-end mt-3 pt-2 border-t-2" style={{ borderColor: settings.brandColor }}>
            <div className="w-64 space-y-1 font-mono-num" style={{ fontSize: smallFs }}>
              <div className="flex justify-between"><span>Sub Total:</span><span>{formatCurrency(biz.currency, invoice.subtotal)}</span></div>
              {invoice.discount > 0 && <div className="flex justify-between"><span>Discount:</span><span>-{formatCurrency(biz.currency, invoice.discount)}</span></div>}
              <div className="flex justify-between font-bold text-sm border-t border-slate-300 pt-1">
                <span>Net Amount:</span><span>{formatCurrency(biz.currency, invoice.grandTotal)}</span>
              </div>
              <div className="flex justify-between"><span>Received:</span><span>{formatCurrency(biz.currency, paidAmount)}</span></div>
              <div className="flex justify-between"><span>Balance:</span><span>{formatCurrency(biz.currency, balanceDue)}</span></div>
            </div>
          </div>

          <div className="flex items-end justify-between mt-8 text-xs">
            <div className="flex items-center gap-3">
              {renderEInvoiceQrFooter()}
              <div>
                <div className="font-bold">Terms &amp; Conditions</div>
                <div className="text-slate-600">{invoice.paymentTerms || 'Thank you for your business!'}</div>
              </div>
            </div>
            {settings.showSignature && (
              <div className="text-right">
                <div className="italic text-slate-600">Thanks &amp; Best Regards, {headerBrandName}</div>
                {biz.signatureUrl && (
                  <img src={biz.signatureUrl} alt="Signature" className="h-10 object-contain ml-auto my-1" />
                )}
                <div className="font-bold mt-2">Authorized Signatory</div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 10. SIMPLE THEME & MINIMALIST CLEAN
    // -----------------------------------------------------------------------
    if (theme === 'Simple Theme' || theme === 'Minimalist Clean') {
      return (
        <div
          className="bg-white text-slate-900 p-8 sm:p-10"
          style={{ fontSize: `${settings.fontSize}px` }}
        >
          <div className="flex items-start justify-between pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <BrandLogoBox sizeClass="w-12 h-12" />
              <div>
                <div className="font-bold text-base">{headerBrandName}</div>
                <div className="text-[11px] text-slate-500">
                  {headerAddress} {headerPhone ? `· ${headerPhone}` : ''}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="font-bold uppercase tracking-wider text-sm" style={{ color: settings.brandColor }}>
                {resolvedTitle}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-num">#{invoice.invNo}</div>
              {invoice.manualInvNo && (
                <div className="text-[10.5px] text-slate-600 font-mono-num">
                  MBN: {invoice.manualInvNo}
                </div>
              )}
              {copyBadge && <div className="text-[10px] font-bold uppercase text-slate-500">{copyBadge}</div>}
            </div>
          </div>

          <div className="flex justify-between py-4" style={{ fontSize: smallFs }}>
            <div>
              <div className="text-slate-400 uppercase text-[10px] font-bold">{partyLabel}</div>
              <div className="font-bold">{billToName}</div>
              {customerPhone && <div className="text-slate-600">{customerPhone}</div>}
            </div>
            <div className="text-right font-mono-num">
              <div className="text-slate-400 uppercase text-[10px] font-bold">Date &amp; Payment</div>
              <div>{formatPreviewDate(invoice.date, invoice.time)}</div>
              <div className="text-slate-600">{paymentModeLabel}</div>
            </div>
          </div>

          <table className="w-full border-collapse" style={{ fontSize: tableFs }}>
            <thead>
              <tr className="border-y border-slate-300 text-slate-600">
                {cols.map((c) => (
                  <th
                    key={c.key}
                    className={`py-2 px-1.5 font-semibold ${
                      c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.lines.map((line, idx) => (
                <tr key={idx}>
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      className={`py-2 px-1.5 font-mono-num ${
                        c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {renderCellValue(c.key, line, idx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-end mt-4 pt-3 border-t border-slate-200">
            <div className="w-60 space-y-1 font-mono-num" style={{ fontSize: smallFs }}>
              <div className="flex justify-between"><span>Sub Total:</span><span>{formatCurrency(biz.currency, invoice.subtotal)}</span></div>
              <div className="flex justify-between font-bold text-sm"><span>Total:</span><span>{formatCurrency(biz.currency, invoice.grandTotal)}</span></div>
              <div className="flex justify-between"><span>Paid:</span><span>{formatCurrency(biz.currency, paidAmount)}</span></div>
              <div className="flex justify-between"><span>Balance:</span><span>{formatCurrency(biz.currency, balanceDue)}</span></div>
            </div>
          </div>

          <div className="flex items-end justify-between mt-8 text-xs text-slate-500">
            <div className="flex items-center gap-3">
              {renderEInvoiceQrFooter()}
              <span>{invoice.paymentTerms || 'Thank you for your business.'}</span>
            </div>
            {settings.showSignature && <span className="font-semibold text-slate-800">Authorized Signatory</span>}
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // 11. CHROMATIC THEMES & 12. REGULAR A4 (Default)
    // -----------------------------------------------------------------------
    const isChromatic = theme === 'Chromatic Themes';
    return (
      <div
        className="bg-white text-slate-900 p-8 sm:p-10"
        style={{ fontSize: `${Math.max(10, Math.min(18, settings.fontSize))}px` }}
      >
        <div className="relative text-center mb-4">
          <h2
            className="font-bold tracking-tight"
            style={{
              color: settings.brandColor,
              fontSize: `${settings.fontSize + 5}px`,
            }}
          >
            {resolvedTitle}
          </h2>
          {copyBadge && (
            <span className="absolute right-0 top-0 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 border border-slate-300 rounded text-slate-600">
              {copyBadge}
            </span>
          )}
        </div>

        {biz.bannerUrl && (
          <div className="mb-3 rounded-lg overflow-hidden border border-slate-200 max-h-24 flex items-center justify-center bg-white">
            <img src={biz.bannerUrl} alt={headerBrandName} className="w-full max-h-24 object-contain" />
          </div>
        )}

        <div
          className={`flex items-start gap-4 mb-4 ${isChromatic ? 'p-3.5 rounded-xl border border-slate-200' : ''}`}
          style={isChromatic ? { backgroundColor: `${settings.brandColor}14` } : undefined}
        >
          <BrandLogoBox sizeClass="w-16 h-16" />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <div
                className="font-bold"
                style={{
                  fontSize: `${settings.fontSize + 4}px`,
                  color: isChromatic ? settings.brandColor : '#0f172a',
                }}
              >
                {headerBrandName}
              </div>
              {biz.bilingualName && (
                <div className="font-semibold text-slate-600 text-xs">{biz.bilingualName}</div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-4 text-slate-700 mt-0.5" style={{ fontSize: smallFs }}>
              <div>
                {headerAddress && <div>Address: {headerAddress}</div>}
                {biz.arabicAddress && <div className="text-slate-600">{biz.arabicAddress}</div>}
                <div>Country: {biz.country || 'Pakistan'}</div>
              </div>
              <div>
                {headerPhone && <div>Phone: {headerPhone}</div>}
                {biz.gstNumber && <div>GST: {biz.gstNumber}</div>}
                {biz.email && <div>Email: {biz.email}</div>}
              </div>
            </div>
          </div>
        </div>

        <div
          className={`grid grid-cols-2 divide-x border border-slate-300 mb-3 ${
            isChromatic ? 'rounded-xl overflow-hidden' : ''
          }`}
          style={{ fontSize: smallFs }}
        >
          <div className="p-2.5 space-y-0.5">
            <div className="text-slate-600">{partyLabel}:</div>
            <div className="font-bold text-slate-900 uppercase">{billToName}</div>
            {customerPhone && <div className="text-slate-600 font-mono-num">Phone: {customerPhone}</div>}
            {customerAddr && <div className="text-slate-600">{customerAddr}</div>}
          </div>

          <div className="p-2.5 space-y-0.5">
            <div className="font-bold text-slate-900 font-mono-num">
              {docNoLabel}: {invoice.invNo}
            </div>
            {invoice.manualInvNo && (
              <div className="text-slate-800 font-mono-num font-semibold">
                MBN: {invoice.manualInvNo}
              </div>
            )}
            <div className="text-slate-700 font-mono-num">
              Date: {formatPreviewDate(invoice.date, invoice.time)}
            </div>
            {invoice.dueDate && (
              <div className="text-slate-600 font-mono-num">
                Due Date: {formatPreviewDate(invoice.dueDate)}
              </div>
            )}
            {invoice.deliveryCompanyName && (
              <div className="text-slate-600">
                Courier: {invoice.deliveryCompanyName}
                {invoice.deliveryTrackingNo ? ` (#${invoice.deliveryTrackingNo})` : ''}
              </div>
            )}
            {invoice.godown && <div className="text-slate-500">Location: {invoice.godown}</div>}
          </div>
        </div>

        {renderTravelPrintBlock(invoice, smallFs)}

        {renderTable(
          isChromatic
            ? { backgroundColor: settings.brandColor, color: '#ffffff' }
            : { backgroundColor: `${settings.brandColor}18`, color: '#0f172a' },
          'border border-slate-300',
          isChromatic
        )}

        <div
          className="flex justify-end mt-2 border-b border-slate-200 pb-4"
          style={{ fontSize: smallFs }}
        >
          <div className="w-64 space-y-1">
            {invoice.discount > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Discount:</span>
                <span className="font-mono-num">-{formatCurrency(biz.currency, invoice.discount)}</span>
              </div>
            )}
            {chargesAdj !== 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Charges &amp; Adj.:</span>
                <span className="font-mono-num">{formatCurrency(biz.currency, chargesAdj)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-700">
              <span>Total:</span>
              <span className="font-mono-num">{formatCurrency(biz.currency, invoice.subtotal)}</span>
            </div>
            <div
              className={`flex justify-between font-bold ${isChromatic ? 'px-2 py-1 rounded text-white' : 'text-slate-900'}`}
              style={isChromatic ? { backgroundColor: settings.brandColor } : undefined}
            >
              <span>Net Amount:</span>
              <span className="font-mono-num">{formatCurrency(biz.currency, invoice.grandTotal)}</span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>Received Amount:</span>
              <span className="font-mono-num">{formatCurrency(biz.currency, paidAmount)}</span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>Balance Amount:</span>
              <span className="font-mono-num">{formatCurrency(biz.currency, balanceDue)}</span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>Payment Mode:</span>
              <span className="font-medium">{paymentModeLabel}</span>
            </div>
          </div>
        </div>

        <div className="flex items-end justify-between gap-4 pt-6" style={{ fontSize: smallFs }}>
          <div className="flex items-end gap-3">
            {renderEInvoiceQrFooter()}
            <div className="space-y-1 max-w-xs">
              <div className="font-bold text-slate-900">Terms &amp; Conditions</div>
              <p className="text-slate-600">
                {invoice.paymentTerms || 'Thank you for your business with us!'}
              </p>
              {invoice.notes && <p className="text-slate-500">Note: {invoice.notes}</p>}
              {settings.showBankDetails && selectedBank && (
                <div className="pt-1 text-slate-700">
                  <strong>Bank:</strong> {selectedBank.name}
                </div>
              )}
            </div>
          </div>

          {settings.showSignature && (
            <div className="text-right">
              <div className="italic text-slate-500">For {headerBrandName}:</div>
              {biz.signatureUrl && (
                <img
                  src={biz.signatureUrl}
                  alt="Company Signature"
                  className="h-12 object-contain ml-auto my-1"
                />
              )}
              <div className={`font-semibold text-slate-800 ${biz.signatureUrl ? 'mt-1' : 'mt-4'}`}>
                Authorized Signatory
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <style>{`
        @media print {
          @page {
            size: ${printPageSizeCss};
            margin: ${printPageMarginCss} !important;
          }
          ${
            isThermalEffective
              ? `
          html, body {
            width: ${thermalWidthMm}mm !important;
            height: auto !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          .thermal-receipt-sheet,
          .thermal-receipt-sheet * {
            color: #000000 !important;
            border-color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .thermal-receipt-sheet .thermal-inverted-row,
          .thermal-receipt-sheet .thermal-inverted-row * {
            background-color: #000000 !important;
            color: #ffffff !important;
          }
          .thermal-receipt-sheet img {
            filter: contrast(1.25);
          }
          `
              : ''
          }
        }
      `}</style>
      <div className="no-print fixed inset-0 z-50 bg-[#e8ecf4] flex overflow-hidden">
        {(leftSidebarOpen || rightSidebarOpen) && (
          <div
            onClick={() => {
              setLeftSidebarOpen(false);
              setRightSidebarOpen(false);
            }}
            className="lg:hidden fixed inset-0 bg-slate-900/40 z-30"
          />
        )}

        {/* LEFT SIDEBAR: THEME SELECTOR */}
        {leftSidebarOpen && (
        <aside className="fixed inset-y-0 left-0 z-40 w-64 max-w-[82vw] lg:static lg:z-auto shadow-2xl lg:shadow-none bg-white border-r border-slate-200 flex flex-col shrink-0">
          <div className="p-3 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={themeQuery}
                onChange={(e) => setThemeQuery(e.target.value)}
                placeholder="Search themes..."
                className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setPlatinumOpen(true)}
                title="Custom Themes"
                className="w-7 h-7 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLeftSidebarOpen(false)}
                title="Hide Themes Sidebar"
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
            <h2 className="text-base font-bold px-1" style={{ color: settings.brandColor }}>
              Preview
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
            <div className="text-[11px] font-semibold text-slate-500 px-1">Select Theme</div>

            {settings.printerMode === 'thermal' ? (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setThermalOpen((v) => !v)}
                  className="w-full px-3.5 py-2.5 bg-white flex items-center justify-between font-bold text-slate-900 cursor-pointer"
                >
                  <span>Thermal Receipts</span>
                  {thermalOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {thermalOpen && (
                  <div className="border-t border-slate-100 divide-y divide-slate-50">
                    {filteredThermalThemes.map((t) => {
                      const active = settings.theme === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, theme: t }))}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between transition-colors cursor-pointer ${
                            active
                              ? 'bg-indigo-50/70 text-indigo-600 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate">{t}</span>
                          {active && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setDynamicOpen((v) => !v)}
                    className="w-full px-3.5 py-2.5 bg-white flex items-center justify-between font-bold text-slate-900 cursor-pointer"
                  >
                    <span>Dynamic Themes</span>
                    {dynamicOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </button>

                  {dynamicOpen && (
                    <div className="border-t border-slate-100 divide-y divide-slate-50">
                      {filteredDynamicThemes.map((t) => {
                        const active = settings.theme === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSettings((s) => ({ ...s, theme: t }))}
                            className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between transition-colors cursor-pointer ${
                              active
                                ? 'bg-indigo-50/70 text-indigo-600 font-semibold'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate">{t}</span>
                            {active && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setPlatinumOpen((v) => !v)}
                    className="w-full px-3.5 py-2.5 bg-white flex items-center justify-between font-bold text-slate-900 cursor-pointer"
                  >
                    <span>Platinum Custom</span>
                    {platinumOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </button>

                  {platinumOpen && (
                    <div className="border-t border-slate-100 divide-y divide-slate-50">
                      {filteredPlatinumThemes.map((t) => {
                        const active = settings.theme === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSettings((s) => ({ ...s, theme: t }))}
                            className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between transition-colors cursor-pointer ${
                              active
                                ? 'bg-indigo-50/70 text-indigo-600 font-semibold'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate">{t}</span>
                            {active && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </aside>
        )}

        {/* CENTER WORKSPACE: TOP ACTION BAR + SHEET PREVIEW + ZOOM */}
        <div className="flex-1 relative flex flex-col min-w-0 overflow-hidden">
          <div className="bg-white border-b border-slate-200 px-2.5 sm:px-4 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-slate-900 truncate">
                {resolvedTitle} #{invoice.invNo}
              </span>
              <span className="text-xs text-slate-500 font-mono-num shrink-0">
                · {formatCurrency(biz.currency, invoice.grandTotal)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={openWhatsAppModal}
                className="px-2.5 sm:px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span className="sm:hidden">WhatsApp</span>
                <span className="hidden sm:inline">
                  {waBackend?.status === 'connected'
                    ? 'Send PDF on WhatsApp'
                    : 'WhatsApp PDF (Connect / Send)'}
                </span>
              </button>

              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleDownloadPdf}
                className="px-2.5 sm:px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 disabled:opacity-60 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span className="sm:hidden">PDF</span>
                <span className="hidden sm:inline">Download PDF</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="px-2.5 sm:px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>

              <button
                type="button"
                onClick={handleEmailShare}
                title="Send via Email"
                className="px-2 sm:px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Email</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                title="Close Preview"
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>

          <div
            ref={previewWrapRef}
            className="flex-1 relative overflow-auto py-4 sm:py-8 px-3 sm:px-6"
          >
            {statusNotice && (
              <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg shadow-lg">
                {statusNotice}
              </div>
            )}

            <div
              className="mx-auto relative"
              style={{
                width: `${Math.round(sheetWidthPx * effectiveScale)}px`,
                height: `${Math.round(sheetNaturalHeight * effectiveScale)}px`,
              }}
            >
              <div
                ref={previewSheetMeasureRef}
                className="origin-top-left transition-transform duration-150"
                style={{
                  width: `${sheetWidthPx}px`,
                  transform: `scale(${effectiveScale})`,
                }}
              >
                <div
                  className="bg-white shadow-xl border border-slate-200/80"
                  style={sheetDimensionsStyle}
                >
                  {renderInvoiceSheet(settings.printOriginalDuplicate ? 'Original' : undefined)}
                  {isThermalEffective && (
                    <div className="no-print px-3 pb-2 pt-1 text-center">
                      <div className="border-t border-dashed border-slate-400 pt-1 text-[9px] text-slate-400 tracking-wide">
                        paper cut here ({thermalWidthMm}mm × ~{thermalPageHeightMm}mm)
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* LEFT COLLAPSED ARROW TAB */}
          {!leftSidebarOpen && (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setRightSidebarOpen(false);
                }
                setLeftSidebarOpen(true);
              }}
              title="Open Themes Sidebar"
              className="absolute left-0 top-1/2 -translate-y-1/2 z-20 bg-white/95 hover:bg-indigo-50 text-slate-800 border border-l-0 border-slate-300 rounded-r-xl shadow-md px-1 py-2.5 flex flex-col items-center gap-1 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4 text-indigo-600" />
              <span className="text-[9px] font-bold uppercase tracking-wider [writing-mode:vertical-rl] rotate-180">
                Themes
              </span>
            </button>
          )}

          {/* RIGHT COLLAPSED ARROW TAB */}
          {!rightSidebarOpen && (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setLeftSidebarOpen(false);
                }
                setRightSidebarOpen(true);
              }}
              title="Open Page Setup Sidebar"
              className="absolute right-0 top-1/2 -translate-y-1/2 z-20 bg-white/95 hover:bg-indigo-50 text-slate-800 border border-r-0 border-slate-300 rounded-l-xl shadow-md px-1 py-2.5 flex flex-col items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-indigo-600" />
              <span className="text-[9px] font-bold uppercase tracking-wider [writing-mode:vertical-rl]">
                Setup
              </span>
            </button>
          )}

          {/* FLOATING ZOOM CONTROLS */}
          <div className="fixed bottom-3 right-3 sm:right-5 flex flex-col items-center gap-1.5 z-20 lg:static lg:hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(160, z + 15))}
              className="w-8 h-8 bg-white/95 border border-slate-200 rounded-lg shadow-sm flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Zoom In"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(60, z - 15))}
              className="w-8 h-8 bg-white/95 border border-slate-200 rounded-lg shadow-sm flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Zoom Out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            className={`hidden lg:flex fixed bottom-4 ${
              rightSidebarOpen ? 'right-[336px]' : 'right-4'
            } flex-col items-center gap-2 z-20`}
          >
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(140, z + 10))}
              className="w-8 h-8 bg-white border border-slate-200 rounded-lg shadow-sm flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <div className="bg-white border border-slate-200 rounded-full py-2 px-1.5 shadow-sm flex items-center justify-center h-28">
              <input
                type="range"
                min={60}
                max={140}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                className="h-24 accent-indigo-600 cursor-pointer"
              />
            </div>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(60, z - 10))}
              className="w-8 h-8 bg-white border border-slate-200 rounded-lg shadow-sm flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-semibold text-slate-500">1 of 1</span>
          </div>
        </div>

        {/* RIGHT SIDEBAR: PAGE SETUP */}
        {rightSidebarOpen && (
        <aside className="fixed inset-y-0 right-0 z-40 w-72 sm:w-80 max-w-[85vw] lg:static lg:z-auto shadow-2xl lg:shadow-none bg-white border-l border-slate-200 flex flex-col shrink-0">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Settings className="w-4 h-4 text-slate-600" />
              <span>Page Setup</span>
            </div>
            <button
              type="button"
              onClick={() => setRightSidebarOpen(false)}
              title="Hide Page Setup Sidebar"
              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
            <div className="grid grid-cols-2 border-b border-slate-200">
              <button
                type="button"
                onClick={() => switchPrinterMode('regular')}
                className={`py-2 text-[11px] font-bold uppercase tracking-wide text-center border-b-2 transition-colors cursor-pointer ${
                  settings.printerMode === 'regular'
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                REGULAR<br />PRINTER
              </button>
              <button
                type="button"
                onClick={() => switchPrinterMode('thermal')}
                className={`py-2 text-[11px] font-bold uppercase tracking-wide text-center border-b-2 transition-colors cursor-pointer ${
                  settings.printerMode === 'thermal'
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                THERMAL<br />PRINTER
              </button>
            </div>

            {settings.printerMode === 'regular' ? (
              <>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1.5">Paper Size</label>
                  <select
                    value={settings.paperSize}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        paperSize: e.target.value as 'A4' | 'A5' | 'Letter',
                      }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="A4">A4 (210 × 297 mm)</option>
                    <option value="A5">A5 (148 × 210 mm)</option>
                    <option value="Letter">Letter (216 × 279 mm)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-800 mb-1.5">Orientation</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, orientation: 'portrait' }))}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer ${
                        settings.orientation === 'portrait'
                          ? 'border-indigo-600 bg-indigo-50/40 text-indigo-700 font-semibold'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className="w-4 h-5 rounded-xs bg-indigo-600 inline-block" />
                      <span>Portrait</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, orientation: 'landscape' }))}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer ${
                        settings.orientation === 'landscape'
                          ? 'border-indigo-600 bg-indigo-50/40 text-indigo-700 font-semibold'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className="w-6 h-4 rounded-xs bg-slate-300 inline-block" />
                      <span>Landscape</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label className="block font-semibold text-slate-800 mb-1.5">
                  Thermal Roll Width
                </label>
                <select
                  value={settings.thermalWidth}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      thermalWidth: e.target.value as '80mm' | '58mm',
                    }))
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="80mm">80mm Thermal Receipt</option>
                  <option value="58mm">58mm Mini Thermal</option>
                </select>
              </div>
            )}

            <div className="flex items-center gap-3">
              <input
                type="range"
                min={10}
                max={18}
                value={settings.fontSize}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, fontSize: Number(e.target.value) }))
                }
                className="flex-1 accent-indigo-600 cursor-pointer"
              />
              <span className="font-mono-num font-bold text-indigo-600 w-10 text-right">
                {settings.fontSize}px
              </span>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Brand Color</label>
              <div className="flex items-center gap-2.5 px-3 py-2 border border-slate-200 rounded-lg bg-white">
                <input
                  type="color"
                  value={settings.brandColor}
                  onChange={(e) => setSettings((s) => ({ ...s, brandColor: e.target.value }))}
                  className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                />
                <input
                  type="text"
                  value={settings.brandColor}
                  onChange={(e) => setSettings((s) => ({ ...s, brandColor: e.target.value }))}
                  className="flex-1 text-xs font-mono-num text-slate-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
              <span className="font-semibold text-slate-800">Print Original/Duplicate</span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.printOriginalDuplicate}
                onClick={() =>
                  setSettings((s) => ({
                    ...s,
                    printOriginalDuplicate: !s.printOriginalDuplicate,
                  }))
                }
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                  settings.printOriginalDuplicate ? 'bg-indigo-600' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    settings.printOriginalDuplicate ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setColumnsOpen((v) => !v)}
                className="w-full flex items-center justify-between font-bold text-slate-900 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-slate-600" />
                  <span>Columns</span>
                </span>
                {columnsOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {columnsOpen && (
                <div className="mt-3 space-y-2.5 pl-1">
                  {COLUMN_TOGGLE_LABELS.map((col) => {
                    const checked = Boolean(settings.columns[col.key]);
                    return (
                      <div key={col.key} className="flex items-center justify-between">
                        <span className="text-slate-700 font-medium">{col.label}</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          onClick={() =>
                            setSettings((s) => ({
                              ...s,
                              columns: { ...s.columns, [col.key]: !s.columns[col.key] },
                            }))
                          }
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                            checked ? 'bg-indigo-600' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              checked ? 'translate-x-4.5' : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setBankOpen((v) => !v)}
                className="w-full flex items-center justify-between font-bold text-slate-900 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-slate-600" />
                  <span>Bank &amp; Payment</span>
                </span>
                {bankOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {bankOpen && (
                <div className="mt-3 space-y-3 pl-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-700 font-medium">Show Bank Details</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.showBankDetails}
                      onClick={() =>
                        setSettings((s) => ({ ...s, showBankDetails: !s.showBankDetails }))
                      }
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                        settings.showBankDetails ? 'bg-indigo-600' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          settings.showBankDetails ? 'translate-x-4.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {settings.showBankDetails && biz.banks.length > 0 && (
                    <select
                      value={settings.selectedBankId || biz.banks[0]?.id || ''}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, selectedBankId: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      {biz.banks.map((bk) => (
                        <option key={bk.id} value={bk.id}>
                          {bk.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-slate-700 font-medium">Authorized Signatory</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.showSignature}
                      onClick={() =>
                        setSettings((s) => ({ ...s, showSignature: !s.showSignature }))
                      }
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                        settings.showSignature ? 'bg-indigo-600' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          settings.showSignature ? 'translate-x-4.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="p-4 border-t border-slate-200 bg-white">
            <button
              type="button"
              onClick={handleSaveAsDefault}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              Save as Default
            </button>
          </div>
        </aside>
        )}
      </div>

      {/* REAL WHATSAPP QR CONNECT & DIRECT PDF SEND MODAL */}
      {waModalOpen && (
        <div className="no-print fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="bg-emerald-700 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4" />
                <h3 className="text-sm font-bold">WhatsApp Connect &amp; Send PDF Bill</h3>
              </div>
              <button
                type="button"
                onClick={() => setWaModalOpen(false)}
                className="text-emerald-100 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
              {/* STEP 1: REAL WHATSAPP LINKED DEVICES QR */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Smartphone className="w-4 h-4 text-emerald-600" />
                    <span>Step 1: Connect Your WhatsApp (Linked Devices QR)</span>
                  </div>
                  {waBackend?.status === 'connected' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                    </span>
                  ) : waBackend?.status === 'qr' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[11px]">
                      <QrCode className="w-3.5 h-3.5" /> Ready to Scan
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500">
                      Not Linked Yet
                    </span>
                  )}
                </div>

                {waError && (
                  <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                    {waError}
                  </div>
                )}

                {waBackend?.status === 'connected' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-lg border border-emerald-200">
                    <div>
                      <div className="font-bold text-slate-900">
                        {waBackend.name || 'Linked WhatsApp Device'}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
                        {waBackend.phone || 'Verified'}
                        {waBackend.connectedAt ? ` · Linked ${waBackend.connectedAt}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={waConnecting}
                      onClick={handleUnlinkWaDevice}
                      className="px-3 py-1.5 border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Unlink className="w-3.5 h-3.5" /> Disconnect
                    </button>
                  </div>
                ) : waBackend?.qr ? (
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="p-2.5 bg-white border border-slate-200 rounded-xl shrink-0 flex flex-col items-center">
                      <QrCodeImg value={waBackend.qr} size={172} />
                      <button
                        type="button"
                        disabled={waConnecting}
                        onClick={() => handleLinkWaDevice(true)}
                        className="mt-2 text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${waConnecting ? 'animate-spin' : ''}`} />
                        Refresh QR Code
                      </button>
                    </div>
                    <div className="flex-1 space-y-2 text-slate-700">
                      <div className="font-bold text-slate-900">Scan from your WhatsApp Mobile:</div>
                      <ol className="list-decimal pl-4 space-y-1 text-[11px] leading-relaxed">
                        <li>Open WhatsApp on your mobile phone</li>
                        <li>Tap <strong>Settings / Menu &rarr; Linked Devices</strong></li>
                        <li>Tap <strong>Link a Device</strong> and point camera at this QR code</li>
                        <li>Once connected, PDF invoices send directly to customers in 1 click</li>
                      </ol>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-lg border border-slate-200">
                    <p className="text-slate-600 flex-1 min-w-[220px] leading-relaxed">
                      Link your real WhatsApp account via Linked Devices QR to send <strong>.pdf</strong> invoices directly, or use <strong>Download PDF &amp; Open WhatsApp</strong> below anytime.
                    </p>
                    <button
                      type="button"
                      disabled={waConnecting}
                      onClick={() => handleLinkWaDevice(false)}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {waConnecting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <QrCode className="w-3.5 h-3.5" />
                      )}
                      <span>{waConnecting ? 'Generating QR...' : 'Generate WhatsApp QR'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* STEP 2: CUSTOMER WHATSAPP NUMBER & PDF MESSAGE */}
              <div className="space-y-3">
                <div className="font-bold text-slate-900">
                  Step 2: Customer Number &amp; PDF Bill ({resolvedTitle} #{invoice.invNo})
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Customer Name
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={invoice.billingName || invoice.partyName}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Customer WhatsApp Number *
                    </label>
                    <input
                      type="text"
                      value={waPhoneInput}
                      onChange={(e) => setWaPhoneInput(e.target.value)}
                      placeholder="e.g. 03001234567 or 923001234567"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num focus:outline-none focus:border-emerald-500"
                    />
                    {waPhoneInput.trim() && (
                      <div className="mt-1 text-[11px] text-slate-500 font-mono-num">
                        International: +{normalizePhoneForWhatsApp(waPhoneInput, biz.country) || 'invalid'}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    WhatsApp Caption / Message
                  </label>
                  <textarea
                    rows={4}
                    value={waMessageInput}
                    onChange={(e) => setWaMessageInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(waMessageInput).catch(() => {});
                    showToast('Message copied to clipboard.');
                  }}
                  className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Text
                </button>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white overflow-hidden text-[11px]">
                  <button
                    type="button"
                    onClick={() => setWaOpenMode('web')}
                    className={`px-2 py-1.5 font-semibold cursor-pointer ${
                      waOpenMode === 'web'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    WA Web
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaOpenMode('app')}
                    className={`px-2 py-1.5 font-semibold cursor-pointer ${
                      waOpenMode === 'app'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    WA App
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={waSending}
                  onClick={handleFallbackDownloadAndOpenWa}
                  className="px-3.5 py-2 text-xs font-bold bg-white hover:bg-emerald-50 border border-emerald-600 text-emerald-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF &amp; Open WhatsApp</span>
                </button>

                <button
                  type="button"
                  disabled={waSending || waBackend?.status !== 'connected'}
                  onClick={handleDirectSendWhatsAppPdf}
                  className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {waSending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <MessageCircle className="w-3.5 h-3.5" />
                  )}
                  <span>Send PDF Directly</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* UNSCALED OFF-SCREEN EXPORT SHEET FOR CRISP PDF CAPTURE */}
      <div
        aria-hidden="true"
        className="no-print fixed -left-[9999px] top-0 pointer-events-none"
      >
        <div
          ref={exportSheetRef}
          className="bg-white"
          style={{ width: sheetDimensionsStyle.width }}
        >
          {renderInvoiceSheet(settings.printOriginalDuplicate ? 'Original' : undefined)}
        </div>
      </div>

      {/* OFF-SCREEN EXACT THERMAL WIDTH MEASUREMENT CONTAINER */}
      {isThermalEffective && (
        <div
          aria-hidden="true"
          className="no-print fixed -left-[9999px] top-0 pointer-events-none"
        >
          <div
            ref={thermalMeasureRef}
            className="bg-white"
            style={{ width: thermalWidthMm === 58 ? '58mm' : '80mm' }}
          >
            <div>{renderInvoiceSheet(settings.printOriginalDuplicate ? 'Original' : undefined)}</div>
            {settings.printOriginalDuplicate && (
              <div className="mt-4 pt-4 border-t-2 border-dashed border-black">
                {renderInvoiceSheet('Duplicate')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRINT-ONLY ACTUAL SHEET(S) */}
      <div className="hidden print-only bg-white">
        <div
          className={
            isThermalEffective
              ? settings.thermalWidth === '58mm'
                ? 'w-[58mm] mx-auto bg-white'
                : 'w-[80mm] mx-auto bg-white'
              : 'w-full'
          }
        >
          <div
            className={
              settings.printOriginalDuplicate && !isThermalEffective
                ? 'break-after-page'
                : ''
            }
          >
            {renderInvoiceSheet(settings.printOriginalDuplicate ? 'Original' : undefined)}
          </div>
          {settings.printOriginalDuplicate && (
            <div
              className={
                isThermalEffective
                  ? 'mt-4 pt-4 border-t-2 border-dashed border-black'
                  : ''
              }
            >
              {renderInvoiceSheet('Duplicate')}
            </div>
          )}
        </div>
      </div>
    </>
  );
};
