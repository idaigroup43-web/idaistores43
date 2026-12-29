import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FileCheck2,
  Globe2,
  MapPin,
  Plus,
  Printer,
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
  TravelPaxRecord,
  TravelVisaApplication,
  TravelVisaDocsChecklist,
  TravelVisaStatus,
} from '../types';
import {
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  getNextFormattedInvoiceNo,
  matchesFirmFilter,
  todayStr,
  uid,
} from '../data/store';
import { getCurrencyDecimals } from '../data/currencies';
import {
  convertTravelCurrency,
  DEFAULT_TRAVEL_RATES_PER_USD,
  formatTravelMoney,
  TRAVEL_CURRENCIES,
} from './TravelPackageModal';

export const DEFAULT_VISA_COUNTRIES = [
  'Saudi Arabia',
  'United Arab Emirates (UAE / Dubai)',
  'Oman',
  'Qatar',
  'Bahrain',
  'Kuwait',
  'United Kingdom (UK)',
  'Schengen / Europe',
  'United States (USA)',
  'Canada',
  'Australia',
  'Turkey',
  'Malaysia',
  'Thailand',
  'Azerbaijan',
  'China',
  'Singapore',
  'Iraq',
  'Iran',
  'Egypt',
  'Jordan',
];

export const DEFAULT_PAX_NATIONALITIES = [
  'Pakistani',
  'Omani',
  'Indian',
  'Bangladeshi',
  'Emirati',
  'Saudi',
  'Egyptian',
  'Filipino',
  'Nepali',
  'Sri Lankan',
  'Yemeni',
  'Sudanese',
  'Jordanian',
  'British',
  'American',
  'Canadian',
  'Afghan',
];

const VISA_CATEGORIES = [
  'Visit / Tourist Visa',
  'Work / Employment Visa',
  'Umrah Visa',
  'Business Visa',
  'Student Visa',
  'Family / Residence Visa',
  'Transit Visa',
  'Medical Visa',
  'E-Visa / On-Arrival',
];

const VISA_DURATIONS = [
  '14 Days',
  '30 Days',
  '60 Days',
  '90 Days',
  '6 Months',
  '1 Year',
  '2 Years',
  '3 Years',
  '5 Years',
];

const VISA_STATUSES: TravelVisaStatus[] = [
  'Documents Pending',
  'Submitted to Embassy',
  'Under Process',
  'Approved / Stamped',
  'Delivered',
  'Rejected',
];

const STATUS_BADGE: Record<TravelVisaStatus, string> = {
  'Documents Pending': 'bg-amber-50 text-amber-800 border-amber-200',
  'Submitted to Embassy': 'bg-sky-50 text-sky-800 border-sky-200',
  'Under Process': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'Approved / Stamped': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Delivered: 'bg-teal-50 text-teal-800 border-teal-200',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
};

const DOC_CHECKLIST_ITEMS: { key: keyof TravelVisaDocsChecklist; label: string }[] = [
  { key: 'passportCopy', label: 'Passport Copy' },
  { key: 'photos', label: 'Photos' },
  { key: 'cnicOrResidenceId', label: 'CNIC / Resident ID' },
  { key: 'bankStatement', label: 'Bank Statement' },
  { key: 'policeClearance', label: 'Police Clearance' },
  { key: 'medicalReport', label: 'Medical / Gamca' },
  { key: 'ticketReservation', label: 'Ticket Booking' },
  { key: 'hotelBooking', label: 'Hotel Booking' },
  { key: 'invitationOrOfferLetter', label: 'Offer / Invitation' },
];

const EMPTY_CHECKLIST: TravelVisaDocsChecklist = {
  passportCopy: true,
  photos: true,
  cnicOrResidenceId: false,
  bankStatement: false,
  policeClearance: false,
  medicalReport: false,
  ticketReservation: false,
  hotelBooking: false,
  invitationOrOfferLetter: false,
};

interface TravelVisaConsultancyTabProps {
  biz: BusinessProfile;
  search: string;
  externalOpenNewTick?: number;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveInvoice: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onPrintInvoice: (inv: InvoiceRecord, docTitle?: string, autoPrint?: boolean) => void;
}

function roundVisaAmt(val: number, cur: string): number {
  const decimals = getCurrencyDecimals(cur);
  return Number((Number(val) || 0).toFixed(decimals));
}

function createEmptyVisaApplication(biz: BusinessProfile): TravelVisaApplication {
  const defFirm = getDefaultFirm(biz);
  const nextNo = `VIS-${1001 + (biz.travelVisaApplications || []).length}`;
  return {
    id: uid(),
    applicationNo: nextNo,
    date: todayStr(),
    firmId: defFirm.id,
    firmName: defFirm.name,
    partyId: '',
    partyName: '',
    phone: '',
    paxName: '',
    paxType: 'Adult',
    paxNationality: (biz.travelVisaNationalities || DEFAULT_PAX_NATIONALITIES)[0] || 'Pakistani',
    passportNo: '',
    passportIssueDate: '',
    passportExpiry: '',
    cnicOrId: '',
    extraPax: [],
    destinationCountry: (biz.travelVisaCountries || DEFAULT_VISA_COUNTRIES)[0] || 'Saudi Arabia',
    visaCategory: 'Visit / Tourist Visa',
    visaDuration: '30 Days',
    entryType: 'Single Entry',
    visaNumber: '',
    embassyOrSupplierName: '',
    supplierInvoiceNo: '',
    submissionDate: '',
    biometricDate: '',
    approvalDate: '',
    visaExpiryDate: '',
    applicationStatus: 'Documents Pending',
    docsChecklist: { ...EMPTY_CHECKLIST },
    currency: biz.currency || 'PKR',
    visaQty: 1,
    embassyFeeCost: 0,
    vendorServiceCost: 0,
    totalCost: 0,
    supplierPaidAmount: 0,
    salePrice: 0,
    paidAmount: 0,
    paymentMethod: 'Cash',
    notes: '',
    createdAt: new Date().toISOString(),
  };
}

export const TravelVisaConsultancyTab: React.FC<TravelVisaConsultancyTabProps> = ({
  biz,
  search,
  externalOpenNewTick = 0,
  onUpdateBiz,
  onSaveInvoice,
  onPrintInvoice,
}) => {
  const rates = biz.travelExchangeRates || DEFAULT_TRAVEL_RATES_PER_USD;
  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const applications = useMemo(
    () =>
      [...(biz.travelVisaApplications || [])].sort((a, b) =>
        (b.date || '').localeCompare(a.date || '') ||
        (b.createdAt || '').localeCompare(a.createdAt || '')
      ),
    [biz.travelVisaApplications]
  );

  const countriesList = useMemo(() => {
    const set = new Set<string>([
      ...DEFAULT_VISA_COUNTRIES,
      ...(biz.travelVisaCountries || []),
      ...applications.map((a) => a.destinationCountry).filter(Boolean),
    ]);
    return Array.from(set);
  }, [biz.travelVisaCountries, applications]);

  const nationalitiesList = useMemo(() => {
    const set = new Set<string>([
      ...DEFAULT_PAX_NATIONALITIES,
      ...(biz.travelVisaNationalities || []),
      ...applications.map((a) => a.paxNationality).filter(Boolean),
    ]);
    return Array.from(set);
  }, [biz.travelVisaNationalities, applications]);

  // Filters
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [nationalityFilter, setNationalityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TravelVisaStatus>('all');
  const [firmFilter, setFirmFilter] = useState<string>('all');
  const [localSearch, setLocalSearch] = useState<string>('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TravelVisaApplication>(() => createEmptyVisaApplication(biz));
  const [createInvoiceOnSave, setCreateInvoiceOnSave] = useState<boolean>(true);
  const [printAfterSave, setPrintAfterSave] = useState<boolean>(false);

  // Quick add Country / Nationality
  const [addingCountry, setAddingCountry] = useState(false);
  const [newCountryText, setNewCountryText] = useState('');
  const [addingNationality, setAddingNationality] = useState(false);
  const [newNationalityText, setNewNationalityText] = useState('');

  // Master setup modal for Countries & Nationalities
  const [mastersOpen, setMastersOpen] = useState(false);
  const [masterCountryInput, setMasterCountryInput] = useState('');
  const [masterNationalityInput, setMasterNationalityInput] = useState('');

  // Receive Payment modal
  const [payModalApp, setPayModalApp] = useState<TravelVisaApplication | null>(null);
  const [payAddAmt, setPayAddAmt] = useState<number>(0);
  const [payAddMethod, setPayAddMethod] = useState<string>('Cash');

  // External trigger from top "New Visa Sale" header button
  React.useEffect(() => {
    if (externalOpenNewTick > 0) {
      openAddVisaModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenNewTick]);

  const openAddVisaModal = () => {
    setEditingId(null);
    setForm(createEmptyVisaApplication(biz));
    setCreateInvoiceOnSave(true);
    setPrintAfterSave(false);
    setAddingCountry(false);
    setAddingNationality(false);
    setModalOpen(true);
  };

  const openEditVisaModal = (app: TravelVisaApplication) => {
    setEditingId(app.id);
    setForm(structuredClone(app));
    setCreateInvoiceOnSave(Boolean(app.linkedInvoiceId));
    setPrintAfterSave(false);
    setAddingCountry(false);
    setAddingNationality(false);
    setModalOpen(true);
  };

  const filteredApps = useMemo(() => {
    const q = (localSearch || search).trim().toLowerCase();
    return applications.filter((app) => {
      if (!matchesFirmFilter(app, firmFilter, firms)) return false;
      if (countryFilter !== 'all' && app.destinationCountry !== countryFilter) return false;
      if (nationalityFilter !== 'all' && app.paxNationality !== nationalityFilter) return false;
      if (statusFilter !== 'all' && app.applicationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        app.applicationNo.toLowerCase().includes(q) ||
        app.paxName.toLowerCase().includes(q) ||
        app.paxNationality.toLowerCase().includes(q) ||
        app.destinationCountry.toLowerCase().includes(q) ||
        app.passportNo.toLowerCase().includes(q) ||
        app.partyName.toLowerCase().includes(q) ||
        (app.visaNumber || '').toLowerCase().includes(q) ||
        (app.visaCategory || '').toLowerCase().includes(q) ||
        (app.embassyOrSupplierName || '').toLowerCase().includes(q)
      );
    });
  }, [applications, localSearch, search, firmFilter, firms, countryFilter, nationalityFilter, statusFilter]);

  const kpis = useMemo(() => {
    let totalSaleBiz = 0;
    let totalCostBiz = 0;
    let totalBalanceBiz = 0;
    let inProcessCount = 0;
    let approvedDeliveredCount = 0;
    let totalVisas = 0;

    for (const app of filteredApps) {
      totalVisas += Math.max(1, Number(app.visaQty) || 1);
      if (
        app.applicationStatus === 'Documents Pending' ||
        app.applicationStatus === 'Submitted to Embassy' ||
        app.applicationStatus === 'Under Process'
      ) {
        inProcessCount += 1;
      } else if (
        app.applicationStatus === 'Approved / Stamped' ||
        app.applicationStatus === 'Delivered'
      ) {
        approvedDeliveredCount += 1;
      }
      const saleBiz = convertTravelCurrency(
        app.salePrice || 0,
        app.currency || biz.currency,
        biz.currency,
        rates
      );
      const costBiz = convertTravelCurrency(
        app.totalCost || 0,
        app.currency || biz.currency,
        biz.currency,
        rates
      );
      const paidBiz = convertTravelCurrency(
        app.paidAmount || 0,
        app.currency || biz.currency,
        biz.currency,
        rates
      );
      totalSaleBiz += saleBiz;
      totalCostBiz += costBiz;
      totalBalanceBiz += Math.max(0, saleBiz - paidBiz);
    }

    return {
      caseCount: filteredApps.length,
      totalVisas,
      inProcessCount,
      approvedDeliveredCount,
      totalSaleBiz,
      totalCostBiz,
      totalProfitBiz: totalSaleBiz - totalCostBiz,
      totalBalanceBiz,
    };
  }, [filteredApps, biz.currency, rates]);

  const bankAndCashMethods = useMemo(() => {
    const bankNames = (biz.banks || []).map((ba) => ba.name).filter(Boolean);
    return ['Cash', ...bankNames];
  }, [biz.banks]);

  const customers = useMemo(
    () => biz.parties.filter((p) => p.type === 'customer' || p.type === 'both'),
    [biz.parties]
  );

  const computedFormTotalCost =
    roundVisaAmt(
      (Number(form.embassyFeeCost) || 0) + (Number(form.vendorServiceCost) || 0),
      form.currency || biz.currency
    );

  const handleSaveVisa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.paxName.trim() || !form.destinationCountry.trim() || !form.paxNationality.trim()) {
      return;
    }

    const totalCost = roundVisaAmt(
      (Number(form.embassyFeeCost) || 0) + (Number(form.vendorServiceCost) || 0),
      form.currency
    );
    const chosenFirm = firms.find((f) => f.id === form.firmId) || getDefaultFirm(biz);
    const partyObj = biz.parties.find((p) => p.id === form.partyId);
    const resolvedPartyName = form.partyName.trim() || partyObj?.name || form.paxName.trim();
    const saleInBiz = roundVisaAmt(
      convertTravelCurrency(form.salePrice || 0, form.currency, biz.currency, rates),
      biz.currency
    );
    const paidInBiz = roundVisaAmt(
      convertTravelCurrency(form.paidAmount || 0, form.currency, biz.currency, rates),
      biz.currency
    );

    let linkedInvId = form.linkedInvoiceId;
    let linkedInvNo = form.linkedInvNo;

    // Optional Auto Sale Invoice Sync
    if (createInvoiceOnSave && saleInBiz > 0) {
      const invId = linkedInvId || uid();
      const invNo = linkedInvNo || getNextFormattedInvoiceNo(biz, 'sale');
      linkedInvId = invId;
      linkedInvNo = invNo;

      const qty = Math.max(1, Number(form.visaQty) || 1);
      const unitPrice = roundVisaAmt(saleInBiz / qty, biz.currency);
      const allPax: TravelPaxRecord[] = [
        {
          id: uid(),
          fullName: form.paxName.trim(),
          paxType: form.paxType,
          passportOrCnic: form.passportNo.trim(),
          nationality: form.paxNationality.trim(),
          passportExpiry: form.passportExpiry || '',
          visaNo: form.visaNumber || '',
        },
        ...(form.extraPax || []),
      ];

      const lines: InvoiceLine[] = [
        {
          itemId: '',
          name: `${form.destinationCountry} — ${form.visaCategory} (${form.visaDuration}, ${form.entryType}) · PAX: ${form.paxName.trim()} [${form.paxNationality.trim()}]${form.passportNo ? ` · PP: ${form.passportNo.trim()}` : ''}`,
          qty,
          unit: 'VISA',
          price: unitPrice,
          total: saleInBiz,
        },
      ];

      const balance = Math.max(0, saleInBiz - paidInBiz);
      const inv: InvoiceRecord = {
        id: invId,
        invNo,
        date: form.date || todayStr(),
        dueDate: form.date || todayStr(),
        type: 'sale',
        businessUnit: 'Travel Agency',
        firmId: chosenFirm.id,
        firmName: chosenFirm.name,
        partyId: partyObj?.id || form.partyId || '',
        partyName: resolvedPartyName,
        phone: form.phone || partyObj?.phone || '',
        payMode: balance > 0.005 ? 'credit' : 'cash',
        lines,
        subtotal: saleInBiz,
        discount: 0,
        tax: 0,
        grandTotal: saleInBiz,
        paidAmount: Math.min(saleInBiz, paidInBiz),
        paymentSplits:
          paidInBiz > 0
            ? [{ id: uid(), method: form.paymentMethod || 'Cash', amount: Math.min(saleInBiz, paidInBiz) }]
            : [{ id: uid(), method: 'None', amount: 0 }],
        status:
          paidInBiz >= saleInBiz - 0.005
            ? 'Paid'
            : paidInBiz > 0
              ? 'Partial'
              : 'Unpaid',
        notes: form.notes || `Global Visa Consultancy: ${form.applicationNo}`,
        travelBooking: {
          serviceCategory: 'Visa Consultancy',
          origin: form.paxNationality.trim(),
          destination: form.destinationCountry.trim(),
          departureDate: form.submissionDate || form.date,
          supplierName: form.embassyOrSupplierName || '',
          visaStatus: 'new_apply',
          visaCompanyName: form.embassyOrSupplierName || '',
          visaInvoiceNo: form.supplierInvoiceNo || '',
          totalVisas: qty,
          visaType: `${form.destinationCountry} · ${form.visaCategory} (${form.visaDuration})`,
          applyVisaByUs: true,
          totalPax: allPax.length,
          paxList: allPax,
          notes: form.notes,
        },
      };

      onSaveInvoice(inv, printAfterSave, false);
    }

    const savedApp: TravelVisaApplication = {
      ...form,
      id: editingId || form.id || uid(),
      firmId: chosenFirm.id,
      firmName: chosenFirm.name,
      partyName: resolvedPartyName,
      paxName: form.paxName.trim(),
      paxNationality: form.paxNationality.trim(),
      destinationCountry: form.destinationCountry.trim(),
      passportNo: form.passportNo.trim(),
      totalCost,
      linkedInvoiceId: linkedInvId,
      linkedInvNo: linkedInvNo,
      updatedAt: new Date().toISOString(),
    };

    onUpdateBiz((b) => {
      const existing = b.travelVisaApplications || [];
      const exists = existing.some((x) => x.id === savedApp.id);
      const nextCountries = Array.from(
        new Set([...(b.travelVisaCountries || DEFAULT_VISA_COUNTRIES), savedApp.destinationCountry])
      );
      const nextNationalities = Array.from(
        new Set([...(b.travelVisaNationalities || DEFAULT_PAX_NATIONALITIES), savedApp.paxNationality])
      );
      return {
        ...b,
        travelVisaApplications: exists
          ? existing.map((x) => (x.id === savedApp.id ? savedApp : x))
          : [savedApp, ...existing],
        travelVisaCountries: nextCountries,
        travelVisaNationalities: nextNationalities,
      };
    });

    setModalOpen(false);
  };

  const handleQuickStatusChange = (appId: string, nextStatus: TravelVisaStatus) => {
    onUpdateBiz((b) => ({
      ...b,
      travelVisaApplications: (b.travelVisaApplications || []).map((a) =>
        a.id === appId
          ? {
              ...a,
              applicationStatus: nextStatus,
              approvalDate:
                nextStatus === 'Approved / Stamped' && !a.approvalDate
                  ? todayStr()
                  : a.approvalDate,
              updatedAt: new Date().toISOString(),
            }
          : a
      ),
    }));
  };

  const handleDeleteVisa = (app: TravelVisaApplication) => {
    onUpdateBiz((b) => ({
      ...b,
      travelVisaApplications: (b.travelVisaApplications || []).filter((a) => a.id !== app.id),
    }));
  };

  const handleSavePaymentReceive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalApp || payAddAmt <= 0) return;

    const nextPaid = Math.min(payModalApp.salePrice, (payModalApp.paidAmount || 0) + payAddAmt);
    const addedInBiz = roundVisaAmt(
      convertTravelCurrency(payAddAmt, payModalApp.currency, biz.currency, rates),
      biz.currency
    );

    if (payModalApp.linkedInvoiceId) {
      const linkedInv = biz.invoices.find((i) => i.id === payModalApp.linkedInvoiceId);
      if (linkedInv) {
        const nextInvPaid = Math.min(linkedInv.grandTotal, (linkedInv.paidAmount || 0) + addedInBiz);
        const nextSplits = [
          ...(linkedInv.paymentSplits || []).filter((s) => s.method !== 'None'),
          { id: uid(), method: payAddMethod, amount: addedInBiz },
        ];
        onSaveInvoice({
          ...linkedInv,
          paidAmount: nextInvPaid,
          payMode: nextInvPaid >= linkedInv.grandTotal - 0.005 ? 'cash' : linkedInv.payMode,
          status:
            nextInvPaid >= linkedInv.grandTotal - 0.005
              ? 'Paid'
              : nextInvPaid > 0
                ? 'Partial'
                : 'Unpaid',
          paymentSplits: nextSplits,
        });
      }
    }

    onUpdateBiz((b) => ({
      ...b,
      travelVisaApplications: (b.travelVisaApplications || []).map((a) =>
        a.id === payModalApp.id
          ? { ...a, paidAmount: nextPaid, paymentMethod: payAddMethod, updatedAt: new Date().toISOString() }
          : a
      ),
    }));
    setPayModalApp(null);
  };

  const handlePrintVisaReceipt = (app: TravelVisaApplication) => {
    if (app.linkedInvoiceId) {
      const inv = biz.invoices.find((i) => i.id === app.linkedInvoiceId);
      if (inv) {
        onPrintInvoice(inv, 'VISA CONSULTANCY INVOICE', false);
        return;
      }
    }
    const saleBiz = roundVisaAmt(
      convertTravelCurrency(app.salePrice || 0, app.currency, biz.currency, rates),
      biz.currency
    );
    const paidBiz = roundVisaAmt(
      convertTravelCurrency(app.paidAmount || 0, app.currency, biz.currency, rates),
      biz.currency
    );
    const syntheticInv: InvoiceRecord = {
      id: app.id,
      invNo: app.applicationNo,
      date: app.date,
      dueDate: app.date,
      type: 'sale',
      businessUnit: 'Travel Agency',
      firmId: app.firmId,
      firmName: app.firmName,
      partyId: app.partyId || '',
      partyName: app.partyName || app.paxName,
      phone: app.phone || '',
      payMode: paidBiz >= saleBiz - 0.005 ? 'cash' : 'credit',
      lines: [
        {
          itemId: '',
          name: `${app.destinationCountry} — ${app.visaCategory} (${app.visaDuration}) · PAX: ${app.paxName} [${app.paxNationality}]${app.passportNo ? ` · PP: ${app.passportNo}` : ''}`,
          qty: Math.max(1, Number(app.visaQty) || 1),
          unit: 'VISA',
          price: roundVisaAmt(saleBiz / Math.max(1, Number(app.visaQty) || 1), biz.currency),
          total: saleBiz,
        },
      ],
      subtotal: saleBiz,
      discount: 0,
      tax: 0,
      grandTotal: saleBiz,
      paidAmount: paidBiz,
      status: paidBiz >= saleBiz - 0.005 ? 'Paid' : paidBiz > 0 ? 'Partial' : 'Unpaid',
      notes: app.notes || `Visa Status: ${app.applicationStatus}`,
    };
    onPrintInvoice(syntheticInv, 'VISA CONSULTANCY RECEIPT', false);
  };

  const handleAddInlineCountry = () => {
    const val = newCountryText.trim();
    if (!val) return;
    onUpdateBiz((b) => ({
      ...b,
      travelVisaCountries: Array.from(new Set([...(b.travelVisaCountries || DEFAULT_VISA_COUNTRIES), val])),
    }));
    setForm((p) => ({ ...p, destinationCountry: val }));
    setNewCountryText('');
    setAddingCountry(false);
  };

  const handleAddInlineNationality = () => {
    const val = newNationalityText.trim();
    if (!val) return;
    onUpdateBiz((b) => ({
      ...b,
      travelVisaNationalities: Array.from(
        new Set([...(b.travelVisaNationalities || DEFAULT_PAX_NATIONALITIES), val])
      ),
    }));
    setForm((p) => ({ ...p, paxNationality: val }));
    setNewNationalityText('');
    setAddingNationality(false);
  };

  return (
    <div className="space-y-4">
      {/* KPI Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Visa Cases</span>
            <Globe2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 font-mono-num">
            {kpis.caseCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {kpis.totalVisas} total visas applied
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Embassy / In Process</span>
            <ClipboardCheck className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-indigo-700 mt-1 font-mono-num">
            {kpis.inProcessCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Pending &amp; processing files</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Approved &amp; Delivered</span>
            <FileCheck2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono-num">
            {kpis.approvedDeliveredCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Completed visa applications</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Visa Sale &amp; Net Profit</span>
            <Wallet className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1 font-mono-num">
            {formatCurrency(biz.currency, kpis.totalSaleBiz)}
          </div>
          <div className="flex items-center justify-between text-[11px] mt-0.5 font-mono-num">
            <span className="text-emerald-700 font-semibold">
              Profit: {formatCurrency(biz.currency, kpis.totalProfitBiz)}
            </span>
            <span className="text-amber-700">
              Due: {formatCurrency(biz.currency, kpis.totalBalanceBiz)}
            </span>
          </div>
        </div>
      </div>

      {/* Main Consultancy Setup Header & Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-emerald-600" />
              <span>Global Visa Consultancy Setup (Only Visa Sale)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage standalone visa applications with PAX Nationality, Destination Country, document checklist, embassy/vendor cost, and customer invoicing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMastersOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-indigo-600" />
              <span>Countries &amp; Nationalities</span>
            </button>
            <button
              type="button"
              onClick={openAddVisaModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Visa Sale / File</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search PAX, Passport, Visa #, Country..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
            />
          </div>

          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="all">All Destination Countries</option>
            {countriesList.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={nationalityFilter}
            onChange={(e) => setNationalityFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="all">All PAX Nationalities</option>
            {nationalitiesList.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TravelVisaStatus)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="all">All Visa Statuses</option>
            {VISA_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={firmFilter}
            onChange={(e) => setFirmFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="all">All Firms / Branches</option>
            {firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Applications Ledger Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left px-3 py-2.5 font-semibold">File # &amp; Date</th>
                <th className="text-left px-3 py-2.5 font-semibold">PAX Name &amp; Nationality</th>
                <th className="text-left px-3 py-2.5 font-semibold">Destination Country &amp; Visa</th>
                <th className="text-left px-3 py-2.5 font-semibold">Passport &amp; Docs</th>
                <th className="text-left px-3 py-2.5 font-semibold">Status</th>
                <th className="text-right px-3 py-2.5 font-semibold">Cost (Internal)</th>
                <th className="text-right px-3 py-2.5 font-semibold">Sale &amp; Profit</th>
                <th className="text-right px-3 py-2.5 font-semibold">Received / Bal</th>
                <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredApps.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    No visa consultancy records found. Click <strong>New Visa Sale / File</strong> to create your first visa application.
                  </td>
                </tr>
              ) : (
                filteredApps.map((app) => {
                  const cur = app.currency || biz.currency;
                  const profit = (app.salePrice || 0) - (app.totalCost || 0);
                  const balance = Math.max(0, (app.salePrice || 0) - (app.paidAmount || 0));
                  const docsDone = DOC_CHECKLIST_ITEMS.filter((d) => app.docsChecklist?.[d.key]).length;
                  return (
                    <tr key={app.id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-bold text-slate-900 font-mono-num">
                          {app.applicationNo}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">{app.date}</div>
                        {app.linkedInvNo && (
                          <div className="text-[10px] font-semibold text-emerald-700 font-mono-num mt-0.5">
                            Inv: {app.linkedInvNo}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{app.paxName}</div>
                        <div className="text-[11px] text-indigo-700 font-semibold">
                          Nationality: {app.paxNationality} · {app.paxType}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Client: {app.partyName}
                          {app.extraPax && app.extraPax.length > 0
                            ? ` (+${app.extraPax.length} more PAX)`
                            : ''}
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="font-bold text-emerald-800 flex items-center gap-1">
                          <Globe2 className="w-3 h-3 shrink-0" />
                          <span>{app.destinationCountry}</span>
                        </div>
                        <div className="text-[11px] text-slate-700">{app.visaCategory}</div>
                        <div className="text-[10px] text-slate-500">
                          {app.visaDuration} · {app.entryType}
                          {app.visaQty > 1 ? ` · ${app.visaQty} Visas` : ''}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-mono-num font-semibold text-slate-800">
                          {app.passportNo || 'No PP#'}
                        </div>
                        {app.visaNumber && (
                          <div className="text-[10px] font-mono-num text-emerald-700">
                            Visa#: {app.visaNumber}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500">
                          Docs: {docsDone}/{DOC_CHECKLIST_ITEMS.length} ready
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <select
                          value={app.applicationStatus}
                          onChange={(e) =>
                            handleQuickStatusChange(app.id, e.target.value as TravelVisaStatus)
                          }
                          className={`px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
                            STATUS_BADGE[app.applicationStatus]
                          }`}
                        >
                          {VISA_STATUSES.map((s) => (
                            <option key={s} value={s} className="bg-white text-slate-800">
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono-num">
                        <div className="font-semibold text-slate-700">
                          {formatTravelMoney(cur, app.totalCost || 0)}
                        </div>
                        {app.embassyOrSupplierName && (
                          <div className="text-[10px] text-slate-500 truncate max-w-[120px] ml-auto">
                            {app.embassyOrSupplierName}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono-num">
                        <div className="font-bold text-slate-900">
                          {formatTravelMoney(cur, app.salePrice || 0)}
                        </div>
                        <div
                          className={`text-[10px] font-bold ${
                            profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          Profit: {formatTravelMoney(cur, profit)}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono-num">
                        <div className="text-emerald-700 font-semibold">
                          Paid: {formatTravelMoney(cur, app.paidAmount || 0)}
                        </div>
                        <div
                          className={`text-[10px] font-bold ${
                            balance > 0.005 ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {balance > 0.005 ? `Due: ${formatTravelMoney(cur, balance)}` : 'Settled'}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {balance > 0.005 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayModalApp(app);
                                setPayAddAmt(balance);
                                setPayAddMethod(app.paymentMethod || 'Cash');
                              }}
                              title="Receive Visa Payment"
                              className="p-1.5 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePrintVisaReceipt(app)}
                            title="Print Visa Receipt / Invoice"
                            className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditVisaModal(app)}
                            title="Edit Visa File"
                            className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-indigo-600 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVisa(app)}
                            title="Delete Visa File"
                            className="p-1.5 rounded-md border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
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

      {/* ADD / EDIT GLOBAL VISA CONSULTANCY MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
          <form
            onSubmit={handleSaveVisa}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[93vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-emerald-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Globe2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingId
                      ? `Edit Visa File — ${form.applicationNo}`
                      : 'Global Visa Consultancy — New Visa Sale Setup'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Enter PAX Nationality, Destination Country, Visa Category, Documents &amp; Sale/Cost Pricing
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              {/* Row 1: File #, Date, Firm, Party/Client */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Visa File #
                  </label>
                  <input
                    type="text"
                    required
                    value={form.applicationNo}
                    onChange={(e) => setForm((p) => ({ ...p, applicationNo: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Firm / Branch
                  </label>
                  <select
                    value={form.firmId || getDefaultFirm(biz).id}
                    onChange={(e) => {
                      const f = firms.find((x) => x.id === e.target.value);
                      setForm((p) => ({ ...p, firmId: e.target.value, firmName: f?.name || '' }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                  >
                    {firms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Select Customer / Agent
                  </label>
                  <select
                    value={form.partyId || ''}
                    onChange={(e) => {
                      const pt = customers.find((c) => c.id === e.target.value);
                      setForm((p) => ({
                        ...p,
                        partyId: e.target.value,
                        partyName: pt ? pt.name : p.partyName,
                        phone: pt?.phone || p.phone,
                        paxName: p.paxName || (pt ? pt.name : ''),
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="">Walk-in / Direct PAX</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Billing Client Name / Phone
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={form.partyName}
                      onChange={(e) => setForm((p) => ({ ...p, partyName: e.target.value }))}
                      placeholder="Client name"
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-200 bg-white"
                    />
                    <input
                      type="text"
                      value={form.phone || ''}
                      onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="Phone"
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono-num"
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: PAX & Nationality */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2">
                  <h4 className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-indigo-600" />
                    <span>Passenger (PAX) &amp; Nationality Details</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        extraPax: [
                          ...(p.extraPax || []),
                          {
                            id: uid(),
                            fullName: '',
                            paxType: 'Adult',
                            passportOrCnic: '',
                            nationality: p.paxNationality,
                            passportExpiry: '',
                            visaNo: '',
                          },
                        ],
                        visaQty: Math.max((p.visaQty || 1) + 1, 2 + (p.extraPax || []).length),
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Accompanying PAX</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      PAX Full Name (As per Passport) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.paxName}
                      onChange={(e) => setForm((p) => ({ ...p, paxName: e.target.value }))}
                      placeholder="Full passenger name"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-700">
                        PAX Nationality <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setAddingNationality((v) => !v)}
                        className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        + Add New
                      </button>
                    </div>
                    <select
                      value={form.paxNationality}
                      onChange={(e) => setForm((p) => ({ ...p, paxNationality: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                    >
                      {nationalitiesList.map((nat) => (
                        <option key={nat} value={nat}>
                          {nat}
                        </option>
                      ))}
                    </select>
                    {addingNationality && (
                      <div className="mt-1.5 flex gap-1">
                        <input
                          type="text"
                          value={newNationalityText}
                          onChange={(e) => setNewNationalityText(e.target.value)}
                          placeholder="e.g. Turkish"
                          className="flex-1 px-2 py-1 border border-indigo-300 rounded bg-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddInlineNationality}
                          className="px-2.5 py-1 rounded bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      PAX Type
                    </label>
                    <select
                      value={form.paxType}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          paxType: e.target.value as 'Adult' | 'Child' | 'Infant',
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="Adult">Adult</option>
                      <option value="Child">Child</option>
                      <option value="Infant">Infant</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Passport Number
                    </label>
                    <input
                      type="text"
                      value={form.passportNo}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, passportNo: e.target.value.toUpperCase() }))
                      }
                      placeholder="e.g. AB1234567"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num uppercase"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Passport Issue Date
                    </label>
                    <input
                      type="date"
                      value={form.passportIssueDate || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, passportIssueDate: e.target.value }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Passport Expiry Date
                    </label>
                    <input
                      type="date"
                      value={form.passportExpiry || ''}
                      onChange={(e) => setForm((p) => ({ ...p, passportExpiry: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      CNIC / Residence Card #
                    </label>
                    <input
                      type="text"
                      value={form.cnicOrId || ''}
                      onChange={(e) => setForm((p) => ({ ...p, cnicOrId: e.target.value }))}
                      placeholder="National / Resident ID"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>
                </div>

                {/* Extra Family / Group PAX rows */}
                {form.extraPax && form.extraPax.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-indigo-100">
                    <div className="text-[11px] font-bold text-indigo-900">
                      Accompanying PAX ({form.extraPax.length})
                    </div>
                    {form.extraPax.map((ep, idx) => (
                      <div
                        key={ep.id}
                        className="grid grid-cols-1 sm:grid-cols-6 gap-2 bg-white p-2 rounded-lg border border-indigo-100 items-center"
                      >
                        <input
                          type="text"
                          value={ep.fullName}
                          onChange={(e) => {
                            const next = [...(form.extraPax || [])];
                            next[idx] = { ...next[idx], fullName: e.target.value };
                            setForm((p) => ({ ...p, extraPax: next }));
                          }}
                          placeholder="Full Name"
                          className="sm:col-span-2 px-2 py-1.5 border border-slate-200 rounded"
                        />
                        <select
                          value={ep.nationality || form.paxNationality}
                          onChange={(e) => {
                            const next = [...(form.extraPax || [])];
                            next[idx] = { ...next[idx], nationality: e.target.value };
                            setForm((p) => ({ ...p, extraPax: next }));
                          }}
                          className="px-2 py-1.5 border border-slate-200 rounded bg-white"
                        >
                          {nationalitiesList.map((nat) => (
                            <option key={nat} value={nat}>
                              {nat}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={ep.passportOrCnic}
                          onChange={(e) => {
                            const next = [...(form.extraPax || [])];
                            next[idx] = {
                              ...next[idx],
                              passportOrCnic: e.target.value.toUpperCase(),
                            };
                            setForm((p) => ({ ...p, extraPax: next }));
                          }}
                          placeholder="Passport #"
                          className="px-2 py-1.5 border border-slate-200 rounded font-mono-num uppercase"
                        />
                        <input
                          type="text"
                          value={ep.visaNo || ''}
                          onChange={(e) => {
                            const next = [...(form.extraPax || [])];
                            next[idx] = { ...next[idx], visaNo: e.target.value };
                            setForm((p) => ({ ...p, extraPax: next }));
                          }}
                          placeholder="Visa # (if issued)"
                          className="px-2 py-1.5 border border-slate-200 rounded font-mono-num"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                extraPax: (p.extraPax || []).filter((x) => x.id !== ep.id),
                              }))
                            }
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Row 3: Destination Country & Visa Setup */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-4 space-y-3">
                <h4 className="font-bold text-emerald-950 flex items-center gap-1.5 border-b border-emerald-100 pb-2">
                  <Globe2 className="w-4 h-4 text-emerald-600" />
                  <span>Destination Country &amp; Visa Consultancy Details</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-700">
                        Destination Country <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setAddingCountry((v) => !v)}
                        className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        + Add Country
                      </button>
                    </div>
                    <select
                      value={form.destinationCountry}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, destinationCountry: e.target.value }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-emerald-300 bg-white font-bold text-emerald-900"
                    >
                      {countriesList.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    {addingCountry && (
                      <div className="mt-1.5 flex gap-1">
                        <input
                          type="text"
                          value={newCountryText}
                          onChange={(e) => setNewCountryText(e.target.value)}
                          placeholder="e.g. Japan"
                          className="flex-1 px-2 py-1 border border-emerald-300 rounded bg-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddInlineCountry}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Visa Category
                    </label>
                    <select
                      value={form.visaCategory}
                      onChange={(e) => setForm((p) => ({ ...p, visaCategory: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      {VISA_CATEGORIES.map((vc) => (
                        <option key={vc} value={vc}>
                          {vc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Validity / Duration
                    </label>
                    <select
                      value={form.visaDuration}
                      onChange={(e) => setForm((p) => ({ ...p, visaDuration: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      {VISA_DURATIONS.map((vd) => (
                        <option key={vd} value={vd}>
                          {vd}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Entry Type
                    </label>
                    <select
                      value={form.entryType}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          entryType: e.target.value as 'Single Entry' | 'Multiple Entry',
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="Single Entry">Single Entry</option>
                      <option value="Multiple Entry">Multiple Entry</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Application Status
                    </label>
                    <select
                      value={form.applicationStatus}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          applicationStatus: e.target.value as TravelVisaStatus,
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                    >
                      {VISA_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Submission Date
                    </label>
                    <input
                      type="date"
                      value={form.submissionDate || ''}
                      onChange={(e) => setForm((p) => ({ ...p, submissionDate: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Issued Visa Number
                    </label>
                    <input
                      type="text"
                      value={form.visaNumber || ''}
                      onChange={(e) => setForm((p) => ({ ...p, visaNumber: e.target.value }))}
                      placeholder="Visa sticker / e-visa #"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Visa Expiry Date
                    </label>
                    <input
                      type="date"
                      value={form.visaExpiryDate || ''}
                      onChange={(e) => setForm((p) => ({ ...p, visaExpiryDate: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>
                </div>

                {/* Documents Checklist */}
                <div className="pt-2 border-t border-emerald-100">
                  <div className="text-[11px] font-bold text-slate-700 mb-2">
                    Submitted Documents Checklist
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DOC_CHECKLIST_ITEMS.map((item) => {
                      const active = Boolean(form.docsChecklist[item.key]);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              docsChecklist: { ...p.docsChecklist, [item.key]: !active },
                            }))
                          }
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Row 4: Cost vs Visa Sale Pricing */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Visa Cost (Internal) &amp; Customer Visa Sale Pricing</span>
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-600">Currency:</span>
                    <select
                      value={form.currency}
                      onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-xs"
                    >
                      {TRAVEL_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Embassy / Vendor / Agent Name
                    </label>
                    <input
                      type="text"
                      value={form.embassyOrSupplierName || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, embassyOrSupplierName: e.target.value }))
                      }
                      placeholder="e.g. VFS / Typing Center / Partner"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Embassy / Govt Fee ({form.currency})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={form.embassyFeeCost || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          embassyFeeCost: Number(e.target.value) || 0,
                        }))
                      }
                      placeholder="0.00"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Vendor Service Cost ({form.currency})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={form.vendorServiceCost || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          vendorServiceCost: Number(e.target.value) || 0,
                        }))
                      }
                      placeholder="0.00"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Paid to Vendor ({form.currency})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={form.supplierPaidAmount || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          supplierPaidAmount: Number(e.target.value) || 0,
                        }))
                      }
                      placeholder="0.00"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      No. of Visas
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={form.visaQty}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          visaQty: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-emerald-800 mb-1">
                      Customer Visa Sale Price ({form.currency}) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      required
                      value={form.salePrice || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, salePrice: Number(e.target.value) || 0 }))
                      }
                      placeholder="0.00"
                      className="w-full px-2.5 py-2 rounded-lg border-2 border-emerald-400 bg-white font-mono-num font-bold text-emerald-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Customer Received ({form.currency})
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={form.paidAmount || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, paidAmount: Number(e.target.value) || 0 }))
                      }
                      placeholder="0.00"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Payment Method
                    </label>
                    <select
                      value={form.paymentMethod || 'Cash'}
                      onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      {bankAndCashMethods.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Live Margin Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono-num">
                  <span>
                    Total Cost:{' '}
                    <strong className="text-slate-900">
                      {formatTravelMoney(form.currency, computedFormTotalCost)}
                    </strong>
                  </span>
                  <span>
                    Sale Price:{' '}
                    <strong className="text-indigo-700">
                      {formatTravelMoney(form.currency, form.salePrice || 0)}
                    </strong>
                  </span>
                  <span>
                    Net Profit:{' '}
                    <strong
                      className={
                        (form.salePrice || 0) - computedFormTotalCost >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      }
                    >
                      {formatTravelMoney(
                        form.currency,
                        (form.salePrice || 0) - computedFormTotalCost
                      )}
                    </strong>
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Consultancy / Follow-up Notes
                  </label>
                  <input
                    type="text"
                    value={form.notes || ''}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Sponsor details, appointment time, remarks..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createInvoiceOnSave}
                    onChange={(e) => setCreateInvoiceOnSave(e.target.checked)}
                    className="w-3.5 h-3.5 accent-emerald-600"
                  />
                  <span>Auto-Create / Sync Sale Invoice</span>
                </label>
                {createInvoiceOnSave && (
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={printAfterSave}
                      onChange={(e) => setPrintAfterSave(e.target.checked)}
                      className="w-3.5 h-3.5 accent-indigo-600"
                    />
                    <span>Print Receipt after Save</span>
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  {editingId ? 'Update Visa File' : 'Save Visa Sale'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* RECEIVE PAYMENT MODAL */}
      {payModalApp && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3">
          <form
            onSubmit={handleSavePaymentReceive}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="font-bold text-sm text-slate-900">
                Receive Visa Payment — {payModalApp.applicationNo}
              </h4>
              <button
                type="button"
                onClick={() => setPayModalApp(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 rounded-lg p-3 space-y-1">
              <div className="font-bold text-slate-900">{payModalApp.paxName}</div>
              <div className="text-slate-600">
                {payModalApp.destinationCountry} ({payModalApp.visaCategory})
              </div>
              <div className="font-mono-num text-amber-700 font-bold">
                Balance Due:{' '}
                {formatTravelMoney(
                  payModalApp.currency,
                  Math.max(0, (payModalApp.salePrice || 0) - (payModalApp.paidAmount || 0))
                )}
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Receive Amount ({payModalApp.currency})
              </label>
              <input
                type="number"
                step="any"
                min={0.01}
                required
                value={payAddAmt}
                onChange={(e) => setPayAddAmt(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono-num font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payment Account</label>
              <select
                value={payAddMethod}
                onChange={(e) => setPayAddMethod(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
              >
                {bankAndCashMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPayModalApp(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                Confirm Receipt
              </button>
            </div>
          </form>
        </div>
      )}

      {/* COUNTRIES & NATIONALITIES MASTER SETUP MODAL */}
      {mastersOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-bold text-sm text-slate-900">
                Global Countries &amp; PAX Nationalities Setup
              </h4>
              <button
                type="button"
                onClick={() => setMastersOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-5 overflow-y-auto">
              {/* Destination Countries */}
              <div className="space-y-2.5">
                <h5 className="font-bold text-emerald-800">Destination Countries ({countriesList.length})</h5>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={masterCountryInput}
                    onChange={(e) => setMasterCountryInput(e.target.value)}
                    placeholder="Add country (e.g. Germany)"
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = masterCountryInput.trim();
                      if (!val) return;
                      onUpdateBiz((b) => ({
                        ...b,
                        travelVisaCountries: Array.from(
                          new Set([...(b.travelVisaCountries || DEFAULT_VISA_COUNTRIES), val])
                        ),
                      }));
                      setMasterCountryInput('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {countriesList.map((c) => (
                    <div key={c} className="px-3 py-1.5 flex items-center justify-between">
                      <span className="font-medium text-slate-800">{c}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBiz((b) => ({
                            ...b,
                            travelVisaCountries: (
                              b.travelVisaCountries || DEFAULT_VISA_COUNTRIES
                            ).filter((x) => x !== c),
                          }))
                        }
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* PAX Nationalities */}
              <div className="space-y-2.5">
                <h5 className="font-bold text-indigo-800">PAX Nationalities ({nationalitiesList.length})</h5>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={masterNationalityInput}
                    onChange={(e) => setMasterNationalityInput(e.target.value)}
                    placeholder="Add nationality (e.g. Indonesian)"
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = masterNationalityInput.trim();
                      if (!val) return;
                      onUpdateBiz((b) => ({
                        ...b,
                        travelVisaNationalities: Array.from(
                          new Set([
                            ...(b.travelVisaNationalities || DEFAULT_PAX_NATIONALITIES),
                            val,
                          ])
                        ),
                      }));
                      setMasterNationalityInput('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {nationalitiesList.map((n) => (
                    <div key={n} className="px-3 py-1.5 flex items-center justify-between">
                      <span className="font-medium text-slate-800">{n}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBiz((b) => ({
                            ...b,
                            travelVisaNationalities: (
                              b.travelVisaNationalities || DEFAULT_PAX_NATIONALITIES
                            ).filter((x) => x !== n),
                          }))
                        }
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setMastersOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
