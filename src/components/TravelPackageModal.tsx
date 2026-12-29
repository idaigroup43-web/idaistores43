import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Bus,
  Compass,
  Hotel,
  MapPin,
  Package,
  Plane,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  TravelAirlinePortal,
  TravelPackageBusLeg,
  TravelPackageHotel,
  TravelPackageRecord,
  TravelZiyaratType,
} from '../types';
import { todayStr, uid } from '../data/store';
import {
  ALL_CURRENCY_CODES,
  DEFAULT_RATES_PER_USD,
  getCurrencyDecimals,
} from '../data/currencies';
import {
  cleanAirSector,
  formatAirSectorDisplay,
  splitAirSector,
} from '../data/airports';
import { AirportInput } from './AirportInput';

export const DEFAULT_TRAVEL_SECTORS = [
  'MCT-MAK-MED-MCT',
  'MCT-MAK',
  'MED-MCT',
  'MAK-MED',
  'MCT-MED',
  'KHI-JED',
  'LHE-MED',
  'ISB-RUH',
];

export const TRAVEL_CURRENCIES = ALL_CURRENCY_CODES;

/** Units per 1 USD (standard base for clean cross-conversion across global currencies) */
export const DEFAULT_TRAVEL_RATES_PER_USD: Record<string, number> = DEFAULT_RATES_PER_USD;

export function convertTravelCurrency(
  amount: number,
  fromCur: string | undefined,
  toCur: string | undefined,
  rates: Record<string, number>
): number {
  const amt = Number(amount) || 0;
  if (amt === 0) return 0;
  const f = (fromCur || 'USD').toUpperCase();
  const t = (toCur || 'USD').toUpperCase();
  if (f === t) return amt;
  const fRate = rates[f] || DEFAULT_TRAVEL_RATES_PER_USD[f] || 1;
  const tRate = rates[t] || DEFAULT_TRAVEL_RATES_PER_USD[t] || 1;
  return (amt / fRate) * tRate;
}

export function formatTravelMoney(currency: string, amount: number): string {
  const decimals = getCurrencyDecimals(currency);
  const num = Number(amount) || 0;
  return `${currency} ${num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function computePortalCommission(
  portal: Pick<TravelAirlinePortal, 'commissionType' | 'commissionValue' | 'currency'> | undefined,
  ticketCost: number
): number {
  if (!portal || ticketCost <= 0) return 0;
  const val = Math.max(0, Number(portal.commissionValue) || 0);
  if (val <= 0 || !portal.commissionType || portal.commissionType === 'none') return 0;
  const decimals = getCurrencyDecimals(portal.currency);
  const raw = portal.commissionType === 'percent' ? (ticketCost * val) / 100 : val;
  return Number(raw.toFixed(decimals));
}

export function formatPortalCommissionLabel(
  portal: Pick<TravelAirlinePortal, 'commissionType' | 'commissionValue' | 'currency'>
): string {
  const val = Number(portal.commissionValue) || 0;
  if (!portal.commissionType || portal.commissionType === 'none' || val <= 0) {
    return 'No Commission';
  }
  if (portal.commissionType === 'percent') {
    return `${val}% Auto Comm`;
  }
  return `${formatTravelMoney(portal.currency, val)} / Ticket`;
}

function computeNights(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0;
  const start = new Date(`${checkIn}T00:00:00`).getTime();
  const end = new Date(`${checkOut}T00:00:00`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 86400000);
}

export function computeHotelRowTotals(h: TravelPackageHotel): {
  rooms: number;
  nights: number;
  totalCost: number;
  totalSale: number;
  paid: number;
  balance: number;
} {
  const rooms = Math.max(1, Number(h.totalRooms) || 1);
  const nights = Math.max(0, Number(h.totalNights) || 0);
  const totalCost = rooms * nights * (Number(h.costPerNight) || 0);
  const totalSale = rooms * nights * (Number(h.salePrice) || 0);
  const paid = Math.max(0, Number(h.paidAmount) || 0);
  return {
    rooms,
    nights,
    totalCost,
    totalSale,
    paid,
    balance: Math.max(0, totalCost - paid),
  };
}

export function createEmptyBusLeg(
  defaultSector = 'MCT-MAK',
  defaultCurrency = 'PKR'
): TravelPackageBusLeg {
  return {
    id: uid(),
    busCompanyName: '',
    invoiceNo: '',
    totalSeats: 1,
    sector: defaultSector,
    travelDate: todayStr(),
    returnDate: '',
    currency: defaultCurrency || 'PKR',
    costPrice: 0,
    paidAmount: 0,
    salePrice: 0,
  };
}

export function createEmptyHotel(defaultCurrency = 'PKR'): TravelPackageHotel {
  return {
    id: uid(),
    companyName: '',
    invoiceNo: '',
    hotelName: '',
    city: 'Makkah',
    roomType: 'Quad',
    totalRooms: 1,
    checkIn: '',
    checkOut: '',
    totalNights: 0,
    currency: defaultCurrency || 'PKR',
    costPerNight: 0,
    paidAmount: 0,
    salePrice: 0,
  };
}

export function createEmptyTravelPackage(
  mode: 'by_bus' | 'by_air' = 'by_bus',
  defaultCurrency = 'PKR'
): TravelPackageRecord {
  const cur = defaultCurrency && TRAVEL_CURRENCIES.includes(defaultCurrency) ? defaultCurrency : 'PKR';
  return {
    id: uid(),
    packageName: '',
    mode,
    busLegs: [createEmptyBusLeg('MCT-MAK', cur)],
    busCompanyName: '',
    busSectorFrom: '',
    busSectorTo: '',
    travelDateFrom: todayStr(),
    travelDateTo: '',
    busCostPrice: 0,
    busSalePrice: 0,
    airlinePortalId: '',
    airlinePortalName: '',
    airlineInvoiceNo: '',
    airlineName: '',
    pnrCode: '',
    sector1: 'MCT-JED',
    sector2: 'MED-MCT',
    sector1From: 'MCT',
    sector1To: 'JED',
    sector2From: 'MED',
    sector2To: 'MCT',
    airlineCurrency: cur,
    ticketCostPrice: 0,
    airlinePaidAmount: 0,
    ticketSalePrice: 0,
    adultCount: 1,
    childCount: 0,
    infantCount: 0,
    totalPax: 1,
    visaStatus: 'already_have',
    visaCompanyName: '',
    visaInvoiceNo: '',
    totalVisas: 1,
    visaType: 'Umrah Visa',
    applyVisaByUs: false,
    visaCurrency: cur,
    visaCostPrice: 0,
    visaPaidAmount: 0,
    visaSalePrice: 0,
    hotels: [createEmptyHotel(cur)],
    ziyaratType: 'None',
    ziyaratCompanyName: '',
    ziyaratInvoiceNo: '',
    ziyaratCurrency: cur,
    ziyaratCostPrice: 0,
    ziyaratPaidAmount: 0,
    ziyaratSalePrice: 0,
    displayCurrency: cur,
    totalCostPrice: 0,
    totalPaidToSuppliers: 0,
    totalSalePrice: 0,
    notes: '',
    createdAt: new Date().toISOString(),
  };
}

interface TravelPackageModalProps {
  open: boolean;
  currency: string;
  initialPackage?: TravelPackageRecord | null;
  sectors: string[];
  airlinePortals?: TravelAirlinePortal[];
  exchangeRates?: Record<string, number>;
  onUpdateExchangeRates?: (rates: Record<string, number>) => void;
  onAddSector: (sectorLabel: string) => void;
  onSave: (pkg: TravelPackageRecord) => void;
  onClose: () => void;
}

export const TravelPackageModal: React.FC<TravelPackageModalProps> = ({
  open,
  currency,
  initialPackage,
  sectors,
  airlinePortals = [],
  exchangeRates,
  onUpdateExchangeRates,
  onAddSector,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState<TravelPackageRecord>(() =>
    initialPackage
      ? structuredClone(initialPackage)
      : createEmptyTravelPackage('by_bus', currency)
  );
  const [errorMsg, setErrorMsg] = useState('');

  // Single-column Custom Sector drawer state
  const [addingSectorFor, setAddingSectorFor] = useState<
    { type: 'bus'; legId: string } | { type: 'air1' } | { type: 'air2' } | null
  >(null);
  const [newSectorText, setNewSectorText] = useState('');

  // Exchange Rate popover state
  const [ratesOpen, setRatesOpen] = useState(false);
  const [localRates, setLocalRates] = useState<Record<string, number>>(() => ({
    ...DEFAULT_TRAVEL_RATES_PER_USD,
    ...(exchangeRates || {}),
  }));

  useEffect(() => {
    if (!open) return;
    setLocalRates({
      ...DEFAULT_TRAVEL_RATES_PER_USD,
      ...(exchangeRates || {}),
    });
    if (initialPackage) {
      const legacyLeg: TravelPackageBusLeg = {
        id: uid(),
        busCompanyName: initialPackage.busCompanyName || '',
        sector:
          [initialPackage.busSectorFrom, initialPackage.busSectorTo]
            .filter(Boolean)
            .join('-') || 'MCT-MAK',
        travelDate: initialPackage.travelDateFrom || todayStr(),
        returnDate: initialPackage.travelDateTo || '',
        currency: 'OMR',
        costPrice: initialPackage.busCostPrice || 0,
        salePrice: initialPackage.busSalePrice || 0,
      };
      const normalizedLegs =
        initialPackage.busLegs && initialPackage.busLegs.length > 0
          ? structuredClone(initialPackage.busLegs)
          : [legacyLeg];
      const baseCur = TRAVEL_CURRENCIES.includes(currency) ? currency : 'PKR';
      const rawS1 =
        initialPackage.sector1 ||
        [initialPackage.sector1From, initialPackage.sector1To].filter(Boolean).join('-') ||
        '';
      const rawS2 =
        initialPackage.sector2 ||
        [initialPackage.sector2From, initialPackage.sector2To].filter(Boolean).join('-') ||
        '';
      const [s1From, s1To] = splitAirSector(rawS1);
      const [s2From, s2To] = splitAirSector(rawS2);

      setForm({
        ...createEmptyTravelPackage(initialPackage.mode, baseCur),
        ...structuredClone(initialPackage),
        busLegs: normalizedLegs,
        sector1: rawS1,
        sector2: rawS2,
        sector1From: initialPackage.sector1From || s1From,
        sector1To: initialPackage.sector1To || s1To,
        sector2From: initialPackage.sector2From || s2From,
        sector2To: initialPackage.sector2To || s2To,
        airlineCurrency: initialPackage.airlineCurrency || baseCur,
        visaCurrency: initialPackage.visaCurrency || baseCur,
        ziyaratCurrency: initialPackage.ziyaratCurrency || baseCur,
        displayCurrency:
          initialPackage.displayCurrency || baseCur,
        hotels:
          initialPackage.hotels && initialPackage.hotels.length > 0
            ? initialPackage.hotels.map((h) => ({ ...h, currency: h.currency || baseCur }))
            : [createEmptyHotel(baseCur)],
      });
    } else {
      setForm(createEmptyTravelPackage('by_bus', currency));
    }
    setErrorMsg('');
    setAddingSectorFor(null);
    setNewSectorText('');
    setRatesOpen(false);
  }, [open, initialPackage, currency, exchangeRates]);

  const targetCur = form.displayCurrency || currency || 'PKR';

  const totals = useMemo(() => {
    const byCurCost: Record<string, number> = {};
    const byCurPaid: Record<string, number> = {};
    const byCurSale: Record<string, number> = {};
    const addAmt = (cur: string, cost: number, paid: number, sale: number) => {
      const c = (cur || 'SAR').toUpperCase();
      if (cost > 0) byCurCost[c] = (byCurCost[c] || 0) + cost;
      if (paid > 0) byCurPaid[c] = (byCurPaid[c] || 0) + paid;
      if (sale > 0) byCurSale[c] = (byCurSale[c] || 0) + sale;
    };

    if (form.mode === 'by_bus') {
      for (const leg of form.busLegs || []) {
        addAmt(
          leg.currency || 'OMR',
          Number(leg.costPrice) || 0,
          Number(leg.paidAmount) || 0,
          Number(leg.salePrice) || 0
        );
      }
    } else {
      addAmt(
        form.airlineCurrency || 'PKR',
        Number(form.ticketCostPrice) || 0,
        Number(form.airlinePaidAmount) || 0,
        Number(form.ticketSalePrice) || 0
      );
    }

    if (form.applyVisaByUs) {
      addAmt(
        form.visaCurrency || 'SAR',
        Number(form.visaCostPrice) || 0,
        Number(form.visaPaidAmount) || 0,
        Number(form.visaSalePrice) || 0
      );
    }

    for (const h of form.hotels || []) {
      const hCalc = computeHotelRowTotals(h);
      addAmt(h.currency || 'SAR', hCalc.totalCost, hCalc.paid, hCalc.totalSale);
    }

    if (form.ziyaratType !== 'None') {
      addAmt(
        form.ziyaratCurrency || 'SAR',
        Number(form.ziyaratCostPrice) || 0,
        Number(form.ziyaratPaidAmount) || 0,
        Number(form.ziyaratSalePrice) || 0
      );
    }

    let convertedCost = 0;
    let convertedPaid = 0;
    let convertedSale = 0;
    for (const [c, amt] of Object.entries(byCurCost)) {
      convertedCost += convertTravelCurrency(amt, c, targetCur, localRates);
    }
    for (const [c, amt] of Object.entries(byCurPaid)) {
      convertedPaid += convertTravelCurrency(amt, c, targetCur, localRates);
    }
    for (const [c, amt] of Object.entries(byCurSale)) {
      convertedSale += convertTravelCurrency(amt, c, targetCur, localRates);
    }

    const paxTotal =
      (Number(form.adultCount) || 0) +
      (Number(form.childCount) || 0) +
      (Number(form.infantCount) || 0);

    return {
      byCurCost,
      byCurPaid,
      byCurSale,
      convertedCost,
      convertedPaid,
      supplierBalance: Math.max(0, convertedCost - convertedPaid),
      convertedSale,
      profit: convertedSale - convertedCost,
      paxTotal,
    };
  }, [form, targetCur, localRates]);

  if (!open) return null;

  const handleSaveNewSector = () => {
    const clean = newSectorText.trim().toUpperCase();
    if (!clean) return;
    onAddSector(clean);
    if (addingSectorFor?.type === 'bus') {
      const targetLegId = addingSectorFor.legId;
      setForm((p) => ({
        ...p,
        busLegs: (p.busLegs || []).map((l) =>
          l.id === targetLegId ? { ...l, sector: clean } : l
        ),
      }));
    } else if (addingSectorFor?.type === 'air1') {
      setForm((p) => ({ ...p, sector1: clean }));
    } else if (addingSectorFor?.type === 'air2') {
      setForm((p) => ({ ...p, sector2: clean }));
    }
    setAddingSectorFor(null);
    setNewSectorText('');
  };

  const updateBusLeg = (legId: string, patch: Partial<TravelPackageBusLeg>) => {
    setForm((prev) => ({
      ...prev,
      busLegs: (prev.busLegs || []).map((l) => (l.id === legId ? { ...l, ...patch } : l)),
    }));
  };

  const updateHotel = (id: string, patch: Partial<TravelPackageHotel>) => {
    setForm((prev) => ({
      ...prev,
      hotels: prev.hotels.map((h) => {
        if (h.id !== id) return h;
        const next = { ...h, ...patch };
        if ('checkIn' in patch || 'checkOut' in patch) {
          const autoNights = computeNights(next.checkIn, next.checkOut);
          if (autoNights > 0) next.totalNights = autoNights;
        }
        return next;
      }),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.packageName.trim()) {
      setErrorMsg('Please enter a Package Name.');
      return;
    }
    if (onUpdateExchangeRates) {
      onUpdateExchangeRates(localRates);
    }

    const cleanBusLegs = (form.busLegs || []).filter(
      (l) => l.busCompanyName.trim() || l.sector.trim() || l.costPrice > 0 || l.salePrice > 0
    );
    const firstLeg = cleanBusLegs[0];
    const cleanHotels = form.hotels.filter(
      (h) => h.hotelName.trim() || h.city.trim() || h.salePrice > 0 || h.costPerNight > 0
    );

    const cleanS1 = formatAirSectorDisplay(form.sector1);
    const cleanS2 = formatAirSectorDisplay(form.sector2);
    const [s1From, s1To] = splitAirSector(cleanS1);
    const [s2From, s2To] = splitAirSector(cleanS2);
    const dec = getCurrencyDecimals(targetCur);

    const saved: TravelPackageRecord = {
      ...form,
      packageName: form.packageName.trim(),
      sector1: cleanS1,
      sector2: cleanS2,
      sector1From: form.sector1From || s1From,
      sector1To: form.sector1To || s1To,
      sector2From: form.sector2From || s2From,
      sector2To: form.sector2To || s2To,
      busLegs: cleanBusLegs,
      busCompanyName: firstLeg?.busCompanyName || '',
      busSectorFrom: firstLeg?.sector || '',
      busSectorTo: cleanBusLegs.length > 1 ? cleanBusLegs.map((l) => l.sector).join(' / ') : '',
      travelDateFrom:
        form.mode === 'by_bus' ? firstLeg?.travelDate || form.travelDateFrom : form.travelDateFrom,
      travelDateTo:
        form.mode === 'by_bus'
          ? cleanBusLegs[cleanBusLegs.length - 1]?.returnDate || form.travelDateTo
          : form.travelDateTo,
      busCostPrice: cleanBusLegs.reduce(
        (s, l) => s + convertTravelCurrency(l.costPrice, l.currency, targetCur, localRates),
        0
      ),
      busSalePrice: cleanBusLegs.reduce(
        (s, l) => s + convertTravelCurrency(l.salePrice, l.currency, targetCur, localRates),
        0
      ),
      hotels: cleanHotels,
      totalPax: totals.paxTotal,
      displayCurrency: targetCur,
      totalCostPrice: Number(totals.convertedCost.toFixed(dec)),
      totalPaidToSuppliers: Number(totals.convertedPaid.toFixed(dec)),
      totalSalePrice: Number(totals.convertedSale.toFixed(dec)),
      updatedAt: new Date().toISOString(),
    };
    onSave(saved);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {initialPackage ? 'Edit Travel Package' : 'Add Travel Package'}
              </h3>
              <p className="text-xs text-slate-500">
                Choose By Bus or By Air (only one mode), pick each item&apos;s currency, and view converted totals in your company or preferred world currency.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Package Name & Mutually Exclusive Mode Selector */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-7">
              <label className="block font-semibold text-slate-700 mb-1">
                Package Name *
              </label>
              <input
                type="text"
                value={form.packageName}
                onChange={(e) => {
                  setErrorMsg('');
                  setForm((p) => ({ ...p, packageName: e.target.value }));
                }}
                placeholder="e.g. 15 Days Umrah By Bus / 10 Days Air Umrah VIP"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block font-semibold text-slate-700 mb-1">
                Package Mode (Select Only One) *
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, mode: 'by_bus' }))}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    form.mode === 'by_bus'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Bus className="w-3.5 h-3.5" />
                  <span>By Bus</span>
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, mode: 'by_air' }))}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    form.mode === 'by_air'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Plane className="w-3.5 h-3.5" />
                  <span>By Air</span>
                </button>
              </div>
            </div>
          </div>

          {/* Single-Column Custom Sector Inline Box */}
          {addingSectorFor && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[240px]">
                <label className="block text-[11px] font-semibold text-emerald-900 mb-1">
                  New Sector (Single Column — e.g. MCT-MAK-MED-MCT, MCT-MAK, MED-MCT, MAK-MED)
                </label>
                <input
                  type="text"
                  value={newSectorText}
                  onChange={(e) => setNewSectorText(e.target.value)}
                  placeholder="Enter New Sector (e.g. MCT-MAK-MED-MCT)"
                  className="w-full px-3 py-2 rounded-md border border-emerald-300 bg-white text-xs font-mono-num uppercase"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveNewSector}
                className="px-3.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                Save &amp; Add to Listed Sectors
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingSectorFor(null);
                  setNewSectorText('');
                }}
                className="px-3 py-2 rounded-md border border-slate-200 bg-white text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Conditional Section 1: BY BUS (Multi-leg via + Add Bus Detail) vs BY AIR */}
          {form.mode === 'by_bus' ? (
            <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-xs">
                  <Bus className="w-4 h-4 text-emerald-600" />
                  <span>Bus Details ({(form.busLegs || []).length})</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const firstId = form.busLegs?.[0]?.id || '';
                      setAddingSectorFor({ type: 'bus', legId: firstId });
                      setNewSectorText('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Custom Sector</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        busLegs: [
                          ...(p.busLegs || []),
                          createEmptyBusLeg(
                            (p.busLegs || []).length === 1 ? 'MED-MCT' : 'MCT-MAK',
                            targetCur
                          ),
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Bus Detail</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {(form.busLegs || []).map((leg, idx) => {
                  const legCur = leg.currency || 'OMR';
                  const legBalance = Math.max(0, (Number(leg.costPrice) || 0) - (Number(leg.paidAmount) || 0));
                  return (
                    <div
                      key={leg.id}
                      className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">Bus Detail #{idx + 1}</span>
                        <div className="flex items-center gap-3">
                          <span className="text-[11px] font-mono-num text-slate-500">
                            Cost: {formatTravelMoney(legCur, leg.costPrice || 0)} · Paid:{' '}
                            {formatTravelMoney(legCur, leg.paidAmount || 0)} ·{' '}
                            <strong className={legBalance > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                              Bal: {formatTravelMoney(legCur, legBalance)}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setAddingSectorFor({ type: 'bus', legId: leg.id });
                              setNewSectorText('');
                            }}
                            className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            + New Sector
                          </button>
                          {(form.busLegs || []).length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setForm((p) => ({
                                  ...p,
                                  busLegs: (p.busLegs || []).filter((x) => x.id !== leg.id),
                                }))
                              }
                              className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Remove Bus Detail"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                        <div className="md:col-span-4">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Bus Company Name
                          </label>
                          <input
                            type="text"
                            value={leg.busCompanyName}
                            onChange={(e) =>
                              updateBusLeg(leg.id, { busCompanyName: e.target.value })
                            }
                            placeholder="e.g. UMRAH BUS / Saptco"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Supplier Invoice #
                          </label>
                          <input
                            type="text"
                            value={leg.invoiceNo || ''}
                            onChange={(e) => updateBusLeg(leg.id, { invoiceNo: e.target.value })}
                            placeholder="e.g. BUS-1024"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono-num"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Total Seats
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={leg.totalSeats ?? 1}
                            onChange={(e) =>
                              updateBusLeg(leg.id, {
                                totalSeats: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono-num"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Listed Sector
                          </label>
                          <select
                            value={sectors.includes(leg.sector) ? leg.sector : '__custom__'}
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                updateBusLeg(leg.id, { sector: e.target.value });
                              }
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                          >
                            <option value="__custom__">
                              {leg.sector ? `Custom: ${leg.sector}` : 'Select Listed Sector...'}
                            </option>
                            {sectors.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Travel Date
                          </label>
                          <input
                            type="date"
                            value={leg.travelDate}
                            onChange={(e) => updateBusLeg(leg.id, { travelDate: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 font-mono-num"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Return Date
                          </label>
                          <input
                            type="date"
                            value={leg.returnDate}
                            onChange={(e) => updateBusLeg(leg.id, { returnDate: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 font-mono-num"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Currency
                          </label>
                          <select
                            value={legCur}
                            onChange={(e) => updateBusLeg(leg.id, { currency: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                          >
                            {TRAVEL_CURRENCIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Cost ({legCur})
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0}
                            value={leg.costPrice}
                            onChange={(e) =>
                              updateBusLeg(leg.id, { costPrice: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono-num"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Paid ({legCur})
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0}
                            value={leg.paidAmount ?? 0}
                            onChange={(e) =>
                              updateBusLeg(leg.id, {
                                paidAmount: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono-num"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-emerald-800 mb-1">
                            Sale Price ({legCur})
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0}
                            value={leg.salePrice}
                            onChange={(e) =>
                              updateBusLeg(leg.id, { salePrice: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 font-mono-num font-semibold"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-xs">
                  <Plane className="w-4 h-4 text-sky-600" />
                  <span>Airline Details (International Airport Codes)</span>
                </div>
                <span className="text-[11px] text-slate-500">
                  Enter Departure &amp; Arrival airports separately (e.g. MCT → JED)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Airline Portal / Supplier
                  </label>
                  <select
                    value={form.airlinePortalId || ''}
                    onChange={(e) => {
                      const portal = airlinePortals.find((x) => x.id === e.target.value);
                      setForm((p) => ({
                        ...p,
                        airlinePortalId: portal?.id || '',
                        airlinePortalName: portal?.portalName || '',
                        airlineCurrency: portal?.currency || p.airlineCurrency || targetCur,
                      }));
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="">-- Select Ticket Portal (Optional) --</option>
                    {airlinePortals.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.portalName} (Bal: {formatTravelMoney(pt.currency, pt.balance)} ·{' '}
                        {formatPortalCommissionLabel(pt)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Portal / Inv #
                  </label>
                  <input
                    type="text"
                    value={form.airlineInvoiceNo || ''}
                    onChange={(e) => setForm((p) => ({ ...p, airlineInvoiceNo: e.target.value }))}
                    placeholder="e.g. TKT-501"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Airline</label>
                  <input
                    type="text"
                    value={form.airlineName || ''}
                    onChange={(e) => setForm((p) => ({ ...p, airlineName: e.target.value }))}
                    placeholder="Saudia, PIA, Flynas"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">PNR</label>
                  <input
                    type="text"
                    value={form.pnrCode || ''}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, pnrCode: e.target.value.toUpperCase() }))
                    }
                    placeholder="XYZ789"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Currency</label>
                  <select
                    value={form.airlineCurrency || targetCur}
                    onChange={(e) => setForm((p) => ({ ...p, airlineCurrency: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    {TRAVEL_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Sector 1 (Departure + Arrival), Sector 2 (Departure + Arrival), Travel Date & Return Date */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">
                    Sector 1 (Outbound)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Departure
                      </label>
                      <AirportInput
                        value={splitAirSector(form.sector1)[0] || form.sector1From || ''}
                        onChange={(code) => {
                          const [, arr] = splitAirSector(form.sector1);
                          const arrVal = arr || form.sector1To || '';
                          setForm((p) => ({
                            ...p,
                            sector1From: code,
                            sector1To: arrVal,
                            sector1: cleanAirSector(code, arrVal),
                          }));
                        }}
                        placeholder="e.g. MCT"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Arrival
                      </label>
                      <AirportInput
                        value={splitAirSector(form.sector1)[1] || form.sector1To || ''}
                        onChange={(code) => {
                          const [dep] = splitAirSector(form.sector1);
                          const depVal = dep || form.sector1From || '';
                          setForm((p) => ({
                            ...p,
                            sector1From: depVal,
                            sector1To: code,
                            sector1: cleanAirSector(depVal, code),
                          }));
                        }}
                        placeholder="e.g. JED"
                      />
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">
                    Sector 2 (Return / Onward)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Departure
                      </label>
                      <AirportInput
                        value={splitAirSector(form.sector2)[0] || form.sector2From || ''}
                        onChange={(code) => {
                          const [, arr] = splitAirSector(form.sector2);
                          const arrVal = arr || form.sector2To || '';
                          setForm((p) => ({
                            ...p,
                            sector2From: code,
                            sector2To: arrVal,
                            sector2: cleanAirSector(code, arrVal),
                          }));
                        }}
                        placeholder="e.g. MED"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Arrival
                      </label>
                      <AirportInput
                        value={splitAirSector(form.sector2)[1] || form.sector2To || ''}
                        onChange={(code) => {
                          const [dep] = splitAirSector(form.sector2);
                          const depVal = dep || form.sector2From || '';
                          setForm((p) => ({
                            ...p,
                            sector2From: depVal,
                            sector2To: code,
                            sector2: cleanAirSector(depVal, code),
                          }));
                        }}
                        placeholder="e.g. MCT"
                      />
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Travel Date</label>
                  <input
                    type="date"
                    value={form.travelDateFrom || ''}
                    onChange={(e) => setForm((p) => ({ ...p, travelDateFrom: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Return Date</label>
                  <input
                    type="date"
                    value={form.travelDateTo || ''}
                    onChange={(e) => setForm((p) => ({ ...p, travelDateTo: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
              </div>

              {/* Ticket Cost, Paid, Balance, Sale Price & PAX Breakdown */}
              <div className="grid grid-cols-2 md:grid-cols-8 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ticket Cost ({form.airlineCurrency || 'PKR'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.ticketCostPrice || 0}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, ticketCostPrice: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Paid ({form.airlineCurrency || 'PKR'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.airlinePaidAmount || 0}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        airlinePaidAmount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Balance</label>
                  <div className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-100 font-mono-num font-semibold text-amber-700">
                    {formatTravelMoney(
                      form.airlineCurrency || 'PKR',
                      Math.max(
                        0,
                        (Number(form.ticketCostPrice) || 0) - (Number(form.airlinePaidAmount) || 0)
                      )
                    )}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-emerald-800 mb-1">
                    Sale Price ({form.airlineCurrency || 'PKR'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.ticketSalePrice || 0}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, ticketSalePrice: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-emerald-300 bg-white font-mono-num font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Adult</label>
                  <input
                    type="number"
                    min={0}
                    value={form.adultCount ?? 0}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        adultCount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Child</label>
                  <input
                    type="number"
                    min={0}
                    value={form.childCount ?? 0}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        childCount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Infant</label>
                  <input
                    type="number"
                    min={0}
                    value={form.infantCount ?? 0}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        infantCount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Total PAX</label>
                  <div className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-100 font-mono-num font-bold text-slate-900">
                    {totals.paxTotal}
                  </div>
                </div>
              </div>

              {(() => {
                const selPortal = airlinePortals.find((x) => x.id === form.airlinePortalId);
                if (!selPortal) return null;
                const costInPortalCur = convertTravelCurrency(
                  Number(form.ticketCostPrice) || 0,
                  form.airlineCurrency || selPortal.currency,
                  selPortal.currency,
                  localRates
                );
                const commInPortalCur = computePortalCommission(selPortal, costInPortalCur);
                return (
                  <div className="rounded-lg border border-sky-200 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="text-sky-900">
                      <span className="font-semibold">{selPortal.portalName}</span>:{' '}
                      <span className="text-slate-600">{formatPortalCommissionLabel(selPortal)}</span>
                    </div>
                    {commInPortalCur > 0 && Number(form.ticketCostPrice) > 0 && (
                      <div className="font-mono-num text-emerald-700 font-semibold">
                        Auto Commission: +{formatTravelMoney(selPortal.currency, commInPortalCur)} · Net Deduct:{' '}
                        {formatTravelMoney(
                          selPortal.currency,
                          Math.max(0, costInPortalCur - commInPortalCur)
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Section 2: VISA — Checkbox right next to Visa Details header; collapsed when unchecked */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-xs">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Visa Details</span>
                </div>

                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 cursor-pointer select-none font-semibold text-emerald-900">
                  <input
                    type="checkbox"
                    checked={form.applyVisaByUs}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        applyVisaByUs: e.target.checked,
                        visaStatus: e.target.checked ? 'new_apply' : 'already_have',
                      }))
                    }
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span>We Apply Visa (New Visa Lagana Hai)</span>
                </label>
              </div>

              <span className="text-[11px] font-medium text-slate-500">
                {form.applyVisaByUs
                  ? 'Agency will apply new visa'
                  : 'Visa Already Have (Client Own)'}
              </span>
            </div>

            {form.applyVisaByUs && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Visa Company Name
                    </label>
                    <input
                      type="text"
                      value={form.visaCompanyName || ''}
                      onChange={(e) => setForm((p) => ({ ...p, visaCompanyName: e.target.value }))}
                      placeholder="e.g. Al-Makkah Visa Co."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Invoice Number
                    </label>
                    <input
                      type="text"
                      value={form.visaInvoiceNo || ''}
                      onChange={(e) => setForm((p) => ({ ...p, visaInvoiceNo: e.target.value }))}
                      placeholder="e.g. VSA-204"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Total Visa</label>
                    <input
                      type="number"
                      min={1}
                      value={form.totalVisas ?? 1}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          totalVisas: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Visa Type</label>
                    <select
                      value={form.visaType}
                      onChange={(e) => setForm((p) => ({ ...p, visaType: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="Umrah Visa">Umrah Visa</option>
                      <option value="Visit Visa">Visit Visa</option>
                      <option value="Tourist Visa">Tourist Visa</option>
                      <option value="Transit Visa">Transit Visa</option>
                      <option value="Work Visa">Work Visa</option>
                      <option value="Family Visit Visa">Family Visit Visa</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Currency</label>
                    <select
                      value={form.visaCurrency || 'SAR'}
                      onChange={(e) => setForm((p) => ({ ...p, visaCurrency: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                    >
                      {TRAVEL_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Total Cost ({form.visaCurrency || 'SAR'})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={form.visaCostPrice}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, visaCostPrice: Number(e.target.value) || 0 }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Paid ({form.visaCurrency || 'SAR'})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={form.visaPaidAmount ?? 0}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          visaPaidAmount: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Balance</label>
                    <div className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 font-mono-num font-semibold text-amber-700">
                      {formatTravelMoney(
                        form.visaCurrency || 'SAR',
                        Math.max(
                          0,
                          (Number(form.visaCostPrice) || 0) - (Number(form.visaPaidAmount) || 0)
                        )
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-emerald-800 mb-1">
                      Visa Sale Price ({form.visaCurrency || 'SAR'})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={form.visaSalePrice}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, visaSalePrice: Number(e.target.value) || 0 }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-emerald-300 font-mono-num font-semibold"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 3: HOTELS (Multiple hotels supported via + Add Hotel + Currency per hotel) */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-xs">
                <Hotel className="w-4 h-4 text-amber-600" />
                <span>Hotels ({form.hotels.length})</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    hotels: [
                      ...p.hotels,
                      {
                        ...createEmptyHotel(targetCur),
                        city: p.hotels.length === 1 ? 'Madinah' : 'Makkah',
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Hotel</span>
              </button>
            </div>

            <div className="space-y-3">
              {form.hotels.map((h, idx) => {
                const hCur = h.currency || 'SAR';
                const hCalc = computeHotelRowTotals(h);
                return (
                  <div
                    key={h.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">Hotel #{idx + 1}</span>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-[11px] font-mono-num text-slate-600">
                          Total Cost: <strong>{formatTravelMoney(hCur, hCalc.totalCost)}</strong>
                        </span>
                        <span className="text-[11px] font-mono-num text-emerald-700">
                          Total Sale: <strong>{formatTravelMoney(hCur, hCalc.totalSale)}</strong>
                        </span>
                        <span
                          className={`text-[11px] font-mono-num ${
                            hCalc.balance > 0 ? 'text-amber-700' : 'text-slate-500'
                          }`}
                        >
                          Bal: <strong>{formatTravelMoney(hCur, hCalc.balance)}</strong>
                        </span>
                        {form.hotels.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                hotels: p.hotels.filter((x) => x.id !== h.id),
                              }))
                            }
                            className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Remove Hotel"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Hotel Company / Supplier
                        </label>
                        <input
                          type="text"
                          value={h.companyName || ''}
                          onChange={(e) => updateHotel(h.id, { companyName: e.target.value })}
                          placeholder="e.g. Al-Haram Hospitality"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Supplier Inv #
                        </label>
                        <input
                          type="text"
                          value={h.invoiceNo || ''}
                          onChange={(e) => updateHotel(h.id, { invoiceNo: e.target.value })}
                          placeholder="e.g. HTL-88"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Hotel Name
                        </label>
                        <input
                          type="text"
                          value={h.hotelName}
                          onChange={(e) => updateHotel(h.id, { hotelName: e.target.value })}
                          placeholder="e.g. Voco Makkah / Anwar"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          City
                        </label>
                        <input
                          type="text"
                          value={h.city}
                          onChange={(e) => updateHotel(h.id, { city: e.target.value })}
                          placeholder="Makkah / Madinah"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Room Type
                        </label>
                        <select
                          value={h.roomType}
                          onChange={(e) => updateHotel(h.id, { roomType: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                        >
                          <option value="Sharing">Sharing</option>
                          <option value="Quad">Quad (4 Bed)</option>
                          <option value="Triple">Triple (3 Bed)</option>
                          <option value="Double">Double (2 Bed)</option>
                          <option value="Single">Single</option>
                          <option value="Suite">Suite</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-8 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Total Rooms
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={h.totalRooms ?? 1}
                          onChange={(e) =>
                            updateHotel(h.id, {
                              totalRooms: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Check In
                        </label>
                        <input
                          type="date"
                          value={h.checkIn}
                          onChange={(e) => updateHotel(h.id, { checkIn: e.target.value })}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Check Out
                        </label>
                        <input
                          type="date"
                          value={h.checkOut}
                          onChange={(e) => updateHotel(h.id, { checkOut: e.target.value })}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Total Nights
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={h.totalNights}
                          onChange={(e) =>
                            updateHotel(h.id, {
                              totalNights: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Currency
                        </label>
                        <select
                          value={hCur}
                          onChange={(e) => updateHotel(h.id, { currency: e.target.value })}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                        >
                          {TRAVEL_CURRENCIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Cost / Night ({hCur})
                        </label>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={h.costPerNight}
                          onChange={(e) =>
                            updateHotel(h.id, {
                              costPerNight: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Paid ({hCur})
                        </label>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={h.paidAmount ?? 0}
                          onChange={(e) =>
                            updateHotel(h.id, {
                              paidAmount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-800 mb-1">
                          Sale / Night ({hCur})
                        </label>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={h.salePrice}
                          onChange={(e) =>
                            updateHotel(h.id, {
                              salePrice: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-emerald-300 bg-white font-mono-num font-semibold"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 4: OTHER SERVICE — ZIYARAT (with Supplier, Paid, Balance & Currency) */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-xs">
                <Compass className="w-4 h-4 text-teal-600" />
                <span>Other Service: Ziyarat</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  ['None', 'Makkah Ziyarat', 'Madinah Ziyarat', 'Both'] as TravelZiyaratType[]
                ).map((zt) => (
                  <button
                    key={zt}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, ziyaratType: zt }))}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      form.ziyaratType === zt
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {zt === 'Both' ? 'Both (Makkah & Madinah)' : zt}
                  </button>
                ))}
              </div>
            </div>

            {form.ziyaratType !== 'None' && (
              <div className="grid grid-cols-2 md:grid-cols-7 gap-2.5">
                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ziyarat Supplier / Company
                  </label>
                  <input
                    type="text"
                    value={form.ziyaratCompanyName || ''}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, ziyaratCompanyName: e.target.value }))
                    }
                    placeholder="e.g. Haramain Transport"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Invoice #</label>
                  <input
                    type="text"
                    value={form.ziyaratInvoiceNo || ''}
                    onChange={(e) => setForm((p) => ({ ...p, ziyaratInvoiceNo: e.target.value }))}
                    placeholder="ZYT-01"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Currency</label>
                  <select
                    value={form.ziyaratCurrency || 'SAR'}
                    onChange={(e) => setForm((p) => ({ ...p, ziyaratCurrency: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-semibold"
                  >
                    {TRAVEL_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Total Cost ({form.ziyaratCurrency || 'SAR'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.ziyaratCostPrice}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, ziyaratCostPrice: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Paid ({form.ziyaratCurrency || 'SAR'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.ziyaratPaidAmount ?? 0}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        ziyaratPaidAmount: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-800 mb-1">
                    Sale Price ({form.ziyaratCurrency || 'SAR'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={form.ziyaratSalePrice}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, ziyaratSalePrice: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-emerald-300 font-mono-num font-semibold"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Package Notes / Terms
            </label>
            <textarea
              rows={2}
              value={form.notes || ''}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Optional package inclusions, baggage notes, or terms..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
            />
          </div>

          {/* Exchange Rates Editor (Collapsible) */}
          {ratesOpen && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">
                    Currency Conversion Rates (Units per 1 USD)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Adjust rates used to convert OMR, SAR, PKR, AED, USD into your selected Total Currency.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLocalRates({ ...DEFAULT_TRAVEL_RATES_PER_USD })}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  Reset Defaults
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-48 overflow-y-auto pr-1">
                {Array.from(
                  new Set([
                    targetCur,
                    currency,
                    'USD',
                    'OMR',
                    'PKR',
                    'SAR',
                    'AED',
                    'QAR',
                    'KWD',
                    'BHD',
                    'GBP',
                    'EUR',
                    'INR',
                    'BDT',
                    'CAD',
                    'AUD',
                    'TRY',
                    ...TRAVEL_CURRENCIES,
                  ])
                ).map((c) => {
                  const perTarget = convertTravelCurrency(1, c, targetCur, localRates);
                  return (
                    <div key={c}>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        1 USD = {c}
                      </label>
                      <input
                        type="number"
                        step="any"
                        min={0.0001}
                        disabled={c === 'USD'}
                        value={localRates[c] ?? DEFAULT_TRAVEL_RATES_PER_USD[c] ?? 1}
                        onChange={(e) =>
                          setLocalRates((prev) => ({
                            ...prev,
                            [c]: Math.max(0.0001, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-mono-num text-xs disabled:bg-slate-100"
                      />
                      {c !== targetCur && (
                        <div className="text-[10px] text-slate-500 font-mono-num mt-0.5">
                          1 {c} = {perTarget.toFixed(perTarget < 1 ? 3 : 2)} {targetCur}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer with Multi-Currency Converter (Company Currency + World Currencies) */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 space-y-2.5">
          {/* Mixed Currency Raw Breakdown if multiple currencies entered */}
          {(Object.keys(totals.byCurCost).length > 0 ||
            Object.keys(totals.byCurSale).length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pb-2 border-b border-slate-200/80">
              <div>
                <span className="font-semibold text-slate-600">Component Costs: </span>
                <span className="font-mono-num">
                  {Object.entries(totals.byCurCost)
                    .map(([c, v]) => formatTravelMoney(c, v))
                    .join(' + ') || '0'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-600">Component Sales: </span>
                <span className="font-mono-num">
                  {Object.entries(totals.byCurSale)
                    .map(([c, v]) => formatTravelMoney(c, v))
                    .join(' + ') || '0'}
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-600 font-semibold">Total Currency:</span>
                <div className="inline-flex items-center gap-1 p-0.5 bg-white rounded-lg border border-slate-200">
                  {Array.from(new Set([currency, 'OMR', 'PKR', 'SAR', 'AED', 'USD']))
                    .filter(Boolean)
                    .slice(0, 4)
                    .map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, displayCurrency: c }))}
                        className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          targetCur === c
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  <select
                    value={targetCur}
                    onChange={(e) => setForm((p) => ({ ...p, displayCurrency: e.target.value }))}
                    className="px-1.5 py-1 text-[11px] font-bold text-slate-700 bg-transparent cursor-pointer focus:outline-none"
                  >
                    {TRAVEL_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setRatesOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  title="Edit Exchange Rates"
                >
                  <RefreshCw className="w-3 h-3 text-emerald-600" />
                  <span>Rates</span>
                </button>
              </div>

              <div>
                <span className="text-slate-500">Total Cost: </span>
                <strong className="font-mono-num text-slate-800">
                  {formatTravelMoney(targetCur, totals.convertedCost)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Paid: </span>
                <strong className="font-mono-num text-slate-700">
                  {formatTravelMoney(targetCur, totals.convertedPaid)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Sup. Bal: </span>
                <strong
                  className={`font-mono-num ${
                    totals.supplierBalance > 0 ? 'text-amber-700' : 'text-slate-600'
                  }`}
                >
                  {formatTravelMoney(targetCur, totals.supplierBalance)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Total Sale: </span>
                <strong className="font-mono-num text-emerald-700 text-sm">
                  {formatTravelMoney(targetCur, totals.convertedSale)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Profit: </span>
                <strong
                  className={`font-mono-num ${
                    totals.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {formatTravelMoney(targetCur, totals.profit)}
                </strong>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>{initialPackage ? 'Update Package' : 'Save Package'}</span>
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500">
            <MapPin className="w-3 h-3 inline mr-0.5 text-slate-400" />
            Cost prices remain internal only — Customer Invoices display Sale Prices only.
          </div>
        </div>
      </form>
    </div>
  );
};
