import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Bus,
  Car,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  FilePlus2,
  Globe2,
  Hotel,
  Lock,
  MapPin,
  Package,
  Plane,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  InvoiceLine,
  InvoiceRecord,
  ReportTab,
  SalesDocumentRecord,
  TravelBookingDetails,
  TravelPackageRecord,
  TravelPaxRecord,
  TravelPortalTransaction,
  TravelRecordEntry,
  TravelServiceCategory,
} from '../types';
import { formatCurrency, getBizFirms, getNextFormattedInvoiceNo, todayStr, uid } from '../data/store';
import { createEmptyTravelBooking, TravelBookingModal } from './TravelBookingModal';
import {
  computeHotelRowTotals,
  computePortalCommission,
  convertTravelCurrency,
  DEFAULT_TRAVEL_RATES_PER_USD,
  DEFAULT_TRAVEL_SECTORS,
  formatPortalCommissionLabel,
  formatTravelMoney,
  TravelPackageModal,
} from './TravelPackageModal';
import { TravelSuppliersTab } from './TravelSuppliersTab';
import { TravelPortalsTab } from './TravelPortalsTab';
import { TravelVisaConsultancyTab } from './TravelVisaConsultancyTab';
import { PasscodePromptModal } from './PasscodePromptModal';
import { getCurrencyDecimals } from '../data/currencies';
import {
  cleanAirSector,
  formatAirSectorDisplay,
  splitAirSector,
} from '../data/airports';
import { computeDocumentPaymentStatus } from '../utils/documentLinking';
import { AirportInput } from './AirportInput';
import {
  getInvoicePaymentLock,
  isEditDeletePasscodeEnabled,
} from '../utils/transactionLocks';

interface TravelModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveInvoice: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onPrintInvoice: (inv: InvoiceRecord, docTitle?: string, autoPrint?: boolean) => void;
  onOpenReports?: (tab: ReportTab) => void;
}

type TravelTab =
  | 'packages'
  | 'suppliers'
  | 'portals'
  | 'visa'
  | 'all'
  | 'airlines'
  | 'hotels'
  | 'transport'
  | 'pax';

interface UnifiedTravelRow {
  rowKey: string;
  source: 'booking' | 'invoice' | 'salesDoc';
  sourceId: string;
  refNo: string;
  linkedInvoiceId?: string;
  linkedInvNo?: string;
  linkedInvoice?: InvoiceRecord;
  rawBooking?: TravelRecordEntry;
  rawSalesDoc?: SalesDocumentRecord;
  date: string;
  partyId?: string;
  partyName: string;
  phone?: string;
  firmId?: string;
  firmName?: string;
  totalAmount: number;
  costAmount: number;
  supplierPaidAmount: number;
  paidAmount: number;
  status: 'Confirmed' | 'Ticketed' | 'Completed' | 'Cancelled';
  booking: TravelBookingDetails;
}

const STATUS_TEXT: Record<UnifiedTravelRow['status'], string> = {
  Confirmed: 'text-sky-700',
  Ticketed: 'text-emerald-700',
  Completed: 'text-teal-700',
  Cancelled: 'text-rose-700',
};

function hasAirlineInfo(b: TravelBookingDetails): boolean {
  return Boolean(
    b.serviceCategory === 'Airline Ticket' ||
      b.packageMode === 'by_air' ||
      b.airlineName ||
      b.flightNo ||
      b.flightSector ||
      b.pnrCode ||
      b.ticketNumber ||
      (b.paxList || []).some((p) => p.ticketNo || p.pnr)
  );
}

function hasHotelInfo(b: TravelBookingDetails): boolean {
  return Boolean(
    b.serviceCategory === 'Hotel' ||
      b.serviceCategory === 'Travel Package' ||
      b.hotelName ||
      b.hotelVoucherNo ||
      (b.hotels && b.hotels.length > 0) ||
      b.packageName
  );
}

function hasTransportInfo(b: TravelBookingDetails): boolean {
  return Boolean(
    b.serviceCategory === 'Bus Ticket' ||
      b.serviceCategory === 'Transport' ||
      b.packageMode === 'by_bus' ||
      (b.busLegs && b.busLegs.length > 0) ||
      b.busOperator ||
      b.busRoute ||
      b.transportType ||
      b.vehicleDetails
  );
}

function buildTravelInvoiceLines(
  booking: TravelBookingDetails,
  totalAmount: number,
  customLines?: { name: string; qty: number; price: number }[]
): InvoiceLine[] {
  if (customLines && customLines.length > 0) {
    return customLines.map((l) => ({
      itemId: '',
      name: l.name,
      qty: l.qty || 1,
      unit: 'PAX',
      price: l.price || 0,
      total: (l.qty || 1) * (l.price || 0),
    }));
  }

  const paxCount = Math.max(
    1,
    booking.totalPax || (booking.paxList || []).filter((p) => p.fullName.trim()).length || 1
  );
  const parts: string[] = [booking.serviceCategory];
  if (booking.packageName) parts.push(booking.packageName);
  if (booking.hotelName) parts.push(`Hotel: ${booking.hotelName}`);
  if (booking.airlineName || booking.flightNo || booking.flightSector || booking.pnrCode) {
    parts.push(
      `Flight: ${[
        booking.airlineName,
        booking.flightNo,
        booking.flightSector,
        booking.pnrCode ? `PNR ${booking.pnrCode}` : '',
      ]
        .filter(Boolean)
        .join(' / ')}`
    );
  }
  if (booking.busOperator || booking.busRoute) {
    parts.push(`Bus: ${[booking.busOperator, booking.busRoute].filter(Boolean).join(' - ')}`);
  }
  if (booking.transportType) parts.push(`Transport: ${booking.transportType}`);

  const perPax = totalAmount > 0 ? Number((totalAmount / paxCount).toFixed(2)) : 0;
  return [
    {
      itemId: '',
      name: parts.join(' | '),
      qty: paxCount,
      unit: 'PAX',
      price: perPax,
      total: totalAmount,
    },
  ];
}

function roundPkgMoney(value: number, cur: string): number {
  const decimals = getCurrencyDecimals(cur);
  return Number((Number(value) || 0).toFixed(decimals));
}

/**
 * Generates Sale-Price-ONLY invoice lines from a Saved Package, converting
 * each component's currency (OMR, SAR, PKR, etc.) into the invoice currency.
 * Cost prices are strictly excluded so customers never see agency costs.
 */
function buildInvoiceLinesFromPackage(
  pkg: TravelPackageRecord,
  invoiceCurrency: string,
  rates: Record<string, number>
): InvoiceLine[] {
  const lines: InvoiceLine[] = [];
  const pkgCur = pkg.displayCurrency || invoiceCurrency;

  if (pkg.mode === 'by_bus') {
    const legs = pkg.busLegs || [];
    if (legs.length > 0) {
      for (const leg of legs) {
        const sale = roundPkgMoney(
          convertTravelCurrency(Number(leg.salePrice) || 0, leg.currency || pkgCur, invoiceCurrency, rates),
          invoiceCurrency
        );
        if (sale > 0) {
          const datesText =
            leg.travelDate || leg.returnDate
              ? ` (${leg.travelDate || ''}${leg.returnDate ? ` → ${leg.returnDate}` : ''})`
              : '';
          lines.push({
            itemId: '',
            name: `Bus Transport${leg.busCompanyName ? ` — ${leg.busCompanyName}` : ''}${leg.sector ? ` [${leg.sector}]` : ''}${datesText}`,
            qty: 1,
            unit: 'SVC',
            price: sale,
            total: sale,
          });
        }
      }
    } else {
      const busSale = roundPkgMoney(
        convertTravelCurrency(Number(pkg.busSalePrice) || 0, pkgCur, invoiceCurrency, rates),
        invoiceCurrency
      );
      const sectorText = [pkg.busSectorFrom, pkg.busSectorTo].filter(Boolean).join(' → ');
      const datesText =
        pkg.travelDateFrom || pkg.travelDateTo
          ? ` (${pkg.travelDateFrom || ''}${pkg.travelDateTo ? ` → ${pkg.travelDateTo}` : ''})`
          : '';
      if (busSale > 0) {
        lines.push({
          itemId: '',
          name: `Bus Transport${pkg.busCompanyName ? ` — ${pkg.busCompanyName}` : ''}${sectorText ? ` [${sectorText}]` : ''}${datesText}`,
          qty: 1,
          unit: 'SVC',
          price: busSale,
          total: busSale,
        });
      }
    }
  } else {
    const ticketSale = roundPkgMoney(
      convertTravelCurrency(
        Number(pkg.ticketSalePrice) || 0,
        pkg.airlineCurrency || pkgCur,
        invoiceCurrency,
        rates
      ),
      invoiceCurrency
    );
    const paxQty = Math.max(
      1,
      (pkg.adultCount || 0) + (pkg.childCount || 0) + (pkg.infantCount || 0)
    );
    const s1 = pkg.sector1 || [pkg.sector1From, pkg.sector1To].filter(Boolean).join(' → ');
    const s2 = pkg.sector2 || [pkg.sector2From, pkg.sector2To].filter(Boolean).join(' → ');
    const sectorsLabel = [s1, s2].filter(Boolean).join(' / ');
    if (ticketSale > 0) {
      lines.push({
        itemId: '',
        name: `Airline Ticket${pkg.airlineName ? ` — ${pkg.airlineName}` : ''}${pkg.pnrCode ? ` (PNR: ${pkg.pnrCode})` : ''}${sectorsLabel ? ` [${sectorsLabel}]` : ''} (${paxQty} PAX)`,
        qty: 1,
        unit: 'TKT',
        price: ticketSale,
        total: ticketSale,
      });
    }
  }

  if (pkg.applyVisaByUs && Number(pkg.visaSalePrice) > 0) {
    const vs = roundPkgMoney(
      convertTravelCurrency(
        Number(pkg.visaSalePrice) || 0,
        pkg.visaCurrency || pkgCur,
        invoiceCurrency,
        rates
      ),
      invoiceCurrency
    );
    lines.push({
      itemId: '',
      name: `Visa Processing — ${pkg.visaType || 'Visa'}${pkg.visaCompanyName ? ` (${pkg.visaCompanyName})` : ''}`,
      qty: 1,
      unit: 'SVC',
      price: vs,
      total: vs,
    });
  }

  for (const h of pkg.hotels || []) {
    const hCalc = computeHotelRowTotals(h);
    const hs = roundPkgMoney(
      convertTravelCurrency(
        hCalc.totalSale,
        h.currency || pkgCur,
        invoiceCurrency,
        rates
      ),
      invoiceCurrency
    );
    if (hs > 0) {
      lines.push({
        itemId: '',
        name: `Hotel Stay — ${h.hotelName || 'Hotel'}${h.city ? ` (${h.city})` : ''} · ${h.roomType || 'Room'} · ${hCalc.rooms} Rm × ${hCalc.nights} Nights`,
        qty: 1,
        unit: 'STAY',
        price: hs,
        total: hs,
      });
    }
  }

  if (pkg.ziyaratType !== 'None' && Number(pkg.ziyaratSalePrice) > 0) {
    const zs = roundPkgMoney(
      convertTravelCurrency(
        Number(pkg.ziyaratSalePrice) || 0,
        pkg.ziyaratCurrency || pkgCur,
        invoiceCurrency,
        rates
      ),
      invoiceCurrency
    );
    lines.push({
      itemId: '',
      name: `Other Service — ${pkg.ziyaratType === 'Both' ? 'Makkah & Madinah Ziyarat' : pkg.ziyaratType}`,
      qty: 1,
      unit: 'SVC',
      price: zs,
      total: zs,
    });
  }

  if (lines.length === 0) {
    const total = roundPkgMoney(
      convertTravelCurrency(Number(pkg.totalSalePrice) || 0, pkgCur, invoiceCurrency, rates),
      invoiceCurrency
    );
    lines.push({
      itemId: '',
      name: `${pkg.packageName} (${pkg.mode === 'by_bus' ? 'By Bus' : 'By Air'})`,
      qty: 1,
      unit: 'PKG',
      price: total,
      total,
    });
  }

  return lines;
}

function buildTravelBookingFromPackage(
  pkg: TravelPackageRecord,
  paxList: TravelPaxRecord[]
): TravelBookingDetails {
  const firstHotel = pkg.hotels?.[0];
  const totalNights = (pkg.hotels || []).reduce((s, h) => s + (Number(h.totalNights) || 0), 0);
  const s1 = pkg.sector1 || [pkg.sector1From, pkg.sector1To].filter(Boolean).join(' → ');
  const s2 = pkg.sector2 || [pkg.sector2From, pkg.sector2To].filter(Boolean).join(' → ');

  const normalizedBusLegs =
    pkg.mode === 'by_bus'
      ? (pkg.busLegs && pkg.busLegs.length > 0
          ? pkg.busLegs.map((l) => ({
              id: l.id,
              busCompanyName: l.busCompanyName,
              sector: l.sector,
              travelDate: l.travelDate,
              returnDate: l.returnDate,
              totalSeats: l.totalSeats,
            }))
          : pkg.busCompanyName || pkg.busSectorFrom || pkg.busSectorTo
            ? [
                {
                  id: uid(),
                  busCompanyName: pkg.busCompanyName || '',
                  sector: [pkg.busSectorFrom, pkg.busSectorTo].filter(Boolean).join('-'),
                  travelDate: pkg.travelDateFrom || '',
                  returnDate: pkg.travelDateTo || '',
                },
              ]
            : [])
      : undefined;

  const busRoute =
    normalizedBusLegs && normalizedBusLegs.length > 0
      ? normalizedBusLegs.map((l) => l.sector).filter(Boolean).join(' / ')
      : [pkg.busSectorFrom, pkg.busSectorTo].filter(Boolean).join(' → ');
  const busOperator =
    normalizedBusLegs && normalizedBusLegs.length > 0
      ? Array.from(new Set(normalizedBusLegs.map((l) => l.busCompanyName).filter(Boolean))).join(', ')
      : pkg.busCompanyName || '';

  return {
    serviceCategory: 'Travel Package',
    packageId: pkg.id,
    packageMode: pkg.mode,
    packageName: pkg.packageName,
    origin: pkg.mode === 'by_bus' ? normalizedBusLegs?.[0]?.sector || pkg.busSectorFrom : s1 || pkg.sector1From,
    destination: pkg.mode === 'by_bus' ? pkg.busSectorTo : s2 || pkg.sector1To,
    departureDate: normalizedBusLegs?.[0]?.travelDate || pkg.travelDateFrom,
    returnDate: normalizedBusLegs?.[0]?.returnDate || pkg.travelDateTo,
    nights: totalNights,
    visaStatus: pkg.visaStatus,
    visaCompanyName: pkg.applyVisaByUs ? pkg.visaCompanyName : undefined,
    visaInvoiceNo: pkg.applyVisaByUs ? pkg.visaInvoiceNo : undefined,
    totalVisas: pkg.applyVisaByUs ? pkg.totalVisas : undefined,
    visaType: pkg.visaType,
    applyVisaByUs: pkg.applyVisaByUs,
    hotelName: firstHotel?.hotelName || '',
    hotelCity: firstHotel?.city || '',
    roomType: firstHotel?.roomType || '',
    checkInDate: firstHotel?.checkIn || '',
    checkOutDate: firstHotel?.checkOut || '',
    roomsCount: firstHotel?.totalRooms,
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
    ziyaratCompanyName: pkg.ziyaratType !== 'None' ? pkg.ziyaratCompanyName : undefined,
    airlinePortalId: pkg.mode === 'by_air' ? pkg.airlinePortalId : undefined,
    airlinePortalName: pkg.mode === 'by_air' ? pkg.airlinePortalName : undefined,
    airlineName: pkg.mode === 'by_air' ? pkg.airlineName : '',
    pnrCode: pkg.mode === 'by_air' ? pkg.pnrCode : '',
    flightSector: pkg.mode === 'by_air' ? s1 : '',
    sector2: pkg.mode === 'by_air' ? s2 : '',
    flightDate: pkg.mode === 'by_air' ? pkg.travelDateFrom : '',
    adultCount: pkg.mode === 'by_air' ? pkg.adultCount : undefined,
    childCount: pkg.mode === 'by_air' ? pkg.childCount : undefined,
    infantCount: pkg.mode === 'by_air' ? pkg.infantCount : undefined,
    totalPax:
      pkg.mode === 'by_air'
        ? (pkg.adultCount || 0) + (pkg.childCount || 0) + (pkg.infantCount || 0)
        : paxList.filter((p) => p.fullName.trim()).length || 1,
    busOperator: pkg.mode === 'by_bus' ? busOperator : '',
    busRoute: pkg.mode === 'by_bus' ? busRoute : '',
    busDate: pkg.mode === 'by_bus' ? normalizedBusLegs?.[0]?.travelDate || pkg.travelDateFrom : '',
    busLegs: normalizedBusLegs,
    paxList,
    notes: pkg.notes,
  };
}

export const TravelModule: React.FC<TravelModuleProps> = ({
  biz,
  onUpdateBiz,
  onSaveInvoice,
  onPrintInvoice,
  onOpenReports,
}) => {
  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const [activeTab, setActiveTab] = useState<TravelTab>('packages');
  const [visaNewTriggerTick, setVisaNewTriggerTick] = useState(0);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TravelServiceCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | UnifiedTravelRow['status']>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);

  // Saved Travel Sectors (customizable by user)
  const sectorsList = useMemo(() => {
    const saved = biz.travelSectors && biz.travelSectors.length > 0 ? biz.travelSectors : DEFAULT_TRAVEL_SECTORS;
    return Array.from(new Set(saved));
  }, [biz.travelSectors]);

  // Package Add/Edit Modal State
  const [pkgModalOpen, setPkgModalOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<TravelPackageRecord | null>(null);
  const [pkgDeleteTarget, setPkgDeleteTarget] = useState<TravelPackageRecord | null>(null);

  // Sector Manager Modal State (single column New Sector input)
  const [sectorModalOpen, setSectorModalOpen] = useState(false);
  const [newSectorInput, setNewSectorInput] = useState('');

  // Create Invoice from Saved Package Modal State
  const [pkgInvoiceTarget, setPkgInvoiceTarget] = useState<TravelPackageRecord | null>(null);
  const [pkgInvForm, setPkgInvForm] = useState<{
    date: string;
    partyId: string;
    partyName: string;
    phone: string;
    payMode: 'cash' | 'credit';
    paidAmount: number;
    deductPortalBalance: boolean;
    paxList: TravelPaxRecord[];
  }>({
    date: todayStr(),
    partyId: '',
    partyName: '',
    phone: '',
    payMode: 'credit',
    paidAmount: 0,
    deductPortalBalance: true,
    paxList: [],
  });

  // New / Edit standalone booking wrapper modal
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryForm, setEntryForm] = useState<{
    bookingNo: string;
    date: string;
    partyId: string;
    partyName: string;
    phone: string;
    firmId: string;
    status: UnifiedTravelRow['status'];
    totalAmount: number;
    costAmount: number;
    paidAmount: number;
    portalId: string;
    portalTicketCost: number;
    deductPortalBalance: boolean;
    linkedInvoiceId?: string;
    linkedInvNo?: string;
    booking: TravelBookingDetails;
    queuedLines?: { name: string; qty: number; price: number }[];
  }>(() => ({
    bookingNo: `TRV-${String((biz.travelBookings || []).length + 1).padStart(4, '0')}`,
    date: todayStr(),
    partyId: '',
    partyName: '',
    phone: '',
    firmId: firms[0]?.id || '',
    status: 'Confirmed',
    totalAmount: 0,
    costAmount: 0,
    paidAmount: 0,
    portalId: '',
    portalTicketCost: 0,
    deductPortalBalance: true,
    booking: createEmptyTravelBooking('Travel Package'),
  }));

  // Quick Topup Modal (accessible directly inside Quick Ticket)
  const [quickTopupOpen, setQuickTopupOpen] = useState(false);
  const [quickRateEditing, setQuickRateEditing] = useState(false);
  const [quickDirectRate, setQuickDirectRate] = useState('');
  const [quickTopupForm, setQuickTopupForm] = useState<{
    portalId: string;
    date: string;
    amount: number;
    paymentMethod: string;
    referenceNo: string;
    notes: string;
  }>({
    portalId: '',
    date: todayStr(),
    amount: 0,
    paymentMethod: 'Bank Transfer',
    referenceNo: '',
    notes: '',
  });

  // TravelBookingModal state (for booking entry OR editing an invoice/salesDoc)
  const [travelModalTarget, setTravelModalTarget] = useState<
    | { mode: 'entry' }
    | { mode: 'invoice'; invoiceId: string; partyName: string; initial: TravelBookingDetails }
    | { mode: 'salesDoc'; docId: string; partyName: string; initial: TravelBookingDetails }
    | null
  >(null);

  // Delete / Lock / Passcode modals
  const [deleteTarget, setDeleteTarget] = useState<UnifiedTravelRow | null>(null);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [passcodeState, setPasscodeState] = useState<{
    open: boolean;
    title: string;
    description: string;
    actionLabel: string;
    onVerified: () => void;
  } | null>(null);

  const requirePasscode = (
    title: string,
    description: string,
    actionLabel: string,
    onVerified: () => void
  ) => {
    if (!isEditDeletePasscodeEnabled(biz)) {
      onVerified();
      return;
    }
    setPasscodeState({ open: true, title, description, actionLabel, onVerified });
  };

  const handleAddSector = (sectorLabel: string) => {
    const clean = sectorLabel.trim();
    if (!clean) return;
    onUpdateBiz((b) => {
      const existing = b.travelSectors && b.travelSectors.length > 0 ? b.travelSectors : DEFAULT_TRAVEL_SECTORS;
      if (existing.includes(clean)) return { ...b, travelSectors: existing };
      return { ...b, travelSectors: [clean, ...existing] };
    });
  };

  const handleRemoveSector = (sectorLabel: string) => {
    onUpdateBiz((b) => {
      const existing = b.travelSectors && b.travelSectors.length > 0 ? b.travelSectors : DEFAULT_TRAVEL_SECTORS;
      return { ...b, travelSectors: existing.filter((s) => s !== sectorLabel) };
    });
  };

  const handleSavePackage = (pkg: TravelPackageRecord) => {
    onUpdateBiz((b) => {
      const list = b.travelPackages || [];
      const exists = list.some((x) => x.id === pkg.id);
      return {
        ...b,
        travelPackages: exists ? list.map((x) => (x.id === pkg.id ? pkg : x)) : [pkg, ...list],
      };
    });
    setPkgModalOpen(false);
    setEditingPkg(null);
  };

  const openCreateInvoiceFromPackage = (pkg: TravelPackageRecord) => {
    const count =
      pkg.mode === 'by_air'
        ? Math.max(1, (pkg.adultCount || 0) + (pkg.childCount || 0) + (pkg.infantCount || 0))
        : 1;
    const initialPax: TravelPaxRecord[] = [];
    if (pkg.mode === 'by_air') {
      for (let i = 0; i < (pkg.adultCount || 0); i++) {
        initialPax.push({
          id: uid(),
          fullName: '',
          paxType: 'Adult',
          passportOrCnic: '',
          pnr: pkg.pnrCode || '',
        });
      }
      for (let i = 0; i < (pkg.childCount || 0); i++) {
        initialPax.push({
          id: uid(),
          fullName: '',
          paxType: 'Child',
          passportOrCnic: '',
          pnr: pkg.pnrCode || '',
        });
      }
      for (let i = 0; i < (pkg.infantCount || 0); i++) {
        initialPax.push({
          id: uid(),
          fullName: '',
          paxType: 'Infant',
          passportOrCnic: '',
          pnr: pkg.pnrCode || '',
        });
      }
    }
    if (initialPax.length === 0) {
      for (let i = 0; i < count; i++) {
        initialPax.push({
          id: uid(),
          fullName: '',
          paxType: 'Adult',
          passportOrCnic: '',
        });
      }
    }

    setPkgInvoiceTarget(pkg);
    setPkgInvForm({
      date: todayStr(),
      partyId: '',
      partyName: '',
      phone: '',
      payMode: 'credit',
      paidAmount: 0,
      deductPortalBalance:
        pkg.mode === 'by_air' &&
        Boolean(pkg.airlinePortalId) &&
        Number(pkg.ticketCostPrice) > 0,
      paxList: initialPax,
    });
  };

  const submitInvoiceFromPackage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgInvoiceTarget) return;
    const pkg = pkgInvoiceTarget;
    const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
    const partyName = pkgInvForm.partyName.trim() || 'Walk-in Passenger';
    const lines = buildInvoiceLinesFromPackage(pkg, biz.currency, rates);
    const grandTotal = roundPkgMoney(
      lines.reduce((sum, l) => sum + l.total, 0),
      biz.currency
    );
    const paid =
      pkgInvForm.payMode === 'cash'
        ? grandTotal
        : Math.min(grandTotal, Math.max(0, Number(pkgInvForm.paidAmount) || 0));

    const invId = uid();
    const invNo = getNextFormattedInvoiceNo(biz, 'sale');
    const travelBooking = buildTravelBookingFromPackage(pkg, pkgInvForm.paxList);

    const newInv: InvoiceRecord = {
      id: invId,
      invNo,
      type: 'sale',
      businessUnit: 'Travel Agency',
      date: pkgInvForm.date || todayStr(),
      partyId: pkgInvForm.partyId,
      partyName,
      phone: pkgInvForm.phone || undefined,
      payMode: pkgInvForm.payMode,
      lines,
      subtotal: grandTotal,
      discount: 0,
      tax: 0,
      grandTotal,
      paidAmount: paid,
      status: computeDocumentPaymentStatus(grandTotal, paid, undefined, false) as
        | 'Paid'
        | 'Partial'
        | 'Unpaid',
      notes: pkg.notes || `${pkg.packageName} (${pkg.mode === 'by_bus' ? 'By Bus' : 'By Air'})`,
      travelBooking,
      firmId: firms[0]?.id,
      firmName: firms[0]?.name,
    };

    onSaveInvoice(newInv, true);

    const convertedCost = roundPkgMoney(
      convertTravelCurrency(
        pkg.totalCostPrice || 0,
        pkg.displayCurrency || biz.currency,
        biz.currency,
        rates
      ),
      biz.currency
    );
    const convertedSupPaid = roundPkgMoney(
      convertTravelCurrency(
        pkg.totalPaidToSuppliers || 0,
        pkg.displayCurrency || biz.currency,
        biz.currency,
        rates
      ),
      biz.currency
    );
    const bookingNo = `TRV-${String((biz.travelBookings || []).length + 1).padStart(4, '0')}`;
    const linkedBooking: TravelRecordEntry = {
      id: uid(),
      bookingNo,
      date: pkgInvForm.date || todayStr(),
      partyId: pkgInvForm.partyId || undefined,
      partyName,
      phone: pkgInvForm.phone || undefined,
      linkedInvoiceId: invId,
      linkedInvNo: invNo,
      firmId: firms[0]?.id,
      firmName: firms[0]?.name,
      totalAmount: grandTotal,
      costAmount: convertedCost,
      supplierPaidAmount: convertedSupPaid,
      paidAmount: paid,
      status: pkg.mode === 'by_air' && pkg.pnrCode ? 'Ticketed' : 'Confirmed',
      booking: travelBooking,
      createdAt: new Date().toISOString(),
    };

    onUpdateBiz((b) => {
      let nextPortals = b.travelAirlinePortals || [];
      let nextPortalTxns = b.travelPortalTxns || [];

      if (
        pkg.mode === 'by_air' &&
        pkg.airlinePortalId &&
        pkgInvForm.deductPortalBalance &&
        Number(pkg.ticketCostPrice) > 0
      ) {
        const targetPortal = nextPortals.find((p) => p.id === pkg.airlinePortalId);
        if (targetPortal) {
          const pkgAirCur = pkg.airlineCurrency || pkg.displayCurrency || biz.currency;
          const costInPortalCur = roundPkgMoney(
            convertTravelCurrency(
              Number(pkg.ticketCostPrice) || 0,
              pkgAirCur,
              targetPortal.currency,
              rates
            ),
            targetPortal.currency
          );
          const saleInPortalCur = roundPkgMoney(
            convertTravelCurrency(
              Number(pkg.ticketSalePrice) || 0,
              pkgAirCur,
              targetPortal.currency,
              rates
            ),
            targetPortal.currency
          );
          const commissionInPortalCur = computePortalCommission(targetPortal, costInPortalCur);
          const netDeducted = roundPkgMoney(
            Math.max(0, costInPortalCur - commissionInPortalCur),
            targetPortal.currency
          );
          const newBal = roundPkgMoney(
            (targetPortal.balance || 0) - netDeducted,
            targetPortal.currency
          );
          nextPortals = nextPortals.map((p) =>
            p.id === targetPortal.id ? { ...p, balance: newBal } : p
          );
          const s1 = pkg.sector1 || [pkg.sector1From, pkg.sector1To].filter(Boolean).join('→');
          const s2 = pkg.sector2 || [pkg.sector2From, pkg.sector2To].filter(Boolean).join('→');
          const portalTxn: TravelPortalTransaction = {
            id: uid(),
            portalId: targetPortal.id,
            portalName: targetPortal.portalName,
            date: pkgInvForm.date || todayStr(),
            kind: 'ticket_issue',
            currency: targetPortal.currency,
            amount: costInPortalCur,
            commissionAmount: commissionInPortalCur,
            netCostAfterCommission: netDeducted,
            referenceNo: invNo,
            airlineName: pkg.airlineName || '',
            pnrCode: pkg.pnrCode || '',
            sector: [s1, s2].filter(Boolean).join(' / '),
            partyName,
            salePrice: saleInPortalCur,
            invoiceAmountBiz: grandTotal,
            invoiceCurrency: biz.currency,
            ticketStatus: 'Issued',
            balanceAfter: newBal,
            notes: `Auto-deducted from package "${pkg.packageName}"`,
            createdAt: new Date().toISOString(),
          };
          nextPortalTxns = [portalTxn, ...nextPortalTxns];
        }
      }

      return {
        ...b,
        travelBookings: [linkedBooking, ...(b.travelBookings || [])],
        travelAirlinePortals: nextPortals,
        travelPortalTxns: nextPortalTxns,
      };
    });

    setPkgInvoiceTarget(null);
  };

  // Filtered Saved Packages
  const savedPackages = useMemo(() => {
    const list = biz.travelPackages || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => {
      const hotelsText = (p.hotels || []).map((h) => `${h.hotelName} ${h.city} ${h.roomType}`).join(' ');
      const busLegsText = (p.busLegs || []).map((l) => `${l.busCompanyName} ${l.sector}`).join(' ');
      const hay = [
        p.packageName,
        p.mode === 'by_bus' ? 'by bus' : 'by air',
        busLegsText,
        p.busCompanyName,
        p.busSectorFrom,
        p.busSectorTo,
        p.airlineName,
        p.pnrCode,
        p.sector1,
        p.sector2,
        p.sector1From,
        p.sector1To,
        p.sector2From,
        p.sector2To,
        p.visaCompanyName,
        p.visaType,
        p.ziyaratType,
        hotelsText,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [biz.travelPackages, search]);

  // Combine standalone bookings + invoices/salesDocs that have travelBooking attached
  const unifiedRows = useMemo<UnifiedTravelRow[]>(() => {
    const invById = new Map<string, InvoiceRecord>();
    for (const inv of biz.invoices) invById.set(inv.id, inv);

    const linkedInvoiceIds = new Set<string>();
    const rows: UnifiedTravelRow[] = [];

    for (const entry of biz.travelBookings || []) {
      const linkedInv = entry.linkedInvoiceId ? invById.get(entry.linkedInvoiceId) : undefined;
      if (linkedInv) linkedInvoiceIds.add(linkedInv.id);
      rows.push({
        rowKey: `booking:${entry.id}`,
        source: 'booking',
        sourceId: entry.id,
        refNo: entry.bookingNo,
        linkedInvoiceId: linkedInv?.id || entry.linkedInvoiceId,
        linkedInvNo: linkedInv?.invNo || entry.linkedInvNo,
        linkedInvoice: linkedInv,
        rawBooking: entry,
        date: entry.date,
        partyId: entry.partyId,
        partyName: linkedInv?.partyName || entry.partyName || 'Walk-in Passenger',
        phone: linkedInv?.phone || entry.phone,
        firmId: entry.firmId,
        firmName: entry.firmName,
        totalAmount: linkedInv ? linkedInv.grandTotal : entry.totalAmount,
        costAmount: entry.costAmount || 0,
        supplierPaidAmount: entry.supplierPaidAmount || 0,
        paidAmount: linkedInv
          ? linkedInv.payMode === 'cash'
            ? linkedInv.grandTotal
            : linkedInv.paidAmount ?? 0
          : entry.paidAmount || 0,
        status:
          linkedInv?.status === 'Cancelled'
            ? 'Cancelled'
            : entry.status || (linkedInv?.status === 'Paid' ? 'Ticketed' : 'Confirmed'),
        booking: linkedInv?.travelBooking || entry.booking,
      });
    }

    for (const inv of biz.invoices) {
      if (!inv.travelBooking || linkedInvoiceIds.has(inv.id)) continue;
      rows.push({
        rowKey: `invoice:${inv.id}`,
        source: 'invoice',
        sourceId: inv.id,
        refNo: inv.invNo,
        linkedInvoiceId: inv.id,
        linkedInvNo: inv.invNo,
        linkedInvoice: inv,
        date: inv.date,
        partyId: inv.partyId,
        partyName: inv.partyName || 'Walk-in Passenger',
        phone: inv.phone,
        firmId: inv.firmId,
        firmName: inv.firmName,
        totalAmount: inv.grandTotal,
        costAmount: 0,
        supplierPaidAmount: 0,
        paidAmount: inv.payMode === 'cash' ? inv.grandTotal : inv.paidAmount ?? 0,
        status:
          inv.status === 'Cancelled'
            ? 'Cancelled'
            : inv.travelBooking.ticketNumber || inv.travelBooking.pnrCode
              ? 'Ticketed'
              : inv.status === 'Paid'
                ? 'Completed'
                : 'Confirmed',
        booking: inv.travelBooking,
      });
    }

    for (const doc of biz.salesDocs || []) {
      if (!doc.travelBooking) continue;
      rows.push({
        rowKey: `salesDoc:${doc.id}`,
        source: 'salesDoc',
        sourceId: doc.id,
        refNo: doc.docNo,
        rawSalesDoc: doc,
        date: doc.date,
        partyId: doc.partyId,
        partyName: doc.partyName || 'Walk-in Passenger',
        phone: doc.phone,
        firmId: doc.firmId,
        firmName: doc.firmName,
        totalAmount: doc.grandTotal,
        costAmount: 0,
        supplierPaidAmount: 0,
        paidAmount: doc.paidAmount ?? 0,
        status:
          doc.status === 'Cancelled'
            ? 'Cancelled'
            : doc.travelBooking.ticketNumber || doc.travelBooking.pnrCode
              ? 'Ticketed'
              : 'Confirmed',
        booking: doc.travelBooking,
      });
    }

    return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [biz.travelBookings, biz.invoices, biz.salesDocs]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (categoryFilter !== 'all' && row.booking.serviceCategory !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && row.status !== statusFilter) {
        return false;
      }
      if (dateFrom && row.date < dateFrom) return false;
      if (dateTo && row.date > dateTo) return false;
      if (activeTab === 'airlines' && !hasAirlineInfo(row.booking)) return false;
      if (activeTab === 'hotels' && !hasHotelInfo(row.booking)) return false;
      if (activeTab === 'transport' && !hasTransportInfo(row.booking)) return false;

      if (!q) return true;
      const b = row.booking;
      const paxHay = (b.paxList || [])
        .map((p) =>
          [p.fullName, p.passportOrCnic, p.ticketNo, p.pnr, p.visaNo, p.seatNo]
            .filter(Boolean)
            .join(' ')
        )
        .join(' ');
      const hotelsHay = (b.hotels || []).map((h) => `${h.hotelName} ${h.city}`).join(' ');
      const haystack = [
        row.refNo,
        row.linkedInvNo,
        row.partyName,
        row.phone,
        b.serviceCategory,
        b.packageName,
        b.origin,
        b.destination,
        b.supplierName,
        b.hotelName,
        b.hotelCity,
        b.hotelVoucherNo,
        hotelsHay,
        b.airlineName,
        b.flightNo,
        b.flightSector,
        b.sector2,
        b.pnrCode,
        b.ticketNumber,
        b.busOperator,
        b.busRoute,
        b.transportType,
        b.vehicleDetails,
        paxHay,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [unifiedRows, search, categoryFilter, statusFilter, dateFrom, dateTo, activeTab]);

  // Flattened PAX Manifest rows
  const paxRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: { pax: TravelPaxRecord; row: UnifiedTravelRow }[] = [];
    for (const row of unifiedRows) {
      if (categoryFilter !== 'all' && row.booking.serviceCategory !== categoryFilter) continue;
      if (statusFilter !== 'all' && row.status !== statusFilter) continue;
      if (dateFrom && row.date < dateFrom) continue;
      if (dateTo && row.date > dateTo) continue;

      for (const pax of row.booking.paxList || []) {
        if (!pax.fullName.trim() && !pax.passportOrCnic.trim() && !pax.ticketNo?.trim()) continue;
        if (q) {
          const paxText = [
            pax.fullName,
            pax.passportOrCnic,
            pax.nationality,
            pax.ticketNo,
            pax.pnr,
            pax.visaNo,
            row.refNo,
            row.linkedInvNo,
            row.partyName,
            row.booking.hotelName,
            row.booking.airlineName,
            row.booking.flightNo,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!paxText.includes(q)) continue;
        }
        list.push({ pax, row });
      }
    }
    return list;
  }, [unifiedRows, search, categoryFilter, statusFilter, dateFrom, dateTo]);

  const kpis = useMemo(() => {
    const pkgCount = (biz.travelPackages || []).length;
    const busPkgCount = (biz.travelPackages || []).filter((p) => p.mode === 'by_bus').length;
    const airPkgCount = (biz.travelPackages || []).filter((p) => p.mode === 'by_air').length;
    let airlineCount = 0;
    let totalPax = 0;
    let totalBilled = 0;
    let totalBalance = 0;

    for (const row of unifiedRows) {
      if (row.status === 'Cancelled') continue;
      if (hasAirlineInfo(row.booking)) airlineCount += 1;
      totalPax +=
        row.booking.totalPax ||
        (row.booking.paxList || []).filter((p) => p.fullName.trim()).length;
      totalBilled += row.totalAmount || 0;
      totalBalance += Math.max(0, (row.totalAmount || 0) - (row.paidAmount || 0));
    }

    return {
      pkgCount,
      busPkgCount,
      airPkgCount,
      airlineCount,
      totalRecords: unifiedRows.length,
      totalPax,
      totalBilled,
      totalBalance,
    };
  }, [biz.travelPackages, unifiedRows]);

  const openNewEntryModal = (presetCategory: TravelServiceCategory = 'Travel Package') => {
    setEditingEntryId(null);
    setEntryForm({
      bookingNo: `TRV-${String((biz.travelBookings || []).length + 1).padStart(4, '0')}`,
      date: todayStr(),
      partyId: '',
      partyName: '',
      phone: '',
      firmId: firms[0]?.id || '',
      status: presetCategory === 'Airline Ticket' ? 'Ticketed' : 'Confirmed',
      totalAmount: 0,
      costAmount: 0,
      paidAmount: 0,
      portalId: '',
      portalTicketCost: 0,
      deductPortalBalance: true,
      booking: createEmptyTravelBooking(presetCategory),
    });
    setQuickRateEditing(false);
    setQuickDirectRate('');
    setEntryModalOpen(true);
  };

  const openQuickTopup = (preferredPortalId?: string) => {
    const portals = biz.travelAirlinePortals || [];
    const targetId =
      preferredPortalId && portals.some((p) => p.id === preferredPortalId)
        ? preferredPortalId
        : portals[0]?.id || '';
    setQuickTopupForm({
      portalId: targetId,
      date: todayStr(),
      amount: 0,
      paymentMethod: 'Bank Transfer',
      referenceNo: '',
      notes: '',
    });
    setQuickTopupOpen(true);
  };

  const submitQuickTopup = (ev: React.FormEvent) => {
    ev.preventDefault();
    const portal = (biz.travelAirlinePortals || []).find((p) => p.id === quickTopupForm.portalId);
    const amt = Number(quickTopupForm.amount) || 0;
    if (!portal || amt <= 0) return;

    onUpdateBiz((b) => {
      const portals = b.travelAirlinePortals || [];
      const target = portals.find((p) => p.id === portal.id);
      if (!target) return b;
      const newBal = roundPkgMoney((target.balance || 0) + amt, target.currency);
      const txn: TravelPortalTransaction = {
        id: uid(),
        portalId: target.id,
        portalName: target.portalName,
        date: quickTopupForm.date || todayStr(),
        kind: 'topup',
        currency: target.currency,
        amount: amt,
        referenceNo: quickTopupForm.referenceNo.trim() || undefined,
        paymentMethod: quickTopupForm.paymentMethod,
        balanceAfter: newBal,
        notes: quickTopupForm.notes.trim() || 'Quick topup from Quick Ticket',
        createdAt: new Date().toISOString(),
      };
      return {
        ...b,
        travelAirlinePortals: portals.map((p) =>
          p.id === target.id ? { ...p, balance: newBal } : p
        ),
        travelPortalTxns: [txn, ...(b.travelPortalTxns || [])],
      };
    });

    setEntryForm((prev) => ({
      ...prev,
      portalId: prev.portalId || portal.id,
    }));
    setQuickTopupOpen(false);
  };

  const openEditRow = (row: UnifiedTravelRow) => {
    requirePasscode(
      'Verify Passcode to Edit Travel Record',
      `Enter your edit/delete passcode to edit ${row.refNo} (${row.partyName}).`,
      'Unlock & Edit',
      () => {
        if (row.source === 'booking' && row.rawBooking) {
          const e = row.rawBooking;
          const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
          const matchedPortal = e.booking.airlinePortalId
            ? (biz.travelAirlinePortals || []).find((p) => p.id === e.booking.airlinePortalId)
            : undefined;
          const initPortalCost = matchedPortal
            ? roundPkgMoney(
                convertTravelCurrency(
                  e.costAmount || 0,
                  biz.currency,
                  matchedPortal.currency,
                  rates
                ),
                matchedPortal.currency
              )
            : e.costAmount || 0;
          setEditingEntryId(e.id);
          setEntryForm({
            bookingNo: e.bookingNo,
            date: e.date,
            partyId: e.partyId || '',
            partyName: e.partyName,
            phone: e.phone || '',
            firmId: e.firmId || firms[0]?.id || '',
            status: e.status,
            totalAmount: e.totalAmount,
            costAmount: e.costAmount || 0,
            paidAmount: e.paidAmount || 0,
            portalId: e.booking.airlinePortalId || '',
            portalTicketCost: initPortalCost,
            deductPortalBalance: false,
            linkedInvoiceId: e.linkedInvoiceId,
            linkedInvNo: e.linkedInvNo,
            booking: structuredClone(e.booking),
          });
          setEntryModalOpen(true);
        } else if (row.source === 'invoice' && row.linkedInvoice) {
          setTravelModalTarget({
            mode: 'invoice',
            invoiceId: row.linkedInvoice.id,
            partyName: row.partyName,
            initial: structuredClone(row.booking),
          });
        } else if (row.source === 'salesDoc' && row.rawSalesDoc) {
          setTravelModalTarget({
            mode: 'salesDoc',
            docId: row.rawSalesDoc.id,
            partyName: row.partyName,
            initial: structuredClone(row.booking),
          });
        }
      }
    );
  };

  const saveEntryRecord = (alsoCreateInvoice: boolean) => {
    const cleanPartyName = entryForm.partyName.trim() || 'Walk-in Passenger';
    const firmObj = firms.find((f) => f.id === entryForm.firmId);
    const id = editingEntryId || uid();
    const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;

    const selectedPortal = entryForm.portalId
      ? (biz.travelAirlinePortals || []).find((p) => p.id === entryForm.portalId)
      : undefined;

    const bookingPayload: TravelBookingDetails = structuredClone(entryForm.booking);
    bookingPayload.flightSector = formatAirSectorDisplay(bookingPayload.flightSector);
    bookingPayload.airlinePortalId = selectedPortal?.id || undefined;
    bookingPayload.airlinePortalName = selectedPortal?.portalName || undefined;

    const existingPax = bookingPayload.paxList || [];
    if (existingPax.length === 0 && cleanPartyName !== 'Walk-in Passenger') {
      bookingPayload.paxList = [
        {
          id: uid(),
          fullName: cleanPartyName,
          paxType: 'Adult',
          passportOrCnic: '',
          pnr: bookingPayload.pnrCode || '',
          ticketNo: bookingPayload.ticketNumber || '',
        },
      ];
    } else if (existingPax.length > 0 && !existingPax[0].fullName.trim() && cleanPartyName !== 'Walk-in Passenger') {
      bookingPayload.paxList = existingPax.map((px, idx) =>
        idx === 0
          ? {
              ...px,
              fullName: cleanPartyName,
              pnr: px.pnr || bookingPayload.pnrCode || '',
              ticketNo: px.ticketNo || bookingPayload.ticketNumber || '',
            }
          : px
      );
    }

    const paxDisplay =
      (bookingPayload.paxList || [])
        .map((px) => px.fullName.trim())
        .filter(Boolean)
        .join(', ') || cleanPartyName;

    const portalCostEntered = Number(entryForm.portalTicketCost) || 0;
    const effectiveCostInBiz =
      selectedPortal && portalCostEntered > 0
        ? roundPkgMoney(
            convertTravelCurrency(
              Math.max(
                0,
                portalCostEntered - computePortalCommission(selectedPortal, portalCostEntered)
              ),
              selectedPortal.currency,
              biz.currency,
              rates
            ),
            biz.currency
          )
        : Number(entryForm.costAmount) || 0;

    let nextLinkedId = entryForm.linkedInvoiceId;
    let nextLinkedNo = entryForm.linkedInvNo;

    const lines = buildTravelInvoiceLines(
      bookingPayload,
      entryForm.totalAmount,
      entryForm.queuedLines
    );
    const computedGrand =
      entryForm.totalAmount > 0
        ? Number(entryForm.totalAmount) || 0
        : lines.reduce((sum, l) => sum + l.total, 0);

    if (alsoCreateInvoice && !nextLinkedId) {
      const invId = uid();
      const invNo = getNextFormattedInvoiceNo(biz, 'sale');
      const paid = Math.min(computedGrand, Math.max(0, entryForm.paidAmount));
      const newInv: InvoiceRecord = {
        id: invId,
        invNo,
        type: 'sale',
        businessUnit: 'Travel Agency',
        date: entryForm.date || todayStr(),
        partyId: entryForm.partyId,
        partyName: cleanPartyName,
        phone: entryForm.phone || undefined,
        payMode: paid >= computedGrand && computedGrand > 0 ? 'cash' : 'credit',
        lines,
        subtotal: computedGrand,
        discount: 0,
        tax: 0,
        grandTotal: computedGrand,
        paidAmount: paid,
        status: computeDocumentPaymentStatus(computedGrand, paid, undefined, false) as
          | 'Paid'
          | 'Partial'
          | 'Unpaid',
        notes:
          bookingPayload.notes ||
          `${bookingPayload.serviceCategory} — ${entryForm.bookingNo}`,
        travelBooking: structuredClone(bookingPayload),
        firmId: firmObj?.id,
        firmName: firmObj?.name,
      };
      onSaveInvoice(newInv, true);
      nextLinkedId = invId;
      nextLinkedNo = invNo;
    }

    const record: TravelRecordEntry = {
      id,
      bookingNo: entryForm.bookingNo.trim() || `TRV-${id.slice(-4).toUpperCase()}`,
      date: entryForm.date || todayStr(),
      partyId: entryForm.partyId || undefined,
      partyName: cleanPartyName,
      phone: entryForm.phone || undefined,
      linkedInvoiceId: nextLinkedId,
      linkedInvNo: nextLinkedNo,
      firmId: firmObj?.id,
      firmName: firmObj?.name,
      totalAmount: computedGrand,
      costAmount: effectiveCostInBiz,
      paidAmount: Number(entryForm.paidAmount) || 0,
      status: entryForm.status,
      booking: structuredClone(bookingPayload),
      createdAt: new Date().toISOString(),
    };

    onUpdateBiz((b) => {
      const existing = b.travelBookings || [];
      const exists = existing.some((x) => x.id === id);
      const updatedBookings = exists
        ? existing.map((x) => (x.id === id ? record : x))
        : [record, ...existing];

      const updatedInvoices = nextLinkedId
        ? b.invoices.map((inv) =>
            inv.id === nextLinkedId
              ? { ...inv, travelBooking: structuredClone(bookingPayload) }
              : inv
          )
        : b.invoices;

      let nextPortals = b.travelAirlinePortals || [];
      let nextPortalTxns = b.travelPortalTxns || [];

      if (
        selectedPortal &&
        entryForm.deductPortalBalance &&
        portalCostEntered > 0
      ) {
        const targetPortal = nextPortals.find((p) => p.id === selectedPortal.id);
        if (targetPortal) {
          const costInPortalCur = roundPkgMoney(portalCostEntered, targetPortal.currency);
          const commInPortalCur = computePortalCommission(targetPortal, costInPortalCur);
          const netDeducted = roundPkgMoney(
            Math.max(0, costInPortalCur - commInPortalCur),
            targetPortal.currency
          );
          const newBal = roundPkgMoney(
            (targetPortal.balance || 0) - netDeducted,
            targetPortal.currency
          );
          const saleInPortalCur = roundPkgMoney(
            convertTravelCurrency(computedGrand, biz.currency, targetPortal.currency, rates),
            targetPortal.currency
          );
          nextPortals = nextPortals.map((p) =>
            p.id === targetPortal.id ? { ...p, balance: newBal } : p
          );
          const sectorStr = [bookingPayload.flightSector, bookingPayload.sector2]
            .filter(Boolean)
            .join(' / ');
          const portalTxn: TravelPortalTransaction = {
            id: uid(),
            portalId: targetPortal.id,
            portalName: targetPortal.portalName,
            date: entryForm.date || todayStr(),
            kind: 'ticket_issue',
            currency: targetPortal.currency,
            amount: costInPortalCur,
            commissionAmount: commInPortalCur,
            netCostAfterCommission: netDeducted,
            referenceNo: nextLinkedNo || record.bookingNo,
            airlineName: bookingPayload.airlineName || '',
            pnrCode: bookingPayload.pnrCode || '',
            ticketNumber: bookingPayload.ticketNumber || undefined,
            flightDate: bookingPayload.flightDate || entryForm.date || todayStr(),
            sector: sectorStr || undefined,
            partyName: paxDisplay,
            salePrice: saleInPortalCur,
            invoiceAmountBiz: computedGrand,
            invoiceCurrency: biz.currency,
            ticketStatus: 'Issued',
            balanceAfter: newBal,
            notes: nextLinkedNo
              ? `Quick Ticket · Invoice ${nextLinkedNo}`
              : `Quick Ticket · ${record.bookingNo}`,
            createdAt: new Date().toISOString(),
          };
          nextPortalTxns = [portalTxn, ...nextPortalTxns];
        }
      }

      return {
        ...b,
        travelBookings: updatedBookings,
        invoices: updatedInvoices,
        travelAirlinePortals: nextPortals,
        travelPortalTxns: nextPortalTxns,
      };
    });

    setEntryModalOpen(false);
    setEditingEntryId(null);
  };

  const handleCreateInvoiceForRow = (row: UnifiedTravelRow) => {
    if (row.linkedInvoice) {
      onPrintInvoice(row.linkedInvoice, 'Travel Tax Invoice');
      return;
    }
    const invId = uid();
    const invNo = getNextFormattedInvoiceNo(biz, 'sale');
    const lines = buildTravelInvoiceLines(row.booking, row.totalAmount);
    const total = row.totalAmount > 0 ? row.totalAmount : lines.reduce((s, l) => s + l.total, 0);
    const paid = Math.min(total, Math.max(0, row.paidAmount));
    const newInv: InvoiceRecord = {
      id: invId,
      invNo,
      type: 'sale',
      businessUnit: 'Travel Agency',
      date: row.date || todayStr(),
      partyId: row.partyId || '',
      partyName: row.partyName,
      phone: row.phone,
      payMode: paid >= total && total > 0 ? 'cash' : 'credit',
      lines,
      subtotal: total,
      discount: 0,
      tax: 0,
      grandTotal: total,
      paidAmount: paid,
      status: computeDocumentPaymentStatus(total, paid, undefined, false) as
        | 'Paid'
        | 'Partial'
        | 'Unpaid',
      notes: row.booking.notes || `${row.booking.serviceCategory} — ${row.refNo}`,
      travelBooking: structuredClone(row.booking),
      firmId: row.firmId,
      firmName: row.firmName,
    };

    onSaveInvoice(newInv, true);
    if (row.source === 'booking') {
      onUpdateBiz((b) => ({
        ...b,
        travelBookings: (b.travelBookings || []).map((tb) =>
          tb.id === row.sourceId
            ? { ...tb, linkedInvoiceId: invId, linkedInvNo: invNo }
            : tb
        ),
      }));
    }
  };

  const handlePrintTravelRow = (row: UnifiedTravelRow) => {
    if (row.linkedInvoice) {
      onPrintInvoice(row.linkedInvoice, 'Travel Agency Invoice');
      return;
    }
    const syntheticInvoice: InvoiceRecord = {
      id: row.sourceId,
      invNo: row.refNo,
      type: 'sale',
      date: row.date,
      partyId: row.partyId || '',
      partyName: row.partyName,
      phone: row.phone,
      payMode: row.paidAmount >= row.totalAmount ? 'cash' : 'credit',
      lines: buildTravelInvoiceLines(row.booking, row.totalAmount),
      subtotal: row.totalAmount,
      discount: 0,
      tax: 0,
      grandTotal: row.totalAmount,
      paidAmount: row.paidAmount,
      status:
        row.status === 'Cancelled'
          ? 'Cancelled'
          : row.paidAmount >= row.totalAmount
            ? 'Paid'
            : 'Unpaid',
      notes: row.booking.notes,
      travelBooking: row.booking,
      firmId: row.firmId,
      firmName: row.firmName,
    };
    onPrintInvoice(syntheticInvoice, 'Travel Booking & Itinerary');
  };

  const requestDeleteRow = (row: UnifiedTravelRow) => {
    if (row.linkedInvoiceId) {
      const lock = getInvoicePaymentLock(biz, row.linkedInvoiceId, row.linkedInvNo);
      if (lock.locked) {
        setLockMessage(
          `Invoice ${row.linkedInvNo || row.refNo} is linked to ${lock.count} Payment In/Out receipt(s) (${lock.receiptNos.join(', ')}). Linked invoices cannot be deleted.`
        );
        return;
      }
    }
    requirePasscode(
      'Verify Passcode to Delete Travel Record',
      `Enter your edit/delete passcode to delete ${row.refNo} (${row.partyName}).`,
      'Verify & Continue',
      () => setDeleteTarget(row)
    );
  };

  const confirmDeleteRow = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    if (target.source === 'booking') {
      onUpdateBiz((b) => ({
        ...b,
        travelBookings: (b.travelBookings || []).filter((x) => x.id !== target.sourceId),
      }));
    } else if (target.source === 'invoice') {
      onUpdateBiz((b) => ({
        ...b,
        invoices: b.invoices.map((inv) =>
          inv.id === target.sourceId ? { ...inv, travelBooking: undefined } : inv
        ),
      }));
    } else if (target.source === 'salesDoc') {
      onUpdateBiz((b) => ({
        ...b,
        salesDocs: (b.salesDocs || []).map((d) =>
          d.id === target.sourceId ? { ...d, travelBooking: undefined } : d
        ),
      }));
    }
    setDeleteTarget(null);
  };

  const selectedRow = useMemo(
    () => unifiedRows.find((r) => r.rowKey === selectedRowKey) || filteredRows[0] || null,
    [unifiedRows, selectedRowKey, filteredRows]
  );

  return (
    <div className="space-y-5">
      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Saved Packages</span>
            <Package className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono-num">
            {kpis.pkgCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {kpis.busPkgCount} By Bus · {kpis.airPkgCount} By Air
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Travel Invoices &amp; Bookings</span>
            <Building2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono-num">
            {kpis.totalRecords}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {kpis.totalPax} PAX registered
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Airline Tickets</span>
            <Plane className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono-num">
            {kpis.airlineCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">PNR &amp; ticket records</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Listed Sectors</span>
            <MapPin className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono-num">
            {sectorsList.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Custom routes ready</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Travel Billing</span>
            <Building2 className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-xl font-bold text-emerald-700 mt-1 font-mono-num">
            {formatCurrency(biz.currency, kpis.totalBilled)}
          </div>
          <div className="text-[11px] text-amber-700 mt-0.5 font-mono-num">
            Bal: {formatCurrency(biz.currency, kpis.totalBalance)}
          </div>
        </div>
      </div>

      {/* Action Header + Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'packages', label: 'Saved Packages', icon: <Package className="w-3.5 h-3.5" /> },
                { id: 'suppliers', label: 'Supplier Ledgers', icon: <Wallet className="w-3.5 h-3.5" /> },
                { id: 'portals', label: 'Airline Portals & Topups', icon: <CreditCard className="w-3.5 h-3.5" /> },
                { id: 'visa', label: 'Global Visa Consultancy', icon: <Globe2 className="w-3.5 h-3.5" /> },
                { id: 'all', label: 'Bookings & Invoices', icon: <Building2 className="w-3.5 h-3.5" /> },
                { id: 'airlines', label: 'Airline Tickets Record', icon: <Plane className="w-3.5 h-3.5" /> },
                { id: 'hotels', label: 'Hotels', icon: <Hotel className="w-3.5 h-3.5" /> },
                { id: 'transport', label: 'Bus & Transport', icon: <Car className="w-3.5 h-3.5" /> },
                { id: 'pax', label: 'PAX Manifest', icon: <Users className="w-3.5 h-3.5" /> },
              ] as { id: TravelTab; label: string; icon: React.ReactNode }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === t.id
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenReports && (
              <button
                type="button"
                onClick={() => onOpenReports('travel_report')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Reports &amp; P&amp;L</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSectorModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              <span>Manage Sectors</span>
            </button>
            <button
              type="button"
              onClick={() => openNewEntryModal('Airline Ticket')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plane className="w-3.5 h-3.5" />
              <span>Quick Ticket</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('visa');
                setVisaNewTriggerTick((t) => t + 1);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span>Global Visa Sale</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingPkg(null);
                setPkgModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Package</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        {activeTab !== 'visa' && (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
          <div
            className={
              activeTab === 'packages' || activeTab === 'suppliers' || activeTab === 'portals'
                ? 'md:col-span-5 relative'
                : 'md:col-span-2 relative'
            }
          >
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'packages'
                  ? 'Search Saved Packages by Name, By Bus / By Air, Sector, Hotel, Airline, PNR, Visa, Ziyarat...'
                  : activeTab === 'suppliers'
                    ? 'Search Supplier Bills by Visa / Bus / Hotel / Ziyarat Company, Invoice #, Package...'
                    : activeTab === 'portals'
                      ? 'Search Airline Portals, Topups, PNR, Sector, Passenger...'
                      : 'Search Invoice #, PNR, Ticket #, Hotel, Airline, PAX, Passport...'
              }
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          {activeTab !== 'packages' && activeTab !== 'suppliers' && activeTab !== 'portals' && (
            <>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | TravelServiceCategory)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="all">All Service Categories</option>
                <option value="Travel Package">Travel Package</option>
                <option value="Hotel">Hotel</option>
                <option value="Airline Ticket">Airline Ticket</option>
                <option value="Bus Ticket">Bus Ticket</option>
                <option value="Transport">Transport</option>
                <option value="Combined">All / Combined</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | UnifiedTravelRow['status'])
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Ticketed">Ticketed</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>

              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  title="From Date"
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-mono-num"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="To Date"
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-mono-num"
                />
              </div>
            </>
          )}
        </div>
        )}
      </div>

      {/* MAIN PAGE: SAVED PACKAGES */}
      {activeTab === 'packages' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Saved Travel Packages ({savedPackages.length})
              </h3>
              <p className="text-xs text-slate-500">
                Manage By Bus &amp; By Air packages with Visa, multiple Hotels, Ziyarat, internal Cost Price, and customer Sale Price.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingPkg(null);
                setPkgModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Package</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="text-left px-3 py-2.5 font-semibold">Package Name &amp; Mode</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Transport / Airline &amp; Sector</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Visa</th>
                      <th className="text-left px-3 py-2.5 font-semibold">Hotels &amp; Ziyarat</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Cost &amp; Sup. Bal</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Total Sale &amp; Profit</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {savedPackages.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-slate-500">
                      <div className="space-y-2">
                        <div className="font-semibold text-slate-700">
                          No travel packages saved yet
                        </div>
                        <p className="text-xs text-slate-400">
                          Create your first By Bus or By Air travel package with Visa, Hotels, Ziyarat, and Cost/Sale pricing.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPkg(null);
                            setPkgModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add First Package</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  savedPackages.map((pkg) => {
                    const pkgCur = pkg.displayCurrency || biz.currency;
                    const supPaid = pkg.totalPaidToSuppliers || 0;
                    const supBal = Math.max(0, (pkg.totalCostPrice || 0) - supPaid);
                    const margin = (pkg.totalSalePrice || 0) - (pkg.totalCostPrice || 0);
                    const totalNights = (pkg.hotels || []).reduce(
                      (s, h) => s + computeHotelRowTotals(h).nights,
                      0
                    );
                    const totalRooms = (pkg.hotels || []).reduce(
                      (s, h) => s + computeHotelRowTotals(h).rooms,
                      0
                    );
                    const busLegs = pkg.busLegs || [];
                    const airS1 =
                      pkg.sector1 || [pkg.sector1From, pkg.sector1To].filter(Boolean).join(' → ');
                    const airS2 =
                      pkg.sector2 || [pkg.sector2From, pkg.sector2To].filter(Boolean).join(' → ');
                    const headerTravelDate =
                      pkg.mode === 'by_bus'
                        ? busLegs[0]?.travelDate || pkg.travelDateFrom
                        : pkg.travelDateFrom;
                    const headerReturnDate =
                      pkg.mode === 'by_bus'
                        ? busLegs[busLegs.length - 1]?.returnDate || pkg.travelDateTo
                        : pkg.travelDateTo;

                    return (
                      <tr key={pkg.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900">{pkg.packageName}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                            {pkg.mode === 'by_bus' ? (
                              <>
                                <Bus className="w-3 h-3 text-emerald-600" />
                                <span className="font-semibold text-emerald-700">By Bus</span>
                              </>
                            ) : (
                              <>
                                <Plane className="w-3 h-3 text-sky-600" />
                                <span className="font-semibold text-sky-700">By Air</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">
                              {headerTravelDate || '—'}
                              {headerReturnDate ? ` → ${headerReturnDate}` : ''}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-2.5">
                          {pkg.mode === 'by_bus' ? (
                            busLegs.length > 0 ? (
                              <div className="space-y-1">
                                {busLegs.map((leg) => (
                                  <div key={leg.id}>
                                    <div className="font-semibold text-slate-800">
                                      {leg.sector || 'Bus Leg'}
                                      {leg.busCompanyName ? ` · ${leg.busCompanyName}` : ''}
                                    </div>
                                    <div className="text-[10px] text-slate-500 font-mono-num">
                                      {leg.travelDate || '—'}
                                      {leg.returnDate ? ` → ${leg.returnDate}` : ''}
                                      {leg.invoiceNo ? ` · Inv ${leg.invoiceNo}` : ''}
                                      {leg.totalSeats ? ` · ${leg.totalSeats} Seats` : ''} ·{' '}
                                      {formatTravelMoney(leg.currency || pkgCur, leg.salePrice || 0)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div>
                                <div className="font-semibold text-slate-800">
                                  {pkg.busCompanyName || 'Bus Coach'}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {[pkg.busSectorFrom, pkg.busSectorTo].filter(Boolean).join(' → ') ||
                                    '—'}
                                </div>
                              </div>
                            )
                          ) : (
                            <div>
                              <div className="font-semibold text-sky-800">
                                {pkg.airlineName || 'Airline'}{' '}
                                {pkg.pnrCode ? `· PNR ${pkg.pnrCode}` : ''}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {airS1 || '—'}
                                {airS2 ? ` / ${airS2}` : ''}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono-num">
                                {pkg.airlinePortalName ? `${pkg.airlinePortalName} · ` : ''}
                                PAX: {pkg.totalPax || 0} (A:{pkg.adultCount || 0} / C:
                                {pkg.childCount || 0} / I:{pkg.infantCount || 0})
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-800">
                            {pkg.applyVisaByUs ? `New: ${pkg.visaType}` : 'Already Have'}
                          </div>
                          {pkg.applyVisaByUs && (pkg.visaCompanyName || pkg.visaInvoiceNo) && (
                            <div className="text-[10px] text-slate-600">
                              {[
                                pkg.visaCompanyName,
                                pkg.visaInvoiceNo ? `Inv ${pkg.visaInvoiceNo}` : '',
                                pkg.totalVisas ? `${pkg.totalVisas} Visa` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            {pkg.applyVisaByUs
                              ? `Sale: ${formatTravelMoney(pkg.visaCurrency || pkgCur, pkg.visaSalePrice || 0)}`
                              : 'Client Own Visa'}
                          </div>
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800">
                            {pkg.hotels?.length || 0} Hotel(s) · {totalRooms} Rm · {totalNights} Nights
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                            {(pkg.hotels || [])
                              .map((h) => {
                                const hc = computeHotelRowTotals(h);
                                return `${h.hotelName || h.city}${h.companyName ? ` [${h.companyName}]` : ''} (${hc.rooms}R×${hc.nights}N)`;
                              })
                              .join(', ') || 'No hotels'}
                          </div>
                          {pkg.ziyaratType !== 'None' && (
                            <div className="text-[10px] text-teal-700 font-semibold">
                              Ziyarat: {pkg.ziyaratType}
                              {pkg.ziyaratCompanyName ? ` · ${pkg.ziyaratCompanyName}` : ''}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono-num">
                          <div className="font-semibold text-slate-700">
                            {formatTravelMoney(pkgCur, pkg.totalCostPrice || 0)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Paid: {formatTravelMoney(pkgCur, supPaid)}
                          </div>
                          {supBal > 0 && (
                            <div className="text-[10px] text-amber-700 font-semibold">
                              Bal: {formatTravelMoney(pkgCur, supBal)}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono-num">
                          <div className="font-bold text-emerald-700">
                            {formatTravelMoney(pkgCur, pkg.totalSalePrice || 0)}
                          </div>
                          <div
                            className={`text-[10px] font-semibold ${
                              margin >= 0 ? 'text-slate-700' : 'text-rose-600'
                            }`}
                          >
                            Profit: {formatTravelMoney(pkgCur, margin)}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openCreateInvoiceFromPackage(pkg)}
                              title="Create Customer Sale Invoice (Sale Price Only)"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                            >
                              <FilePlus2 className="w-3.5 h-3.5" />
                              <span>Create Invoice</span>
                            </button>
                            <button
                              type="button"
                              title="Duplicate Package"
                              onClick={() => {
                                const copy: TravelPackageRecord = {
                                  ...structuredClone(pkg),
                                  id: uid(),
                                  packageName: `${pkg.packageName} (Copy)`,
                                  createdAt: new Date().toISOString(),
                                };
                                handleSavePackage(copy);
                              }}
                              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Edit Package"
                              onClick={() =>
                                requirePasscode(
                                  'Verify Passcode to Edit Package',
                                  `Enter your passcode to edit "${pkg.packageName}".`,
                                  'Unlock & Edit',
                                  () => {
                                    setEditingPkg(pkg);
                                    setPkgModalOpen(true);
                                  }
                                )
                              }
                              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete Package"
                              onClick={() =>
                                requirePasscode(
                                  'Verify Passcode to Delete Package',
                                  `Enter your passcode to delete "${pkg.packageName}".`,
                                  'Verify & Delete',
                                  () => setPkgDeleteTarget(pkg)
                                )
                              }
                              className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'suppliers' ? (
        <TravelSuppliersTab biz={biz} search={search} onUpdateBiz={onUpdateBiz} />
      ) : activeTab === 'portals' ? (
        <TravelPortalsTab biz={biz} search={search} onUpdateBiz={onUpdateBiz} />
      ) : activeTab === 'visa' ? (
        <TravelVisaConsultancyTab
          biz={biz}
          search={search}
          externalOpenNewTick={visaNewTriggerTick}
          onUpdateBiz={onUpdateBiz}
          onSaveInvoice={onSaveInvoice}
          onPrintInvoice={onPrintInvoice}
        />
      ) : activeTab === 'pax' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Complete PAX / Passenger Manifest ({paxRows.length})
              </h3>
              <p className="text-xs text-slate-500">
                Every passenger across all travel packages, hotels, airline tickets, and invoices.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="text-left px-3 py-2.5 font-semibold">Passenger (PAX)</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Type</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Passport / CNIC</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Visa / Nationality</th>
                  <th className="text-left px-3 py-2.5 font-semibold">PNR / Ticket #</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Seat</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Invoice / Ref #</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Hotel / Airline</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Travel Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paxRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-10 text-slate-400">
                      No passenger records match your current filters.
                    </td>
                  </tr>
                ) : (
                  paxRows.map(({ pax, row }) => (
                    <tr key={`${row.rowKey}:${pax.id}`} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {pax.fullName || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{pax.paxType}</td>
                      <td className="px-3 py-2.5 font-mono-num text-slate-700">
                        <div>{pax.passportOrCnic || '—'}</div>
                        {pax.passportExpiry && (
                          <div className="text-[10px] text-slate-400">
                            Exp: {pax.passportExpiry}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        <div>{pax.visaNo ? `Visa: ${pax.visaNo}` : '—'}</div>
                        {pax.nationality && (
                          <div className="text-[10px] text-slate-400">{pax.nationality}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num">
                        <div className="font-semibold text-emerald-700">
                          {pax.pnr || row.booking.pnrCode || '—'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {pax.ticketNo || row.booking.ticketNumber || ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-slate-700">
                        {pax.seatNo || row.booking.busSeatNo || '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num font-semibold text-slate-800">
                        {row.linkedInvNo || row.refNo}
                        <div className="text-[10px] text-slate-400 font-sans">
                          {row.partyName}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {row.booking.hotelName && (
                          <div className="truncate max-w-[160px]">
                            Hotel: {row.booking.hotelName}
                          </div>
                        )}
                        {(row.booking.airlineName || row.booking.flightNo) && (
                          <div className="text-[10px] text-sky-700 truncate max-w-[160px]">
                            {[row.booking.airlineName, row.booking.flightNo]
                              .filter(Boolean)
                              .join(' ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-slate-600">
                        {row.booking.flightDate || row.booking.departureDate || row.date}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'airlines' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Airline Tickets Record ({filteredRows.length})
              </h3>
              <p className="text-xs text-slate-500">
                Track airline bookings, PNRs, ticket numbers, sectors, PAX breakdown, portal
                commissions, changes, and cancellations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('portals')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Portals, Changes &amp; Refunds</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="text-left px-3 py-2.5 font-semibold">Date / Invoice #</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Customer / Party</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Airline &amp; Flight</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Sector(s) &amp; Date</th>
                  <th className="text-left px-3 py-2.5 font-semibold">PNR &amp; Ticket #</th>
                  <th className="text-left px-3 py-2.5 font-semibold">PAX Details</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Sale Total</th>
                  <th className="text-center px-3 py-2.5 font-semibold">Status</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-10 text-slate-400">
                      No airline ticket records found.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const b = row.booking;
                    const paxNames = (b.paxList || [])
                      .map((p) => p.fullName.trim())
                      .filter(Boolean);
                    const payLock = row.linkedInvoiceId
                      ? getInvoicePaymentLock(biz, row.linkedInvoiceId, row.linkedInvNo)
                      : { locked: false };
                    return (
                      <tr
                        key={row.rowKey}
                        onClick={() => setSelectedRowKey(row.rowKey)}
                        className="hover:bg-slate-50/70 cursor-pointer"
                      >
                        <td className="px-3 py-2.5 font-mono-num">
                          <div className="font-bold text-slate-900">
                            {row.linkedInvNo || row.refNo}
                          </div>
                          <div className="text-[10px] text-slate-500">{row.date}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">{row.partyName}</div>
                          {row.phone && (
                            <div className="text-[10px] text-slate-500 font-mono-num">
                              {row.phone}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-sky-800">
                            {b.airlineName || '—'} {b.flightNo ? `(${b.flightNo})` : ''}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {b.cabinClass || 'Economy'} {b.baggage ? `· ${b.baggage}` : ''}
                            {b.airlinePortalName ? ` · ${b.airlinePortalName}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800">
                            {b.flightSector ||
                              (b.origin || b.destination
                                ? `${b.origin || '?'} → ${b.destination || '?'}`
                                : '—')}
                            {b.sector2 ? ` / ${b.sector2}` : ''}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num">
                            {b.flightDate || b.departureDate || '—'} {b.flightTime || ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono-num">
                          <div className="font-bold text-emerald-700">{b.pnrCode || '—'}</div>
                          <div className="text-[10px] text-slate-600">
                            {b.ticketNumber || '—'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800">
                            {b.totalPax || paxNames.length} PAX
                            {b.adultCount !== undefined
                              ? ` (A:${b.adultCount} C:${b.childCount || 0} I:${b.infantCount || 0})`
                              : ''}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate max-w-[160px]">
                            {paxNames.join(', ') || '—'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num font-bold text-slate-900">
                          {formatCurrency(biz.currency, row.totalAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {(() => {
                            const portalTxn = (biz.travelPortalTxns || []).find(
                              (tx) =>
                                tx.kind === 'ticket_issue' &&
                                ((b.pnrCode && tx.pnrCode === b.pnrCode) ||
                                  (row.linkedInvNo && tx.referenceNo === row.linkedInvNo))
                            );
                            return (
                              <div>
                                <span className={`text-[11px] font-semibold ${STATUS_TEXT[row.status]}`}>
                                  {row.status}
                                </span>
                                {portalTxn?.ticketStatus && portalTxn.ticketStatus !== 'Issued' && (
                                  <div
                                    className={`text-[10px] font-semibold ${
                                      portalTxn.ticketStatus === 'Cancelled'
                                        ? 'text-rose-600'
                                        : 'text-amber-700'
                                    }`}
                                  >
                                    {portalTxn.ticketStatus}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td
                          className="px-3 py-2.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            {!row.linkedInvoice && (
                              <button
                                type="button"
                                title="Create Sale Invoice"
                                onClick={() => handleCreateInvoiceForRow(row)}
                                className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                <FilePlus2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Print Ticket / Invoice"
                              onClick={() => handlePrintTravelRow(row)}
                              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Edit"
                              onClick={() => openEditRow(row)}
                              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title={payLock.locked ? 'Payment Linked (Locked)' : 'Delete'}
                              onClick={() => requestDeleteRow(row)}
                              className={`p-1.5 rounded-md cursor-pointer ${
                                payLock.locked
                                  ? 'text-amber-600 bg-amber-50'
                                  : 'text-rose-600 hover:bg-rose-50'
                              }`}
                            >
                              {payLock.locked ? (
                                <Lock className="w-3.5 h-3.5" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeTab === 'hotels'
                    ? 'Hotels'
                    : activeTab === 'transport'
                      ? 'Bus Tickets & Transport'
                      : 'Travel Agency Invoices & Bookings'}{' '}
                  ({filteredRows.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Select any row to inspect Hotel stays, Airline/Bus sectors, Visa, Ziyarat, and PAX details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openNewEntryModal('Travel Package')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Manual Booking</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-semibold">Invoice / Ref #</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Party / Customer</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Package / Hotels</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Flight / Bus</th>
                    <th className="text-center px-3 py-2.5 font-semibold">PAX</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Amount</th>
                    <th className="text-center px-3 py-2.5 font-semibold">Status</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-slate-400">
                        No travel bookings or invoices found. Create an invoice from Saved Packages or Sales.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const b = row.booking;
                      const paxCount =
                        b.totalPax ||
                        (b.paxList || []).filter((p) => p.fullName.trim()).length;
                      const isSel = selectedRow?.rowKey === row.rowKey;
                      const payLock = row.linkedInvoiceId
                        ? getInvoicePaymentLock(biz, row.linkedInvoiceId, row.linkedInvNo)
                        : { locked: false };
                      const hotelDisplay =
                        b.hotels && b.hotels.length > 0
                          ? b.hotels.map((h) => h.hotelName || h.city).join(' + ')
                          : b.hotelName || b.packageName || '—';
                      return (
                        <tr
                          key={row.rowKey}
                          onClick={() => setSelectedRowKey(row.rowKey)}
                          className={`cursor-pointer transition-colors ${
                            isSel ? 'bg-emerald-50/70' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className="px-3 py-2.5 font-mono-num">
                            <div className="font-bold text-slate-900">
                              {row.linkedInvNo || row.refNo}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {row.date} · {b.packageMode === 'by_bus' ? 'By Bus' : b.packageMode === 'by_air' ? 'By Air' : b.serviceCategory}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{row.partyName}</div>
                            {row.phone && (
                              <div className="text-[10px] text-slate-500 font-mono-num">
                                {row.phone}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-800 truncate max-w-[190px]">
                              {b.packageName || hotelDisplay}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate max-w-[190px]">
                              {hotelDisplay}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            {b.airlineName || b.flightNo || b.pnrCode ? (
                              <div className="text-sky-800 font-medium truncate max-w-[170px]">
                                {[b.airlineName, b.flightNo, b.pnrCode].filter(Boolean).join(' · ')}
                              </div>
                            ) : null}
                            {b.busOperator || b.busRoute ? (
                              <div className="text-teal-700 text-[10px] truncate max-w-[170px]">
                                Bus: {[b.busOperator, b.busRoute].filter(Boolean).join(' · ')}
                              </div>
                            ) : null}
                            {!b.airlineName &&
                              !b.flightNo &&
                              !b.pnrCode &&
                              !b.busOperator &&
                              !b.busRoute && <span className="text-slate-400">—</span>}
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono-num font-semibold text-slate-700">
                            {paxCount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num">
                            <div className="font-bold text-slate-900">
                              {formatCurrency(biz.currency, row.totalAmount)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Bal:{' '}
                              {formatCurrency(
                                biz.currency,
                                Math.max(0, row.totalAmount - row.paidAmount)
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`text-[11px] font-semibold ${STATUS_TEXT[row.status]}`}>
                              {row.status}
                            </span>
                          </td>
                          <td
                            className="px-3 py-2.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              {!row.linkedInvoice && (
                                <button
                                  type="button"
                                  title="Create Sale Invoice"
                                  onClick={() => handleCreateInvoiceForRow(row)}
                                  className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                >
                                  <FilePlus2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Print Invoice / Itinerary"
                                onClick={() => handlePrintTravelRow(row)}
                                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Edit Travel Details"
                                onClick={() => openEditRow(row)}
                                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title={payLock.locked ? 'Payment Linked (Locked)' : 'Delete'}
                                onClick={() => requestDeleteRow(row)}
                                className={`p-1.5 rounded-md cursor-pointer ${
                                  payLock.locked
                                    ? 'text-amber-600 bg-amber-50'
                                    : 'text-rose-600 hover:bg-rose-50'
                                }`}
                              >
                                {payLock.locked ? (
                                  <Lock className="w-3.5 h-3.5" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Detail Inspector */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4 h-fit">
            {!selectedRow ? (
              <div className="text-center py-12 text-xs text-slate-400">
                Select any booking or invoice to inspect complete Hotel, Airline, Bus, Visa, Ziyarat, and PAX details.
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-700">
                      {selectedRow.booking.packageMode === 'by_bus'
                        ? 'By Bus Package'
                        : selectedRow.booking.packageMode === 'by_air'
                          ? 'By Air Package'
                          : selectedRow.booking.serviceCategory}
                    </div>
                    <h4 className="text-base font-bold text-slate-900">
                      {selectedRow.linkedInvNo || selectedRow.refNo}
                    </h4>
                    <div className="text-xs text-slate-500">
                      {selectedRow.partyName} · {selectedRow.date}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePrintTravelRow(selectedRow)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditRow(selectedRow)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>

                {(selectedRow.booking.packageName ||
                  selectedRow.booking.visaType ||
                  selectedRow.booking.ziyaratType) && (
                  <div className="border-b border-slate-100 pb-3 space-y-1 text-xs">
                    <div className="font-bold text-slate-800">Package, Visa &amp; Ziyarat</div>
                    <div className="text-slate-700">
                      {selectedRow.booking.packageName || 'Custom Itinerary'}
                    </div>
                    {selectedRow.booking.visaType && (
                      <div className="text-slate-600">
                        Visa: {selectedRow.booking.visaType} (
                        {selectedRow.booking.applyVisaByUs ? 'New Visa by Agency' : 'Already Have'}
                        {selectedRow.booking.visaCompanyName
                          ? ` · ${selectedRow.booking.visaCompanyName}`
                          : ''}
                        )
                      </div>
                    )}
                    {selectedRow.booking.ziyaratType &&
                      selectedRow.booking.ziyaratType !== 'None' && (
                        <div className="text-teal-700 font-medium">
                          Ziyarat: {selectedRow.booking.ziyaratType}
                        </div>
                      )}
                  </div>
                )}

                {((selectedRow.booking.hotels && selectedRow.booking.hotels.length > 0) ||
                  selectedRow.booking.hotelName) && (
                  <div className="border-b border-slate-100 pb-3 space-y-1.5 text-xs">
                    <div className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Hotel className="w-3.5 h-3.5 text-amber-600" />
                      <span>Hotels</span>
                    </div>
                    {selectedRow.booking.hotels && selectedRow.booking.hotels.length > 0 ? (
                      selectedRow.booking.hotels.map((h, i) => (
                        <div key={h.id || i} className="text-slate-700">
                          <div className="font-semibold">
                            {i + 1}. {h.hotelName} ({h.city})
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            {h.roomType} · {h.totalNights} Nights ({h.checkIn || '—'} →{' '}
                            {h.checkOut || '—'})
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-slate-700">
                        {selectedRow.booking.hotelName}
                        {selectedRow.booking.hotelCity
                          ? ` (${selectedRow.booking.hotelCity})`
                          : ''}
                      </div>
                    )}
                  </div>
                )}

                {(selectedRow.booking.airlineName ||
                  selectedRow.booking.pnrCode ||
                  (selectedRow.booking.busLegs && selectedRow.booking.busLegs.length > 0) ||
                  selectedRow.booking.busOperator) && (
                  <div className="border-b border-slate-100 pb-3 space-y-1 text-xs">
                    <div className="font-bold text-slate-800">Transport / Flight</div>
                    {selectedRow.booking.airlineName && (
                      <div className="text-slate-700">
                        {selectedRow.booking.airlineName}{' '}
                        {selectedRow.booking.pnrCode ? `· PNR: ${selectedRow.booking.pnrCode}` : ''}
                      </div>
                    )}
                    {selectedRow.booking.flightSector && (
                      <div className="text-[11px] text-slate-500">
                        {selectedRow.booking.flightSector}
                        {selectedRow.booking.sector2 ? ` / ${selectedRow.booking.sector2}` : ''}
                      </div>
                    )}
                    {selectedRow.booking.busLegs && selectedRow.booking.busLegs.length > 0 ? (
                      <div className="space-y-1">
                        {selectedRow.booking.busLegs.map((leg, i) => (
                          <div key={leg.id || i} className="text-slate-700">
                            <span className="font-semibold">
                              Bus #{i + 1}: {leg.sector || '—'}
                            </span>
                            {leg.busCompanyName ? ` · ${leg.busCompanyName}` : ''}
                            {(leg.travelDate || leg.returnDate) && (
                              <div className="text-[10px] text-slate-500 font-mono-num">
                                {leg.travelDate || '—'}
                                {leg.returnDate ? ` → ${leg.returnDate}` : ''}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      selectedRow.booking.busOperator && (
                        <div className="text-slate-700">
                          Bus: {selectedRow.booking.busOperator} ({selectedRow.booking.busRoute || '—'})
                        </div>
                      )
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-600" />
                      <span>PAX List ({(selectedRow.booking.paxList || []).length})</span>
                    </span>
                    {!selectedRow.linkedInvoice && (
                      <button
                        type="button"
                        onClick={() => handleCreateInvoiceForRow(selectedRow)}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        + Create Sale Invoice
                      </button>
                    )}
                  </div>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {(selectedRow.booking.paxList || []).map((p, idx) => (
                      <div
                        key={p.id || idx}
                        className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs bg-slate-50/50"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {idx + 1}. {p.fullName || 'Unnamed PAX'}
                          </span>
                          <span className="text-[10px] text-slate-600">{p.paxType}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {[
                            p.passportOrCnic ? `PP/ID: ${p.passportOrCnic}` : '',
                            p.ticketNo ? `Tkt: ${p.ticketNo}` : '',
                            p.pnr ? `PNR: ${p.pnr}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'No document details'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Internal Services, Suppliers & Profit Summary (Never shown on customer invoice) */}
                {(() => {
                  const linkedPkg = selectedRow.booking.packageId
                    ? (biz.travelPackages || []).find((p) => p.id === selectedRow.booking.packageId)
                    : undefined;
                  const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
                  const supCost =
                    selectedRow.costAmount > 0
                      ? selectedRow.costAmount
                      : linkedPkg
                        ? roundPkgMoney(
                            convertTravelCurrency(
                              linkedPkg.totalCostPrice || 0,
                              linkedPkg.displayCurrency || biz.currency,
                              biz.currency,
                              rates
                            ),
                            biz.currency
                          )
                        : 0;
                  const supPaid =
                    linkedPkg
                      ? roundPkgMoney(
                          convertTravelCurrency(
                            linkedPkg.totalPaidToSuppliers || 0,
                            linkedPkg.displayCurrency || biz.currency,
                            biz.currency,
                            rates
                          ),
                          biz.currency
                        )
                      : selectedRow.supplierPaidAmount || 0;
                  const supBal = Math.max(0, supCost - supPaid);
                  const netProfit = (selectedRow.totalAmount || 0) - supCost;

                  const visaCo = selectedRow.booking.visaCompanyName || linkedPkg?.visaCompanyName;
                  const busCos = Array.from(
                    new Set(
                      [
                        ...(selectedRow.booking.busLegs || []).map((l) => l.busCompanyName),
                        selectedRow.booking.busOperator || '',
                        ...(linkedPkg?.busLegs || []).map((l) => l.busCompanyName),
                      ].filter(Boolean)
                    )
                  ).join(', ');
                  const hotelCos = Array.from(
                    new Set(
                      [
                        ...(selectedRow.booking.hotels || []).map((h) => h.companyName || h.hotelName),
                        ...(linkedPkg?.hotels || []).map((h) => h.companyName || h.hotelName),
                      ].filter(Boolean)
                    )
                  ).join(', ');
                  const portalOrAir =
                    selectedRow.booking.airlinePortalName ||
                    linkedPkg?.airlinePortalName ||
                    selectedRow.booking.airlineName;
                  const ziyaratCo =
                    selectedRow.booking.ziyaratCompanyName || linkedPkg?.ziyaratCompanyName;

                  return (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Services, Suppliers &amp; Profit (Internal)</span>
                        </span>
                      </div>
                      <div className="space-y-1 text-[11px] text-slate-700">
                        {visaCo && (
                          <div>
                            <span className="text-slate-500">Visa Co:</span>{' '}
                            <strong className="text-slate-900">{visaCo}</strong>
                            {selectedRow.booking.visaInvoiceNo
                              ? ` (Inv ${selectedRow.booking.visaInvoiceNo})`
                              : ''}
                          </div>
                        )}
                        {busCos && (
                          <div>
                            <span className="text-slate-500">Bus Co:</span>{' '}
                            <strong className="text-slate-900">{busCos}</strong>
                          </div>
                        )}
                        {hotelCos && (
                          <div>
                            <span className="text-slate-500">Hotels / Co:</span>{' '}
                            <strong className="text-slate-900">{hotelCos}</strong>
                          </div>
                        )}
                        {portalOrAir && (
                          <div>
                            <span className="text-slate-500">Airline / Portal:</span>{' '}
                            <strong className="text-slate-900">{portalOrAir}</strong>
                          </div>
                        )}
                        {ziyaratCo && (
                          <div>
                            <span className="text-slate-500">Ziyarat Co:</span>{' '}
                            <strong className="text-slate-900">{ziyaratCo}</strong>
                          </div>
                        )}
                        {!visaCo && !busCos && !hotelCos && !portalOrAir && !ziyaratCo && (
                          <div className="text-slate-400">
                            No supplier company names linked yet.
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-200/70 font-mono-num">
                        <div>
                          <div className="text-[10px] text-slate-500">Customer Sale</div>
                          <div className="font-bold text-slate-900">
                            {formatCurrency(biz.currency, selectedRow.totalAmount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Supplier Cost</div>
                          <div className="font-bold text-slate-800">
                            {formatCurrency(biz.currency, supCost)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Paid to Suppliers</div>
                          <div className="font-semibold text-emerald-700">
                            {formatCurrency(biz.currency, supPaid)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Supplier Balance</div>
                          <div className="font-semibold text-amber-700">
                            {formatCurrency(biz.currency, supBal)}
                          </div>
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-emerald-200/70 flex items-center justify-between font-mono-num">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Net Profit (Sale − Cost)
                        </span>
                        <span
                          className={`text-sm font-bold ${
                            netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(biz.currency, netProfit)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Package Modal */}
      <TravelPackageModal
        open={pkgModalOpen}
        currency={biz.currency}
        initialPackage={editingPkg}
        sectors={sectorsList}
        airlinePortals={biz.travelAirlinePortals || []}
        exchangeRates={biz.travelExchangeRates}
        onUpdateExchangeRates={(rates) =>
          onUpdateBiz((b) => ({ ...b, travelExchangeRates: rates }))
        }
        onAddSector={handleAddSector}
        onSave={handleSavePackage}
        onClose={() => {
          setPkgModalOpen(false);
          setEditingPkg(null);
        }}
      />

      {/* Manage Sectors Modal — Single Column "New Sector" */}
      {sectorModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">Manage Travel Sectors</h3>
              </div>
              <button
                type="button"
                onClick={() => setSectorModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block font-semibold text-slate-700 mb-1">New Sector</label>
                  <input
                    type="text"
                    value={newSectorInput}
                    onChange={(e) => setNewSectorInput(e.target.value)}
                    placeholder="e.g. MCT-MAK-MED-MCT or MCT-MAK"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!newSectorInput.trim()) return;
                    handleAddSector(newSectorInput.trim().toUpperCase());
                    setNewSectorInput('');
                  }}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer whitespace-nowrap"
                >
                  Add Sector
                </button>
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {sectorsList.map((sec) => (
                  <div
                    key={sec}
                    className="px-3 py-2 flex items-center justify-between hover:bg-slate-50"
                  >
                    <span className="font-medium text-slate-800">{sec}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSector(sec)}
                      className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove Sector"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setSectorModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Sale Invoice from Package Modal (Sale Price ONLY — No Cost Price) */}
      {pkgInvoiceTarget &&
        (() => {
          const pkgRates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
          const convertedInvTotal = roundPkgMoney(
            buildInvoiceLinesFromPackage(pkgInvoiceTarget, biz.currency, pkgRates).reduce(
              (s, l) => s + l.total,
              0
            ),
            biz.currency
          );
          const pkgDisplayCur = pkgInvoiceTarget.displayCurrency || biz.currency;
          return (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
              <form
                onSubmit={submitInvoiceFromPackage}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Create Sale Invoice — {pkgInvoiceTarget.packageName}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Customer invoice includes Sale Prices only ({formatCurrency(biz.currency, convertedInvTotal)}
                      {pkgDisplayCur !== biz.currency
                        ? ` · ${formatTravelMoney(pkgDisplayCur, pkgInvoiceTarget.totalSalePrice)}`
                        : ''}
                      ). Cost price is never shown.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPkgInvoiceTarget(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Customer / Party *
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={pkgInvForm.partyId}
                      onChange={(e) => {
                        const p = biz.parties.find((x) => x.id === e.target.value);
                        setPkgInvForm((prev) => ({
                          ...prev,
                          partyId: e.target.value,
                          partyName: p ? p.name : prev.partyName,
                          phone: p?.phone || prev.phone,
                        }));
                      }}
                      className="w-1/2 px-3 py-2 rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="">-- Saved Party --</option>
                      {biz.parties
                        .filter((p) => p.type !== 'supplier')
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                    <input
                      type="text"
                      value={pkgInvForm.partyName}
                      onChange={(e) =>
                        setPkgInvForm((prev) => ({ ...prev, partyName: e.target.value }))
                      }
                      placeholder="Customer / Lead PAX Name"
                      className="w-1/2 px-3 py-2 rounded-lg border border-slate-200"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Invoice Date</label>
                  <input
                    type="date"
                    value={pkgInvForm.date}
                    onChange={(e) =>
                      setPkgInvForm((prev) => ({ ...prev, date: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={pkgInvForm.phone}
                    onChange={(e) =>
                      setPkgInvForm((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    placeholder="03XX-XXXXXXX"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={pkgInvForm.payMode}
                    onChange={(e) =>
                      setPkgInvForm((prev) => ({
                        ...prev,
                        payMode: e.target.value as 'cash' | 'credit',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="credit">Credit / Partial Payment</option>
                    <option value="cash">Cash (Full Paid)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Received Amount ({biz.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={pkgInvForm.payMode === 'cash'}
                    value={
                      pkgInvForm.payMode === 'cash'
                        ? convertedInvTotal
                        : pkgInvForm.paidAmount
                    }
                    onChange={(e) =>
                      setPkgInvForm((prev) => ({
                        ...prev,
                        paidAmount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num disabled:bg-slate-100"
                  />
                </div>
              </div>

              {pkgInvoiceTarget.mode === 'by_air' &&
                pkgInvoiceTarget.airlinePortalId &&
                Number(pkgInvoiceTarget.ticketCostPrice) > 0 &&
                (() => {
                  const pt = (biz.travelAirlinePortals || []).find(
                    (p) => p.id === pkgInvoiceTarget.airlinePortalId
                  );
                  const pkgAirCur = pkgInvoiceTarget.airlineCurrency || pkgDisplayCur;
                  const ptCost = pt
                    ? roundPkgMoney(
                        convertTravelCurrency(
                          Number(pkgInvoiceTarget.ticketCostPrice) || 0,
                          pkgAirCur,
                          pt.currency,
                          pkgRates
                        ),
                        pt.currency
                      )
                    : Number(pkgInvoiceTarget.ticketCostPrice) || 0;
                  const ptComm = pt ? computePortalCommission(pt, ptCost) : 0;
                  return (
                    <label className="flex items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pkgInvForm.deductPortalBalance}
                        onChange={(e) =>
                          setPkgInvForm((prev) => ({
                            ...prev,
                            deductPortalBalance: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-xs text-sky-900">
                        Deduct ticket cost (
                        <strong className="font-mono-num">
                          {formatTravelMoney(
                            pt?.currency || pkgAirCur,
                            ptCost
                          )}
                        </strong>
                        ){' '}
                        {ptComm > 0 ? (
                          <span className="text-emerald-800 font-semibold">
                            + auto-credit{' '}
                            <span className="font-mono-num">
                              {formatTravelMoney(pt?.currency || pkgAirCur, ptComm)}
                            </span>{' '}
                            commission{' '}
                          </span>
                        ) : null}
                        from Airline Portal{' '}
                        <strong>{pkgInvoiceTarget.airlinePortalName || 'Wallet'}</strong> balance
                      </span>
                    </label>
                  );
                })()}

              {/* PAX Names Quick Entry */}
              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    Passengers (PAX) ({pkgInvForm.paxList.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPkgInvForm((prev) => ({
                        ...prev,
                        paxList: [
                          ...prev.paxList,
                          {
                            id: uid(),
                            fullName: '',
                            paxType: 'Adult',
                            passportOrCnic: '',
                            pnr: pkgInvoiceTarget.pnrCode || '',
                          },
                        ],
                      }))
                    }
                    className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    + Add PAX
                  </button>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {pkgInvForm.paxList.map((px, i) => (
                    <div key={px.id} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={px.fullName}
                        onChange={(e) =>
                          setPkgInvForm((prev) => ({
                            ...prev,
                            paxList: prev.paxList.map((x) =>
                              x.id === px.id ? { ...x, fullName: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder={`PAX #${i + 1} Full Name`}
                        className="col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200"
                      />
                      <select
                        value={px.paxType}
                        onChange={(e) =>
                          setPkgInvForm((prev) => ({
                            ...prev,
                            paxList: prev.paxList.map((x) =>
                              x.id === px.id
                                ? { ...x, paxType: e.target.value as TravelPaxRecord['paxType'] }
                                : x
                            ),
                          }))
                        }
                        className="col-span-3 px-2 py-1.5 rounded-lg border border-slate-200 bg-white"
                      >
                        <option value="Adult">Adult</option>
                        <option value="Child">Child</option>
                        <option value="Infant">Infant</option>
                      </select>
                      <input
                        type="text"
                        value={px.passportOrCnic}
                        onChange={(e) =>
                          setPkgInvForm((prev) => ({
                            ...prev,
                            paxList: prev.paxList.map((x) =>
                              x.id === px.id ? { ...x, passportOrCnic: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="Passport / CNIC"
                        className="col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPkgInvForm((prev) => ({
                            ...prev,
                            paxList: prev.paxList.filter((x) => x.id !== px.id),
                          }))
                        }
                        className="col-span-1 p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="text-xs">
                <span className="text-slate-500">Invoice Total (Sale Price): </span>
                <strong className="font-mono-num text-emerald-700 text-sm">
                  {formatCurrency(biz.currency, convertedInvTotal)}
                </strong>
                {pkgDisplayCur !== biz.currency && (
                  <span className="text-[11px] text-slate-500 ml-2 font-mono-num">
                    ({formatTravelMoney(pkgDisplayCur, pkgInvoiceTarget.totalSalePrice || 0)})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPkgInvoiceTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Generate &amp; Print Invoice</span>
                </button>
              </div>
            </div>
          </form>
        </div>
          );
        })()}

      {/* Package Delete Confirm Modal */}
      {pkgDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Delete Travel Package</h4>
            <p className="text-xs text-slate-600">
              Delete saved package <strong>{pkgDeleteTarget.packageName}</strong>? Existing invoices already created from this package will not be affected.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPkgDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const delId = pkgDeleteTarget.id;
                  onUpdateBiz((b) => ({
                    ...b,
                    travelPackages: (b.travelPackages || []).filter((x) => x.id !== delId),
                  }));
                  setPkgDeleteTarget(null);
                }}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Travel Booking / Quick Ticket Modal */}
      {entryModalOpen &&
        (() => {
          const portals = biz.travelAirlinePortals || [];
          const selectedPortal = portals.find((p) => p.id === entryForm.portalId);
          const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
          const isAirlineFlow =
            entryForm.booking.serviceCategory === 'Airline Ticket' || Boolean(entryForm.portalId);
          const portalCostVal = Number(entryForm.portalTicketCost) || 0;
          const portalCommVal =
            selectedPortal && portalCostVal > 0
              ? computePortalCommission(selectedPortal, portalCostVal)
              : 0;
          const netPortalDeduct = Math.max(0, portalCostVal - portalCommVal);
          const portalBalAfter = selectedPortal
            ? (selectedPortal.balance || 0) -
              (entryForm.deductPortalBalance ? netPortalDeduct : 0)
            : 0;
          const netCostInBiz =
            selectedPortal && portalCostVal > 0
              ? roundPkgMoney(
                  convertTravelCurrency(
                    netPortalDeduct,
                    selectedPortal.currency,
                    biz.currency,
                    rates
                  ),
                  biz.currency
                )
              : Number(entryForm.costAmount) || 0;
          const estProfitBiz = (Number(entryForm.totalAmount) || 0) - netCostInBiz;
          const leadPaxName = entryForm.booking.paxList?.[0]?.fullName || '';

          return (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {editingEntryId
                        ? 'Edit Travel Booking / Ticket'
                        : entryForm.booking.serviceCategory === 'Airline Ticket'
                        ? 'Quick Airline Ticket & Invoice'
                        : 'New Travel Booking / Ticket'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Select customer, pick Airline Portal, enter Ticket Cost, PNR &amp; PAX, and issue invoice with auto balance &amp; commission update.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEntryModalOpen(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-4 text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Booking #</label>
                      <input
                        type="text"
                        value={entryForm.bookingNo}
                        onChange={(e) => setEntryForm((p) => ({ ...p, bookingNo: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Booking Date</label>
                      <input
                        type="date"
                        value={entryForm.date}
                        onChange={(e) => setEntryForm((p) => ({ ...p, date: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Status</label>
                      <select
                        value={entryForm.status}
                        onChange={(e) =>
                          setEntryForm((p) => ({
                            ...p,
                            status: e.target.value as UnifiedTravelRow['status'],
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      >
                        <option value="Confirmed">Confirmed</option>
                        <option value="Ticketed">Ticketed</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>
                  </div>

                  {/* Customer / Party Row */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Customer / Party
                      </label>
                      <div className="flex gap-2">
                        <select
                          value={entryForm.partyId}
                          onChange={(e) => {
                            const party = biz.parties.find((x) => x.id === e.target.value);
                            setEntryForm((p) => ({
                              ...p,
                              partyId: e.target.value,
                              partyName: party ? party.name : p.partyName,
                              phone: party?.phone || p.phone,
                            }));
                          }}
                          className="w-1/2 px-3 py-2 rounded-lg border border-slate-200 bg-white"
                        >
                          <option value="">-- Select Saved Party --</option>
                          {biz.parties
                            .filter((p) => p.type !== 'supplier')
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                        <input
                          type="text"
                          value={entryForm.partyName}
                          onChange={(e) =>
                            setEntryForm((p) => ({ ...p, partyName: e.target.value }))
                          }
                          placeholder="Or enter Customer Name"
                          className="w-1/2 px-3 py-2 rounded-lg border border-slate-200"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Phone</label>
                      <input
                        type="text"
                        value={entryForm.phone}
                        onChange={(e) => setEntryForm((p) => ({ ...p, phone: e.target.value }))}
                        placeholder="03XX-XXXXXXX"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                  </div>

                  {/* Airline Portal Selector, Ticket Cost, PNR & PAX (shown right after Customer Detail) */}
                  {isAirlineFlow && (
                    <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CreditCard className="w-4 h-4 text-sky-700 shrink-0" />
                          <span className="font-bold text-slate-900">
                            Airline Portal, Ticket &amp; PNR Details
                          </span>
                        </div>
                        {selectedPortal && (
                          <span className="text-[11px] font-semibold text-emerald-700 font-mono-num">
                            Bal: {formatTravelMoney(selectedPortal.currency, selectedPortal.balance)} ·{' '}
                            {formatPortalCommissionLabel(selectedPortal)}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <div className="md:col-span-6">
                          <label className="block font-semibold text-slate-700 mb-1">
                            Select Airline Portal (Auto Deduct &amp; Comm)
                          </label>
                          <div className="flex gap-2">
                            <select
                              value={entryForm.portalId}
                              onChange={(e) => {
                                const pid = e.target.value;
                                const pt = portals.find((x) => x.id === pid);
                                setEntryForm((p) => {
                                  const nextCostInBiz =
                                    pt && p.portalTicketCost > 0
                                      ? roundPkgMoney(
                                          convertTravelCurrency(
                                            Math.max(
                                              0,
                                              p.portalTicketCost -
                                                computePortalCommission(pt, p.portalTicketCost)
                                            ),
                                            pt.currency,
                                            biz.currency,
                                            rates
                                          ),
                                          biz.currency
                                        )
                                      : p.costAmount;
                                  return {
                                    ...p,
                                    portalId: pid,
                                    costAmount: nextCostInBiz,
                                    deductPortalBalance: pid ? true : p.deductPortalBalance,
                                  };
                                });
                              }}
                              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 bg-white"
                            >
                              <option value="">-- Select Airline Portal --</option>
                              {portals.map((pt) => (
                                <option key={pt.id} value={pt.id}>
                                  {pt.portalName} · Bal: {formatTravelMoney(pt.currency, pt.balance)} ({formatPortalCommissionLabel(pt)})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => openQuickTopup(entryForm.portalId || portals[0]?.id)}
                              disabled={portals.length === 0}
                              title="Topup Airline Portal Balance"
                              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>+ Topup</span>
                            </button>
                          </div>
                        </div>

                        <div className="md:col-span-3">
                          <label className="block font-semibold text-slate-700 mb-1">
                            Airline Name
                          </label>
                          <input
                            type="text"
                            value={entryForm.booking.airlineName || ''}
                            onChange={(e) =>
                              setEntryForm((p) => ({
                                ...p,
                                booking: { ...p.booking, airlineName: e.target.value },
                              }))
                            }
                            placeholder="e.g. AirSial / SalamAir"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <label className="block font-semibold text-slate-700 mb-1">PNR Code</label>
                          <input
                            type="text"
                            value={entryForm.booking.pnrCode || ''}
                            onChange={(e) =>
                              setEntryForm((p) => ({
                                ...p,
                                booking: {
                                  ...p.booking,
                                  pnrCode: e.target.value.toUpperCase(),
                                },
                              }))
                            }
                            placeholder="e.g. XY7K9P"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono-num uppercase"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-2">
                          <label className="block font-semibold text-slate-700 mb-1">
                            Departure
                          </label>
                          <AirportInput
                            value={splitAirSector(entryForm.booking.flightSector)[0]}
                            onChange={(code) => {
                              const [, arr] = splitAirSector(entryForm.booking.flightSector);
                              setEntryForm((p) => ({
                                ...p,
                                booking: {
                                  ...p.booking,
                                  flightSector: cleanAirSector(code, arr),
                                },
                              }));
                            }}
                            placeholder="e.g. MCT"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block font-semibold text-slate-700 mb-1">
                            Arrival
                          </label>
                          <AirportInput
                            value={splitAirSector(entryForm.booking.flightSector)[1]}
                            onChange={(code) => {
                              const [dep] = splitAirSector(entryForm.booking.flightSector);
                              setEntryForm((p) => ({
                                ...p,
                                booking: {
                                  ...p.booking,
                                  flightSector: cleanAirSector(dep, code),
                                },
                              }));
                            }}
                            placeholder="e.g. KHI"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <label className="block font-semibold text-slate-700 mb-1">
                            Flight Date
                          </label>
                          <input
                            type="date"
                            value={entryForm.booking.flightDate || ''}
                            onChange={(e) =>
                              setEntryForm((p) => ({
                                ...p,
                                booking: { ...p.booking, flightDate: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block font-semibold text-slate-700 mb-1">
                            Ticket #
                          </label>
                          <input
                            type="text"
                            value={entryForm.booking.ticketNumber || ''}
                            onChange={(e) =>
                              setEntryForm((p) => ({
                                ...p,
                                booking: { ...p.booking, ticketNumber: e.target.value },
                              }))
                            }
                            placeholder="Optional"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <label className="block font-semibold text-slate-700 mb-1">
                            Passenger (PAX) Name
                          </label>
                          <input
                            type="text"
                            value={leadPaxName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEntryForm((p) => {
                                const list = [...(p.booking.paxList || [])];
                                if (list.length === 0) {
                                  list.push({
                                    id: uid(),
                                    fullName: val,
                                    paxType: 'Adult',
                                    passportOrCnic: '',
                                    pnr: p.booking.pnrCode || '',
                                    ticketNo: p.booking.ticketNumber || '',
                                  });
                                } else {
                                  list[0] = { ...list[0], fullName: val };
                                }
                                return {
                                  ...p,
                                  booking: { ...p.booking, paxList: list },
                                };
                              });
                            }}
                            placeholder={
                              entryForm.partyName.trim()
                                ? `Lead PAX (${entryForm.partyName.trim()})`
                                : 'Passenger Name'
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Financial / Pricing Row */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        {selectedPortal
                          ? `Ticket Cost (${selectedPortal.currency})`
                          : `Internal Cost (${biz.currency})`}
                      </label>
                      {selectedPortal ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={entryForm.portalTicketCost}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            const comm = computePortalCommission(selectedPortal, val);
                            const net = Math.max(0, val - comm);
                            const bizCost = roundPkgMoney(
                              convertTravelCurrency(
                                net,
                                selectedPortal.currency,
                                biz.currency,
                                rates
                              ),
                              biz.currency
                            );
                            setEntryForm((p) => ({
                              ...p,
                              portalTicketCost: val,
                              costAmount: bizCost,
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                        />
                      ) : (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={entryForm.costAmount}
                          onChange={(e) =>
                            setEntryForm((p) => ({
                              ...p,
                              costAmount: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Invoice / Sale Amount ({biz.currency})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={entryForm.totalAmount}
                        onChange={(e) =>
                          setEntryForm((p) => ({
                            ...p,
                            totalAmount: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-emerald-300 font-mono-num font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Paid / Advance ({biz.currency})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={entryForm.paidAmount}
                        onChange={(e) =>
                          setEntryForm((p) => ({
                            ...p,
                            paidAmount: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                  </div>

                  {/* Live Portal Auto-Deduction, Commission & Profit Summary */}
                  {selectedPortal && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="text-slate-500">Ticket Cost: </span>
                          <strong className="font-mono-num text-slate-800">
                            {formatTravelMoney(selectedPortal.currency, portalCostVal)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Auto Commission (+): </span>
                          <strong className="font-mono-num text-emerald-700">
                            +{formatTravelMoney(selectedPortal.currency, portalCommVal)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Net Portal Deduct: </span>
                          <strong className="font-mono-num text-rose-700">
                            {formatTravelMoney(selectedPortal.currency, netPortalDeduct)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Balance After: </span>
                          <strong
                            className={`font-mono-num ${
                              portalBalAfter < 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatTravelMoney(selectedPortal.currency, portalBalAfter)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Est. Profit: </span>
                          <strong
                            className={`font-mono-num ${
                              estProfitBiz >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {formatCurrency(biz.currency, estProfitBiz)}
                          </strong>
                        </div>
                      </div>

                      {selectedPortal.currency !== biz.currency && (() => {
                        const directRate = convertTravelCurrency(
                          1,
                          selectedPortal.currency,
                          biz.currency,
                          rates
                        );
                        return (
                          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div className="text-emerald-900">
                                <span className="font-semibold">Exchange Conversion:</span>{' '}
                                <span className="font-mono-num font-bold">
                                  1 {selectedPortal.currency} ={' '}
                                  {directRate.toFixed(directRate < 1 ? 4 : 2)} {biz.currency}
                                </span>{' '}
                                · Converted Cost:{' '}
                                <strong className="font-mono-num">
                                  {formatCurrency(biz.currency, netCostInBiz)}
                                </strong>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setQuickDirectRate(
                                    directRate.toFixed(directRate < 1 ? 4 : 2)
                                  );
                                  setQuickRateEditing((v) => !v);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>{quickRateEditing ? 'Close Rate' : 'Set Custom Rate'}</span>
                              </button>
                            </div>
                            {quickRateEditing && (
                              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-200/80 text-[11px]">
                                <span className="font-semibold text-slate-700">
                                  1 {selectedPortal.currency} =
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  min={0.0001}
                                  value={quickDirectRate}
                                  onChange={(e) => setQuickDirectRate(e.target.value)}
                                  className="w-28 px-2 py-1 rounded border border-emerald-300 bg-white font-mono-num font-bold"
                                />
                                <span className="font-semibold text-slate-700">
                                  {biz.currency}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const parsed = Number(quickDirectRate);
                                    if (!parsed || parsed <= 0) return;
                                    const baseRates = {
                                      ...DEFAULT_TRAVEL_RATES_PER_USD,
                                      ...(biz.travelExchangeRates || {}),
                                    };
                                    if (selectedPortal.currency === 'USD') {
                                      baseRates[biz.currency] = parsed;
                                    } else {
                                      const bizPerUsd = baseRates[biz.currency] || 1;
                                      baseRates[selectedPortal.currency] = Number(
                                        (bizPerUsd / parsed).toFixed(6)
                                      );
                                    }
                                    onUpdateBiz((b) => ({
                                      ...b,
                                      travelExchangeRates: baseRates,
                                    }));
                                    const updatedBizCost = roundPkgMoney(
                                      convertTravelCurrency(
                                        netPortalDeduct,
                                        selectedPortal.currency,
                                        biz.currency,
                                        baseRates
                                      ),
                                      biz.currency
                                    );
                                    setEntryForm((p) => ({ ...p, costAmount: updatedBizCost }));
                                    setQuickRateEditing(false);
                                  }}
                                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                                >
                                  Apply Rate
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const intlRates = { ...DEFAULT_TRAVEL_RATES_PER_USD };
                                    onUpdateBiz((b) => ({
                                      ...b,
                                      travelExchangeRates: intlRates,
                                    }));
                                    const intlDirect = convertTravelCurrency(
                                      1,
                                      selectedPortal.currency,
                                      biz.currency,
                                      intlRates
                                    );
                                    setQuickDirectRate(
                                      intlDirect.toFixed(intlDirect < 1 ? 4 : 2)
                                    );
                                    const updatedBizCost = roundPkgMoney(
                                      convertTravelCurrency(
                                        netPortalDeduct,
                                        selectedPortal.currency,
                                        biz.currency,
                                        intlRates
                                      ),
                                      biz.currency
                                    );
                                    setEntryForm((p) => ({ ...p, costAmount: updatedBizCost }));
                                  }}
                                  className="px-2.5 py-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
                                >
                                  Reset Intl Rate
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pt-1 border-t border-slate-200/80">
                        <input
                          type="checkbox"
                          checked={entryForm.deductPortalBalance}
                          onChange={(e) =>
                            setEntryForm((p) => ({
                              ...p,
                              deductPortalBalance: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>
                          Auto-deduct ticket cost &amp; add commission to{' '}
                          <strong>{selectedPortal.portalName}</strong> balance &amp; Portal Ledger on save
                          {editingEntryId ? ' (check only if not already deducted)' : ''}
                        </span>
                      </label>
                    </div>
                  )}

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-emerald-900">
                          Travel Package, Hotel, Airline Ticket, Bus, Transport &amp; Multiple PAX
                        </div>
                        <div className="text-[11px] text-emerald-700">
                          Category: <strong>{entryForm.booking.serviceCategory}</strong> ·{' '}
                          {(entryForm.booking.paxList || []).filter((x) => x.fullName.trim()).length}{' '}
                          PAX entered
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTravelModalTarget({ mode: 'entry' })}
                        className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plane className="w-3.5 h-3.5" />
                        <span>Fill / Edit Multi-PAX &amp; Full Itinerary</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEntryModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => saveEntryRecord(false)}
                    className="px-4 py-2 rounded-lg border border-emerald-600 bg-white text-emerald-700 hover:bg-emerald-50 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Save Booking Only</span>
                  </button>
                  {!entryForm.linkedInvoiceId && (
                    <button
                      type="button"
                      onClick={() => saveEntryRecord(true)}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      <span>Save &amp; Create Sale Invoice</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

      {/* Quick Topup Modal (from Quick Ticket) */}
      {quickTopupOpen &&
        (() => {
          const portals = biz.travelAirlinePortals || [];
          const activePortal = portals.find((p) => p.id === quickTopupForm.portalId);
          const topupAmt = Number(quickTopupForm.amount) || 0;
          const afterBal = (activePortal?.balance || 0) + topupAmt;
          return (
            <div className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
              <form
                onSubmit={submitQuickTopup}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Quick Topup Airline Portal
                    </h3>
                    <p className="text-xs text-slate-500">
                      Add balance immediately without losing your Quick Ticket form.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickTopupOpen(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Airline Portal *
                    </label>
                    <select
                      required
                      value={quickTopupForm.portalId}
                      onChange={(e) =>
                        setQuickTopupForm((p) => ({ ...p, portalId: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                    >
                      {portals.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.portalName} ({pt.currency} · Bal: {formatTravelMoney(pt.currency, pt.balance)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {activePortal && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between">
                      <div>
                        <span className="text-slate-500">Current: </span>
                        <strong className="font-mono-num text-slate-800">
                          {formatTravelMoney(activePortal.currency, activePortal.balance)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">After Topup: </span>
                        <strong className="font-mono-num text-emerald-700">
                          {formatTravelMoney(activePortal.currency, afterBal)}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Date</label>
                      <input
                        type="date"
                        value={quickTopupForm.date}
                        onChange={(e) =>
                          setQuickTopupForm((p) => ({ ...p, date: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Topup Amount ({activePortal?.currency || biz.currency}) *
                      </label>
                      <input
                        type="number"
                        required
                        min={0.001}
                        step="any"
                        value={quickTopupForm.amount || ''}
                        onChange={(e) =>
                          setQuickTopupForm((p) => ({
                            ...p,
                            amount: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Method</label>
                      <select
                        value={quickTopupForm.paymentMethod}
                        onChange={(e) =>
                          setQuickTopupForm((p) => ({ ...p, paymentMethod: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      >
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Cash">Cash</option>
                        <option value="Card">Card</option>
                        <option value="Cheque">Cheque</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Ref / Slip #
                      </label>
                      <input
                        type="text"
                        value={quickTopupForm.referenceNo}
                        onChange={(e) =>
                          setQuickTopupForm((p) => ({ ...p, referenceNo: e.target.value }))
                        }
                        placeholder="Optional"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                    <input
                      type="text"
                      value={quickTopupForm.notes}
                      onChange={(e) =>
                        setQuickTopupForm((p) => ({ ...p, notes: e.target.value }))
                      }
                      placeholder="Optional"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200"
                    />
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickTopupOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Add Topup Balance
                  </button>
                </div>
              </form>
            </div>
          );
        })()}

      {/* Full TravelBookingModal */}
      {travelModalTarget && (
        <TravelBookingModal
          open={true}
          initialBooking={
            travelModalTarget.mode === 'entry'
              ? entryForm.booking
              : travelModalTarget.initial
          }
          partyNameHint={
            travelModalTarget.mode === 'entry'
              ? entryForm.partyName
              : travelModalTarget.partyName
          }
          allowAddLinesToInvoice={travelModalTarget.mode === 'entry'}
          onClose={() => setTravelModalTarget(null)}
          onSave={(booking, quickLines) => {
            if (travelModalTarget.mode === 'entry') {
              const quickSum = (quickLines || []).reduce(
                (s, l) => s + (l.qty || 1) * (l.price || 0),
                0
              );
              setEntryForm((prev) => ({
                ...prev,
                booking,
                queuedLines:
                  quickLines && quickLines.length > 0 ? quickLines : prev.queuedLines,
                totalAmount:
                  prev.totalAmount <= 0 && quickSum > 0 ? quickSum : prev.totalAmount,
              }));
            } else if (travelModalTarget.mode === 'invoice') {
              onUpdateBiz((b) => ({
                ...b,
                invoices: b.invoices.map((inv) =>
                  inv.id === travelModalTarget.invoiceId ? { ...inv, travelBooking: booking } : inv
                ),
              }));
            } else if (travelModalTarget.mode === 'salesDoc') {
              onUpdateBiz((b) => ({
                ...b,
                salesDocs: (b.salesDocs || []).map((doc) =>
                  doc.id === travelModalTarget.docId ? { ...doc, travelBooking: booking } : doc
                ),
              }));
            }
            setTravelModalTarget(null);
          }}
        />
      )}

      {/* Payment Lock Alert Modal */}
      {lockMessage && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-amber-200 shadow-xl w-full max-w-md p-5 space-y-3">
            <div className="flex items-center gap-2.5 text-amber-700 font-bold text-sm">
              <Lock className="w-5 h-5 shrink-0" />
              <span>Record Locked — Payment Linked</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{lockMessage}</p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setLockMessage(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Booking Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Confirm Delete Travel Record</h4>
            <p className="text-xs text-slate-600">
              {deleteTarget.source === 'booking'
                ? `Delete travel booking ${deleteTarget.refNo} for ${deleteTarget.partyName}?`
                : `Remove travel itinerary details from ${deleteTarget.refNo} (${deleteTarget.partyName})?`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteRow}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Passcode Verification Modal */}
      {passcodeState?.open && (
        <PasscodePromptModal
          open={passcodeState.open}
          title={passcodeState.title}
          description={passcodeState.description}
          actionLabel={passcodeState.actionLabel}
          biz={biz}
          onVerified={() => {
            const fn = passcodeState.onVerified;
            setPasscodeState(null);
            fn();
          }}
          onCancel={() => setPasscodeState(null)}
        />
      )}
    </div>
  );
};
