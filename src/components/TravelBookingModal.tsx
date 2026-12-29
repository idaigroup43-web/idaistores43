import React, { useEffect, useState } from 'react';
import {
  Building2,
  Bus,
  Car,
  Check,
  Hotel,
  Package,
  Plane,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  TravelBookingDetails,
  TravelPaxRecord,
  TravelServiceCategory,
} from '../types';
import { todayStr, uid } from '../data/store';
import { cleanAirSector, formatAirSectorDisplay, splitAirSector } from '../data/airports';
import { AirportInput } from './AirportInput';

export function createEmptyTravelBooking(
  category: TravelServiceCategory = 'Travel Package'
): TravelBookingDetails {
  return {
    serviceCategory: category,
    packageName: '',
    origin: '',
    destination: '',
    departureDate: todayStr(),
    returnDate: '',
    nights: 0,
    supplierName: '',
    hotelName: '',
    hotelCity: '',
    roomType: '',
    mealPlan: 'Bed & Breakfast',
    checkInDate: '',
    checkOutDate: '',
    roomsCount: 1,
    hotelVoucherNo: '',
    airlineName: '',
    flightNo: '',
    flightSector: '',
    flightDate: '',
    flightTime: '',
    pnrCode: '',
    ticketNumber: '',
    cabinClass: 'Economy',
    baggage: '30 KG',
    busOperator: '',
    busRoute: '',
    busSeatNo: '',
    busDate: '',
    transportType: '',
    pickupPoint: '',
    dropoffPoint: '',
    vehicleDetails: '',
    driverContact: '',
    paxList: [
      {
        id: uid(),
        fullName: '',
        paxType: 'Adult',
        passportOrCnic: '',
        nationality: 'Pakistani',
        passportExpiry: '',
        ticketNo: '',
        pnr: '',
        seatNo: '',
        visaNo: '',
        notes: '',
      },
    ],
    notes: '',
  };
}

interface TravelBookingModalProps {
  open: boolean;
  initialBooking?: TravelBookingDetails;
  partyNameHint?: string;
  onSave: (
    booking: TravelBookingDetails,
    quickInvoiceLines?: { name: string; qty: number; price: number }[]
  ) => void;
  onClose: () => void;
  allowAddLinesToInvoice?: boolean;
}

const SERVICE_CATEGORIES: {
  id: TravelServiceCategory;
  label: string;
  icon: React.ReactNode;
}[] = [
  { id: 'Travel Package', label: 'Travel Package', icon: <Package className="w-3.5 h-3.5" /> },
  { id: 'Hotel', label: 'Hotel', icon: <Hotel className="w-3.5 h-3.5" /> },
  { id: 'Airline Ticket', label: 'Airline Ticket', icon: <Plane className="w-3.5 h-3.5" /> },
  { id: 'Bus Ticket', label: 'Bus Ticket', icon: <Bus className="w-3.5 h-3.5" /> },
  { id: 'Transport', label: 'Transport', icon: <Car className="w-3.5 h-3.5" /> },
  { id: 'Combined', label: 'All / Combined', icon: <Building2 className="w-3.5 h-3.5" /> },
];

export const TravelBookingModal: React.FC<TravelBookingModalProps> = ({
  open,
  initialBooking,
  partyNameHint,
  onSave,
  onClose,
  allowAddLinesToInvoice = false,
}) => {
  const [form, setForm] = useState<TravelBookingDetails>(() =>
    initialBooking ? structuredClone(initialBooking) : createEmptyTravelBooking()
  );
  const [activeSection, setActiveSection] = useState<
    'all' | 'package' | 'hotel' | 'airline' | 'bus_transport' | 'pax'
  >('all');
  const [queuedLines, setQueuedLines] = useState<
    { id: string; name: string; qty: number; price: number }[]
  >([]);

  useEffect(() => {
    if (open) {
      const base = initialBooking
        ? structuredClone(initialBooking)
        : createEmptyTravelBooking();
      if (
        partyNameHint &&
        base.paxList.length > 0 &&
        !base.paxList[0].fullName &&
        partyNameHint !== 'Cash Sale'
      ) {
        base.paxList[0].fullName = partyNameHint;
      }
      setForm(base);
      setActiveSection('all');
      setQueuedLines([]);
    }
  }, [open, initialBooking, partyNameHint]);

  if (!open) return null;

  const addPax = () => {
    setForm((prev) => ({
      ...prev,
      paxList: [
        ...prev.paxList,
        {
          id: uid(),
          fullName: '',
          paxType: 'Adult',
          passportOrCnic: '',
          nationality: 'Pakistani',
          passportExpiry: '',
          ticketNo: prev.ticketNumber || '',
          pnr: prev.pnrCode || '',
          seatNo: '',
          visaNo: '',
          notes: '',
        },
      ],
    }));
  };

  const updatePax = (id: string, patch: Partial<TravelPaxRecord>) => {
    setForm((prev) => ({
      ...prev,
      paxList: prev.paxList.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const removePax = (id: string) => {
    setForm((prev) => ({
      ...prev,
      paxList: prev.paxList.filter((p) => p.id !== id),
    }));
  };

  const queueQuickLine = (label: string) => {
    const paxCount = Math.max(1, form.paxList.filter((p) => p.fullName.trim()).length || 1);
    setQueuedLines((prev) => [
      ...prev,
      { id: uid(), name: label, qty: paxCount, price: 0 },
    ]);
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: TravelBookingDetails = {
      ...form,
      flightSector: formatAirSectorDisplay(form.flightSector),
      paxList: form.paxList.filter(
        (p) =>
          p.fullName.trim() ||
          p.passportOrCnic.trim() ||
          (p.ticketNo || '').trim() ||
          (p.pnr || '').trim()
      ),
    };
    onSave(
      cleaned,
      queuedLines
        .filter((q) => q.name.trim())
        .map((q) => ({ name: q.name.trim(), qty: q.qty || 1, price: q.price || 0 }))
    );
  };

  const showPkg =
    activeSection === 'all' || activeSection === 'package';
  const showHotel =
    activeSection === 'all' || activeSection === 'hotel';
  const showAirline =
    activeSection === 'all' || activeSection === 'airline';
  const showBusTransport =
    activeSection === 'all' || activeSection === 'bus_transport';
  const showPax = activeSection === 'all' || activeSection === 'pax';

  return (
    <div className="fixed inset-0 z-[65] bg-slate-900/60 flex items-center justify-center p-4">
      <form
        onSubmit={handleConfirm}
        className="bg-white rounded-2xl border border-[var(--app-border)] shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#062118] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Plane className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-base font-bold">
                Travel Agency Booking — Package, Hotel, Tickets, Transport &amp; PAX
              </h3>
              <p className="text-[11px] text-emerald-200/80">
                Attach full travel itinerary, tickets, transport &amp; passenger manifest to this document
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Service Category Selector + Section Tabs */}
        <div className="px-6 py-3 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {SERVICE_CATEGORIES.map((cat) => {
              const active = form.serviceCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, serviceCategory: cat.id }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--app-primary)] border-[var(--app-primary)] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  {cat.icon}
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-200 p-1 rounded-lg text-[11px] font-semibold">
            {(
              [
                { id: 'all', label: 'All Sections' },
                { id: 'package', label: 'Package' },
                { id: 'hotel', label: 'Hotel' },
                { id: 'airline', label: 'Airline Ticket' },
                { id: 'bus_transport', label: 'Bus & Transport' },
                { id: 'pax', label: `PAX (${form.paxList.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  activeSection === tab.id
                    ? 'bg-emerald-50 text-emerald-800 font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* 1. Travel Package & Route */}
          {showPkg && (
            <section className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Package className="w-4 h-4 text-emerald-700" />
                  <span>Travel Package &amp; Route Details</span>
                </div>
                {allowAddLinesToInvoice && (
                  <button
                    type="button"
                    onClick={() =>
                      queueQuickLine(
                        form.packageName
                          ? `Travel Package: ${form.packageName}${form.destination ? ` (${form.destination})` : ''}`
                          : `Travel Package${form.destination ? ` - ${form.destination}` : ''}`
                      )
                    }
                    className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-semibold cursor-pointer"
                  >
                    + Add Package Line to Invoice
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Package Name / Tour Title
                  </label>
                  <input
                    type="text"
                    value={form.packageName || ''}
                    onChange={(e) => setForm((p) => ({ ...p, packageName: e.target.value }))}
                    placeholder="e.g. 14 Days Umrah Economy / Dubai Tour"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Origin City</label>
                  <input
                    type="text"
                    value={form.origin || ''}
                    onChange={(e) => setForm((p) => ({ ...p, origin: e.target.value }))}
                    placeholder="e.g. Lahore / Karachi"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Destination</label>
                  <input
                    type="text"
                    value={form.destination || ''}
                    onChange={(e) => setForm((p) => ({ ...p, destination: e.target.value }))}
                    placeholder="e.g. Makkah / Dubai"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Departure Date</label>
                  <input
                    type="date"
                    value={form.departureDate || ''}
                    onChange={(e) => setForm((p) => ({ ...p, departureDate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Return Date</label>
                  <input
                    type="date"
                    value={form.returnDate || ''}
                    onChange={(e) => setForm((p) => ({ ...p, returnDate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nights</label>
                  <input
                    type="number"
                    min="0"
                    value={form.nights || ''}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, nights: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    placeholder="0"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Supplier / Vendor / Consolidator
                  </label>
                  <input
                    type="text"
                    value={form.supplierName || ''}
                    onChange={(e) => setForm((p) => ({ ...p, supplierName: e.target.value }))}
                    placeholder="GDS / Supplier / Agent name"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 2. Hotel Details */}
          {showHotel && (
            <section className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Hotel className="w-4 h-4 text-emerald-700" />
                  <span>Hotel Booking Details</span>
                </div>
                {allowAddLinesToInvoice && (
                  <button
                    type="button"
                    onClick={() =>
                      queueQuickLine(
                        form.hotelName
                          ? `Hotel Stay: ${form.hotelName}${form.hotelCity ? ` (${form.hotelCity})` : ''}`
                          : 'Hotel Booking'
                      )
                    }
                    className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-semibold cursor-pointer"
                  >
                    + Add Hotel Line to Invoice
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hotel Name</label>
                  <input
                    type="text"
                    value={form.hotelName || ''}
                    onChange={(e) => setForm((p) => ({ ...p, hotelName: e.target.value }))}
                    placeholder="e.g. Hilton Makkah / Swissotel"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hotel City</label>
                  <input
                    type="text"
                    value={form.hotelCity || ''}
                    onChange={(e) => setForm((p) => ({ ...p, hotelCity: e.target.value }))}
                    placeholder="City"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Room Type</label>
                  <input
                    type="text"
                    value={form.roomType || ''}
                    onChange={(e) => setForm((p) => ({ ...p, roomType: e.target.value }))}
                    placeholder="Quad / Triple / Double / Sharing"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Meal Plan</label>
                  <select
                    value={form.mealPlan || 'Bed & Breakfast'}
                    onChange={(e) => setForm((p) => ({ ...p, mealPlan: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Room Only">Room Only</option>
                    <option value="Bed & Breakfast">Bed &amp; Breakfast</option>
                    <option value="Half Board">Half Board</option>
                    <option value="Full Board">Full Board</option>
                    <option value="All Inclusive">All Inclusive</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Check-In Date</label>
                  <input
                    type="date"
                    value={form.checkInDate || ''}
                    onChange={(e) => setForm((p) => ({ ...p, checkInDate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Check-Out Date</label>
                  <input
                    type="date"
                    value={form.checkOutDate || ''}
                    onChange={(e) => setForm((p) => ({ ...p, checkOutDate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Rooms</label>
                  <input
                    type="number"
                    min="1"
                    value={form.roomsCount ?? 1}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        roomsCount: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Voucher / Confirmation #
                  </label>
                  <input
                    type="text"
                    value={form.hotelVoucherNo || ''}
                    onChange={(e) => setForm((p) => ({ ...p, hotelVoucherNo: e.target.value }))}
                    placeholder="HTL-VCH-001"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 3. Airline Ticket Details */}
          {showAirline && (
            <section className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Plane className="w-4 h-4 text-emerald-700" />
                  <span>Airline Ticket &amp; Flight Record</span>
                </div>
                {allowAddLinesToInvoice && (
                  <button
                    type="button"
                    onClick={() =>
                      queueQuickLine(
                        form.airlineName
                          ? `Airline Ticket: ${form.airlineName}${form.flightSector ? ` (${form.flightSector})` : ''}${form.pnrCode ? ` PNR:${form.pnrCode}` : ''}`
                          : 'Airline Ticket'
                      )
                    }
                    className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-semibold cursor-pointer"
                  >
                    + Add Airline Ticket Line
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Airline Name</label>
                  <input
                    type="text"
                    value={form.airlineName || ''}
                    onChange={(e) => setForm((p) => ({ ...p, airlineName: e.target.value }))}
                    placeholder="e.g. PIA / Emirates / Saudia"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Flight No.</label>
                  <input
                    type="text"
                    value={form.flightNo || ''}
                    onChange={(e) => setForm((p) => ({ ...p, flightNo: e.target.value }))}
                    placeholder="e.g. EK-625"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Departure (Airport)
                    </label>
                    <AirportInput
                      value={splitAirSector(form.flightSector)[0]}
                      onChange={(code) => {
                        const [, arr] = splitAirSector(form.flightSector);
                        setForm((p) => ({
                          ...p,
                          flightSector: cleanAirSector(code, arr),
                        }));
                      }}
                      placeholder="e.g. MCT"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Arrival (Airport)
                    </label>
                    <AirportInput
                      value={splitAirSector(form.flightSector)[1]}
                      onChange={(code) => {
                        const [dep] = splitAirSector(form.flightSector);
                        setForm((p) => ({
                          ...p,
                          flightSector: cleanAirSector(dep, code),
                        }));
                      }}
                      placeholder="e.g. JED"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">PNR Code</label>
                  <input
                    type="text"
                    value={form.pnrCode || ''}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, pnrCode: e.target.value.toUpperCase() }))
                    }
                    placeholder="6-char PNR"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ticket Number</label>
                  <input
                    type="text"
                    value={form.ticketNumber || ''}
                    onChange={(e) => setForm((p) => ({ ...p, ticketNumber: e.target.value }))}
                    placeholder="176-1234567890"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Flight Date</label>
                  <input
                    type="date"
                    value={form.flightDate || ''}
                    onChange={(e) => setForm((p) => ({ ...p, flightDate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Departure Time</label>
                  <input
                    type="time"
                    value={form.flightTime || ''}
                    onChange={(e) => setForm((p) => ({ ...p, flightTime: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cabin Class</label>
                  <select
                    value={form.cabinClass || 'Economy'}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        cabinClass: e.target.value as TravelBookingDetails['cabinClass'],
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Economy">Economy</option>
                    <option value="Premium Economy">Premium Economy</option>
                    <option value="Business">Business</option>
                    <option value="First">First</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Baggage Allowance</label>
                  <input
                    type="text"
                    value={form.baggage || ''}
                    onChange={(e) => setForm((p) => ({ ...p, baggage: e.target.value }))}
                    placeholder="e.g. 30 KG + 7 KG Hand Carry"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 4. Bus Ticket & Transport Details */}
          {showBusTransport && (
            <section className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Bus className="w-4 h-4 text-emerald-700" />
                  <span>Bus Ticket &amp; Ground Transport Details</span>
                </div>
                {allowAddLinesToInvoice && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        queueQuickLine(
                          form.busOperator
                            ? `Bus Ticket: ${form.busOperator}${form.busRoute ? ` (${form.busRoute})` : ''}`
                            : 'Bus Ticket'
                        )
                      }
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      + Add Bus Ticket Line
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        queueQuickLine(
                          form.transportType
                            ? `Transport: ${form.transportType}${form.pickupPoint ? ` (${form.pickupPoint} -> ${form.dropoffPoint || ''})` : ''}`
                            : 'Transport / Transfer'
                        )
                      }
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      + Add Transport Line
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bus Company / Operator
                  </label>
                  <input
                    type="text"
                    value={form.busOperator || ''}
                    onChange={(e) => setForm((p) => ({ ...p, busOperator: e.target.value }))}
                    placeholder="e.g. Daewoo / Faisal Movers / SAPTCO"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bus Route</label>
                  <input
                    type="text"
                    value={form.busRoute || ''}
                    onChange={(e) => setForm((p) => ({ ...p, busRoute: e.target.value }))}
                    placeholder="e.g. Makkah - Madinah"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bus Seat / Ticket #
                  </label>
                  <input
                    type="text"
                    value={form.busSeatNo || ''}
                    onChange={(e) => setForm((p) => ({ ...p, busSeatNo: e.target.value }))}
                    placeholder="e.g. Seat 12A / TKT-982"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bus Date</label>
                  <input
                    type="date"
                    value={form.busDate || ''}
                    onChange={(e) => setForm((p) => ({ ...p, busDate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transport Type</label>
                  <input
                    type="text"
                    value={form.transportType || ''}
                    onChange={(e) => setForm((p) => ({ ...p, transportType: e.target.value }))}
                    placeholder="GMC / Coaster / Hiace / Sedan"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pickup Point</label>
                  <input
                    type="text"
                    value={form.pickupPoint || ''}
                    onChange={(e) => setForm((p) => ({ ...p, pickupPoint: e.target.value }))}
                    placeholder="Airport / Hotel / Terminal"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Dropoff Point</label>
                  <input
                    type="text"
                    value={form.dropoffPoint || ''}
                    onChange={(e) => setForm((p) => ({ ...p, dropoffPoint: e.target.value }))}
                    placeholder="Hotel / Airport / City"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Vehicle &amp; Driver Contact
                  </label>
                  <input
                    type="text"
                    value={form.driverContact || ''}
                    onChange={(e) => setForm((p) => ({ ...p, driverContact: e.target.value }))}
                    placeholder="Driver name / phone"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 5. All PAX (Passengers) Details */}
          {showPax && (
            <section className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Users className="w-4 h-4 text-emerald-700" />
                  <span>All PAX (Passenger) Details ({form.paxList.length})</span>
                </div>
                <button
                  type="button"
                  onClick={addPax}
                  className="px-3 py-1.5 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Passenger (PAX)</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[var(--app-surface-muted)] border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-2.5 text-left font-semibold">#</th>
                      <th className="py-2 px-2.5 text-left font-semibold min-w-[160px]">
                        Passenger Name
                      </th>
                      <th className="py-2 px-2.5 text-left font-semibold">Type</th>
                      <th className="py-2 px-2.5 text-left font-semibold min-w-[130px]">
                        Passport / CNIC
                      </th>
                      <th className="py-2 px-2.5 text-left font-semibold">Nationality</th>
                      <th className="py-2 px-2.5 text-left font-semibold min-w-[125px]">
                        Ticket No.
                      </th>
                      <th className="py-2 px-2.5 text-left font-semibold">PNR</th>
                      <th className="py-2 px-2.5 text-left font-semibold">Seat / Visa</th>
                      <th className="py-2 px-2.5 text-center font-semibold">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {form.paxList.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-slate-400">
                          No passengers added. Click &ldquo;Add Passenger (PAX)&rdquo; to add.
                        </td>
                      </tr>
                    ) : (
                      form.paxList.map((pax, idx) => (
                        <tr key={pax.id}>
                          <td className="p-2 font-mono-num text-slate-500">{idx + 1}</td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={pax.fullName}
                              onChange={(e) =>
                                updatePax(pax.id, { fullName: e.target.value })
                              }
                              placeholder="Full Name (Passport)"
                              className="w-full px-2 py-1.5 border border-slate-200 rounded"
                            />
                          </td>
                          <td className="p-1.5">
                            <select
                              value={pax.paxType}
                              onChange={(e) =>
                                updatePax(pax.id, {
                                  paxType: e.target.value as TravelPaxRecord['paxType'],
                                })
                              }
                              className="px-2 py-1.5 border border-slate-200 rounded bg-white"
                            >
                              <option value="Adult">Adult</option>
                              <option value="Child">Child</option>
                              <option value="Infant">Infant</option>
                            </select>
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={pax.passportOrCnic}
                              onChange={(e) =>
                                updatePax(pax.id, {
                                  passportOrCnic: e.target.value.toUpperCase(),
                                })
                              }
                              placeholder="Passport / CNIC"
                              className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono-num uppercase"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={pax.nationality || ''}
                              onChange={(e) =>
                                updatePax(pax.id, { nationality: e.target.value })
                              }
                              placeholder="Nationality"
                              className="w-24 px-2 py-1.5 border border-slate-200 rounded"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={pax.ticketNo || ''}
                              onChange={(e) =>
                                updatePax(pax.id, { ticketNo: e.target.value })
                              }
                              placeholder="Ticket #"
                              className="w-full px-2 py-1.5 border border-slate-200 rounded font-mono-num"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={pax.pnr || ''}
                              onChange={(e) =>
                                updatePax(pax.id, { pnr: e.target.value.toUpperCase() })
                              }
                              placeholder="PNR"
                              className="w-20 px-2 py-1.5 border border-slate-200 rounded font-mono-num uppercase"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={pax.seatNo || ''}
                              onChange={(e) =>
                                updatePax(pax.id, { seatNo: e.target.value })
                              }
                              placeholder="Seat / Visa"
                              className="w-24 px-2 py-1.5 border border-slate-200 rounded font-mono-num"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => removePax(pax.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Remove Passenger"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Queued Invoice Lines Preview (when adding lines inside SalesDocumentEditor) */}
          {allowAddLinesToInvoice && queuedLines.length > 0 && (
            <section className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-bold text-emerald-900">
                Service Lines Queued to Add to Invoice ({queuedLines.length})
              </div>
              <div className="space-y-2">
                {queuedLines.map((ql) => (
                  <div
                    key={ql.id}
                    className="grid grid-cols-12 gap-2 items-center bg-white border border-emerald-200 rounded-lg p-2"
                  >
                    <input
                      type="text"
                      value={ql.name}
                      onChange={(e) =>
                        setQueuedLines((prev) =>
                          prev.map((x) => (x.id === ql.id ? { ...x, name: e.target.value } : x))
                        )
                      }
                      className="col-span-6 px-2.5 py-1.5 border border-slate-200 rounded text-xs"
                    />
                    <input
                      type="number"
                      min="1"
                      value={ql.qty}
                      onChange={(e) =>
                        setQueuedLines((prev) =>
                          prev.map((x) =>
                            x.id === ql.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x
                          )
                        )
                      }
                      placeholder="Qty/PAX"
                      className="col-span-2 px-2.5 py-1.5 border border-slate-200 rounded text-xs text-right font-mono-num"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={ql.price || ''}
                      onChange={(e) =>
                        setQueuedLines((prev) =>
                          prev.map((x) =>
                            x.id === ql.id ? { ...x, price: Number(e.target.value) || 0 } : x
                          )
                        )
                      }
                      placeholder="Rate / Price"
                      className="col-span-3 px-2.5 py-1.5 border border-slate-200 rounded text-xs text-right font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() => setQueuedLines((prev) => prev.filter((x) => x.id !== ql.id))}
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Travel / Visa / Itinerary Notes
            </label>
            <textarea
              rows={2}
              value={form.notes || ''}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Special requests, visa remarks, reporting time, baggage or hotel instructions..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--app-border)] bg-[var(--app-surface-muted)] flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500">
            Service:{' '}
            <strong className="text-slate-900">{form.serviceCategory}</strong> · PAX:{' '}
            <strong className="font-mono-num text-slate-900">
              {form.paxList.filter((p) => p.fullName.trim()).length}
            </strong>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Save Travel Details</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
