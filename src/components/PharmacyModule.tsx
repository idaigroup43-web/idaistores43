import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  PackagePlus,
  Pill,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  InvoiceLine,
  InvoiceRecord,
  PharmacyBatchRecord,
  PharmacyCategory,
  PharmacyMedicineItem,
  PharmacySaleLine,
  PharmacySaleRecord,
  PharmacySchedule,
  ReportTab,
} from '../types';
import {
  formatCurrency,
  getDefaultFirm,
  getNextFormattedInvoiceNo,
  nowTimeStr,
  offsetDaysStr,
  todayStr,
  uid,
} from '../data/store';
import {
  createDefaultPharmacyData,
  getDaysUntilExpiry,
  getPharmacyConfig,
  PHARMACY_CATEGORIES,
} from '../data/pharmacyDefaults';
import { computeDocumentPaymentStatus } from '../utils/documentLinking';

interface PharmacyModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveInvoice: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onPrintInvoice: (inv: InvoiceRecord, docTitle?: string, autoPrint?: boolean) => void;
  onOpenSettings?: () => void;
  onOpenReports?: (tab: ReportTab) => void;
}

type PharmacyTab = 'pos' | 'inventory' | 'purchase' | 'prescriptions' | 'report';

function createNextRxBillNo(prefix: string, sales: PharmacySaleRecord[]): string {
  const maxNum = sales.reduce((max, s) => {
    const digits = Number(String(s.billNo || '').replace(/\D+/g, ''));
    return Number.isFinite(digits) && digits > max ? digits : max;
  }, 1000);
  return `${prefix}${maxNum + 1}`;
}

export const PharmacyModule: React.FC<PharmacyModuleProps> = ({
  biz,
  onUpdateBiz,
  onSaveInvoice,
  onPrintInvoice,
  onOpenSettings,
  onOpenReports,
}) => {
  const config = useMemo(() => getPharmacyConfig(biz), [biz]);
  const starterData = useMemo(() => createDefaultPharmacyData(biz.currency), [biz.currency]);

  const medicines = useMemo(
    () =>
      biz.pharmacyMedicines && biz.pharmacyMedicines.length > 0
        ? biz.pharmacyMedicines
        : starterData.medicines,
    [biz.pharmacyMedicines, starterData.medicines]
  );
  const batches = useMemo(
    () =>
      biz.pharmacyBatches && biz.pharmacyBatches.length > 0
        ? biz.pharmacyBatches
        : starterData.batches,
    [biz.pharmacyBatches, starterData.batches]
  );
  const sales = useMemo(() => biz.pharmacySales || [], [biz.pharmacySales]);

  useEffect(() => {
    if (!biz.pharmacyMedicines || biz.pharmacyMedicines.length === 0 || !biz.pharmacyConfig) {
      const init = createDefaultPharmacyData(biz.currency);
      onUpdateBiz((b) => ({
        ...b,
        pharmacyConfig: b.pharmacyConfig || getPharmacyConfig(b),
        pharmacyMedicines:
          b.pharmacyMedicines && b.pharmacyMedicines.length > 0
            ? b.pharmacyMedicines
            : init.medicines,
        pharmacyBatches:
          b.pharmacyBatches && b.pharmacyBatches.length > 0 ? b.pharmacyBatches : init.batches,
        pharmacySales: b.pharmacySales || [],
      }));
    }
  }, [biz.id]);

  const [activeTab, setActiveTab] = useState<PharmacyTab>('pos');
  const [notice, setNotice] = useState('');

  // POS Search & Filters
  const [posSearch, setPosSearch] = useState('');
  const [posCategory, setPosCategory] = useState<'All' | PharmacyCategory>('All');
  const [cartLines, setCartLines] = useState<PharmacySaleLine[]>([]);
  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState('Walk-in Patient');
  const [patientPhone, setPatientPhone] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [rxNumber, setRxNumber] = useState('');
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [payMode, setPayMode] = useState<PharmacySaleRecord['payMode']>('cash');
  const [paidAmt, setPaidAmt] = useState<number>(0);

  // Inventory & Expiry filters
  const [invSearch, setInvSearch] = useState('');
  const [invFilter, setInvFilter] = useState<'all' | 'near_expiry' | 'expired' | 'low_stock' | 'rx'>('all');

  // Add/Edit Medicine Modal
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medForm, setMedForm] = useState<{
    brandName: string;
    genericFormula: string;
    manufacturer: string;
    barcode: string;
    category: PharmacyCategory;
    schedule: PharmacySchedule;
    rackLocation: string;
    packUnitLabel: string;
    looseUnitLabel: string;
    unitsPerPack: number;
    minStockUnits: number;
  }>({
    brandName: '',
    genericFormula: '',
    manufacturer: '',
    barcode: '',
    category: 'Tablets & Capsules',
    schedule: 'OTC',
    rackLocation: 'Rack A-1',
    packUnitLabel: 'Pack',
    looseUnitLabel: 'Tab',
    unitsPerPack: 10,
    minStockUnits: 20,
  });

  // Add Batch Stock-In (Purchase GRN) state
  const [grnSupplierName, setGrnSupplierName] = useState('Premier Distributors');
  const [grnInvNo, setGrnInvNo] = useState('');
  const [grnMedId, setGrnMedId] = useState(medicines[0]?.id || '');
  const [grnBatchNo, setGrnBatchNo] = useState('');
  const [grnExpiry, setGrnExpiry] = useState(() => offsetDaysStr(365));
  const [grnPacksQty, setGrnPacksQty] = useState<number>(5);
  const [grnBonusPacks, setGrnBonusPacks] = useState<number>(0);
  const [grnPurchaseRate, setGrnPurchaseRate] = useState<number>(0);
  const [grnSaleRate, setGrnSaleRate] = useState<number>(0);
  const [grnPostPurchaseBill, setGrnPostPurchaseBill] = useState(true);

  // Rx Register Search
  const [rxSearch, setRxSearch] = useState('');

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4200);
  };

  // Expiry & Stock Summaries
  const batchStats = useMemo(() => {
    let nearExpiryCount = 0;
    let expiredCount = 0;
    let nearExpiryValue = 0;
    let expiredValue = 0;

    for (const b of batches) {
      if (b.stockUnits <= 0) continue;
      const med = medicines.find((m) => m.id === b.medicineId);
      const upp = Math.max(1, med?.unitsPerPack || 1);
      const val = (b.stockUnits / upp) * b.purchasePricePerPack;
      const days = getDaysUntilExpiry(b.expiryDate);
      if (days <= 0) {
        expiredCount += 1;
        expiredValue += val;
      } else if (days <= config.expiryAlertDays) {
        nearExpiryCount += 1;
        nearExpiryValue += val;
      }
    }

    const lowStockCount = medicines.filter((m) => {
      const tot = batches
        .filter((b) => b.medicineId === m.id && getDaysUntilExpiry(b.expiryDate) > 0)
        .reduce((s, b) => s + b.stockUnits, 0);
      return tot <= m.minStockUnits;
    }).length;

    const today = todayStr();
    const todayRevenue = sales
      .filter((s) => s.date === today)
      .reduce((sum, s) => sum + s.grandTotal, 0);

    return {
      nearExpiryCount,
      expiredCount,
      nearExpiryValue,
      expiredValue,
      lowStockCount,
      todayRevenue,
    };
  }, [batches, medicines, sales, config.expiryAlertDays]);

  // Earliest valid FEFO batch per medicine
  const getBestFefoBatch = (medId: string): PharmacyBatchRecord | undefined => {
    const valid = batches
      .filter(
        (b) =>
          b.medicineId === medId &&
          b.stockUnits > 0 &&
          (!config.blockExpiredSale || getDaysUntilExpiry(b.expiryDate) > 0)
      )
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    return valid[0];
  };

  const addMedicineToCart = (med: PharmacyMedicineItem, soldAs: 'pack' | 'loose') => {
    const batch = getBestFefoBatch(med.id);
    if (!batch) {
      flashNotice(`No unexpired stock left for ${med.brandName}. Add a new batch first.`);
      return;
    }

    const upp = Math.max(1, med.unitsPerPack || 1);
    const unitPrice =
      soldAs === 'pack'
        ? batch.salePricePerPack
        : Number((batch.salePricePerPack / upp).toFixed(2));
    const costPerUnit = Number((batch.purchasePricePerPack / upp).toFixed(2));
    const unitsPerQty = soldAs === 'pack' ? upp : 1;

    setCartLines((prev) => {
      const existingIdx = prev.findIndex(
        (l) => l.medicineId === med.id && l.batchId === batch.id && l.soldAs === soldAs
      );
      if (existingIdx >= 0) {
        const cur = prev[existingIdx];
        const nextQty = cur.qtyEntered + 1;
        const nextDeducted = nextQty * unitsPerQty;
        if (nextDeducted > batch.stockUnits) {
          flashNotice(`Only ${batch.stockUnits} ${med.looseUnitLabel}(s) available in Batch ${batch.batchNo}.`);
          return prev;
        }
        return prev.map((l, i) =>
          i === existingIdx
            ? {
                ...l,
                qtyEntered: nextQty,
                unitsDeducted: nextDeducted,
                lineTotal: Number((nextQty * l.unitPrice).toFixed(2)),
              }
            : l
        );
      }

      if (unitsPerQty > batch.stockUnits) {
        flashNotice(
          `Only ${batch.stockUnits} ${med.looseUnitLabel}(s) left in Batch ${batch.batchNo} — try Loose mode.`
        );
        return prev;
      }

      const line: PharmacySaleLine = {
        medicineId: med.id,
        batchId: batch.id,
        batchNo: batch.batchNo,
        expiryDate: batch.expiryDate,
        brandName: med.brandName,
        genericFormula: med.genericFormula,
        schedule: med.schedule,
        soldAs,
        qtyEntered: 1,
        unitsDeducted: unitsPerQty,
        unitPrice,
        costPerUnit,
        lineTotal: Number(unitPrice.toFixed(2)),
      };
      return [...prev, line];
    });
  };

  const updateCartQty = (idx: number, nextQty: number) => {
    if (nextQty <= 0) {
      setCartLines((prev) => prev.filter((_, i) => i !== idx));
      return;
    }
    setCartLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const med = medicines.find((m) => m.id === l.medicineId);
        const batch = batches.find((b) => b.id === l.batchId);
        const upp = Math.max(1, med?.unitsPerPack || 1);
        const deduct = l.soldAs === 'pack' ? nextQty * upp : nextQty;
        if (batch && deduct > batch.stockUnits) {
          flashNotice(`Max available in Batch ${batch.batchNo}: ${batch.stockUnits} units.`);
          return l;
        }
        return {
          ...l,
          qtyEntered: nextQty,
          unitsDeducted: deduct,
          lineTotal: Number((nextQty * l.unitPrice).toFixed(2)),
        };
      })
    );
  };

  // Cart totals
  const cartSubtotal = useMemo(
    () => Number(cartLines.reduce((s, l) => s + l.lineTotal, 0).toFixed(2)),
    [cartLines]
  );
  const cartDiscountAmt = Number(
    ((cartSubtotal * Math.max(0, Math.min(100, discountPct))) / 100).toFixed(2)
  );
  const cartTaxable = Math.max(0, cartSubtotal - cartDiscountAmt);
  const cartTaxAmt = Number(((cartTaxable * (config.taxPct || 0)) / 100).toFixed(2));
  const cartGrandTotal = Number((cartTaxable + cartTaxAmt).toFixed(2));

  const hasRxItemsInCart = cartLines.some((l) => l.schedule !== 'OTC');

  const handleCheckoutPharmacyBill = () => {
    if (cartLines.length === 0) {
      flashNotice('Please add medicines to the Pharmacy bill first.');
      return;
    }
    if (config.requireDoctorForRx && hasRxItemsInCart && !doctorName.trim()) {
      flashNotice('Prescription (Rx) medicine requires Doctor Name.');
      return;
    }

    const billNo = createNextRxBillNo(config.billPrefix, sales);
    const firm = getDefaultFirm(biz);
    const invNo = getNextFormattedInvoiceNo(biz, 'sale');
    const paid =
      payMode === 'credit'
        ? Math.min(cartGrandTotal, Math.max(0, Number(paidAmt) || 0))
        : cartGrandTotal;
    const status = computeDocumentPaymentStatus(cartGrandTotal, paid, undefined, false) as
      | 'Paid'
      | 'Partial'
      | 'Unpaid';

    const invLines: InvoiceLine[] = cartLines.map((cl) => {
      const med = medicines.find((m) => m.id === cl.medicineId);
      const unitLabel = cl.soldAs === 'pack' ? med?.packUnitLabel || 'Pack' : med?.looseUnitLabel || 'Unit';
      return {
        itemId: cl.medicineId,
        name: `${cl.brandName} [Batch: ${cl.batchNo} · Exp: ${cl.expiryDate}]`,
        qty: cl.qtyEntered,
        unit: unitLabel,
        price: cl.unitPrice,
        taxRate: config.taxPct || 0,
        discAmt: 0,
        total: cl.lineTotal,
      };
    });

    const splitMethod =
      payMode === 'bank' ? biz.banks[0]?.name || 'Bank' : 'Cash';
    const paymentSplits =
      paid > 0 ? [{ id: uid(), method: splitMethod, amount: paid }] : undefined;

    const inv: InvoiceRecord = {
      id: uid(),
      invNo,
      type: 'sale',
      businessUnit: 'Pharmacy',
      date: todayStr(),
      time: nowTimeStr(),
      partyId: patientId || '',
      partyName: patientName.trim() || 'Walk-in Patient',
      phone: patientPhone.trim() || undefined,
      firmId: firm.id,
      firmName: firm.name,
      lines: invLines,
      subtotal: cartSubtotal,
      discount: cartDiscountAmt,
      tax: cartTaxAmt,
      grandTotal: cartGrandTotal,
      paidAmount: paid,
      payMode: payMode === 'credit' ? 'credit' : 'cash',
      paymentSplits,
      status,
      notes: `Pharmacy ${billNo}${doctorName ? ` · Dr: ${doctorName}` : ''}${rxNumber ? ` · Rx# ${rxNumber}` : ''} · DL: ${config.drugLicenseNo}`,
    };

    const saleRec: PharmacySaleRecord = {
      id: uid(),
      billNo,
      date: todayStr(),
      createdAt: nowTimeStr(),
      customerId: patientId || undefined,
      patientName: patientName.trim() || 'Walk-in Patient',
      patientPhone: patientPhone.trim() || undefined,
      doctorName: doctorName.trim() || undefined,
      rxNumber: rxNumber.trim() || undefined,
      lines: cartLines,
      subtotal: cartSubtotal,
      discountAmt: cartDiscountAmt,
      taxAmt: cartTaxAmt,
      grandTotal: cartGrandTotal,
      paidAmount: paid,
      payMode,
      linkedInvoiceId: inv.id,
      linkedInvNo: inv.invNo,
    };

    // Deduct sold units from batches & save sale record
    onUpdateBiz((b) => {
      const curBatches =
        b.pharmacyBatches && b.pharmacyBatches.length > 0 ? b.pharmacyBatches : batches;
      const updatedBatches = curBatches.map((bt) => {
        const deductedForBatch = cartLines
          .filter((cl) => cl.batchId === bt.id)
          .reduce((s, cl) => s + cl.unitsDeducted, 0);
        if (deductedForBatch <= 0) return bt;
        return { ...bt, stockUnits: Math.max(0, bt.stockUnits - deductedForBatch) };
      });
      return {
        ...b,
        pharmacyBatches: updatedBatches,
        pharmacySales: [saleRec, ...(b.pharmacySales || [])],
      };
    });

    onSaveInvoice(inv, false, false);
    onPrintInvoice(inv, 'Pharmacy Medical Bill', false);

    setCartLines([]);
    setDoctorName('');
    setRxNumber('');
    setDiscountPct(0);
    setPaidAmt(0);
    flashNotice(`Medical Bill ${billNo} saved & batch stock deducted!`);
  };

  // Filtered POS Medicines
  const filteredPosMedicines = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    return medicines.filter((m) => {
      if (!m.active) return false;
      if (posCategory !== 'All' && m.category !== posCategory) return false;
      if (!q) return true;
      return (
        m.brandName.toLowerCase().includes(q) ||
        m.genericFormula.toLowerCase().includes(q) ||
        m.rackLocation.toLowerCase().includes(q) ||
        (m.barcode || '').toLowerCase().includes(q) ||
        m.manufacturer.toLowerCase().includes(q)
      );
    });
  }, [medicines, posSearch, posCategory]);

  // Purchase GRN Stock-In handler
  const handlePostPurchaseGrn = (e: React.FormEvent) => {
    e.preventDefault();
    const med = medicines.find((m) => m.id === grnMedId);
    if (!med) return;
    if (!grnBatchNo.trim()) {
      flashNotice('Please enter Manufacturer Batch Number.');
      return;
    }
    const upp = Math.max(1, med.unitsPerPack || 1);
    const totalPacks = Math.max(1, grnPacksQty) + Math.max(0, grnBonusPacks);
    const addedUnits = totalPacks * upp;
    const totalPurchaseCost = Number((Math.max(1, grnPacksQty) * Math.max(0, grnPurchaseRate)).toFixed(2));

    const newBatch: PharmacyBatchRecord = {
      id: uid(),
      medicineId: med.id,
      batchNo: grnBatchNo.trim().toUpperCase(),
      expiryDate: grnExpiry,
      supplierName: grnSupplierName.trim() || 'Distributor',
      purchasePricePerPack: Math.max(0, grnPurchaseRate),
      salePricePerPack: Math.max(0, grnSaleRate),
      stockUnits: addedUnits,
      createdAt: todayStr(),
    };

    onUpdateBiz((b) => ({
      ...b,
      pharmacyBatches: [newBatch, ...(b.pharmacyBatches && b.pharmacyBatches.length > 0 ? b.pharmacyBatches : batches)],
    }));

    if (grnPostPurchaseBill && totalPurchaseCost > 0) {
      const firm = getDefaultFirm(biz);
      const supplierParty = biz.parties.find(
        (p) => p.name.toLowerCase() === grnSupplierName.trim().toLowerCase()
      );
      const purInv: InvoiceRecord = {
        id: uid(),
        invNo: getNextFormattedInvoiceNo(biz, 'purchase'),
        manualInvNo: grnInvNo.trim() || undefined,
        type: 'purchase',
        businessUnit: 'Pharmacy',
        date: todayStr(),
        time: nowTimeStr(),
        partyId: supplierParty?.id || '',
        partyName: grnSupplierName.trim() || 'Distributor',
        firmId: firm.id,
        firmName: firm.name,
        lines: [
          {
            itemId: med.id,
            name: `${med.brandName} [Batch: ${newBatch.batchNo} · Exp: ${newBatch.expiryDate}]`,
            qty: Math.max(1, grnPacksQty),
            unit: med.packUnitLabel,
            price: grnPurchaseRate,
            taxRate: 0,
            discAmt: 0,
            total: totalPurchaseCost,
          },
        ],
        subtotal: totalPurchaseCost,
        discount: 0,
        tax: 0,
        grandTotal: totalPurchaseCost,
        paidAmount: 0,
        payMode: 'credit',
        status: 'Unpaid',
        notes: `Pharmacy Stock-In GRN · Bonus Packs: ${grnBonusPacks}`,
      };
      onSaveInvoice(purInv, false, false);
    }

    setGrnBatchNo('');
    setGrnInvNo('');
    flashNotice(`Added ${addedUnits} ${med.looseUnitLabel}(s) under Batch ${newBatch.batchNo}!`);
  };

  // Sync Purchase/Sale default rates when GRN med changes
  useEffect(() => {
    const existingBatch = batches.find((b) => b.medicineId === grnMedId);
    if (existingBatch) {
      setGrnPurchaseRate(existingBatch.purchasePricePerPack);
      setGrnSaleRate(existingBatch.salePricePerPack);
    }
  }, [grnMedId]);

  const openMedicineModal = (med?: PharmacyMedicineItem) => {
    if (med) {
      setEditingMedId(med.id);
      setMedForm({
        brandName: med.brandName,
        genericFormula: med.genericFormula,
        manufacturer: med.manufacturer,
        barcode: med.barcode || '',
        category: med.category,
        schedule: med.schedule,
        rackLocation: med.rackLocation,
        packUnitLabel: med.packUnitLabel,
        looseUnitLabel: med.looseUnitLabel,
        unitsPerPack: med.unitsPerPack,
        minStockUnits: med.minStockUnits,
      });
    } else {
      setEditingMedId(null);
      setMedForm({
        brandName: '',
        genericFormula: '',
        manufacturer: '',
        barcode: '',
        category: 'Tablets & Capsules',
        schedule: 'OTC',
        rackLocation: 'Rack A-1',
        packUnitLabel: 'Pack (10 Tabs)',
        looseUnitLabel: 'Tab',
        unitsPerPack: 10,
        minStockUnits: 20,
      });
    }
    setMedModalOpen(true);
  };

  const saveMedicineModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medForm.brandName.trim()) return;
    const item: PharmacyMedicineItem = {
      id: editingMedId || uid(),
      brandName: medForm.brandName.trim(),
      genericFormula: medForm.genericFormula.trim() || 'Standard Formula',
      manufacturer: medForm.manufacturer.trim() || 'Pharma Co',
      barcode: medForm.barcode.trim() || undefined,
      category: medForm.category,
      schedule: medForm.schedule,
      rackLocation: medForm.rackLocation.trim() || 'Rack A',
      packUnitLabel: medForm.packUnitLabel.trim() || 'Pack',
      looseUnitLabel: medForm.looseUnitLabel.trim() || 'Unit',
      unitsPerPack: Math.max(1, Number(medForm.unitsPerPack) || 1),
      minStockUnits: Math.max(1, Number(medForm.minStockUnits) || 10),
      active: true,
    };
    onUpdateBiz((b) => {
      const cur =
        b.pharmacyMedicines && b.pharmacyMedicines.length > 0 ? b.pharmacyMedicines : medicines;
      const next = editingMedId ? cur.map((m) => (m.id === item.id ? item : m)) : [item, ...cur];
      return { ...b, pharmacyMedicines: next };
    });
    setMedModalOpen(false);
    flashNotice(`Saved medicine "${item.brandName}". Note: Add Batch under Stock-In if new.`);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Stethoscope className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>Pharmacy &amp; Medical Store (Batch, Expiry &amp; Loose Sale)</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono-num">
            <span>DL #: <strong className="text-slate-900">{config.drugLicenseNo}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Pharmacist: <strong className="text-slate-800">{config.pharmacistName}</strong></span>
            <span aria-hidden="true">·</span>
            <span>
              Near Expiry ({config.expiryAlertDays}d):{' '}
              <strong className={batchStats.nearExpiryCount > 0 ? 'text-amber-700' : 'text-slate-900'}>
                {batchStats.nearExpiryCount}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Expired:{' '}
              <strong className={batchStats.expiredCount > 0 ? 'text-rose-700' : 'text-slate-900'}>
                {batchStats.expiredCount}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Today Sales: <strong className="text-emerald-700">{formatCurrency(biz.currency, batchStats.todayRevenue)}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('purchase')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <PackagePlus className="w-3.5 h-3.5 text-emerald-700" />
            Stock-In / Add Batch
          </button>
          <button
            type="button"
            onClick={() => openMedicineModal()}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Medicine
          </button>
          {onOpenReports && (
            <button
              type="button"
              onClick={() => onOpenReports('pharmacy_report')}
              className="px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Reports &amp; P&amp;L
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Pharmacy Settings"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Expiry Warning Strip if any batches need attention */}
      {(batchStats.nearExpiryCount > 0 || batchStats.expiredCount > 0) && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Expiry Alert: {batchStats.nearExpiryCount} batch(es) expiring within {config.expiryAlertDays} days
              {batchStats.expiredCount > 0 ? ` · ${batchStats.expiredCount} batch(es) EXPIRED (auto-blocked from sale)` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveTab('inventory');
              setInvFilter(batchStats.expiredCount > 0 ? 'expired' : 'near_expiry');
            }}
            className="font-bold text-amber-900 hover:underline cursor-pointer"
          >
            Inspect Batches →
          </button>
        </div>
      )}

      {notice && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 w-fit">
        {(
          [
            { id: 'pos', label: 'Pharmacy Counter POS', icon: <Pill className="w-3.5 h-3.5" /> },
            { id: 'inventory', label: `Batches & Expiry (${batches.length})`, icon: <ShieldAlert className="w-3.5 h-3.5" /> },
            { id: 'purchase', label: 'Stock-In (Supplier GRN)', icon: <PackagePlus className="w-3.5 h-3.5" /> },
            { id: 'prescriptions', label: `Rx Patient Register (${sales.length})`, icon: <ClipboardList className="w-3.5 h-3.5" /> },
            { id: 'report', label: 'Pharmacy Reports', icon: <Clock className="w-3.5 h-3.5" /> },
          ] as { id: PharmacyTab; label: string; icon: React.ReactNode }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === t.id ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* =================================================================
          TAB 1: PHARMACY COUNTER POS (GENERIC SEARCH + PACK/LOOSE + FEFO)
         ================================================================= */}
      {activeTab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Medicine Lookup */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={posSearch}
                onChange={(e) => setPosSearch(e.target.value)}
                placeholder="Search Brand (Panadol), Salt/Formula (Paracetamol), Rack, or Barcode..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['All', ...PHARMACY_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPosCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    posCategory === cat
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredPosMedicines.map((med) => {
                const bestBatch = getBestFefoBatch(med.id);
                const upp = Math.max(1, med.unitsPerPack || 1);
                const loosePrice = bestBatch ? bestBatch.salePricePerPack / upp : 0;
                const daysLeft = bestBatch ? getDaysUntilExpiry(bestBatch.expiryDate) : -1;

                return (
                  <div
                    key={med.id}
                    className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900">{med.brandName}</div>
                        <span
                          className={`text-[10px] font-bold uppercase shrink-0 ${
                            med.schedule === 'OTC' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {med.schedule === 'OTC' ? 'OTC' : 'Rx'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{med.genericFormula}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                        {med.manufacturer} · {med.rackLocation}
                      </div>
                      {bestBatch ? (
                        <div className="text-[11px] mt-1 font-mono-num flex flex-wrap gap-1.5">
                          <span className="text-slate-700">
                            Batch <strong>{bestBatch.batchNo}</strong>
                          </span>
                          <span>·</span>
                          <span className={daysLeft <= config.expiryAlertDays ? 'text-amber-700 font-bold' : 'text-slate-600'}>
                            Exp: {bestBatch.expiryDate}
                          </span>
                          <span>·</span>
                          <span className="text-emerald-700 font-bold">
                            {bestBatch.stockUnits} {med.looseUnitLabel}s
                          </span>
                        </div>
                      ) : (
                        <div className="text-[11px] text-rose-600 font-semibold mt-1">
                          Out of valid unexpired stock
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!bestBatch || bestBatch.stockUnits < upp}
                        onClick={() => addMedicineToCart(med, 'pack')}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-semibold cursor-pointer font-mono-num"
                      >
                        + {med.packUnitLabel.split(' ')[0]} ({bestBatch ? formatCurrency(biz.currency, bestBatch.salePricePerPack) : '-'})
                      </button>
                      {config.allowLooseUnitSale && upp > 1 && (
                        <button
                          type="button"
                          disabled={!bestBatch || bestBatch.stockUnits < 1}
                          onClick={() => addMedicineToCart(med, 'loose')}
                          className="flex-1 py-1.5 px-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-800 text-[11px] font-semibold cursor-pointer font-mono-num"
                        >
                          + Loose {med.looseUnitLabel} ({bestBatch ? formatCurrency(biz.currency, loosePrice) : '-'})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Patient & Medical Bill Ticket */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">Medical Bill &amp; Rx Details</h3>
              <span className="text-xs font-mono-num font-bold text-slate-500">
                {createNextRxBillNo(config.billPrefix, sales)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Patient / Customer
                </label>
                <input
                  type="text"
                  list="rx-party-list"
                  value={patientName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPatientName(val);
                    const match = biz.parties.find(
                      (p) => p.name.toLowerCase() === val.trim().toLowerCase()
                    );
                    if (match) {
                      setPatientId(match.id);
                      if (match.phone) setPatientPhone(match.phone);
                    } else {
                      setPatientId('');
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <datalist id="rx-party-list">
                  {biz.parties
                    .filter((p) => p.type !== 'supplier')
                    .map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Patient Phone
                </label>
                <input
                  type="text"
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Prescribed By (Doctor {hasRxItemsInCart && config.requireDoctorForRx ? '*' : ''})
                </label>
                <input
                  type="text"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  placeholder="Dr. Kamran / OPD"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Rx / Slip Number
                </label>
                <input
                  type="text"
                  value={rxNumber}
                  onChange={(e) => setRxNumber(e.target.value)}
                  placeholder="Optional Rx #"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
            </div>

            {/* Cart Lines */}
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-64 overflow-y-auto">
              {cartLines.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Search any brand or generic salt on the left &amp; click + Pack or + Loose.
                </div>
              ) : (
                cartLines.map((cl, idx) => (
                  <div key={`${cl.medicineId}-${cl.batchId}-${cl.soldAs}`} className="p-2.5 space-y-1 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-900">{cl.brandName}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          Batch {cl.batchNo} · Exp {cl.expiryDate} · {cl.soldAs === 'pack' ? 'Full Pack' : 'Loose Unit'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateCartQty(idx, cl.qtyEntered - 1)}
                          className="w-6 h-6 rounded border border-slate-300 font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={cl.qtyEntered}
                          onChange={(e) => updateCartQty(idx, Number(e.target.value) || 0)}
                          className="w-11 text-center py-0.5 rounded border border-slate-300 font-mono-num font-bold text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => updateCartQty(idx, cl.qtyEntered + 1)}
                          className="w-6 h-6 rounded border border-slate-300 font-bold cursor-pointer"
                        >
                          +
                        </button>
                        <span className="w-16 text-right font-mono-num font-bold text-slate-900">
                          {formatCurrency(biz.currency, cl.lineTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Discount (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={discountPct}
                  onChange={(e) => setDiscountPct(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Pay Mode</label>
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as PharmacySaleRecord['payMode'])}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="cash">Cash</option>
                  <option value="bank">Card / Bank</option>
                  <option value="credit">Credit / Khata</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Paid Now</label>
                <input
                  type="number"
                  min={0}
                  disabled={payMode !== 'credit'}
                  value={payMode === 'credit' ? paidAmt : cartGrandTotal}
                  onChange={(e) => setPaidAmt(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num disabled:bg-slate-100"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-900 text-white p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-mono-num">
                <span className="text-slate-400">Net Medical Bill (Tax {config.taxPct}%):</span>
                <strong className="text-lg text-emerald-400">
                  {formatCurrency(biz.currency, cartGrandTotal)}
                </strong>
              </div>
              <button
                type="button"
                onClick={handleCheckoutPharmacyBill}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Save &amp; Print Medical Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 2: BATCHES, EXPIRY & STOCK ALERTS
         ================================================================= */}
      {activeTab === 'inventory' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder="Search Brand, Formula, Batch #, Rack..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Batches' },
                  { id: 'near_expiry', label: `Near Expiry (${batchStats.nearExpiryCount})` },
                  { id: 'expired', label: `Expired (${batchStats.expiredCount})` },
                  { id: 'low_stock', label: `Low Stock (${batchStats.lowStockCount})` },
                  { id: 'rx', label: 'Rx Prescription' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setInvFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    invFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Medicine &amp; Salt Formula</th>
                  <th className="py-2.5 px-3 font-semibold">Rack / Sch</th>
                  <th className="py-2.5 px-3 font-semibold">Batch #</th>
                  <th className="py-2.5 px-3 font-semibold">Expiry Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Stock Left</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Pack Price</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches
                  .filter((b) => {
                    const med = medicines.find((m) => m.id === b.medicineId);
                    if (!med) return false;
                    const days = getDaysUntilExpiry(b.expiryDate);
                    if (invFilter === 'expired' && days > 0) return false;
                    if (invFilter === 'near_expiry' && (days <= 0 || days > config.expiryAlertDays)) return false;
                    if (invFilter === 'low_stock' && b.stockUnits > med.minStockUnits) return false;
                    if (invFilter === 'rx' && med.schedule === 'OTC') return false;
                    const q = invSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      med.brandName.toLowerCase().includes(q) ||
                      med.genericFormula.toLowerCase().includes(q) ||
                      b.batchNo.toLowerCase().includes(q) ||
                      med.rackLocation.toLowerCase().includes(q)
                    );
                  })
                  .map((b) => {
                    const med = medicines.find((m) => m.id === b.medicineId)!;
                    const days = getDaysUntilExpiry(b.expiryDate);
                    const isExpired = days <= 0;
                    const isNear = !isExpired && days <= config.expiryAlertDays;
                    return (
                      <tr key={b.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">{med.brandName}</div>
                          <div className="text-[11px] text-slate-500">{med.genericFormula}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-mono-num text-slate-700">{med.rackLocation}</div>
                          <div className="text-[11px] text-slate-500">{med.schedule}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{b.batchNo}</td>
                        <td className="py-2.5 px-3 font-mono-num">
                          <span
                            className={`font-bold ${
                              isExpired ? 'text-rose-700' : isNear ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {b.expiryDate} ({isExpired ? 'EXPIRED' : isNear ? `${days}d left` : 'Good'})
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num font-bold text-right">
                          {b.stockUnits} {med.looseUnitLabel}s
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-right text-slate-900">
                          {formatCurrency(biz.currency, b.salePricePerPack)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateBiz((bz) => ({
                                ...bz,
                                pharmacyBatches: batches.filter((x) => x.id !== b.id),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Remove Batch"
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

      {/* =================================================================
          TAB 3: SUPPLIER PURCHASE / STOCK-IN GRN
         ================================================================= */}
      {activeTab === 'purchase' && (
        <form
          onSubmit={handlePostPurchaseGrn}
          className="bg-white border border-slate-200 rounded-xl p-5 max-w-2xl space-y-4"
        >
          <div className="pb-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              Distributor Stock-In (New Batch &amp; Expiry Entry)
            </h3>
            <p className="text-xs text-slate-500">
              Add incoming medicine shipment with Manufacturer Batch #, Expiry Date, Bonus Packs, and Purchase Cost.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Supplier / Distributor</label>
              <input
                type="text"
                value={grnSupplierName}
                onChange={(e) => setGrnSupplierName(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Distributor Bill #</label>
              <input
                type="text"
                value={grnInvNo}
                onChange={(e) => setGrnInvNo(e.target.value)}
                placeholder="Optional Invoice #"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Medicine *</label>
              <select
                value={grnMedId}
                onChange={(e) => setGrnMedId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
              >
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.brandName} ({m.genericFormula}) — 1 {m.packUnitLabel} = {m.unitsPerPack} {m.looseUnitLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Batch Number *</label>
              <input
                type="text"
                required
                value={grnBatchNo}
                onChange={(e) => setGrnBatchNo(e.target.value)}
                placeholder="e.g. BT-9042"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Expiry Date *</label>
              <input
                type="date"
                required
                value={grnExpiry}
                onChange={(e) => setGrnExpiry(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Purchased Packs</label>
              <input
                type="number"
                min={1}
                value={grnPacksQty}
                onChange={(e) => setGrnPacksQty(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Bonus / Free Packs</label>
              <input
                type="number"
                min={0}
                value={grnBonusPacks}
                onChange={(e) => setGrnBonusPacks(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Purchase Rate / Pack</label>
              <input
                type="number"
                min={0}
                step="any"
                value={grnPurchaseRate}
                onChange={(e) => setGrnPurchaseRate(Number(e.target.value) || 0)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">MRP / Sale Rate / Pack</label>
              <input
                type="number"
                min={0}
                step="any"
                value={grnSaleRate}
                onChange={(e) => setGrnSaleRate(Number(e.target.value) || 0)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={grnPostPurchaseBill}
              onChange={(e) => setGrnPostPurchaseBill(e.target.checked)}
            />
            Post Purchase Bill to Accounting &amp; Supplier Ledger
          </label>

          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Save Batch Stock-In
          </button>
        </form>
      )}

      {/* =================================================================
          TAB 4: RX PATIENT REGISTER
         ================================================================= */}
      {activeTab === 'prescriptions' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rxSearch}
                onChange={(e) => setRxSearch(e.target.value)}
                placeholder="Search Patient, Doctor, Rx # or Bill #..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
          </div>

          {sales.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No pharmacy bills recorded yet. Create your first bill in Pharmacy Counter POS.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Bill # / Date</th>
                    <th className="py-2.5 px-3 font-semibold">Patient</th>
                    <th className="py-2.5 px-3 font-semibold">Doctor / Rx #</th>
                    <th className="py-2.5 px-3 font-semibold">Medicines Dispensed</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Refill</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sales
                    .filter((s) => {
                      const q = rxSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        s.billNo.toLowerCase().includes(q) ||
                        s.patientName.toLowerCase().includes(q) ||
                        (s.doctorName || '').toLowerCase().includes(q) ||
                        (s.rxNumber || '').toLowerCase().includes(q)
                      );
                    })
                    .map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 px-3 font-mono-num">
                          <div className="font-bold text-slate-900">{s.billNo}</div>
                          <div className="text-[11px] text-slate-500">{s.date}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{s.patientName}</div>
                          {s.patientPhone && <div className="text-[11px] text-slate-500 font-mono-num">{s.patientPhone}</div>}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          <div>{s.doctorName || 'Walk-in OTC'}</div>
                          {s.rxNumber && <div className="text-[11px] font-mono-num text-slate-500">Rx: {s.rxNumber}</div>}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {s.lines.map((l) => `${l.brandName} (${l.qtyEntered} ${l.soldAs})`).join(', ')}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num font-bold text-right text-emerald-700">
                          {formatCurrency(biz.currency, s.grandTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setPatientName(s.patientName);
                              setPatientPhone(s.patientPhone || '');
                              setDoctorName(s.doctorName || '');
                              setCartLines(s.lines);
                              setActiveTab('pos');
                              flashNotice(`Loaded ${s.billNo} into POS for quick refill.`);
                            }}
                            className="px-2.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3 inline mr-1" />
                            Refill
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 5: PHARMACY FINANCIAL & EXPIRY LOSS REPORT
         ================================================================= */}
      {activeTab === 'report' && (
        <div className="space-y-4">
          {onOpenReports && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Pharmacy Financial, Batch Stock &amp; P&amp;L Analytics</h3>
                <p className="text-xs text-slate-500">View net pharmacy profit, COGS, stock valuation &amp; expiry loss in unified Reports</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenReports('pharmacy_report')}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Open Full Pharmacy Report &amp; P&amp;L
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Total Pharmacy Sales</div>
              <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                {formatCurrency(
                  biz.currency,
                  sales.reduce((s, x) => s + x.grandTotal, 0)
                )}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Near-Expiry Value at Risk</div>
              <div className="text-xl font-bold font-mono-num text-amber-700 mt-1">
                {formatCurrency(biz.currency, batchStats.nearExpiryValue)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Expired Stock Value</div>
              <div className="text-xl font-bold font-mono-num text-rose-700 mt-1">
                {formatCurrency(biz.currency, batchStats.expiredValue)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Low Stock Medicines</div>
              <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                {batchStats.lowStockCount} Items
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Medicine Modal */}
      {medModalOpen && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={saveMedicineModal} className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                {editingMedId ? 'Edit Medicine' : 'Add New Medicine to Catalog'}
              </h3>
              <button type="button" onClick={() => setMedModalOpen(false)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Brand Name *</label>
                <input
                  type="text"
                  required
                  value={medForm.brandName}
                  onChange={(e) => setMedForm((p) => ({ ...p, brandName: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Generic Formula / Salt *</label>
                <input
                  type="text"
                  required
                  value={medForm.genericFormula}
                  onChange={(e) => setMedForm((p) => ({ ...p, genericFormula: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Company / Manufacturer</label>
                <input
                  type="text"
                  value={medForm.manufacturer}
                  onChange={(e) => setMedForm((p) => ({ ...p, manufacturer: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rack / Shelf Location</label>
                <input
                  type="text"
                  value={medForm.rackLocation}
                  onChange={(e) => setMedForm((p) => ({ ...p, rackLocation: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Category</label>
                <select
                  value={medForm.category}
                  onChange={(e) => setMedForm((p) => ({ ...p, category: e.target.value as PharmacyCategory }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {PHARMACY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Schedule Type</label>
                <select
                  value={medForm.schedule}
                  onChange={(e) => setMedForm((p) => ({ ...p, schedule: e.target.value as PharmacySchedule }))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="OTC">OTC (Over The Counter)</option>
                  <option value="Rx Prescription">Rx Prescription</option>
                  <option value="Controlled / Narcotic">Controlled / Narcotic</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pack Label (e.g. Box)</label>
                <input
                  type="text"
                  value={medForm.packUnitLabel}
                  onChange={(e) => setMedForm((p) => ({ ...p, packUnitLabel: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Units Per Pack (Tabs/Box)</label>
                <input
                  type="number"
                  min={1}
                  value={medForm.unitsPerPack}
                  onChange={(e) => setMedForm((p) => ({ ...p, unitsPerPack: Math.max(1, Number(e.target.value) || 1) }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setMedModalOpen(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer">Save Medicine</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
